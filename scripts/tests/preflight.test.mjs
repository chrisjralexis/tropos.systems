// C.9.6 §18.1: the owner prerequisite check gives precise, safe guidance and never changes anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkNode, checkTemp, explainGitFailure, parseVersion, runPreflight } from '../preflight.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('Node 22 is the baseline: older is refused, newer warns', () => {
  assert.deepEqual(parseVersion('v22.11.3'), [22, 11, 3]);
  assert.equal(checkNode('v20.18.0').level, 'fail');
  assert.match(checkNode('v18.0.0').fix, /Node\.js 22/);
  assert.equal(checkNode('v22.13.0').level, 'ok');
  assert.equal(checkNode('v22.12.0').level, 'fail'); // stage 5: packages of the lockfile ask for 22.13; an older one was called good and failed in the installation or later
  assert.equal(checkNode('v24.1.0').level, 'warn');
});

test('macOS Git failures are explained without accepting any licence on the owner\'s behalf', () => {
  const lic = explainGitFailure('You have not agreed to the Xcode license agreements.', 'darwin');
  assert.equal(lic.level, 'fail');
  assert.match(lic.fix, /sudo xcodebuild -license/);
  assert.match(lic.fix, /never accepts licences for you/);
  assert.match(explainGitFailure('xcrun: error: invalid active developer path (/Library/Developer/CommandLineTools)', 'darwin').fix, /xcode-select --install/);
  assert.match(explainGitFailure('not found', 'linux').fix, /git-scm\.com/);
});

test('the full check runs on this checkout, flags a wrong expected revision, and refuses a production profile', async () => {
  const ok = await runPreflight({ root, env: { TROPOS_ENV: 'development' } });
  assert.ok(ok.some((r) => r.section === 'Repository' && /Tropos repository/.test(r.title)));
  assert.ok(ok.some((r) => r.section === 'Dependencies'));
  const wrong = await runPreflight({ root, expect: '0000000000000000000000000000000000000000', env: {} });
  assert.ok(wrong.some((r) => r.level === 'fail' && /expected revision/.test(r.title)));
  const prod = await runPreflight({ root, env: { TROPOS_ENV: 'production' } });
  assert.ok(prod.some((r) => r.section === 'Safety' && r.level === 'fail'));
  const leaky = await runPreflight({ root, env: { DATABASE_URL: 'postgres://example.invalid/x' } });
  const s = leaky.find((r) => r.section === 'Safety' && /external-service/.test(r.title));
  assert.equal(s.level, 'warn');
  assert.ok(!JSON.stringify(leaky).includes('example.invalid/x'), 'values are never printed, only names');
});

test('a folder that is not the repository is refused with the fix', async () => {
  const r = await runPreflight({ root: path.join(root, 'docs'), env: {} });
  assert.ok(r.some((x) => x.level === 'fail' && /not the Tropos repository root/.test(x.title)));
});

test('Stage 6A: a temporary folder that cannot be used, and a sandbox without local sockets, are named before tsx fails in the middle', async () => {
  const own = mkdtempSync(path.join(os.tmpdir(), 's6a-temp-'));
  assert.equal((await checkTemp(own)).level, 'ok');
  assert.deepEqual(readdirSync(own), [], 'it leaves nothing behind');
  const none = await checkTemp(path.join(root, 'no-such-folder'));
  assert.equal(none.level, 'fail'); assert.match(none.title, /no-such-folder/); assert.match(none.fix, /TMPDIR/);
  const refused = () => { const s = new EventEmitter(); s.listen = () => process.nextTick(() => s.emit('error', Object.assign(new Error('listen EPERM'), { code: 'EPERM' }))); return s; };
  const r = await checkTemp(undefined, refused);
  assert.equal(r.level, 'fail'); assert.match(r.title, /sockets are not allowed here \(EPERM\)/); assert.match(r.fix, /node --import tsx/);
});

