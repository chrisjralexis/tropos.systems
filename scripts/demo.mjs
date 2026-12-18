// npm run demo — the whole Tropos ecosystem on synthetic data with one command (local or private Replit preview).
//   Core API :4000 · Operations :3000 (Experience Centre at /start.html) · Energy :5174 · Transition :5176 · Driver (web) :8081
// Flags:
//   --rebuild   re-export the Driver web build even if it looks current
//   --smoke     start everything, verify health and every Experience Centre link, shut down, exit 0/1
//   --open      open the Experience Centre in the default browser once everything is healthy (C.9.6)
// Development only: refuses to run with TROPOS_ENV staging/production. Never deploy this publicly.
// It never stops processes it did not start: occupied ports are reported, not taken over.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { demoEnv, ignoredSettings } from './demo-env.mjs';

const args = new Set(process.argv.slice(2));
const SMOKE = args.has('--smoke');
// C.9.6: the tested baseline is Node 22; stop early with the fix instead of failing later in a build.
if (Number(process.versions.node.split('.')[0]) < 22) { console.error(`Tropos needs Node.js 22 or newer (found ${process.version}). Run \`node scripts/preflight.mjs\` for guidance.`); process.exit(2); }
if (!existsSync('node_modules/.package-lock.json')) { console.error('Dependencies are not installed. Run `npm ci` in the repository root first (or `node scripts/preflight.mjs` for a full check).'); process.exit(2); }
const env0 = process.env.TROPOS_ENV ?? 'development';
if (!['development', 'test'].includes(env0) || process.env.NODE_ENV === 'production') {
  console.error(`npm run demo is development-only (TROPOS_ENV=${env0}). Use the deployment guide (docs/42) for anything else.`);
  process.exit(2);
}

const APPS = [
  { key: 'api', name: 'Core API', port: 4000, health: '/readyz' },
  { key: 'ops', name: 'Operations', port: 3000, health: '/healthz' },
  { key: 'energy', name: 'Energy', port: 5174, health: '/' },
  { key: 'transition', name: 'Transition', port: 5176, health: '/healthz' },
  { key: 'driver', name: 'Driver (web)', port: 8081, health: '/' },
];

// 1 · Ports: report what is in the way and stop; never kill anything.
const free = (port) => new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
  s.listen(port, '0.0.0.0');
});
const busy = [];
for (const a of APPS) if (!(await free(a.port))) busy.push(a);
if (busy.length) {
  console.error('\nThese ports are already in use, so the demo cannot start:');
  for (const a of busy) console.error(`  :${a.port}  (needed for ${a.name})`);
  console.error('\nStop the other process (for example an earlier `npm run demo` or `npm run dev`), then run this again.');
  console.error('Find it with: lsof -i :<port>   (the demo does not stop processes it did not start)');
  console.error('`node scripts/preflight.mjs` shows which program holds each port.\n');
  process.exit(3);
}

// 2 · Latest builds.
const run = (label, cmdArgs, extraEnv = {}) => {
  process.stdout.write(`• ${label}… `);
  const r = spawnSync('npm', cmdArgs, { stdio: ['ignore', 'pipe', 'pipe'], env: demoEnv(process.env, extraEnv) });
  if (r.status !== 0) { console.log('failed'); console.error(String(r.stdout).slice(-2000), String(r.stderr).slice(-2000)); process.exit(1); }
  console.log('done');
};
const newest = (dir) => { let m = 0; for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(dir, e.name); m = Math.max(m, e.isDirectory() ? newest(p) : statSync(p).mtimeMs); } return m; };
run('Building Operations', ['run', 'build', '-w', 'tropos-operations']);
run('Building Energy', ['run', 'build', '-w', '@tropos/energy']);
run('Building Transition', ['run', 'build', '-w', '@tropos/transition']);
const driverDir = 'apps/driver/dist-demo-live';
const driverStale = !existsSync(`${driverDir}/index.html`) || Math.max(newest('apps/driver/src'), newest('packages/shared/src')) > statSync(`${driverDir}/index.html`).mtimeMs;
if (args.has('--rebuild') || driverStale) run('Exporting Tropos Driver for the web (about a minute)', ['run', 'export:web', '-w', 'tropos-driver', '--', '--clear', '--output-dir', 'dist-demo-live'], { EXPO_PUBLIC_TROPOS_API_URL: '/api' });
else console.log('• Driver web build is current');

