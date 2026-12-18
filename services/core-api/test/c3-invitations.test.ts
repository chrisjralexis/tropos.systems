// Phase C.3 INV-01: an invitation is single use under concurrency, and revocation cannot race an acceptance into an
// inconsistent state. Runs on PGlite and, with TEST_DATABASE_URL, on PostgreSQL (pooled connections, real row locks).
// SYNTHETIC data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ AUTH_RATE_LIMIT_PER_MIN: '500' }); });
afterAll(async () => { await h.close(); });

const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const invite = async (email: string) => {
  const r = await h.req('POST', '/v1/invitations', { as: U.admin, body: { tenantId: 'ten_gog', email, role: 'fleet_driver' } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json as { id: string; token: string };
};

describe('C.3 INV-01: invitation acceptance under concurrency', () => {
  it('five simultaneous acceptances of one link: exactly one succeeds, one account, one membership', async () => {
    const email = 'c3.race@example.invalid';
    const inv = await invite(email);
    const results = await Promise.all(Array.from({ length: 5 }, (_, i) => h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: `SYNTHETIC racer ${i}` } })));
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c !== 201).every((c) => c === 422)).toBe(true);
    expect((await sys(`SELECT count(*)::int n FROM users WHERE lower(email)=$1`, [email]))[0].n).toBe(1);
    const [u] = await sys(`SELECT id FROM users WHERE lower(email)=$1`, [email]);
    expect((await sys(`SELECT count(*)::int n FROM memberships WHERE user_id=$1 AND tenant_id='ten_gog'`, [u.id]))[0].n).toBe(1);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='user.invitation.accepted' AND target_id=$1`, [u.id]))[0].n).toBe(1);
  });

  it('revocation racing an acceptance: either the person joins and the revoke is refused, or the link is revoked and nobody joins', async () => {
    for (let i = 0; i < 4; i++) {
      const email = `c3.revoke.race${i}@example.invalid`;
      const inv = await invite(email);
      const [acc, rev] = await Promise.all([
        h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: 'SYNTHETIC racer' } }),
        h.req('POST', `/v1/invitations/${inv.id}/revoke`, { as: U.admin }),
      ]);
      const [row] = await sys(`SELECT accepted_at IS NOT NULL acc, revoked_at IS NOT NULL rev FROM invitations WHERE id=$1`, [inv.id]);
      const joined = (await sys(`SELECT count(*)::int n FROM memberships m JOIN users u ON u.id=m.user_id WHERE lower(u.email)=$1`, [email]))[0].n;
      if (acc.status === 201) { expect(rev.status).toBe(409); expect(row).toEqual({ acc: true, rev: false }); expect(joined).toBe(1); }
      else { expect(acc.status).toBe(422); expect(rev.status).toBe(200); expect(row).toEqual({ acc: false, rev: true }); expect(joined).toBe(0); }
    }
  });

  it('a used link cannot be revoked afterwards and an accepted state is never overwritten', async () => {
    const inv = await invite('c3.used@example.invalid');
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: 'SYNTHETIC used' } })).status).toBe(201);
    expect((await h.req('POST', `/v1/invitations/${inv.id}/revoke`, { as: U.admin })).status).toBe(409);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: 'SYNTHETIC again' } })).status).toBe(422);
  });

  it('cross-tenant: another organisation\'s administrator cannot revoke the invitation', async () => {
    const inv = await invite('c3.xt@example.invalid');
    expect((await h.req('POST', `/v1/invitations/${inv.id}/revoke`, { as: U.greenOp })).status).toBe(404);
  });
});
