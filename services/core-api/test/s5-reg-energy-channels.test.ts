// Stage 5, regression of the energy figures: irradiation, a battery over a week, days outside the service, marks of single channels. Worked out by hand before.
// By an AI tester, no approval by an engineer. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, HEADS, hhmm, isSun, NIGHT, span, std, SUN, text, U, type Any, type Bench, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31', WEEK = span('2026-10-01', '2026-10-08'), W = ['2026-10-01', '2026-10-08'] as const;
const poa = (k: number): Row => [...std(k), null, null, isSun(k) ? 0.15 : 0], gone = (k: number) => k >= 40 && k < 48;
const grid = (sun: Row) => (k: number): Row => (k < 20 ? [0, 0.25, 1.25, 0, 1, 0] : isSun(k) ? [...sun, 0, 0] : k >= 72 && k < 88 ? [0, 0.25, 0, 0.75, 0, 1] : [0, 0.25, 0.25, 0, 0, 0]);
const F01 = grid([1, 1, 0, 0]), F03 = grid([1, 0.5, 0, 0.5]);

describe('performance ratio', () => {
  for (const [name, f, never] of [['P1 generation missing for two hours', (k: number) => (gone(k) ? [null, 0.5, 0, 0.5, null, null, 0.15] : poa(k)), 55.56], ['P2 irradiation missing for two hours', (k: number) => (gone(k) ? [...std(k), null, null, null] : poa(k)), 80], ['P3 irradiation blank at night', (k: number) => (isSun(k) ? poa(k) : [...std(k), null, null, null]), 0]] as [string, (k: number) => Row, number][])
    it(`${name}: 66.67 % or withheld, the same everywhere, never ${never} %`, async () => {
      const id = await b.site(); await b.bring(id, file([D], f, 7)); const v = (await b.perf(id, D, E)).k.performance_ratio.value; expect(v == null || Math.abs(v - 66.67) < 0.02, `${v} %`).toBe(true); const e = await everywhere(b, id, D, E, { pr: v == null ? null : 200 / 3 }); expect(e.bad).toEqual([]);
    });
  it('P4 irradiation 0 all day: no ratio, and not "infinite"', async () => { const id = await b.site(); await b.bring(id, file([D], (k) => [...std(k), null, null, 0], 7)); const e = await everywhere(b, id, D, E, { pr: null, generation: 48 }); expect(e.bad).toEqual([]); });
});

describe('a battery over a week', () => {
  const BA1 = { generation: 336, consumption: 420, imp: 196, exp: 84, selfConsumption: 100, solarShare: 80, savings: 336, bill: 257.6, expected: 280 };
  it('BA1 140 in, 112 out: 80 %, 2.8 cycles, EC$ 257.60 less on the bill', async () => {
    const id = await b.site({ battery: 40 }); await b.bring(id, file(WEEK, F01, 6)); const e = await everywhere(b, id, ...W, BA1, { issue: true }); expect(e.bad).toEqual([]); expect(e.p.k.battery_round_trip.value).toBeCloseTo(80, 1); expect(e.p.k.battery_cycles.value).toBeCloseTo(2.8, 2);
  });
  it('BA2 the discharge was not read on two of the days: no efficiency, never 57 %', async () => { const id = await b.site({ battery: 40 }); await b.bring(id, file(WEEK, (k, d) => (d > '2026-10-05' ? F01(k).slice(0, 5) : F01(k)), 6)); expect((await b.perf(id, ...W)).k.battery_round_trip).toMatchObject({ value: null, provenance: 'unavailable' }); });
  it('BA3 a battery that comes on 4 October: each day by its own rule', async () => {
    const id = await b.site(); await b.device(id, { kind: 'battery', capacityKwh: 40, installedOn: '2026-10-04' }); await b.bring(id, file(WEEK, (k, d) => (d < '2026-10-04' ? std(k) : F03(k)), 6)); const e = await everywhere(b, id, ...W, { generation: 336, consumption: 252, imp: 148, exp: 216, selfConsumption: 50, solarShare: 200 / 3, savings: 235.2, bill: 190.4 }, { issue: true }); expect(e.bad).toEqual([]);
  });
  it('BA4 a battery exchanged on 4 October: money and shares as before', async () => {
    const id = await b.site(), old = await b.device(id, { kind: 'battery', capacityKwh: 40, installedOn: '2024-01-01' }); b.clock('2026-10-04T15:00:00Z'); await b.device(id, { kind: 'battery', capacityKwh: 20, installedOn: '2026-10-04' }); b.must(await b.h.req('POST', `/v1/energy/devices/${old}/update`, { as: U.energyMgr, body: { status: 'decommissioned' } })); b.clock('2026-11-20T15:00:00Z');
    await b.bring(id, file(WEEK, F01, 6)); const e = await everywhere(b, id, ...W, BA1); expect(e.bad).toEqual([]); const c = e.p.k.battery_cycles.value; expect(Math.abs(c - 4.4) < 0.01 || Math.abs(c - 3.92) < 0.05, `${c} cycles`).toBe(true);
  });
});

