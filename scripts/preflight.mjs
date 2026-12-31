#!/usr/bin/env node
// C.9.6 §18.1: owner prerequisite check — `node scripts/preflight.mjs` (works BEFORE `npm ci`) or `npm run preflight`.
//
// It only looks; it never installs software, accepts a licence, changes system settings, needs administrator rights,
// deletes anything or stops a process. Each finding says exactly what to do. Exit code 0 = ready (warnings allowed),
// 1 = a blocking problem. Options:
//   --expect <commit>   also check that the checkout is at this commit (the approved release revision)
//   --json              machine-readable output
//   --after-install     also require installed dependencies (used by the macOS launcher before `npm run demo`)
//   --launcher-state    print one word for the launcher (C.9.6.1, C961-11): ready | install | reinstall | blocked.
//                       `install`/`reinstall` only when dependencies are the ONLY blocking problem; anything else
//                       (old Node.js, missing npm, wrong folder, busy ports, production profile) is `blocked`, and
//                       the launcher then offers nothing to install.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statfsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { npmCommand, portFree, startedDirectly, whoHoldsPort } from './platform.mjs';

export const DEMO_PORTS = [
  { port: 3000, name: 'Operations and Experience Centre' }, { port: 4000, name: 'Core API' }, { port: 5174, name: 'Energy' },
  { port: 5176, name: 'Transition' }, { port: 8081, name: 'Driver (web)' }, { port: 5177, name: 'Field Mobile' },
  { port: 15020, name: 'Edge simulator' }, { port: 4010, name: 'Edge uplink' }, { port: 4011, name: 'Edge control' },
];
export const WEBSITE_PORT = { port: 4600, name: 'Corporate website preview (optional)' };
const SENSITIVE = /^(DATABASE_URL|AI_|ANTHROPIC_|OPENAI_|MAIL_|SMTP_|S3_|AWS_|OIDC_|SESSION_SECRET|PAYMENT_|HUAWEI_|SOLAREDGE_|CITRINEOS_|CSMS_|OCM_|OPEN_CHARGE_MAP)/;

/** Parse "v22.11.0" → [22, 11, 0]. */
export const parseVersion = (v) => String(v).replace(/^v/, '').split('.').map((n) => Number.parseInt(n, 10) || 0);

/** Node: 22.13 is the least that the packages of the lockfile accept (React Native, Metro); 23+ usually works but is not what CI tests. */
export function checkNode(version = process.version) {
  const [major, minor = 0] = parseVersion(version);
  if (major < 22 || (major === 22 && minor < 13)) return { level: 'fail', title: `Node.js ${version} is too old: Tropos needs 22.13 or later`, fix: 'Install Node.js 22 LTS from https://nodejs.org (or `nvm install 22`), open a new terminal, and run this check again.' };
  if (major > 22) return { level: 'warn', title: `Node.js ${version} (tested baseline is 22)`, fix: 'It will probably work. If anything fails, switch to Node.js 22 LTS (`nvm use 22`).' };
  return { level: 'ok', title: `Node.js ${version}` };
}

/** Interpret a failed `git --version` on macOS: missing developer tools, or an unaccepted Xcode licence. */
export function explainGitFailure(stderr = '', platform = process.platform) {
  const s = String(stderr);
  if (platform === 'darwin' && /license/i.test(s)) return { level: 'fail', title: 'Git is blocked because the Xcode licence has not been accepted', fix: 'Open Terminal and run `sudo xcodebuild -license` yourself, read it and accept it (Tropos never accepts licences for you). Or install only the Command Line Tools: `xcode-select --install`.' };
  if (platform === 'darwin' && /(xcrun|developer path|CommandLineTools|active developer)/i.test(s)) return { level: 'fail', title: 'Apple Command Line Tools are missing or broken', fix: 'Run `xcode-select --install` and follow the dialog (free, no Apple Developer account needed). If that says they are installed, run `sudo xcode-select --reset`.' };
  return { level: 'fail', title: 'Git is not available', fix: platform === 'darwin' ? 'Run `xcode-select --install` (installs Git with the Command Line Tools).' : 'Install Git from https://git-scm.com/downloads and open a new terminal.' };
}

