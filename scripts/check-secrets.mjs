// Secret and personal-data scan (Phase 6.4 §3). Deterministic, no network.
// Complements (does not replace) GitHub secret scanning and push protection.
//
//   node scripts/check-secrets.mjs              tracked files (npm run check:secrets; CI)
//   node scripts/check-secrets.mjs --history    every line ever ADDED in any commit reachable from any branch or tag
//                                               (procedure: docs/security/history-scan.md; run locally, not in CI)
//   … --verbose                                 also list every skipped file
//
// Output never contains a matched value: a finding is reported as path:line, the rule, and a short SHA-256
// fingerprint of the match, so public CI logs cannot leak a credential or a person's details. Use the fingerprint
// and the line number to find it locally.
//
// Narrow exceptions (test fixtures, throwaway smoke-test values) live in docs/security/scan-allowlist.json: each
// names ONE path (or glob), ONE rule and the reason. Anything else that matches fails the check.
import { execSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';

const RULES = [
  // Credentials
  ['private-key', /-----BEGIN (RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['aws-access-key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['stripe-key', /\b(sk|rk)_(live|test)_[0-9a-zA-Z]{16,}/],
  ['github-token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['slack-token', /\bxox[abpr]-[A-Za-z0-9-]{10,}/],
  ['slack-webhook', /hooks\.slack\.com\/services\/T[A-Z0-9]+\/B[A-Z0-9]+\/[A-Za-z0-9]+/],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['expo-token', /\bEXPO_ACCESS_TOKEN\s*[=:]\s*['"]?[A-Za-z0-9_-]{20,}/],
  ['jwt', /\beyJhbGciOi[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
  ['db-url-with-password', /postgres(ql)?:\/\/[^:\s'"/]+:(?!devpass\b|password\b|postgres\b|tropos\b|\$\{|<)[^@\s'"]{6,}@(?!localhost\b|127\.0\.0\.1\b|postgres\b|db\b|\$\{)/],
  ['secret-assignment', /\b[A-Z][A-Z0-9_]*(SECRET|TOKEN|PASSWORD|API_KEY|PRIVATE_KEY)[A-Z0-9_]*\s*[:=]\s*['"]?(?!\$\{|<|changeme|change-me|example|your-|xxx)[A-Za-z0-9_+/=-]{16,}/],
  // Personal data: contact details on real domains and real Caribbean telephone exchanges. Reserved domains
  // (*.invalid, example.com/.org/.net, RFC 2606/6761) and the fictitious exchanges 000 and 555 are fine.
  // The four public business addresses that the owner approved for publication (C.11F, apps/website/src/contact.mjs) are named one by one: any other
  // address at that domain is still refused.
  ['email-real-domain', /\b(?!(?:enquiries|info|pilots|partnerships)@tropos\.systems\b)[A-Za-z0-9._%+-]+@(?![A-Za-z0-9.-]*\.invalid\b)(?!example\.(com|org|net)\b)(?!users\.noreply\.github\.com\b)(?!anthropic\.com\b)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/],
  ['phone-caribbean', /(\+?1[ .-]?)?\(?\b(268|246|284|345|441|473|649|664|721|758|767|784|809|829|849|868|869|876)\)?[ .-]?(?!000|555)[2-9][0-9]{2}[ .-]?[0-9]{4}\b/],
];
// Files that are not scanned, with the reason. Everything else that git tracks is scanned, design references included.
const SKIP = [
  [/\.(png|jpe?g|gif|webp|ico|woff2?|ttf|otf|pdf|zip)$/i, 'binary file (no text to scan; image metadata reviewed separately, docs/security/history-scan.md)'],
  [/(^|\/)package-lock\.json$/, 'generated lockfile: package names and integrity hashes only (dependencies are covered by npm audit and the SBOM)'],
  [/(^|\/)leafletAssets\.ts$/, 'generated, vendored Leaflet bundle (checked against its pinned source by vendor-leaflet.mjs)'],
];
const MAX_BYTES = 5_000_000;

// SCAN_ALLOWLIST: tests only (a throwaway allowlist); the repository's list is docs/security/scan-allowlist.json.
const ALLOWLIST = process.env.SCAN_ALLOWLIST ?? new URL('../docs/security/scan-allowlist.json', import.meta.url);
const allowFile = JSON.parse(readFileSync(ALLOWLIST, 'utf8'));
const allow = allowFile.exceptions ?? [];
const glob = (g) => new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$');
const allowed = (path, rule) => allow.some((a) => a.rule === rule && glob(a.path).test(path));
const fp = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);
const skipReason = (f) => SKIP.find(([re]) => re.test(f))?.[1];
const verbose = process.argv.includes('--verbose');

function scanLine(path, lineNo, line, out) {
  for (const [rule, re] of RULES) {
    if (allowed(path, rule)) continue;
    for (const m of line.matchAll(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))) out.push({ path, line: lineNo, rule, fp: fp(m[0]) });
  }
}

/** Path from a diff header ("b/<path>", or C-quoted "\"b/<path>\"" for unusual names); '' for /dev/null. */
function diffPath(h) {
  h = h.replace(/\t$/, '');
  if (h.startsWith('"')) {
    const bytes = []; const t = h.slice(1, h.lastIndexOf('"'));
    for (let i = 0; i < t.length; i++) {
      if (t[i] !== '\\') { bytes.push(...Buffer.from(t[i], 'utf8')); continue; }
      const n = t[++i];
      if (/[0-7]/.test(n)) { bytes.push(parseInt(t.slice(i, i + 3), 8)); i += 2; }
      else bytes.push({ n: 10, t: 9, '"': 34, '\\': 92 }[n] ?? n.charCodeAt(0));
    }
    h = Buffer.from(bytes).toString('utf8');
  }
  return h.startsWith('b/') ? h.slice(2) : '';
}

if (process.argv.includes('--history')) {
  // Every added line of every commit reachable from any ref (branches, tags, remote branches).
  const findings = []; const seen = new Set();
  // Phase 6.5:
  //  - core.quotepath=false, and C-quoted paths decoded: names with spaces or non-ASCII characters were dropped;
  //  - --diff-merges=first-parent: a merge commit's own changes (for example a conflict resolution) were not scanned;
  //  - git's exit status and stderr are checked: a failed git (not a repository, broken clone) used to look clean.
  const p = spawn('git', ['-c', 'core.quotepath=false', 'log', '--all', '-p', '--no-color', '--no-renames', '-U0', '--diff-merges=first-parent', '--format=COMMIT %h']);
  let stderr = ''; p.stderr.on('data', (b) => { stderr += b; });
  const exited = new Promise((ok) => p.on('close', (code) => ok(code)));
  p.on('error', (e) => { stderr += String(e.message); });
  let commit = '', path = '', line = 0, commits = 0;
  for await (const l of createInterface({ input: p.stdout })) {
    if (l.startsWith('COMMIT ')) { commit = l.slice(7); commits++; continue; }
    if (l.startsWith('+++ ')) { path = diffPath(l.slice(4)); continue; }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/); if (h) { line = Number(h[1]); continue; }
    if (!path || skipReason(path) || !l.startsWith('+') || l.startsWith('+++')) continue;
    const before = findings.length;
    scanLine(path, line, l.slice(1), findings);
    for (const f of findings.slice(before)) f.commit = commit;
    line++;
  }
  const code = await exited;
  if (code !== 0 || commits === 0) {
    console.error(`history scan failed: git ${code !== 0 ? `exited with status ${code}` : 'returned no commits'}${stderr ? `: ${stderr.trim().split('\n')[0]}` : ''}. Nothing was checked; this is not a clean result.`);
    process.exit(2);
  }
  // Historical findings already reviewed and accepted (by rule and fingerprint only; docs/security/history-scan.md).
  const accepted = new Set((allowFile.historyAccepted ?? []).map((a) => `${a.rule}|${a.fp}`));
  const acceptedHits = new Set(findings.filter((f) => accepted.has(`${f.rule}|${f.fp}`)).map((f) => `${f.rule}|${f.fp}`));
  const uniq = findings.filter((f) => !accepted.has(`${f.rule}|${f.fp}`)).filter((f) => { const k = `${f.path}|${f.rule}|${f.fp}`; if (seen.has(k)) return false; seen.add(k); return true; });
  console.log(`accepted historical findings matched: ${acceptedHits.size} of ${accepted.size}`);
  const byRule = uniq.reduce((a, f) => ({ ...a, [f.rule]: (a[f.rule] ?? 0) + 1 }), {});
  console.log(`history scan: ${commits} commits; ${uniq.length} distinct finding(s) outside the allowlist`, byRule);
  for (const f of uniq) console.log(`  ${f.commit} ${f.path}:${f.line} ${f.rule} [${f.fp}]`);
  console.log('Values are never printed. A finding still present in a tracked file also fails the normal scan.');
  process.exit(uniq.length ? 1 : 0);
}

// -z: names are NUL-separated and never quoted (with quoting, a name with a space or accent could not be opened and
// was silently skipped as "deleted").
const files = execSync('git ls-files -z', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(Boolean);
// Phase 6.5: an exception must be narrow (no "**", no wildcard directory) and must match a tracked file; a stale or
// broad entry would silently exempt future files.
const allowProblems = [];
for (const a of allow) {
  if (!a.reason) allowProblems.push(`allowlist entry "${a.path}" has no reason`);
  if (a.path.includes('**') || a.path.split('/').slice(0, -1).some((seg) => seg.includes('*')) || /^\*/.test(a.path)) allowProblems.push(`allowlist entry "${a.path}" is too broad: name one file (a wildcard is allowed only in the file name)`);
  else if (!files.some((f) => glob(a.path).test(f))) allowProblems.push(`allowlist entry "${a.path}" matches no tracked file: remove it`);
}
if (allowProblems.length) { console.error(`secret and personal-data scan: the allowlist is invalid:\n  ${allowProblems.join('\n  ')}`); process.exit(1); }
const findings = []; const skipped = [];
for (const f of files) {
  const why = skipReason(f);
  if (why) { skipped.push([f, why]); continue; }
  let size; try { size = statSync(f).size; } catch { skipped.push([f, 'deleted in the working tree (not committed yet)']); continue; }
  if (size > MAX_BYTES) { skipped.push([f, `larger than ${MAX_BYTES} bytes: review by hand`]); continue; }
  readFileSync(f, 'utf8').split('\n').forEach((l, i) => scanLine(f, i + 1, l, findings));
}
const reasons = skipped.reduce((a, [, r]) => a.set(r, (a.get(r) ?? 0) + 1), new Map());
if (findings.length) {
  console.error(`secret and personal-data scan: ${findings.length} finding(s). Values are not printed; open the file at the line shown.`);
  for (const f of findings) console.error(`  ${f.path}:${f.line} ${f.rule} [${f.fp}]`);
  console.error('Remove the value (credentials: also ROTATE it), or, only for a genuine fixture, add a narrow exception to docs/security/scan-allowlist.json.');
  process.exit(1);
}
console.log(`secret and personal-data scan: ${files.length - skipped.length} tracked files clean; ${skipped.length} skipped (${[...reasons].map(([r, n]) => `${n} ${r.split(' (')[0].split(':')[0]}`).join('; ')}); ${allow.length} documented exceptions`);
if (verbose) for (const [f, r] of skipped) console.log(`  skipped ${f}: ${r}`);
