// How much of a period must have been read before a figure is shown without a warning, and what counts as daylight. One place for all indicators.

import { localDate, localHour } from './periods';

/** Coverage below which a total is shown with a note, and a ratio between two channels is withheld. */
export const MIN_COVERAGE = 0.95;
/** The daylight of the indicators: 06:00–18:00 on the facility's own clock, and its number of 15-minute intervals. */
export const DAYLIGHT_HOURS = { from: 6, to: 18 } as const, DAYLIGHT_INTERVALS = 48;
/** Quarter hours of daylight in so many days in service. A service period is made of whole local days: the day on which the clock changes has 23 or
 *  25 hours, but its daylight is as long as on every other day. */
export const daylightQuarters = (days: number): number => Math.max(1, Math.round(days)) * DAYLIGHT_INTERVALS;

export interface Expected { quarters: number; daylight: number }
/** A reading takes a while from the meter to Tropos: one of the last hour is not missing yet. */
const ON_THE_WAY = 3_600_000;
/** The readings that can have arrived by now. In a period that is still running, those of this evening are not missing. */
export function expectedBy(service: { from: Date; to: Date; days: number }, now: Date, timeZone: string): Expected {
  if (service.days <= 0) return { quarters: 0, daylight: 0 };
  const Q = 900_000, end = Math.min(service.to.getTime(), Math.floor((now.getTime() - ON_THE_WAY) / Q) * Q), from = service.from.getTime();
  if (end >= service.to.getTime()) return { quarters: Math.max(1, Math.round(service.days * 96)), daylight: daylightQuarters(service.days) };
  if (end <= from) return { quarters: 0, daylight: 0 };
  const today = localDate(new Date(end - 1), timeZone); let t = end, daylight = 0; // back to the midnight of the day that is not over
  while (t > from && localDate(new Date(t - Q), timeZone) === today) { t -= Q; const h = localHour(t, timeZone); if (h >= DAYLIGHT_HOURS.from && h < DAYLIGHT_HOURS.to) daylight++; }
  return { quarters: Math.round((end - from) / Q), daylight: daylight + (t > from ? daylightQuarters((t - from) / 86_400_000) : 0) };
}
