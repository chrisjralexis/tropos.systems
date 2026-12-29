import { describe, expect, it } from 'vitest';
import { computePerformance, type PerformanceInput } from '../src/index';

// Pure arithmetic fixtures only: never telemetry for, or commissioning of, the planned REAP facility.
// 48 daylight quarters: 10 generated, 8 consumed, 2 exported kWh each.
// 48 night quarters: 0 generated, 4 consumed/imported kWh each.
const start = Date.parse('2026-12-01T04:00:00Z'); // Midnight in Grenada.
const input: PerformanceInput = {
  dcKwp: 223.2, days: 1, refYieldPerDay: 4.4, timeZone: 'America/Grenada',
  inverterCount: 4, batteryUsableKwh: null, inverterFaults: [], faultsWatched: true, alarms: [],
  tariffs: { importMinorPerKwh: 80, exportMinorPerKwh: 20, confirmed: true },
  emissionFactorKgPerKwh: null, periodEnd: start + 86_400_000,
  intervals: Array.from({ length: 96 }, (_, k) => {
    const daylight = k >= 24 && k < 72;
    return {
      t: start + k * 900_000, gen: daylight ? 10 : 0, cons: daylight ? 8 : 4,
      exp: daylight ? 2 : 0, imp: daylight ? 0 : 4, poa: daylight ? 5 / 48 : 0,
      bch: null, bdis: null, missing: false, source: 'estimated' as const,
    };
  }),
};
const values = (i: PerformanceInput) => Object.fromEntries(computePerformance(i).map(k => [k.id, k]));

describe('Phase C.1 independent synthetic energy arithmetic', () => {
  it('agrees with hand calculations, preserves minor currency units and never labels these estimates measured', () => {
    const k = values(input);
    // 480 kWh generated, 576 consumed; 480 + 192 imported = 576 + 96 exported.
    expect(k.generation?.value).toBe(480);
    expect(k.grid_import?.value).toBe(192);
    expect(k.grid_export?.value).toBe(96);
    expect(k.specific_yield?.value).toBe(2.15); // 480 / 223.2, rounded.
    expect(k.performance_ratio?.value).toBe(43.01); // (480 / 223.2) / 5 × 100.
    expect(k.self_consumption?.value).toBe(80); // (480 - 96) / 480 × 100.
    expect(k.estimated_savings?.value).toBe(32640); // 384 × 80 + 96 × 20 minor units.
    expect(k.peak_demand?.value).toBe(32); // 8 kWh / 0.25 hours.
    expect(k.data_completeness?.value).toBe(100);
    expect(k.generation?.provenance).toBe('estimated');
  });
  it('withholds performance ratio without irradiation and savings without export data', () => {
    const k = values({ ...input, intervals: input.intervals.map(iv => ({ ...iv, poa: null, exp: null })) });
    expect(k.performance_ratio?.value).toBeNull();
    expect(k.self_consumption?.value).toBeNull();
    expect(k.estimated_savings?.value).toBeNull();
    expect(k.grid_import?.value).toBe(192); // An independent channel remains available.
  });
});
