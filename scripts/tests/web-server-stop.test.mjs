// C.10.8: a web server that is updated finishes what it is doing and then ends. Found in the staging rehearsal: Docker had to kill it after
// twenty seconds, in the middle of its requests. Each server runs as a process of its own, with a stand-in for Core.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

let core, api, arrived; const kids = [];
before(async () => {
  core = createServer((req, res) => { arrived?.(); setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"slow":true}'); }, 700); });
  await new Promise((ok) => core.listen(0, '127.0.0.1', ok)); api = `http://127.0.0.1:${core.address().port}`;
});
after(() => { core.closeAllConnections(); core.close(); for (const k of kids) k.kill('SIGKILL'); });
const port = () => new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });

for (const app of ['operations', 'energy', 'transition', 'field']) test(`${app}: the running request is answered, then the server ends by itself`, { skip: process.platform === 'win32' && 'Windows has no SIGTERM', timeout: 20_000 }, async () => {
  const p = await port(), kid = spawn(process.execPath, [`apps/${app}/server.mjs`], { env: { ...process.env, PORT: String(p), TROPOS_API_URL: api }, stdio: 'ignore' }); kids.push(kid);
  for (let i = 0; i < 100; i++) { if (await fetch(`http://127.0.0.1:${p}/healthz`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 50)); }
  const reached = new Promise((ok) => { arrived = ok; }), slow = fetch(`http://127.0.0.1:${p}/api/v1/meta`); await reached;
  const ended = new Promise((ok) => kid.on('exit', (code, signal) => ok({ code, signal }))), t = Date.now(); kid.kill('SIGTERM');
  assert.deepEqual(await (await slow).json(), { slow: true }); assert.deepEqual(await ended, { code: 0, signal: null }); assert.ok(Date.now() - t < 5_000);
  await assert.rejects(fetch(`http://127.0.0.1:${p}/healthz`));
});
