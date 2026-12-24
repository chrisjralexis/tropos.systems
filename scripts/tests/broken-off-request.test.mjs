// C.11B: a request that breaks off on its way ends that request, not the server. Each web server runs as in a container, as a process of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const free = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = (port) => new Promise((ok) => { const r = http.get({ port, host: '127.0.0.1', path: '/healthz' }, (a) => { a.resume(); ok(true); }); r.on('error', () => ok(false)); });
/** Announces more than it sends, and goes away. */
const breakOff = (port, at) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1', () => { s.write(`POST ${at} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nContent-Type: application/json\r\nContent-Length: 50\r\n\r\n{`); setTimeout(() => { s.destroy(); ok(); }, 100); }); s.on('error', ok); });

for (const [name, file, paths] of [['Energy', 'apps/energy/server.mjs', ['/api/v1/me', '/bff/session']], ['Operations', 'apps/operations/server.mjs', ['/api/v1/me', '/bff/session']], ['Field', 'apps/field/server.mjs', ['/api/v1/me', '/bff/session']],
  ['Transition', 'apps/transition/server.mjs', ['/api/v1/me', '/bff/session']], ['Driver in a browser', 'scripts/driver-server.mjs', ['/api/v1/me']], ['the way in for gateways', 'tools/edge-ingress.mjs', ['/v1/edge/telemetry', '/v1/edge/enrol']]]) {
  test(`${name}: a request that breaks off does not end the server`, async () => {
    const port = await free(); let said = '';
    const p = spawn(process.execPath, [path.join(ROOT, file)], { env: { ...process.env, PORT: String(port), DRIVER_PORT: String(port), TROPOS_API_URL: 'http://127.0.0.1:9' }, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stderr.on('data', (d) => { said += d; }); let ended = null; p.once('exit', (c) => { ended = c; });
    try {
      for (let i = 0; i < 100 && ended === null && !(await alive(port)); i++) await wait(100);
      assert.equal(ended, null, `it did not start: ${said.slice(0, 500)}`);
      for (const at of paths) { await breakOff(port, at); await wait(200); assert.equal(ended, null, `${at}: ${said.slice(0, 400)}`); assert.ok(await alive(port), at); }
    } finally { p.kill('SIGKILL'); }
  });
}

test('a fault in one request is answered, or cuts that connection, and is written down without what stood in the query', async (t) => {
  const { guarded } = await import('../../tools/bff.mjs'), lines = []; t.mock.method(console, 'error', (l) => lines.push(l));
  const s = http.createServer(guarded(async (req, res) => { if (req.url.startsWith('/late')) res.write('half'); throw new Error('SYNTHETIC fault'); })).listen(0, '127.0.0.1'); await new Promise((ok) => s.once('listening', ok));
  const ask = (p) => fetch(`http://127.0.0.1:${s.address().port}${p}`).then(async (r) => [r.status, await r.text()]);
  try {
    assert.deepEqual(await ask('/x?code=secret'), [500, 'Something went wrong']); await assert.rejects(ask('/late'));
    assert.equal(lines.length, 2); assert.match(lines[0], /"path":"\/x"/); assert.doesNotMatch(lines.join(), /secret/);
  } finally { s.closeAllConnections(); s.close(); }
});
