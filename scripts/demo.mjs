// npm run demo — the whole Tropos ecosystem on synthetic data with one command (local or private Replit preview).
//   Core API :4000 · Operations :3000 (Experience Centre at /start.html) · Energy :5174 · Transition :5176 · Driver (web) :8081
//   Field Mobile :5177 · Edge laboratory (C.9I): synthetic Modbus simulator 127.0.0.1:15020, local uplink :4010, control :4011
// Flags:
//   --no-edge   do not start the Edge laboratory (simulator, demonstration gateway and agent)
//   --rebuild   re-export the Driver web build even if it looks current
//   --smoke     start everything, verify health and every Experience Centre link, shut down, exit 0/1
//   --open      open the Experience Centre in the default browser once everything is healthy (C.9.6)
// Development only: refuses to run with TROPOS_ENV staging/production. Never deploy this publicly.
// It never stops processes it did not start: occupied ports are reported, not taken over.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { demoEnv, ignoredSettings } from './demo-env.mjs';
import { checkNode } from './preflight.mjs';
import { EDGE_PORTS, startEdgeLab } from './demo-edge.mjs';
import { seedJourneys } from './demo-journeys.mjs';
import { listenHost, npmCommand, ownGroup, portFree, stopTree, whoHoldsPort } from './platform.mjs';

const args = new Set(process.argv.slice(2));
const SMOKE = args.has('--smoke');
const EDGE = !args.has('--no-edge');
// C.9.6: the tested baseline is Node 22; stop early with the fix instead of failing later in a build.
{ const n = checkNode(); if (n.level === 'fail') { console.error(`${n.title}. ${n.fix}`); process.exit(2); } }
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
  { key: 'field', name: 'Field Mobile', port: 5177, health: '/healthz' },
];
// The Edge laboratory's loopback ports are checked too, so a stale run is reported rather than half-started.
const EDGE_NEEDS = EDGE ? [
  { name: 'Edge simulator', port: EDGE_PORTS.simulator }, { name: 'Edge uplink relay', port: EDGE_PORTS.uplink }, { name: 'Edge control', port: EDGE_PORTS.control },
] : [];

// 1 · Ports: report what is in the way and stop; never kill anything.
const busy = [];
for (const a of [...APPS, ...EDGE_NEEDS]) if (!(await portFree(a.port))) busy.push(a);
if (busy.length) {
  console.error('\nThese ports are already in use, so the demo cannot start:');
  for (const a of busy) console.error(`  :${a.port}  (needed for ${a.name})`);
  console.error('\nStop the other process (for example an earlier `npm run demo` or `npm run dev`), then run this again.');
  console.error(`Find it with: ${whoHoldsPort('<port>')}   (the demo does not stop processes it did not start)`);
  console.error('`node scripts/preflight.mjs` shows which program holds each port.\n');
  process.exit(3);
}

