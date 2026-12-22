// B53 (C.10.3B): every hour, day, month or year of the period has its place in the chart. Tropos Core returns only those with
// at least one record, so a site that was silent for a week showed a shorter month with the bars side by side.
import { localDate } from '@tropos/shared';

export type Bucket = 'hour' | 'day' | 'month' | 'year';
/** One place of the chart. `t` is local time at the facility. null = that channel sent nothing; never 0. */
export interface Point { t: string; generationKwh: number | null; consumptionKwh: number | null; complete: boolean }
const LENGTH = { hour: 13, day: 10, month: 7, year: 4 } as const;
export const silent = (x: Point) => x.generationKwh == null && x.consumptionKwh == null;

export function wholePeriod<T extends Point>(series: T[], period: { from: string; to: string }, bucket: Bucket, timeZone: string, now = Date.now()): (T | Point)[] {
  if (!series.length) return []; // the page says "No intervals received in this period."
  const have = new Map(series.map((x) => [x.t.slice(0, LENGTH[bucket]), x]));
  const end = Math.min(Date.parse(period.to), now + 1); // an hour or a day that has not come yet is not one without data
  const hourAt = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' });
  const keys = new Set<string>();
  // Hour by hour, so that a change of clock can neither skip nor repeat a day.
  for (let t = Date.parse(period.from); t < end; t += 3_600_000) {
    const at = new Date(t), day = localDate(at, timeZone);
    keys.add(bucket === 'hour' ? `${day}T${hourAt.format(at).padStart(2, '0')}` : day.slice(0, LENGTH[bucket]));
  }
  for (const k of have.keys()) keys.add(k); // what was received is always shown
  const START = 'YYYY-01-01T00:00:00';
  return [...keys].sort().map((k) => have.get(k) ?? { t: k + START.slice(k.length), generationKwh: null, consumptionKwh: null, complete: false });
}