/** Free disk in bytes for the repository volume (null when the platform does not report it). */
export function freeBytes(dir) { try { const s = statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch { return null; } }

export { portFree };

/** Everything here starts TypeScript with tsx, which puts files and a local socket into the temporary folder. Some restricted computers and sandboxes
 *  allow one or the other not, and tsx then ends with "EPERM … tsx-1000/123.pipe" without a word about the reason. Tried here, in a folder of its own. */
export async function checkTemp(dir = os.tmpdir(), createServer = net.createServer) {
  let own;
  try { own = mkdtempSync(path.join(dir, 'tropos-check-')); }
  catch (e) { return { level: 'fail', title: `The temporary folder ${dir} cannot be written (${e.code})`, fix: 'Set TMPDIR (on Windows TEMP) to a folder that exists and is yours, for example `export TMPDIR="$HOME/tmp"` after `mkdir -p "$HOME/tmp"`. Close the terminal to undo it.' }; }
  try {
    const at = process.platform === 'win32' ? `\\\\.\\pipe\\${path.basename(own)}` : path.join(own, 's');
    const code = await new Promise((resolve) => { const s = createServer().once('error', (e) => resolve(e.code ?? e.message)).once('listening', () => s.close(() => resolve(null))); s.listen(at); });
    if (code) return { level: 'fail', title: `Local sockets are not allowed here (${code}), and \`tsx\` needs one`, fix: 'This comes from a sandbox, a container profile or a security program, not from Tropos: use an ordinary terminal, or allow Unix sockets. To run one TypeScript file all the same: `node --import tsx <file>` (Core: `cd services/core-api`, then `node --import tsx src/server.ts`).' };
    return { level: 'ok', title: `Temporary folder ${dir}` };
  } finally { rmSync(own, { recursive: true, force: true }); }
}

/** What has to be there before anything is built or started. The launchers ask first and stop with the correction, not in the middle of a build. */
export async function stopUnlessReady() {
  const bad = [checkNode(), await checkTemp()].find((r) => r.level === 'fail');
  if (bad) { console.error(`${bad.title}. ${bad.fix}`); process.exit(2); }
  if (!existsSync('node_modules/.package-lock.json')) { console.error('Dependencies are not installed. Run `npm ci` in the repository root first (or `node scripts/preflight.mjs` for a full check).'); process.exit(2); }
}

const sh = (cmd, args, cwd) => {
  try { return { ok: true, out: execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15_000 }).trim() }; }
  catch (e) { return { ok: false, out: String(e.stdout ?? '').trim(), err: String(e.stderr ?? e.message ?? '').trim() }; }
};
const whoHolds = (port) => {
  if (process.platform === 'win32') return null;
  const r = sh('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN']);
  const line = r.ok ? r.out.split('\n')[1] : null;
  return line ? line.split(/\s+/).slice(0, 2).join(' pid ') : null;
};

/**
 * C961-11: compares what is installed with the committed lockfile by content, not by file times (a checkout or a
 * copy changes times without changing dependencies). npm records the installed tree in node_modules/.package-lock.json.
 * Optional packages (platform-specific builds) are skipped: they are legitimately absent on other platforms.
 */
export function dependencyState(root) {
  const lockPath = path.join(root, 'package-lock.json');
  if (!existsSync(lockPath)) return { state: 'no_lockfile' };
  let lock;
  try { lock = JSON.parse(readFileSync(lockPath, 'utf8')); } catch (e) { return { state: 'unreadable', detail: `not valid JSON (${e.message.split('\n')[0]})` }; }
  const instPath = path.join(root, 'node_modules/.package-lock.json');
  if (!existsSync(instPath)) return { state: 'missing', lockfileVersion: lock.lockfileVersion };
  let inst;
  try { inst = JSON.parse(readFileSync(instPath, 'utf8')); } catch { return { state: 'stale', lockfileVersion: lock.lockfileVersion, detail: 'the installed record is damaged' }; }
  const want = Object.entries(lock.packages ?? {}).filter(([k, v]) => k.startsWith('node_modules/') && !v.optional && !v.link);
  const have = inst.packages ?? {};
  const differ = want.filter(([k, v]) => have[k]?.version !== v.version);
  if (differ.length) {
    const [k, v] = differ[0];
    return { state: 'stale', lockfileVersion: lock.lockfileVersion, detail: `${differ.length} package(s) differ, e.g. ${k.replace(/^.*node_modules\//, '')} ${have[k]?.version ?? 'not installed'} → ${v.version}` };
  }
  return { state: 'installed', lockfileVersion: lock.lockfileVersion };
}

/** C961-11: what the launcher may do. Installing is offered only when dependencies are the sole blocking problem. */
export function launcherDecision(results) {
  const blocking = results.filter((r) => r.level === 'fail' && r.code !== 'deps_missing' && r.code !== 'deps_stale');
  if (blocking.length) return 'blocked';
  if (results.some((r) => r.code === 'deps_missing')) return 'install';
  if (results.some((r) => r.code === 'deps_stale')) return 'reinstall';
  return 'ready';
}

