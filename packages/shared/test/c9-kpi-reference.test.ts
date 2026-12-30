// Phase C.9.0.3D: engineering KPIs checked against HAND-CALCULATED reference cases (docs/qa/c9-calculation-verification.md).
// One synthetic 10 kWp site, one local day in America/Grenada (UTC−4, no daylight saving), 96 × 15-minute intervals:
//   daylight 06:00–18:00 local (48 intervals): generation 1.0 kWh, POA 0.15 kWh/m², export 0.5 kWh, import 0
//   night (48 intervals): generation 0, POA 0, export 0, import 0.5 kWh; consumption 0.5 kWh in every interval
// Hand results: generation 48 kWh; specific yield 48/10 = 4.8 kWh/kWp; POA 48 × 0.15 = 7.2 kWh/m²;
//   PR = 4.8 / 7.2 = 66.67 %; self-consumption (48 − 24)/48 = 50 %; expected 10 × 4.0 × 1 = 40 kWh;
//   deviation (48 − 40)/40 = +20 %; losses max(0, 40 − 48) = 0; plant availability 48/48 = 100 %;
//   completeness 96/96 = 100 %; peak demand 0.5 kWh × 4 = 2 kW; avoided CO₂ 48 × 0.8 = 38.4 → 38 kg;
//   savings 24 kWh × 100 + 24 kWh × 50 = 3,600 minor units.
import { describe, expect, it } from 'vitest';
import { computePerformance, type PerformanceInput } from '../src/domain/kpis';
import { solarSums, solarUse, type Quarter } from '../src/domain/solar-use';

const START = Date.UTC(2026, 5, 1, 4, 0); // 2026-06-01 00:00 in Grenada
type Iv = PerformanceInput['intervals'][number];
function day(mut: (iv: Iv, i: number) => Iv = (x) => x, source: Iv['source'] = 'measured'): PerformanceInput {
  const intervals = Array.from({ length: 96 }, (_, i) => {
    const daylight = i >= 24 && i < 72; // local 06:00–18:00
    return mut({ t: START + i * 900_000, gen: daylight ? 1 : 0, cons: 0.5, imp: daylight ? 0 : 0.5, exp: daylight ? 0.5 : 0, bch: null, bdis: null, poa: daylight ? 0.15 : 0, missing: false, source }, i);
  });
  return { dcKwp: 10, days: 1, refYieldPerDay: 4, timeZone: 'America/Grenada', intervals, inverterCount: 1, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarms: [],
    tariffs: { importMinorPerKwh: 100, exportMinorPerKwh: 50, confirmed: true }, emissionFactorKgPerKwh: 0.8, periodEnd: START + 86_400_000 };
}
const kpis = (i: PerformanceInput) => Object.fromEntries(computePerformance(i).map((k) => [k.id, k]));

describe('C.9.0 KPI reference case (hand-calculated)', () => {
  const k = kpis(day());
  it.each([
    ['generation', 48], ['specific_yield', 4.8], ['performance_ratio', 66.67], ['self_consumption', 50], ['expected_generation', 40],
    ['performance_deviation', 20], ['generation_losses', 0], ['plant_availability', 100], ['data_completeness', 100], ['peak_demand', 2],
    ['avoided_emissions', 38], ['estimated_savings', 3600], ['grid_import', 24], ['grid_export', 24],
  ])('%s = %s', (id, v) => { expect(k[id]!.value).toBe(v); });
  it('measured inputs give measured or calculated provenance; models stay estimated', () => {
    expect(k.generation!.provenance).toBe('measured');
    expect(k.performance_ratio!.provenance).toBe('calculated');
    expect(k.expected_generation!.provenance).toBe('estimated');
  });
});

