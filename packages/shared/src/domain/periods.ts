// Local reporting periods. Timestamps are stored in UTC; a "day", "month" or "year" in a report is the calendar
// period in the site's (or territory's) IANA time zone. These helpers convert local calendar boundaries into UTC
// instants, so SQL filters use [from, to) in UTC and every report states the zone it used.
import { DEFAULT_TIMEZONE } from '../units';

// Intl formatters are expensive to construct (hundreds of µs each) and are immutable, so one per zone is cached.
// The zone set is small (site zones plus the reporting default); invalid zones throw and are never cached.
const partsFmt = new Map<string, Intl.DateTimeFormat>();
const dateFmt = new Map<string, Intl.DateTimeFormat>();
const hourFmt = new Map<string, Intl.DateTimeFormat>();
function cached(m: Map<string, Intl.DateTimeFormat>, timeZone: string, make: () => Intl.DateTimeFormat): Intl.DateTimeFormat {
  let f = m.get(timeZone);
  if (!f) { f = make(); if (m.size < 500) m.set(timeZone, f); }
  return f;
}

/** Minutes the zone is ahead of UTC at the given instant (e.g. America/Grenada → −240). */
export function zoneOffsetMinutes(timeZone: string, at: Date): number {
  const parts = cached(partsFmt, timeZone, () => new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }))
    .formatToParts(at).reduce<Record<string, number>>((a, p) => { if (p.type !== 'literal') a[p.type] = Number(p.value); return a; }, {});
  const asUtc = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour! % 24, parts.minute!, parts.second!);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The UTC instant of local midnight at the start of the given local calendar date. */
export function localMidnightUtc(year: number, month: number, day: number, timeZone: string): Date {
  const naive = Date.UTC(year, month - 1, day);
  let t = naive - zoneOffsetMinutes(timeZone, new Date(naive)) * 60_000;
  t = naive - zoneOffsetMinutes(timeZone, new Date(t)) * 60_000; // second pass settles DST transitions
  return new Date(t);
}

/** The instants at which the clocks of a zone show a time (`wall`: that time, written as if it were UTC): one; two in the hour that is repeated when they are
 *  set back; none in the hour that is left out when they are set forward. */
export function instantsOfWallTime(wall: number, timeZone: string): number[] {
  const offsets = new Set([-86_400_000, 86_400_000].map((d) => zoneOffsetMinutes(timeZone, new Date(wall + d))));
  return [...offsets].map((o) => wall - o * 60_000).filter((t) => t + zoneOffsetMinutes(timeZone, new Date(t)) * 60_000 === wall).sort((a, b) => a - b);
}

/** Today where Tropos works, for defaults and limits of a form: between 20:00 and midnight in Grenada it is already tomorrow in UTC. */
export const todayHere = (now = new Date()): string => localDate(now, DEFAULT_TIMEZONE);

/** Local calendar date (YYYY-MM-DD) of an instant in a zone. */
export function localDate(at: Date, timeZone: string): string {
  return cached(dateFmt, timeZone, () => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })).format(at);
}

/** Local wall-clock hour of an instant in an IANA zone (no fixed offsets; DST-safe). Asked once for every reading of a period. */
export function localHour(t: number, timeZone: string): number {
  return Number(cached(hourFmt, timeZone, () => new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' })).format(new Date(t))) % 24;
}

/** The last `days` local calendar days ending today, oldest first. Steps by calendar date, so it is exact across months,
 *  years and changes to summer time. */
export function lastLocalDays(days: number, now: Date, timeZone: string): string[] {
  const end = Date.parse(`${localDate(now, timeZone)}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) => new Date(end - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

export interface LocalPeriod { kind: 'day' | 'month' | 'year'; label: string; timeZone: string; from: string; to: string }

export const isValidZone = (tz: string) => { try { cached(dateFmt, tz, () => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })); return true; } catch { return false; } };

/** Parse 'YYYY-MM-DD' | 'YYYY-MM' | 'YYYY' into a local period with UTC bounds [from, to). Null when invalid. */
export function localPeriod(label: string, timeZone: string): LocalPeriod | null {
  if (!isValidZone(timeZone)) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(label);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const next = new Date(Date.UTC(y, mo - 1, d + 1));
    if (localDate(new Date(Date.UTC(y, mo - 1, d, 12)), 'UTC') !== label) return null;
    return { kind: 'day', label, timeZone, from: localMidnightUtc(y, mo, d, timeZone).toISOString(), to: localMidnightUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), timeZone).toISOString() };
  }
  m = /^(\d{4})-(\d{2})$/.exec(label);
  if (m) {
    const [y, mo] = [Number(m[1]), Number(m[2])];
    if (mo < 1 || mo > 12) return null;
    const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1;
    return { kind: 'month', label, timeZone, from: localMidnightUtc(y, mo, 1, timeZone).toISOString(), to: localMidnightUtc(ny, nm, 1, timeZone).toISOString() };
  }
  m = /^(\d{4})$/.exec(label);
  if (m) {
    const y = Number(m[1]);
    return { kind: 'year', label, timeZone, from: localMidnightUtc(y, 1, 1, timeZone).toISOString(), to: localMidnightUtc(y + 1, 1, 1, timeZone).toISOString() };
  }
  return null;
}

/**
 * The part of [from, to) in which something was in service: from its first day to its last day, both included, in its own calendar.
 * Before and after, no readings are expected, so none are missing (C.10.7). A side without a date is not cut. `days` is 0 when it was
 * never in service in the period.
 */
export function serviceWindow(from: Date, to: Date, timeZone: string, firstDay: string | null, lastDay: string | null): { from: Date; to: Date; days: number } {
  const first = firstDay ? localPeriod(firstDay, timeZone) : null, last = lastDay ? localPeriod(lastDay, timeZone) : null;
  const a = Math.min(Math.max(from.getTime(), first ? Date.parse(first.from) : -Infinity), to.getTime());
  const b = Math.max(Math.min(to.getTime(), last ? Date.parse(last.to) : Infinity), a);
  return { from: new Date(a), to: new Date(b), days: (b - a) / 86_400_000 };
}

/**
 * How many 15-minute readings a complete hour, day, month or year of a facility's calendar has: 92, 96 or 100 for a day when clocks change, 8 for
 * an hour that exists twice. `label` is the start of the bucket in local time ("2026-11-01T01"). Only the part within `service` counts: before
 * the first and after the last day of operation nothing is expected (C.11A; it was 96 for every day).
 */
export function expectedIntervals(label: string, bucket: 'hour' | 'day' | 'month' | 'year', timeZone: string, service?: { from: Date; to: Date }): number {
  const p = localPeriod(label.slice(0, { hour: 10, day: 10, month: 7, year: 4 }[bucket]), timeZone);
  if (!p) return 0;
  const a = Math.max(Date.parse(p.from), service?.from.getTime() ?? -Infinity), b = Math.min(Date.parse(p.to), service?.to.getTime() ?? Infinity), Q = 900_000;
  if (bucket !== 'hour') return Math.max(0, Math.round((b - a) / Q));
  let n = 0; for (let t = a; t < b; t += Q) if (localHour(t, timeZone) === Number(label.slice(11, 13))) n++;
  return n;
}

/** The current local month label (YYYY-MM) in a zone. */
export const localMonthOf = (at: Date, timeZone: string) => localDate(at, timeZone).slice(0, 7);
