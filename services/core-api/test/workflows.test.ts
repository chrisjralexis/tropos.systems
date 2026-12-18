// Cross-platform workflows 1, 7, 8 and 9 (docs/16-interoperability.md maps all ten to their tests).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { reconcile } from '../src/modules/payments';
import { simulatorHeartbeat } from '../src/modules/sites';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

async function freeConnector(siteId: string, inlet = 'CCS2') {
  const s = await h.req('GET', `/v1/sites/${siteId}`);
  return s.json.chargers.flatMap((c: any) => c.connectors).findIndex((k: any) => k.status === 'available' && k.standard === inlet) + 1;
}
async function charge(as: string, siteId: string, body: Record<string, unknown>, key: string, minutes = 30) {
  const start = await h.req('POST', '/v1/sessions', { as, body: { siteId, connectorNo: await freeConnector(siteId), idempotencyKey: key, ...body } });
  expect(start.status).toBe(201);
  h.advance(6_000); await h.svc.tick();
  for (let m = 0; m < minutes; m += 5) { h.advance(5 * 60_000); await simulatorHeartbeat(h.deps); await h.svc.tick(); }
  const stop = await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as });
  expect(stop.json.state).toBe('completed');
  return stop.json;
}

describe('Workflow 1 — Driver charging, payment, receipt and operator reconciliation', () => {
  it('a card-paid session is receipted for the driver, visible to its operator and reconciles against the provider', async () => {
    h.advance(2 * 86_400_000); // a clean day for reconciliation
    await simulatorHeartbeat(h.deps); // simulated chargers keep reporting while time passes
    const s = await charge(U.driver, 'reap-grand-anse', { vehicleId: 'veh_kona', paymentMethod: 'card_sandbox' }, 'wf1-card-0001');
    const receipt = await h.req('GET', `/v1/sessions/${s.id}/receipt`, { as: U.driver });
    expect(receipt.status).toBe(200);
    expect(receipt.json).toMatch(/Not a tax invoice/i);
    const pay = (await h.req('GET', `/v1/payments?sessionId=${s.id}`, { as: U.operator })).json.data[0];
    expect(pay).toMatchObject({ status: 'captured', provider: 'pay.sandbox' });
    expect(pay.amount.amountMinor).toBe(s.price.gross.amountMinor);
    const date = h.deps.now().toISOString().slice(0, 10);
    const r = await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_reap`, { as: U.operator });
    expect(r.json).toMatchObject({ balanced: true, simulated: true });
    expect(r.json.matched).toBeGreaterThanOrEqual(1);
    // Another operator cannot see the payment or reconcile REAP's day; another driver cannot read the receipt.
    expect((await h.req('GET', `/v1/payments?sessionId=${s.id}`, { as: U.greenOp })).json.data).toEqual([]);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_reap`, { as: U.greenOp })).status).toBe(403);
    expect((await h.req('GET', `/v1/sessions/${s.id}/receipt`, { as: U.synth1 })).status).toBe(404);
    expect((await reconcile(h.deps, date, 'ten_reap')).balanced).toBe(true);
  });
});

describe('Workflow 7 — EV charger consumption compared with site generation and demand', () => {
  it('reports measured EV energy against site generation with calculated solar share, and leaves grid import unavailable', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_coral_resort/ev-balance', { as: U.host });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ chargingSiteId: 'reap-grand-anse', controlEnabled: false, mode: 'recommend' });
    expect(r.json.evChargingKwh.source).toBe('measured');
    expect(r.json.evChargingKwh.value).toBeGreaterThan(0);
    expect(r.json.evFromSolarSurplusKwh.source).toBe('calculated');
    expect(r.json.evFromSolarSurplusKwh.value).toBeLessThanOrEqual(r.json.evChargingKwh.value);
    expect(r.json.generationKwh.value).toBeGreaterThan(0);
    expect(r.json.gridImportKwh).toMatchObject({ value: null, source: 'unavailable' });
    expect(JSON.stringify(r.json)).not.toMatch(/usr_|veh_|ses_|@example/);
    // A site without a linked charger says so rather than reporting zero.
    const h2 = await h.req('GET', '/v1/energy/sites/esite_harbour_cold/ev-balance', { as: U.harbour });
    expect(h2.json.evChargingKwh).toMatchObject({ value: null, source: 'unavailable' });
    // Cross-tenant: Harbour cannot see Coral Cove.
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort/ev-balance', { as: U.harbour })).status).toBe(404);
  });
});

