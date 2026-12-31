// C.10.2: the launchers start and stop programs on Windows, macOS and Linux; Expo in the wrong folder explains itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { listenHost, npmCommand, ownGroup, portFree, stopTree, tsxCommand, whoHoldsPort } from '../platform.mjs';
import { listenHost as webListenHost } from '../../tools/bff.mjs';
import { DEMO_PORTS, runPreflight } from '../preflight.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

test('npm goes through the command interpreter on Windows and starts directly elsewhere', () => {
  const [cmd, args] = npmCommand(['run', 'build'], 'win32');
  assert.match(cmd, /cmd(\.exe)?$/i); assert.deepEqual(args, ['/d', '/s', '/c', 'npm', 'run', 'build']);
  assert.deepEqual(npmCommand(['run', 'build'], 'linux'), ['npm', ['run', 'build']]);
  assert.match(whoHoldsPort(4000, 'win32'), /Get-NetTCPConnection -LocalPort 4000/); assert.equal(whoHoldsPort(4000, 'darwin'), 'lsof -i :4000');
});

test('npm and tsx really start on this computer', () => {
  const npm = spawnSync(...npmCommand(['--version']), { encoding: 'utf8' });
  assert.equal(npm.status, 0, String(npm.error ?? npm.stderr)); assert.match(npm.stdout, /^\d+\.\d+/);
  const tsx = spawnSync(...tsxCommand(['--version']), { encoding: 'utf8' });
  assert.equal(tsx.status, 0, String(tsx.error ?? tsx.stderr));
});

