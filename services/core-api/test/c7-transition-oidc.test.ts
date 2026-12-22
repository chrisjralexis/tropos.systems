// Phase C.7.2: institutional onboarding with a managed identity provider (defects C7-02, C7-03, C7-04).
// A local JWKS stands in for the identity provider; every person is synthetic (@example.invalid). The browser journey
// (authorization code + PKCE through the web server's BFF) is tested in tests/e2e-oidc; this file covers the API rules.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
type KeyLike = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
import { harness, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
const ISS = 'https://idp.example.invalid', AUD = 'tropos-c7';
let h: Awaited<ReturnType<typeof harness>>;
let server: http.Server; let key: KeyLike; let otherKey: KeyLike;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
/** An IdP token. `email` is marked verified unless `verified: false`; `amr` defaults to password only. */
const idp = (sub: string, o: { email?: string; verified?: boolean | null; amr?: string[]; iss?: string; aud?: string; exp?: string; k?: KeyLike } = {}) =>
  new SignJWT({ amr: o.amr ?? ['pwd'], ...(o.email ? { email: o.email } : {}), ...(o.email && o.verified !== null ? { email_verified: o.verified ?? true } : {}) })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject(sub).setIssuer(o.iss ?? ISS).setAudience(o.aud ?? AUD).setIssuedAt().setExpirationTime(o.exp ?? '5m').sign(o.k ?? key);
const call = (method: string, path: string, body?: unknown, bearer?: string) => h.req(method, path, { body, headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });
let adminSession = '';
/** A fresh platform-administrator session (tests move the clock past the 15-minute access token). */
const admin = async () => (adminSession = (await session(await idp('idp|usr_admin', { amr: ['pwd', 'mfa'] }))).json.accessToken as string);
const invite = async (code: string, b: Record<string, unknown>) => call('POST', `/v1/transition/admin/jurisdictions/${code}/invitations`, b, await admin());
const accept = (token: string, bearer?: string, displayName = 'SYNTHETIC officer') => call('POST', '/v1/transition/invitations/accept', { token, displayName }, bearer);
const session = async (idToken: string) => call('POST', '/v1/auth/session', { idToken });

beforeAll(async () => {
  const kp = await generateKeyPair('RS256'); key = kp.privateKey; otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(kp.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  server = http.createServer((_, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  h = await harness({ AUTH_MODE: 'oidc', OIDC_ISSUER: ISS, OIDC_AUDIENCE: AUD, OIDC_JWKS_URL: `http://127.0.0.1:${(server.address() as any).port}/jwks`, AUTH_RATE_LIMIT_PER_MIN: '1000' });
  await sys(`UPDATE users SET auth_subject = 'idp|' || id`);
  const s = await session(await idp('idp|usr_admin', { amr: ['pwd', 'mfa'] }));
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  adminSession = s.json.accessToken;
  // A real (non-demonstration) test jurisdiction so separation of duties applies.
  expect((await call('POST', '/v1/transition/admin/jurisdictions', { code: 'VC', name: 'Saint Vincent and the Grenadines (C.7 test configuration)', demonstration: false }, adminSession)).status).toBe(201);
  for (const [id, kind] of [['tag_vc_stats', 'statistics'], ['tag_vc_energy', 'ministry']])
    expect((await call('POST', '/v1/transition/admin/jurisdictions/VC/agencies', { id, name: `VC ${kind} (test)`, kind }, adminSession)).status).toBe(201);
});
afterAll(async () => { await h.close(); server.close(); });

describe('C7-02 / C7-03: a brand-new person accepts with the identity provider and gets a session', () => {
  it('reproduced: before acceptance a new identity has no session; a Tropos session token is not an identity token (401, not 500)', async () => {
    const r = await invite('VC', { email: 'lc.new.officer@example.invalid', agencyId: 'tag_vc_stats', role: 'contributor' });
    expect(r.status).toBe(201);
    const idt = await idp('idp|lc-new', { email: 'lc.new.officer@example.invalid' });
    expect((await session(idt)).status).toBe(401); // "accept your invitation first"
    // The C.6 browser sent its Tropos access token here; it must be refused clearly, not crash.
    const bad = await accept(r.json.token, adminSession);
    expect(bad.status).toBe(401);
    expect(bad.json.error.message).toMatch(/identity provider/i);
  });

  it('new person: accept with the IdP token, then a session; Transition-only access with exactly the invited role', async () => {
    const tok = (await sys(`SELECT id FROM transition_invitations WHERE email='lc.new.officer@example.invalid'`))[0];
    expect(tok).toBeTruthy();
    // Re-issue to get a token (the first one is still pending and usable; the sandbox returned it above).
    const r = await call('POST', `/v1/transition/admin/invitations/${tok.id}/renew`, {}, await admin());
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const idt = await idp('idp|lc-new', { email: 'lc.new.officer@example.invalid' });
    const a = await accept(r.json.token, idt, 'SYNTHETIC Saint Lucia statistician');
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect(a.json).toMatchObject({ jurisdiction: 'VC', role: 'contributor' });
    expect(a.json).not.toHaveProperty('token'); // no session is minted by acceptance (no fixation route)
    const s = await session(idt);
    expect(s.status).toBe(201);
    const me = await call('GET', '/v1/me', undefined, s.json.accessToken);
    expect(me.json.memberships).toEqual([]); // no commercial organisation
    const tr = await call('GET', '/v1/transition/me', undefined, s.json.accessToken);
    expect(tr.json.jurisdictions).toEqual([expect.objectContaining({ code: 'VC', roles: ['contributor'] })]);
    expect((await sys(`SELECT auth_subject FROM users WHERE email='lc.new.officer@example.invalid'`))[0].auth_subject).toBe('idp|lc-new');
    // Cross-jurisdiction isolation: nothing in GD.
    expect((await call('GET', '/v1/transition/jurisdictions/GD/submissions', undefined, s.json.accessToken)).status).toBe(404);
    // Single use.
    expect((await accept(r.json.token, idt)).status).toBe(422);
  });

  it('existing Tropos user (linked identity) gains the role; no new account; commercial memberships unchanged', async () => {
    const before = (await sys(`SELECT count(*)::int n FROM memberships WHERE user_id='usr_driver'`))[0].n;
    const r = await invite('VC', { email: U.driver, agencyId: 'tag_vc_energy', role: 'viewer' });
    expect(r.status).toBe(201);
    const a = await accept(r.json.token, await idp('idp|usr_driver', { email: U.driver }));
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect(a.json.userId).toBe('usr_driver');
    expect((await sys(`SELECT count(*)::int n FROM memberships WHERE user_id='usr_driver'`))[0].n).toBe(before);
  });
});

describe('C.7.2 identity and invitation security matrix', () => {
  const fresh = async (email: string, role = 'viewer', agencyId = 'tag_vc_stats') => {
    const r = await invite('VC', { email, agencyId, role });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    return r.json.token as string;
  };
  it('wrong e-mail, unverified e-mail, missing e-mail: refused', async () => {
    const t = await fresh('lc.m1@example.invalid');
    expect((await accept(t, await idp('idp|m1', { email: 'someone.else@example.invalid' }))).status).toBe(403);
    expect((await accept(t, await idp('idp|m1', { email: 'lc.m1@example.invalid', verified: false }))).status).toBe(403);
    expect((await accept(t, await idp('idp|m1'))).status).toBe(403);
    expect((await accept(t, await idp('idp|m1', { email: 'LC.M1@example.invalid' }))).status).toBe(201); // case-insensitive address
  });

  it('wrong issuer, wrong audience, expired token, wrong key, no token: 401', async () => {
    const t = await fresh('lc.m2@example.invalid');
    const e = 'lc.m2@example.invalid';
    for (const bad of [await idp('idp|m2', { email: e, iss: 'https://evil.example.invalid' }), await idp('idp|m2', { email: e, aud: 'another-app' }),
      await idp('idp|m2', { email: e, exp: '1s' }).then(async (x) => { await new Promise((r) => setTimeout(r, 1100)); return x; }), await idp('idp|m2', { email: e, k: otherKey })])
      expect((await accept(t, bad)).status).toBe(401);
    expect((await accept(t)).status).toBe(401);
    expect((await sys(`SELECT accepted_at FROM transition_invitations WHERE email=$1`, [e]))[0].accepted_at).toBeNull();
  });

  it('exact expiry boundary: valid 1 ms before expires_at, refused at it', async () => {
    const t = await fresh('lc.m3@example.invalid');
    const exp = new Date((await sys(`SELECT expires_at FROM transition_invitations WHERE email='lc.m3@example.invalid'`))[0].expires_at).getTime();
    const t2 = await fresh('lc.m3b@example.invalid');
    h.advance(exp - h.deps.now().getTime() - 1);
    expect((await accept(t2, await idp('idp|m3b', { email: 'lc.m3b@example.invalid' }))).status).toBe(201);
    h.advance(1);
    expect((await accept(t, await idp('idp|m3', { email: 'lc.m3@example.invalid' }))).status).toBe(422);
  });

  it('C7-04 reproduced and fixed: an expired invitation no longer blocks a new one; history is kept', async () => {
    // lc.m3 expired above without being accepted or revoked. C.6: the pending unique index refused a new invitation.
    const r = await invite('VC', { email: 'lc.m3@example.invalid', agencyId: 'tag_vc_stats', role: 'viewer' });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    const rows = await sys(`SELECT id, superseded_at, superseded_by FROM transition_invitations WHERE email='lc.m3@example.invalid' ORDER BY created_at`);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ superseded_by: rows[1].id });
    expect(rows[0].superseded_at).not.toBeNull();
    const list = (await call('GET', '/v1/transition/admin/jurisdictions/VC/invitations', undefined, await admin())).json.data;
    expect(list.filter((x: any) => x.email === 'lc.m3@example.invalid').map((x: any) => x.state).sort()).toEqual(['pending', 'superseded']);
    expect((await accept(r.json.token, await idp('idp|m3', { email: 'lc.m3@example.invalid' }))).status).toBe(201);
  });

  it('renewal rotates the link: the old token stops working; accepted or revoked invitations cannot be renewed', async () => {
    const t = await fresh('lc.m4@example.invalid');
    const id = (await sys(`SELECT id FROM transition_invitations WHERE email='lc.m4@example.invalid'`))[0].id;
    const r = await call('POST', `/v1/transition/admin/invitations/${id}/renew`, {}, await admin());
    expect(r.status).toBe(201);
    expect((await accept(t, await idp('idp|m4', { email: 'lc.m4@example.invalid' }))).status).toBe(422);
    expect((await call('POST', `/v1/transition/admin/invitations/${id}/renew`, {}, await admin())).status).toBe(409); // already superseded
    const newId = r.json.id;
    expect((await call('POST', `/v1/transition/admin/invitations/${newId}/revoke`, {}, await admin())).status).toBe(200);
    expect((await call('POST', `/v1/transition/admin/invitations/${newId}/renew`, {}, await admin())).status).toBe(409);
    expect((await accept(r.json.token, await idp('idp|m4', { email: 'lc.m4@example.invalid' }))).status).toBe(422);
    const sess = await session(await idp('idp|usr_orgadmin', { amr: ['mfa'] }));
    expect((await call('POST', `/v1/transition/admin/invitations/${newId}/renew`, {}, sess.json.accessToken)).status).toBe(403);
  });

  it('duplicate pending invitations are refused', async () => {
    await fresh('lc.m5@example.invalid');
    expect((await invite('VC', { email: 'lc.m5@example.invalid', agencyId: 'tag_vc_stats', role: 'viewer' })).status).toBe(409);
  });

  it('separation of duties: a contributor cannot be invited as, or accept, a reviewer role in a real jurisdiction', async () => {
    const tc = await fresh('lc.m6@example.invalid', 'contributor');
    const tr = await fresh('lc.m6@example.invalid', 'reviewer');
    const idt = await idp('idp|m6', { email: 'lc.m6@example.invalid' });
    expect((await accept(tc, idt)).status).toBe(201);
    expect((await accept(tr, idt)).status).toBe(409);
    expect((await invite('VC', { email: 'lc.m6@example.invalid', agencyId: 'tag_vc_stats', role: 'publisher' })).status).toBe(409);
  });

  it('platform administrators cannot be invited or accept; deactivated accounts cannot accept', async () => {
    expect((await invite('VC', { email: U.admin2, agencyId: 'tag_vc_stats', role: 'viewer' })).status).toBe(403);
    const t = await fresh('lc.m7@example.invalid');
    const idt = await idp('idp|m7', { email: 'lc.m7@example.invalid' });
    await sys(`INSERT INTO users (id,email,display_name,auth_subject,disabled_at) VALUES ('usr_lc_m7','lc.m7@example.invalid','SYNTHETIC disabled','idp|m7',now())`);
    expect((await accept(t, idt)).status).toBe(403);
    expect((await session(idt)).status).toBe(401);
  });

  it('identity-provider linking: a sign-in already linked to another account, or an account linked to another sign-in, is refused', async () => {
    const t = await fresh(U.fleetMgr);
    expect((await accept(t, await idp('idp|usr_driver', { email: U.fleetMgr }))).status).toBe(409); // subject belongs to usr_driver
    expect((await accept(t, await idp('idp|somebody-new', { email: U.fleetMgr }))).status).toBe(409); // account bound to idp|usr_fleetmgr…
    expect((await accept(t, await idp(`idp|${(await sys(`SELECT id FROM users WHERE email=$1`, [U.fleetMgr]))[0].id}`, { email: U.fleetMgr }))).status).toBe(201);
  });

  it('MFA: privileged commercial roles still require it after an institutional acceptance; Transition-only roles record its absence', async () => {
    const t = await fresh(U.orgAdmin);
    expect((await accept(t, await idp('idp|usr_orgadmin', { email: U.orgAdmin }))).status).toBe(201);
    expect((await session(await idp('idp|usr_orgadmin'))).status).toBe(403); // org_admin is privileged: MFA required as before
    const s = await session(await idp('idp|lc-new'));
    expect(s.status).toBe(201);
    expect((await sys(`SELECT mfa FROM auth_sessions WHERE id=$1`, [s.json.sessionId]))[0]?.mfa ?? false).toBe(false);
  });

  it('token handling: only a hash is stored; tokens never appear in audit records; production never returns the token', async () => {
    const t = await fresh('lc.m8@example.invalid');
    const rows = await sys(`SELECT token_hash FROM transition_invitations WHERE email='lc.m8@example.invalid'`);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].token_hash).not.toBe(t);
    expect(JSON.stringify(await sys(`SELECT detail FROM audit_events WHERE action LIKE 'transition.%invitation%'`))).not.toContain(t);
    h.deps.cfg.TROPOS_ENV = 'production' as never;
    try {
      const r = await invite('VC', { email: 'lc.m9@example.invalid', agencyId: 'tag_vc_stats', role: 'viewer' });
      expect(r.status).toBe(201);
      expect(r.json).not.toHaveProperty('token');
    } finally { h.deps.cfg.TROPOS_ENV = 'test' as never; }
  });
});

