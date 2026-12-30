import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computePerformance } from '@tropos/shared';
import { harness, U } from './helpers';
import { describedAnswers, operationsOf } from './openapi';

let h: Awaited<ReturnType<typeof harness>>, seen: Set<string>;
const WORK = /^\/v1\/(inspections|findings|warranty-claims)/;
let fetchApp: (path: string, init: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness(); seen = describedAnswers(h, WORK);
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (path, init) => app.request(path, init);
});
afterAll(async () => { await h.close(); });

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 2, 3, 4]);
async function uploadEvidence(as: string, findingId: string) {
  const t = await h.token(as);
  const r = await fetchApp(`/v1/documents/upload?ownerType=finding&ownerId=${findingId}&kind=closure_evidence`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'image/jpeg', 'x-filename': 'after-repair.jpg' }, body: JPEG });
  return { status: r.status, json: (await r.json()) as any };
}
const SITE = 'esite_harbour_cold';

describe('structured inspections → findings → work orders → closure evidence', () => {
  let insId = '';
  let hotspot = '';
  let soiling = '';

  it('a technician records a thermal inspection; low irradiance is flagged against IEC TS 62446-3', async () => {
    const r = await h.req('POST', '/v1/inspections', { as: U.tech, body: { energySiteId: SITE, kind: 'thermal_drone', title: 'Annual aerial thermography', performedOn: '2026-11-19', standard: 'IEC TS 62446-3', irradianceWm2: 540, ambientC: 29 } });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe('draft');
    expect(r.json.validityNote).toMatch(/below the 600 W\/m² minimum/);
    insId = r.json.id;
    const ok = await h.req('POST', '/v1/inspections', { as: U.tech, body: { energySiteId: SITE, kind: 'thermal_drone', title: 'Re-fly', performedOn: '2026-11-20', irradianceWm2: 820 } });
    expect(ok.json.validityNote).toBeNull();
  });

  it('records findings with equipment, location, defect class, severity and ΔT', async () => {
    const a = await h.req('POST', `/v1/inspections/${insId}/findings`, { as: U.tech, body: { deviceId: 'edev_harbour_pv', equipmentRef: 'String S04 / module M12', location: 'Roof B row 3', lat: 12.05, lng: -61.75, defectClass: 'hotspot', severity: 'major', observation: 'Single-cell hotspot, ΔT 24 °C versus adjacent cells', deltaTC: 24, recommendation: 'Replace module; check bypass diodes on S04' } });
    expect(a.status).toBe(201);
    hotspot = a.json.id;
    const b = await h.req('POST', `/v1/inspections/${insId}/findings`, { as: U.tech, body: { equipmentRef: 'Array A', defectClass: 'soiling', severity: 'minor', observation: 'Bird soiling on lower edge of array A' } });
    soiling = b.json.id;
    // A device from another site is refused.
    const bad = await h.req('POST', `/v1/inspections/${insId}/findings`, { as: U.tech, body: { deviceId: 'edev_coral_inv1', defectClass: 'other', severity: 'minor', observation: 'wrong site device' } });
    expect(bad.status).toBe(422);
    const v = await h.req('GET', `/v1/inspections/${insId}`, { as: U.energyMgr });
    expect(v.json.findings).toHaveLength(2);
    expect(v.json.findings[0]).toMatchObject({ defectClass: 'hotspot', severity: 'major', deltaTC: 24, status: 'open', equipmentRef: 'String S04 / module M12' });
  });

  it('a finding creates a follow-up corrective work order with a severity-based due date', async () => {
    const r = await h.req('POST', `/v1/findings/${hotspot}/work-order`, { as: U.tech });
    expect(r.status).toBe(201);
    expect(r.json.dueOn).toBe('2026-12-04'); // major → 14 days
    const again = await h.req('POST', `/v1/findings/${hotspot}/work-order`, { as: U.tech });
    expect(again.status).toBe(409);
    // Closure needs evidence, and the work order must be complete first.
    const ev = await uploadEvidence(U.tech, hotspot);
    expect(ev.status).toBe(201);
    const early = await h.req('POST', `/v1/findings/${hotspot}/resolve`, { as: U.tech, body: { evidenceDocumentId: ev.json.id, note: 'Module replaced' } });
    expect(early.status).toBe(409);
    await h.req('POST', `/v1/work-orders/${r.json.workOrderId}/state`, { as: U.tech, body: { state: 'done', findings: 'Module M12 replaced; S04 diodes tested OK' } });
    const noEvidence = await h.req('POST', `/v1/findings/${hotspot}/resolve`, { as: U.tech, body: { evidenceDocumentId: 'doc_doesnotexist', note: 'Module replaced' } });
    expect(noEvidence.status).toBe(422);
    const done = await h.req('POST', `/v1/findings/${hotspot}/resolve`, { as: U.tech, body: { evidenceDocumentId: ev.json.id, note: 'Module replaced, post-repair IR image attached' } });
    expect(done.status).toBe(200);
  });

  it('only an asset manager accepts a risk; the inspection closes once every finding is dealt with', async () => {
    expect((await h.req('POST', `/v1/findings/${soiling}/accept-risk`, { as: U.tech, body: { reason: 'Cleaning scheduled with the quarterly wash' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/inspections/${insId}/close`, { as: U.energyMgr })).status).toBe(409); // not submitted
    expect((await h.req('POST', `/v1/inspections/${insId}/submit`, { as: U.tech })).status).toBe(200);
    expect((await h.req('POST', `/v1/inspections/${insId}/close`, { as: U.energyMgr })).status).toBe(409); // soiling still open
    expect((await h.req('POST', `/v1/findings/${soiling}/accept-risk`, { as: U.energyMgr, body: { reason: 'Cleaning scheduled with the quarterly wash' } })).status).toBe(200);
    const closed = await h.req('POST', `/v1/inspections/${insId}/close`, { as: U.energyMgr });
    expect(closed.status).toBe(200);
    expect(closed.json.status).toBe('closed');
    expect((await h.req('POST', `/v1/inspections/${insId}/findings`, { as: U.tech, body: { defectClass: 'other', severity: 'minor', observation: 'late addition' } })).status).toBe(409);
    const list = await h.req('GET', `/v1/inspections?energySiteId=${SITE}`, { as: U.harbour });
    expect(list.json.data.find((x: any) => x.id === insId)).toMatchObject({ findings: 2, openFindings: 0, status: 'closed' });
  });

  it('critical findings cannot be risk-accepted', async () => {
    const i = await h.req('POST', '/v1/inspections', { as: U.tech, body: { energySiteId: SITE, kind: 'electrical', title: 'Earthing check', performedOn: '2026-11-20' } });
    const f = await h.req('POST', `/v1/inspections/${i.json.id}/findings`, { as: U.tech, body: { defectClass: 'earthing', severity: 'critical', observation: 'Main earth conductor disconnected at MSB' } });
    expect((await h.req('POST', `/v1/findings/${f.json.id}/accept-risk`, { as: U.energyMgr, body: { reason: 'trying to accept a critical risk' } })).status).toBe(422);
  });

  it('cross-tenant: other tenants cannot see or act on inspections and findings', async () => {
    expect((await h.req('GET', `/v1/inspections/${insId}`, { as: U.host })).status).toBe(404);
    expect((await h.req('GET', `/v1/inspections?energySiteId=${SITE}`, { as: U.host })).status).toBe(404);
    expect((await h.req('POST', `/v1/inspections`, { as: U.host, body: { energySiteId: SITE, kind: 'preventive', title: 'Not mine', performedOn: '2026-11-20' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/findings/${soiling}/work-order`, { as: U.host })).status).toBe(404);
    expect((await h.req('POST', `/v1/findings/${hotspot}/resolve`, { as: U.greenOp, body: { evidenceDocumentId: 'doc_x', note: 'not mine' } })).status).toBe(404);
    expect((await h.req('GET', `/v1/inspections/${insId}`, { as: U.admin })).status).toBe(404); // platform admin needs a support grant
    // Owner (read-only energy role) can view but not record.
    expect((await h.req('POST', `/v1/inspections/${insId}/findings`, { as: U.harbour, body: { defectClass: 'other', severity: 'minor', observation: 'owner cannot record' } })).status).toBe(403);
  });
});

describe('warranty claims and equipment replacement', () => {
  let claim = '';
  it('a claim moves through submitted → approved → replaced; the register keeps both devices', async () => {
    const r = await h.req('POST', '/v1/warranty-claims', { as: U.energyMgr, body: { deviceId: 'edev_harbour_inv3', faultDescription: 'Repeated DC insulation fault (ISO) alarms on MPPT2' } });
    expect(r.status).toBe(201);
    expect(r.json.warrantyUntil).toBe('2027-01-15');
    claim = r.json.id;
    expect((await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'replaced', note: 'skip ahead' } })).status).toBe(409);
    await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'submitted', note: 'Sent to manufacturer', manufacturerRef: 'RMA-TEST-0001' } });
    await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'approved', note: 'Replacement unit approved' } });
    expect((await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'replaced', note: 'no details' } })).status).toBe(422);
    const rep = await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'replaced', note: 'Swapped on site', replacement: { manufacturer: 'Sungrow', model: 'SG50CX', serial: 'SIM-SG-0999' } } });
    expect(rep.status).toBe(200);
    expect(rep.json.replacementDeviceId).toMatch(/^edev_/);
    const old = (await h.deps.db.sys((q) => q.query<any>('SELECT decommissioned_on, replaced_by FROM energy_devices WHERE id=$1', ['edev_harbour_inv3']))).rows[0];
    expect(old.replaced_by).toBe(rep.json.replacementDeviceId);
    expect(old.decommissioned_on).not.toBeNull();
    const list = await h.req('GET', `/v1/warranty-claims?energySiteId=${SITE}`, { as: U.energyMgr });
    expect(list.json.data[0].history.map((x: any) => x.status)).toEqual(['draft', 'submitted', 'approved', 'replaced']);
    expect(list.json.data[0].manufacturerRef).toBe('RMA-TEST-0001');
  });
  it('technicians cannot decide claims; other tenants cannot see them', async () => {
    expect((await h.req('POST', '/v1/warranty-claims', { as: U.tech, body: { deviceId: 'edev_harbour_inv1', faultDescription: 'technician attempting claim' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/warranty-claims', { as: U.host, body: { deviceId: 'edev_harbour_inv1', faultDescription: 'cross-tenant attempt here' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.host, body: { status: 'closed', note: 'not mine' } })).status).toBe(404);
    expect((await h.req('GET', `/v1/warranty-claims?energySiteId=${SITE}`, { as: U.host })).status).toBe(404);
  });
});

describe('performance indicators with methodology and provenance', () => {
  it('returns KPIs with unit, provenance and method; territory currency; savings hidden from technicians', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_coral_resort/performance?from=2026-11-01&to=2026-11-15', { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json.currency).toBe('XCD');
    expect(r.json.emissionFactor.status).toBe('verify');
    const k = Object.fromEntries(r.json.kpis.map((x: any) => [x.id, x]));
    // esite_coral_resort is a synthetic demo site: its telemetry is simulated, so generation is labelled
    // 'simulated' (DATA-01, Phase C.2.2C; this test previously asserted the defect, 'measured').
    expect(k.generation.provenance).toBe('simulated');
    expect(k.generation.value).toBeGreaterThan(0);
    expect(k.expected_generation.provenance).toBe('estimated');
    // C.9.0 (KPI-01): avoided emissions are computed from simulated generation, so they are simulated (weakest input wins);
    // this test previously asserted 'estimated', which hid the simulated input.
    expect(k.avoided_emissions.provenance).toBe('simulated');
    expect(k.generation.method.unit).toBe('kWh');
    for (const x of r.json.kpis) expect(['simulated', 'calculated', 'estimated', 'unavailable']).toContain(x.provenance); // never 'measured' on synthetic data
    expect(Array.isArray(r.json.recommendations)).toBe(true);
    for (const x of r.json.recommendations) expect(x).toMatchObject({ control: false, why: expect.any(String), data: expect.any(String), assumptions: expect.any(String), limitations: expect.any(String), implications: expect.any(String) });
    const t = await h.req('GET', '/v1/energy/sites/esite_harbour_cold/performance', { as: U.tech });
    expect(t.status).toBe(200);
    expect(t.json.kpis.find((x: any) => x.id === 'estimated_savings')).toBeUndefined();
    expect((await h.req('GET', '/v1/energy/kpi-methods', { as: U.tech })).json.data.length).toBeGreaterThan(10);
  });
  it('cross-tenant and invalid periods are refused', async () => {
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/performance', { as: U.host })).status).toBe(404);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/performance?from=2026-11-10&to=2026-11-01', { as: U.energyMgr })).status).toBe(400);
  });
  it('performance ratio is unavailable without complete measured irradiation (never defaulted)', () => {
    const base = { dcKwp: 100, days: 1, refYieldPerDay: 4.5, timeZone: 'America/Grenada', inverterCount: 1, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarms: [],
      tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 40, confirmed: false }, emissionFactorKgPerKwh: 0.634, periodEnd: Date.UTC(2026, 10, 2) };
    // 5 generated + 1 imported = 4 used + 2 exported. (Until stage 1 it said 3 used: meters that contradict each other prove no savings.)
    const iv = Array.from({ length: 96 }, (_, n) => ({ t: Date.UTC(2026, 10, 1) + n * 900_000, gen: 5, cons: 4, imp: 1, exp: 2, bch: null, bdis: null, poa: n % 2 ? 0.1 : null, missing: false }));
    const out = Object.fromEntries(computePerformance({ ...base, intervals: iv }).map((x) => [x.id, x])) as Record<string, ReturnType<typeof computePerformance>[number]>;
    expect(out.performance_ratio!).toMatchObject({ value: null, provenance: 'unavailable' });
    expect(out.battery_round_trip!.provenance).toBe('unavailable');
    expect(out.estimated_savings!.note).toMatch(/placeholders until confirmed/);
    expect(out.data_completeness!.value).toBe(100);
    const full = Object.fromEntries(computePerformance({ ...base, intervals: iv.map((x) => ({ ...x, poa: 0.1 })) }).map((x) => [x.id, x])) as Record<string, ReturnType<typeof computePerformance>[number]>;
    expect(full.performance_ratio!.provenance).toBe('calculated');
    // 480 kWh / 100 kWp / 9.6 kWh/m² = 50 %
    expect(full.performance_ratio!.value).toBe(50);
    // An inverter fault across six daylight hours → 50 % availability over a 12-hour daylight day.
    const fault = Object.fromEntries(computePerformance({ ...base, intervals: iv, inverterFaults: [{ inverter: 'i1', raisedAt: Date.UTC(2026, 10, 1, 14), clearedAt: Date.UTC(2026, 10, 1, 20) }] }).map((x) => [x.id, x])) as Record<string, ReturnType<typeof computePerformance>[number]>;
    expect(fault.inverter_availability!.value).toBe(50);
  });
});

