// Browser/React Native sign-in helpers for Tropos.
//
// • Authorization-code + PKCE against the managed identity provider (no client secret, no
//   implicit flow). The resulting IdP token is exchanged at POST /v1/auth/session for a Tropos
//   session (short access token + rotating refresh token).
// • A small session holder that refreshes on 401 (wire it to createTroposClient's onUnauthorized).
//
// Storage is injected so web apps can use sessionStorage and the Driver can use the platform's
// secure store (expo-secure-store) without this package depending on either.
import { TroposApiError, type SessionTokens } from './index';

export interface KeyValueStore { get(key: string): string | null | Promise<string | null>; set(key: string, value: string | null): void | Promise<void> }

export interface OidcSettings { issuer: string; clientId: string; redirectUri: string; scope?: string; audience?: string | null }
interface Discovery { authorization_endpoint: string; token_endpoint: string; end_session_endpoint?: string }

/** Has the API an audience of its own at the provider? Then the access token carries it. When the audience is the application itself (Microsoft Entra ID,
 *  docs/94 §6), the ID token is the one that was made for it, and the access token belongs to somebody else. */
export const hasOwnAudience = (o: { audience?: string | null; clientId?: string | null }): boolean => !!o.audience && o.audience !== o.clientId;
const b64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export function randomString(n = 32): string {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return b64url(a);
}
export async function pkceChallenge(verifier: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return b64url(new Uint8Array(d));
}
export async function discover(issuer: string, f: typeof fetch = fetch): Promise<Discovery> {
  const r = await f(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`);
  if (!r.ok) throw new Error(`OIDC discovery failed (${r.status})`);
  return (await r.json()) as Discovery;
}

/** Build the authorization URL and remember state + verifier for the callback. */
export async function beginSignIn(o: OidcSettings, store: KeyValueStore, f: typeof fetch = fetch): Promise<string> {
  const d = await discover(o.issuer, f);
  const verifier = randomString(48);
  const state = randomString(16);
  await store.set('tropos.oidc.pkce', JSON.stringify({ verifier, state, redirectUri: o.redirectUri }));
  const p = new URLSearchParams({ response_type: 'code', client_id: o.clientId, redirect_uri: o.redirectUri, scope: o.scope ?? 'openid profile email', state, code_challenge: await pkceChallenge(verifier), code_challenge_method: 'S256' });
  if (hasOwnAudience(o)) p.set('audience', o.audience!);
  return `${d.authorization_endpoint}?${p.toString()}`;
}

/** Handle the redirect: verify state, exchange the code (PKCE), return the IdP token to send to Tropos. */
export async function completeSignIn(o: OidcSettings, callbackUrl: string, store: KeyValueStore, f: typeof fetch = fetch): Promise<string> {
  const u = new URL(callbackUrl);
  const saved = JSON.parse((await store.get('tropos.oidc.pkce')) ?? 'null') as { verifier: string; state: string; redirectUri: string } | null;
  await store.set('tropos.oidc.pkce', null);
  if (u.searchParams.get('error')) throw new Error(`Sign-in was not completed: ${u.searchParams.get('error_description') ?? u.searchParams.get('error')}`);
  if (!saved || u.searchParams.get('state') !== saved.state) throw new Error('Sign-in response did not match this browser session (state mismatch).');
  const code = u.searchParams.get('code');
  if (!code) throw new Error('No authorization code returned.');
  const d = await discover(o.issuer, f);
  const r = await f(d.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: saved.redirectUri, client_id: o.clientId, code_verifier: saved.verifier }).toString() });
  if (!r.ok) throw new Error(`Token exchange failed (${r.status})`);
  const t = (await r.json()) as { id_token?: string; access_token?: string };
  // When an API audience is configured the access token carries it; otherwise use the ID token (aud = client id).
  const tok = hasOwnAudience(o) ? t.access_token : t.id_token ?? t.access_token;
  if (!tok) throw new Error('The identity provider returned no token.');
  return tok;
}

/** C.7.2: an invitation carried through the identity provider round trip (kept in session storage, never in the URL). */
export interface PendingInvitation { kind: 'transition' | 'organisation'; token: string; displayName: string }
export interface BffSignInResult { accessToken: string; /** C.7.5: the in-app location (#/…) to return to, validated; '' if none. */ returnHash: string; invitation: { kind: string; jurisdiction: string | null; role: string | null; tenantId: string | null } | null }

/**
 * C.7.2: start a sign-in that the web server (BFF) completes. The page keeps the PKCE verifier and state (and an
 * invitation, if any) in `store`; the returned URL is the BFF's /bff/oidc/login, which redirects to the identity
 * provider. `redirectUri` is the app's own root. `fresh` asks the provider for a new sign-in (used for invitations).
 */
/** Only an in-app hash route may be restored after sign-in: never a URL, never another origin (no open redirect). */
export const safeReturnHash = (h: unknown) => (typeof h === 'string' && /^#\/[A-Za-z0-9/_\-.]{0,200}$/.test(h) ? h : '');
export async function beginBffSignIn(store: KeyValueStore, o: { redirectUri: string; invitation?: PendingInvitation; fresh?: boolean; base?: string; returnHash?: string }): Promise<string> {
  const verifier = randomString(48);
  const state = randomString(16);
  await store.set('tropos.oidc.pkce', JSON.stringify({ verifier, state, redirectUri: o.redirectUri, invitation: o.invitation ?? null, returnHash: safeReturnHash(o.returnHash) }));
  const p = new URLSearchParams({ redirect_uri: o.redirectUri, state, code_challenge: await pkceChallenge(verifier) });
  if (o.fresh) p.set('fresh', '1');
  return `${o.base ?? ''}/bff/oidc/login?${p.toString()}`;
}

/** The pending invitation stored by beginBffSignIn, if the page needs to show it after the redirect. */
export async function pendingInvitation(store: KeyValueStore): Promise<PendingInvitation | null> {
  return (JSON.parse((await store.get('tropos.oidc.pkce')) ?? 'null') as { invitation?: PendingInvitation } | null)?.invitation ?? null;
}

/** C.7.2: handle the identity provider's redirect: check state, then let the BFF exchange the code, accept any pending
 *  invitation and start the session (refresh token in an HttpOnly cookie). Returns the in-memory access token. */
export async function completeBffSignIn(callbackUrl: string, store: KeyValueStore, f: typeof fetch = (i, init) => fetch(i, init), base = ''): Promise<BffSignInResult> {
  const u = new URL(callbackUrl);
  const saved = JSON.parse((await store.get('tropos.oidc.pkce')) ?? 'null') as { verifier: string; state: string; redirectUri: string; invitation: PendingInvitation | null; returnHash?: string } | null;
  await store.set('tropos.oidc.pkce', null); // single use, whatever happens next
  if (u.searchParams.get('error')) throw new Error(u.searchParams.get('error') === 'access_denied' ? 'Sign-in was cancelled.' : `Sign-in was not completed: ${u.searchParams.get('error_description') ?? u.searchParams.get('error')}`);
  if (!saved || u.searchParams.get('state') !== saved.state) throw new Error('Sign-in response did not match this browser session (state mismatch). Start again from the link or the Sign in button.');
  const code = u.searchParams.get('code');
  if (!code) throw new Error('No authorization code returned.');
  const r = await f(`${base}/bff/oidc/callback`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' },
    body: JSON.stringify({ code, codeVerifier: saved.verifier, redirectUri: saved.redirectUri, invitation: saved.invitation }) });
  const j = (await r.json().catch(() => ({}))) as { accessToken?: string; invitation?: BffSignInResult['invitation']; error?: { message?: string } };
  if (!r.ok || !j.accessToken) throw Object.assign(new Error(j.error?.message ?? `sign-in failed (${r.status})`), { status: r.status, invitation: j.invitation ?? null });
  return { accessToken: j.accessToken, invitation: j.invitation ?? null, returnHash: safeReturnHash(saved.returnHash) };
}

/** Only an answer that refuses the session ends it. No connection, a busy server (429) or a failing one (5xx) says nothing about the
 *  session: the person stays signed in and the next request tries again (C.10.8; Phase 6.5 had this for a lost connection only). */
const refusesSession = (status: unknown) => [400, 401, 403, 422].includes(status as number);

/** Holds a Tropos session and refreshes it. One refresh in flight at a time. */
export function createSessionHolder(store: KeyValueStore, refresh: (refreshToken: string) => Promise<SessionTokens>, key = 'tropos.session') {
  let cache: SessionTokens | null = null;
  let inflight: Promise<boolean> | null = null;
  const load = async () => (cache ??= JSON.parse((await store.get(key)) ?? 'null'));
  return {
    async accessToken() { return (await load())?.accessToken ?? null; },
    async set(s: SessionTokens | null) { cache = s; await store.set(key, s ? JSON.stringify(s) : null); },
    async clear() { cache = null; await store.set(key, null); },
    /** Use as createTroposClient({ onUnauthorized }). */
    refresh(): Promise<boolean> {
      inflight ??= (async () => {
        const cur = await load();
        if (!cur) return false;
        try { const next = await refresh(cur.refreshToken); cache = next; await store.set(key, JSON.stringify(next)); return true; }
        catch (e) {
          if (typeof (e as { status?: unknown })?.status === 'number' && !refusesSession((e as { status: number }).status)) throw e;
          cache = null; await store.set(key, null); return false;
        }
        finally { setTimeout(() => { inflight = null; }, 0); }
      })();
      return inflight;
    },
  };
}

/**
 * Browser session through the web server's /bff endpoints (staging/production web apps).
 * The refresh token stays in an HttpOnly cookie the page cannot read; the access token is kept in
 * memory only and restored after a reload by calling /bff/refresh. Same interface as
 * createSessionHolder, plus start(idToken) after the OIDC redirect.
 */
export function createBffSessionHolder(base = '', f: typeof fetch = (input, init) => fetch(input, init)) {
  let access: string | null = null;
  let inflight: Promise<boolean> | null = null;
  let restored = false;
  const post = (path: string, body?: unknown, auth?: string | null) => f(`${base}/bff/${path}`, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const holder = {
    /** Exchange the identity-provider token; the server sets the refresh cookie. */
    async start(idToken: string) {
      const r = await post('session', { idToken });
      const j = (await r.json()) as { accessToken?: string; error?: { message?: string } };
      if (!r.ok || !j.accessToken) throw new Error(j.error?.message ?? `sign-in failed (${r.status})`);
      access = j.accessToken; restored = true;
    },
    async accessToken() {
      if (!access && !restored) { await holder.refresh(); restored = true; } // no answer: asked again next time
      return access;
    },
    async set(_: unknown) { /* tokens are never handed to the page in cookie mode */ },
    /** C.7.2: adopt the access token returned by /bff/oidc/callback (the refresh token is already in the cookie). */
    adopt(accessToken: string) { access = accessToken; restored = true; },
    async clear() { const a = access; access = null; restored = true; try { await post('logout', {}, a); } catch { /* offline */ } },
    refresh(): Promise<boolean> {
      inflight ??= (async () => {
        try {
          const r = await post('refresh').catch(() => { throw new TroposApiError(0, 'network', 'Cannot reach the Tropos service'); });
          if (r.ok) { access = ((await r.json()) as { accessToken: string }).accessToken; return true; }
          if (refusesSession(r.status)) { access = null; return false; }
          const wait = Number(r.headers?.get('retry-after'));
          throw new TroposApiError(r.status, 'upstream_unavailable', 'Tropos cannot renew your session at the moment. You are still signed in; try again in a minute.', undefined, undefined, wait > 0 ? wait : undefined);
        } finally { inflight = null; }
      })();
      return inflight;
    },
  };
  return holder;
}
