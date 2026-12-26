// The Edge ingress: only the four machine paths, everything signed passes unchanged, limits, and never a false success.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { createIngress, createLimiter, FORWARDED_HEADERS, MAX_BATCH_BYTES, DISCARD_BYTES, ROUTES } from '../../tools/edge-ingress.mjs';

const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));
async function setup(t, { env = {}, handler } = {}) {
  const seen = [];
  const core = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
    if (handler) return handler(req, res);
    res.writeHead(200, { 'content-type': 'application/json', 'x-correlation-id': 'corr-12345678', 'set-cookie': 'a=b' }); res.end('{"ok":true}');
  });
  const corePort = await listen(core);
  const ingress = createIngress({ apiBase: `http://127.0.0.1:${corePort}`, env, log: () => {} });
  const port = await listen(ingress);
  t.after(() => { for (const s of [core, ingress]) { s.closeAllConnections(); s.close(); } });
  /** Raw request: fetch() would normalise the paths under test. */
  const send = (method, target, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, host: '127.0.0.1', method, path: target, headers }, async (res) => { const c = []; for await (const x of res) c.push(x); resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(c).toString() }); });
    r.on('error', reject); r.end(body);
  });
  return { send, seen, port, core };
}

test('the limit and the header names are those of the protocol', () => {
  const src = readFileSync(new URL('../../packages/edge-protocol/src/index.ts', import.meta.url), 'utf8');
  assert.match(src, /MAX_BATCH_BYTES = 256 \* 1024;/); assert.equal(MAX_BATCH_BYTES, 256 * 1024);
  for (const h of [...src.match(/SIGNATURE_HEADERS = \{([^}]+)\}/)[1].matchAll(/'(x-[a-z-]+)'/g)].map((m) => m[1])) assert.ok(FORWARDED_HEADERS.includes(h), h);
});

test('only the four machine routes exist; people\'s Edge routes, other API routes and look-alike paths are 404', async (t) => {
  const { send, seen } = await setup(t);
  for (const [m, p] of [['GET', '/'], ['GET', '/v1/meta'], ['GET', '/readyz'], ['GET', '/v1/edge/gateways'], ['POST', '/v1/edge/gateways'], ['POST', '/v1/edge/gateways/egw_a/approve'], ['GET', '/v1/edge/observations'],
    ['POST', '/v1/auth/session'], ['GET', '/v1/edge/telemetry'], ['PUT', '/v1/edge/telemetry'], ['POST', '/v1/edge/config'], ['POST', '/api/v1/edge/telemetry'], ['POST', '/v1/edge/telemetry/'], ['POST', '/v1/edge/telemetry?x=1'],
    ['POST', '//v1/edge/telemetry'], ['POST', '/v1/edge/../edge/telemetry'], ['POST', '/v1/edge/%74elemetry'], ['POST', '/v1/edge/telemetry%2f..%2fgateways'], ['POST', '/V1/edge/telemetry'], ['GET', '/constructor'], ['POST', 'http://169.254.169.254/v1/edge/telemetry']])
    assert.equal((await send(m, p)).status, 404, `${m} ${p}`);
  assert.equal(seen.length, 0);
  assert.equal(Object.keys(ROUTES).length, 4);
});

test('method, path, body bytes and signature headers pass unchanged; sessions and tenant headers never pass', async (t) => {
  const { send, seen } = await setup(t);
  const body = Buffer.from('{ "protocol":1,  "unit":"°C" }\n');
  const sig = { 'x-tropos-gateway': 'egw_synthetic01', 'x-tropos-timestamp': '2026-12-21T00:00:00.000Z', 'x-tropos-nonce': 'n'.repeat(24), 'x-tropos-signature': 'c2ln' };
  const r = await send('POST', '/v1/edge/telemetry', { body, headers: { ...sig, 'content-type': 'application/json', authorization: 'Bearer x', cookie: '__Host-tropos_rt=x', 'x-tropos-tenant': 'ten_x', 'x-forwarded-for': '203.0.113.9' } });
  assert.equal(r.status, 200); assert.equal(r.text, '{"ok":true}');
  const s = seen[0];
  assert.deepEqual([s.method, s.url], ['POST', '/v1/edge/telemetry']);
  assert.ok(s.body.equals(body));
  for (const [k, v] of Object.entries(sig)) assert.equal(s.headers[k], v);
  for (const h of ['authorization', 'cookie', 'x-tropos-tenant']) assert.equal(s.headers[h], undefined, h);
  assert.equal(s.headers['x-forwarded-for'], '203.0.113.9, 127.0.0.1');
  assert.equal(r.headers['set-cookie'], undefined);
  assert.equal(r.headers['x-correlation-id'], 'corr-12345678');
});

test('body limits: the protocol maximum passes, one byte more is 413 (declared or streamed); enrolment is small; no compression', async (t) => {
  const { send, seen } = await setup(t);
  assert.equal((await send('POST', '/v1/edge/telemetry', { body: Buffer.alloc(MAX_BATCH_BYTES, 32) })).status, 200);
  assert.equal(seen[0].body.length, MAX_BATCH_BYTES);
  assert.equal((await send('POST', '/v1/edge/telemetry', { body: Buffer.alloc(MAX_BATCH_BYTES + 1, 32) })).status, 413);
  assert.equal((await send('POST', '/v1/edge/telemetry', { headers: { 'transfer-encoding': 'chunked' }, body: Buffer.alloc(MAX_BATCH_BYTES + 1, 32) })).status, 413);
  assert.equal((await send('POST', '/v1/edge/enrol', { body: Buffer.alloc(9000, 32) })).status, 413);
  assert.equal((await send('POST', '/v1/edge/telemetry', { headers: { 'content-encoding': 'gzip' }, body: 'x' })).status, 415);
  assert.equal((await send('GET', '/v1/edge/config', { headers: { 'content-length': '3' }, body: 'abc' })).status, 413);
  assert.equal(seen.length, 1);
});