describe('C.9.0 edge cases', () => {
  it('missing measurements are excluded, never zero: availability withheld below 95 % daylight coverage', () => {
    const k = kpis(day((x, i) => (i >= 30 && i < 40 ? { ...x, gen: null } : x))); // 10 daylight intervals without generation
    expect(k.generation!.value).toBe(38);
    expect(k.generation!.note).toMatch(/missing intervals are not counted as zero/);
    expect(k.plant_availability!.value).toBeNull();
    // Expectation only over covered time, counted in daylight since C.10.8A: 38 of 48 intervals. Counted over 24 hours (86 of 96) the same plant
    // fell from +20 % to +6 %, only because ten readings were missing.
    expect(k.expected_generation!.value).toBeCloseTo(10 * 4 * (38 / 48), 1); expect(k.performance_deviation!.value).toBeCloseTo(20, 5);
  });
  it('an interval flagged missing (gap or suspect) is excluded from every channel', () => {
    const k = kpis(day((x, i) => (i === 50 ? { ...x, missing: true } : x)));
    expect(k.generation!.value).toBe(47);
    expect(k.data_completeness!.value).toBe(98.96); // 95/96
  });
  it('KPI-02: a negative reading is excluded like a missing value, never subtracted', () => {
    const k = kpis(day((x, i) => (i === 40 ? { ...x, gen: -5 } : x)));
    expect(k.generation!.value).toBe(47);
  });
  it('PR is withheld unless irradiance was measured for every generation interval (irradiance uncertainty)', () => {
    expect(kpis(day((x, i) => (i === 30 ? { ...x, poa: null } : x))).performance_ratio!.value).toBeNull();
  });
  it('self-consumption is withheld when export is missing for more than 5 % of the solar energy', () => {
    expect(kpis(day((x, i) => (i >= 40 && i < 50 ? { ...x, exp: null } : x))).self_consumption!.value).toBeNull();
    // Stage 1 (F04): until then the rows were counted, and ten export readings missing at night, when there is nothing to export, hid a sound figure;
    // the metering reviewer's case F04-03 has all 48 of the night missing and the figure stands. The energy counts, 24 of 48 kWh.
    expect(kpis(day((x, i) => (i < 10 ? { ...x, exp: null } : x))).self_consumption!.value).toBe(50);
  });
  it('a partial period: the expected-yield model covers only reported days, so missing days are not underperformance', () => {
    const half = day((x, i) => (i >= 48 ? { ...x, gen: null, poa: null, exp: null, imp: null, cons: null } : x));
    const k = kpis(half);
    expect(k.generation!.value).toBe(24);
    expect(k.expected_generation!.value).toBe(20);
    expect(k.performance_deviation!.value).toBe(20);
  });
  it('C.10.8A: a portal that writes no rows at night does not halve the expectation; readings only at night give none', () => {
    const night = (i: number) => i < 24 || i >= 72, poor = (x: Iv) => ({ ...x, gen: (x.gen ?? 0) * 0.5 }); // half of the reference plant: 24 kWh of 40
    const whole = kpis(day(poor)), blank = kpis(day((x, i) => (night(i) ? { ...x, gen: null } : poor(x)))), absent = kpis({ ...day(poor), intervals: day(poor).intervals.filter((_, i) => !night(i)) });
    for (const k of [whole, blank, absent]) expect([k.expected_generation!.value, k.performance_deviation!.value, k.generation_losses!.value]).toEqual([40, -40, 16]);
    expect(absent.data_completeness!.value).toBe(50); // what is not there is still said
    const dark = kpis(day((x, i) => (night(i) ? x : { ...x, gen: null })));
    expect(dark.expected_generation!.value).toBeNull(); expect(dark.expected_generation!.note).toBe('no generation data in daylight hours'); expect(dark.performance_deviation!.value).toBeNull();
  });
  it('KPI-01: results derived from simulated inputs are simulated, including models and ratios', () => {
    const k = kpis(day(undefined, 'simulated'));
    for (const id of ['generation', 'specific_yield', 'performance_ratio', 'self_consumption', 'plant_availability', 'peak_demand', 'performance_deviation', 'generation_losses', 'avoided_emissions', 'estimated_savings'])
      expect([id, k[id]!.provenance]).toEqual([id, 'simulated']);
    expect(k.expected_generation!.provenance).toBe('estimated'); // the model itself, not the measured output
  });
  it('local time zone: daylight is 06:00–18:00 in the site zone, not UTC', () => {
    // Shift generation to 06:00–18:00 UTC (02:00–14:00 local): 16 local-night intervals carry generation, so plant
    // availability (generation in local daylight hours) drops to 32 of 48 daylight intervals.
    const k = kpis(day((x, i) => { const utcDay = i >= 8 && i < 56; return { ...x, gen: utcDay ? 1 : 0, poa: utcDay ? 0.15 : 0 }; }));
    expect(k.plant_availability!.value).toBe(66.67);
  });
});

// C.11H: shares that are none. Worked by hand on the same day: generation 48 kWh, consumption 48 kWh.
describe('more export than generation, more import than consumption', () => {
  // Everything that is generated goes out, so the building takes its 0.5 kWh from the grid. (Until Stage 1 the import of the reference day, 0, was left
  // as it was: energy into the site 48, out of it 72. Readings that contradict each other like that prove nothing any more.)
  const at = (exp: number) => kpis(day((x) => ({ ...x, exp: x.gen ? exp : 0, imp: 0.5 })));
  it('a battery charged from the grid, or a meter that is wrong: not known, instead of -25 % and savings on energy that the panels did not give', () => {
    const k = at(1.25); // 60 kWh exported
    expect([k.self_consumption!.value, k.self_consumption!.provenance, k.estimated_savings!.value]).toEqual([null, 'unavailable', null]);
    expect(k.self_consumption!.note).toMatch(/more was exported than generated/); expect(k.estimated_savings!.note).toMatch(/more was exported than generated/);
    expect(k.grid_export!.value).toBe(60); // what was read stays visible
  });
  it('two meters that differ by a little: nothing was used on site', () => { const k = at(1.01); expect(k.self_consumption!.value).toBe(0); expect(k.estimated_savings!.value).toBe(Math.round(48.48 * 50)); });
  it('the share of the consumption follows the same rule', () => {
    const share = (imp: number) => { const q: Quarter[] = Array.from({ length: 96 }, (_, i) => ({ day: 'd', night: i < 24 || i >= 72, gen: 0.5 * (1 - imp), cons: 0.5, imp: 0.5 * imp, exp: 0, bch: null, bdis: null })); return solarUse(solarSums(q, false), { battery: false, expected: { quarters: 96, daylight: 48 } }).solarShare; };
    expect(share(0.25)).toMatchObject({ value: 0.75 }); expect(share(1)).toMatchObject({ value: 0 });
    const over = kpis(day((x) => ({ ...x, gen: 0, exp: 0, imp: 0.625 }))); expect(over.estimated_savings).toMatchObject({ value: null, reason: 'readings_contradict' }); // 60 kWh taken from the grid for 48 used
  });
});
