// C.9.4.7: methodology-neutral fiscal-year views for Tropos Transition. Pure functions, no I/O.
//
// Monthly observations are the stored truth. A fiscal year is DERIVED from twelve monthly values under the
// jurisdiction's recorded convention (default: the calendar year). Rules:
//  • Only flow metrics (energy or fuel over a period) are summed. Levels (capacity, storage, vehicle stock) are never
//    summed across months, so they are refused here.
//  • A fiscal year has a total only when all twelve months are present for every selected system. Otherwise the total
//    is null and the year is labelled partial (missing months are never zero and never interpolated).
//  • A prior-period change is given only when both years are complete.

export type LabelRule = 'start_year' | 'end_year' | 'span';
export type Convention = { fiscalYearStartMonth: number; labelRule: LabelRule; version: number | null; source: 'default_calendar' | 'recorded' };
export const CALENDAR: Convention = { fiscalYearStartMonth: 1, labelRule: 'start_year', version: null, source: 'default_calendar' };
export const FLOW_METRICS = ['generation_mwh', 'imports_mwh', 'exports_mwh', 'demand_mwh', 'diesel_litres'] as const;

const ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;

/** The calendar year in which the fiscal year containing `month` (YYYY-MM) starts. */
export function fiscalStartYear(month: string, startMonth: number): number {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  return m >= startMonth ? y : y - 1;
}
export function fiscalLabel(startYear: number, c: Pick<Convention, 'fiscalYearStartMonth' | 'labelRule'>): string {
  if (c.fiscalYearStartMonth === 1) return String(startYear);
  if (c.labelRule === 'start_year') return `FY${startYear}`;
  if (c.labelRule === 'end_year') return `FY${startYear + 1}`;
  return `FY${startYear}/${String((startYear + 1) % 100).padStart(2, '0')}`;
}
export function fiscalMonths(startYear: number, startMonth: number): string[] {
  return Array.from({ length: 12 }, (_, i) => { const k = startYear * 12 + (startMonth - 1) + i; return ym(Math.floor(k / 12), (k % 12) + 1); });
}

export type MonthlyValue = { period: string; systemId: string; technology: string; value: number | null };
export type FiscalYear = {
  label: string; from: string; to: string; monthsExpected: 12; monthsInProgress: number;
  complete: boolean; partialReason: string | null;
  byTechnology: { technology: string; value: number | null; monthsComplete: number; previous: { label: string; value: number | null; change: number | null; comparable: boolean } }[];
};

/**
 * Fiscal years from monthly values of ONE flow metric. `systems` is the selection that must all be present in a month
 * for that month to count (narrowed per month by `inService`, the systems in service that month); `currentMonth` (YYYY-MM, jurisdiction time) marks months that have not ended yet.
 */
export function fiscalYears(values: MonthlyValue[], systems: string[], c: Convention, currentMonth: string, inService: (month: string) => string[] = () => systems): FiscalYear[] {
  if (!values.length || !systems.length) return [];
  const months = [...new Set(values.map((v) => v.period))].sort();
  const techs = [...new Set(values.map((v) => v.technology))].sort();
  const first = fiscalStartYear(months[0]!, c.fiscalYearStartMonth), last = fiscalStartYear(months.at(-1)!, c.fiscalYearStartMonth);
  /** Total of one technology in one month, only when every selected system reported a value. */
  const monthTotal = (m: string, t: string): number | null => {
    let sum = 0;
    // Only systems in service that month are required (a retired system never makes later months incomplete).
    const req = inService(m);
    if (!req.length) return null;
    for (const s of req) {
      const v = values.find((x) => x.period === m && x.systemId === s && x.technology === t);
      if (!v || v.value == null) return null;
      sum += v.value;
    }
    return sum;
  };
  const yearTotal = (startYear: number, t: string) => {
    const ms = fiscalMonths(startYear, c.fiscalYearStartMonth);
    const vals = ms.map((m) => monthTotal(m, t));
    const n = vals.filter((v) => v != null).length;
    return { value: n === 12 ? Math.round(vals.reduce((a, v) => a! + v!, 0)! * 1000) / 1000 : null, monthsComplete: n };
  };
  const out: FiscalYear[] = [];
  for (let y = first; y <= last; y++) {
    const ms = fiscalMonths(y, c.fiscalYearStartMonth);
    const inProgress = ms.filter((m) => m >= currentMonth).length;
    const byTechnology = techs.map((t) => {
      const cur = yearTotal(y, t), prev = yearTotal(y - 1, t);
      const comparable = cur.value != null && prev.value != null;
      return { technology: t, value: cur.value, monthsComplete: cur.monthsComplete,
        previous: { label: fiscalLabel(y - 1, c), value: prev.value, change: comparable ? Math.round((cur.value! - prev.value!) * 1000) / 1000 : null, comparable } };
    });
    const complete = byTechnology.every((b) => b.monthsComplete === 12);
    const worst = Math.min(...byTechnology.map((b) => b.monthsComplete));
    out.push({ label: fiscalLabel(y, c), from: ms[0]!, to: ms[11]!, monthsExpected: 12, monthsInProgress: inProgress, complete, byTechnology,
      partialReason: complete ? null : inProgress > 0 ? `in progress: ${12 - inProgress} of 12 months have ended` : `partial: ${worst} of 12 months have data for every selected system` });
  }
  return out;
}
