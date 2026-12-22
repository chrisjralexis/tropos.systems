#!/usr/bin/env node
// C.10.2: starts Tropos Driver for the web exactly as documented (`npm run web -w tropos-driver -- --clear`), asks for the
// page and for the application itself, and stops it. Exit 0 only when the application was built from apps/driver.
// Synthetic: the Driver uses its bundled demonstration data. Usage: node scripts/driver-web-check.mjs
import { spawn } from 'node:child_process';
import { portFree } from './preflight.mjs';
import { npmCommand, ownGroup, stopTree, whoHoldsPort } from './platform.mjs';

const URL_ = 'http://localhost:8081', LIMIT_MS = 6 * 60_000;
if (!(await portFree(8081))) { console.error(`Port 8081 is in use. Find the program with: ${whoHoldsPort(8081)}`); process.exit(3); }
const { EXPO_PUBLIC_TROPOS_API_URL: _none, ...env } = process.env;
const p = spawn(...npmCommand(['run', 'web', '-w', 'tropos-driver', '--', '--clear']), { stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, CI: '1', BROWSER: 'none', EXPO_NO_TELEMETRY: '1', EXPO_OFFLINE: '1' }, ...ownGroup() });
let log = '', over = null;
for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { log += d; });
p.on('exit', (code) => { over = `Expo stopped (exit ${code})`; }); p.on('error', (e) => { over = e.message; });

const started = Date.now();
const get = async (path) => { const r = await fetch(URL_ + path, { signal: AbortSignal.timeout(LIMIT_MS) }); return { ok: r.ok, status: r.status, text: await r.text() }; };
let problem = null;
try {
  let page = null;
  while (!page && !over && Date.now() - started < LIMIT_MS) page = await get('/').catch(() => new Promise((r) => setTimeout(() => r(null), 1000)));
  if (!page) throw new Error(over ?? 'the Driver page did not open');
  const src = /<script[^>]+src="([^"]+\.bundle[^"]*)"/.exec(page.text)?.[1]?.replace(/&amp;/g, '&');
  if (!page.ok || !src) throw new Error(`the page has no application (status ${page.status})`);
  if (!src.startsWith('/apps/driver/index')) throw new Error(`the application comes from the wrong place: ${src.split('?')[0]}`);
  const app = await get(src);
  if (!app.ok) throw new Error(`the application did not build (status ${app.status}): ${app.text.slice(0, 600)}`);
  if (!/"App\.tsx"\);/.test(app.text) || /AppEntry/.test(app.text)) throw new Error('the application built is not Tropos Driver');
  console.log(`✓ Tropos Driver starts for the web: ${src.split('?')[0]}, ${(app.text.length / 1e6).toFixed(1)} MB, ${Math.round((Date.now() - started) / 1000)} s (${process.platform}, Node ${process.version})`);
} catch (e) { problem = e.message; }
stopTree(p.pid);
if (problem) { console.error(`✗ ${problem}\n${log.slice(-3000)}`); process.exit(1); }
process.exit(0);
