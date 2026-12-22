// B42: how often does Firefox not open the first page of a new tab? A measurement, not a test, and never merged.
// Each round does what the start of one test in tests/e2e/qa-sweep.spec.ts does: a new context and page, listeners, the
// phone width, then the first navigation. A new browser every 11 rounds, as in one CI job. A round that takes over 20 s is a hang.
import http from 'node:http';
import { createRequire } from 'node:module';
const { firefox, devices } = createRequire(process.cwd() + '/')('playwright');
const HTML = '<!doctype html><meta charset=utf-8><title>x</title><link rel=stylesheet href=/a.css><h1>x</h1><script src=/a.js></script>';
let served = 0;
const srv = http.createServer((q, r) => { if (q.url === '/') served++; r.setHeader('content-type', q.url === '/a.js' ? 'text/javascript' : q.url === '/a.css' ? 'text/css' : 'text/html'); r.end(q.url === '/' ? HTML : ''); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${srv.address().port}/`, end = Date.now() + Number(process.env.MINUTES ?? 8) * 60_000;
let pages = 0, launches = 0, version = ''; const hangs = [], ms = [];
while (Date.now() < end) {
  const b = await firefox.launch(); launches++; version = b.version();
  for (let i = 0; i < 11 && Date.now() < end; i++) {
    const c = await b.newContext({ ...devices['Desktop Firefox'] }), p = await c.newPage(); let asked = 0;
    p.on('request', () => { asked++; }); p.on('console', () => {}); p.on('response', () => {});
    await p.setViewportSize({ width: 390, height: 900 });
    const t = Date.now(), before = served; pages++;
    try { await p.goto(url, { timeout: 20_000 }); ms.push(Date.now() - t); }
    catch (e) { hangs.push({ launch: launches, inBrowser: i + 1, at: p.url(), asked, reachedServer: served - before, error: String(e.message).split('\n')[0].slice(0, 80) }); }
    await c.close().catch(() => {});
  }
  await b.close().catch(() => {});
}
srv.close(); ms.sort((a, b) => a - b);
console.log('RESULT ' + JSON.stringify({ firefox: version, pages, launches, hangs: hangs.length, medianMs: ms[ms.length >> 1], p99Ms: ms[Math.floor(ms.length * 0.99)], maxMs: ms.at(-1) }));
for (const h of hangs.slice(0, 20)) console.log('HANG ' + JSON.stringify(h));
process.exit(0);
