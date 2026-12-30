// Words that the statements of several products share (docs/120): a moment, a length of time, a number of things, a list that says what it leaves out.
import { localDate } from '@tropos/shared';
import { day } from './report-words';

const at = (t: unknown) => new Date(t as string | Date);
/** A moment on the clock of the place it is about: "30 Dec 2026 at 08:31". The time zone is named once, with the evidence. */
export const moment = (t: unknown, zone: string): string => `${day(localDate(at(t), zone))} at ${at(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone })}`;
export const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
/** Rounded down: a gap of 59 minutes and 40 seconds is not "1 h". */
export function span(ms: number): string {
  const min = Math.floor(ms / 60_000), d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return d ? `${many(d, 'day')}${h ? ` ${h} h` : ''}` : h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}
/** Between two moments that are shown to the minute: the same sum that a reader makes from the two. */
export const between = (from: number, to: number): string => span((Math.floor(to / 60_000) - Math.floor(from / 60_000)) * 60_000);
export const ago = (ms: number): string => (ms < 60_000 ? 'less than a minute ago' : `${span(ms)} ago`);
/** The first few by name and the number of the others, so that a short list is never taken for the whole one. */
export function named(xs: string[], most: number): string {
  const shown = xs.slice(0, most), rest = xs.length - shown.length;
  return rest ? `${shown.join(', ')} and ${rest} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0] ?? '';
}
