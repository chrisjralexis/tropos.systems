// One way to write a date on every Energy screen: "2 Aug 2023" (C.10.1; some screens showed 2023-08-02).
//
// A time stamp is shown as the day at the facility. It used to be cut from the UTC text, so an alarm raised at 21:00 in
// Grenada carried the next day's date. A plain date (a due date) has no time zone and is shown as it is.
import { fmtDate } from '@tropos/ui-web';
export const onDay = (iso: string | null | undefined, timeZone = 'America/Grenada') => fmtDate(iso, { timeZone: iso?.length === 10 ? 'UTC' : timeZone });

/** The selected column of the energy chart: "21 Dec 2026", "21 Dec 2026, 14:00", "Dec 2026" or "2026". `t` is local time. */
export function chartPeriod(t: string, bucket: 'hour' | 'day' | 'month' | 'year') {
  const day = fmtDate(t.slice(0, 10));
  return bucket === 'year' ? t.slice(0, 4) : bucket === 'month' ? day.replace(/^\d+ /, '') : bucket === 'hour' ? `${day}, ${t.slice(11, 13)}:00` : day;
}
