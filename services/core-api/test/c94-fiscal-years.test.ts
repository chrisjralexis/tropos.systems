// C.9.4.7: fiscal-year derivation (pure): calendar default unchanged, April start aggregates April–March, partial
// years have no total, prior-period change only when both years are complete, label rules.
import { describe, expect, it } from 'vitest';
import { CALENDAR, fiscalLabel, fiscalMonths, fiscalStartYear, fiscalYears, type MonthlyValue } from '../src/services/fiscal-years';

const months = (from: string, n: number) => fiscalMonths(Number(from.slice(0, 4)), Number(from.slice(5))).concat(fiscalMonths(Number(from.slice(0, 4)) + 1, Number(from.slice(5)))).slice(0, n);
const series = (from: string, n: number, systems = ['GD-MAIN'], v = 10): MonthlyValue[] => months(from, n).flatMap((m) => systems.map((s) => ({ period: m, systemId: s, technology: 'solar_utility', value: v })));
const april = { fiscalYearStartMonth: 4, labelRule: 'span' as const, version: 1, source: 'recorded' as const };

describe('fiscal years (C.9.4.7)', () => {
  it('labels and month ranges', () => {
    expect(fiscalStartYear('2026-03', 4)).toBe(2025);
    expect(fiscalStartYear('2026-04', 4)).toBe(2026);
    expect(fiscalMonths(2026, 4)).toEqual(['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03']);
    expect(fiscalLabel(2026, april)).toBe('FY2026/27');
    expect(fiscalLabel(2026, { ...april, labelRule: 'end_year' })).toBe('FY2027');
    expect(fiscalLabel(2026, { ...april, labelRule: 'start_year' })).toBe('FY2026');
    expect(fiscalLabel(2026, CALENDAR)).toBe('2026');
  });
  it('a calendar-year jurisdiction is unchanged: January–December totals', () => {
    const fy = fiscalYears(series('2025-01', 24), ['GD-MAIN'], CALENDAR, '2027-01');
    expect(fy.map((y) => [y.label, y.from, y.to, y.byTechnology[0]!.value])).toEqual([['2025', '2025-01', '2025-12', 120], ['2026', '2026-01', '2026-12', 120]]);
    expect(fy[1]!.byTechnology[0]!.previous).toMatchObject({ label: '2025', value: 120, change: 0, comparable: true });
  });
  it('an April-start jurisdiction aggregates April to March', () => {
    const fy = fiscalYears(series('2025-04', 12), ['GD-MAIN'], april, '2026-06');
    expect(fy).toHaveLength(1);
    expect(fy[0]).toMatchObject({ label: 'FY2025/26', from: '2025-04', to: '2026-03', complete: true, partialReason: null });
    expect(fy[0]!.byTechnology[0]!.value).toBe(120);
  });
  it('a partial year has no total and says why; never zero-filled', () => {
    const fy = fiscalYears(series('2025-04', 9), ['GD-MAIN'], april, '2026-06');
    expect(fy[0]).toMatchObject({ complete: false });
    expect(fy[0]!.byTechnology[0]).toMatchObject({ value: null, monthsComplete: 9 });
    expect(fy[0]!.partialReason).toMatch(/9 of 12 months/);
  });
  it('a year still in progress is labelled in progress', () => {
    const fy = fiscalYears(series('2026-04', 3), ['GD-MAIN'], april, '2026-07');
    expect(fy[0]!.partialReason).toMatch(/in progress: 3 of 12 months have ended/);
  });
  it('a month missing one selected system does not count; an unavailable value is not zero', () => {
    const v = series('2025-01', 12, ['GD-MAIN', 'GD-CARRIACOU']);
    v.find((x) => x.period === '2025-06' && x.systemId === 'GD-CARRIACOU')!.value = null;
    const fy = fiscalYears(v, ['GD-MAIN', 'GD-CARRIACOU'], CALENDAR, '2026-01');
    expect(fy[0]!.byTechnology[0]).toMatchObject({ value: null, monthsComplete: 11 });
    expect(fiscalYears(v, ['GD-MAIN'], CALENDAR, '2026-01')[0]!.byTechnology[0]!.value).toBe(120);
  });
  it('prior-period change only when both years are complete', () => {
    const v = [...series('2024-04', 6), ...series('2025-04', 12)];
    const fy = fiscalYears(v, ['GD-MAIN'], april, '2026-06');
    const cur = fy.find((y) => y.label === 'FY2025/26')!;
    expect(cur.byTechnology[0]!.previous).toMatchObject({ label: 'FY2024/25', value: null, change: null, comparable: false });
  });
});

describe('fiscal years with a retired system (C.9.4.7)', () => {
  it('months after retirement require only the systems still in service', () => {
    const v = series('2025-01', 12, ['GD-MAIN', 'GD-OLD']).filter((x) => !(x.systemId === 'GD-OLD' && x.period >= '2025-07'));
    const inService = (m: string) => (m >= '2025-07' ? ['GD-MAIN'] : ['GD-MAIN', 'GD-OLD']);
    const fy = fiscalYears(v, ['GD-MAIN', 'GD-OLD'], CALENDAR, '2026-02', inService);
    expect(fy[0]!.byTechnology[0]).toMatchObject({ value: 180, monthsComplete: 12 }); // 6×20 + 6×10
    // Without the lifecycle, the same data would wrongly look partial.
    expect(fiscalYears(v, ['GD-MAIN', 'GD-OLD'], CALENDAR, '2026-02')[0]!.byTechnology[0]!.value).toBeNull();
  });
});
