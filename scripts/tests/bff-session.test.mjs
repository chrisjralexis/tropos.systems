// C.10.8: the renewal of a web session (tools/bff.mjs) while Core has trouble, and from two tabs at once. A small stand-in for Core and for
// the identity provider; no Tropos server, no network.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { handleBff } from '../../tools/bff.mjs';

let core, web, base, api, answer, seen = [], idp = 'ok';
const listen = (s) => new Promise((ok) => s.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}`)));
const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
before(async () => {
  core = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'); let text = ''; for await (const c of req) text += c;
    if (url.pathname === '/v1/meta') return json(res, 200, { authMode: 'oidc', auth: { issuer: api, clientId: 'web' } });
    if (url.pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${api}/authorize`, token_endpoint: `${api}/token` });
    if (url.pathname === '/token') return idp === 'away' ? req.socket.destroy() : json(res, idp === 'broken' ? 503 : 400, { error: 'invalid_grant' });
    if (url.pathname === '/v1/auth/refresh') { const rt = JSON.parse(text).refreshToken; seen.push(rt); return answer(res, rt); }
    json(res, 404, {});
  });
  api = await listen(core);
  web = createServer((req, res) => void handleBff(req, res, new URL(req.url, 'http://x').pathname, { apiBase: api, secureCookies: false })); base = await listen(web);
});
after(() => { core.closeAllConnections(); web.closeAllConnections(); core.close(); web.close(); });
const renew = (cookie, more = {}) => fetch(`${base}/bff/refresh`, { method: 'POST', headers: { ...more, 'x-tropos-csrf': '1', 'content-type': 'application/json', cookie: `tropos_rt=${cookie}` }, body: '{}' });
const good = (res, rt) => json(res, 200, { accessToken: `access-${rt}`, refreshToken: `${rt}-next`, expiresIn: 900, sessionId: 's', refreshExpiresAt: new Date(Date.now() + 3600_000).toISOString() });

