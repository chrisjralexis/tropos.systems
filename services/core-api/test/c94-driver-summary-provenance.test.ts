// C.9.4.6: the charging summary never turns a missing meter reading or a missing price into zero, labels simulated
// sessions, reports processed refunds separately and marks the current month as partial.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const summary = async () => (await h.req('GET', '/v1/me/charging/summary?months=24', { as: U.driver })).json;

describe('charging summary provenance (C.9.4.6)', () => {
  it('a session without meter readings is counted but adds no energy and does not dilute the average', async () => {
    const before = await summary();
    const [tpl] = await sys(`SELECT s.* FROM charging_sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1 AND s.state='completed' ORDER BY s.ended_at DESC LIMIT 1`, [U.driver]);
    const t = h.deps.now().getTime();
    const ended = new Date(t - 3600_000).toISOString();
    await sys(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, started_at, ended_at, gross_minor, currency, simulated)
               VALUES ('ses_c94_nometer',$1,$2,$3,$4,$5,$6,'completed',$7,$8,NULL,NULL,$9,$10,NULL,NULL,true)`,
      [tpl.tenant_id, tpl.driver_tenant_id, tpl.user_id, tpl.site_id, tpl.charger_id, tpl.connector_no, tpl.tariff_version_id, tpl.payment_method, new Date(t - 7200_000).toISOString(), ended]);
    const after = await summary();
    expect(after.sessions).toBe(before.sessions + 1);
    expect(after.sessionsMissingEnergy).toBe(before.sessionsMissingEnergy + 1);
    expect(after.sessionsWithEnergy).toBe(before.sessionsWithEnergy);
    expect(after.energyKwh).toBe(before.energyKwh);
    expect(after.averageKwhPerSession).toBe(before.averageKwhPerSession); // not diluted by an unknown
    expect(after.unpricedSessions).toBe(before.unpricedSessions + 1); // a missing price is not zero spend
    const spendSessions = after.spendByCurrency.reduce((a: number, c: { pricedSessions: number }) => a + c.pricedSessions, 0);
    expect(spendSessions + after.unpricedSessions).toBe(after.sessions);
    const cur = after.monthly[after.monthly.length - 1];
    expect(cur.partial).toBe(true);
    expect(cur.sessionsMissingEnergy).toBeGreaterThanOrEqual(1);
    expect(after.monthly.filter((m: { partial: boolean }) => m.partial)).toHaveLength(1);
  });

  it('labels simulated sessions and reports provenance', async () => {
    const s = await summary();
    const [db] = await sys(`SELECT count(*) FILTER (WHERE simulated)::int sim, count(*)::int n FROM charging_sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1 AND s.state='completed' AND s.ended_at >= $2 AND s.ended_at <= $3`, [U.driver, s.period.from, s.period.to]);
    expect(s.simulatedSessions).toBe(db.sim);
    expect(s.provenance).toBe(db.sim === 0 ? 'measured' : db.sim === db.n ? 'simulated' : 'mixed');
  });

  it('reports processed refunds separately, in the payment currency, without netting them into the price', async () => {
    const before = await summary();
    const [ses] = await sys(`SELECT s.*, py.id AS pay_id, py.currency AS pay_currency FROM charging_sessions s JOIN users u ON u.id=s.user_id JOIN payments py ON py.session_id=s.id
      WHERE u.email=$1 AND s.state='completed' AND s.gross_minor IS NOT NULL AND s.currency IS NOT NULL AND s.ended_at >= $2 ORDER BY s.ended_at DESC LIMIT 1`, [U.driver, before.period.from]);
    expect(ses).toBeTruthy();
    const [admin] = await sys(`SELECT id FROM users WHERE email=$1`, [U.operator]);
    await sys(`INSERT INTO refunds (id, tenant_id, payment_id, amount_minor, reason, actor_user_id, state) VALUES ('ref_c94_a',$1,$2,150,'test',$3,'processed'), ('ref_c94_b',$1,$2,99,'test',$3,'requested')`, [ses.tenant_id, ses.pay_id, admin.id]);
    const after = await summary();
    const b = before.spendByCurrency.find((c: { currency: string }) => c.currency === ses.pay_currency.trim());
    const a = after.spendByCurrency.find((c: { currency: string }) => c.currency === ses.pay_currency.trim());
    expect(a.grossMinor).toBe(b.grossMinor);            // price before refunds unchanged
    expect(a.refundedMinor).toBe(b.refundedMinor + 150); // only processed refunds count
  });
});
