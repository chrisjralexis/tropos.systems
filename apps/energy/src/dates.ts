// One way to write a date on every Energy screen: "2 Aug 2023" (C.10.1; some screens showed 2023-08-02).
//
// A time stamp is shown as the day at the facility. It used to be cut from the UTC text, so an alarm raised at 21:00 in
// Grenada carried the next day's date. A plain date (a due date) has no time zone and is shown as it is.
import { fmtDate } from '@tropos/ui-web';
import { localDate } from '@tropos/shared';
export const onDay = (iso: string | null | undefined, timeZone = 'America/Grenada') => fmtDate(iso, { timeZone: iso?.length === 10 ? 'UTC' : timeZone });

/** The selected column of the energy chart: "21 Dec 2026", "21 Dec 2026, 14:00", "Dec 2026" or "2026". `t` is local time. */
export function chartPeriod(t: string, bucket: 'hour' | 'day' | 'month' | 'year') {
  const day = fmtDate(t.slice(0, 10));
  return bucket === 'year' ? t.slice(0, 4) : bucket === 'month' ? day.replace(/^\d+ /, '') : bucket === 'hour' ? `${day}, ${t.slice(11, 13)}:00` : day;
}

/**
 * C.10.3A: the first day a site page asks for. "30 days" is left to Tropos Core, which counts the site's own calendar days
 * including today, exactly as the portfolio does. The page used to subtract 30 days from the UTC date, which is 31 days, so
 * one site showed two totals for the same period. "48 h" is yesterday and today.
 */
export function periodStart(bucket: 'hour' | 'day' | 'month' | 'year', timeZone = 'America/Grenada', now = Date.now()): string | undefined {
  if (bucket === 'day') return undefined;
  return localDate(new Date(now - (bucket === 'hour' ? 1 : bucket === 'month' ? 365 : 3 * 365) * 86_400_000), timeZone);
}
/** "23 Nov to 22 Dec 2026": the days a figure covers. `to` is the instant the last day ends. */
export function periodWords(p: { from: string; to: string }, timeZone = 'America/Grenada'): string {
  const first = onDay(p.from, timeZone), last = onDay(new Date(Date.parse(p.to) - 1).toISOString(), timeZone);
  return first === last ? last : `${first.slice(-4) === last.slice(-4) ? first.slice(0, -5) : first} to ${last}`;
}
