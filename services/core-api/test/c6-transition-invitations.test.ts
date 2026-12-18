// Phase C.6.2: institutional invitations for Tropos Transition (synthetic accounts, dev authentication).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const ADMIN = U.admin;
const invite = (code: string, b: Record<string, unknown>, as = ADMIN) => h.req('POST', `/v1/transition/admin/jurisdictions/${code}/invitations`, { as, body: b });
const accept = (token: string, displayName = 'SYNTHETIC officer') => h.req('POST', '/v1/transition/invitations/accept', { body: { token, displayName } });

beforeAll(async () => {
  h = await harness();
  // A REAL test jurisdiction (separation of duties applies) and a demonstration one; synthetic configuration only.
  expect((await h.req('POST', '/v1/transition/admin/jurisdictions', { as: ADMIN, body: { code: 'DM', name: 'Dominica (C.6 test configuration)', demonstration: false } })).status).toBe(201);
  for (const [id, kind] of [['tag_dm_stats', 'statistics'], ['tag_dm_ministry', 'ministry']]) {
    expect((await h.req('POST', '/v1/transition/admin/jurisdictions/DM/agencies', { as: ADMIN, body: { id, name: `DM ${kind} (test)`, kind } })).status).toBe(201);
  }
});
afterAll(async () => { await h.close(); });