export async function runPreflight({ root, expect, afterInstall = false, env = process.env } = {}) {
  const out = [];
  const add = (section, r) => out.push({ section, ...r });

  // System
  add('System', { level: 'ok', title: `${os.type()} ${os.release()} · ${process.arch}` });
  if (process.platform === 'darwin' && process.arch === 'x64') {
    const tr = sh('sysctl', ['-n', 'sysctl.proc_translated']);
    if (tr.ok && tr.out === '1') add('System', { level: 'warn', title: 'Node.js is running under Rosetta (Intel build on Apple Silicon)', fix: 'Install the Apple Silicon (arm64) build of Node.js 22 for better speed; the demo still works.' });
  }
  add('Tools', checkNode());
  const npm = sh(...npmCommand(['--version']));
  add('Tools', npm.ok ? { level: 'ok', title: `npm ${npm.out}` } : { level: 'fail', title: 'npm is not available', fix: 'npm comes with Node.js: reinstall Node.js 22 LTS from https://nodejs.org and open a new terminal.' });
  const git = sh('git', ['--version']);
  add('Tools', git.ok ? { level: 'ok', title: git.out } : explainGitFailure(git.err));

  add('Tools', await checkTemp());

  // Repository
  const pkgPath = path.join(root, 'package.json');
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : null;
  if (!pkg || !Array.isArray(pkg.workspaces) || !existsSync(path.join(root, 'services/core-api'))) {
    add('Repository', { level: 'fail', title: `This is not the Tropos repository root (${root})`, fix: 'cd into the folder that contains package.json, apps/ and services/ (the tropos.systems checkout), then run this again.' });
  } else {
    add('Repository', { level: 'ok', title: `Tropos repository at ${root}` });
    if (path.resolve(process.cwd()) !== path.resolve(root)) add('Repository', { level: 'warn', title: `You are in ${process.cwd()}, not the repository root`, fix: `cd "${root}" before running npm commands.` });
    if (git.ok) {
      const top = sh('git', ['rev-parse', '--show-toplevel'], root);
      if (!top.ok) add('Repository', { level: 'fail', title: 'The folder is not a Git checkout (downloaded as a ZIP?)', fix: 'Clone it instead: `git clone https://github.com/chrisjralexis/tropos.systems.git`, then `cd tropos.systems`.' });
      else {
        const head = sh('git', ['rev-parse', 'HEAD'], root).out;
        const branch = sh('git', ['rev-parse', '--abbrev-ref', 'HEAD'], root).out;
        add('Repository', { level: branch === 'main' || !!expect ? 'ok' : 'warn', title: `Branch ${branch} at ${head.slice(0, 12)}`,
          ...(branch === 'main' || expect ? {} : { fix: `The current build is on main${branch === 'release/1.0' ? ' (release/1.0 stopped at 1.0.0-rc.1 and has no Field or Edge)' : ''}: \`git checkout main\`, then \`git pull --ff-only\`, then \`npm ci\`.` }) });
        if (expect) {
          const want = sh('git', ['rev-parse', `${expect}^{commit}`], root);
          add('Repository', want.ok && want.out === head ? { level: 'ok', title: `At the expected revision ${expect.slice(0, 12)}` }
            : { level: 'fail', title: `Not at the expected revision ${expect}`, fix: want.ok ? `git checkout ${expect}` : 'That commit is not in this checkout. Run `git fetch origin` first.' });
        }
        const dirty = sh('git', ['status', '--porcelain', '--untracked-files=no'], root);
        if (dirty.ok && dirty.out) add('Repository', { level: 'warn', title: `${dirty.out.split('\n').length} file(s) changed locally`, fix: 'Your own changes are kept. If you did not mean to change anything, review with `git status` before updating.' });
      }
    }
    const dep = dependencyState(root);
    if (dep.state === 'no_lockfile') add('Dependencies', { level: 'fail', title: 'package-lock.json is missing', fix: 'It is part of the repository; `git restore package-lock.json` brings back the committed file (it is missing, so nothing of yours is overwritten). Do not regenerate it with `npm install`.' });
    else if (dep.state === 'unreadable') add('Dependencies', { level: 'fail', title: 'package-lock.json cannot be read', fix: `${dep.detail}. Check \`git status\` and \`git diff package-lock.json\`; do not regenerate it.` });
    else {
      add('Dependencies', { level: 'ok', title: `Committed lockfile present (lockfileVersion ${dep.lockfileVersion})` });
      if (dep.state === 'missing') add('Dependencies', { level: afterInstall ? 'fail' : 'warn', code: 'deps_missing', title: 'Dependencies are not installed yet', fix: 'Run `npm ci` in the repository root (installs exactly the committed lockfile; a few minutes the first time).' });
      else if (dep.state === 'stale') add('Dependencies', { level: afterInstall ? 'fail' : 'warn', code: 'deps_stale', title: `Installed dependencies do not match the lockfile (${dep.detail})`, fix: 'Run `npm ci` again: it replaces node_modules with exactly the committed lockfile. Your files are not touched.' });
      else add('Dependencies', { level: 'ok', title: 'Dependencies installed from the lockfile' });
    }
  }

  // Resources
  const free = freeBytes(root);
  if (free != null) add('Resources', free < 2e9 ? { level: 'fail', title: `Only ${(free / 1e9).toFixed(1)} GB free disk`, fix: 'Free at least 3 GB (dependencies and builds need about 2.5 GB).' }
    : free < 4e9 ? { level: 'warn', title: `${(free / 1e9).toFixed(1)} GB free disk`, fix: 'About 3 GB is needed; consider freeing some space.' } : { level: 'ok', title: `${(free / 1e9).toFixed(0)} GB free disk` });
  const mem = os.totalmem() / 1e9;
  add('Resources', mem < 4 ? { level: 'warn', title: `${mem.toFixed(1)} GB memory`, fix: 'The full demo runs several servers; 8 GB is comfortable. Close other applications if it is slow.' } : { level: 'ok', title: `${mem.toFixed(0)} GB memory` });

  // Ports
  for (const p of [...DEMO_PORTS, WEBSITE_PORT]) {
    if (await portFree(p.port)) add('Ports', { level: 'ok', title: `:${p.port} free (${p.name})` });
    else {
      const who = whoHolds(p.port);
      add('Ports', { level: p === WEBSITE_PORT ? 'warn' : 'fail', title: `:${p.port} is in use${who ? ` by ${who}` : ''} (${p.name})`,
        fix: 'Stop that program (for example an earlier `npm run demo` with Ctrl+C). Find it with `' + whoHoldsPort(p.port) + '`. Tropos never stops processes it did not start.' });
    }
  }

  // Environment safety
  const envName = env.TROPOS_ENV ?? 'development';
  if (!['development', 'test'].includes(envName) || env.NODE_ENV === 'production') add('Safety', { level: 'fail', title: `TROPOS_ENV=${envName} / NODE_ENV=${env.NODE_ENV ?? ''}`, fix: 'The demo is development-only. Open a new terminal without these variables (`unset TROPOS_ENV NODE_ENV`).' });
  const sensitive = Object.keys(env).filter((k) => SENSITIVE.test(k)).sort();
  add('Safety', sensitive.length ? { level: 'warn', title: `${sensitive.length} external-service setting(s) in your shell: ${sensitive.join(', ')}`, fix: 'The demo ignores them (it never inherits DATABASE_URL, cloud, mail, AI or connector settings), so nothing real is contacted. No action needed.' }
    : { level: 'ok', title: 'No external-service settings in the shell; the demo stays synthetic' });
  return out;
}

