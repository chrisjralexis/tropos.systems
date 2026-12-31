// Tropos Driver sign-in and token storage.
//
// • Tokens: Tropos session (15-min access + rotating refresh). On iOS/Android they are kept in the
//   platform keystore via expo-secure-store. On web they are held in memory only: no refresh token is ever
//   written to browser storage where injected script could read it; a reload signs in again (the web build is a
//   preview channel — a hosted web Driver would use the same cookie BFF as Operations and Energy).
// • Demo profile (API in dev auth mode): synthetic sandbox account, exchanged for a Tropos session.
// • Staging/production (API in oidc mode): managed identity provider, authorization code + PKCE via
//   expo-auth-session; the IdP token is exchanged at POST /v1/auth/session.
// APIs used are the Expo SDK 57 ones (checked against the installed type definitions).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createSessionHolder, createTroposClient, hasOwnAudience, type KeyValueStore } from '@tropos/api-client';
import { API_URL, IS_LIVE } from './config';
import { setTokenProvider } from './live';

WebBrowser.maybeCompleteAuthSession();

const web = Platform.OS === 'web';
const memory = new Map<string, string>();
export const tokenStore: KeyValueStore = web
  ? { get: (k) => memory.get(k) ?? null, set: (k, v) => { if (v == null) memory.delete(k); else memory.set(k, v); } }
  : {
      get: (k) => SecureStore.getItemAsync(k.replace(/[^A-Za-z0-9._-]/g, '_')),
      set: async (k, v) => { const key = k.replace(/[^A-Za-z0-9._-]/g, '_'); if (v == null) await SecureStore.deleteItemAsync(key); else await SecureStore.setItemAsync(key, v, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }); },
    };

const plain = () => createTroposClient({ baseUrl: API_URL ?? 'http://invalid.local', timeoutMs: 10_000 });
export const session = createSessionHolder(tokenStore, (rt) => plain().refreshSession(rt), 'tropos.driver.session');
setTokenProvider({ access: () => session.accessToken(), refresh: () => session.refresh() });
// Synthetic sandbox account for the DEMO profile only (the API refuses dev sign-in elsewhere).
const DEV_EMAIL = process.env.EXPO_PUBLIC_TROPOS_DEV_EMAIL || 'driver.demo@example.invalid';

/** Experience Centre persona link (web, development sign-in only): `?as=<synthetic>@example.invalid`.
 *  Ignored under OIDC; the API refuses dev sign-in outside the demo profile anyway. */
function personaFromUrl(): string | null {
  if (Platform.OS !== 'web' || typeof globalThis.location === 'undefined') return null;
  const as = new URLSearchParams(globalThis.location.search).get('as');
  return as && /^[a-z0-9._-]{1,64}@example\.invalid$/.test(as) ? as : null;
}

/** Signed in already (stored session)? In the demo profile, sign in with the synthetic sandbox account
 *  (or the persona in the link, which always replaces a stored demo session). */
export async function signInSandbox(): Promise<'signed-in' | 'sign-in-required'> {
  if (!IS_LIVE) return 'signed-in';
  const persona = personaFromUrl();
  if (!persona && (await session.accessToken())) return 'signed-in';
  const cfg = await authConfig();
  if (cfg.mode === 'oidc') return (await session.accessToken()) ? 'signed-in' : 'sign-in-required';
  await devSignIn(persona ?? DEV_EMAIL);
  return 'signed-in';
}

export interface AuthConfig { mode: 'dev' | 'oidc'; profile: string; issuer?: string; clientId?: string | null; audience?: string | null; notice: string }
let cached: AuthConfig | null = null;
export async function authConfig(): Promise<AuthConfig> {
  if (cached) return cached;
  const m: any = await plain().meta();
  cached = { mode: m.authMode, profile: m.profile ?? 'demo', issuer: m.auth?.issuer, clientId: m.auth?.clientId ?? null, audience: m.auth?.audience ?? null, notice: m.notice ?? '' };
  return cached;
}

/** Demo only: synthetic account → Tropos session. */
export async function devSignIn(email: string) {
  const c = plain();
  const { token } = await c.devLogin(email);
  await session.set(await c.exchangeSession(token));
}

/** Staging/production: authorization code + PKCE with the managed identity provider. */
export async function oidcSignIn(): Promise<'signed-in' | 'cancelled'> {
  const cfg = await authConfig();
  if (!cfg.issuer || !cfg.clientId) throw new Error('Sign-in is not configured for this environment (missing issuer or client id).');
  const discovery = await AuthSession.fetchDiscoveryAsync(cfg.issuer);
  const redirectUri = AuthSession.makeRedirectUri({ scheme: 'tropos', path: 'auth' });
  const request = new AuthSession.AuthRequest({ clientId: cfg.clientId, redirectUri, scopes: ['openid', 'profile', 'email'], usePKCE: true, extraParams: hasOwnAudience(cfg) ? { audience: cfg.audience! } : {} });
  const result = await request.promptAsync(discovery);
  if (result.type !== 'success') return 'cancelled';
  const tokens = await AuthSession.exchangeCodeAsync({ clientId: cfg.clientId, code: result.params.code!, redirectUri, extraParams: { code_verifier: request.codeVerifier ?? '' } }, discovery);
  const idpToken = hasOwnAudience(cfg) ? tokens.accessToken : tokens.idToken ?? tokens.accessToken;
  await session.set(await plain().exchangeSession(idpToken));
  return 'signed-in';
}

export async function signOut() {
  try {
    const t = await session.accessToken();
    if (t) await createTroposClient({ baseUrl: API_URL ?? 'http://invalid.local', getToken: () => t }).logout();
  } catch { /* already signed out */ }
  await session.clear();
}
