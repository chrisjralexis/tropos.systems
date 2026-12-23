// C.10.7: a day is a day in Grenada, and it is measured when it is over. Between 20:00 and midnight there it is already tomorrow in UTC.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { measureUsage } from '../src/modules/saas';

let h: Awaited<ReturnType<typeof harness>>;
const HOUR = 3_600_000;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
beforeAll(async () => { h = await harness(); }); // 20 November 2026, 11:00 in Grenada (15:00 UTC)
afterAll(async () => { await h.close(); });

describe('the usage of an organisation, kept as evidence for its invoice', () => {
  const kept = async (day: string) => Object.fromEntries((await sys(`SELECT unit, quantity FROM usage_snapshots WHERE tenant_id='ten_reap' AND day=$1 AND unit IN ('session','energy_kwh')`, [day])).map((r) => [r.unit, Number(r.quantity)]));
  const report = async (from: string, to: string) => { const r = (await h.req('GET', `/v1/reports/operator?from=${from}&to=${to}`, { as: U.operator })).json.sites as { sessions: number; energyKwh: number }[]; return { session: r.reduce((a, x) => a + x.sessions, 0), energy: r.reduce((a, x) => a + x.energyKwh, 0) }; };
  const finish = (id: string, at: string, wh: number) => sys(`INSERT INTO charging_sessions SELECT (jsonb_populate_record(s, jsonb_build_object('id', $1::text, 'ended_at', $2::timestamptz, 'started_at', $2::timestamptz - interval '30 minutes', 'meter_start_wh', 0, 'meter_stop_wh', $3::int, 'idempotency_key', $1::text))).* FROM charging_sessions s WHERE tenant_id='ten_reap' AND state='completed' ORDER BY id LIMIT 1`, [id, at, wh]);
  it('holds what the whole day used, also in its last hours, and agrees with the report of that day', async () => {
    h.advance(9 * HOUR + 60_000); await measureUsage(h.deps); // the worker's job of 21 November UTC: 20:01 on the 20th in Grenada
    await finish('ses_c107_day_a', '2026-11-21T02:30:00Z', 12_000); // 22:30 on the 20th
    await finish('ses_c107_day_b', '2026-11-21T14:00:00Z', 7_000);  // 10:00 on the 21st
    h.advance(24 * HOUR); await measureUsage(h.deps); // the next day's job
    const day20 = await report('2026-11-20', '2026-11-21'), day21 = await report('2026-11-21', '2026-11-22');
    expect(day20.session).toBeGreaterThan(0); expect(day21).toEqual({ session: 1, energy: 7 });
    expect(await kept('2026-11-20')).toEqual({ session: day20.session, energy_kwh: expect.closeTo(day20.energy, 0) });
    expect(await kept('2026-11-21')).toMatchObject({ session: 1, energy_kwh: 7 });
  });
  it('is completed after the worker was stopped for some days, and never counted twice', async () => {
    await finish('ses_c107_day_c', '2026-11-23T15:00:00Z', 5_000);
    h.advance(4 * 24 * HOUR); await measureUsage(h.deps); await measureUsage(h.deps);
    expect(await kept('2026-11-23')).toEqual({ session: 1, energy_kwh: 5 });
    h.advance(-(5 * 24 * HOUR) - 9 * HOUR - 60_000);
  });
});

describe('the evening of the last day', () => {
  it('tomorrow is not accepted as a date in the past, and a warranty is valid until midnight', async () => {
    await sys(`UPDATE energy_devices SET warranty_until='2026-11-20' WHERE id='edev_harbour_inv1'`);
    h.advance(11 * HOUR); // 22:00 on the 20th
    const dev = async () => (await h.req('GET', '/v1/energy/devices?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data.find((d: any) => d.id === 'edev_harbour_inv1').warrantyState;
    expect(await dev()).toBe('expiring');
    const r = await h.req('POST', '/v1/energy/sites/esite_harbour_cold/legacy-commissioning', { as: U.energyMgr, body: { inServiceOn: '2026-11-21', statement: 'SYNTHETIC statement about an installation in service.' } });
    expect(r.status, JSON.stringify(r.json)).toBe(400); expect(r.json.error.message).toMatch(/future/);
    h.advance(3 * HOUR); expect(await dev()).toBe('expired');
    h.advance(-14 * HOUR);
  });
});
