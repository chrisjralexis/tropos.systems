// Stage 5, regression of the energy figures: one invented day at a time, worked out by hand, on every surface. By an AI tester; no approval by an engineer.
// 10 kWp, 4.0 kWh/kWp/day, EC$ 1.00 and 0.40. A quarter hour of sun: 1.0 generated, 0.5 used, 0.5 sold. At night 0.25 used and bought.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, isSun, NIGHT, span, std, SUN, text, U, type Any, type Bench, type Figures, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31';
const A01: Figures = { generation: 48, consumption: 36, imp: 12, exp: 24, yield: 4.8, expected: 40, selfConsumption: 50, solarShare: 100 * 24 / 36, savings: 33.6, pr: null, co2: 48 * 0.634, received: 100, availability: 100, inverters: null, losses: 0, deviation: 20 };
const day = async (f: (k: number) => Row | null, want: Figures, o: { cols?: number; battery?: number } = {}) => { const id = await b.site({ battery: o.battery }); await b.bring(id, file([D], f, o.cols ?? 4)); return { id, ...(await everywhere(b, id, D, E, want, { issue: true })) }; };
const hourOf = (r: { hour: Any }, h: number) => r.hour.series.find((x: Any) => Number(x.t.slice(11, 13)) === h);
const noon = (from: number, to: number, r: Row | null) => (k: number) => (k >= from && k < to ? r : std(k));

describe('generation', () => {
  it('A01 a complete day', async () => {
    const r = await day(std, A01); expect(r.bad).toEqual([]); expect(r.compared).toBeGreaterThan(100); expect(r.day.series[0].complete).toBe(true); expect(r.p.k.peak_demand.value).toBe(2);
    expect(r.p.k.generation.provenance).toBe('reported'); expect(r.day.provenance.generation).toBe('reported'); expect(r.p.j.dataBasis).toBe('reported'); expect(r.p.k.expected_generation.provenance).toBe('estimated'); expect(r.p.k.avoided_emissions.provenance).toBe('estimated'); expect(r.p.k.performance_ratio.provenance).toBe('unavailable');
  });
  it('A01p with irradiation: 4.8 / 7.2 = 66.67 %, from a file and so not measured', async () => {
    const r = await day((k) => [...std(k), null, null, isSun(k) ? 0.15 : 0], { ...A01, pr: 100 * 4.8 / 7.2 }, { cols: 7 }); expect(r.bad).toEqual([]); expect(r.p.k.performance_ratio.provenance).not.toBe('measured');
  });
  it('A02 two hours missing by day: 40 kWh and said to be incomplete, the hours are gaps and not 0', async () => {
    const r = await day(noon(40, 48, null), { generation: 40, consumption: 32, imp: 12, exp: 20, expected: 40 * 40 / 48, selfConsumption: null, received: 100 * 88 / 96, availability: null, deviation: 20, losses: 0 });
    expect(r.bad).toEqual([]); expect(hourOf(r, 10)?.generationKwh ?? null).toBeNull(); expect(hourOf(r, 11)?.generationKwh ?? null).toBeNull(); expect(r.day.series[0].complete).toBe(false); expect(r.month.series[0].complete).toBe(false);
    if (r.p.k.estimated_savings.value != null) { expect(r.p.k.estimated_savings.value).toBe(2800); expect(r.p.k.estimated_savings.partial).toBe(true); expect(r.day.partialFigures).toContain('estimatedSavings'); }
    expect(r.p.k.generation.note, 'the sum of 88 of 96 readings is said to be one').toMatch(/92 %|incomplete|missing/);
    for (const doc of [r.html, r.issued!.html]) expect(text(doc)).toMatch(/incomplete|missing/i); expect(r.csv).toMatch(/2026-10-30,40\.000,32\.000,no/); expect(r.issued!.csv).toMatch(/2026-10-30,40\.000,32\.000,no/);
  });
  it('A03 four hours missing at night: nothing is lost of the sun; what was used at night is incomplete', async () => {
    const r = await day(noon(0, 16, null), { ...A01, consumption: 32, imp: 8, received: 100 * 80 / 96, solarShare: null }); expect(r.bad).toEqual([]); expect(r.day.daylightCompleteness).toBe(1); expect(r.day.series[0].complete).toBe(false); expect(r.p.k.grid_import.note).toMatch(/83 %|incomplete|missing/);
  });
  it('A03b a portal without readings at night', async () => {
    const r = await day((k) => (isSun(k) ? SUN : null), { ...A01, consumption: 24, imp: 0, received: 50, solarShare: null }); expect(r.bad).toEqual([]); expect(text(r.html)).toMatch(/none at night|no readings at night|at night/i);
  });
  it('A04 no generation for two hours at noon is 0, not a gap', async () => {
    const r = await day(noon(48, 56, [0, 0.5, 0.5, 0]), { ...A01, generation: 40, imp: 16, exp: 20, yield: 4, savings: 28, solarShare: 100 * 20 / 36, co2: 40 * 0.634, availability: 100 * 40 / 48, deviation: 0 });
    expect(r.bad).toEqual([]); expect(hourOf(r, 12).generationKwh).toBe(0); expect(hourOf(r, 13).generationKwh).toBe(0); expect(r.day.series[0].complete).toBe(true); expect(r.p.k.estimated_savings.partial).toBeUndefined(); expect(r.iv.filter((x) => x.generation_kwh === '')).toHaveLength(0);
  });
  it('A04b a day without any generation: 0 kWh, 40 kWh below the expectation, savings EC$ 0.00 because everything was bought', async () => {
    const r = await day((k) => (isSun(k) ? [0, 0.5, 0.5, 0] : NIGHT), { generation: 0, consumption: 36, imp: 36, exp: 0, yield: 0, expected: 40, selfConsumption: null, savings: 0, co2: 0, received: 100, availability: 0, losses: 40, deviation: -100 }); expect(r.bad).toEqual([]);
  });
  it('A05 a facility without any reading: every figure unknown, none 0', async () => {
    const id = await b.site(), r = await everywhere(b, id, D, E, { generation: null, consumption: null, imp: null, exp: null, yield: null, selfConsumption: null, savings: null, solarShare: null, pr: null, co2: null, availability: null, losses: null, deviation: null }); expect(r.bad).toEqual([]);
  });
});

