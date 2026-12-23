import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createServer } from '../server.mjs';

// Fake Core: session exchange, refresh rotation, logout.
let core, ops, opsSecure, base, baseSecure, issued = 0, lastLogoutAuth = null;
const refreshTokens = new Set();
before(async () => {
  core = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    let j = {}; try { j = body ? JSON.parse(body) : {}; } catch { /* CSV body */ }
    res.setHeader('content-type', 'application/json');
    const session = () => { const rt = `rt_${'x'.repeat(30)}${++issued}`; refreshTokens.add(rt); return { accessToken: `at_${issued}`, refreshToken: rt, expiresIn: 900, sessionId: 'ses_1', refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString() }; };
    if (req.url === '/v1/auth/session') return j.idToken === 'good-id-token-000000000000' ? res.end(JSON.stringify(session())) : (res.statusCode = 401, res.end('{"error":{"code":"unauthenticated"}}'));
    if (req.url === '/v1/auth/refresh') { if (!refreshTokens.delete(j.refreshToken)) { res.statusCode = 401; return res.end('{"error":{"code":"unauthenticated"}}'); } return res.end(JSON.stringify(session())); }
    if (req.url === '/v1/auth/logout') { lastLogoutAuth = req.headers.authorization; return res.end('{"signedOut":true}'); }
    if (req.url.startsWith('/v1/energy/sites/esite_x/import')) return res.end(JSON.stringify({ receivedBytes: Buffer.byteLength(body) }));
    if (req.url.startsWith('/v1/energy/sites/esite_x/report')) { res.setHeader('x-report-sha256', 'a'.repeat(64)); return res.end('{}'); }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => core.listen(0, '127.0.0.1', r));
  process.env.TROPOS_API_URL = `http://127.0.0.1:${core.address().port}`;
  ops = createServer(); await new Promise((r) => ops.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${ops.address().port}`;
  opsSecure = createServer({ env: 'staging' }); await new Promise((r) => opsSecure.listen(0, '127.0.0.1', r)); baseSecure = `http://127.0.0.1:${opsSecure.address().port}`;
});
after(async () => { delete process.env.TROPOS_API_URL; for (const s of [ops, opsSecure, core]) await new Promise((r) => s.close(r)); });

const post = (b, path, { body = {}, headers = {} } = {}) => fetch(b + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', ...headers }, body: JSON.stringify(body) });
const cookieOf = (r) => (r.headers.get('set-cookie') ?? '').split(';')[0];

test('CSRF: the custom header is required and cross-site origins are refused', async () => {
  assert.equal((await fetch(base + '/bff/session', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' }, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(base + '/bff/refresh')).status, 405);
});

test('session: refresh token only in an HttpOnly SameSite=Strict cookie, never in the body', async () => {
  const r = await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.accessToken);
  assert.equal(j.refreshToken, undefined);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /^tropos_rt=rt_/);
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\/bff/);
  assert.equal((await post(base, '/bff/session', { body: { idToken: 'bad-token-0000000000000000' } })).status, 401);
});

test('refresh rotates the cookie; a replayed cookie is refused and cleared; logout clears and revokes', async () => {
  const s = await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  const c1 = cookieOf(s);
  const r1 = await post(base, '/bff/refresh', { headers: { cookie: c1 } });
  assert.equal(r1.status, 200);
  const c2 = cookieOf(r1);
  assert.notEqual(c1, c2);
  // From anywhere but this very browser and moment (C.10.8: two tabs of one browser share a renewal; scripts/tests/bff-session.test.mjs).
  const replay = await post(base, '/bff/refresh', { headers: { cookie: c1, 'user-agent': 'another browser' } });
  assert.equal(replay.status, 401);
  assert.match(replay.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await post(base, '/bff/refresh')).status, 401);
  const out = await post(base, '/bff/logout', { headers: { cookie: c2, authorization: 'Bearer at_x' } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(lastLogoutAuth, 'Bearer at_x');
});

test('outside demo the cookie is __Host- prefixed and Secure', async () => {
  const r = await post(baseSecure, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  assert.match(r.headers.get('set-cookie'), /^__Host-tropos_rt=.*; Path=\/; HttpOnly; Secure; SameSite=Strict/);
});

test('proxy: realistic energy CSV imports pass (8 MB limit, same as Core); other bodies stay at 64 KB', async () => {
  const csv = 'timestamp,generation_kwh\n' + '2026-01-01T00:00:00Z,1.25\n'.repeat(120_000); // ~3.2 MB
  const r = await fetch(base + '/api/v1/energy/sites/esite_x/import?dryRun=1', { method: 'POST', headers: { 'content-type': 'text/csv' }, body: csv });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).receivedBytes, Buffer.byteLength(csv));
  const big = await fetch(base + '/api/v1/energy/sites/esite_x/import', { method: 'POST', headers: { 'content-type': 'text/csv' }, body: 'x'.repeat(9 * 1024 * 1024) });
  assert.equal(big.status, 413);
  assert.match((await big.json()).error.message, /8 MB/);
  assert.equal((await fetch(base + '/api/v1/other', { method: 'POST', headers: { 'content-type': 'application/json' }, body: 'x'.repeat(70 * 1024) })).status, 413);
});

test('proxy: a sender of a too large body can finish and then reads why it was refused (B51)', async () => {
  // A browser on an ordinary connection is still sending when the limit is passed. If the server closes then, the answer is
  // lost on macOS and now and then on Linux. So: slowly, 9 MB to the import and 200 KB to any other path.
  const send = (path, size, step) => new Promise((done) => {
    let got = '', error = null, sent = 0;
    const c = net.connect(new URL(base).port, '127.0.0.1');
    c.write(`POST ${path} HTTP/1.1\r\nHost: x\r\nContent-Type: text/csv\r\nContent-Length: ${size}\r\n\r\n`);
    c.on('data', (d) => { got += d; }); c.on('error', (e) => { error = e.code; }); c.on('close', () => done({ got, error, sent }));
    const next = () => { if (c.destroyed || c.readableEnded || sent >= size) return; const n = Math.min(step, size - sent); sent += n; c.write(Buffer.alloc(n, 120), () => setTimeout(next, 2)); };
    next();
  });
  for (const [path, size, step, says] of [['/api/v1/energy/sites/esite_x/import', 9 * 1024 * 1024, 128 * 1024, /8 MB/], ['/api/v1/other', 200 * 1024, 4 * 1024, /too large|larger/]]) {
    const r = await send(path, size, step);
    assert.match(r.got, /^HTTP\/1\.1 413 /, path); assert.match(r.got, says);
    assert.deepEqual({ error: r.error, sent: r.sent }, { error: null, sent: size }, `${path}: the server closed while the body was still being sent`);
  }
  // A sender that does not stop is still cut off.
  const endless = await send('/api/v1/other', 4 * 1024 * 1024, 64 * 1024);
  assert.ok(endless.sent < 4 * 1024 * 1024, `cut off after ${endless.sent} bytes`);
});

test('proxy: the report digest header reaches the browser', async () => {
  const r = await fetch(base + '/api/v1/energy/sites/esite_x/report?format=csv');
  assert.equal(r.headers.get('x-report-sha256'), 'a'.repeat(64));
});