// 2 · Latest builds: the real (production) ones. The development setting of the demo is for its servers only; a build that
// inherits it is a different application (Field Mobile without its offline start, development React everywhere).
const run = (label, cmdArgs, extraEnv = {}) => {
  process.stdout.write(`• ${label}… `);
  const r = spawnSync(...npmCommand(cmdArgs), { stdio: ['ignore', 'pipe', 'pipe'], env: demoEnv(process.env, { NODE_ENV: 'production', ...extraEnv }) });
  if (r.error) { console.log('failed'); console.error(`npm could not be started: ${r.error.message}`); process.exit(1); }
  if (r.status !== 0) { console.log('failed'); console.error(String(r.stdout).slice(-2000), String(r.stderr).slice(-2000)); process.exit(1); }
  console.log('done');
};
const newest = (dir) => { let m = 0; for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = path.join(dir, e.name); m = Math.max(m, e.isDirectory() ? newest(p) : statSync(p).mtimeMs); } return m; };
run('Building Operations', ['run', 'build', '-w', 'tropos-operations']);
run('Building Energy', ['run', 'build', '-w', '@tropos/energy']);
run('Building Transition', ['run', 'build', '-w', '@tropos/transition']);
run('Building Field Mobile', ['run', 'build', '-w', '@tropos/field']);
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
const HOST = listenHost(), env = demoEnv(process.env, { HOST, ...(revision ? { TROPOS_BUILD_SHA: revision } : {}) });
if (HOST !== '127.0.0.1') console.log(`• Listening on ${HOST}: whoever reaches this computer over the network can open the demonstration as any of its accounts, without a password. Use it in a network that you trust.`);
const ignored = ignoredSettings();
if (ignored.length) console.log(`• Ignoring ${ignored.length} setting(s) from your shell so the demo stays synthetic: ${ignored.join(', ')}`);
if (revision) console.log(`Tropos demonstration: code revision ${revision} (also shown at http://localhost:4000/v1/meta as "build")`);
const cmds = {
  // C.9I: the guided journeys, the Edge laboratory and persona links sign in many synthetic accounts in the first minute;
  // the sign-in rate limit is raised for this local, development-only process (as the browser-test configuration does).
  // C.10.6: so is the general one. Every application and every tab here shares one address, and moving quickly through a few
  // screens used up its 300 requests a minute; screens then failed with "Too many requests". Deployments keep their limits.
  api: ['npm', ['run', 'start', '-w', '@tropos/core-api'], { PORT: '4000', AUTH_RATE_LIMIT_PER_MIN: '300', RATE_LIMIT_PER_MIN: '6000', RATE_LIMIT_PER_USER_PER_MIN: '6000' }],
  ops: ['npm', ['run', 'start', '-w', 'tropos-operations'], { PORT: '3000' }],
  energy: ['npm', ['run', 'start', '-w', '@tropos/energy'], { PORT: '5174' }],
  transition: ['npm', ['run', 'start', '-w', '@tropos/transition'], { PORT: '5176' }],
  driver: ['node', ['scripts/driver-server.mjs', driverDir, '8081'], {}],
  field: ['npm', ['run', 'start', '-w', '@tropos/field'], { PORT: '5177' }],
};
const kids = new Map();
let stopping = false;
let edgeLab = null;
const stop = (code) => {
  if (stopping) return; stopping = true;
  void edgeLab?.cleanup();
  for (const [, p] of kids) stopTree(p.pid);
  setTimeout(() => { for (const [, p] of kids) stopTree(p.pid, 'SIGKILL'); process.exit(code); }, 4000).unref();
  Promise.all([...kids.values()].map((p) => new Promise((r) => (p.exitCode != null || p.signalCode ? r() : p.once('exit', r))))).then(() => process.exit(code));
};
process.on('SIGINT', () => { console.log('\nStopping the Tropos demo…'); stop(0); });
process.on('SIGTERM', () => stop(0));
process.on('SIGHUP', () => stop(0)); // the terminal window was closed (e.g. the macOS launcher): stop our servers only
for (const a of APPS) {
  const [cmd, a2, e2] = cmds[a.key];
  const p = spawn(...(cmd === 'npm' ? npmCommand(a2) : [process.execPath, a2]), { stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, ...e2 }, ...ownGroup() });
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
// 4b · The Edge laboratory starts once Core is healthy. Its children are not fatal to the demo: if the laboratory fails,
// the reason is printed and every application keeps running.
let edgeNote = EDGE ? 'not started' : 'off (--no-edge)';
let journeys = null, journeyNote = 'not prepared';
if (status.every(([, ok]) => ok)) {
  try { journeys = await seedJourneys(); journeyNote = `delegation approved by the customer; visit ${journeys.visitId} assigned to the field technician`; }
  catch (e) { journeyNote = `not prepared (${e instanceof Error ? e.message : e})`; }
}
if (EDGE && status.every(([, ok]) => ok)) {
  const spawnManaged = (key, cmd, a2, e2) => {
    const p = spawn(cmd, a2, { stdio: ['ignore', 'pipe', 'pipe'], env: e2, ...ownGroup() });
    const tag = (d) => { if (!SMOKE || /error|fail/i.test(String(d))) process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${key}] ${l}`).join('\n') + '\n'); };
    p.stdout.on('data', tag); p.stderr.on('data', tag);
    p.on('exit', (code, sig) => { if (!stopping) console.error(`\n${key} stopped (${sig ?? `exit ${code}`}); the applications keep running.`); });
    kids.set(key, p);
  };
  try { edgeLab = await startEdgeLab({ env, spawnManaged }); edgeNote = `running · gateway ${edgeLab.gatewayId} · simulator 127.0.0.1:${EDGE_PORTS.simulator} · uplink: npm run demo:edge -- offline|online`; }
  catch (e) { edgeNote = `failed to start (${e instanceof Error ? e.message : e}); applications unaffected`; }
}
const versionOf = (dir) => { try { return JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')).version; } catch { return '?'; } };
const DIRS = { api: 'services/core-api', ops: 'apps/operations', energy: 'apps/energy', transition: 'apps/transition', driver: 'apps/driver', field: 'apps/field' };
console.log(`\n  Tropos demo status · ecosystem ${versionOf('.')} · revision ${revision ?? 'unavailable'}`);
for (const [a, ok] of status) console.log(`  ${ok ? '✓' : '✗'} ${a.name.padEnd(13)} ${versionOf(DIRS[a.key]).padEnd(14)} http://localhost:${a.port}${ok ? '' : '  (did not become healthy)'}`);
console.log(`  ${edgeLab ? '✓' : EDGE ? '✗' : '–'} ${'Edge lab'.padEnd(13)} ${versionOf('services/edge-agent').padEnd(14)} ${edgeNote}`);
console.log(`  ${journeys ? '✓' : '✗'} ${'Journeys'.padEnd(13)} ${''.padEnd(14)} ${journeyNote}`);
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
  // C.9I: Field Mobile, its personas, and the Edge laboratory (gateway active and delivering).
  const fieldLinks = [...html.matchAll(/data-field-as="([^"]+)"/g)].map((m) => m[1]);
  for (const p of ['/', '/healthz']) { const r = await fetch(`http://127.0.0.1:5177${p}`); if (!r.ok) fails.push(`Field ${p} → ${r.status}`); }
  for (const email of [...new Set(fieldLinks)]) {
    const t = await fetch('http://127.0.0.1:5177/api/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    if (!t.ok) fails.push(`Field persona ${email} → ${t.status}`);
  }
  if (!fieldLinks.length) fails.push('Experience Centre has no Field persona links');
  // Field Mobile must be able to open without a connection: its page registers the service worker only in a production build.
  const fieldPage = await (await fetch('http://127.0.0.1:5177/')).text();
  const fieldCode = (await Promise.all([...fieldPage.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map(async (m) => (await fetch(`http://127.0.0.1:5177${m[1]}`)).text()))).join('');
  if (!fieldCode.includes('/sw.js') || !(await fetch('http://127.0.0.1:5177/sw.js')).ok) fails.push('Field Mobile cannot start offline (not a production build)');
  if (!journeys) fails.push(`Journey fixtures: ${journeyNote}`);
  if (EDGE) {
    if (!edgeLab) fails.push(`Edge laboratory: ${edgeNote}`);
    else {
      const t = await (await fetch('http://127.0.0.1:4000/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'energy.manager@example.invalid' }) })).json();
      let seen = false;
      for (let i = 0; i < 60 && !seen; i++) {
        const g = await (await fetch(`http://127.0.0.1:4000/v1/edge/gateways/${edgeLab.gatewayId}`, { headers: { authorization: `Bearer ${t.token}` } })).json();
        seen = g.gateway?.status === 'active' && (g.mappings ?? []).some((m) => m.lastObservedAt);
        if (!seen) await new Promise((r) => setTimeout(r, 1000));
      }
      if (!seen) fails.push('Edge laboratory: no telemetry from the demonstration gateway within 60 s');
    }
  }
  if ((await fetch('http://127.0.0.1:8081/..%2f..%2fpackage.json')).status === 200 && (await (await fetch('http://127.0.0.1:8081/..%2f..%2fpackage.json')).text()).includes('"workspaces"')) fails.push('Driver server served a file outside its build directory');
  console.log(`\n  Experience Centre links checked: ${ops.length} Operations roles, ${new Set(asLinks).size} Energy and Driver personas, ${new Set(trLinks).size} Transition personas, ${new Set(fieldLinks).size} Field personas, ${apiLinks.length} API, Driver${EDGE ? ', Edge laboratory telemetry' : ''}`);
  if (fails.length) { console.error('  ✗ ' + fails.join('\n  ✗ ')); stop(1); } else { console.log('  ✓ all links resolve; shutting down\n'); stop(0); }
}
