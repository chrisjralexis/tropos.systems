#!/usr/bin/env node
// C.9.2.2: validate deploy/trivyignore.yaml, the ONLY place a release-blocking vulnerability may be accepted.
// Every entry must name the finding, a justification, a risk owner, a REAP approval reference and an expiry no more
// than 90 days ahead; an expired entry is an error (re-review, do not silently extend). Built-ins only (the release
// job has no node_modules), so the file keeps a deliberately narrow YAML shape:
//   vulnerabilities:
//     - id: CVE-2026-12345
//       statement: "Justification: …; risk owner: …; approval: OA-32 (2026-12-10)"
//       expired_at: 2027-03-01
//   node scripts/check-exceptions.mjs [file] [--today YYYY-MM-DD]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_DAYS = 90;

export function parse(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  if (!lines.length) return { entries: [], problems: ['empty file: expected `vulnerabilities: []`'] };
  if (/^vulnerabilities:\s*\[\s*\]\s*$/.test(lines[0]) && lines.length === 1) return { entries: [], problems: [] };
  if (!/^vulnerabilities:\s*$/.test(lines[0])) return { entries: [], problems: ['first key must be `vulnerabilities:`'] };
  const entries = []; const problems = [];
  for (const l of lines.slice(1)) {
    let m;
    if ((m = /^\s{2}-\s+(\w+):\s*(.*)$/.exec(l))) entries.push({ [m[1]]: unquote(m[2]) });
    else if ((m = /^\s{4}(\w+):\s*(.*)$/.exec(l)) && entries.length) entries.at(-1)[m[1]] = unquote(m[2]);
    else problems.push(`unsupported line: ${l.trim().slice(0, 60)}`);
  }
  return { entries, problems };
}
const unquote = (v) => v.replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1').trim();

export function validate(text, today = new Date().toISOString().slice(0, 10)) {
  const { entries, problems } = parse(text);
  const t = Date.parse(`${today}T00:00:00Z`);
  for (const e of entries) {
    const who = e.id ?? '(no id)';
    if (!/^(CVE-\d{4}-\d{4,}|GHSA-[\w-]+)$/.test(e.id ?? '')) problems.push(`${who}: id must be a CVE or GHSA identifier`);
    const s = e.statement ?? '';
    if (!/justification:\s*\S/i.test(s)) problems.push(`${who}: statement needs "Justification: …"`);
    if (!/risk owner:\s*\S/i.test(s)) problems.push(`${who}: statement needs "risk owner: …"`);
    if (!/approval:\s*(OA-\d+|DEC-[\w-]+)/i.test(s)) problems.push(`${who}: statement needs "approval: OA-nn" (REAP approval reference)`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.expired_at ?? '')) { problems.push(`${who}: expired_at (YYYY-MM-DD) is required`); continue; }
    const exp = Date.parse(`${e.expired_at}T00:00:00Z`);
    if (exp <= t) problems.push(`${who}: expired on ${e.expired_at}; re-review it (never extend silently)`);
    else if ((exp - t) / 86_400_000 > MAX_DAYS) problems.push(`${who}: expiry ${e.expired_at} is more than ${MAX_DAYS} days ahead`);
  }
  return { entries: entries.length, problems };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--today'); const today = i >= 0 ? args[i + 1] : undefined;
  const file = args.find((a, k) => !a.startsWith('--') && args[k - 1] !== '--today') ?? new URL('../deploy/trivyignore.yaml', import.meta.url);
  const r = validate(readFileSync(file, 'utf8'), today);
  if (r.problems.length) { for (const p of r.problems) console.error(`::error::vulnerability exception: ${p}`); process.exit(1); }
  console.log(`vulnerability exceptions: ${r.entries} entr${r.entries === 1 ? 'y' : 'ies'}, all valid`);
}