test('trouble at Core leaves the cookie in the browser and passes on how long to wait', async () => {
  for (const [status, headers] of [[429, { 'retry-after': '12' }], [500, {}], [503, { 'retry-after': '30' }]]) {
    answer = (res) => json(res, status, { error: { code: 'x' } }, headers); const r = await renew(`trouble${status}`);
    assert.equal(r.status, status); assert.equal(r.headers.get('set-cookie'), null); assert.equal(r.headers.get('retry-after'), headers['retry-after'] ?? null);
  }
  answer = (res) => { res.writeHead(503, { 'content-type': 'text/html' }); res.end('<html>Service Unavailable</html>'); }; // the load balancer, not Core
  const r = await renew('proxy'); assert.equal(r.status, 502); assert.equal(r.headers.get('set-cookie'), null);
});
test('a refusal removes the cookie', async () => {
  answer = (res) => json(res, 401, { error: { code: 'unauthenticated' } }); const r = await renew('refused'); assert.equal(r.status, 401); assert.match(r.headers.get('set-cookie'), /^tropos_rt=;.*Max-Age=0/);
});
test('two tabs with the same cookie are one renewal: Core never sees the cookie twice', async () => {
  // As Core does: a token that has been renewed is a stolen one when it comes again.
  const used = new Set(); seen = []; answer = (res, rt) => (used.has(rt) ? json(res, 401, { error: { code: 'unauthenticated', message: 'reuse' } }) : (used.add(rt), setTimeout(() => good(res, rt), 50)));
  const both = await Promise.all([renew('tabs'), renew('tabs'), renew('tabs')]); assert.deepEqual(both.map((r) => r.status), [200, 200, 200]); assert.deepEqual(seen, ['tabs']);
  assert.equal(new Set(both.map((r) => r.headers.get('set-cookie').split(';')[0])).size, 1);
  assert.equal((await renew('tabs')).status, 200); assert.deepEqual(seen, ['tabs']); // a moment later, still the same page load
  assert.equal((await renew('tabs-next')).status, 200); assert.deepEqual(seen, ['tabs', 'tabs-next']);
});
test('the same cookie at the same moment from another browser or another address is not shared: Core sees the reuse and ends the session', async () => {
  for (const [i, thief] of [{ 'user-agent': 'another browser' }, { 'x-forwarded-for': '203.0.113.9' }].entries()) {
    const used = new Set(); answer = (res, rt) => (used.has(rt) ? json(res, 401, { error: { code: 'unauthenticated', message: 'reuse' } }) : (used.add(rt), good(res, rt)));
    assert.equal((await renew(`copied${i}`)).status, 200); const r = await renew(`copied${i}`, thief); assert.equal(r.status, 401); assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
  }
});
test('the old cookie after that time goes to Core, which ends the session', async (t) => {
  const used = new Set(); answer = (res, rt) => (used.has(rt) ? json(res, 401, { error: { code: 'unauthenticated', message: 'reuse' } }) : (used.add(rt), good(res, rt)));
  assert.equal((await renew('late')).status, 200); const now = Date.now(); t.mock.method(Date, 'now', () => now + 5_500);
  const r = await renew('late'); assert.equal(r.status, 401); assert.match(r.headers.get('set-cookie'), /Max-Age=0/);
});
test('an identity provider that does not answer is not "sign in again"', async () => {
  const go = () => fetch(`${base}/bff/oidc/callback`, { method: 'POST', headers: { 'x-tropos-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ code: 'c'.repeat(20), codeVerifier: 'v'.repeat(48), redirectUri: `${base}/` }) });
  for (const how of ['away', 'broken']) { idp = how; const r = await go(); assert.equal(r.status, 502, how); assert.match((await r.json()).error.message, /identity provider does not answer.*few minutes/); }
  idp = 'refuses'; const r = await go(); assert.equal(r.status, 401); assert.match((await r.json()).error.message, /please sign in again/);
});
test('the token that was made for Tropos goes to Core: the ID token when the audience is the application itself (Microsoft Entra ID), else the access token', async () => {
  for (const [audience, token, asked] of [['web', 'id-token-for-the-application', null], ['tropos', 'access-token-for-the-api', 'tropos'], [undefined, 'id-token-for-the-application', null]]) {
    let own, given; const s = createServer(async (req, res) => {
      const { pathname } = new URL(req.url, 'http://x'); let text = ''; for await (const c of req) text += c;
      if (pathname === '/v1/meta') return json(res, 200, { authMode: 'oidc', auth: { issuer: own, clientId: 'web', audience } });
      if (pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${own}/authorize`, token_endpoint: `${own}/token` });
      if (pathname === '/token') return json(res, 200, { id_token: 'id-token-for-the-application', access_token: 'access-token-for-the-api' });
      if (pathname === '/v1/auth/session') { given = JSON.parse(text).idToken; return good(res, 'x'); }
      json(res, 404, {});
    }); own = await listen(s);
    const w = createServer((req, res) => void handleBff(req, res, new URL(req.url, 'http://x').pathname, { apiBase: own, secureCookies: false })), at = await listen(w);
    try {
      const go = await fetch(`${at}/bff/oidc/login?${new URLSearchParams({ redirect_uri: `${at}/`, state: 's'.repeat(22), code_challenge: 'c'.repeat(43) })}`, { redirect: 'manual' });
      assert.equal(go.status, 302); assert.equal(new URL(go.headers.get('location')).searchParams.get('audience'), asked);
      const r = await fetch(`${at}/bff/oidc/callback`, { method: 'POST', headers: { 'x-tropos-csrf': '1', 'content-type': 'application/json' }, body: JSON.stringify({ code: 'c'.repeat(20), codeVerifier: 'v'.repeat(48), redirectUri: `${at}/` }) });
      assert.equal(r.status, 200); assert.equal(given, token);
    } finally { for (const x of [s, w]) { x.closeAllConnections(); x.close(); } }
  }
});
