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

// C.11H, review of the handoff: what the first correction did not cover.
describe('what the operator reads about a gap', () => {
  const said = (rows: string[], step: 15 | 60 = 60) => read(rows, step).report.warnings.map((w) => w.message);
  it('a portal without rows at night is not made to look like a fault; an afternoon is', () => {
    expect(said(['2026-11-01 17:00,1', '2026-11-02 06:00,1'])[0]).toMatch(/12 missing 60-minute intervals.*Every gap is overnight/);
    expect(said(['2026-11-01 13:00,1', '2026-11-02 06:00,1'])[0]).toMatch(/longest gap is from 2026-11-01 14:00 to 2026-11-02 06:00\. Was the whole period exported/);
  });
  it('names whole days, and says nothing about a file without gaps', () => {
    expect(said(['2026-11-01 17:00,1', '2026-11-04 06:00,1'])[0]).toMatch(/, 2 whole days among them\. The longest gap is from 2026-11-01 18:00 to 2026-11-04 06:00/);
    expect(said(['2026-11-01 10:00,0', '2026-11-01 11:00,', '2026-11-01 12:00,3'])).toEqual([]);
  });
  it('a file in which no cell is filled says so', () => { expect(read(['2026-11-01 10:00,', '2026-11-01 10:15,']).report.warnings.map((w) => w.code)).toEqual(['no_values']); });
});

describe('totals of longer series', () => {
  let seed = 20261228; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // the same numbers in every run
  it('5,000 hours of one to six decimals keep each hour, with quarters at most one unit apart', () => {
    const v = Array.from({ length: 5000 }, (_, i) => (next() * [0.001, 1, 250, 40000][i % 4]!).toFixed(1 + (i % 6)));
    const { intervals, report } = read(v.map((x, i) => `${new Date(Date.UTC(2026, 0, 1, i)).toISOString()},${x}`), 60);
    expect(report.errors).toEqual([]);
    const wrong = v.filter((x, i) => { const q = intervals.slice(i * 4, i * 4 + 4).map((y) => Math.round(y.values.generation! * 1e4)); return q.reduce((a, b) => a + b, 0) !== Math.round(Number(x) * 1e4) || Math.max(...q) - Math.min(...q) > 1; });
    expect(wrong).toEqual([]);
  });
  it('a register with more decimals than the database: the intervals add up to last minus first', () => {
    let kwh = 81234.123456; const v = Array.from({ length: 1000 }, () => (kwh += 0.00004 + next() * 0.00002).toFixed(6)); // each difference alone rounds to 0 or 0.0001
    const { intervals } = read(v.map((x, i) => `${new Date(Date.UTC(2026, 0, 1, 0, i * 15)).toISOString()},${x}`), 15, 'cumulative');
    const sum = intervals.reduce((a, x) => a + Math.round(x.values.generation! * 1e4), 0);
    expect(sum).toBe(Math.round(Number(v.at(-1)) * 1e4) - Math.round(Number(v[0]) * 1e4));
  });
});
