// The secret and personal-data scanner fails on planted findings and never prints the matched values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCANNER = fileURLToPath(new URL('../check-secrets.mjs', import.meta.url));
function repo(files) {
  const d = mkdtempSync(join(tmpdir(), 'scan-'));
  execFileSync('git', ['init', '-q'], { cwd: d });
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), c); }
  execFileSync('git', ['add', '-A'], { cwd: d });
  return d;
}
// Throwaway repositories use an empty allowlist: the repository's own entries name files that do not exist there,
// which the scanner (correctly) rejects as stale.
const EMPTY_ALLOW = join(mkdtempSync(join(tmpdir(), 'scan-allow-')), 'allow.json');
writeFileSync(EMPTY_ALLOW, JSON.stringify({ exceptions: [], historyAccepted: [] }));
const run = (cwd) => spawnSync('node', [SCANNER], { cwd, encoding: 'utf8', env: { ...process.env, SCAN_ALLOWLIST: EMPTY_ALLOW } });
// Built at run time so this test file itself contains no scannable value.
const AWS = 'AKIA' + 'ABCDEFGHIJKLMNOP';
const MAIL = 'minister' + '@' + 'gov.gd';
const PHONE = '+1 473 ' + '440 1234';

test('credentials and real contact details fail the scan, design files included, without printing them', () => {
  const r = run(repo({ 'src/a.ts': `const k = '${AWS}';\n`, 'design/x.dc.html': `<p>${MAIL}</p>\n<p>${PHONE}</p>\n` }));
  assert.equal(r.status, 1);
  const out = r.stdout + r.stderr;
  assert.match(out, /src\/a\.ts:1 aws-access-key/);
  assert.match(out, /design\/x\.dc\.html:1 email-real-domain/);
  assert.match(out, /design\/x\.dc\.html:2 phone-caribbean/);
  for (const v of [AWS, MAIL, PHONE, 'gov.gd', '440 1234']) assert.ok(!out.includes(v), `value leaked: ${v}`);
});

test('reserved domains, fictitious numbers and skipped binaries pass; skips are reported', () => {
  const r = run(repo({ 'a.md': 'ops@example.invalid, +1 473 555 0199, +1 473 000 0001\n', 'img.png': 'AKIA' + 'ABCDEFGHIJKLMNOP' }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /1 skipped \(1 binary file\)/);
});

// ── Phase 6.5: scanner reliability ──
const git = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' } });
const commit = (cwd, files, msg) => { for (const [p, c] of Object.entries(files)) { mkdirSync(join(cwd, p, '..'), { recursive: true }); writeFileSync(join(cwd, p), c); } git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '-m', msg); };
const history = (cwd, env = {}) => spawnSync('node', [SCANNER, '--history'], { cwd, encoding: 'utf8', env: { ...process.env, SCAN_ALLOWLIST: EMPTY_ALLOW, ...env } });

test('file names with spaces and non-ASCII characters are scanned (they were silently skipped)', () => {
  const d = repo({ 'docs/notes café é.md': `key ${AWS}\n` });
  const r = run(d);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /notes café é\.md:1 aws-access-key/);
  git(d, 'commit', '-q', '-m', 'add', '--author', 't <t@example.invalid>');
  const h = history(d);
  assert.equal(h.status, 1, h.stdout + h.stderr);
  assert.match(h.stdout, /notes café é\.md:1 aws-access-key/);
});

test('history: content introduced only while resolving a merge is scanned', () => {
  const d = mkdtempSync(join(tmpdir(), 'scan-merge-'));
  git(d, 'init', '-q', '-b', 'main');
  commit(d, { 'a.txt': 'base\n' }, 'base');
  git(d, 'checkout', '-q', '-b', 'side'); commit(d, { 'a.txt': 'side\n' }, 'side');
  git(d, 'checkout', '-q', 'main'); commit(d, { 'a.txt': 'main\n' }, 'main');
  try { git(d, 'merge', '-q', 'side'); } catch { /* conflict, resolved below */ }
  writeFileSync(join(d, 'a.txt'), `resolved ${AWS}\n`); git(d, 'add', 'a.txt'); git(d, 'commit', '-q', '--no-edit');
  const h = history(d);
  assert.equal(h.status, 1, h.stdout + h.stderr);
  assert.match(h.stdout, /a\.txt:1 aws-access-key/);
  assert.ok(!h.stdout.includes(AWS));
});

test('history: a git failure is a failed scan, never a clean result', () => {
  const notRepo = mkdtempSync(join(tmpdir(), 'scan-norepo-'));
  const h = history(notRepo);
  assert.notEqual(h.status, 0);
  assert.match(h.stderr, /history scan failed/);
});

test('allowlist entries that are too broad or match no tracked file fail the scan', () => {
  const d = repo({ 'a.md': 'fine\n', 'allow.json': JSON.stringify({ exceptions: [{ path: '**', rule: 'aws-access-key', reason: 'too broad' }] }) });
  const r = spawnSync('node', [SCANNER], { cwd: d, encoding: 'utf8', env: { ...process.env, SCAN_ALLOWLIST: join(d, 'allow.json') } });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /allowlist entry "\*\*" is too broad/);
  const d2 = repo({ 'a.md': 'fine\n', 'allow.json': JSON.stringify({ exceptions: [{ path: 'gone.ts', rule: 'jwt', reason: 'stale' }] }) });
  const r2 = spawnSync('node', [SCANNER], { cwd: d2, encoding: 'utf8', env: { ...process.env, SCAN_ALLOWLIST: join(d2, 'allow.json') } });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /allowlist entry "gone\.ts" matches no tracked file/);
});

test('C.10.8A: the settings of a server, and what the checks of a deployment leave behind, cannot be added by accident', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url)), ignored = (f) => spawnSync('git', ['check-ignore', '-q', '--no-index', f], { cwd: root }).status === 0;
  for (const f of ['staging.env', 'deploy/staging.env', 'production.env', '.env', 'resolved.json', 'inside.json', 'manual.json', 'evidence/S1.json', 'backups/x.dump']) assert.ok(ignored(f), `${f} holds secrets or belongs to one deployment`);
  for (const f of ['deploy/staging.env.example', 'deploy/smoke.env', 'docs/evidence/phase3/x.md']) assert.ok(!ignored(f), f);
});
