// Phase 5.2: energy data integrity — independent channels, provenance, precedence, time zones, duplicates.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computePerformance, intervalRank, localHour, zoneOffsetHours, type PerformanceInput } from '@tropos/shared';
import { harness, U, confirmLegacyForTest } from './helpers';

const T = Date.parse('2026-11-10T10:00:00Z'); // 06:00 in Grenada
const base: Omit<PerformanceInput, 'intervals'> = { dcKwp: 10, days: 1, refYieldPerDay: 4, timeZone: 'America/Grenada', inverterCount: 0, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarms: [],
  tariffs: { importMinorPerKwh: 80, exportMinorPerKwh: 40, confirmed: true }, emissionFactorKgPerKwh: 0.7, periodEnd: T + 86_400_000 };
const iv = (k: number, o: Partial<PerformanceInput['intervals'][number]>) => ({ t: T + k * 900_000, gen: null, cons: null, imp: null, exp: null, bch: null, bdis: null, poa: null, missing: false, ...o });
const kpi = (i: PerformanceInput, id: string) => computePerformance(i).find((k) => k.id === id)!;

describe('KPIs: missing is never zero; channels are independent', () => {
  it('import without export: export is unavailable and self-consumption / savings are not invented', () => {
    const intervals = Array.from({ length: 96 }, (_, k) => iv(k, { gen: 1, imp: 0.5 }));
    const i = { ...base, intervals };
    expect(kpi(i, 'grid_import')).toMatchObject({ value: 48, provenance: 'measured' });
    expect(kpi(i, 'grid_export')).toMatchObject({ value: null, provenance: 'unavailable' });
    expect(kpi(i, 'self_consumption').value).toBeNull();
    expect(kpi(i, 'estimated_savings').value).toBeNull();
  });
  it('a gap in one channel does not hide the others, and partial coverage is stated', () => {
    const intervals = Array.from({ length: 96 }, (_, k) => iv(k, { gen: k < 48 ? 1 : null, cons: 2 }));
    const i = { ...base, intervals };
    expect(kpi(i, 'peak_demand').value).toBe(8); // consumption counted even where generation is absent
    const g = kpi(i, 'generation');
    expect(g.value).toBe(48);
    expect(g.note).toMatch(/covers 50 %/);
    expect(kpi(i, 'data_completeness').value).toBe(100);
  });
  it('self-consumption uses only paired intervals and needs them to cover the generation', () => {
    const half = Array.from({ length: 96 }, (_, k) => iv(k, { gen: 1, exp: k < 40 ? 0.25 : null }));
    expect(kpi({ ...base, intervals: half }, 'self_consumption').value).toBeNull();
    const full = Array.from({ length: 96 }, (_, k) => iv(k, { gen: 1, exp: 0.25 }));
    expect(kpi({ ...base, intervals: full }, 'self_consumption').value).toBe(75);
  });
  it('provenance is the weakest input: hourly-split (calculated) or imported (reported) data is never "measured"', () => {
    const mixed = [...Array.from({ length: 48 }, (_, k) => iv(k, { gen: 1, source: 'measured' as const })), ...Array.from({ length: 48 }, (_, k) => iv(48 + k, { gen: 1, source: 'calculated' as const }))];
    expect(kpi({ ...base, intervals: mixed }, 'generation').provenance).toBe('calculated');
    const reported = Array.from({ length: 96 }, (_, k) => iv(k, { gen: 1, source: 'reported' as const }));
    expect(kpi({ ...base, intervals: reported }, 'generation').provenance).toBe('reported');
    const hourlyCons = Array.from({ length: 96 }, (_, k) => iv(k, { cons: 1, source: 'calculated' as const }));
    expect(kpi({ ...base, intervals: hourlyCons }, 'peak_demand').note).toMatch(/true 15-minute peak may be higher/);
  });
  it('daylight uses the site time zone, not a fixed offset', () => {
    expect(localHour(Date.parse('2026-07-01T12:00:00Z'), 'Europe/London')).toBe(13); // BST
    expect(localHour(Date.parse('2026-12-01T12:00:00Z'), 'America/Grenada')).toBe(8);
    expect(zoneOffsetHours('America/Grenada')).toBe(-4);
    expect(zoneOffsetHours('Asia/Kolkata')).toBe(5.5);
    // Generation at 03:00 Grenada time is night-time: it must not count as daylight availability.
    const night = [iv(-12, { gen: 0 })];
    expect(kpi({ ...base, intervals: night }, 'plant_availability').value).toBeNull();
  });
});