describe('branded client report family', () => {
  it('inspection report shows findings, validity notes, evidence and advisory recommendations with basis and limits', async () => {
    const i = await h.req('POST', '/v1/inspections', { as: U.tech, body: { energySiteId: SITE, kind: 'thermal_drone', title: 'Report-test thermography', performedOn: '2026-11-18', standard: 'IEC TS 62446-3', irradianceWm2: 450 } });
    await h.req('POST', `/v1/inspections/${i.json.id}/findings`, { as: U.tech, body: { equipmentRef: 'String S09', defectClass: 'bypass_diode', severity: 'major', observation: 'Sub-string one-third hot, consistent with a failed bypass diode', deltaTC: 11, recommendation: 'Replace junction box diode on S09-M04' } });
    const r = await h.req('GET', `/v1/energy/sites/${SITE}/report?kind=inspection&from=2026-11-01&to=2026-11-21`, { as: U.energyMgr });
    expect(r.status).toBe(200);
    const html = String(r.json);
    for (const s of ['Inspection report', 'Harbour Foods', 'Report-test thermography', 'below the 600 W/m² minimum', 'bypass diode', 'ΔT 11 °C', 'Recommendations', 'Limitations', 'Implications', 'Decision support only', 'email delivery disabled', 'SYNTHETIC DATA']) expect(html).toContain(s);
    expect(html).not.toContain('Performance indicators'); // inspection report is focused
    expect(html).not.toMatch(/<script/i);
  });
  it('annual report adds the monthly trend and KPI provenance; maintenance report shows reliability', async () => {
    const a = String((await h.req('GET', `/v1/energy/sites/esite_coral_resort/report?kind=annual&from=2026-10-01&to=2026-11-21`, { as: U.energyMgr })).json);
    for (const s of ['Annual performance review', 'Month-by-month trend', 'Performance indicators', 'Environmental benefits', 'under verification', 'Estimated']) expect(a).toContain(s);
    const m = String((await h.req('GET', `/v1/energy/sites/${SITE}/report?kind=maintenance`, { as: U.harbour })).json);
    expect(m).toContain('Reliability and maintenance');
    expect(m).toContain('Warranty claims');
    const csv = String((await h.req('GET', `/v1/energy/sites/${SITE}/report?kind=maintenance&format=csv`, { as: U.harbour })).json);
    expect(csv).toContain('kpi,value,unit,provenance,note');
    expect(csv).toContain('data basis: synthetic');
  });
  it('reports are tenant-isolated and periods are bounded', async () => {
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/report?kind=inspection`, { as: U.host })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/report?kind=annual&from=2024-01-01&to=2026-11-01`, { as: U.energyMgr })).status).toBe(400);
  });
  it('an annual maintenance schedule prepares a draft report; nothing is delivered', async () => {
    const s = await h.req('POST', '/v1/reports/schedules', { as: U.energyMgr, body: { energySiteId: SITE, cadence: 'annual', kind: 'maintenance' } });
    expect(s.status).toBe(201);
    expect(s.json).toMatchObject({ kind: 'maintenance', delivery: 'none' }); // drafts only; nothing is sent
    const { runScheduledReports } = await import('../src/modules/maintenance');
    h.advance(12 * 86_400_000);
    expect(await runScheduledReports(h.deps)).toBeGreaterThan(0);
    const reps = (await h.deps.db.sys((q) => q.query<any>(`SELECT r.kind, v.state FROM energy_reports r JOIN energy_report_revisions v ON v.report_id=r.id WHERE r.energy_site_id=$1`, [SITE]))).rows;
    expect(reps).toContainEqual({ kind: 'maintenance', state: 'draft' });
    expect((await h.deps.db.sys((q) => q.query<any>(`SELECT 1 FROM documents WHERE owner_id=$1 AND kind='client_report'`, [SITE]))).rows).toHaveLength(0);
  });
});

it('every operation of inspections, findings and warranty claims was held against docs/api/openapi.yaml', () => {
  expect(operationsOf(WORK).filter((o) => !seen.has(o))).toEqual([]);
});
