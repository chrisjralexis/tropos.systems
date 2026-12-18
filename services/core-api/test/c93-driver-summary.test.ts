// C.9.3.8: per-driver charging summary from the caller's own completed sessions (measured charger data only).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const uid = async (email: string) => (await sys(`SELECT id FROM users WHERE email=$1`, [email]))[0].id as string;

describe('GET /v1/me/charging/summary', () => {
  it('summarises exactly the caller\'s completed sessions in the window, by month and per currency', async () => {
    const r = await h.req('GET', '/v1/me/charging/summary?months=24', { as: U.driver });
    expect(r.status).toBe(200);
    const s = r.json;
    const [db] = await sys(`SELECT count(*)::int n, coalesce(sum(meter_stop_wh - meter_start_wh),0)::bigint wh FROM charging_sessions WHERE user_id=$1 AND state='completed' AND ended_at >= $2 AND ended_at <= $3`, [await uid(U.driver), s.period.from, s.period.to]);
    expect(s.sessions).toBe(db.n);
    expect(s.energyKwh).toBeCloseTo(Number(db.wh) / 1000, 3);
    expect(s.sessions).toBeGreaterThan(0);
    expect(s.monthly).toHaveLength(24);
    expect(new Set(s.monthly.map((m: { month: string }) => m.month)).size).toBe(24); // consecutive months, none skipped
    expect(s.monthly.reduce((a: number, m: { sessions: number }) => a + m.sessions, 0)).toBe(s.sessions);
    expect(s.spendByCurrency.reduce((a: number, c: { sessions: number }) => a + c.sessions, 0)).toBe(s.sessions);
    expect(s.basis).toMatch(/Not from your car/);
    // No telematics-derived claims.
    const { basis: _b, ...data } = s;
    expect(JSON.stringify(data)).not.toMatch(/battery|stateOfCharge|efficiency|soc/i);
  });

  it('another driver gets only their own sessions (no cross-user or cross-tenant leakage)', async () => {
    const mine = (await h.req('GET', '/v1/me/charging/summary?months=24', { as: U.fleetDriver })).json;
    const [db] = await sys(`SELECT count(*)::int n FROM charging_sessions WHERE user_id=$1 AND state='completed' AND ended_at >= $2 AND ended_at <= $3`, [await uid(U.fleetDriver), mine.period.from, mine.period.to]);
    expect(mine.sessions).toBe(db.n);
    // An operator of the network sees nothing here: this endpoint is about the caller's own charging only.
    const op = (await h.req('GET', '/v1/me/charging/summary?months=24', { as: U.operator })).json;
    expect(op.sessions).toBe(0);
    expect(op.averageKwhPerSession).toBeNull();
  });

  it('requires sign-in and validates its parameters', async () => {
    expect((await h.req('GET', '/v1/me/charging/summary')).status).toBe(401);
    expect((await h.req('GET', '/v1/me/charging/summary?months=0', { as: U.driver })).status).toBe(400);
    expect((await h.req('GET', '/v1/me/charging/summary?timeZone=Not/AZone', { as: U.driver })).status).toBe(400);
  });
});
