#!/usr/bin/env node
// C.10.5 (B51): starts each application alone, exactly as the handbook says (§4.3), asks for its page, stops it, and looks
// whether its port is free again. Tropos Core runs beside the applications, and each must reach it through its own
// /api. Synthetic data only; it stops only what it started. Usage: node scripts/dev-start-check.mjs [name…]
import { spawn } from 'node:child_process';
import { portFree } from './preflight.mjs';
import { npmCommand, ownGroup, stopTree, whoHoldsPort } from './platform.mjs';

const APPS = { api: 4000, energy: 5174, operations: 5175, transition: 5176, field: 5177 };
const LIMIT_MS = 120_000, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const asked = process.argv.slice(2), unknown = asked.filter((x) => !(x in APPS));
if (unknown.length) { console.error(`usage: node scripts/dev-start-check.mjs [${Object.keys(APPS).join('|')}]…`); process.exit(2); }
const names = ['api', ...Object.keys(APPS).filter((x) => x !== 'api' && (!asked.length || asked.includes(x)))];
for (const n of names) if (!(await portFree(APPS[n]))) { console.error(`Port ${APPS[n]} is in use. Find the program with: ${whoHoldsPort(APPS[n])}`); process.exit(3); }

/** Start `npm run dev:<name>` and wait until it answers. */
async function start(name, url) {
  const p = spawn(...npmCommand(['run', `dev:${name}`]), { stdio: ['ignore', 'pipe', 'pipe'], ...ownGroup() });
  const s = { p, log: '', over: null, t: Date.now() };
  for (const o of [p.stdout, p.stderr]) o.on('data', (d) => { s.log = (s.log + d).slice(-4000); });
  p.on('exit', (code) => { s.over = `stopped by itself (exit ${code})`; }); p.on('error', (e) => { s.over = e.message; });
  while (!s.over && Date.now() - s.t < LIMIT_MS) { if (await fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) return s; await wait(300); }
  throw Object.assign(new Error(s.over ?? `no answer at ${url} within ${LIMIT_MS / 1000} s`), { s });
}
async function stop(name, s) {
  stopTree(s.p.pid);
  for (let i = 0; i < 50; i++) { if (await portFree(APPS[name])) return true; await wait(200); }
  return false;
}
let failed = 0, core = null;
const fail = (name, why, s) => { failed += 1; console.error(`✗ dev:${name}: ${why}${s?.log ? `\n${s.log}` : ''}`); };
try { core = await start('api', 'http://localhost:4000/readyz'); console.log(`✓ dev:api answers after ${((Date.now() - core.t) / 1000).toFixed(1)} s`); } catch (e) { fail('api', e.message, e.s); if (e.s) stopTree(e.s.p.pid); }
if (core) for (const name of names.slice(1)) {
  const at = `http://localhost:${APPS[name]}`;
  let s = null;
  try {
    s = await start(name, `${at}/`);
    const secs = ((Date.now() - s.t) / 1000).toFixed(1), page = await (await fetch(`${at}/`)).text();
    const api = await fetch(`${at}/api/readyz`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.status, (e) => e.message);
    if (!/<div id="root"/.test(page)) fail(name, 'the page is not the application', s);
    else if (api !== 200) fail(name, `Tropos Core is not reached through /api (${api})`, s);
    else console.log(`✓ dev:${name} answers after ${secs} s and reaches Tropos Core`);
  } catch (e) { fail(name, e.message, e.s); s ??= e.s ?? null; }
  if (s && !(await stop(name, s))) fail(name, `port ${APPS[name]} is still in use after stopping`);
}
if (core && !(await stop('api', core))) fail('api', 'port 4000 is still in use after stopping');
console.log(failed ? `${failed} problem${failed === 1 ? '' : 's'} on ${process.platform}` : `Every application starts alone and stops again (${process.platform}).`);
process.exit(failed ? 1 : 0);