describe('battery', () => {
  const F1 = (sun: Row) => (k: number): Row => (k < 20 ? [0, 0.25, 1.25, 0, 1, 0] : isSun(k) ? [...sun, 0, 0] : k >= 72 && k < 88 ? [0, 0.25, 0, 0.75, 0, 1] : [0, 0.25, 0.25, 0, 0, 0]);
  it('F01 charged by the grid at night, sold in the evening: the sun is used to 100 %', async () => {
    const r = await day(F1([1, 1, 0, 0]), { ...A01, consumption: 60, imp: 28, exp: 12, selfConsumption: 100, savings: 48, solarShare: 80, bill: 36.8 }, { cols: 6, battery: 40 }); expect(r.bad).toEqual([]); expect(r.p.k.battery_round_trip.value).toBeNull(); expect(r.p.k.battery_cycles.value).toBeCloseTo(0.4, 2);
  });
  it('F02 charged by the sun, used in the evening: withheld with the reason; the change of the bill is known', async () => {
    const r = await day((k) => (k >= 40 && k < 56 ? [1, 0.5, 0, 0, 0.5, 0] : isSun(k) ? [1, 0.5, 0, 0.5, 0, 0] : k >= 72 && k < 86 ? [0, 0.5, 0, 0, 0, 0.5] : [0, 0.5, 0.5, 0, 0, 0]), { ...A01, consumption: 48, imp: 17, exp: 16, selfConsumption: null, savings: null, solarShare: null, bill: 37.4 }, { cols: 6, battery: 40 });
    expect(r.bad).toEqual([]); expect(r.p.k.self_consumption.reason).toBe('solar_in_battery'); expect(r.p.k.self_consumption.note).toMatch(/battery/i); expect(r.day.figureNotes.selfConsumption).toMatch(/battery/i); expect(text(r.issued!.html)).toMatch(/Self-consumption — Not available Not shown: [^.]*battery/i);
  });
  it('F03 the battery sells at another hour than the sun: only the export of the sun counts, 50 % and not 25 %', async () => {
    const r = await day(F1([1, 0.5, 0, 0.5]), { ...A01, imp: 28, exp: 36, bill: 22.4 }, { cols: 6, battery: 40 }); expect(r.bad).toEqual([]);
  });
});

