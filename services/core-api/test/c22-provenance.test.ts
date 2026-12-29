// Phase C.2.2C, DATA-01: the synthetic seeded site produced a "synthetic" data basis with a Generation KPI labelled
// "measured". One authoritative classification now flows to the API, the HTML report and the CSV: any simulated
// input makes the dependent indicator "simulated". Unit cases cover mixed, estimated, channel-level and missing data.
import { computePerformance } from '@tropos/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { intervalProvenance } from '../src/modules/energy-services';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const PERIOD = 'from=2026-11-20&to=2026-12-06';

describe('C.2.2C DATA-01: synthetic inputs are never labelled measured', () => {
  it('REPRODUCED and fixed: the API — synthetic basis, every dependent KPI simulated, no KPI "measured"', async () => {
    const r = await h.req('GET', `/v1/energy/sites/esite_coral_resort/performance?${PERIOD}`, { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json.dataBasis).toBe('synthetic');
    const gen = r.json.kpis.find((k: any) => k.id === 'generation');
    expect(gen.value).not.toBeNull();
    expect(gen.provenance).toBe('simulated'); // before the fix: 'measured'
    expect(r.json.kpis.filter((k: any) => k.value != null && k.provenance === 'measured').map((k: any) => k.id)).toEqual([]);
  });

  it('the HTML report and the CSV carry the same classification as the API', async () => {
    const html = await h.req('GET', `/v1/energy/sites/esite_coral_resort/report?${PERIOD}&format=html`, { as: U.energyMgr });
    expect(html.status).toBe(200);
    const genRow = String(html.json).match(/<tr>(?:(?!<\/tr>).)*?>Generation<(?:(?!<\/tr>).)*<\/tr>/s)?.[0] ?? '';
    expect(genRow).toMatch(/Simulated/);
    expect(genRow).not.toMatch(/>Measured</);
    const csv = await h.req('GET', `/v1/energy/sites/esite_coral_resort/report?${PERIOD}&format=csv`, { as: U.energyMgr });
    const lines = String(csv.json).split(/\r?\n/);
    expect(lines.find((l) => /^"?generation"?,/.test(l))).toMatch(/simulated/);
    expect(lines.find((l) => /^"?generation_provenance"?,/.test(l))).toMatch(/simulated/);
    expect(lines.filter((l) => /,"?measured"?(,|$)/.test(l))).toEqual([]);
  });

  it('interval classification: weakest of source, quality and channel overrides; simulated is weakest of all', () => {
    expect(intervalProvenance({ source: 'measured', quality: 'good' })).toBe('measured');
    expect(intervalProvenance({ source: 'measured', quality: 'simulated' })).toBe('simulated');
    expect(intervalProvenance({ source: 'reported', quality: 'good' })).toBe('reported');
    expect(intervalProvenance({ source: 'measured', quality: 'good', channel_provenance: { generation: { source: 'estimated' } } })).toBe('estimated');
    expect(intervalProvenance({ source: 'estimated', quality: 'good', channel_provenance: { consumption: { quality: 'simulated' } } })).toBe('simulated');
  });

  it('calculator: mixed inputs take the weakest class; missing data is unavailable (null), never zero', () => {
    const t0 = Date.parse('2099-01-01T12:00:00Z');
    const iv = (i: number, source: 'measured' | 'estimated' | 'simulated', gen: number | null = 1) =>
      ({ t: t0 + i * 900_000, gen, cons: null, imp: null, exp: null, bch: null, bdis: null, poa: null, missing: gen === null, source });
    const base = { dcKwp: 10, days: 1, refYieldPerDay: 4, timeZone: 'UTC', inverterCount: 0, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarms: [], tariffs: { importMinorPerKwh: null, exportMinorPerKwh: null, confirmed: false }, emissionFactorKgPerKwh: null, periodEnd: t0 + 86_400_000 };
    const gen = (rows: ReturnType<typeof iv>[]) => computePerformance({ ...base, intervals: rows }).find((k) => k.id === 'generation')!;
    expect(gen([iv(0, 'measured'), iv(1, 'measured')]).provenance).toBe('measured');
    expect(gen([iv(0, 'measured'), iv(1, 'estimated')]).provenance).toBe('estimated');
    expect(gen([iv(0, 'measured'), iv(1, 'simulated')]).provenance).toBe('simulated');
    const none = gen([iv(0, 'measured', null)]);
    expect(none.value).toBeNull();
  });
});
