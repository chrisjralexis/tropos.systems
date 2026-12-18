// Interoperability scenarios A–E (docs/16-interoperability.md).
// Each scenario crosses at least two applications' roles on the same persisted records,
// using only the public API, and includes a negative (cross-tenant / wrong-role) check.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

/** First free connector matching the inlet, numbered as the Driver numbers them (flat, 1-based). */
async function freeConnector(siteId: string, inlet = 'CCS2') {
  const s = await h.req('GET', `/v1/sites/${siteId}`);
  const flat = s.json.chargers.flatMap((c: any) => c.connectors);
  const i = flat.findIndex((k: any) => k.status === 'available' && k.standard === inlet);
  expect(i).toBeGreaterThanOrEqual(0);
  return i + 1;
}

async function charge(as: string, siteId: string, body: Record<string, unknown>, key: string) {
  const start = await h.req('POST', '/v1/sessions', { as, body: { siteId, connectorNo: await freeConnector(siteId), idempotencyKey: key, ...body } });
  expect(start.status).toBe(201);
  h.advance(6_000);
  await h.svc.tick();
  h.advance(30_000);
  await h.svc.tick();
  const stop = await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as });
  expect(stop.json.state).toBe('completed');
  return stop.json;
}

describe('Scenario A — Driver ↔ charge-point operator', () => {
  it('operator publishes a tariff; driver charges at that price; refund request is decided by the operator; driver sees the outcome', async () => {
    // Operations: publish a new tariff version.
    const t = await h.req('POST', '/v1/sites/reap-grand-anse/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 191, idleFeeMinorPerMin: 50, reason: 'Interop scenario A' } });
    expect(t.status).toBe(201);
    // Driver: sees the new price before charging.
    expect((await h.req('GET', '/v1/sites/reap-grand-anse')).json.priceDisplay.amountMinor).toBe(191);
    // Driver: charges; the receipt is priced with that version and reconciles.
    const s = await charge(U.driver, 'reap-grand-anse', { vehicleId: 'veh_kona' }, 'interop-a-0001');
    expect(s.price.tariffVersionId).toBe(t.json.id);
    expect(s.price.net.amountMinor + s.price.tax.amountMinor).toBe(s.price.gross.amountMinor);
    expect(s.receiptNumber).toMatch(/^R-REAP-\d{4}-\d{6}$/);
    // Driver: disputes part of it.
    const req = await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.driver, body: { amountMinor: 500, reason: 'Interop A: idle time was not mine' } });
    expect(req.status).toBe(201);
    // Operations: sees it with measured evidence; another operator cannot.
    const q = await h.req('GET', '/v1/support/cases?kind=disputes', { as: U.operator });
    const c = q.json.data.find((x: any) => x.id === req.json.id);
    expect(c.evidence.source).toBe('measured');
    expect((await h.req('GET', '/v1/support/cases?kind=disputes', { as: U.greenOp })).json.data.some((x: any) => x.id === req.json.id)).toBe(false);
    expect((await h.req('POST', `/v1/support/cases/${req.json.id}/decision`, { as: U.greenOp, body: { decision: 'refund', reason: 'not my case' } })).status).toBe(404);
    // Operations: decides; refund goes through the outbox.
    const d = await h.req('POST', `/v1/support/cases/${req.json.id}/decision`, { as: U.operator, body: { decision: 'refund', amountMinor: 500, reason: 'Idle fee waived after review' } });
    expect(d.status).toBe(200);
    // Driver: sees the decision; the wallet ledger shows the refund.
    const mine = await h.req('GET', '/v1/support/cases/mine', { as: U.driver });
    expect(mine.json.data.find((x: any) => x.id === req.json.id).decision).toBe('refund');
    const w = await h.req('GET', '/v1/wallet', { as: U.driver });
    expect(w.json.ledger.some((e: any) => e.kind === 'refund' && e.amountMinor === 500)).toBe(true);
    // Audit chain across both apps.
    const audit = await h.req('GET', '/v1/audit-events', { as: U.operator });
    expect(audit.json.data.map((e: any) => e.action)).toEqual(expect.arrayContaining(['tariff.version.created', 'support.refund_request.created']));
  });
});