const isMain = startedDirectly(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const expect = argv.includes('--expect') ? argv[argv.indexOf('--expect') + 1] : undefined;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const results = await runPreflight({ root, expect, afterInstall: argv.includes('--after-install') });
  if (argv.includes('--launcher-state')) { process.stdout.write(launcherDecision(results) + '\n'); process.exit(0); }
  if (argv.includes('--json')) process.stdout.write(JSON.stringify(results, null, 2) + '\n');
  else {
    const icon = { ok: '✓', warn: '!', fail: '✗' };
    let section = '';
    console.log('\nTropos prerequisite check (looks only; changes nothing)\n');
    for (const r of results) {
      if (r.section !== section) { section = r.section; console.log(`  ${section}`); }
      console.log(`    ${icon[r.level]} ${r.title}`);
      if (r.fix && r.level !== 'ok') console.log(`        → ${r.fix}`);
    }
    const fails = results.filter((r) => r.level === 'fail').length; const warns = results.filter((r) => r.level === 'warn').length;
    console.log(fails ? `\n  ${fails} problem(s) must be fixed before the demo can run.${warns ? ` ${warns} warning(s).` : ''}\n` : `\n  Ready.${warns ? ` ${warns} warning(s) above.` : ''} Next: ${launcherDecision(results) === 'ready' ? '`npm run demo`' : '`npm ci`, then `npm run demo`'}\n`);
  }
  process.exit(results.some((r) => r.level === 'fail') ? 1 : 0);
}
