// Phase 5.5: the ecosystem as one product. Each workflow crosses applications through the same API the apps use:
// Driver ↔ Operations (sessions, receipts, money), Energy ↔ technician (alarm → work order → closure),
// fleet assignments, and access changes.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

describe('a Driver charging session, as Operations and Finance see it', () => {
  let sid = '';
  it('the completed session appears in the operator\'s session list with the same energy, amount and receipt', async () => {
    await sys(`UPDATE wallets SET balance_minor=1000000 WHERE user_id='usr_driver'`); // the simulator runs at demo speed
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: 'xp-start-0001' } });
    expect(start.status).toBe(201);
    sid = start.json.id;
    h.advance(20_000); await h.req('GET', `/v1/sessions/${sid}`, { as: U.driver });
    h.advance(60_000);
    const done = (await h.req('POST', `/v1/sessions/${sid}/stop`, { as: U.driver })).json;
    expect(done.state).toBe('completed');
    expect(done.paymentStatus).toBe('captured');
    const ops = (await h.req('GET', '/v1/sessions?scope=tenant&limit=200', { as: U.operator })).json.data.find((s: any) => s.id === sid);
    expect(ops).toBeTruthy();
    expect(ops.gross).toEqual(done.price.gross);
    expect(ops.receiptNumber).toBe(done.receiptNumber);
    expect(ops.energyKwh).toBeCloseTo(done.energyKwh.value, 3);
    // The driver's own list carries the same payment status (payer-read policy, migration 0023).
    const mine = (await h.req('GET', '/v1/sessions?scope=mine', { as: U.driver })).json.data.find((s: any) => s.id === sid);
    expect(mine).toMatchObject({ paymentStatus: 'captured', receiptNumber: done.receiptNumber });
  });

  it('receipt, payment, wallet ledger and session agree on one amount, currency and tariff version', async () => {
    const s = (await sys('SELECT gross_minor, net_minor, tax_minor, currency, tariff_version_id FROM charging_sessions WHERE id=$1', [sid]))[0];
    const pay = (await sys('SELECT amount_minor, currency, status, receipt_number FROM payments WHERE session_id=$1', [sid]))[0];
    const debit = (await sys(`SELECT amount_minor, currency FROM ledger_entries WHERE session_id=$1 AND kind='charge'`, [sid]))[0];
    expect(Number(pay.amount_minor)).toBe(Number(s.gross_minor));
    expect(Number(debit.amount_minor)).toBe(-Number(s.gross_minor));
    expect([pay.currency, debit.currency]).toEqual([s.currency, s.currency]);
    expect(Number(s.net_minor) + Number(s.tax_minor)).toBe(Number(s.gross_minor));
    const html = (await h.req('GET', `/v1/sessions/${sid}/receipt`, { as: U.driver })).json as string;
    expect(html).toContain(pay.receipt_number);
    expect(html).toContain(s.tariff_version_id);
    expect(html).toContain((Number(s.gross_minor) / 100).toFixed(2));
    const spend = (await h.req('GET', `/v1/me/spending?period=${new Date(h.deps.now()).toISOString().slice(0, 7)}`, { as: U.driver })).json;
    expect(spend.currencies.find((c: any) => c.currency === s.currency).personal.capturedMinor).toBeGreaterThanOrEqual(Number(s.gross_minor));
  });
});