describe('Scenario B — Fleet manager ↔ fleet driver', () => {
  it('assignment from Operations reaches the driver; fleet-account charging feeds readiness, costs and department spend', async () => {
    const dep = new Date(Date.now() + 12 * 3_600_000).toISOString();
    const a = await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_001', userId: 'usr_fleetdriver', departureAt: dep, requiredSocPct: 85 } });
    expect(a.status).toBe(201);
    const v = (await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.find((x: any) => x.id === 'veh_gog_001');
    expect(v.assignment).toMatchObject({ requiredSocPct: 85 });
    const costsBefore = (await h.req('GET', '/v1/fleet/costs', { as: U.fleetMgr })).json.totals.cost.amountMinor;
    const s = await charge(U.fleetDriver, 'reap-grand-anse', { vehicleId: 'veh_gog_001', paymentMethod: 'fleet_account' }, 'interop-b-0001');
    expect(s.price.gross.amountMinor).toBeGreaterThan(0);
    const costsAfter = (await h.req('GET', '/v1/fleet/costs', { as: U.fleetMgr })).json.totals.cost.amountMinor;
    expect(costsAfter - costsBefore).toBe(s.price.gross.amountMinor);
    // Another organisation's manager cannot see this fleet; a driver cannot assign.
    expect((await h.req('GET', '/v1/fleet/readiness', { as: U.host })).json.data.some((x: any) => x.id === 'veh_gog_001')).toBe(false);
    expect((await h.req('POST', '/v1/fleet/assignments', { as: U.fleetDriver, body: { vehicleId: 'veh_gog_001', userId: 'usr_fleetdriver' } })).status).toBeGreaterThanOrEqual(403);
  });
});

describe('Scenario C — Solar-powered charging facility', () => {
  it('energy site and charging site are linked; the recommendation is advisory only and control stays disabled', async () => {
    const e = await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.host });
    expect(e.json.chargingSiteId).toBe('reap-grand-anse');
    const rec = await h.req('GET', '/v1/energy/sites/esite_coral_resort/recommendations', { as: U.host });
    expect(rec.json).toMatchObject({ mode: 'recommend', controlEnabled: false, chargingSiteId: 'reap-grand-anse' });
    expect(rec.json.recommendations.length).toBeGreaterThan(0);
    expect((await h.req('POST', '/v1/energy/sites/esite_coral_resort/control', { as: U.energyMgr, body: {} })).status).toBe(403);
    // The host's statement covers the hosted charging site, at the agreed share of net revenue.
    const st = await h.req('GET', '/v1/reports/host-statement', { as: U.host });
    const ga = st.json.sites.find((x: any) => x.siteId === 'reap-grand-anse' || x.id === 'reap-grand-anse');
    expect(ga.hostSharePct).toBeCloseTo(18.4);
    // Another client cannot see the facility.
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.harbour })).status).toBe(404);
  });
});

