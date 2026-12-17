import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { proxyApi, handleBff } from '../../tools/bff.mjs';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

for (const mode of ['built-app', 'configureServer', 'configurePreviewServer']) {
test(`${mode}: API and session proxies never send credentials outside the configured upstream`, async (t) => {
  const leaked = [];
  const foreign = http.createServer((req, res) => {
    leaked.push({ url: req.url, authorization: req.headers.authorization });
    res.setHeader('content-type', 'application/json');
    res.end('{}');
  });
  const foreignBase = await listen(foreign);
  const received = [];
  const core = http.createServer((req, res) => {
    received.push(req.url);
    if (req.url.includes('redirect') || req.url === '/v1/auth/session') {
      res.writeHead(307, { location: `${foreignBase}/collect` });
      return res.end();
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ path: req.url }));
  });
  const coreBase = await listen(core);
  const handler = async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname); }
    catch { res.writeHead(400); return res.end(); }
    if (pathname.startsWith('/api/')) return proxyApi(req, res, pathname, coreBase);
    if (await handleBff(req, res, pathname, { apiBase: coreBase, secureCookies: false })) return;
    res.writeHead(404); res.end();
  };
  let middleware;
  if (mode !== 'built-app') {
    const postHook = apiProxyPlugin(coreBase)[mode]({ middlewares: { use(fn) { middleware = fn; return this; } } });
    assert.equal(postHook, undefined, 'installation must not return a Connect middleware as a Vite post-hook');
  }
  const web = http.createServer((req, res) => middleware ? middleware(req, res, () => handler(req, res)) : handler(req, res));
  const webBase = await listen(web);
  t.after(async () => {
    for (const server of [web, core, foreign]) server.closeAllConnections();
    await Promise.all([web, core, foreign].map((server) => new Promise((resolve) => server.close(resolve))));
  });
  await t.test('ordinary API paths retain their query and reach Core', async () => {
    const r = await fetch(`${webBase}/api/v1/me?q=a%2Fb`, { headers: { authorization: 'Bearer synthetic-test-token' } });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).path, '/v1/me?q=a%2Fb');
  });
  for (const suffix of [
    `//127.0.0.1:${foreign.address().port}/collect`,
    `/%2f127.0.0.1:${foreign.address().port}/collect`,
    `/%5c127.0.0.1:${foreign.address().port}/collect`,
    `//synthetic:password@127.0.0.1:${foreign.address().port}/collect`,
  ]) {
    await t.test(`refuses an origin-changing path ${suffix}`, async () => {
      const before = leaked.length;
      const r = await fetch(`${webBase}/api${suffix}`, { headers: { authorization: 'Bearer synthetic-test-token' } });
      await r.text();
      assert.equal(r.status, 400);
      assert.equal(leaked.length, before, 'no request may reach a foreign origin');
    });
  }
  await t.test('API redirects are refused rather than followed', async () => {
    const before = leaked.length;
    const r = await fetch(`${webBase}/api/v1/redirect`, { headers: { authorization: 'Bearer synthetic-test-token' } });
    await r.text();
    assert.equal(r.status, 502);
    assert.equal(leaked.length, before);
  });
  await t.test('session exchanges cannot redirect identity tokens', async () => {
    const before = leaked.length;
    const r = await fetch(`${webBase}/bff/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' },
      body: JSON.stringify({ idToken: 'synthetic-test-identity-token' }),
    });
    await r.text();
    assert.equal(r.status, 502);
    assert.equal(leaked.length, before);
  });
  assert.ok(received.includes('/v1/me?q=a%2Fb'));
});
}

test('C.4.3 GOV-01: the proxy passes a Transition CSV of ~100 KB, and refuses one over its 4 MB transport limit with a clear message', async (t) => {
  let got = 0;
  const core = http.createServer(async (req, res) => { for await (const c of req) got += c.length; res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
  const coreBase = await listen(core);
  const proxy = http.createServer((req, res) => proxyApi(req, res, new URL(req.url, 'http://local').pathname, coreBase));
  const base = await listen(proxy);
  t.after(() => { core.close(); proxy.close(); });
  const post = (path, n) => fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ csv: 'x'.repeat(n) }) });
  const ok = await post('/api/v1/transition/submissions/preview', 100_000);
  assert.equal(ok.status, 200);
  assert.ok(got > 100_000);
  const other = await post('/api/v1/sites', 100_000); // the general limit still applies elsewhere
  assert.equal(other.status, 413);
  const big = await post('/api/v1/transition/submissions', 4_300_000);
  assert.equal(big.status, 413);
  assert.match((await big.json()).error.message, /larger than 2 MB/);
});

test('C.9.6.3: report integrity headers survive the same-origin proxy (approval and acknowledgement name them)', async (t) => {
  const names = ['x-report-sha256', 'x-report-artifact-sha256', 'x-report-content-sha256', 'x-report-material-sha256', 'x-report-variant', 'x-report-state', 'x-report-stored'];
  const core = http.createServer((req, res) => {
    for (const n of names) res.setHeader(n, `${n}-value`);
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<p>report</p>');
  });
  const coreBase = await listen(core);
  const front = http.createServer((req, res) => proxyApi(req, res, new URL(req.url, 'http://local').pathname, coreBase));
  const frontBase = await listen(front);
  t.after(() => { core.close(); front.close(); });
  const r = await fetch(`${frontBase}/api/v1/energy/report-revisions/rrev_x/document`);
  for (const n of names) assert.equal(r.headers.get(n), `${n}-value`, n);
});

// C.9V VG-02: a Core API call that never answers does not hold the browser's connection forever: the proxy answers 504.
test('API proxy: an upstream that never answers becomes a 504 within the bound; a normal answer is unaffected', async (t) => {
  const prev = process.env.BFF_UPSTREAM_TIMEOUT_MS;
  process.env.BFF_UPSTREAM_TIMEOUT_MS = '300';
  const held = [];
  const core = http.createServer((req, res) => { if (req.url.startsWith('/v1/hang')) { held.push(res); return; } res.setHeader('content-type', 'application/json'); res.end('{"ok":true}'); });
  const coreBase = await listen(core);
  const app = http.createServer((req, res) => proxyApi(req, res, new URL(req.url, 'http://l').pathname, coreBase));
  const appBase = await listen(app);
  t.after(() => { for (const r of held) r.destroy(); core.close(); app.close(); if (prev === undefined) delete process.env.BFF_UPSTREAM_TIMEOUT_MS; else process.env.BFF_UPSTREAM_TIMEOUT_MS = prev; });
  const t0 = Date.now();
  const hung = await fetch(`${appBase}/api/v1/hang`);
  assert.equal(hung.status, 504);
  assert.equal((await hung.json()).error.code, 'upstream_timeout');
  assert.ok(Date.now() - t0 < 5_000, 'answered within the bound, not left open');
  const ok = await fetch(`${appBase}/api/v1/meta`);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
});
