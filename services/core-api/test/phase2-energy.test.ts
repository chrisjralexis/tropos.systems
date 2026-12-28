import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('energy assets', () => {
  it('create site and device; manufacturer+serial is unique; adapter must be registered', async () => {
    const s = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id: 'esite_harbour_annex', name: 'Harbour Foods — annex roof', segment: 'industrial', parish: 'St. George', lat: 12.047, lng: -61.75, dcKwp: 40 } });
    expect(s.status).toBe(201);
    const d = await h.req('POST', '/v1/energy/sites/esite_harbour_annex/devices', { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'Solis', model: 'S5-GC40K', serial: 'SIM-SOL-0040', ratedKw: 40, adapter: 'solis.cloud', warrantyUntil: '2031-05-01' } });
    expect(d.status).toBe(201);
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_annex/devices', { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'Solis', model: 'x', serial: 'SIM-SOL-0040' } })).status).toBe(409);
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_annex/devices', { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'X', model: 'x', serial: 'SIM-X-1', adapter: 'scrape.portal' } })).status).toBe(400);
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_annex/devices', { as: U.harbour, body: { kind: 'meter', manufacturer: 'Generic', model: 'CT meter', serial: 'SIM-X-2' } })).status).toBe(404); // owner: read-only
    const list = await h.req('GET', '/v1/energy/devices?energySiteId=esite_harbour_annex', { as: U.harbour });
    expect(list.json.data[0]).toEqual(expect.objectContaining({ manufacturer: 'Solis', warrantyState: 'valid', integration: 'not_connected' })); // no connection exists for this vendor here (C.10.7: it said simulated)
  });
  it('technicians never see financial figures (API, not just UI)', async () => {
    const t = await h.req('GET', '/v1/energy/sites', { as: U.tech });
    expect(t.json.data.every((s: any) => s.estimatedSavings === null)).toBe(true);
    expect(t.json.portfolio.estimatedSavings).toBeNull();
    const m = await h.req('GET', '/v1/energy/sites', { as: U.harbour });
    expect(m.json.data.find((x: any) => x.id === 'esite_harbour_cold').estimatedSavings.amountMinor).toBeGreaterThan(0);
    // C.11D: a planned facility (the annex above) saves nothing yet, and does not hide the total of the others.
    expect(m.json.data.map((x: any) => [x.id, x.lifecycle])).toContainEqual(['esite_harbour_annex', 'planned']);
    expect(m.json.portfolio.estimatedSavings).toEqual(m.json.data.find((x: any) => x.id === 'esite_harbour_cold').estimatedSavings);
  });
});