describe('days outside the service, and nights alone', () => {
  it('E02 readings from before the first day are kept and exported, and in no figure', async () => {
    const id = await b.site({ since: D }); await b.bring(id, file(['2026-10-29', D], (k, d) => (d === D && isSun(k) ? [0.9, 0.5, 0, 0.4] : std(k)))); const e = await everywhere(b, id, '2026-10-29', E, { generation: 43.2, consumption: 36, exp: 19.2, expected: 40, received: 100 }, { skip: ['export of intervals'], issue: true }); expect(e.bad).toEqual([]);
    expect(e.iv).toHaveLength(192); expect(e.iv.filter((x) => x.in_service === 'no')).toHaveLength(96); expect(e.day.outsideService.readings).toBe(96); expect(e.day.series.filter((x: Any) => x.generationKwh != null)).toHaveLength(1);
  });
  it('NT only the night of a past day was read: 0 kWh is not said of the day', async () => {
    const id = await b.site(); await b.bring(id, file([D], (k) => (isSun(k) ? null : NIGHT))); const e = await everywhere(b, id, D, E, { consumption: 12, imp: 12, received: 50, losses: null, deviation: null, selfConsumption: null, availability: null }); expect(e.bad).toEqual([]);
    const k = e.p.k; for (const x of ['generation', 'estimated_savings', 'avoided_emissions', 'specific_yield']) expect(k[x].value == null || /covers|not read|daylight/.test(k[x].note ?? ''), `${x}: ${k[x].value}, "${k[x].note ?? ''}"`).toBe(true); expect(e.day.series[0].complete).toBe(false); expect(e.day.estimatedSavings, 'the page').toBeNull();
  });
});

describe('marks', () => {
  it('MX one simulated reading of 96: the figure is called simulated on every surface', async () => {
    const id = await b.site(); await b.bring(id, file([D])); await b.sql(`UPDATE energy_intervals SET quality='simulated' WHERE energy_site_id=$1 AND interval_start='2026-10-30T16:00:00Z'`, [id]); const e = await everywhere(b, id, D, E, { generation: 48, savings: 33.6 }); expect(e.bad).toEqual([]);
    expect([e.p.k.generation.provenance, e.day.provenance.generation, e.row.provenance.generation, e.p.j.dataBasis, e.p.k.estimated_savings.provenance]).toEqual(['simulated', 'simulated', 'simulated', 'mixed', 'simulated']); expect(e.all.simulated).toBe(true); expect(e.csv).toMatch(/generation,48,kWh,simulated/); expect(text(e.html)).toMatch(/Generation 48 kWh Simulated/); expect(e.iv.filter((x) => x.quality === 'simulated')).toHaveLength(1);
  });
  it('CH a consumption that is estimated does not make the generation an estimate', async () => {
    const id = await b.site(), H = (c: string[]) => ['timestamp', ...c].join(','), rows = (f: (k: number) => string) => Array.from({ length: 96 }, (_, k) => `${D} ${hhmm(k)},${f(k)}`).join('\n') + '\n';
    await b.bring(id, `${H([HEADS[0]!, HEADS[2]!, HEADS[3]!])}\n${rows((k) => { const r = std(k); return [r[0], r[2], r[3]].join(','); })}`); await b.bring(id, `${H([HEADS[1]!, 'estimated'])}\n${rows((k) => `${std(k)[1]},yes`)}`);
    const e = await everywhere(b, id, D, E, { generation: 48, consumption: 36, imp: 12, exp: 24, savings: 33.6, selfConsumption: 50 }, { issue: true }); expect(e.bad).toEqual([]); expect(e.day.provenance).toEqual({ generation: 'reported', consumption: 'estimated', gridImport: 'reported', gridExport: 'reported' }); expect([e.p.k.generation.provenance, e.p.k.grid_export.provenance, e.p.k.peak_demand.provenance]).toEqual(['reported', 'reported', 'estimated']);
    expect(e.iv[48]!.source).toBe('reported'); expect(e.iv[48]!.channel_provenance).toMatch(/consumption.*estimated/); expect(text(e.issued!.html)).toMatch(/Generation 48 kWh Reported/); expect(text(e.issued!.html)).toMatch(/Peak demand \(15-min average\) 2 kW Estimated/);
  });
});

describe('one instant in two ways of writing', () => {
  it('DU twice in one file: refused', async () => { const id = await b.site(), r = await b.send(id, `timestamp,generation_kwh\n${D} 12:00,1\n${D}T16:00:00Z,1\n`); expect(r.status).toBe(422); expect(await b.rows(id)).toHaveLength(0); });
  it('UT a file in UTC says the same as one in local time', async () => {
    const id = await b.site(), t0 = Date.parse(`${D}T04:00:00Z`); await b.bring(id, ['timestamp,' + HEADS.slice(0, 4).join(','), ...Array.from({ length: 96 }, (_, k) => [new Date(t0 + k * 900_000).toISOString().replace('.000', ''), ...std(k)].join(','))].join('\n') + '\n'); const e = await everywhere(b, id, D, E, { generation: 48, consumption: 36, imp: 12, exp: 24, savings: 33.6, expected: 40, availability: 100 }); expect(e.bad).toEqual([]); expect(SUN[0]).toBe(1);
  });
});
