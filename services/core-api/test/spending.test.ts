// Phase 5.5: authoritative driver spending summaries — complete period coverage (> 50 sessions), currencies
// never combined, Grenada-local month boundaries, personal vs fleet, captured vs unpaid vs refunded.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

const WHO = 'driver5@example.invalid';
let h: Awaited<ReturnType<typeof harness>>;
let base: { nov: any; oct: any; count: number };
const cur = (r: any, c: string) => r.currencies.find((x: any) => x.currency === c) ?? { personal: { sessions: 0, grossMinor: 0, capturedMinor: 0, unpaidSessions: 0, unpaidMinor: 0, refundedMinor: 0, netMinor: 0 }, fleet: { sessions: 0, grossMinor: 0 } };
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

// 60 XCD wallet sessions (55 captured, 5 failed), 8 BBD wallet sessions, 4 XCD fleet-billed sessions, one session at
// 22:30 local on 31 Oct (02:30 UTC on 1 Nov: must count in October), and one refunded payment.
beforeAll(async () => {
  h = await harness();
  const uid = (await sys(`SELECT id FROM users WHERE email=$1`, [WHO]))[0].id;
  // The seed already gives this account some history: assertions are relative to it.
  base = {
    nov: (await h.req('GET', '/v1/me/spending?period=2026-11', { as: WHO })).json,
    oct: (await h.req('GET', '/v1/me/spending?period=2026-10', { as: WHO })).json,
    count: (await sys(`SELECT count(*)::int n FROM charging_sessions WHERE user_id=$1`, [uid]))[0].n,
  };
  const k = (await sys(`SELECT c.id charger_id, c.tenant_id, c.site_id, t.id tariff FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.site_id='reap-grand-anse' AND t.effective_to IS NULL LIMIT 1`))[0];
  let n = 0;
  const add = async (endedAt: string, currency: string, gross: number, method: string, payStatus: string | null) => {
    const id = `ses_spend_${++n}`;
    const net = Math.round(gross / 1.15), tax = gross - net;
    await sys(`INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,simulated,gross_minor,net_minor,tax_minor,currency)
      VALUES ($1,$2,'ten_public',$3,$4,$5,1,'completed',$6,$7,0,10000,$8,$8,$8,true,$9,$10,$11,$12)`, [id, k.tenant_id, uid, k.site_id, k.charger_id, k.tariff, method, endedAt, gross, net, tax, currency]);
    if (payStatus) await sys(`INSERT INTO payments (id,tenant_id,session_id,user_id,provider,amount_minor,currency,status,created_at) VALUES ($1,$2,$3,$4,'wallet',$5,$6,$7,$8)`, [`pay_${id}`, k.tenant_id, id, uid, gross, currency, payStatus, endedAt]);
    return id;
  };
  for (let i = 0; i < 60; i++) await add(new Date(Date.UTC(2026, 10, 2 + (i % 27), 15, i)).toISOString(), 'XCD', 1850, 'wallet', i < 55 ? 'captured' : 'failed');
  for (let i = 0; i < 8; i++) await add(new Date(Date.UTC(2026, 10, 3 + i, 15)).toISOString(), 'BBD', 1200, 'wallet', 'captured');
  for (let i = 0; i < 4; i++) await add(new Date(Date.UTC(2026, 10, 5 + i, 15)).toISOString(), 'XCD', 3000, 'fleet_account', 'captured');
  await add('2026-11-01T02:30:00Z', 'XCD', 999, 'wallet', 'captured'); // 31 Oct 22:30 in Grenada
  const refunded = await add('2026-11-15T15:00:00Z', 'XCD', 2000, 'wallet', 'partially_refunded');
  const admin = (await sys(`SELECT id FROM users WHERE email='operator@example.invalid'`))[0].id;
  await sys(`INSERT INTO refunds (id,tenant_id,payment_id,amount_minor,reason,actor_user_id,state) VALUES ('rfd_spend_1','ten_reap',$1,500,'test','${admin}','processed')`, [`pay_${refunded}`]);
});
afterAll(async () => { await h.close(); });