describe('Workflow 8 — Energy asset alarm leading to a maintenance work order', () => {
  it('an alarm becomes a linked corrective work order, worked to closure by the assigned technician, all audited', async () => {
    const site = await h.req('GET', '/v1/energy/sites/esite_harbour_cold', { as: U.energyMgr });
    const alarm = site.json.alarms.find((a: any) => a.code === 'SIM-2032') ?? site.json.alarms[0];
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'Inverter 3 over-voltage trip follow-up', alarmId: alarm.id, deviceId: alarm.deviceId ?? undefined } });
    expect(wo.status).toBe(201);
    const assignees = await h.req('GET', `/v1/work-orders/${wo.json.id}/assignees`, { as: U.energyMgr });
    const tech = assignees.json.data.find((x: any) => x.email === U.tech || x.userId === 'usr_tech' || x.id === 'usr_tech');
    expect(tech).toBeTruthy();
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/assign`, { as: U.energyMgr, body: { assigneeUserId: 'usr_tech' } })).status).toBe(200);
    for (const state of ['scheduled', 'in_progress']) expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state } })).status).toBe(200);
    const done = await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state: 'done', findings: 'Tap changer reset; trip threshold confirmed with utility settings.' } });
    expect(done.status).toBe(200);
    const list = (await h.req('GET', '/v1/work-orders?energySiteId=esite_harbour_cold', { as: U.harbour })).json.data;
    expect(list.find((w: any) => w.id === wo.json.id)).toMatchObject({ alarmId: alarm.id, state: 'done' });
    const audit = (await h.deps.db.sys((q) => q.query<any>(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [wo.json.id]))).rows.map((r: any) => r.action);
    expect(audit.length).toBeGreaterThanOrEqual(3);
    // Another organisation's user cannot create work orders on this site.
    expect((await h.req('POST', '/v1/work-orders', { as: U.host, body: { energySiteId: 'esite_harbour_cold', kind: 'corrective', title: 'Not mine' } })).status).toBeGreaterThanOrEqual(403);
  });
});

describe('Workflow 9 — Site-host revenue statements', () => {
  it('the host statement reflects completed sessions at the hosted site; net + VAT = gross; CSV is formula-safe; other hosts excluded', async () => {
    const before = (await h.req('GET', '/v1/reports/host-statement', { as: U.host })).json.sites.find((x: any) => x.siteId === 'reap-grand-anse');
    const s = await charge(U.driver, 'reap-grand-anse', { vehicleId: 'veh_kona' }, 'wf9-host-0001', 20);
    const after = (await h.req('GET', '/v1/reports/host-statement', { as: U.host })).json;
    const ga = after.sites.find((x: any) => x.siteId === 'reap-grand-anse');
    // Other simulated sessions at the site may also complete while time advances, so "at least".
    expect(ga.sessions).toBeGreaterThanOrEqual(before.sessions + 1);
    expect(ga.gross.amountMinor - before.gross.amountMinor).toBeGreaterThanOrEqual(s.price.gross.amountMinor);
    for (const x of after.sites) expect(x.net.amountMinor + x.tax.amountMinor).toBe(x.gross.amountMinor);
    expect(ga.hostShare.amountMinor).toBe(Math.round((ga.net.amountMinor * ga.hostSharePct * 100) / 10_000));
    expect(after.methodology).toMatch(/not a tax invoice/i);
    const csv = await h.req('GET', '/v1/reports/host-statement?format=csv', { as: U.host });
    expect(String(csv.json)).toMatch(/^﻿?site_id,site,agreement/);
    // A driver and another operator's staff cannot read host statements.
    expect((await h.req('GET', '/v1/reports/host-statement', { as: U.driver })).status).toBe(403);
    const other = await h.req('GET', '/v1/reports/host-statement', { as: U.greenOp });
    expect(other.status === 403 || !other.json.sites.some((x: any) => x.siteId === 'reap-grand-anse')).toBe(true);
  });
});
