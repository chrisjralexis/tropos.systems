// Backend-for-frontend helpers shared by the Operations and Energy web servers.
//
// Browser session architecture (staging/production, managed IdP):
//   • The Tropos REFRESH token never reaches JavaScript. It lives in an HttpOnly, SameSite=Strict
//     cookie set by this server (`__Host-tropos_rt`, Secure, Path=/ — or `tropos_rt` on plain-HTTP
//     demo hosts). The ACCESS token (15 min) is returned to the page and kept in memory only.
//   • POST /bff/session  {idToken}  → exchanges at Core /v1/auth/session, sets the cookie.
//     POST /bff/refresh             → rotates the refresh token via Core /v1/auth/refresh.
//     POST /bff/logout              → revokes the session at Core and clears the cookie.
//   • CSRF: every /bff call must carry `x-tropos-csrf: 1` (a custom header cannot be sent cross-site
//     without a CORS preflight, which this server never grants) and, when present, an Origin equal
//     to the request host. SameSite=Strict is the second layer.
//   • C.7.2: OIDC is completed HERE, not in the page. GET /bff/oidc/login builds the authorization redirect and
//     POST /bff/oidc/callback exchanges the code (PKCE; the verifier comes from the page that started the sign-in),
//     optionally accepts an invitation with the identity-provider token, then starts the Tropos session. The
//     identity-provider token never reaches page JavaScript, and the page's CSP (connect-src 'self') needs no IdP
//     origin. Before C.7.2 the page fetched the IdP's discovery and token endpoints itself, which that CSP blocks.
//   • /api/* is a same-origin proxy to Core (bearer token from memory); bodies ≤ 64 KB, except the
//     document upload route (15 MB) and the energy CSV import (8 MB, the Core API's limit).
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const MAX_BODY = 64 * 1024;
/** Append this hop to X-Forwarded-For (Core trusts the rightmost TRUSTED_PROXY_HOPS entries). */
const forwardedFor = (req) => [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
const MAX_UPLOAD = 15 * 1024 * 1024;
/** Energy CSV import: a year of 15-minute data with all channels is ~3 MB; 8 MB covers MAX_IMPORT_ROWS. Same limit as the Core API. */
const MAX_IMPORT = 8 * 1024 * 1024;
const IMPORT_PATH = /^\/api\/v1\/energy\/sites\/[^/]+\/import$/;
/** Transition CSV submissions and previews: 2 MB of CSV in JSON; same 4 MB transport limit as the Core API (C.4.3 GOV-01). */
const MAX_TRANSITION = 4 * 1024 * 1024;
const TRANSITION_PATH = /^\/api\/v1\/transition\/submissions(\/preview)?$/;

export const securityHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin' };

/** HSTS only when the deployment terminates TLS in front of this server (HSTS=on). */
export const hsts = () => (process.env.HSTS === 'on' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {});

/**
 * The whole body, or null when it is larger than `limit`. Then the rest is received and thrown away first: a server that
 * answers and closes while the browser is still sending can make the operating system drop the answer (seen on macOS, and now
 * and then on Linux), and the person reads "could not be reached" instead of "larger than 8 MB" (B51). Nothing above the
 * limit is kept in memory. A sender that goes on beyond four times the limit (at least 1 MB more) is cut off, and one that is
 * too slow by the server's own request timeout, as with any upload.
 * undefined: the sender went away before the end (C.11B). Nobody is there to answer, and nothing may be passed on: it is not what they meant to send.
 */
async function readBody(req, limit) {
  let chunks = [], size = 0;
  try {
    for await (const c of req) {
      size += c.length;
      if (size <= limit) chunks.push(c); else chunks = [];
      if (size > limit + Math.max(1024 * 1024, 3 * limit)) return null;
    }
  } catch { return undefined; }
  return size > limit ? null : Buffer.concat(chunks);
}

const EXPORT_PATH = '/api/v1/organisation/export';
export async function proxyApi(req, res, pathname, apiBase) {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  let target;
  try {
    const upstream = new URL(apiBase);
    const relative = pathname.replace(/^\/api/, '');
    // Decoded //host and /\host paths are URL authorities, not API paths.
    // Validate before reading a body or attaching credentials.
    if (!pathname.startsWith('/api/') || !/^\/(?!\/)/.test(relative) ||
        /[\\\u0000-\u0020\u007f]/.test(relative) ||
        !['http:', 'https:'].includes(upstream.protocol) || upstream.username || upstream.password) throw new Error('invalid target');
    target = new URL(relative + qs, upstream);
    if (target.origin !== upstream.origin || target.username || target.password) throw new Error('foreign target');
  } catch {
    req.resume();
    res.writeHead(400, { ...securityHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ error: { code: 'bad_request', message: 'Invalid API path', correlationId: 'proxy' } }));
  }
  const body = await readBody(req, pathname === '/api/v1/documents/upload' ? MAX_UPLOAD : IMPORT_PATH.test(pathname) ? MAX_IMPORT : TRANSITION_PATH.test(pathname) ? MAX_TRANSITION : MAX_BODY);
  if (body === undefined) return res.destroy();
  if (body === null) {
    // Close the connection: a client that was cut off may still be sending, so it cannot be used again.
    res.writeHead(413, { ...securityHeaders, 'Content-Type': 'application/json', Connection: 'close' });
    return res.end(JSON.stringify({ error: { code: 'payload_too_large', message: IMPORT_PATH.test(pathname) ? 'CSV file larger than 8 MB; split it by period' : TRANSITION_PATH.test(pathname) ? 'CSV file larger than 2 MB; split it by period or agency' : 'request body too large', correlationId: 'proxy' } }));
  }
  const fwd = { 'content-type': req.headers['content-type'] || 'application/json', 'x-forwarded-for': forwardedFor(req) };
  for (const h of ['authorization', 'x-tropos-tenant', 'x-correlation-id', 'accept', 'x-filename', 'idempotency-key']) if (req.headers[h]) fwd[h] = req.headers[h];
  // C.9V VG-02: an upstream call is bounded. Before, a Core API request that never answered held the browser's connection
  // to this origin indefinitely (browsers allow six per host), which can queue the page's own scripts and fonts behind
  // it — one candidate explanation for the intermittent Firefox navigation timeout CI-C9R-01. A bounded wait turns a hang
  // into a visible 504. Uploads and imports (malware scan, large CSV) get longer.
  const slow = pathname === '/api/v1/documents/upload' || IMPORT_PATH.test(pathname) || TRANSITION_PATH.test(pathname);
  const limitMs = upstreamTimeoutMs(slow);
  try {
    // No redirect may carry a bearer token or request body to another destination.
    // The time limit of a copy is until it begins; after that Core ends it when nobody reads (organisation-export.ts).
    const begin = new AbortController(), timer = pathname === EXPORT_PATH ? setTimeout(() => begin.abort(Object.assign(new Error('no answer'), { name: 'TimeoutError' })), limitMs) : null;
    if (timer) res.once('close', () => begin.abort());
    const r = await fetch(target, { method: req.method, headers: fwd, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, redirect: 'error', signal: timer ? begin.signal : AbortSignal.timeout(limitMs) });
    if (timer) clearTimeout(timer);
    const out = { ...securityHeaders, ...hsts(), 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' };
    // Report integrity headers must survive the proxy: approval names x-report-material-sha256 and acknowledgement names
    // x-report-artifact-sha256 (C.9.6.3); the others tell the client which variant and state it received.
    // Retry-After: how long to wait after a 429 or a restart; the page's client reads it (C.10.8: it never arrived).
    for (const h of ['retry-after', 'x-correlation-id', 'content-disposition', 'content-security-policy', 'x-report-sha256', 'x-report-artifact-sha256', 'x-report-content-sha256',
      'x-report-material-sha256', 'x-report-variant', 'x-report-state', 'x-report-stored']) { const v = r.headers.get(h); if (v) out[h] = v; }
    if (r.ok && pathname === EXPORT_PATH) {
      // C.11B: the copy of an organisation can be large. It is passed on piece by piece, as fast as the browser takes it. If it breaks off, the
      // connection is cut: a normal end would make half a file look whole.
      res.writeHead(r.status, out);
      return await pipeline(Readable.fromWeb(r.body), res);
    }
    const bytes = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, out);
    res.end(bytes);
  } catch (e) {
    if (res.headersSent) return res.destroy();
    const timedOut = e?.name === 'TimeoutError' || e?.cause?.name === 'TimeoutError';
    if (timedOut) console.error(JSON.stringify({ level: 'warn', msg: 'API proxy: upstream did not answer in time', method: req.method, path: pathname, limitMs }));
    res.writeHead(timedOut ? 504 : 502, { ...securityHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: timedOut ? { code: 'upstream_timeout', message: 'Tropos Core API did not answer in time', correlationId: 'proxy' }
      : { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable', correlationId: 'proxy' } }));
  }
}

/** C.9V VG-02: upper bound for one proxied API call (env BFF_UPSTREAM_TIMEOUT_MS; uploads and imports 3×). */
export function upstreamTimeoutMs(slow = false) {
  const base = Number(process.env.BFF_UPSTREAM_TIMEOUT_MS) > 0 ? Number(process.env.BFF_UPSTREAM_TIMEOUT_MS) : 45_000;
  return slow ? base * 3 : base;
}

/**
 * C.10.8: two tabs that renew at the same moment present the same cookie. Core renews the first, and would take the second for a stolen
 * token: that ends every session of the sign-in, in both tabs. So a renewal that is on its way, or was answered in the last five seconds
 * (the second request was sent before the first answer brought the new cookie), is shared: with the same browser at the same address
 * only. The same cookie from anywhere else, or later, is what it always was: a reuse, and Core ends the sessions.
 */
const renewing = new Map(); // SHA-256 of the presented token, the address chain and the browser → { answer, until }
function renewOnce(req, refreshToken, ask) {
  const key = createHash('sha256').update([refreshToken, forwardedFor(req), req.headers['user-agent'] ?? ''].join('\n')).digest('base64url');
  for (const [k, v] of renewing) if (v.until < Date.now()) renewing.delete(k);
  const known = renewing.get(key); if (known) return known.answer;
  const entry = { until: Date.now() + 120_000, answer: ask() }; renewing.set(key, entry);
  entry.answer.then((a) => { if (a.status === 200) entry.until = Date.now() + 5_000; else renewing.delete(key); }, () => renewing.delete(key));
  return entry.answer;
}

const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => p.trim().split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, decodeURIComponent(v)]));