// 3 · Start, each in its own process group so shutdown reaches its children and nothing else.
// C.6: the code revision the demonstration runs is reported at /v1/meta ("build") and printed below, so the owner can
// check that the screens reflect the latest commit. Not a secret; never required (falls back to "dev").
let revision = process.env.TROPOS_BUILD_SHA;
if (!revision) { const g = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }); revision = g.status === 0 ? g.stdout.trim() : undefined; }
// C.9.3.7: an isolated, synthetic environment (scripts/demo-env.mjs): shell settings such as DATABASE_URL, cloud, mail,
// OIDC or AI keys are NOT inherited, and integrations are forced off/simulated. The in-process MOCK AI model is on so the
// Energy Copilot can be demonstrated (free, no network).
const env = demoEnv(process.env, revision ? { TROPOS_BUILD_SHA: revision } : {});
const ignored = ignoredSettings();
if (ignored.length) console.log(`• Ignoring ${ignored.length} setting(s) from your shell so the demo stays synthetic: ${ignored.join(', ')}`);
if (revision) console.log(`Tropos demonstration: code revision ${revision} (also shown at http://localhost:4000/v1/meta as "build")`);
const cmds = {
  api: ['npm', ['run', 'start', '-w', '@tropos/core-api'], { PORT: '4000' }],
  ops: ['npm', ['run', 'start', '-w', 'tropos-operations'], { PORT: '3000' }],
  energy: ['npm', ['run', 'start', '-w', '@tropos/energy'], { PORT: '5174' }],
  transition: ['npm', ['run', 'start', '-w', '@tropos/transition'], { PORT: '5176' }],
  driver: ['node', ['scripts/driver-server.mjs', driverDir, '8081'], {}],
};
const kids = new Map();
let stopping = false;
const stop = (code) => {
  if (stopping) return; stopping = true;
  for (const [, p] of kids) { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* already gone */ } }
  setTimeout(() => { for (const [, p] of kids) { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* gone */ } } process.exit(code); }, 4000).unref();
  Promise.all([...kids.values()].map((p) => new Promise((r) => (p.exitCode != null || p.signalCode ? r() : p.once('exit', r))))).then(() => process.exit(code));
};
process.on('SIGINT', () => { console.log('\nStopping the Tropos demo…'); stop(0); });
process.on('SIGTERM', () => stop(0));
process.on('SIGHUP', () => stop(0)); // the terminal window was closed (e.g. the macOS launcher): stop our servers only
for (const a of APPS) {
  const [cmd, a2, e2] = cmds[a.key];
  const p = spawn(cmd, a2, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, ...e2 }, detached: true });
  const tag = (d) => { if (!SMOKE || /error|fail/i.test(String(d))) process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${a.key}] ${l}`).join('\n') + '\n'); };
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  p.on('exit', (code, sig) => { if (!stopping) { console.error(`\n${a.name} stopped unexpectedly (${sig ?? `exit ${code}`}). Shutting the demo down.`); stop(1); } });
  kids.set(a.key, p);
}

// 4 · Wait for each to be healthy and report individually.
const healthy = async (a, ms = 120_000) => {
  const until = Date.now() + ms;
  while (Date.now() < until && !stopping) {
    try { const r = await fetch(`http://127.0.0.1:${a.port}${a.health}`); if (r.ok) return true; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
};
const status = await Promise.all(APPS.map(async (a) => [a, await healthy(a)]));
console.log('\n  Tropos demo status');
for (const [a, ok] of status) console.log(`  ${ok ? '✓' : '✗'} ${a.name.padEnd(13)} http://localhost:${a.port}${ok ? '' : '  (did not become healthy)'}`);
if (status.some(([, ok]) => !ok)) { console.error('\nOne or more applications failed to start; see the log lines above.'); stop(1); }
else if (!SMOKE) {
  console.log('\n  Tropos Experience Centre → http://localhost:3000/start.html  (synthetic data only · Ctrl+C to stop)');
  console.log('  Design System → http://localhost:3000/design-system.html · Corporate website (separate) → npm run preview -w @tropos/website, then http://localhost:4600\n');
  if (args.has('--open')) {
    const url = 'http://localhost:3000/start.html';
    const [cmd, a] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
    try { spawn(cmd, a, { stdio: 'ignore', detached: true }).unref(); } catch { /* no browser opener: the link above is enough */ }
  }
}

