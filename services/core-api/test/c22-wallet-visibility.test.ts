// Phase C.2.2A, C2-FIN-01: a newly invited fleet driver tops up a personal wallet. The captured credit is stored
// once (consumer tenant ten_public) but the driver could not read it: wallets, ledger entries and payments were
// visible only to members of ten_public, and an invited fleet driver is a member of the fleet's organisation only.
// The fix lets a person READ their own wallet, ledger and payments (user_id = the signed-in user); nothing else
// changes. These tests run on PGlite and, with TEST_DATABASE_URL, on PostgreSQL with RLS as a non-superuser.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const NEW_DRIVER = 'c22.fleet.driver@example.invalid';
const OTHER = 'c22.other.driver@example.invalid';

async function inviteFleetDriver(email: string) {
  const me = await h.req('GET', '/v1/me', { as: U.fleetMgr });
  const tenantId = me.json.memberships.find((m: any) => m.role === 'fleet_manager').tenantId;
  const inv = await h.req('POST', '/v1/invitations', { as: U.admin, body: { tenantId, email, role: 'fleet_driver' } });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  const acc = await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC C.2.2 driver' } });
  expect(acc.status, JSON.stringify(acc.json)).toBe(201);
  return { tenantId, userId: acc.json.userId as string };
}

async function topUp(email: string, key: string, outcome: 'captured' | 'failed' = 'captured', amountMinor = 2000) {
  const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: email, body: { amountMinor, idempotencyKey: key } });
  expect(co.status, JSON.stringify(co.json)).toBe(201);
  const done = await h.req('POST', '/v1/payments/sandbox/complete', { as: email, body: { paymentId: co.json.paymentId, outcome } });
  expect(done.status, JSON.stringify(done.json)).toBe(200);
  return co.json.paymentId as string;
}

describe('C.2.2A C2-FIN-01: an invited fleet driver sees exactly their own captured credit', () => {
  let driver: { tenantId: string; userId: string };
  let paymentId: string;

  it('REPRODUCED and fixed: 2000 XCD cents captured are visible in the wallet, ledger and payment status', async () => {
    driver = await inviteFleetDriver(NEW_DRIVER);
    const before = await h.req('GET', '/v1/wallet', { as: NEW_DRIVER });
    expect(before.json.balance.amountMinor).toBe(0);
    paymentId = await topUp(NEW_DRIVER, 'c22-topup-0001');
    const status = await h.req('GET', `/v1/payments/${paymentId}/status`, { as: NEW_DRIVER });
    expect(status.json.status).toBe('captured');
    const w = await h.req('GET', '/v1/wallet', { as: NEW_DRIVER });
    expect(w.json.balance).toEqual({ amountMinor: 2000, currency: 'XCD' }); // before the fix: 0
    expect(w.json.ledger).toHaveLength(1);
    expect(w.json.ledger[0]).toMatchObject({ kind: 'topup', amountMinor: 2000, currency: 'XCD', paymentId });
    expect(w.json.ledger[0].receiptNumber).toMatch(/\S/); // the receipt comes from the payment row, now readable too
  });

  it('a replayed capture notification and a failed payment add nothing; the stored balance equals the ledger', async () => {
    const again = await h.req('POST', '/v1/payments/sandbox/complete', { as: NEW_DRIVER, body: { paymentId, outcome: 'captured' } });
    expect([200, 409]).toContain(again.status);
    await topUp(NEW_DRIVER, 'c22-topup-0002-fail', 'failed');
    const w = await h.req('GET', '/v1/wallet', { as: NEW_DRIVER });
    expect(w.json.balance.amountMinor).toBe(2000);
    const [row] = await sys(`SELECT w.balance_minor::int AS b, w.tenant_id, (SELECT coalesce(sum(amount_minor),0)::int FROM ledger_entries l WHERE l.user_id=w.user_id) AS l,
      (SELECT count(*)::int FROM ledger_entries l WHERE l.user_id=w.user_id AND kind='topup') AS n FROM wallets w WHERE w.user_id=$1`, [driver.userId]);
    expect(row).toEqual({ b: 2000, tenant_id: 'ten_public', l: 2000, n: 1 });
  });

  it('no cross-user exposure: another driver, the fleet manager and another operator cannot read this wallet or payment', async () => {
    await inviteFleetDriver(OTHER);
    expect((await h.req('GET', '/v1/wallet', { as: OTHER })).json.balance.amountMinor).toBe(0);
    expect((await h.req('GET', '/v1/wallet', { as: OTHER })).json.ledger).toEqual([]);
    for (const who of [OTHER, U.fleetMgr, U.greenOp, U.driver]) {
      const r = await h.req('GET', `/v1/payments/${paymentId}/status`, { as: who });
      expect([403, 404], who).toContain(r.status);
    }
    // At the database: the application role in another user's context sees none of this driver's rows.
    const [other] = await sys(`SELECT id FROM users WHERE email=$1`, [OTHER]);
    const seen = await h.deps.db.tx({ tenantIds: [driver.tenantId], userId: other.id }, (q) => q.query<any>(
      `SELECT (SELECT count(*)::int FROM wallets WHERE user_id=$1) w, (SELECT count(*)::int FROM ledger_entries WHERE user_id=$1) l, (SELECT count(*)::int FROM payments WHERE user_id=$1) p`, [driver.userId]));
    expect(seen.rows[0]).toEqual({ w: 0, l: 0, p: 0 });
  });

  it('the own-row rule is read-only: the driver context cannot write a ledger entry or change a balance directly', async () => {
    await expect(h.deps.db.tx({ tenantIds: [driver.tenantId], userId: driver.userId }, (q) => q.query(
      `INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency) VALUES ('ten_public',$1,'topup',999999,'XCD')`, [driver.userId]))).rejects.toThrow();
    const upd = await h.deps.db.tx({ tenantIds: [driver.tenantId], userId: driver.userId }, (q) => q.query(`UPDATE wallets SET balance_minor=999999 WHERE user_id=$1 RETURNING user_id`, [driver.userId]));
    expect(upd.rows).toEqual([]); // no row is updatable from the driver's own context
    expect((await h.req('GET', '/v1/wallet', { as: NEW_DRIVER })).json.balance.amountMinor).toBe(2000);
  });
});
