// C.9.2.5 (ADM-C92-01/02): privileged administrative actions are safe against repetition and concurrency. A second or
// concurrent suspension is refused and never overwrites the first; concurrent revocations of a support grant record
// exactly one revocation. Platform scope only: organisation administrators are refused.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const uid = async (email: string) => (await h.deps.db.sys((q) => q.query<{ id: string }>('SELECT id FROM users WHERE email=$1', [email]))).rows[0]!.id;
const audits = async (action: string, target: string) => Number((await h.deps.db.sys((q) => q.query<{ n: string }>('SELECT count(*) AS n FROM audit_events WHERE action=$1 AND target_id=$2', [action, target]))).rows[0]!.n);

describe('privileged actions under repetition and concurrency (C.9.2)', () => {
  it('concurrent suspensions: exactly one succeeds, the original time is kept, one audit event', async () => {
    const id = await uid(U.harbour);
    const rs = await Promise.all([1, 2, 3].map(() => h.req('POST', `/v1/platform/users/${id}/suspend`, { as: U.admin, body: { reason: 'C.9.2 test: suspected compromise' } })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const first = (await h.deps.db.sys((q) => q.query<{ disabled_at: Date }>('SELECT disabled_at FROM users WHERE id=$1', [id]))).rows[0]!.disabled_at;
    const again = await h.req('POST', `/v1/platform/users/${id}/suspend`, { as: U.admin, body: { reason: 'C.9.2 test: a later, repeated attempt' } });
    expect(again.status).toBe(409);
    expect(again.json.error.message).toMatch(/already suspended/);
    expect((await h.deps.db.sys((q) => q.query<{ disabled_at: Date }>('SELECT disabled_at FROM users WHERE id=$1', [id]))).rows[0]!.disabled_at).toEqual(first);
    expect(await audits('platform.user.suspended', id)).toBe(1);
    expect((await h.req('POST', `/v1/platform/users/${id}/reactivate`, { as: U.admin, body: { reason: 'C.9.2 test: restore after the check' } })).status).toBe(200);
  });

  it('an erased account cannot be suspended (409), and an unknown one is 404', async () => {
    const id = await uid(U.harbour);
    await h.deps.db.sys((q) => q.query('UPDATE users SET erased_at=now() WHERE id=$1', [id]));
    try {
      const r = await h.req('POST', `/v1/platform/users/${id}/suspend`, { as: U.admin, body: { reason: 'C.9.2 test: erased account' } });
      expect(r.status).toBe(409);
      expect(r.json.error.message).toMatch(/erased/);
    } finally { await h.deps.db.sys((q) => q.query('UPDATE users SET erased_at=NULL WHERE id=$1', [id])); }
    expect((await h.req('POST', '/v1/platform/users/usr_does_not_exist/suspend', { as: U.admin, body: { reason: 'C.9.2 test: unknown account' } })).status).toBe(404);
  });

  it('organisation administrators cannot suspend accounts', async () => {
    const id = await uid(U.harbour);
    expect((await h.req('POST', `/v1/platform/users/${id}/suspend`, { as: U.orgAdmin, body: { reason: 'C.9.2 test: not permitted here' } })).status).toBe(403);
  });

  it('concurrent revocations of a support grant record one revocation and keep the first revoker', async () => {
    const grant = 'sag_c92_concurrency';
    const tenant = (await h.deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM tenants WHERE id <> 'ten_platform' AND id <> 'ten_public' ORDER BY id LIMIT 1`))).rows[0]!.id;
    const admin = await uid(U.admin);
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO approval_requests (id,kind,tenant_id,payload,reason,requested_by,requested_at,expires_at,state) VALUES ('apr_c92_conc','support_access',$1,'{}',$2,$3,now(),now() + interval '1 hour','approved')`, [tenant, 'C.9.2 concurrency test', admin]);
      await q.query(`INSERT INTO support_access_grants (id,tenant_id,grantee_user_id,permissions,reason,approval_id,starts_at,expires_at) VALUES ($1,$2,$3,$4,$5,'apr_c92_conc',now(),now() + interval '1 hour')`,
        [grant, tenant, admin, ['energy.read'], 'C.9.2 concurrency test']);
    });
    const rs = await Promise.all([1, 2, 3].map(() => h.req('POST', `/v1/platform/access-grants/${grant}/revoke`, { as: U.admin })));
    expect(rs.every((r) => r.status === 200 && r.json.revoked)).toBe(true);
    expect(await audits('platform.support_access.revoked', grant)).toBe(1);
    expect((await h.req('POST', '/v1/platform/access-grants/sag_missing/revoke', { as: U.admin })).status).toBe(404);
  });
});