describe('a meter that was not read', () => {
  // Without a battery the share of the consumption that the sun supplied is (consumption − import) ÷ consumption = 24/36, whether the export was read or not.
  it('G01 the export missing for a sixth of the sun: withheld; the 20 kWh that are known are said to be a part', async () => {
    const r = await day(noon(40, 48, [1, 0.5, 0, null]), { ...A01, exp: 20, selfConsumption: null, savings: null }); expect(r.bad).toEqual([]); expect(r.day.series[0].complete).toBe(false);
    expect(r.p.k.grid_export.note, 'performance JSON').toMatch(/92 %|incomplete|missing/); expect(r.day.solarEvidence.readings.gridExport).toBe(88); expect(text(r.issued!.html)).toMatch(/Grid export 88 96 9[12](\.\d)?%/); expect(r.p.k.self_consumption.note).toMatch(/grid export was read for 83\.3 %/); expect(r.iv.filter((x) => x.grid_export_kwh === '')).toHaveLength(8);
  });
  it('G02 the export missing for one quarter hour of 48: shown over the other 47, not as if nothing had been sold', async () => {
    const r = await day(noon(40, 41, [1, 0.5, 0, null]), { ...A01, exp: 23.5, savings: 32.9 }); expect(r.bad).toEqual([]);
  });
  it('G03 the consumption missing for two hours: its share is withheld, the rest stands', async () => {
    const r = await day(noon(40, 48, [1, null, 0, 0.5]), { ...A01, consumption: 32, solarShare: null }); expect(r.bad).toEqual([]); expect(r.day.series[0].complete).toBe(false); expect(r.p.k.peak_demand.value).toBe(2);
  });
  it('G04 no export meter: "—", never 0', async () => {
    const r = await day((k) => std(k).slice(0, 3), { ...A01, exp: null, selfConsumption: null, savings: null }, { cols: 3 }); expect(r.bad).toEqual([]); expect(r.day.provenance.gridExport).toBe('unavailable');
  });
});

describe('several inverters, and their faults', () => {
  const at = (d: string, h: number) => new Date(Date.parse(`${d}T04:00:00Z`) + h * 3_600_000).toISOString();
  it('D01 three inverters: the facility is not counted three times, and nobody knows of faults', async () => {
    const id = await b.site(); for (let i = 0; i < 3; i++) await b.device(id, { installedOn: '2024-01-01' }); await b.bring(id, file([D])); const r = await everywhere(b, id, D, E, A01, { issue: true }); expect(r.bad).toEqual([]); expect(r.p.k.inverter_availability.note).toBeTruthy(); expect(r.p.k.fault_history.value).toBeNull();
  });
  it('D02 alarms of one inverter that overlap are one stop: 75 %, not 70.8 %', async () => {
    const id = await b.site({ synthetic: true }), [one, two] = [await b.device(id, { installedOn: '2024-01-01' }), await b.device(id, { installedOn: '2024-01-01' })]; await b.bring(id, file([D]));
    await b.alarm(id, one!, 'major', at(D, 9), at(D, 12)); await b.alarm(id, one!, 'critical', at(D, 11), at(D, 13)); await b.alarm(id, two!, 'major', at(D, 12), at(D, 14)); await b.alarm(id, two!, 'minor', at(D, 7), at(D, 8));
    const r = await everywhere(b, id, D, E, { ...A01, inverters: 75 }); expect(r.bad).toEqual([]); expect(r.p.k.fault_history.value).toBe(4); expect(r.p.k.fault_history.note ?? '').toMatch(/2(\.0)? h/);
  });
  it('D03 a fault from 16:00 to 08:00: only the hours of daylight count, 91.67 %', async () => {
    const id = await b.site({ synthetic: true }), one = await b.device(id, { installedOn: '2024-01-01' }); await b.device(id, { installedOn: '2024-01-01' }); await b.bring(id, file(['2026-10-29', D])); await b.alarm(id, one, 'major', at('2026-10-29', 16), at(D, 8));
    const r = await everywhere(b, id, '2026-10-29', E, { generation: 96, savings: 67.2, expected: 80, inverters: 100 * (1 - 4 / 48) }); expect(r.bad).toEqual([]);
  });
  it('D04 an inverter replaced on the 15th: the fault of the old one stays in October', async () => {
    const id = await b.site({ synthetic: true }), old = await b.device(id, { installedOn: '2024-01-01' }); await b.bring(id, file(span('2026-10-01', '2026-11-01'))); await b.alarm(id, old, 'critical', at('2026-10-10', 6), at('2026-10-10', 18));
    b.clock('2026-10-15T15:00:00Z'); await b.device(id, { installedOn: '2026-10-15' }); b.must(await b.h.req('POST', `/v1/energy/devices/${old}/update`, { as: U.energyMgr, body: { status: 'decommissioned' } })); b.clock('2026-11-20T15:00:00Z');
    const { k } = await b.perf(id, '2026-10-01', '2026-11-01'), v = k.inverter_availability.value; expect([96.8, 96.77, 96.88, 96.9].some((x) => Math.abs(v - x) < 0.06), `${v} %: by hand 96.77 or 96.88`).toBe(true);
  });
});
