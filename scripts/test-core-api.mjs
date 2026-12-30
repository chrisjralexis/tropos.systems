#!/usr/bin/env node
// Runs the tests of Core API in several parts at the same time (CI). One after another they had grown to 22 minutes, and a job was stopped at its limit
// although every test had passed. Each part needs a database of its own: in memory (PGlite) without further ado; with PostgreSQL a SERVER of its own,
// because roles belong to a server and the parts would change each other's.
//   node scripts/test-core-api.mjs --parts 3                        PGlite
//   node scripts/test-core-api.mjs postgres://…:5432/db postgres://…:5433/db …   one part for each server
// It fails when a part fails, when a part leaves no report, and when a test file was not run by any part or by two.
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { npmCommand, startedDirectly } from './platform.mjs';

const CORE = 'services/core-api';

/** `reports`: for each part its exit code and what Vitest reported, null when nothing. Returns what is wrong; empty when all is well. */
export function verdict(files, reports) {
  const wrong = [], ran = new Map();
  reports.forEach(({ code, report }, i) => {
    if (code !== 0) wrong.push(`part ${i + 1} ended with ${code}`);
    if (!report) { wrong.push(`part ${i + 1} left no report`); return; }
    if (report.numFailedTests > 0) wrong.push(`part ${i + 1}: ${report.numFailedTests} failed`);
    for (const t of report.testResults) { const f = path.basename(t.name); ran.set(f, (ran.get(f) ?? 0) + 1); }
  });
  const left = files.filter((f) => !ran.has(f)), twice = [...ran].filter(([, n]) => n > 1).map(([f]) => f);
  if (left.length) wrong.push(`not run: ${left.join(', ')}`);
  if (twice.length) wrong.push(`run more than once: ${twice.join(', ')}`);
  if (!files.length) wrong.push('no test file was found');
  return wrong;
}

function part(i, of, url, dir) {
  const file = path.join(dir, `${i}.json`), out = [], started = Date.now(), [cmd, args] = npmCommand(['exec', '--', 'vitest', 'run', `--shard=${i}/${of}`, '--reporter=default', '--reporter=json', `--outputFile.json=${file}`]);
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd: CORE, env: { ...process.env, ...(url ? { TEST_DATABASE_URL: url } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => out.push(d));
    const end = (code) => {
      let report = null; try { report = JSON.parse(readFileSync(file, 'utf8')); } catch { /* said by verdict() */ }
      console.log(`::group::Part ${i} of ${of}: ${code === 0 ? 'passed' : `ended with ${code}`} after ${Math.round((Date.now() - started) / 1000)} s`);
      process.stdout.write(Buffer.concat(out)); console.log('::endgroup::');
      done({ code, report });
    };
    p.on('error', (e) => { out.push(Buffer.from(String(e))); end(-1); }); p.on('close', (code, signal) => end(code ?? signal));
  });
}

if (startedDirectly(import.meta.url)) {
  const args = process.argv.slice(2), n = args.indexOf('--parts'), urls = n < 0 ? args : [], parts = n < 0 ? urls.length : Number(args[n + 1]);
  if (!Number.isInteger(parts) || parts < 1 || new Set(urls).size !== urls.length) { console.error('usage: test-core-api.mjs --parts <n>  |  test-core-api.mjs <database url> …, each on a server of its own'); process.exit(2); }
  const dir = mkdtempSync(path.join(os.tmpdir(), 'core-api-parts-')), files = readdirSync(path.join(CORE, 'test')).filter((f) => f.endsWith('.test.ts'));
  const reports = await Promise.all(Array.from({ length: parts }, (_, i) => part(i + 1, parts, urls[i], dir))), wrong = verdict(files, reports), sum = (k) => reports.reduce((a, r) => a + (r.report?.[k] ?? 0), 0);
  rmSync(dir, { recursive: true, force: true });
  console.log(`${files.length} test files in ${parts} parts: ${sum('numPassedTests')} passed, ${sum('numFailedTests')} failed, ${sum('numPendingTests')} skipped`);
  if (wrong.length) { for (const w of wrong) console.log(`::error::${w}`); process.exit(1); }
}
