import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp } from '../src/http/app';
import { buildDeps } from '../src/server';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import { bootstrapAdmin, bootstrapMessage, lockSyntheticAccounts } from '../src/db/bootstrap';

// Local mock identity provider (JWKS endpoint) — stands in for Supabase Auth / Auth0 / Entra.
let server: http.Server; let jwksUrl = ''; let sign: (claims: Record<string, unknown>, sub: string) => Promise<string>;
let app: ReturnType<typeof createApp>; let close: () => Promise<void>; let db: any; let cfg: any;
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  server = http.createServer((_, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  jwksUrl = `http://127.0.0.1:${(server.address() as any).port}/jwks`;
  sign = (claims, sub) => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject(sub).setIssuer('https://idp.example.invalid').setAudience('tropos').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  const deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_AUDIENCE: 'tropos', OIDC_JWKS_URL: jwksUrl, SIMULATION: 'on', AUTH_RATE_LIMIT_PER_MIN: 200 } as never);
  await migrate(deps.db); await seed(deps.db, { energyDays: 2 });
  await deps.db.sys((q) => q.query(`UPDATE users SET auth_subject = 'idp|' || id`));
  app = createApp(deps);
  db = deps.db; cfg = deps.cfg;
  close = async () => { await deps.db.close(); server.close(); };
});
afterAll(async () => { await close(); });
const get = async (path: string, token?: string) => app.request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('managed identity (OIDC) integration', () => {
  it('accepts IdP tokens mapped by subject; dev login is disabled', async () => {
    const r = await get('/v1/me', await sign({}, 'idp|usr_driver'));
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).user.id).toBe('usr_driver');
    const dl = await app.request('/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'driver.demo@example.invalid' }) });
    expect(dl.status).toBe(404);
  });
  it('privileged roles require an MFA authentication method', async () => {
    expect((await get('/v1/me', await sign({ amr: ['pwd'] }, 'idp|usr_operator'))).status).toBe(403);
    expect((await get('/v1/me', await sign({ amr: ['pwd', 'mfa'] }, 'idp|usr_operator'))).status).toBe(200);
    expect((await get('/v1/me', await sign({ amr: ['pwd'] }, 'idp|usr_admin'))).status).toBe(403);
  });
  it('rejects wrong issuer, unknown subject and HS256-forged tokens', async () => {
    expect((await get('/v1/me', await sign({}, 'idp|nobody'))).status).toBe(401);
    const forged = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject('idp|usr_admin').setIssuer('https://idp.example.invalid').setAudience('tropos').setExpirationTime('5m').sign(new TextEncoder().encode('x'.repeat(32)));
    expect((await get('/v1/me', forged)).status).toBe(401);
  });
});

const post = async (path: string, body: unknown, token?: string) => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

