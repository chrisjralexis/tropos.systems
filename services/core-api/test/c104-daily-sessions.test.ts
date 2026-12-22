// B47: charging per day, added up over the whole period. The console added up the latest 500 sessions it had read.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, T0, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const daily = (as: string, q = '') => h.req('GET', `/v1/reports/sessions-daily${q}`, { as });
const on = (r: any, day: string) => r.json.days.find((x: any) => x.day === day);
const xcd = (x: any) => x.amounts.find((a: any) => a.gross.currency === 'XCD')?.gross.amountMinor ?? 0;
let site: any;
/** n completed sessions of 10 kWh and EC$ 15.00, ended at one instant, on the REAP network. */
const add = (tag: string, n: number, endedAt: string, o: { tenant?: string; payer?: string | null; user?: string | null; currency?: string; gross?: number | null; state?: string } = {}) => sys(
  `INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,gross_minor,net_minor,tax_minor,currency)
   SELECT 'ses_c104_' || $1 || '_' || i, $2, $3, $4, $5, $6, 1, $7, $8, 'wallet', 1000, 11000, $9::timestamptz - interval '1 hour', $9::timestamptz - interval '1 hour', $9::timestamptz, $10::bigint, $10::bigint, CASE WHEN $10::bigint IS NULL THEN NULL ELSE 0 END, $11 FROM generate_series(1,$12::int) i`,
  [tag, o.tenant ?? site.tenant_id, o.payer ?? null, o.user ?? null, site.site_id, site.charger_id, o.state ?? 'completed', site.tariff_version_id, endedAt, o.gross === undefined ? 1500 : o.gross, o.currency ?? 'XCD', n]);

beforeAll(async () => {
  h = await harness();
  [site] = await sys(`SELECT tenant_id, site_id, charger_id, tariff_version_id FROM charging_sessions WHERE tenant_id='ten_reap' ORDER BY id LIMIT 1`);
});
afterAll(async () => { await h.close(); });

describe('sessions per day', () => {
  it('REPRODUCED: with more than 500 sessions, every day is still complete, and the month agrees with the revenue report', async () => {
    const before = await daily(U.operator, '?days=14');
    expect(before.status).toBe(200);
    expect(before.json.days).toHaveLength(14);
    expect(before.json.period).toEqual({ from: '2026-11-07', to: '2026-11-20', timeZone: 'America/Grenada' });
    await add('old', 30, '2026-11-08T15:00:00Z');
    await add('busy', 700, '2026-11-19T15:00:00Z');
    // What the console used to read: the latest 500 no longer reach back to 8 November.
    const list = await h.req('GET', '/v1/sessions?scope=tenant&limit=500', { as: U.operator });
    expect(list.json.data.some((x: any) => x.id.startsWith('ses_c104_old'))).toBe(false);
    const after = await daily(U.operator, '?days=14');
    for (const [day, n] of [['2026-11-08', 30], ['2026-11-19', 700]] as const) {
      expect(on(after, day).sessions - on(before, day).sessions).toBe(n);
      expect(xcd(on(after, day)) - xcd(on(before, day))).toBe(n * 1500);
      expect(on(after, day).energyKwh - on(before, day).energyKwh).toBeCloseTo(n * 10, 1);
    }
    const month = await h.req('GET', '/v1/reports/operator?from=2026-11-01&to=2026-11-21', { as: U.operator });
    const days = (await daily(U.operator, '?days=20')).json.days;
    expect(days.reduce((a: number, d: any) => a + xcd(d), 0)).toBe(month.json.sites.reduce((a: number, s: any) => a + (s.currency === 'XCD' ? s.gross.amountMinor : 0), 0));
    expect(days.reduce((a: number, d: any) => a + d.sessions, 0)).toBe(month.json.sites.reduce((a: number, s: any) => a + s.sessions, 0));
  });

  it('a day is the organisation\'s local day; a day without sessions is listed as 0', async () => {
    const before = await daily(U.operator, '?days=60');
    await add('late', 1, '2026-10-05T03:30:00Z'); // 23:30 on 4 October in Grenada
    const after = await daily(U.operator, '?days=60');
    expect(on(after, '2026-10-04').sessions - on(before, '2026-10-04').sessions).toBe(1);
    expect(on(after, '2026-10-05').sessions).toBe(on(before, '2026-10-05').sessions);
    expect(after.json.days).toHaveLength(60);
    expect(after.json.days.every((d: any) => typeof d.sessions === 'number' && Array.isArray(d.amounts))).toBe(true);
  });

  it('amounts are kept per currency, and a session without a price is counted, not shown as 0', async () => {
    await add('bbd', 2, '2026-10-10T15:00:00Z', { currency: 'BBD' });
    await add('free', 3, '2026-10-10T16:00:00Z', { gross: null });
    const d = on(await daily(U.operator, '?days=60'), '2026-10-10');
    expect(d.amounts).toContainEqual({ sessions: 2, gross: { amountMinor: 3000, currency: 'BBD' } });
    expect(d.unpriced).toBe(3);
  });

  it('a person\'s own private sessions are not their organisation\'s revenue', async () => {
    const [op] = await sys('SELECT id FROM users WHERE email=$1', [U.operator]);
    const before = on(await daily(U.operator, '?days=60'), '2026-10-12');
    await add('own', 1, '2026-10-12T15:00:00Z', { tenant: 'ten_green', user: op.id });
    expect(on(await daily(U.operator, '?days=60'), '2026-10-12').sessions).toBe(before.sessions);
    // The list of the organisation's sessions contained it, because row security lets people see their own.
    const has = async (scope: string) => (await h.req('GET', `/v1/sessions?scope=${scope}&limit=5&before=2026-10-12T14:30:00Z`, { as: U.operator })).json.data.some((x: any) => x.id === 'ses_c104_own_1');
    expect([await has('mine'), await has('tenant')]).toEqual([true, false]);
  });

  it('a fleet asks for what it pays for; a network never sees another network', async () => {
    const ask = async () => ({ fleet: on(await daily(U.fleetMgr, '?days=60&side=payer'), '2026-10-14'), payer: on(await daily(U.operator, '?days=60&side=payer'), '2026-10-14'),
      network: on(await daily(U.operator, '?days=60'), '2026-10-14'), other: on(await daily(U.greenOp, '?days=60'), '2026-10-14') });
    const a = await ask(); await add('gog', 4, '2026-10-14T15:00:00Z', { payer: 'ten_gog' }); const b = await ask();
    expect([b.fleet.sessions - a.fleet.sessions, xcd(b.fleet) - xcd(a.fleet)]).toEqual([4, 6000]);
    expect(b.network.sessions - a.network.sessions).toBe(4);
    expect([b.payer, b.other]).toEqual([a.payer, a.other]);
  });

  it('what is going on now covers every session, however old', async () => {
    const before = (await daily(U.operator)).json.now;
    await sys(`UPDATE charging_sessions SET state='interrupted' WHERE id='ses_c104_old_1'`);
    expect((await daily(U.operator)).json.now).toEqual({ ...before, interrupted: before.interrupted + 1 });
  });

  it('refused without the right to read sessions, without a sign-in, and for a period that is not one', async () => {
    for (const as of [U.driver, U.ministry]) expect((await daily(as)).status, as).toBe(403);
    expect((await h.req('GET', '/v1/reports/sessions-daily')).status).toBe(401);
    for (const q of ['?days=0', '?days=93', '?days=x', '?side=all']) expect((await daily(U.operator, q)).status, q).toBe(400);
    expect(T0.toISOString().slice(0, 10)).toBe('2026-11-20'); // the clock these days are counted from
  });
});