test('a sender that is still writing gets the 413: the rest of the body is thrown away first, up to a limit (C.11E)', async (t) => {
  const { port, seen } = await setup(t);
  /** Writes in pieces and reads the answer only when everything is written, as a reverse proxy does. */
  const slowly = (size, piece = 32 * 1024) => new Promise((resolve) => {
    const c = net.connect(port, '127.0.0.1'); let got = '', left = size, over = false;
    const done = (v) => { over = true; c.destroy(); resolve(v); };
    c.on('error', (e) => done(e.code)).on('close', () => done(got || 'closed')).on('data', (d) => { got += d; if (/\r\n\r\n./.test(got)) done(got); }).pause();
    c.write(`POST /v1/edge/telemetry HTTP/1.1\r\nHost: edge\r\nContent-Length: ${size}\r\n\r\n`);
    const next = () => { if (over) return; if (left <= 0) { c.resume(); return; } const n = Math.min(piece, left); left -= n; c.write(Buffer.alloc(n, 32), () => setImmediate(next)); };
    next();
  });
  for (let i = 0; i < 20; i++) { const r = await slowly(MAX_BATCH_BYTES + 1); assert.match(r, /^HTTP\/1\.1 413/, `attempt ${i}`); assert.doesNotMatch(r, /connection: close/i); }
  assert.match(await slowly(DISCARD_BYTES), /^HTTP\/1\.1 413/);
  assert.doesNotMatch(await slowly(16 * DISCARD_BYTES), /^HTTP\/1\.1 2/); // nobody can make it read without end
  assert.equal(seen.length, 0);
});

test('enrolment has its own, stricter limit per address; the address is the one the reverse proxy saw', async (t) => {
  const { send, seen } = await setup(t, { env: { EDGE_ENROL_PER_MIN: '2', EDGE_REQUESTS_PER_MIN: '3' } });
  const enrol = (xff) => send('POST', '/v1/edge/enrol', { body: '{}', headers: { 'x-forwarded-for': xff } });
  assert.deepEqual([(await enrol('1.1.1.1')).status, (await enrol('1.1.1.1')).status], [200, 200]);
  const refused = await enrol('1.1.1.1');
  assert.equal(refused.status, 429); assert.equal(refused.headers['retry-after'], '60');
  assert.equal((await enrol('9.9.9.9, 1.1.1.1')).status, 429); // a forged first entry does not help
  assert.equal((await enrol('2.2.2.2')).status, 200);
  assert.equal((await send('GET', '/v1/edge/config', { headers: { 'x-forwarded-for': '1.1.1.1' } })).status, 200); // delivery is separate
  assert.equal(seen.length, 4);
});

test('the limiter resets each minute and cannot be made to grow without bound', () => {
  let now = 0; const ok = createLimiter(1, () => now, 3);
  assert.deepEqual([ok('a'), ok('a'), ok('b'), ok('c')], [true, false, true, true]);
  assert.deepEqual([ok('d'), ok('e'), ok('a')], [true, false, false]); // d and e share the overflow entry
  now = 60_000; assert.equal(ok('a'), true);
});

test('when Tropos Core is down, slow or answers with an error, the gateway never sees a success', async (t) => {
  const { send, core } = await setup(t, { env: { EDGE_UPSTREAM_TIMEOUT_MS: '150' }, handler: (req, res) => {
    if (req.url.endsWith('health')) return; // never answers
    if (req.url.endsWith('config')) { res.writeHead(302, { location: 'http://127.0.0.1:1/' }); return res.end(); }
    res.writeHead(409, { 'content-type': 'application/json' }); res.end('{"error":{"code":"conflict"}}'); } });
  assert.equal((await send('POST', '/v1/edge/health', { body: '{}' })).status, 504);
  assert.equal((await send('GET', '/v1/edge/config')).status, 502); // redirects are not followed
  const c = await send('POST', '/v1/edge/telemetry', { body: '{}' });
  assert.equal(c.status, 409); assert.match(c.text, /conflict/); // Tropos Core's own answer is passed on
  core.closeAllConnections(); await new Promise((r) => core.close(r));
  assert.equal((await send('POST', '/v1/edge/telemetry', { body: '{}' })).status, 502);
});

test('requests in progress are bounded, and a sender that never finishes is cut off', async (t) => {
  const { send, port, seen } = await setup(t, { env: { EDGE_MAX_IN_FLIGHT: '1', EDGE_BODY_TIMEOUT_MS: '300' } });
  const s = net.connect(port, '127.0.0.1');
  s.write('POST /v1/edge/telemetry HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\npartial');
  const reply = new Promise((r) => { let d = ''; s.on('data', (x) => { d += x; }); s.on('close', () => r(d)); s.on('error', () => {}); });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal((await send('POST', '/v1/edge/telemetry', { body: '{}' })).status, 503);
  assert.match(await reply, /^HTTP\/1\.1 408/);
  assert.equal((await send('POST', '/v1/edge/telemetry', { body: '{}' })).status, 200);
  assert.equal(seen.length, 1); // the unfinished request never reached Tropos Core
});

test('it refuses to start without an explicit private API origin', () => {
  for (const apiBase of [undefined, 'http://user:pw@api:4000', 'http://api:4000/v1', 'file:///etc/passwd']) assert.throws(() => createIngress({ apiBase, env: {} }));
});