test('stopping a program stops what it started; on Windows only that program\'s tree is named', async () => {
  const calls = [];
  stopTree(4242, 'SIGTERM', 'win32', (...a) => calls.push(a));
  assert.deepEqual(calls.map(([c, a]) => [c, a]), [['taskkill', ['/PID', '4242', '/T', '/F']]]);
  const parent = spawn(process.execPath, ['-e', `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});console.log(c.pid);setInterval(()=>{},1000)`], { stdio: ['ignore', 'pipe', 'inherit'], ...ownGroup() });
  const child = Number(await new Promise((ok) => parent.stdout.once('data', (d) => ok(String(d).trim()))));
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.ok(alive(child));
  const gone = new Promise((ok) => parent.once('exit', ok));
  stopTree(parent.pid); await gone;
  for (let i = 0; i < 50 && alive(child); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(alive(child), false);
});

test('the start-up scripts use these helpers only', () => {
  for (const f of ['scripts/demo.mjs', 'scripts/demo-edge.mjs', 'scripts/dev-all.mjs', 'scripts/preflight.mjs', 'scripts/driver-web-check.mjs', 'scripts/driver-server.mjs', 'scripts/dev-start-check.mjs', 'scripts/e2e-prepare.mjs', 'scripts/test-workspaces.mjs']) {
    const s = read(f);
    assert.doesNotMatch(s, /(spawn|spawnSync|execFileSync|sh)\(\s*'(npm|npx)/, f);
    assert.doesNotMatch(s, /\.bin\/|process\.kill\(-|import\.meta\.url\)\.pathname/, f);
  }
});

test('a script does its work wherever the repository is: on a Windows drive, or in a folder with a space in its name (B51)', () => {
  // Compared or used as text, a file URL is not a path there. test-workspaces.mjs then ran no test and reported success.
  const all = execFileSync('git', ['ls-files', '*.mjs', '*.ts'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /^(scripts|tools|tests|apps|services|packages)\//.test(f) && f !== 'scripts/tests/platform.test.mjs');
  assert.ok(all.length > 300);
  for (const f of all) assert.doesNotMatch(read(f), /=== `file:\/\/|`file:\/\/\$\{process|import\.meta\.url\)\.pathname/, `${f}: use fileURLToPath or pathToFileURL`);
  for (const f of all.filter((x) => /^(apps\/driver\/)?scripts\/[^/]+\.mjs$/.test(x) && x !== 'scripts/platform.mjs')) assert.doesNotMatch(read(f), /(===|&&) .*process\.argv\[1\]|process\.argv\[1\]\)? ===/, `${f}: use startedDirectly`);

  const dir = path.join(mkdtempSync(path.join(os.tmpdir(), 'tropos-')), 'My projects');
  mkdirSync(path.join(dir, 'apps/one'), { recursive: true });
  for (const f of ['test-workspaces.mjs', 'platform.mjs']) copyFileSync(path.join(root, 'scripts', f), path.join(dir, f));
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', workspaces: ['apps/*'] }));
  const run = (script) => { writeFileSync(path.join(dir, 'apps/one/package.json'), JSON.stringify({ name: 'one', version: '1.0.0', scripts: { test: script } })); return spawnSync(process.execPath, [path.join(dir, 'test-workspaces.mjs')], { cwd: dir, encoding: 'utf8' }); };
  const failing = run('node -e "process.exit(3)"');
  assert.notEqual(failing.status, 0, failing.stdout); assert.match(failing.stderr, /one: tests failed/);
  assert.equal(run('node -e "0"').status, 0);
  // The same behind a symbolic link (the temporary folder of macOS is one). Windows lets only administrators make them.
  if (process.platform !== 'win32') {
    const link = `${dir} link`; symlinkSync(dir, link);
    writeFileSync(path.join(dir, 'apps/one/package.json'), JSON.stringify({ name: 'one', version: '1.0.0', scripts: { test: 'node -e "process.exit(3)"' } }));
    assert.notEqual(spawnSync(process.execPath, [path.join(link, 'test-workspaces.mjs')], { cwd: link }).status, 0);
  }
});

test('Expo started in the repository root names the right command instead of a missing App', () => {
  const require = createRequire(import.meta.url);
  assert.throws(() => require('../../app.config.js'), (e) => {
    assert.match(e.message, /apps\/driver/);
    for (const [, name] of e.message.matchAll(/npm run ([\w:]+)/g)) assert.ok(JSON.parse(read('package.json')).scripts[name], name);
    return /npm run dev:driver/.test(e.message);
  });
  assert.match(read('docs/handbook/04-local-setup.md'), /### If Tropos does not start/);
  // The Driver itself has its own settings and entry, so the message above can never stop it.
  const driver = JSON.parse(read('apps/driver/package.json'));
  assert.equal(driver.main, 'index.ts'); assert.ok(existsSync(path.join(root, 'apps/driver/index.ts')) && existsSync(path.join(root, 'apps/driver/app.json')));
  assert.match(JSON.parse(read('package.json')).scripts['dev:driver'], /-w tropos-driver/);
});

test('the prerequisite check looks at every port the demo uses', () => {
  const demo = [...read('scripts/demo.mjs').matchAll(/port: (\d+), health/g)].map((m) => Number(m[1]));
  const edge = [...read('scripts/demo-edge.mjs').match(/EDGE_PORTS = \{([^}]+)\}/)[1].matchAll(/\d+/g)].map((m) => Number(m[0]));
  assert.ok(demo.length >= 6 && edge.length === 3);
  assert.deepEqual(DEMO_PORTS.map((p) => p.port).sort(), [...demo, ...edge].sort());
});

test('a copy on the old release branch is told how to get the current build; main is not', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'c102-preflight-'));
  mkdirSync(path.join(dir, 'services/core-api'), { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ workspaces: ['services/*'] }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'synthetic');
  const branch = async () => (await runPreflight({ root: dir, env: {} })).find((r) => /^Branch /.test(r.title));
  assert.equal((await branch()).level, 'ok');
  git('checkout', '-q', '-b', 'release/1.0');
  const old = await branch();
  assert.equal(old.level, 'warn'); assert.match(old.fix, /git checkout main/); assert.match(old.fix, /no Field or Edge/);
});

test('Stage 5: what a developer starts is open to this computer only, unless somebody says otherwise; a container listens everywhere', () => {
  assert.equal(listenHost({}), '127.0.0.1'); assert.equal(listenHost({ HOST: '0.0.0.0' }), '0.0.0.0'); assert.equal(listenHost({ REPL_ID: 'x' }), '0.0.0.0');
  assert.equal(listenHost({ HOST: 'my-computer.local' }), '127.0.0.1', 'some shells put the name of the computer there');
  assert.equal(webListenHost(undefined, {}), '0.0.0.0'); assert.equal(webListenHost(undefined, { HOST: '127.0.0.1' }), '127.0.0.1');
  for (const a of ['energy', 'field', 'operations', 'transition']) {
    assert.match(read(`apps/${a}/vite.config.ts`), /strictPort: true, host/, a); assert.doesNotMatch(read(`apps/${a}/package.json`), /0\.0\.0\.0/, a); assert.match(read(`apps/${a}/server.mjs`), /listen\(port, listenHost\(\)/, a);
  }
});
test('Stage 5: a port that is taken for this computer only is taken', async () => {
  const s = net.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const { port } = s.address();
  assert.equal(await portFree(port), false); await new Promise((r) => s.close(r)); assert.equal(await portFree(port), true);
});
