#!/usr/bin/env node
// Dependency-free MOCK OpenID provider for smoke and browser tests (never for real use). Serves discovery and JWKS,
// and supports two ways to sign in:
//  • POST /test/token {sub, amr, email?}: mints a token directly (container smoke tests).
//  • Authorization code + PKCE (C.7.2): GET /authorize shows a test sign-in form (e-mail, verified, MFA); GET
//    /authorize/approve issues a single-use code bound to the client, redirect URI and S256 challenge; POST /token
//    exchanges it. redirect_uri must be on the REDIRECT_URIS allow-list (exact match), as a real provider enforces.
// Usage: PORT=4210 ISSUER=http://idp:4210 AUDIENCE=tropos-staging-api CLIENT_ID=tropos-web \
//        REDIRECT_URIS=http://127.0.0.1:5276/ node scripts/mock-idp.mjs
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { readFileSync } from 'node:fs';
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

const port = Number(process.env.PORT || 4210);
const issuer = process.env.ISSUER || `http://127.0.0.1:${port}`;
const audience = process.env.AUDIENCE || 'tropos-staging-api';
const clientId = process.env.CLIENT_ID || 'tropos-web';
const redirectUris = (process.env.REDIRECT_URIS || '').split(',').map((s) => s.trim()).filter(Boolean);
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
// A new key gets a new name, as at a real provider: after a restart the API asks for the keys again instead of refusing everybody.
const kid = `mock-${createHash('sha256').update(publicKey.export({ format: 'der', type: 'spki' })).digest('hex').slice(0, 12)}`;
const jwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Stable subject per e-mail address, as a provider would keep one subject per account. */
const subjectOf = (email) => `mock|${createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 20)}`;

function token(sub, amr, email, verified = true, extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' });
  // `email` (optional): the invited address; Core binds invitation acceptance to it (C.3 INV-02).
  const body = b64({ iss: issuer, aud: audience, sub, amr, ...(email ? { email, email_verified: verified } : {}), iat: now, exp: now + 600, ...extra });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

/** code → { clientId, redirectUri, challenge, email, verified, amr, nonce, exp } (single use, 60 s). */
const codes = new Map();

const handler = async (req, res) => {
  const u = new URL(req.url, issuer);
  const json = (status, o) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/.well-known/openid-configuration') return json(200, { issuer, jwks_uri: `${issuer}/jwks`, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, code_challenge_methods_supported: ['S256'] });
  if (u.pathname === '/jwks') return json(200, { keys: [jwk] });
  if (u.pathname === '/healthz') return json(200, { status: 'ok' });
  if (u.pathname === '/test/token' && req.method === 'POST') {
    let b = ''; for await (const c of req) b += c;
    const { sub = 'idp|smoke', amr = ['pwd'], email } = JSON.parse(b || '{}');
    return json(200, { id_token: token(sub, amr, email) });
  }
  if (u.pathname === '/authorize' || u.pathname === '/authorize/approve') {
    const q = Object.fromEntries(u.searchParams);
    // Refuse BEFORE redirecting anywhere: an unregistered redirect URI is never followed (open-redirect protection).
    if (q.client_id !== clientId || !redirectUris.includes(q.redirect_uri)) return json(400, { error: 'invalid_request', error_description: 'unknown client or unregistered redirect_uri' });
    if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge || '') || !q.state) {
      const back = new URL(q.redirect_uri); back.searchParams.set('error', 'invalid_request'); back.searchParams.set('state', q.state || '');
      res.writeHead(302, { location: back.toString() }); return res.end();
    }
    if (u.pathname === '/authorize') {
      const hidden = Object.entries(q).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mock identity provider (TEST ONLY)</title></head><body>
<main><h1>Mock identity provider</h1><p><strong>TEST ONLY.</strong> Never use for real accounts.</p>
<form method="get" action="/authorize/approve">${hidden}
<label>E-mail <input name="email" type="email" required autocomplete="off"></label>
<label><input name="verified" type="checkbox" value="1" checked> E-mail verified</label>
<label><input name="mfa" type="checkbox" value="1"> Used multi-factor authentication</label>
<button type="submit">Sign in</button> <button type="submit" name="deny" value="1">Cancel</button></form></main></body></html>`);
    }
    const back = new URL(q.redirect_uri);
    back.searchParams.set('state', q.state);
    if (q.deny || !q.email) back.searchParams.set('error', 'access_denied');
    else {
      const code = randomBytes(24).toString('base64url');
      codes.set(code, { clientId: q.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, email: q.email.trim(), verified: q.verified === '1', amr: q.mfa === '1' ? ['pwd', 'mfa'] : ['pwd'], exp: Date.now() + 60_000 });
      back.searchParams.set('code', code);
    }
    res.writeHead(302, { location: back.toString() }); return res.end();
  }
  if (u.pathname === '/token' && req.method === 'POST') {
    let b = ''; for await (const c of req) b += c;
    const f = Object.fromEntries(new URLSearchParams(b));
    const c = codes.get(f.code || '');
    codes.delete(f.code || ''); // single use, even when the exchange fails
    const ok = c && c.exp > Date.now() && f.grant_type === 'authorization_code' && f.client_id === c.clientId && f.redirect_uri === c.redirectUri
      && createHash('sha256').update(f.code_verifier || '').digest('base64url') === c.challenge;
    if (!ok) return json(400, { error: 'invalid_grant' });
    const sub = subjectOf(c.email);
    const t = token(sub, c.amr, c.email, c.verified);
    return json(200, { token_type: 'Bearer', expires_in: 600, id_token: t, access_token: t });
  }
  json(404, {});
};
// C.10.8: https when it is given a certificate, for the rehearsal with the real staging settings (scripts/staging-rehearsal.mjs).
const tls = process.env.TLS_CERT_FILE && process.env.TLS_KEY_FILE ? { cert: readFileSync(process.env.TLS_CERT_FILE), key: readFileSync(process.env.TLS_KEY_FILE) } : null;
(tls ? createHttps(tls, handler) : createHttp(handler)).listen(port, process.env.HOST ?? '0.0.0.0', () => console.log(`mock IdP on ${port} (issuer ${issuer}) — TEST ONLY`));
