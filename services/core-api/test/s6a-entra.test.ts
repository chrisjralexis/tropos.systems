// Stage 6A: tokens in the shape of Microsoft Entra ID (v2.0, one directory) against the ordinary OIDC integration. The shape follows Microsoft's public
// reference for ID tokens and optional claims; the keys, the directory, the people and the addresses are invented, and nothing leaves this computer.
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAuthProvider } from '../src/auth/principal';
import { loadConfig } from '../src/config';
import { bootstrapAdmin } from '../src/db/bootstrap';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { createApp } from '../src/http/app';
import { buildDeps } from '../src/server';

const DIR = '11111111-2222-4333-8444-555555555555', APP = '66666666-7777-4888-8999-aaaaaaaaaaaa', ISSUER = `https://login.microsoftonline.com/${DIR}/v2.0`;
let app: ReturnType<typeof createApp>, deps: Awaited<ReturnType<typeof buildDeps>>, server: http.Server, admin = '';
/** An ID token of Entra: pairwise `sub`, `oid`, `tid`, `ver`, no `email_verified`. */
let entra: (sub: string, more?: Record<string, unknown>, o?: { iss?: string; aud?: string }) => Promise<string>;
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256'), jwk = { ...(await exportJWK(publicKey)), kid: 'k', alg: 'RS256', use: 'sig' };
  server = http.createServer((_, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const keys = `http://127.0.0.1:${(server.address() as { port: number }).port}/keys`;
  entra = (sub, more = {}, o = {}) => new SignJWT({ ver: '2.0', tid: DIR, oid: `00000000-0000-4000-8000-${Buffer.from(sub).toString('hex').padEnd(12, '0').slice(0, 12)}`, name: 'SYNTHETIC person', preferred_username: 'person@staff.example.invalid', ...more })
    .setProtectedHeader({ alg: 'RS256', kid: 'k', typ: 'JWT' }).setSubject(sub).setIssuer(o.iss ?? ISSUER).setAudience(o.aud ?? APP).setIssuedAt().setExpirationTime('1h').sign(privateKey);
  const env = { TROPOS_ENV: 'test', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: keys, SIMULATION: 'on', AUTH_RATE_LIMIT_PER_MIN: '200' } as unknown as NodeJS.ProcessEnv;
  deps = await buildDeps(env, { auth: createAuthProvider({ ...loadConfig(env), OIDC_ISSUER: ISSUER, OIDC_AUDIENCE: APP, OIDC_CLIENT_ID: APP }) });
  await migrate(deps.db); await seed(deps.db, { energyDays: 1 }); app = createApp(deps);
  const inv = await bootstrapAdmin(deps.db, 'ada@staff.example.invalid');
  expect((await accept(inv.token, await entra('pair-ada', { email: 'ada@staff.example.invalid', xms_edov: true, amr: ['pwd', 'mfa'] }))).status).toBe(201);
  admin = (await (await session(await entra('pair-ada', { amr: ['pwd', 'mfa'] }))).json() as { accessToken: string }).accessToken;
}, 60_000);
afterAll(async () => { await deps?.db.close(); server?.close(); });
const post = (p: string, body: unknown, token?: string) => app.request(p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const accept = async (token: string, id: string) => post('/v1/invitations/accept', { token, displayName: 'SYNTHETIC person' }, id);
const session = async (idToken: string) => post('/v1/auth/session', { idToken });
const invite = async (email: string) => { const r = await post('/v1/invitations', { tenantId: 'ten_gog', email, role: 'fleet_driver' }, admin); expect(r.status).toBe(201); return (await r.json() as { token: string }).token; };

describe('an address counts only when its domain was verified', () => {
  it('refuses the plain token of Entra, also one that denies it, and keeps the invitation usable', async () => {
    const t = await invite('ben@staff.example.invalid'), email = 'ben@staff.example.invalid';
    expect((await accept(t, await entra('pair-ben'))).status).toBe(403); // no address at all
    expect((await accept(t, await entra('pair-ben', { email }))).status).toBe(403);
    for (const no of [false, 0, '0', 'false', '', 'yes', null, {}]) expect((await accept(t, await entra('pair-ben', { email, xms_edov: no }))).status, String(no)).toBe(403);
    expect((await accept(t, await entra('pair-ben', { email, xms_edov: true, email_verified: false }))).status).toBe(403);
    expect((await accept(t, await entra('pair-ben', { email: 'eve@staff.example.invalid', xms_edov: true }))).status).toBe(403); // the same domain is no invitation
    expect((await accept(t, await entra('pair-ben', { email, xms_edov: true }))).status).toBe(201);
  });
  it('also with OIDC_EMAIL_VERIFIED=implied a denied address stays refused', async () => {
    const t = await invite('cleo@staff.example.invalid'), was = deps.cfg.OIDC_EMAIL_VERIFIED; deps.cfg.OIDC_EMAIL_VERIFIED = 'implied';
    try { expect((await accept(t, await entra('pair-cleo', { email: 'cleo@staff.example.invalid', xms_edov: false }))).status).toBe(403); } finally { deps.cfg.OIDC_EMAIL_VERIFIED = was; }
  });
  it('a claim of that name from any other provider means nothing', async () => {
    const seen = createAuthProvider({ ...deps.cfg, OIDC_ISSUER: 'https://other.example.invalid', OIDC_AUDIENCE: APP });
    expect((await seen.verify(await entra('x', { email: 'x@staff.example.invalid', xms_edov: true }, { iss: 'https://other.example.invalid' }))).emailVerified).toBeUndefined();
  });
});

it('the other sign-in services of Microsoft are read as strictly, a service that only has such a name is not one of them', async () => {
  const claims = async (iss: string) => createAuthProvider({ ...deps.cfg, OIDC_ISSUER: iss, OIDC_AUDIENCE: APP }).verify(await entra('x', { email: 'x@staff.example.invalid', amr: ['pwd', 'otp'], email_verified: true }, { iss }));
  for (const iss of ['https://customers.ciamlogin.com/x/v2.0', 'https://sts.windows.net/x/', 'https://login.microsoftonline.us/x/v2.0']) expect(await claims(iss), iss).toMatchObject({ amr: [], emailVerified: undefined });
  for (const iss of ['https://ciamlogin.com.example.invalid', 'https://notciamlogin.com/x']) expect(await claims(iss), iss).toMatchObject({ amr: ['pwd', 'otp'], emailVerified: true });
});

describe('who gets in', () => {
  it('nobody without an invitation, whatever the directory, the domain or a role in the token says', async () => {
    const r = await session(await entra('pair-stranger', { email: 'dora@staff.example.invalid', xms_edov: true, amr: ['pwd', 'mfa'], roles: ['platform_admin'], groups: ['admins'] })); expect(r.status).toBe(401);
  });
  it('a privileged role needs "mfa" itself; the name of one method is not a second factor', async () => {
    for (const amr of [undefined, ['pwd'], ['otp'], ['sms'], ['hwk'], ['fido'], ['pwd', 'otp'], ['wia'], ['x509']]) expect((await session(await entra('pair-ada', amr ? { amr } : {}))).status, String(amr)).toBe(403);
    for (const amr of [['pwd', 'mfa'], ['totp', 'mfa'], ['fido', 'mfa']]) expect((await session(await entra('pair-ada', { amr }))).status, String(amr)).toBe(201);
  });
  it('another directory and another application are refused', async () => {
    const good = { amr: ['pwd', 'mfa'] };
    expect((await session(await entra('pair-ada', good, { iss: 'https://login.microsoftonline.com/99999999-2222-4333-8444-555555555555/v2.0' }))).status).toBe(401);
    expect((await session(await entra('pair-ada', good, { iss: `https://sts.windows.net/${DIR}/` }))).status).toBe(401);
    expect((await session(await entra('pair-ada', good, { aud: '00000003-0000-0000-c000-000000000000' }))).status).toBe(401); // what Entra issues for Microsoft Graph
  });
  it('a person who is deactivated in Tropos is out at once, although Entra still signs them in', async () => {
    const t = await invite('finn@staff.example.invalid'), made = await (await accept(t, await entra('pair-finn', { email: 'finn@staff.example.invalid', xms_edov: true }))).json() as { userId: string };
    const s = await (await session(await entra('pair-finn'))).json() as { accessToken: string }; expect((await app.request('/v1/me', { headers: { authorization: `Bearer ${s.accessToken}` } })).status).toBe(200);
    expect((await post(`/v1/users/${made.userId}/deactivate`, {}, admin)).status).toBe(200);
    expect((await app.request('/v1/me', { headers: { authorization: `Bearer ${s.accessToken}` } })).status).toBe(401); expect((await session(await entra('pair-finn'))).status).toBe(401);
  });
});

describe('the settings', () => {
  const base = { TROPOS_ENV: 'staging', AUTH_MODE: 'oidc', DATABASE_URL: 'postgres://r@db.example.invalid/t?sslmode=verify-full', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', OBJECT_STORAGE: 's3', S3_BUCKET: 'b', AUTO_SEED: 'off' };
  const good = { ...base, OIDC_ISSUER: ISSUER, OIDC_JWKS_URL: `https://login.microsoftonline.com/${DIR}/discovery/v2.0/keys`, OIDC_AUDIENCE: APP, OIDC_CLIENT_ID: APP };
  const load = (more: Record<string, string | undefined>) => () => loadConfig({ ...good, ...more } as NodeJS.ProcessEnv);
  it('accepts one directory and its application', () => { expect(load({})).not.toThrow(); });
  it('refuses what would let in everybody with a Microsoft account, and a token that was made for somebody else', () => {
    for (const x of ['common', 'organizations', 'consumers', '9188040d-6c67-4c5b-b112-36a304b66dad']) expect(load({ OIDC_ISSUER: `https://login.microsoftonline.com/${x}/v2.0` }), x).toThrow(/OIDC_ISSUER must be/);
    expect(load({ OIDC_ISSUER: `${ISSUER}/` })).toThrow(/without a slash/);
    expect(load({ OIDC_JWKS_URL: 'https://login.microsoftonline.com/common/discovery/v2.0/keys' })).toThrow(/OIDC_JWKS_URL/);
    expect(load({ OIDC_EMAIL_VERIFIED: 'implied' })).toThrow(/must stay on required/);
    expect(load({ OIDC_AUDIENCE: 'tropos' })).toThrow(/OIDC_AUDIENCE must be the application/);
    expect(load({ OIDC_AUDIENCE: undefined })).toThrow(/OIDC_AUDIENCE is required in staging/);
  });
  it('leaves every other provider as it was: no Microsoft 365 is needed', () => { expect(load({ OIDC_ISSUER: 'https://login.example.invalid/', OIDC_JWKS_URL: 'https://login.example.invalid/keys', OIDC_AUDIENCE: 'tropos', OIDC_CLIENT_ID: 'web' })).not.toThrow(); });
});