/** Has the API an audience of its own at the provider? Then the access token carries it. When the audience is the application itself (Microsoft Entra ID,
 *  docs/94 §6), the ID token is the one that was made for it, and the access token belongs to somebody else. */
const ownAudience = (o) => Boolean(o.audience) && o.audience !== o.clientId;
/** OIDC settings published by Core (/v1/meta), cached for a minute; discovery cached with them. */
let oidcCache = null;
async function oidcSettings(apiBase) {
  if (oidcCache && oidcCache.until > Date.now() && oidcCache.apiBase === apiBase) return oidcCache.value;
  const meta = await (await fetch(new URL('/v1/meta', apiBase), { redirect: 'error', signal: AbortSignal.timeout(15_000) })).json();
  const a = meta?.auth;
  if (meta?.authMode !== 'oidc' || !a?.issuer || !a?.clientId) throw Object.assign(new Error('sign-in with an identity provider is not configured'), { status: 409 });
  const d = await (await fetch(`${String(a.issuer).replace(/\/$/, '')}/.well-known/openid-configuration`, { redirect: 'error', signal: AbortSignal.timeout(15_000) })).json();
  if (!d?.authorization_endpoint || !d?.token_endpoint) throw new Error('identity provider discovery failed');
  const value = { issuer: a.issuer, clientId: a.clientId, audience: a.audience ?? null, authorize: d.authorization_endpoint, token: d.token_endpoint };
  oidcCache = { apiBase, until: Date.now() + 60_000, value };
  return value;
}
/** The redirect URI must be this web app's own: same host as the request, path "/" (Operations: "/auth/callback"), nothing else. The identity
 *  provider checks it again against its registered list. Nothing user-supplied is ever used as a post-sign-in target. */