describe('maintenance and inspections', () => {
  it('asset-linked work order needs findings to close; closing clears its alarm and returns the device to service', async () => {
    await h.req('POST', '/v1/energy/devices/edev_coral_inv1/update', { as: U.energyMgr, body: { status: 'faulted' } });
    // An alarm of its own: that of the demonstration data has a job already, and one alarm has one open job (C.10.7).
    await h.deps.db.sys((q) => q.query(`INSERT INTO alarms (SELECT (jsonb_populate_record(a, '{"id":"alm_string4"}')).* FROM alarms a WHERE id='alm_3')`));
    expect((await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: 'esite_coral_resort', alarmId: 'alm_3', kind: 'corrective', title: 'A second job for the same alarm' } })).status).toBe(409);
    const wo = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: 'esite_coral_resort', deviceId: 'edev_coral_inv1', alarmId: 'alm_string4', kind: 'thermal_drone', title: 'Thermal drone survey — string 4 hotspot' } });
    expect(wo.status).toBe(201);
    expect((await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.energyMgr, body: { state: 'done' } })).status).toBe(422);
    const doc = await h.req('POST', '/v1/documents', { as: U.energyMgr, body: { ownerType: 'work_order', ownerId: wo.json.id, kind: 'thermal_image', filename: 'block-B-string4.jpg', sha256: 'a'.repeat(64), sizeBytes: 482_113 } });
    expect(doc.status).toBe(201);
    const done = await h.req('POST', `/v1/work-orders/${wo.json.id}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'Two cells at +18 °C over peers; module B4-17 replaced under warranty.' } });
    expect(done.status).toBe(200);
    const dev = await h.req('GET', '/v1/energy/devices?energySiteId=esite_coral_resort', { as: U.energyMgr });
    expect(dev.json.data.find((d: any) => d.id === 'edev_coral_inv1').status).toBe('in_service');
    const site = await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.energyMgr });
    expect(site.json.alarms.find((a: any) => a.id === 'alm_string4').clearedAt).toBeTruthy();
    const docs = await h.req('GET', `/v1/documents?ownerType=work_order&ownerId=${wo.json.id}`, { as: U.energyMgr });
    expect(docs.json.data).toHaveLength(1);
    const audit = (await h.deps.db.sys((q) => q.query<{ action: string }>(`SELECT action FROM audit_events WHERE target_id=$1`, [wo.json.id]))).rows.map((r) => r.action);
    expect(audit).toEqual(expect.arrayContaining(['workorder.created', 'workorder.done']));
  });
  it('operators log charger maintenance; other tenants cannot', async () => {
    expect((await h.req('POST', '/v1/work-orders', { as: U.operator, body: { chargerId: 'chg_reap_grand_anse', kind: 'corrective', title: 'Replace CHAdeMO latch' } })).status).toBe(201);
    expect((await h.req('POST', '/v1/work-orders', { as: U.greenOp, body: { chargerId: 'chg_reap_grand_anse', kind: 'corrective', title: 'Hostile work order' } })).status).toBe(404);
  });
});

describe('client reporting', () => {
  it('HTML report carries provenance, data-quality disclosure and methodology; CSV totals match the API', async () => {
    const html = await h.req('GET', '/v1/energy/sites/esite_res_morne/report?from=2026-11-01&to=2026-11-20', { as: U.energyMgr });
    expect(html.headers.get('content-type')).toMatch(/text\/html/);
    const text = String(html.json);
    for (const s of ['Performance indicators', 'Data quality and methodology', 'tropos.energy.v1', 'SYNTHETIC DATA', 'Not shown: needs measured plane-of-array irradiance for the whole period.']) expect(text).toContain(s);
    const csv = String((await h.req('GET', '/v1/energy/sites/esite_res_morne/report?from=2026-11-01&to=2026-11-20&format=csv', { as: U.energyMgr })).json);
    const api = await h.req('GET', '/v1/energy/sites/esite_res_morne?from=2026-11-01&to=2026-11-20', { as: U.energyMgr });
    const gen = Number(csv.split('\r\n').find((l) => l.startsWith('generation_kwh'))!.split(',')[1]);
    expect(gen).toBeCloseTo(api.json.generationKwh, 2);
    const tech = String((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/report', { as: U.tech })).json);
    expect(tech).toContain('Not shared with your role');
  });
});

describe('multi-brand ingestion pipeline', () => {
  it('vendor payload → raw record → normalised intervals with provenance; duplicate deliveries ignored', async () => {
    const r1 = await h.req('POST', '/v1/integrations/huawei.fusionsolar/simulate', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', date: '2026-11-19' } });
    expect(r1.status).toBe(201);
    expect(r1.json.normalisedRows).toBe(96);
    const r2 = await h.req('POST', '/v1/integrations/huawei.fusionsolar/simulate', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', date: '2026-11-19' } });
    expect(r2.json.duplicate).toBe(true);
    const raw = await h.req('GET', '/v1/integrations/raw?energySiteId=esite_harbour_cold', { as: U.energyMgr });
    expect(raw.json.data[0]).toEqual(expect.objectContaining({ adapter: 'huawei.fusionsolar', normalisedRows: 96, error: null }));
    const row = (await h.deps.db.sys((q) => q.query<{ source: string; provider: string }>(`SELECT source, provider FROM energy_intervals WHERE energy_site_id='esite_harbour_cold' AND interval_start='2026-11-19T16:00:00Z'`))).rows[0]!;
    expect(row).toEqual({ source: 'calculated', provider: 'sim.huawei.fusionsolar' }); // a quarter of an hour that Huawei gave whole (C.11H, H-01); before: 'reported'
    const adapters = await h.req('GET', '/v1/integrations/adapters');
    expect(adapters.json.data.length).toBeGreaterThanOrEqual(12);
    expect(adapters.json.data.every((a: any) => a.status === 'simulated')).toBe(true);
  });
});

describe('national reporting includes renewables without identifying clients', () => {
  it('withholds renewables figures while fewer than 5 sites are monitored; no identifiers', async () => {
    const r = await h.req('GET', '/v1/reports/national', { as: U.ministry });
    // Only 4 operating synthetic installations: a total would identify individual clients.
    expect(r.json.renewables.suppressed).toBe(true);
    expect(r.json.renewables.generationKwh).toBeUndefined();
    const t = JSON.stringify(r.json);
    for (const leak of ['esite_', 'ten_', 'Harbour', 'Coral']) expect(t).not.toContain(leak);
  });
});
