// Phase C.9.1.7E (C91-CON-01): a platform administrator can undo a suspension without editing the database.
// Suspension revokes every session; re-activation needs a reason, is audited and recorded as a security event, and the
// person must sign in again. Organisation administrators (any tenant) cannot do either (cross-tenant negative).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

describe('C.9.1 platform accounts: suspend and re-activate', () => {
  it('suspends, refuses the old session, re-activates with a reason, and the person can sign in again', async () => {
    const [target] = await sys(`SELECT id FROM users WHERE email=$1`, [U.harbour]);
    expect(target).toBeTruthy();
    expect((await h.req('GET', '/v1/me', { as: U.harbour })).status).toBe(200);
    const before = await h.token(U.harbour);
    expect((await h.req('POST', `/v1/platform/users/${target.id}/suspend`, { as: U.admin, body: { reason: 'C.9.1 test: suspected compromise' } })).status).toBe(200);
    const stale = await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${before}` } });
    h.forget(U.harbour);
    await expect(h.token(U.harbour)).rejects.toThrow(); // a suspended account cannot sign in
    expect(stale.status).toBe(401);
    // A too-short reason, or an account that is not suspended, is refused.
    expect((await h.req('POST', `/v1/platform/users/${target.id}/reactivate`, { as: U.admin, body: { reason: 'oops' } })).status).toBe(400);
    const ok = await h.req('POST', `/v1/platform/users/${target.id}/reactivate`, { as: U.admin, body: { reason: 'C.9.1 test: verified with the customer by phone' } });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(ok.json).toMatchObject({ suspended: false });
    expect((await h.req('POST', `/v1/platform/users/${target.id}/reactivate`, { as: U.admin, body: { reason: 'C.9.1 test: second attempt' } })).status).toBe(409);
    // The old session stays revoked; a new sign-in works.
    expect((await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${before}` } })).status).toBe(401);
    h.forget(U.harbour);
    expect((await h.req('GET', '/v1/me', { as: U.harbour })).status).toBe(200); // a fresh sign-in works
    const audit = await sys(`SELECT action FROM audit_events WHERE target_id=$1 AND action LIKE 'platform.user.%' ORDER BY id`, [target.id]);
    expect(audit.map((a) => a.action)).toEqual(['platform.user.suspended', 'platform.user.reactivated']);
    expect((await sys(`SELECT count(*)::int n FROM security_events WHERE kind='admin.user_reactivated' AND user_id=$1`, [target.id]))[0].n).toBe(1);
  });
  it('only platform administrators may re-activate (organisation administrators are refused); unknown users are 404', async () => {
    const [target] = await sys(`SELECT id FROM users WHERE email=$1`, [U.driver]);
    expect((await h.req('POST', `/v1/platform/users/${target.id}/suspend`, { as: U.admin, body: { reason: 'C.9.1 test: second account' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/platform/users/${target.id}/reactivate`, { as: U.orgAdmin, body: { reason: 'C.9.1 test: not allowed' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/platform/users/usr_missing/reactivate', { as: U.admin, body: { reason: 'C.9.1 test: missing user' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/platform/users/${target.id}/reactivate`, { as: U.admin, body: { reason: 'C.9.1 test: restore the account' } })).status).toBe(200);
  });
});
