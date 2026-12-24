// C.11B: the web servers pass the copy of an organisation on piece by piece, and a copy that broke off stays broken.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { proxyApi } from '../../tools/bff.mjs';

let answer; const open = [];
const listen = async (handler) => { const s = http.createServer(handler).listen(0, '127.0.0.1'); await once(s, 'listening'); open.push(s); return s.address().port; };
const core = await listen((req, res) => { req.resume(); answer(res); });
const web = await listen((req, res) => proxyApi(req, res, new URL(req.url, 'http://x').pathname, `http://127.0.0.1:${core}`));
after(() => open.forEach((s) => { s.closeAllConnections(); s.close(); }));
const ask = (path = '/api/v1/organisation/export') => new Promise((ok, no) => { const r = http.request({ port: web, host: '127.0.0.1', path, method: 'POST' }, ok); r.on('error', no); r.end('{}'); });
const zip = { 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="a.zip"' };

test('the first piece arrives before the last is made, with name and type of the file', async () => {
  let end; answer = (res) => { res.writeHead(200, zip); res.write('first'); end = () => res.end(' last'); };
  const r = await ask(); const [piece] = await once(r, 'data'); assert.equal(String(piece), 'first'); assert.equal(r.headers['content-disposition'], zip['content-disposition']); assert.equal(r.headers['cache-control'], 'no-store');
  end(); let rest = ''; for await (const c of r) rest += c; assert.equal(rest, ' last');
});
test('a copy that breaks off is an error for the browser, never a short file', async () => {
  answer = (res) => { res.writeHead(200, zip); res.write('half of it'); setTimeout(() => res.destroy(), 50); };
  const r = await ask(); await assert.rejects(async () => { for await (const c of r) void c; }, /aborted|terminated|ECONNRESET/);
});
test('a slow reader slows Core down; the web server does not collect the file in its memory', async () => {
  let sent = 0, full = false; const piece = Buffer.alloc(1024 * 1024), ALL = 300;
  answer = async (res) => { res.writeHead(200, zip); for (let i = 0; i < ALL && !res.destroyed; i++) { sent++; if (!res.write(piece)) { full = true; await Promise.race([once(res, 'drain'), once(res, 'close')]); } } res.end(); };
  const r = await ask(); r.pause(); await new Promise((ok) => setTimeout(ok, 700)); assert.ok(full); assert.ok(sent < 60, `${sent} MB were taken although nobody read`);
  let n = 0; for await (const c of r) n += c.length; assert.equal(n, ALL * piece.length);
});
test('a refusal is an ordinary answer', async () => {
  answer = (res) => { res.writeHead(429, { 'content-type': 'application/json' }); res.end('{"error":{"code":"rate_limited"}}'); };
  const r = await ask(); let t = ''; for await (const c of r) t += c; assert.equal(r.statusCode, 429); assert.equal(JSON.parse(t).error.code, 'rate_limited');
});