describe('Phase 6.5: availability is never computed from missing telemetry', () => {
  // T is 06:00 Grenada; intervals 0..47 are 06:00–18:00 local (daylight).
  it('plant availability needs reporting for nearly all daylight intervals; half a day of data is not "100 %"', () => {
    const half = Array.from({ length: 24 }, (_, k) => iv(k, { gen: 1 }));                      // 06:00–12:00 only, all producing
    const a = kpi({ ...base, intervals: half }, 'plant_availability');
    expect(a.value).toBeNull();
    expect(a.note).toMatch(/needs reporting for at least 95 % of daylight intervals/);
    const full = Array.from({ length: 48 }, (_, k) => iv(k, { gen: k < 12 ? 0 : 1 }));          // reported all day; zero for 3 h
    expect(kpi({ ...base, intervals: full }, 'plant_availability').value).toBe(75);
  });
  it('inverter availability is not "100 %" when the inverters sent no data: alarms alone cannot show availability', () => {
    const none = kpi({ ...base, inverterCount: 4, intervals: [] }, 'inverter_availability');
    expect(none.value).toBeNull();
    expect(none.note).toMatch(/no telemetry/);
    const partial = kpi({ ...base, inverterCount: 4, intervals: Array.from({ length: 10 }, (_, k) => iv(k, { gen: 1 })) }, 'inverter_availability');
    expect(partial.value).toBeNull();
    const full = kpi({ ...base, inverterCount: 4, intervals: Array.from({ length: 48 }, (_, k) => iv(k, { gen: 1 })) }, 'inverter_availability');
    expect(full.value).toBe(100);
  });
});

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const post = async (site: string, csv: string, q = '') => {
  const t = await h.token(U.energyMgr);
  const r = await fetchApp(`/v1/energy/sites/${site}/import${q}`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'text/csv' }, body: csv });
  return { status: r.status, json: (await r.json()) as any };
};
const row = async (site: string, at: string) => (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM energy_intervals WHERE energy_site_id=$1 AND interval_start=$2', [site, at]))).rows[0];

describe('precedence rule (SQL and TypeScript agree)', () => {
  it('ranks every combination identically', async () => {
    for (const source of ['measured', 'reported', 'calculated', 'estimated']) for (const quality of ['good', 'suspect', 'missing', 'simulated']) for (const provider of ['csv_import', 'manual', 'huawei.fusionsolar']) {
      const r = (await h.deps.db.sys((q) => q.query<any>('SELECT tropos_interval_rank($1,$2,$3) AS r', [source, quality, provider]))).rows[0];
      expect(Number(r.r), `${source}/${quality}/${provider}`).toBe(intervalRank(source, quality, provider));
    }
  });
});

describe('CSV import never displaces better data', () => {
  const site = 'esite_harbour_cold';
  const at = '2026-11-15T14:00:00.000Z'; // 10:00 Grenada
  it('vendor-reported intervals are kept; the import reports them', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET source='reported', quality='good', provider='huawei.fusionsolar', generation_kwh=7.5 WHERE energy_site_id=$1 AND interval_start=$2`, [site, at]));
    const r = await post(site, 'timestamp,generation_kwh\n2026-11-15 10:00,1.0\n');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ written: 0, corrected: 0, keptMeasured: 1 });
    expect(Number((await row(site, at)).generation_kwh)).toBe(7.5);
  });
  it('mixed sources coexist per channel: imported consumption fills a vendor-reported row without touching generation (migration 0024)', async () => {
    const at3 = '2026-11-15T16:00:00.000Z'; // 12:00 Grenada
    await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET source='reported', quality='good', provider='huawei.fusionsolar', generation_kwh=6.25, consumption_kwh=NULL, channel_provenance='{}' WHERE energy_site_id=$1 AND interval_start=$2`, [site, at3]));
    const r = await post(site, 'timestamp,generation_kwh,consumption_kwh\n2026-11-15 12:00,1.0,3.5\n');
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ written: 0, keptMeasured: 1, mergedChannels: 1 });
    const x = await row(site, at3);
    expect(Number(x.generation_kwh)).toBe(6.25); // vendor value kept
    expect(Number(x.consumption_kwh)).toBe(3.5); // imported channel filled
    expect(x).toMatchObject({ source: 'reported', provider: 'huawei.fusionsolar' });
    expect(x.channel_provenance.consumption).toMatchObject({ provider: 'csv_import' });
    // The export shows the per-channel provenance next to the row's own.
    const csv = await h.req('GET', `/v1/energy/sites/${site}/intervals.csv?from=2026-11-15&to=2026-11-16`, { as: U.energyMgr });
    expect(csv.json ?? '').toMatch(/2026-11-15T16:00:00\.000Z,6\.25,3\.5,.*,reported,good,huawei\.fusionsolar,consumption=\w+\/\w+\/csv_import/);
  });

  it('simulated intervals are replaced; a partial file keeps earlier imported channels and clears simulated ones', async () => {
    const at2 = '2026-11-15T15:00:00.000Z';
    const before = await row(site, at2);
    expect(before.quality).toBe('simulated');
    expect((await post(site, 'timestamp,generation_kwh,consumption_kwh\n2026-11-15 11:00,2.0,3.0\n')).json).toMatchObject({ corrected: 1 });
    expect((await post(site, 'timestamp,consumption_kwh\n2026-11-15 11:00,4.0\n')).json).toMatchObject({ corrected: 1 });
    const after = await row(site, at2);
    expect([Number(after.generation_kwh), Number(after.consumption_kwh), after.provider, after.source]).toEqual([2, 4, 'csv_import', 'reported']);
    // A simulated row's other channels are not carried into imported data.
    const at3 = '2026-11-15T15:15:00.000Z';
    expect((await row(site, at3)).grid_export_kwh).not.toBeNull();
    await post(site, 'timestamp,generation_kwh\n2026-11-15 11:15,1.5\n');
    expect((await row(site, at3)).grid_export_kwh).toBeNull();
  });
  it('hourly (calculated) data does not overwrite 15-minute imported data', async () => {
    const r = await post(site, 'timestamp,generation_kwh\n2026-11-15 11:00,40\n', '?interval=60');
    expect(r.json.keptMeasured).toBeGreaterThanOrEqual(2); // 11:00 and 11:15 were imported at 15-minute resolution
    expect(Number((await row(site, '2026-11-15T15:00:00.000Z')).generation_kwh)).toBe(2);
  });
  it('the simulator never overwrites real data', async () => {
    const t = await h.token(U.energyMgr);
    const r = await fetchApp('/v1/integrations/sma.ennexos/simulate', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ energySiteId: site, date: '2026-11-15' }) });
    expect(r.status).toBe(201);
    expect(Number((await row(site, '2026-11-15T15:00:00.000Z')).generation_kwh)).toBe(2);
    expect(Number((await row(site, at)).generation_kwh)).toBe(7.5);
  });
  it('the import is bound to the checked file, settings and site', async () => {
    const csv = 'timestamp,generation_kwh\n2026-11-16 10:00,1.0\n';
    const dry = await post(site, csv, '?dryRun=1');
    const tok = dry.json.validationToken as string;
    expect(tok).toMatch(/^[a-f0-9]{64}$/);
    expect(dry.json.report.columns).toEqual(['generation']);
    expect((await post(site, csv, `?interval=60&confirm=${tok}`)).status).toBe(409);
    expect((await post(site, csv.replace('1.0', '1.1'), `?confirm=${tok}`)).status).toBe(409);
    expect((await post(site, csv, `?confirm=${tok}`)).status).toBe(200);
  });
  it('a realistic year of 15-minute data imports within bounds', async () => {
    const lines = ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh'];
    const t0 = Date.parse('2025-01-01T04:00:00Z');
    for (let k = 0; k < 35_040; k++) lines.push(`${new Date(t0 + k * 900_000).toISOString().replace('.000Z', 'Z')},1.25,2.5,1.5,0.25`);
    const csv = lines.join('\n') + '\n';
    expect(csv.length).toBeLessThan(4_000_000);
    const started = Date.now();
    const r = await post('esite_harbour_cold', csv);
    expect(r.status).toBe(200);
    expect(r.json.written + r.json.corrected).toBe(35_040);
    expect(Date.now() - started).toBeLessThan(60_000);
  }, 90_000);
});