// 5 · Smoke: every Experience Centre link resolves, then shut down.
if (SMOKE && !stopping) {
  const fails = [];
  const html = await (await fetch('http://127.0.0.1:3000/start.html')).text();
  const ops = [...html.matchAll(/href="(\/\?[^"#]*)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  const asLinks = [...html.matchAll(/data-as="([^"]+)"/g)].map((m) => m[1]);
  const apiLinks = [...html.matchAll(/data-app="api" data-path="([^"]+)"/g)].map((m) => `/api${m[1]}`);
  // C.9.6: static pages of an app (e.g. Energy's engine-generated sample reports) resolve on that app's own server.
  const PORTS = { energy: 5174, transition: 5176, driver: 8081 };
  for (const m of html.matchAll(/data-app="(energy|transition|driver)" data-path="([^"]+)"/g)) {
    const r = await fetch(`http://127.0.0.1:${PORTS[m[1]]}${m[2]}`); if (!r.ok) fails.push(`${m[1]} ${m[2]} → ${r.status}`);
  }
  for (const p of [...new Set(ops)]) { const r = await fetch(`http://127.0.0.1:3000${p}`); if (!r.ok) fails.push(`Operations ${p} → ${r.status}`); }
  for (const p of apiLinks) { const r = await fetch(`http://127.0.0.1:3000${p}`); if (!r.ok) fails.push(`Operations ${p} → ${r.status}`); }
  for (const p of ['/start.js', '/api/healthz']) { const r = await fetch(`http://127.0.0.1:3000${p}`); if (!r.ok) fails.push(`Operations ${p} → ${r.status}`); }
  for (const email of [...new Set(asLinks)]) {
    const r = await fetch('http://127.0.0.1:5174/api/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    if (!r.ok) fails.push(`Energy persona ${email} → ${r.status}`);
  }
  // Tropos Transition: the app, its API proxy and every Transition persona (separate accounts; no commercial tenancy).
  const trLinks = [...html.matchAll(/data-tr-as="([^"]+)"/g)].map((m) => m[1]);
  for (const p of ['/', '/healthz']) { const r = await fetch(`http://127.0.0.1:5176${p}`); if (!r.ok) fails.push(`Transition ${p} → ${r.status}`); }
  for (const email of [...new Set(trLinks)]) {
    const t = await fetch('http://127.0.0.1:5176/api/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    const me = t.ok ? await fetch('http://127.0.0.1:5176/api/v1/transition/me', { headers: { authorization: `Bearer ${(await t.json()).token}` } }) : null;
    if (!me?.ok) fails.push(`Transition persona ${email} → ${me?.status ?? t.status}`);
  }
  if (!trLinks.length) fails.push('Experience Centre has no Transition persona links');
  for (const p of ['/', '/api/v1/sites']) { const r = await fetch(`http://127.0.0.1:8081${p}`); if (!r.ok) fails.push(`Driver ${p} → ${r.status}`); }
  if ((await fetch('http://127.0.0.1:8081/..%2f..%2fpackage.json')).status === 200 && (await (await fetch('http://127.0.0.1:8081/..%2f..%2fpackage.json')).text()).includes('"workspaces"')) fails.push('Driver server served a file outside its build directory');
  console.log(`\n  Experience Centre links checked: ${ops.length} Operations roles, ${new Set(asLinks).size} Energy and Driver personas, ${new Set(trLinks).size} Transition personas, ${apiLinks.length} API, Driver`);
  if (fails.length) { console.error('  ✗ ' + fails.join('\n  ✗ ')); stop(1); } else { console.log('  ✓ all links resolve; shutting down\n'); stop(0); }
}
