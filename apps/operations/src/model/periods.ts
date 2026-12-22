// Phase 6.4 §6: the console's reporting periods are LOCAL calendar periods. "Today", "this month", "this quarter"
// and "this year" are computed in the display zone (the selected organisation's zone, Phase 6.6; Grenada by default), not in UTC: at 21:00 on 31 March in Grenada it is already 1 April in UTC, and the month must still be March.
import { localDate } from '@tropos/shared';
import { getDisplayZone } from './format';

export interface ConsolePeriods { today: string; monthStart: string; quarterStart: string; yearStart: string; previousYearStart: string; timeZone: string }

export function consolePeriods(now: Date = new Date(), timeZone: string = getDisplayZone()): ConsolePeriods {
  const today = localDate(now, timeZone);
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return {
    today,
    monthStart: `${today.slice(0, 7)}-01`,
    quarterStart: `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`,
    yearStart: `${y}-01-01`,
    previousYearStart: `${y - 1}-01-01`,
    timeZone,
  };
}

/** Local calendar day (YYYY-MM-DD) of an ISO instant; '' when absent. */
export const localDayOf = (iso: string | null | undefined, timeZone: string = getDisplayZone()) => (iso ? localDate(new Date(iso), timeZone) : '');

/** The last `days` local calendar days ending today, oldest first. Steps by local date, so it is exact across months and years. */
export function lastLocalDays(days: number, now: Date = new Date(), timeZone: string = getDisplayZone()): string[] {
  const end = localDate(now, timeZone);
  const base = Date.UTC(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 1, Number(end.slice(8, 10)));
  return Array.from({ length: days }, (_, i) => new Date(base - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** The last day inside a period whose `to` is exclusive (Core's reports end at the start of `to`). */
export const lastDayOf = (to: string): string => new Date(Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
