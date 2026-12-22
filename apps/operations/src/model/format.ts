// Pure presentation helpers extracted from live.ts (Phase 6 WS6) so they can be unit-tested without a browser.
// Phase 6.6 (P-2): times are shown in the DISPLAY ZONE: the selected organisation's time zone (tenants.timezone, from
// /v1/me), America/Grenada until an organisation is loaded. live.ts sets it after each load (setDisplayZone).
import { DEFAULT_TIMEZONE, localDate, localMidnightUtc } from '@tropos/shared';
let displayZone: string = DEFAULT_TIMEZONE;
export const getDisplayZone = () => displayZone;
export function setDisplayZone(tz: string | null | undefined) {
  try { if (tz) { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); displayZone = tz; return; } } catch { /* unknown zone: keep the default */ }
  displayZone = DEFAULT_TIMEZONE;
}
export const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: displayZone }) : '—');
export const dayHm = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: displayZone }) : '—');
export const ago = (iso: string | null, now = Date.now()) => {
  if (!iso) return 'never';
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  return s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} m` : s < 172_800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`;
};
export const dur = (a: string | null, b: string | null, now = Date.now()) => {
  if (!a) return '—';
  const sec = Math.max(0, Math.round(((b ? Date.parse(b) : now) - Date.parse(a)) / 1000));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : String(m).padStart(2, '0')) + ':' + String(s).padStart(2, '0');
};
/** The instant at which the organisation's clock shows `time` (HH:MM), `days` calendar days from today. */
export function zonedDayTime(days: number, time: string, now = Date.now(), zone = displayZone): number {
  const [y, m, d] = localDate(new Date(now), zone).split('-').map(Number), [h, min] = time.split(':').map(Number);
  return localMidnightUtc(y!, m!, d! + days, zone).getTime() + (h! * 60 + min!) * 60_000;
}
/** Unknown or withheld energy is "—", never 0 kWh (ADR-0008). */
export const kwhS = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v).toLocaleString('en-GB')} kWh`);
export const pct = (v: number | null) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
/** "December 2026 to date" for a period starting on the 1st (the data's own period, never a fixed month). */
export const monthToDate = (fromIso: string) => `${new Date(`${fromIso.slice(0, 10)}T12:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })} to date`;
/** Major units of a money value; 0 for an absent one. Use only where absence genuinely means nothing (e.g. no refund). */
export const major = (m: { amountMinor: number } | null | undefined) => (m ? m.amountMinor / 100 : 0);

export interface MoneyLike { amountMinor: number; currency: string }
/**
 * Sum money values without ever mixing currencies or treating a missing amount as zero (Phase 6 WS6).
 * total is null when currencies differ or nothing has an amount; `missing` counts entries without an amount
 * (e.g. a site whose sessions mix currencies, which the API reports as null), so the caller can say the total is partial.
 */
export function sumMoney(items: (MoneyLike | null | undefined)[]): { total: number | null; currency: string | null; missing: number; mixed: boolean } {
  const present = items.filter((x): x is MoneyLike => !!x);
  const currencies = [...new Set(present.map((x) => x.currency))];
  const missing = items.length - present.length;
  if (currencies.length > 1) return { total: null, currency: null, missing, mixed: true };
  if (!present.length) return { total: null, currency: null, missing, mixed: false };
  return { total: present.reduce((a, x) => a + x.amountMinor, 0) / 100, currency: currencies[0]!, missing, mixed: false };
}

/** C.9.6.1: the console's display currency ('EC$' or 'USD') as the ISO code sessions carry ('XCD', 'USD'). Comparing
 *  the display label with an ISO code matched nothing, so the operator revenue chart counted every EC$ session as
 *  "another currency" and never drew a bar. */
export const isoCurrency = (display: string): string => (display === 'EC$' ? 'XCD' : display);