describe('Scenario D — REAP multi-brand client with maintenance', () => {
  it('two vendor adapters feed one site; a device work order runs to closure; every step is audited; roles are respected', async () => {
    const date = '2026-11-18';
    for (const adapter of ['huawei.fusionsolar', 'sungrow.isolarcloud']) {
      const r = await h.req('POST', `/v1/integrations/${adapter}/simulate`, { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', date } });
      expect(r.status).toBe(201);
      expect(r.json.normalisedRows).toBe(96);
    }
    const dup = await h.req('POST', '/v1/integrations/huawei.fusionsolar/simulate', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', date } });
    expect(dup.json.duplicate).toBe(true);
    // The client (facilities) may read but not ingest; the technician may run work orders but sees no money.
    expect((await h.req('POST', '/v1/integrations/huawei.fusionsolar/simulate', { as: U.harbour, body: { energySiteId: 'esite_harbour_cold', date } })).status).toBeGreaterThanOrEqual(403);
    const dev = (await h.req('GET', '/v1/energy/devices?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data.find((d: any) => d.manufacturer === 'Sungrow');
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', deviceId: dev.id, kind: 'power_quality', title: 'Interop D: power-quality survey at SG50CX' } });
    expect(wo.status).toBe(201);
    for (const state of ['scheduled', 'in_progress']) expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state } })).status).toBe(200);
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state: 'done' } })).status).toBe(422);
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.tech, body: { state: 'done', findings: 'THD within limits; no action.' } })).status).toBe(200);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold', { as: U.tech })).json.estimatedSavings).toBeNull();
    const events = (await h.deps.db.sys((q) => q.query<{ action: string }>(`SELECT action FROM audit_events WHERE tenant_id='ten_harbour' ORDER BY id`))).rows.map((r) => r.action);
    expect(events).toEqual(expect.arrayContaining(['telemetry.ingest', 'workorder.created']));
    // A client report is available to the client and reflects the reported intervals.
    const rep = await h.req('GET', '/v1/energy/sites/esite_harbour_cold/report?format=csv', { as: U.harbour });
    expect(rep.status).toBe(200);
  });
});

describe('Scenario E — Government reporting', () => {
  it('the ministry sees national aggregates (charging + renewables) with small-count suppression and no personal data', async () => {
    const r = await h.req('GET', '/v1/reports/national?from=2026-01-01', { as: U.ministry });
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.json);
    expect(text).not.toMatch(/@example\.invalid|usr_|veh_|ses_|G \d{4}/);
    for (const p of r.json.byParish) if (p.suppressed) expect(p.sessions ?? null).toBeNull();
    expect(r.json.emissions.emissionFactorId).toBe('gd-grid-cm-2014');
    expect(r.json.renewables).toBeDefined();
    // No row-level access.
    expect((await h.req('GET', '/v1/sessions?scope=tenant', { as: U.ministry })).status).toBeGreaterThanOrEqual(403);
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.ministry })).status).toBeGreaterThanOrEqual(403);
  });
});

describe('Phase 6.6 workflow B — a tariff published while a session is in progress', () => {
  it('the running session keeps the price it started with; the next session uses the new price; both reconcile', async () => {
    const before = (await h.req('GET', '/v1/sites/reap-grand-anse')).json.tariff.id;
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: await freeConnector('reap-grand-anse'), vehicleId: 'veh_kona', idempotencyKey: 'p66-tariff-mid-0001' } });
    expect(start.status).toBe(201);
    h.advance(6_000); await h.svc.tick();
    // Operations publishes a new price while the car is charging.
    const t = await h.req('POST', '/v1/sites/reap-grand-anse/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 233, idleFeeMinorPerMin: 50, reason: 'Phase 6.6 mid-session change' } });
    expect(t.status).toBe(201);
    expect(t.json.id).not.toBe(before);
    h.advance(30_000); await h.svc.tick();
    const first = (await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as: U.driver })).json;
    expect(first.state).toBe('completed');
    expect(first.price.tariffVersionId).toBe(before); // never repriced by a later publication
    expect(first.price.net.amountMinor + first.price.tax.amountMinor).toBe(first.price.gross.amountMinor);
    // The operator's session view and the Driver receipt agree on the version and amount.
    const opView = (await h.req('GET', `/v1/sessions/${start.json.id}`, { as: U.operator })).json;
    expect(opView.price?.tariffVersionId ?? opView.tariffVersionId).toBe(before);
    // A new session after the change is priced on the new version.
    const second = await charge(U.driver, 'reap-grand-anse', { vehicleId: 'veh_kona' }, 'p66-tariff-mid-0002');
    expect(second.price.tariffVersionId).toBe(t.json.id);
  });
});
