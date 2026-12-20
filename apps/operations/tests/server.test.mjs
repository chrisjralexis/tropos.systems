import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from '../server.mjs';
let server, base;
before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => new Promise((r) => server.close(r)));
const built = existsSync(new URL('../dist/index.html', import.meta.url));

test('health reports the profile', async () => { const r = await fetch(base + '/healthz'); assert.deepEqual(await r.json(), { status: 'ok', profile: 'demo' }); });
test('demo status reports fixed product health and versions without tenant or credential data', async () => {
  const r = await fetch(base + '/demo/status?url=http://unintended.invalid', { headers: { authorization: 'Bearer synthetic-status-token', 'x-tropos-tenant': 'synthetic-other-tenant' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const status = await r.json();
  assert.deepEqual(status.apps.map((app) => app.id), ['operations', 'energy', 'driver', 'transition', 'api', 'field']);
  // C.9I: the Edge laboratory is reported as checked facts only (simulator reachable, uplink state), never addresses.
  assert.equal(typeof status.edge.simulator, 'boolean');
  assert.ok(status.edge.uplink === null || ['online', 'offline'].includes(status.edge.uplink));
  assert.match(status.edge.version, /^\d+\.\d+\.\d+/);
  for (const app of status.apps) {
    assert.equal(typeof app.available, 'boolean');
    assert.match(app.version, /^\d+\.\d+\.\d+/);
  }
  assert.ok(status.commit === null || /^[a-f0-9]{12,40}$/.test(status.commit));
  assert.doesNotMatch(JSON.stringify(status), /synthetic-status-token|synthetic-other-tenant|unintended\.invalid|127\.0\.0\.1|DATABASE_URL/);
  assert.equal((await fetch(base + '/demo/status', { method: 'POST' })).status, 405);
});
test('React app served at / with strict CSP (no unsafe-eval)', { skip: !built && 'dist not built' }, async () => {
  const r = await fetch(base + '/'); assert.equal(r.status, 200); assert.match(await r.text(), /<div id="root">/);
  const csp = r.headers.get('content-security-policy'); assert.match(csp, /script-src 'self';/); assert.doesNotMatch(csp, /unsafe-eval/);
  assert.equal((await fetch(base + '/fleet/anything')).status, 200, 'SPA fallback');
  assert.equal((await fetch(base + '/assets/reap-mark.png')).status, 200);
});
test('original prototype preserved under /prototype with its runtime', async () => {
  const r = await fetch(base + '/prototype/operations.dc.html'); assert.equal(r.status, 200); assert.match(await r.text(), /Tropos Operations/);
  assert.match(r.headers.get('content-security-policy'), /unsafe-eval/);
  for (const p of ['/prototype/support.js', '/prototype/vendor/react.production.min.js', '/prototype/assets/reap-mark.png', '/prototype/live.html']) assert.equal((await fetch(base + p)).status, 200, p);
});
test('private and traversal paths unavailable', async () => {
  for (const p of ['/prototype/../package.json', '/../server.mjs', '/.env', '/prototype/assets/reap-mark.png.b64', '/prototype/%2e%2e/server.mjs']) assert.equal((await fetch(base + p)).status, 404, p);
});
test('mutating methods refused outside /api', async () => assert.equal((await fetch(base + '/healthz', { method: 'POST' })).status, 405));
test('/live redirects to the console', async () => { const r = await fetch(base + '/live', { redirect: 'manual' }); assert.equal(r.status, 302); });
test('api proxy fails closed when the API is unreachable', async () => {
  process.env.TROPOS_API_URL = 'http://127.0.0.1:9';
  const r = await fetch(base + '/api/healthz'); assert.equal(r.status, 502); assert.equal((await r.json()).error.code, 'upstream_unavailable');
  delete process.env.TROPOS_API_URL;
});

test('staging hides prototypes, the legacy console and the demo landing page', async () => {
  const s2 = createServer({ env: 'staging' });
  await new Promise((r) => s2.listen(0, '127.0.0.1', r));
  const b2 = 'http://127.0.0.1:' + s2.address().port;
  try {
    for (const p of ['/prototype/operations.dc.html', '/prototype/', '/live', '/start.html', '/start.js', '/demo/status']) assert.equal((await fetch(b2 + p, { redirect: 'manual' })).status, 404, p);
    assert.deepEqual(await (await fetch(b2 + '/healthz')).json(), { status: 'ok', profile: 'staging' });
  } finally { s2.close(); }
});

test('production disables demo status even if no staging configuration was supplied', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const s = createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try { assert.equal((await fetch(`http://127.0.0.1:${s.address().port}/demo/status`)).status, 404); }
  finally { await new Promise((r) => s.close(r)); if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
});