describe('C.6.2 Transition invitations', () => {
  it('only platform administrators invite; sandbox addresses only; no self-invitation; agency must belong to the jurisdiction', async () => {
    const b = { email: 'dm.stats.officer@example.invalid', agencyId: 'tag_dm_stats', role: 'contributor' };
    expect((await invite('DM', b, U.orgAdmin)).status).toBe(403);
    expect((await invite('DM', b, 'transition.publisher@example.invalid')).status).toBe(403);
    expect((await invite('DM', b, U.operator)).status).toBe(403);
    expect((await invite('DM', { ...b, email: 'officer@ministry.invalid' })).status).toBe(422);
    expect((await invite('DM', { ...b, email: ADMIN })).status).toBe(403);
    expect((await invite('DM', { ...b, agencyId: 'tag_gd_utility' })).status).toBe(422);
    expect((await invite('DM', { ...b, email: U.admin2 })).status).toBe(403); // a platform administrator cannot be invited
    expect((await invite('ZZ', b)).status).toBe(404);
    const dry = await invite('DM', { ...b, dryRun: true });
    expect(dry.json).toMatchObject({ action: 'created', dryRun: true });
    expect(dry.json).not.toHaveProperty('token');
    expect((await sys(`SELECT count(*)::int n FROM transition_invitations`))[0].n).toBe(0);
  });

  it('acceptance creates a Transition-only account with exactly the invited role; the token is single use, even concurrently', async () => {
    const r = await invite('DM', { email: 'dm.stats.officer@example.invalid', agencyId: 'tag_dm_stats', role: 'contributor' });
    expect(r.status).toBe(201);
    expect((await invite('DM', { email: 'dm.stats.officer@example.invalid', agencyId: 'tag_dm_stats', role: 'contributor' })).status).toBe(409); // one pending
    const list = (await h.req('GET', '/v1/transition/admin/jurisdictions/DM/invitations', { as: ADMIN })).json.data;
    expect(list).toEqual([expect.objectContaining({ id: r.json.id, state: 'pending', role: 'contributor', agencyId: 'tag_dm_stats' })]);
    expect(JSON.stringify(list)).not.toContain(r.json.token); // the token is never listed (only its hash is stored)
    const both = await Promise.all([accept(r.json.token), accept(r.json.token)]);
    expect(both.map((x) => x.status).sort()).toEqual([201, 422]);
    const ok = both.find((x) => x.status === 201)!.json;
    expect(ok).toMatchObject({ jurisdiction: 'DM', role: 'contributor' });
    expect((await accept(r.json.token)).status).toBe(422);
    // An institutional account, not a commercial one: no organisation membership; one Transition role.
    expect((await sys(`SELECT count(*)::int n FROM memberships WHERE user_id=$1`, [ok.userId]))[0].n).toBe(0);
    expect(await sys(`SELECT jurisdiction, agency_id, role, granted_by FROM transition_members WHERE user_id=$1`, [ok.userId])).toEqual([{ jurisdiction: 'DM', agency_id: 'tag_dm_stats', role: 'contributor', granted_by: 'usr_admin' }]);
    const me = await h.req('GET', '/v1/transition/me', { as: 'dm.stats.officer@example.invalid' });
    expect(me.json.jurisdictions.map((j: any) => j.code)).toEqual(['DM']);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: 'dm.stats.officer@example.invalid' })).status).toBe(404); // other jurisdictions
    expect((await h.req('GET', '/v1/transition/admin/jurisdictions', { as: 'dm.stats.officer@example.invalid' })).status).toBe(403); // no escalation
    const acts = (await sys(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [r.json.id])).map((x) => x.action);
    expect(acts).toEqual(['transition.admin.invitation.created', 'transition.invitation.accepted']);
    expect((await h.req('POST', `/v1/transition/admin/invitations/${r.json.id}/revoke`, { as: ADMIN })).status).toBe(409); // accepted: revoke the role instead
  });

  it('expired and revoked invitations cannot be accepted', async () => {
    const a = await invite('DM', { email: 'dm.late@example.invalid', agencyId: 'tag_dm_ministry', role: 'viewer' });
    const b = await invite('DM', { email: 'dm.revoked@example.invalid', agencyId: 'tag_dm_ministry', role: 'viewer' });
    expect((await h.req('POST', `/v1/transition/admin/invitations/${b.json.id}/revoke`, { as: U.orgAdmin })).status).toBe(403);
    expect((await h.req('POST', `/v1/transition/admin/invitations/${b.json.id}/revoke`, { as: ADMIN })).json.state).toBe('revoked');
    expect((await h.req('POST', `/v1/transition/admin/invitations/${b.json.id}/revoke`, { as: ADMIN })).status).toBe(409);
    expect((await accept(b.json.token)).status).toBe(422);
    h.advance(8 * 86_400_000);
    expect((await accept(a.json.token)).status).toBe(422);
    const states = Object.fromEntries(((await h.req('GET', '/v1/transition/admin/jurisdictions/DM/invitations', { as: ADMIN })).json.data as any[]).map((x) => [x.email, x.state]));
    expect(states).toMatchObject({ 'dm.late@example.invalid': 'expired', 'dm.revoked@example.invalid': 'revoked' });
    expect((await sys(`SELECT count(*)::int n FROM users WHERE email IN ('dm.late@example.invalid','dm.revoked@example.invalid')`))[0].n).toBe(0);
  });

  it('separation of duties in a real jurisdiction: refused at invitation, and again at acceptance if a role was granted meanwhile', async () => {
    // The contributor cannot be invited as reviewer.
    expect((await invite('DM', { email: 'dm.stats.officer@example.invalid', agencyId: 'tag_dm_stats', role: 'reviewer' })).status).toBe(409);
    // A viewer role combines with anything.
    const v = await invite('DM', { email: 'dm.stats.officer@example.invalid', agencyId: 'tag_dm_stats', role: 'viewer' });
    expect((await accept(v.json.token)).status).toBe(201);
    // A new person is invited as publisher, but is granted contributor (existing-account route) before accepting.
    const p = await invite('DM', { email: 'dm.director@example.invalid', agencyId: 'tag_dm_ministry', role: 'publisher' });
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_dm_director','dm.director@example.invalid','SYNTHETIC director',false)`);
    expect((await h.req('POST', '/v1/transition/admin/jurisdictions/DM/members', { as: ADMIN, body: { email: 'dm.director@example.invalid', agencyId: 'tag_dm_ministry', role: 'contributor' } })).status).toBe(201);
    const late = await accept(p.json.token);
    expect(late.status).toBe(409);
    expect(late.json.error.message).toMatch(/separation of duties/);
    expect((await sys(`SELECT role FROM transition_members WHERE user_id='usr_dm_director'`)).map((r) => r.role)).toEqual(['contributor']);
    expect((await sys(`SELECT accepted_at FROM transition_invitations WHERE id=$1`, [p.json.id]))[0].accepted_at).toBeNull();
  });

  it('a demonstration jurisdiction allows one fictional officer to hold several roles; the application role cannot read invitations', async () => {
    const t = await invite('XA', { email: 'xa.second@example.invalid', agencyId: 'tag_xa_ministry', role: 'reviewer' });
    expect((await accept(t.json.token)).status).toBe(201);
    const t2 = await invite('XA', { email: 'xa.second@example.invalid', agencyId: 'tag_xa_ministry', role: 'publisher' });
    expect((await accept(t2.json.token)).status).toBe(201);
    await expect(h.deps.db.tx({ tenantIds: [], userId: 'usr_tr_review' }, (q) => q.query('SELECT * FROM transition_invitations'))).rejects.toThrow(/permission denied/);
  });
});
