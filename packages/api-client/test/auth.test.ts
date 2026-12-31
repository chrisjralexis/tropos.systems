import { describe, expect, it } from 'vitest';
import { beginSignIn, completeSignIn, createBffSessionHolder, createSessionHolder, pkceChallenge, type KeyValueStore } from '../src/auth';
import { createTroposClient, TroposApiError } from '../src/index';

const mem = (): KeyValueStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => { if (v == null) m.delete(k); else m.set(k, v); } }; };
const settings = { issuer: 'https://idp.example.invalid', clientId: 'tropos-ops', redirectUri: 'https://ops.example.invalid/auth/callback' };

function mockIdp() {
  const seen: { body?: URLSearchParams } = {};
  const f = (async (url: string, init?: RequestInit) => {
    if (url.endsWith('/.well-known/openid-configuration')) return new Response(JSON.stringify({ authorization_endpoint: 'https://idp.example.invalid/authorize', token_endpoint: 'https://idp.example.invalid/token' }), { headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/token')) { seen.body = new URLSearchParams(String(init?.body)); return new Response(JSON.stringify({ id_token: 'idtok.x.y', access_token: 'acc.x.y' }), { headers: { 'content-type': 'application/json' } }); }
    return new Response('nope', { status: 404 });
  }) as typeof fetch;
  return { f, seen };
}

describe('authorization code + PKCE', () => {
  it('uses S256 and verifies state; sends the verifier on exchange', async () => {
    const store = mem(); const { f, seen } = mockIdp();
    const url = new URL(await beginSignIn(settings, store, f));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('response_type')).toBe('code');
    const saved = JSON.parse(store.m.get('tropos.oidc.pkce')!);
    expect(url.searchParams.get('code_challenge')).toBe(await pkceChallenge(saved.verifier));
    const tok = await completeSignIn(settings, `${settings.redirectUri}?code=abc&state=${saved.state}`, store, f);
    expect(tok).toBe('idtok.x.y');
    expect(seen.body!.get('code_verifier')).toBe(saved.verifier);
    expect(store.m.has('tropos.oidc.pkce')).toBe(false); // single use
  });
  it('sends Core the token that was made for Tropos: the ID token when the audience is the application itself (Entra), else the access token', async () => {
    for (const [audience, token, asked] of [[settings.clientId, 'idtok.x.y', null], ['tropos', 'acc.x.y', 'tropos']] as const) {
      const store = mem(), { f } = mockIdp(), o = { ...settings, audience };
      expect(new URL(await beginSignIn(o, store, f)).searchParams.get('audience')).toBe(asked);
      expect(await completeSignIn(o, `${o.redirectUri}?code=abc&state=${JSON.parse(store.m.get('tropos.oidc.pkce')!).state}`, store, f)).toBe(token);
    }
  });
  it('rejects a mismatched state (login CSRF) and IdP errors', async () => {
    const store = mem(); const { f } = mockIdp();
    await beginSignIn(settings, store, f);
    await expect(completeSignIn(settings, `${settings.redirectUri}?code=abc&state=forged`, store, f)).rejects.toThrow(/state mismatch/);
    await expect(completeSignIn(settings, `${settings.redirectUri}?error=access_denied`, store, f)).rejects.toThrow(/access_denied/);
  });
});

describe('session holder + client refresh', () => {
  it('refreshes once on 401 and retries; concurrent 401s share one refresh', async () => {
    const store = mem();
    let refreshes = 0;
    const holder = createSessionHolder(store, async (rt) => { refreshes++; expect(rt).toBe('rt_old'); return { tokenType: 'Bearer', accessToken: 'new', refreshToken: 'rt_new', expiresIn: 900, sessionId: 's', refreshExpiresAt: '' }; });
    await holder.set({ tokenType: 'Bearer', accessToken: 'old', refreshToken: 'rt_old', expiresIn: 900, sessionId: 's', refreshExpiresAt: '' });
    const f = (async (_url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).authorization;
      return auth === 'Bearer new' ? new Response(JSON.stringify({ ok: 1 }), { headers: { 'content-type': 'application/json' } }) : new Response(JSON.stringify({ error: { code: 'unauthenticated', message: 'expired' } }), { status: 401, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const c = createTroposClient({ baseUrl: 'https://api.example.invalid', fetch: f, getToken: () => holder.accessToken(), onUnauthorized: () => holder.refresh() });
    const [a, b] = await Promise.all([c.request('GET', '/v1/me'), c.request('GET', '/v1/sites')]);
    expect(a).toEqual({ ok: 1 }); expect(b).toEqual({ ok: 1 });
    expect(refreshes).toBe(1);
  });
  it('a failed refresh clears the session (sign-in required)', async () => {
    const store = mem();
    const holder = createSessionHolder(store, async () => { throw new Error('reused'); });
    await holder.set({ tokenType: 'Bearer', accessToken: 'a', refreshToken: 'rt', expiresIn: 900, sessionId: 's', refreshExpiresAt: '' });
    expect(await holder.refresh()).toBe(false);
    expect(await holder.accessToken()).toBeNull();
  });
});

describe('Phase 6.5: a dropped connection is not a session expiry', () => {
  it('a network failure during refresh keeps the stored session; a rejection clears it', async () => {
    const data = new Map<string, string>();
    const store: KeyValueStore = { get: (k) => data.get(k) ?? null, set: (k, v) => { if (v == null) data.delete(k); else data.set(k, v); } };
    const tokens = JSON.stringify({ tokenType: 'Bearer', accessToken: 'a', refreshToken: 'rt', expiresIn: 900, sessionId: 's', refreshExpiresAt: '' });
    data.set('tropos.session', tokens);
    const offline = createSessionHolder(store, async () => { throw Object.assign(new Error('Cannot reach the Tropos service'), { status: 0 }); });
    await expect(offline.refresh()).rejects.toThrow(/Cannot reach/);
    expect(data.get('tropos.session')).toBe(tokens);
    await new Promise((ok) => setTimeout(ok, 0));
    const rejected = createSessionHolder(store, async () => { throw Object.assign(new Error('invalid refresh token'), { status: 401 }); });
    expect(await rejected.refresh()).toBe(false);
    expect(data.has('tropos.session')).toBe(false);
  });
});


describe('C.7.5 return path after sign-in', () => {
  it('only an in-app hash route is kept; URLs, other origins and scripts are dropped', async () => {
    const { safeReturnHash } = await import('../src/auth');
    expect(safeReturnHash('#/submissions/GD')).toBe('#/submissions/GD');
    for (const bad of ['https://evil.example.invalid', '//evil.example.invalid', '#//evil.example.invalid/x?', 'javascript:alert(1)', '#/x"><script>', '/somewhere', 42, null, '#/' + 'a'.repeat(300)])
      expect(safeReturnHash(bad)).toBe('');
  });
});

// C.10.8: found in the staging rehearsal. A database that was away for a moment, or a busy shared address, signed people out.
describe('only a refusal ends a session', () => {
  const answers = (...list: (number | Error)[]) => { let i = 0; return { calls: () => i, f: (async () => { const a = list[Math.min(i++, list.length - 1)]!; if (a instanceof Error) throw a;
    return new Response(JSON.stringify(a === 200 ? { accessToken: `access_${i}` } : { error: { code: 'x', message: 'x' } }), { status: a, headers: a === 429 ? { 'retry-after': '7' } : {} }); }) as typeof fetch }; };
  it('web: 429, 5xx and no connection keep the session, are said as what they are, and the next request tries again', async () => {
    for (const [trouble, status] of [[429, 429], [500, 500], [503, 503], [new TypeError('fetch failed'), 0]] as const) {
      const a = answers(200, trouble, 200), h = createBffSessionHolder('', a.f); expect(await h.accessToken()).toBe('access_1');
      const e = await h.refresh().catch((x: unknown) => x); expect(e).toBeInstanceOf(TroposApiError); expect((e as TroposApiError).status).toBe(status); expect(await h.accessToken()).toBe('access_1');
      if (trouble === 429) expect((e as TroposApiError).retryAfterSeconds).toBe(7);
      expect(await h.refresh()).toBe(true); expect(await h.accessToken()).toBe('access_3');
    }
  });
  it('web: a refusal ends it, and a page that opens during trouble is not told that nobody is signed in', async () => {
    const gone = createBffSessionHolder('', answers(200, 401).f); await gone.accessToken(); expect(await gone.refresh()).toBe(false); expect(await gone.accessToken()).toBeNull();
    const opened = createBffSessionHolder('', answers(503, 200).f); await expect(opened.accessToken()).rejects.toMatchObject({ status: 503 }); expect(await opened.accessToken()).toBe('access_2');
    const nobody = answers(401), none = createBffSessionHolder('', nobody.f); expect(await none.accessToken()).toBeNull(); expect(await none.accessToken()).toBeNull(); expect(nobody.calls()).toBe(1);
  });
  it('Driver: the same rule for the stored session', async () => {
    const old = { tokenType: 'Bearer' as const, accessToken: 'old', refreshToken: 'rt', expiresIn: 900, sessionId: 's', refreshExpiresAt: '' };
    for (const [status, stays] of [[0, true], [429, true], [500, true], [503, true], [401, false], [403, false], [422, false]] as const) {
      const store = mem(), h = createSessionHolder(store, async () => { throw new TroposApiError(status, 'internal', 'x'); }); await h.set(old);
      if (stays) { await expect(h.refresh()).rejects.toMatchObject({ status }); expect(await h.accessToken()).toBe('old'); } else { expect(await h.refresh()).toBe(false); expect(await h.accessToken()).toBeNull(); }
    }
  });
});