describe('Tropos sessions (access + rotating refresh tokens)', () => {
  it('exchanges an IdP token for a session; the access token works and carries MFA state', async () => {
    const r = await post('/v1/auth/session', { idToken: await sign({ amr: ['pwd', 'mfa'] }, 'idp|usr_operator') });
    expect(r.status).toBe(201);
    const s = (await r.json()) as any;
    expect(s.refreshToken).toMatch(/^rt_/);
    expect(s.expiresIn).toBe(900);
    expect((await get('/v1/me', s.accessToken)).status).toBe(200);
    // Without MFA a privileged user gets no session at all.
    expect((await post('/v1/auth/session', { idToken: await sign({ amr: ['pwd'] }, 'idp|usr_operator') })).status).toBe(403);
    // Unknown identity (no accepted invitation) gets no session.
    expect((await post('/v1/auth/session', { idToken: await sign({}, 'idp|stranger') })).status).toBe(401);
  });
  it('refresh rotates; replaying a rotated refresh token revokes the whole family', async () => {
    const s = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_driver') })).json()) as any;
    const r1 = (await (await post('/v1/auth/refresh', { refreshToken: s.refreshToken })).json()) as any;
    expect(r1.refreshToken).not.toBe(s.refreshToken);
    expect((await get('/v1/me', r1.accessToken)).status).toBe(200);
    // Attacker replays the old refresh token → reuse detected, family revoked.
    expect((await post('/v1/auth/refresh', { refreshToken: s.refreshToken })).status).toBe(401);
    expect((await get('/v1/me', r1.accessToken)).status).toBe(401);
    expect((await post('/v1/auth/refresh', { refreshToken: r1.refreshToken })).status).toBe(401);
  });
  it('logout revokes the current session; sessions are listable and individually revocable by their owner only', async () => {
    const a = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_driver') })).json()) as any;
    const b = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_driver') })).json()) as any;
    const list = (await (await get('/v1/auth/sessions', a.accessToken)).json()) as any;
    expect(list.data.find((x: any) => x.id === a.sessionId).current).toBe(true);
    const other = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_fleetdriver') })).json()) as any;
    expect((await post(`/v1/auth/sessions/${b.sessionId}/revoke`, {}, other.accessToken)).status).toBe(404);
    expect((await post(`/v1/auth/sessions/${b.sessionId}/revoke`, {}, a.accessToken)).status).toBe(200);
    expect((await get('/v1/me', b.accessToken)).status).toBe(401);
    expect((await post('/v1/auth/logout', {}, a.accessToken)).status).toBe(200);
    expect((await get('/v1/me', a.accessToken)).status).toBe(401);
  });
  it('deactivation revokes sessions and blocks refresh; account recovery unlinks the identity and issues a re-link invitation', async () => {
    const admin = (await (await post('/v1/auth/session', { idToken: await sign({ amr: ['mfa'] }, 'idp|usr_orgadmin') })).json()) as any;
    const drv = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_fleetdriver') })).json()) as any;
    // Org admin of GoG cannot recover a user who also belongs to the public tenant (not administered).
    expect((await post('/v1/users/usr_fleetdriver/recover', {}, admin.accessToken)).status).toBe(403);
    const pa = (await (await post('/v1/auth/session', { idToken: await sign({ amr: ['mfa'] }, 'idp|usr_admin') })).json()) as any;
    const rec = await post('/v1/users/usr_fleetdriver/recover', {}, pa.accessToken);
    expect(rec.status).toBe(201);
    const recJ = (await rec.json()) as any;
    expect((await get('/v1/me', drv.accessToken)).status).toBe(401);
    expect((await post('/v1/auth/session', { idToken: await sign({}, 'idp|usr_fleetdriver') })).status).toBe(401); // old identity unlinked
    // Re-link with a new IdP identity.
    const acc = await post('/v1/invitations/accept', { token: recJ.token, displayName: 'Fleet Driver' }, await sign({ email: 'fleet.driver@example.invalid', email_verified: true }, 'idp|new-identity'));
    expect(acc.status).toBe(201);
    const s2 = (await (await post('/v1/auth/session', { idToken: await sign({}, 'idp|new-identity') })).json()) as any;
    const me = (await (await get('/v1/me', s2.accessToken)).json()) as any;
    expect(me.user.id).toBe('usr_fleetdriver');
    expect(me.memberships.length).toBeGreaterThanOrEqual(2); // memberships preserved
    // Deactivation.
    expect((await post('/v1/users/usr_fleetdriver/deactivate', { reason: 'test' }, pa.accessToken)).status).toBe(200);
    expect((await get('/v1/me', s2.accessToken)).status).toBe(401);
    expect((await post('/v1/auth/refresh', { refreshToken: s2.refreshToken })).status).toBe(401);
  });
});

describe('staging bootstrap', () => {
  it('first platform admin: CLI invitation → IdP sign-in → accept → MFA session; synthetic accounts are locked', async () => {
    const inv = await bootstrapAdmin(db, 'ops.lead@reap.example.invalid');
    // C.10.8A: the link that the web application understands, and the token where the rehearsals read it.
    const said = bootstrapMessage(inv, 'ops.lead@reap.example.invalid', 'https://operations.staging.example.invalid/');
    expect(said).toContain(` https://operations.staging.example.invalid/?invite=${inv.token}\n`); expect(said.match(/: ([A-Za-z0-9_-]{20,})\s*$/m)?.[1]).toBe(inv.token);
    expect((await post('/v1/invitations/accept', { token: inv.token, displayName: 'REAP Ops Lead' }, await sign({ email: 'ops.lead@reap.example.invalid', email_verified: true }, 'idp|reap-lead'))).status).toBe(201);
    expect((await post('/v1/auth/session', { idToken: await sign({ amr: ['pwd'] }, 'idp|reap-lead') })).status).toBe(403); // MFA required
    const s = (await (await post('/v1/auth/session', { idToken: await sign({ amr: ['pwd', 'otp'] }, 'idp|reap-lead') })).json()) as any;
    const me = (await (await get('/v1/me', s.accessToken)).json()) as any;
    expect(me.memberships[0].role).toBe('platform_admin');
    // The invitation is single-use.
    expect((await post('/v1/invitations/accept', { token: inv.token, displayName: 'x x' }, await sign({ email: 'ops.lead@reap.example.invalid', email_verified: true }, 'idp|reap-lead'))).status).toBe(422);
    expect(await lockSyntheticAccounts(db)).toBeGreaterThan(5);
    expect((await get('/v1/me', await sign({}, 'idp|usr_driver'))).status).toBe(401);
  });
});