test('Stage 6A: the launchers stop with the correction, not with a stack trace', () => {
  for (const f of ['scripts/demo.mjs', 'scripts/dev-all.mjs', 'scripts/e2e-prepare.mjs']) {
    const r = spawnSync(process.execPath, [f], { cwd: root, encoding: 'utf8', timeout: 20_000, env: { ...process.env, TMPDIR: path.join(root, 'no-such-folder'), TEMP: path.join(root, 'no-such-folder'), TMP: path.join(root, 'no-such-folder') } });
    assert.equal(r.status, 2, f); assert.match(r.stderr, /temporary folder .*no-such-folder.* cannot be written/i, f); assert.doesNotMatch(r.stderr, /\n\s+at /, f);
  }
  const s = spawnSync(process.execPath, ['tests/e2e/static-server.mjs', 'apps/driver/no-such-build', '0'], { cwd: root, encoding: 'utf8', timeout: 20_000 });
  assert.equal(s.status, 1); assert.match(s.stderr, /no-such-build has not been built\. Run `npm run e2e:prepare` first/);
});

// ── C.9.6.1 (C961-11): dependency state by content, and what the launcher may offer ──
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync, readFileSync as readF } from 'node:fs';
import os from 'node:os';
import { dependencyState, launcherDecision } from '../preflight.mjs';

const fixture = (lock, installed) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'c961-preflight-'));
  if (lock !== undefined) writeFileSync(path.join(dir, 'package-lock.json'), typeof lock === 'string' ? lock : JSON.stringify(lock));
  if (installed !== undefined) { mkdirSync(path.join(dir, 'node_modules'), { recursive: true }); writeFileSync(path.join(dir, 'node_modules/.package-lock.json'), typeof installed === 'string' ? installed : JSON.stringify(installed)); }
  return dir;
};
const LOCK = { lockfileVersion: 3, packages: { '': {}, 'node_modules/a': { version: '1.0.0' }, 'node_modules/@esbuild/darwin-arm64': { version: '0.1.0', optional: true }, 'node_modules/w': { link: true } } };

test('C961-11 dependency state: missing, installed, stale by content (not file times), damaged, no lockfile', () => {
  assert.equal(dependencyState(fixture(LOCK)).state, 'missing');
  assert.equal(dependencyState(fixture(LOCK, { packages: { 'node_modules/a': { version: '1.0.0' } } })).state, 'installed'); // optional platform build absent: fine
  const stale = dependencyState(fixture(LOCK, { packages: { 'node_modules/a': { version: '0.9.0' } } }));
  assert.equal(stale.state, 'stale');
  assert.match(stale.detail, /a 0\.9\.0 → 1\.0\.0/);
  assert.equal(dependencyState(fixture(LOCK, '{not json')).state, 'stale');
  assert.equal(dependencyState(fixture(undefined)).state, 'no_lockfile');
  assert.equal(dependencyState(fixture('{oops')).state, 'unreadable');
});

test('C961-11 launcher: install is offered only when dependencies are the sole blocking problem', () => {
  const ok = { section: 'Tools', level: 'ok', title: 'Node.js v22' };
  assert.equal(launcherDecision([ok]), 'ready');
  assert.equal(launcherDecision([ok, { level: 'warn', code: 'deps_missing' }]), 'install');
  assert.equal(launcherDecision([ok, { level: 'fail', code: 'deps_stale' }]), 'reinstall');
  // A fatal non-dependency problem wins: nothing is offered.
  for (const fatal of [{ level: 'fail', title: 'Node.js v18 is too old' }, { level: 'fail', title: ':4000 is in use' }, { level: 'fail', title: 'TROPOS_ENV=production' }, { level: 'fail', title: 'package-lock.json is missing' }])
    assert.equal(launcherDecision([ok, fatal, { level: 'warn', code: 'deps_missing' }]), 'blocked', fatal.title);
});

test('C961-11 the launcher acts on the decision, never uses sudo, never restores or deletes files', () => {
  const sh = readF(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../start-tropos-demo.command'), 'utf8');
  const code = sh.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
  assert.match(code, /--launcher-state/);
  assert.doesNotMatch(code, /\bsudo\b|git (checkout|restore|reset|clean)|rm -rf|xcodebuild -license|kill /);
  // npm ci appears only inside the install|reinstall branch, after an explicit y.
  const branch = code.slice(code.indexOf('install|reinstall)'), code.indexOf('blocked)'));
  assert.equal((code.match(/npm ci \|\|/g) ?? []).length, 1);
  assert.match(branch, /npm ci \|\|/);
  assert.match(branch, /\[ "\$yn" != "y" \]/);
});