function ownRedirect(req, value) {
  try {
    const u = new URL(String(value));
    if (!['http:', 'https:'].includes(u.protocol) || u.host !== req.headers.host || !['/', '/auth/callback'].includes(u.pathname) || u.search || u.hash || u.username || u.password) return null;
    return u.toString();
  } catch { return null; }
}
const B64URL = (min, max) => new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`);
const INVITE_ROUTES = { transition: '/v1/transition/invitations/accept', organisation: '/v1/invitations/accept' };

export function cookieSettings(secure) {
  return secure ? { name: '__Host-tropos_rt', attrs: 'Path=/; HttpOnly; Secure; SameSite=Strict' } : { name: 'tropos_rt', attrs: 'Path=/bff; HttpOnly; SameSite=Strict' };
}

/**
 * Handle /bff/* routes. Returns true when the request was handled.
 * @param {{ apiBase: string, secureCookies: boolean }} opts
 */
export async function handleBff(req, res, pathname, opts) {
  if (!pathname.startsWith('/bff/')) return false;
  const send = (status, obj, extra = {}) => { res.writeHead(status, { ...securityHeaders, ...hsts(), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };
  if (pathname === '/bff/oidc/login' && req.method === 'GET') {
    // A top-level navigation (no CSRF header possible). It only ever redirects to the configured identity provider,
    // with this app's own root as the redirect URI; state and the PKCE challenge come from the page and are checked
    // there on return.
    const q = new URL(req.url, 'http://localhost').searchParams;
    const redirectUri = ownRedirect(req, q.get('redirect_uri'));
    if (!redirectUri || !B64URL(16, 128).test(q.get('state') ?? '') || !B64URL(43, 43).test(q.get('code_challenge') ?? '')) { send(400, { error: { code: 'bad_request', message: 'invalid sign-in request' } }); return true; }
    try {
      const o = await oidcSettings(opts.apiBase);
      const p = new URLSearchParams({ response_type: 'code', client_id: o.clientId, redirect_uri: redirectUri, scope: 'openid profile email', state: q.get('state'), code_challenge: q.get('code_challenge'), code_challenge_method: 'S256' });
      if (ownAudience(o)) p.set('audience', o.audience);
      // Invitations ask the identity provider for a fresh sign-in, so a shared computer's existing IdP session is not
      // silently used to accept someone else's invitation.
      if (q.get('fresh') === '1') p.set('prompt', 'login');
      res.writeHead(302, { ...securityHeaders, ...hsts(), Location: `${o.authorize}?${p}`, 'Cache-Control': 'no-store' });
      res.end();
    } catch (e) { send(e?.status ?? 502, { error: { code: e?.status ? 'conflict' : 'upstream_unavailable', message: e?.status ? e.message : 'the identity provider is not reachable' } }); }
    return true;
  }
  if (req.method !== 'POST') { send(405, { error: { code: 'method_not_allowed' } }, { Allow: 'POST' }); return true; }
  if (req.headers['x-tropos-csrf'] !== '1') { send(403, { error: { code: 'forbidden', message: 'missing CSRF header' } }); return true; }
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { /* malformed */ }
    if (host !== req.headers.host) { send(403, { error: { code: 'forbidden', message: 'cross-site request refused' } }); return true; }
  }
  const { name, attrs } = cookieSettings(opts.secureCookies);
  const setCookie = (token, maxAgeS) => `${name}=${encodeURIComponent(token)}; ${attrs}; Max-Age=${maxAgeS}`;
  const clearCookie = `${name}=; ${attrs}; Max-Age=0`;
  const core = (path, init) => fetch(new URL(path, opts.apiBase), { ...init, redirect: 'error', signal: AbortSignal.timeout(upstreamTimeoutMs()), headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor(req), ...(init.headers || {}) } });
  const maxAge = (s) => Math.max(60, Math.floor((Date.parse(s.refreshExpiresAt) - Date.now()) / 1000));
  const body = await readBody(req, 16 * 1024);
  if (body === undefined) { res.destroy(); return true; }
  if (body === null) { send(413, { error: { code: 'bad_request' } }); return true; }
  try {
    if (pathname === '/bff/session') {
      let idToken;
      try { idToken = JSON.parse(body.toString() || '{}').idToken; } catch { /* invalid */ }
      if (typeof idToken !== 'string' || idToken.length < 20) { send(400, { error: { code: 'bad_request', message: 'idToken required' } }); return true; }
      const r = await core('/v1/auth/session', { method: 'POST', body: JSON.stringify({ idToken }) });
      const j = await r.json();
      if (!r.ok) { send(r.status, j); return true; }
      send(200, { accessToken: j.accessToken, expiresIn: j.expiresIn, sessionId: j.sessionId }, { 'Set-Cookie': setCookie(j.refreshToken, maxAge(j)) });
      return true;
    }
    if (pathname === '/bff/oidc/callback') {
      let b = {};
      try { b = JSON.parse(body.toString() || '{}'); } catch { /* invalid */ }
      const redirectUri = ownRedirect(req, b.redirectUri);
      const inv = b.invitation;
      if (!redirectUri || !B64URL(10, 512).test(b.code ?? '') || !B64URL(43, 128).test(b.codeVerifier ?? '')
        || (inv != null && (!INVITE_ROUTES[inv.kind] || typeof inv.token !== 'string' || inv.token.length < 20 || inv.token.length > 100 || typeof inv.displayName !== 'string'))) {
        send(400, { error: { code: 'bad_request', message: 'invalid sign-in response' } }); return true;
      }
      let o;
      try { o = await oidcSettings(opts.apiBase); } catch (e) { send(e?.status ?? 502, { error: { code: 'upstream_unavailable', message: e?.status ? e.message : 'the identity provider is not reachable' } }); return true; }
      const form = new URLSearchParams({ grant_type: 'authorization_code', code: b.code, redirect_uri: redirectUri, client_id: o.clientId, code_verifier: b.codeVerifier });
      // Confidential clients: the secret lives only in this server's environment.
      if (process.env.OIDC_CLIENT_SECRET) form.set('client_secret', process.env.OIDC_CLIENT_SECRET);
      const tr = await fetch(o.token, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form.toString(), signal: AbortSignal.timeout(15_000) }).catch(() => null);
      if (!tr || tr.status >= 500) { send(502, { error: { code: 'upstream_unavailable', message: 'the identity provider does not answer at the moment; please try again in a few minutes' } }); return true; }
      const tj = tr ? await tr.json().catch(() => ({})) : {};
      // When an API audience is configured the access token carries it; otherwise the ID token (aud = client id).
      const idToken = ownAudience(o) ? tj.access_token : tj.id_token ?? tj.access_token;
      if (!tr?.ok || typeof idToken !== 'string') { send(401, { error: { code: 'unauthenticated', message: 'the identity provider did not complete the sign-in; please sign in again' } }); return true; }
      let accepted = null;
      if (inv) {
        const ar = await core(INVITE_ROUTES[inv.kind], { method: 'POST', body: JSON.stringify({ token: inv.token, displayName: inv.displayName }), headers: { authorization: `Bearer ${idToken}` } });
        const aj = await ar.json().catch(() => ({}));
        if (!ar.ok) { send(ar.status, aj); return true; }
        accepted = { kind: inv.kind, jurisdiction: aj.jurisdiction ?? null, role: aj.role ?? null, tenantId: aj.tenantId ?? null };
      }
      const r = await core('/v1/auth/session', { method: 'POST', body: JSON.stringify({ idToken }) });
      const j = await r.json();
      if (!r.ok) { send(r.status, { ...j, invitation: accepted }); return true; }
      // A new session always gets a new refresh cookie (never one supplied by the browser): no session fixation.
      send(200, { accessToken: j.accessToken, expiresIn: j.expiresIn, sessionId: j.sessionId, invitation: accepted }, { 'Set-Cookie': setCookie(j.refreshToken, maxAge(j)) });
      return true;
    }
    if (pathname === '/bff/refresh') {
      const rt = parseCookies(req.headers.cookie)[name];
      if (!rt) { send(401, { error: { code: 'unauthenticated', message: 'no session' } }); return true; }
      const { status, j, retryAfter } = await renewOnce(req, rt, async () => {
        const r = await core('/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) });
        return { status: r.status, j: await r.json(), retryAfter: r.headers.get('retry-after') };
      });
      // C.10.8: only a refusal ends the session. The cookie used to be removed at ANY failure, so a database that was away for a
      // moment, or the limit of requests of a shared office address, signed people out.
      if (status !== 200) { send(status, j, { ...([400, 401, 403, 422].includes(status) ? { 'Set-Cookie': clearCookie } : {}), ...(retryAfter ? { 'Retry-After': retryAfter } : {}) }); return true; }
      send(200, { accessToken: j.accessToken, expiresIn: j.expiresIn, sessionId: j.sessionId }, { 'Set-Cookie': setCookie(j.refreshToken, maxAge(j)) });
      return true;
    }
    if (pathname === '/bff/logout') {
      if (req.headers.authorization) await core('/v1/auth/logout', { method: 'POST', body: '{}', headers: { authorization: req.headers.authorization } }).catch(() => null);
      send(200, { signedOut: true }, { 'Set-Cookie': clearCookie });
      return true;
    }
    send(404, { error: { code: 'not_found' } });
  } catch {
    send(502, { error: { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable' } });
  }
  return true;
}

/**
 * C.9.6.1: idle keep-alive connections stay open longer than browsers keep them pooled (Firefox: 115 s), so a browser
 * never reuses a socket the server has already closed. Node's default (5 s) left a window in which a navigation sent
 * on a just-closed pooled connection could go unanswered (the probable cause of the Firefox CI timeout loading
 * Transition after the server had been idle for about two minutes). headersTimeout must exceed keepAliveTimeout.
 */
/**
 * C.11B: the handler of a web server, so that a fault in one request ends that request. Node ends the whole process when nobody catches the error of
 * an asynchronous handler, and with it the requests of everybody else. The fault is written down, without the address's query: it can hold a code.
 */
export const guarded = (handler) => (req, res, ...more) => Promise.resolve().then(() => handler(req, res, ...more)).catch((e) => {
  console.error(JSON.stringify({ level: 'error', msg: 'web server: a request failed', method: req.method, path: String(req.url).split('?')[0].slice(0, 120), error: String(e?.message ?? e).slice(0, 200) }));
  if (res.headersSent) return res.destroy();
  res.writeHead(500, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('Something went wrong');
});

export function keepAlive(server) {
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  return server;
}

/**
 * C.10.8: an orderly stop. Node ignores SIGTERM when it is the first process of a container and nobody listens for it, so Docker waited for
 * its whole grace period and then killed the web server in the middle of its requests. Now: no new connections, the running
 * requests are finished, then the end; at most eight seconds.
 */
/** Where a web server listens: everywhere, as a container needs it, or on the one address in HOST (the demonstration: this computer only). */
export const listenHost = (usual = '0.0.0.0', env = process.env) => (isIP(env.HOST ?? '') ? env.HOST : usual);

export function stopOnSignal(server, graceMs = 8_000) {
  for (const s of ['SIGTERM', 'SIGINT']) process.once(s, () => {
    server.close(() => process.exit(0));
    setInterval(() => server.closeIdleConnections(), 100); // a finished request leaves its connection open for the next one
    setTimeout(() => process.exit(0), graceMs).unref();
  });
  return server;
}