describe.skipIf(!PG)('C.7.2 races (PostgreSQL)', () => {
  it('concurrent acceptances of one link: exactly one succeeds', async () => {
    const r = await invite('VC', { email: 'lc.race@example.invalid', agencyId: 'tag_vc_energy', role: 'viewer' });
    const idt = await idp('idp|race', { email: 'lc.race@example.invalid' });
    const out = await Promise.all([accept(r.json.token, idt), accept(r.json.token, idt), accept(r.json.token, idt)]);
    expect(out.map((x) => x.status).sort()).toEqual([201, 422, 422]);
    expect((await sys(`SELECT count(*)::int n FROM transition_members m JOIN users u ON u.id=m.user_id WHERE u.email='lc.race@example.invalid'`))[0].n).toBe(1);
  });
  it('renewal racing acceptance: never both an accepted old link and a usable new one', async () => {
    const r = await invite('VC', { email: 'lc.race2@example.invalid', agencyId: 'tag_vc_energy', role: 'viewer' });
    const idt = await idp('idp|race2', { email: 'lc.race2@example.invalid' });
    const [a, n] = await Promise.all([accept(r.json.token, idt), call('POST', `/v1/transition/admin/invitations/${r.json.id}/renew`, {}, await admin())]);
    expect([a.status, n.status].filter((s) => s === 201)).toHaveLength(1);
  });
});