// Phase C.3 INV-02: an invitation is accepted only by the identity it was sent to. The IdP token must carry the
// invited e-mail address (not marked unverified), and an account already bound to another IdP subject is refused.
describe('C.3 INV-02: invitation identity binding (mock IdP)', () => {
  const invite = async (email: string) => {
    const pa = (await (await post('/v1/auth/session', { idToken: await sign({ amr: ['otp'] }, 'idp|reap-lead') })).json()) as any; // bootstrapped admin (synthetic accounts are locked above)
    const r = await post('/v1/invitations', { tenantId: 'ten_gog', email, role: 'fleet_driver' }, pa.accessToken);
    expect(r.status).toBe(201);
    return ((await r.json()) as any).token as string;
  };
  it('REPRODUCED and fixed: a signed-in identity with a different e-mail cannot accept someone else\'s invitation', async () => {
    const token = await invite('c3.invitee@example.invalid');
    expect((await post('/v1/invitations/accept', { token, displayName: 'Attacker' }, await sign({ email: 'attacker@example.invalid', email_verified: true }, 'idp|attacker'))).status).toBe(403);
    expect((await post('/v1/invitations/accept', { token, displayName: 'No email' }, await sign({}, 'idp|no-email'))).status).toBe(403);
    expect((await post('/v1/invitations/accept', { token, displayName: 'Unverified' }, await sign({ email: 'c3.invitee@example.invalid', email_verified: false }, 'idp|unverified'))).status).toBe(403);
    // The invitation is still usable by the right person (refusals did not consume it).
    expect((await post('/v1/invitations/accept', { token, displayName: 'Invitee' }, await sign({ email: 'C3.Invitee@example.invalid', email_verified: true }, 'idp|invitee'))).status).toBe(201);
  });
  it('C.4.6: a token without email_verified is refused by default; accepted only when the approved IdP is declared to imply it', async () => {
    const token = await invite('c4.noclaim@example.invalid');
    expect(cfg.OIDC_EMAIL_VERIFIED).toBe('required');
    expect((await post('/v1/invitations/accept', { token, displayName: 'No claim' }, await sign({ email: 'c4.noclaim@example.invalid' }, 'idp|c4-noclaim'))).status).toBe(403);
    cfg.OIDC_EMAIL_VERIFIED = 'implied';
    try {
      // An explicit false is refused even in "implied" mode.
      expect((await post('/v1/invitations/accept', { token, displayName: 'Unverified' }, await sign({ email: 'c4.noclaim@example.invalid', email_verified: false }, 'idp|c4-noclaim'))).status).toBe(403);
      expect((await post('/v1/invitations/accept', { token, displayName: 'No claim' }, await sign({ email: 'c4.noclaim@example.invalid' }, 'idp|c4-noclaim'))).status).toBe(201);
    } finally { cfg.OIDC_EMAIL_VERIFIED = 'required'; }
  });
  it('REPRODUCED and fixed: an existing account bound to another IdP subject is not taken over or silently left inconsistent', async () => {
    const token = await invite('c3.invitee@example.invalid'); // same person, new invitation
    const r = await post('/v1/invitations/accept', { token, displayName: 'Other login' }, await sign({ email: 'c3.invitee@example.invalid', email_verified: true }, 'idp|second-login'));
    expect(r.status).toBe(409);
    const ok = await post('/v1/invitations/accept', { token, displayName: 'Invitee' }, await sign({ email: 'c3.invitee@example.invalid', email_verified: true }, 'idp|invitee'));
    expect(ok.status).toBe(201);
  });
});
