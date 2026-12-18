import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U, confirmLegacyForTest } from './helpers';
import { parseEnergyCsv, parseTimestamp } from '../src/modules/energy-import';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const post = async (as: string, site: string, csv: string, q = '') => {
  const t = await h.token(as);
  const r = await fetchApp(`/v1/energy/sites/${site}/import${q}`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'text/csv' }, body: csv });
  return { status: r.status, json: (await r.json()) as any };
};
const Z = 'America/Grenada';

describe('CSV parsing rules', () => {
  it('local times use the site zone; offsets are honoured', () => {
    expect(new Date(parseTimestamp('2026-11-01 08:00', Z)!).toISOString()).toBe('2026-11-01T12:00:00.000Z');
    expect(new Date(parseTimestamp('2026-11-01T08:00:00-04:00', Z)!).toISOString()).toBe('2026-11-01T12:00:00.000Z');
    expect(parseTimestamp('01/11/2026 8am', Z)).toBeNull();
  });
  it('rejects misaligned, duplicate and negative rows; empty cells are missing, not zero', () => {
    const bad = parseEnergyCsv('timestamp,generation\n2026-11-01 08:07,1\n2026-11-01 08:15,2\n2026-11-01 08:15,3\n2026-11-01 08:30,-1\n', { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(bad.report.errors.map((e) => e.line)).toEqual([2, 4, 5]);
    const ok = parseEnergyCsv('timestamp,generation_kwh,grid_export_kwh\n2026-11-01 08:15,2.5,\n2026-11-01 08:00,,\n', { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(ok.report.errors).toEqual([]);
    expect(ok.intervals[0]).toMatchObject({ quality: 'missing', source: 'reported' });
    expect(ok.intervals[0]!.values.generation).toBeNull();
    expect(ok.intervals[1]!.values).toEqual({ generation: 2.5, grid_export: null });
  });
  it('cumulative registers are differenced; a register that goes down is a reset (missing), never negative', () => {
    const r = parseEnergyCsv('timestamp,generation\n2026-11-01 08:00,1000\n2026-11-01 08:15,1002.5\n2026-11-01 08:30,3\n2026-11-01 08:45,5\n', { zone: Z, intervalMinutes: 15, mode: 'cumulative' });
    expect(r.intervals.map((x) => x.values.generation)).toEqual([2.5, null, 2]);
    expect(r.report.resets).toBe(1);
  });
  it('hourly data is split into quarters and labelled calculated, never reported as measured 15-minute data', () => {
    const r = parseEnergyCsv('timestamp,generation\n2026-11-01 10:00,40\n', { zone: Z, intervalMinutes: 60, mode: 'interval' });
    expect(r.intervals).toHaveLength(4);
    expect(r.intervals.every((x) => x.source === 'calculated' && x.values.generation === 10)).toBe(true);
  });
});

describe('import API → data appears in client reports (workflow 5)', () => {
  it('dry run validates without writing; import writes; reports and performance use it', async () => {
    const site = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id: 'esite_harbour_csv', name: 'Harbour Foods — CSV-onboarded roof', segment: 'industrial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 } });
    expect(site.status).toBe(201);
    // C.9.5 F1: historical data means the roof was in service before Tropos: recorded by an audited attestation.
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_csv/legacy-commissioning', { as: U.energyMgr, body: { inServiceOn: '2026-01-01', statement: 'SYNTHETIC roof in service before onboarding; installer certificate held by Harbour Foods.' } })).status).toBe(201);
    await confirmLegacyForTest(h, 'esite_harbour_csv');
    const lines = ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh'];
    for (let hh = 6; hh < 18; hh++) for (const mm of ['00', '15', '30', '45']) lines.push(`2026-11-10 ${String(hh).padStart(2, '0')}:${mm},${hh === 12 && mm === '30' ? '' : '3.25'},2,0.5,1.75`);
    const csv = lines.join('\n') + '\n';
    const dry = await post(U.energyMgr, 'esite_harbour_csv', csv, '?dryRun=1');
    expect(dry.json).toMatchObject({ dryRun: true, written: 0, report: { intervals: 48, errors: [] } });
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.energyMgr })).json.split('\r\n').filter((l: string) => /^\d{4}/.test(l))).toHaveLength(0);
    const done = await post(U.energyMgr, 'esite_harbour_csv', csv);
    expect(done.json).toMatchObject({ written: 48, corrected: 0 });
    const again = await post(U.energyMgr, 'esite_harbour_csv', csv);
    expect(again.json).toMatchObject({ written: 0, corrected: 48 }); // re-import = correction, not duplication
    const exp = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.harbour })).json);
    const rows = exp.split('\r\n').filter((l) => /^\d{4}/.test(l));
    expect(rows).toHaveLength(48);
    expect(rows.find((l) => l.startsWith('2026-11-10T16:30'))).toMatch(/^2026-11-10T16:30:00.000Z,,2,0.5,1.75,,,,reported,good,csv_import,$/); // missing stays empty; channel_provenance (0024) empty
    const rep = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/report?from=2026-11-10&to=2026-11-11', { as: U.harbour })).json);
    expect(rep).toContain('Harbour Foods — CSV-onboarded roof');
    expect(rep).toContain('RECEIVED TELEMETRY'); // not synthetic
    const perf = await h.req('GET', '/v1/energy/sites/esite_harbour_csv/performance?from=2026-11-10&to=2026-11-11', { as: U.energyMgr });
    expect(perf.json.kpis.find((k: any) => k.id === 'generation').value).toBe(Math.round(47 * 3.25 * 10) / 10);
    expect(perf.json.dataBasis).toBe('measured');
  });
  it('never overwrites connector-measured intervals', async () => {
    // A genuinely measured row (the synthetic seed is quality "simulated", which real data may replace — docs/53 §1).
    await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET source='measured', quality='good', provider='edge.gateway' WHERE energy_site_id='esite_harbour_cold' AND interval_start='2026-11-10T14:00:00Z'`));
    const r = await post(U.energyMgr, 'esite_harbour_cold', 'timestamp,generation\n2026-11-10 10:00,999\n');
    expect(r.json).toMatchObject({ written: 0, keptMeasured: 1 });
  });
  it('rejects bad files with line-numbered errors and nothing written', async () => {
    const r = await post(U.energyMgr, 'esite_harbour_csv', 'when,generation\nx,1\n');
    expect(r.status).toBe(422);
    expect(r.json.report.errors[0].message).toMatch(/missing timestamp column/);
  });
  it('permissions: other organisations cannot import or export; technicians cannot import', async () => {
    expect((await post(U.host, 'esite_harbour_csv', 'timestamp,generation\n2026-11-10 10:00,1\n')).status).toBe(404);
    expect((await post(U.tech, 'esite_harbour_cold', 'timestamp,generation\n2026-11-10 10:00,1\n')).status).toBe(403);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.host })).status).toBe(404);
  });
});

// C.9R F5: the CSV fallback for the first pilot — the cases the C.9A protocol depends on and earlier tests did not name.
describe('C.9R F5 · CSV fallback edge cases', () => {
  it('unexpected and unit-suffixed headers are reported as ignored, never guessed into kWh', () => {
    const csv = 'timestamp,generation_kwh,generation_wh,ac_power_w,Notes\n2026-11-10T10:00:00-04:00,3.2,3200,12800,ok\n';
    const { report, intervals } = parseEnergyCsv(csv, { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(report.errors).toEqual([]);
    expect(report.columns).toEqual(['generation']);
    expect(report.ignoredColumns).toEqual(['generation_wh', 'ac_power_w', 'Notes']);
    expect(intervals[0]!.values.generation).toBe(3.2);
  });

  it('a file with any rejected row writes nothing (no partial import); the report names every bad line', async () => {
    const lines = ['timestamp,generation_kwh', '2026-11-12 10:00,1.0', '2026-11-12 10:15,-0.5', '2026-11-12 10:30,1.1', 'not-a-time,1.2', '2026-11-12 10:30,1.3'];
    const r = await post(U.energyMgr, 'esite_harbour_csv', lines.join('\n') + '\n');
    expect(r.status).toBe(422);
    expect(r.json.written).toBe(0);
    expect(r.json.report.errors.map((e: any) => e.line)).toEqual(expect.arrayContaining([3, 5, 6]));
    const exp = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-12&to=2026-11-13', { as: U.energyMgr })).json);
    expect(exp.split('\r\n').filter((l) => /^\d{4}/.test(l))).toHaveLength(0);
  });
});
