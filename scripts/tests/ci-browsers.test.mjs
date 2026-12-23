// scripts/ci-browsers.sh: a package server that crawls costs minutes, not the whole browser job. Real script and real time-outs;
// apt and Playwright are stand-ins here. Linux only, like the CI jobs that use it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../ci-browsers.sh', import.meta.url));
const only = { skip: process.platform === 'linux' ? false : 'Linux only' };

/** Runs the script with a list of mirrors. A mirror named "slow" never answers, "broken" fails at once, others deliver. */
function run(lines) {
  const d = mkdtempSync(join(tmpdir(), 'tropos-ci-browsers-'));
  try {
    const mirrors = join(d, 'mirrors.txt'), log = join(d, 'log');
    writeFileSync(mirrors, lines.map((m, i) => `http://${m}.example.invalid/ubuntu/\tpriority:${i + 1}\n`).join(''));
    writeFileSync(join(d, 'sudo'), '#!/bin/sh\nexec "$@"\n'); chmodSync(join(d, 'sudo'), 0o755);
    writeFileSync(join(d, 'cli.js'), `const fs = require('fs'); const [cmd, ...rest] = process.argv.slice(2);
      const mirror = fs.readFileSync(${JSON.stringify(mirrors)}, 'utf8').split('.')[0].replace('http://', '');
      const conf = process.env.APT_CONFIG ? fs.readFileSync(process.env.APT_CONFIG, 'utf8').trim() : 'installs';
      fs.appendFileSync(${JSON.stringify(log)}, [cmd, rest.join(' '), mirror, conf].join('|') + '\\n');
      if (cmd === 'install-deps' && mirror === 'slow') setInterval(() => {}, 1000);
      if (cmd === 'install-deps' && mirror === 'broken') process.exit(100);`);
    const r = spawnSync('bash', [SCRIPT, 'chromium', 'firefox'], { encoding: 'utf8', timeout: 30_000,
      env: { ...process.env, APT_CONFIG: '', PATH: `${d}:${process.env.PATH}`, CI_APT_MIRRORS: mirrors, CI_PLAYWRIGHT_CLI: join(d, 'cli.js'), CI_FETCH_LIMIT: '1', CI_FETCH_LIMIT_SECOND: '1' } });
    return { code: r.status, out: r.stdout + r.stderr, calls: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [], left: readFileSync(mirrors, 'utf8').trim().split('\n').length };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
const DOWNLOAD = (m) => `install-deps|chromium firefox|${m}|APT::Get::Download-Only "true";`;
const INSTALL = (m) => `install|--with-deps chromium firefox|${m}|installs`;

test('a server that answers: downloaded once, then installed, and nothing is changed', only, () => {
  const r = run(['good', 'other']);
  assert.equal(r.code, 0, r.out); assert.deepEqual(r.calls, [DOWNLOAD('good'), INSTALL('good')]); assert.equal(r.left, 2); assert.doesNotMatch(r.out, /::/);
});

for (const bad of ['slow', 'broken']) test(`a ${bad} server: the next mirror of the runner is used, and the run says so`, only, () => {
  const r = run([bad, 'other']);
  assert.equal(r.code, 0, r.out); assert.deepEqual(r.calls, [DOWNLOAD(bad), DOWNLOAD('other'), INSTALL('other')]); assert.equal(r.left, 1);
  assert.match(r.out, /::warning title=Package server::.*http:\/\/(slow|broken)\.example\.invalid/); assert.match(r.out, bad === 'slow' ? /not finished after 1 seconds/ : /ended with code 100/);
});

test('both servers slow: the job ends early and names the cause, and nothing is installed', only, () => {
  const r = run(['slow', 'slow']);
  assert.equal(r.code, 1); assert.deepEqual(r.calls, [DOWNLOAD('slow'), DOWNLOAD('slow')]);
  assert.match(r.out, /::error title=Package server, not a test::.*No test has run\. Repeat this job\./);
});

test('a runner with one mirror, or without a list, keeps it and tries once more', only, () => {
  const r = run(['slow']);
  assert.equal(r.code, 1); assert.equal(r.calls.length, 2); assert.equal(r.left, 1);
});

test('the browser jobs of CI install through this script, with a limit for the step', () => {
  const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(ci, /playwright install/);
  assert.deepEqual([...ci.matchAll(/run: scripts\/ci-browsers\.sh (.+)\n\s+timeout-minutes: 10\n/g)].map((m) => m[1]), ['chromium', 'chromium firefox webkit']);
});