describe('Energy: alarm → work order → assigned technician → closure', () => {
  const SITE = 'esite_harbour_cold';
  it('an alarm becomes a work order, the technician sees it, closes it with findings, and the alarm and device recover', async () => {
    const dev = (await sys(`SELECT id FROM energy_devices WHERE energy_site_id=$1 ORDER BY id LIMIT 1`, [SITE]))[0].id;
    await sys(`UPDATE energy_devices SET status='faulted' WHERE id=$1`, [dev]);
    await sys(`INSERT INTO alarms (id,tenant_id,energy_site_id,device_id,severity,message,source,raised_at) VALUES ('alm_xp_1','ten_harbour',$1,$2,'major','Inverter DC isolation fault','reported',$3)`, [SITE, dev, h.deps.now().toISOString()]);
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, deviceId: dev, alarmId: 'alm_xp_1', kind: 'corrective', title: 'Investigate DC isolation fault' } });
    expect(wo.status).toBe(201);
    const tech = (await sys(`SELECT id FROM users WHERE email=$1`, [U.tech]))[0].id;
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.energyMgr, body: { state: 'scheduled', assigneeUserId: tech } })).status).toBe(200);
    const mine = (await h.req('GET', '/v1/work-orders?assignedTo=me', { as: U.tech })).json.data as any[];
    expect(mine.map((w) => w.id)).toContain(wo.json.id);
    expect(mine.every((w) => w.assigneeUserId === tech)).toBe(true);
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state: 'done' } })).status).toBe(422); // findings required
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state: 'done', findings: 'String 3 connector water ingress; replaced and re-tested at 1 kV' } })).status).toBe(200);
    expect((await sys(`SELECT cleared_at FROM alarms WHERE id='alm_xp_1'`))[0].cleared_at).not.toBeNull();
    expect((await sys(`SELECT status FROM energy_devices WHERE id=$1`, [dev]))[0].status).toBe('in_service');
    const client = (await h.req('GET', `/v1/energy/sites/${SITE}`, { as: U.harbour })).json;
    expect(client.workOrders.find((w: any) => w.id === wo.json.id)).toMatchObject({ state: 'done' });
  });

  it('a work order cannot be linked to another site\'s alarm', async () => {
    await sys(`INSERT INTO alarms (id,tenant_id,energy_site_id,severity,message,source,raised_at) VALUES ('alm_xp_coral','ten_coral','esite_coral_resort','minor','Coral alarm','reported',$1)`, [h.deps.now().toISOString()]);
    const r = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, alarmId: 'alm_xp_coral', kind: 'corrective', title: 'Wrong alarm link' } });
    expect(r.status).toBe(404);
    expect((await sys(`SELECT cleared_at FROM alarms WHERE id='alm_xp_coral'`))[0].cleared_at).toBeNull();
  });

  it('a technician who is not eligible for the site cannot be assigned', async () => {
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, kind: 'inspection', title: 'Quarterly inspection' } });
    const outsider = (await sys(`SELECT id FROM users WHERE email=$1`, [U.driver]))[0].id;
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.energyMgr, body: { state: 'scheduled', assigneeUserId: outsider } })).status).toBe(422);
  });
});

describe('fleet assignments and access changes propagate', () => {
  it('assigning a fleet vehicle in Operations makes it available in Driver; ending it removes it', async () => {
    const drv = (await sys(`SELECT id FROM users WHERE email=$1`, [U.fleetDriver]))[0].id;
    expect((await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_002', userId: drv, requiredSocPct: 70 } })).status).toBeLessThan(300);
    const v = (await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.find((x: any) => x.id === 'veh_gog_002');
    expect(v).toMatchObject({ ownership: 'fleet', assignment: { requiredSocPct: 70 } });
    expect((await h.req('POST', '/v1/fleet/assignments/veh_gog_002/end', { as: U.fleetMgr, body: {} })).status).toBeLessThan(300);
    expect((await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.some((x: any) => x.id === 'veh_gog_002')).toBe(false);
  });

  it('deactivating then reactivating a user takes effect on the next request in every app', async () => {
    const who = 'driver3@example.invalid';
    const uid = (await h.req('GET', '/v1/me', { as: who })).json.user.id;
    await h.req('POST', `/v1/users/${uid}/deactivate`, { as: U.admin, body: { reason: 'cross-platform test' } });
    expect((await h.req('GET', '/v1/sites', { as: who })).status).toBe(401);
    await h.req('POST', `/v1/users/${uid}/reactivate`, { as: U.admin, body: {} });
    h.forget(who);
    expect((await h.req('GET', '/v1/me', { as: who })).status).toBe(200);
  });
});
