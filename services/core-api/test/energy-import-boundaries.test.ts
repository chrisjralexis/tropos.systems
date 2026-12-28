import { describe, expect, it } from 'vitest';
import { parseEnergyCsv } from '../src/modules/energy-import';

const read = (rows: string[], intervalMinutes: 15 | 60 = 15, mode: 'interval' | 'cumulative' = 'interval', zone = 'America/Grenada') =>
  parseEnergyCsv(['timestamp,generation', ...rows].join('\n'), { zone, intervalMinutes, mode });

describe('CSV interval coverage and storage precision', () => {
  it('counts internal omissions in sorted time, separately from an empty cell and zero', () => {
    const { report, intervals } = read(['2026-11-01 09:45,', '2026-11-01 09:00,0', '2026-11-01 09:30,2']);
    expect(report.errors).toEqual([]);
    expect(report.missingCells).toBe(1);
    expect(intervals.map(x => x.values.generation)).toEqual([0, 2, null]);
    expect(report.warnings).toEqual([{ code: 'interval_gaps', message: expect.stringContaining('1 missing 15-minute interval') }]);
  });
  it('counts a whole missing day in source hours without filling it', () => {
    const { report, intervals } = read(['2026-11-01 23:00,1', '2026-11-03 00:00,1'], 60);
    expect(intervals).toHaveLength(8);
    expect(report.warnings[0]?.message).toContain('24 missing 60-minute intervals');
  });
  it('does not infer gaps at the file edges or a daylight-saving clock change', () => {
    for (const rows of [['2026-03-08 01:45,1', '2026-03-08 03:00,2'], ['2026-11-01T01:45:00-04:00,1', '2026-11-01T01:00:00-05:00,2']]) {
      const { report } = read(rows, 15, 'interval', 'America/New_York');
      expect(report.intervals).toBe(2);
      expect(report.warnings).toEqual([]);
    }
  });
  it('rejects a header without readings', () => {
    expect(read([]).report.errors[0]?.message).toMatch(/no data rows/);
  });
  it('needs at least one consecutive register pair', () => {
    for (const rows of [['2026-11-01 09:00,2'], ['2026-11-01 09:00,2', '2026-11-01 09:45,8']]) {
      expect(read(rows, 15, 'cumulative').report.errors[0]?.message).toMatch(/consecutive/);
    }
  });
  it('conserves stored hourly energy and irradiation across all four remainders', () => {
    for (const units of [1, 2, 3, 4, 10002, 99999]) {
      const csv = `timestamp,generation,consumption,poa_irradiation\n2026-11-01 09:00,${units / 10000},,${units / 100000}`;
      const { intervals, report } = parseEnergyCsv(csv, { zone: 'America/Grenada', mode: 'interval', intervalMinutes: 60 });
      expect(report.errors).toEqual([]);
      expect(intervals).toHaveLength(4);
      expect(intervals.every(x => x.source === 'calculated' && x.values.consumption === null)).toBe(true);
      for (const parts of [intervals.map(x => Math.round(x.values.generation! * 10000)), intervals.map(x => Math.round(x.poa! * 100000))]) {
        expect(parts.reduce((a, b) => a + b, 0)).toBe(units);
        expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('preserves a register difference at the smallest energy increment', () => {
    const { intervals } = read(['2026-11-01 09:00,10', '2026-11-01 10:00,10.0001'], 60, 'cumulative');
    expect(intervals.reduce((sum, x) => sum + x.values.generation!, 0)).toBeCloseTo(0.0001, 8);
  });
});
