// Phase 6.2 §12: the synthetic onboarding sample files (docs/samples/energy) stay valid against the import rules,
// and demonstrate them: a missing cell stays missing, hourly data is not 15-minute data, a meter reset is not negative.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEnergyCsv } from '../src/modules/energy-import';

const f = (n: string) => readFileSync(path.resolve(__dirname, '../../../docs/samples/energy', n), 'utf8');
const zone = 'America/Grenada';

describe('Energy pilot sample files (synthetic)', () => {
  it('residential 15-minute file with a battery: valid; the missing consumption cell is missing, not zero', () => {
    const { intervals, report } = parseEnergyCsv(f('residential-15min-sample.csv'), { zone, intervalMinutes: 15, mode: 'interval' });
    expect(report.errors).toEqual([]);
    expect(report.intervals).toBe(96);
    expect(report.columns).toEqual(expect.arrayContaining(['generation', 'consumption', 'battery_charge', 'battery_discharge']));
    expect(report.missingCells).toBe(1);
    expect(intervals.filter((i) => i.values.consumption === null)).toHaveLength(1);
  });
  it('commercial hourly file: valid, flagged hourly (stored as calculated quarters, never measured 15-minute data)', () => {
    const { report } = parseEnergyCsv(f('commercial-hourly-sample.csv'), { zone, intervalMinutes: 60, mode: 'interval' });
    expect(report.errors).toEqual([]);
    expect(report.hourly).toBe(true);
    expect(parseEnergyCsv(f('commercial-hourly-sample.csv'), { zone, intervalMinutes: 60, mode: 'interval' }).intervals.every((i) => i.source === 'calculated')).toBe(true);
    expect(report.rows).toBe(24);
  });
  it('utility-scale cumulative registers: the meter replacement is a reset (missing), never a negative interval', () => {
    const { intervals, report } = parseEnergyCsv(f('utility-cumulative-sample.csv'), { zone, intervalMinutes: 15, mode: 'cumulative' });
    expect(report.errors).toEqual([]);
    expect(report.resets).toBeGreaterThan(0);
    expect(intervals.every((i) => (i.values.generation ?? 0) >= 0 && (i.values.grid_export ?? 0) >= 0)).toBe(true);
  });
});
