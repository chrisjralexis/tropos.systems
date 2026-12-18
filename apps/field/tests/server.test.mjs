import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer, FIELD_CSP } from '../server.mjs';
let server, base;
before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => new Promise((r) => server.close(r)));
const built = existsSync(new URL('../dist/index.html', import.meta.url));

test('health', async () => assert.deepEqual(await (await fetch(base + '/healthz')).json(), { status: 'ok', app: 'field', profile: 'demo' }));
test('CSP: no eval or inline scripts; service worker and manifest from this origin only', () => {
  assert.match(FIELD_CSP, /script-src 'self';/); assert.doesNotMatch(FIELD_CSP, /unsafe-eval/);
  assert.match(FIELD_CSP, /worker-src 'self'/); assert.match(FIELD_CSP, /manifest-src 'self'/); assert.match(FIELD_CSP, /connect-src 'self';/);
});
test('app, manifest and service worker served with hardening headers; camera only, never location', { skip: !built && 'dist not built' }, async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.match(r.headers.get('permissions-policy'), /camera=\(self\)/);
  assert.match(r.headers.get('permissions-policy'), /geolocation=\(\)/);
  const m = await fetch(base + '/manifest.webmanifest');
  assert.equal(m.headers.get('content-type'), 'application/manifest+json');
  assert.equal((await m.json()).display, 'standalone');
  const sw = await fetch(base + '/sw.js');
  assert.equal(sw.status, 200);
  assert.equal(sw.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(await sw.text(), /caches\.open[^;]*\/api\//); // never caches API answers
  assert.equal((await fetch(base + '/visit/x')).status, 200, 'SPA fallback');
});
test('traversal and dotfiles refused; mutating methods only on /api and /bff', async () => {
  for (const p of ['/../server.mjs', '/.env', '/%2e%2e/package.json']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + '/bff/session', { method: 'POST', body: '{}' })).status, 403);
});
