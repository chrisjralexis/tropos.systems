import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from '../server.mjs';
let server, base;
before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => new Promise((r) => server.close(r)));
const built = existsSync(new URL('../dist/index.html', import.meta.url));

test('health', async () => assert.deepEqual(await (await fetch(base + '/healthz')).json(), { status: 'ok', app: 'energy', profile: 'demo' }));
test('app served with strict CSP and hardening headers', { skip: !built && 'dist not built' }, async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self';/); assert.doesNotMatch(csp, /unsafe-eval/); assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/portfolio/x')).status, 200, 'SPA fallback');
});
test('traversal and dotfiles refused; mutating methods only on /api and /bff', async () => {
  for (const p of ['/../server.mjs', '/.env', '/%2e%2e/package.json']) assert.equal((await fetch(base + p)).status, 404, p);
  assert.equal((await fetch(base + '/', { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + '/bff/session', { method: 'POST', body: '{}' })).status, 403);
});

test('C.9.6.1: idle keep-alive connections outlive browser connection pools (no reuse of a closed socket)', async () => {
  const { keepAlive } = await import('../../../tools/bff.mjs');
  const s = keepAlive(createServer());
  assert.ok(s.keepAliveTimeout >= 115_000, 'longer than Firefox keeps idle connections');
  assert.ok(s.headersTimeout > s.keepAliveTimeout);
});