describe('GET /v1/me/spending', () => {
  it('covers the whole local month, groups by currency, separates fleet, and flags unpaid sessions', async () => {
    const r = await h.req('GET', '/v1/me/spending?period=2026-11&timeZone=America/Grenada', { as: WHO });
    expect(r.status).toBe(200);
    expect(r.json.period).toMatchObject({ kind: 'month', from: '2026-11-01T04:00:00.000Z', to: '2026-12-01T04:00:00.000Z', timeZone: 'America/Grenada' });
    const x = cur(r.json, 'XCD'), b0 = cur(base.nov, 'XCD');
    const xcd = { personal: Object.fromEntries(Object.entries(x.personal).map(([k, v]) => [k, (v as number) - ((b0.personal as any)[k] ?? 0)])), fleet: Object.fromEntries(Object.entries(x.fleet).map(([k, v]) => [k, (v as number) - ((b0.fleet as any)[k] ?? 0)])) };
    const bbd = cur(r.json, 'BBD');
    // 60 + 1 refunded session in November; the 31 Oct 22:30 local session is excluded.
    expect(xcd.personal.sessions).toBe(61);
    expect(xcd.personal.grossMinor).toBe(60 * 1850 + 2000);
    expect(xcd.personal.capturedMinor).toBe(55 * 1850 + 2000);
    expect(xcd.personal.unpaidSessions).toBe(5);
    expect(xcd.personal.unpaidMinor).toBe(5 * 1850);
    expect(xcd.personal.refundedMinor).toBe(500);
    expect(xcd.personal.netMinor).toBe(55 * 1850 + 2000 - 500);
    expect(xcd.fleet).toMatchObject({ sessions: 4, grossMinor: 12000 });
    expect(bbd.personal).toMatchObject({ sessions: 8, grossMinor: 9600, capturedMinor: 9600 });
    expect(JSON.stringify(r.json)).not.toMatch(/"total"/); // no cross-currency total exists
  });

  it('the local October contains the late-evening 31 Oct session that UTC would put in November', async () => {
    const oct = (await h.req('GET', '/v1/me/spending?period=2026-10', { as: WHO })).json;
    expect(cur(oct, 'XCD').personal.sessions - cur(base.oct, 'XCD').personal.sessions).toBe(1);
    expect(cur(oct, 'XCD').personal.grossMinor - cur(base.oct, 'XCD').personal.grossMinor).toBe(999);
  });

  it('only the caller\'s sessions; invalid periods and zones are refused', async () => {
    const other = (await h.req('GET', '/v1/me/spending?period=2026-11', { as: 'driver4@example.invalid' })).json;
    expect(cur(other, 'BBD').personal.sessions).toBe(0); // the BBD fixtures belong to driver5 only
    expect((await h.req('GET', '/v1/me/spending?period=2026-13', { as: WHO })).status).toBe(400);
    expect((await h.req('GET', '/v1/me/spending?period=2026-11&timeZone=Not/AZone', { as: WHO })).status).toBe(400);
    expect((await h.req('GET', '/v1/me/spending')).status).toBe(401);
  });

  it('session history pages through every session with a stable cursor', async () => {
    const seen = new Set<string>();
    let before: string | null = null;
    for (let i = 0; i < 10; i++) {
      const page: any = (await h.req('GET', `/v1/sessions?scope=mine&limit=25${before ? `&before=${encodeURIComponent(before)}` : ''}`, { as: WHO })).json;
      for (const s of page.data) seen.add(s.id);
      before = page.nextBefore;
      if (!before) break;
    }
    expect(seen.size).toBe(base.count + 74);
    expect(seen.size).toBeGreaterThan(50);
  });
});

describe('a driver reads their own payment records (migration 0023)', () => {
  it('session lists include the payment status and receipt number of the caller\'s own sessions', async () => {
    const list = (await h.req('GET', '/v1/sessions?scope=mine&state=completed&limit=200', { as: WHO })).json.data as any[];
    const mine = list.filter((s) => s.id.startsWith('ses_spend_'));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.filter((s) => s.paymentStatus === 'failed').length).toBe(5);
    expect(mine.filter((s) => s.paymentStatus === 'captured').length).toBeGreaterThan(50);
  });
  it('but not another payer\'s', async () => {
    const other = (await h.req('GET', '/v1/sessions?scope=mine&limit=200', { as: 'driver4@example.invalid' })).json.data as any[];
    expect(other.some((s) => s.id.startsWith('ses_spend_'))).toBe(false);
    const me = (await sys(`SELECT id FROM users WHERE email='driver4@example.invalid'`))[0].id;
    const raw = await h.deps.db.tx({ tenantIds: ['ten_public'], userId: me }, (q) => q.query<any>(`SELECT id FROM payments WHERE id LIKE 'pay_ses_spend_%'`));
    expect(raw.rows).toHaveLength(0);
  });
});