describe('raw payload de-duplication is per source and site', () => {
  it('identical bytes for two different customers\' plants are both stored', async () => {
    const ins = (site: string, tenant: string) => h.deps.db.sys((q) => q.query(`INSERT INTO telemetry_raw (tenant_id,adapter,source_ref,energy_site_id,payload,sha256) VALUES ($1,'huawei.fusionsolar',$2,$3,'{}','${'e'.repeat(64)}') ON CONFLICT DO NOTHING RETURNING id`, [tenant, `PLANT-${site}`, site]));
    expect((await ins('esite_harbour_cold', 'ten_harbour')).rows).toHaveLength(1);
    expect((await ins('esite_coral_resort', 'ten_coral')).rows).toHaveLength(1);
    expect((await ins('esite_coral_resort', 'ten_coral')).rows).toHaveLength(0); // a true duplicate is still ignored
  });
});

describe('dashboard summary: no invented values, real provenance, planned sites stay empty', () => {
  it('import-only metering gives no export, no self-consumption and no savings; imported data is "reported"', async () => {
    const t = await h.token(U.energyMgr);
    const req = (m: string, p: string, body?: unknown) => fetchApp(p, { method: m, headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    expect((await req('POST', '/v1/energy/sites', { tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id: 'esite_integrity_a', name: 'Integrity test roof (fictional)', segment: 'industrial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 })).status).toBe(201);
    expect((await req('POST', '/v1/energy/sites/esite_integrity_a/legacy-commissioning', { inServiceOn: '2026-01-01', statement: 'SYNTHETIC roof in service before onboarding (C.9.5 F1 legacy attestation).' })).status).toBe(201);
    await confirmLegacyForTest(h, 'esite_integrity_a');
    const lines = ['timestamp,generation_kwh,grid_import_kwh'];
    for (let k = 0; k < 96; k++) lines.push(`${new Date(Date.parse('2026-11-12T04:00:00Z') + k * 900_000).toISOString()},0.5,0.25`);
    expect((await post('esite_integrity_a', lines.join('\n') + '\n')).status).toBe(200);
    const s: any = await (await req('GET', '/v1/energy/sites/esite_integrity_a?from=2026-11-12&to=2026-11-14')).json();
    expect(s).toMatchObject({ generationKwh: 48, gridImportKwh: 24, gridExportKwh: null, consumptionKwh: null, selfConsumption: null, selfSufficiency: null, estimatedSavings: null, timezone: 'America/Grenada' });
    expect(s.provenance).toEqual({ generation: 'reported', consumption: 'unavailable', gridImport: 'reported', gridExport: 'unavailable' });
    const perf: any = await (await req('GET', '/v1/energy/sites/esite_integrity_a/performance?from=2026-11-12&to=2026-11-14')).json();
    const k = (id: string) => perf.kpis.find((x: any) => x.id === id);
    expect(k('generation')).toMatchObject({ value: 48, provenance: 'reported' });
    expect(k('grid_export')).toMatchObject({ value: null, provenance: 'unavailable' });
    expect(k('self_consumption').value).toBeNull();
    const csv = await (await req('GET', '/v1/energy/sites/esite_integrity_a/report?from=2026-11-12&to=2026-11-14&format=csv')).text();
    expect(csv).toMatch(/grid_export_kwh,\r?\n|grid_export_kwh,$/m);
    expect(csv).not.toMatch(/grid_export_kwh,0\.000/);
  });
  it('totals built on synthetic (simulated) intervals are labelled simulated, never measured', async () => {
    const t = await h.token(U.energyMgr);
    const s: any = await (await fetchApp('/v1/energy/sites/esite_coral_resort', { headers: { authorization: `Bearer ${t}` } })).json();
    expect(s.provenance.generation).toBe('simulated');
  });
  it('a planned facility shows no performance at all', async () => {
    const t = await h.token(U.energyMgr);
    const list: any = await (await fetchApp('/v1/energy/sites', { headers: { authorization: `Bearer ${t}` } })).json();
    const planned = list.data.find((x: any) => x.lifecycle === 'planned');
    expect(planned).toBeTruthy();
    expect(planned).toMatchObject({ generationKwh: null, selfConsumption: null, estimatedSavings: null });
    const perf: any = await (await fetchApp(`/v1/energy/sites/${planned.id}/performance`, { headers: { authorization: `Bearer ${t}` } })).json();
    expect(perf.kpis).toEqual([]);
  });
});
