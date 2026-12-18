// Tropos data standard — units, money and time.  See docs/standards/DATA-STANDARDS.md.
//
// Rules (enforced by types and tests):
//  * Power in kW, energy in kWh, SoC in percent 0–100, distance in km.
//  * Money is an integer count of MINOR units (cents) + ISO-4217 currency.
//    Never store floats for money. XCD is the initial settlement currency.
//  * Timestamps are ISO-8601 UTC strings (`...Z`) on the wire and TIMESTAMPTZ in
//    the database. Local display uses the site/tenant IANA zone.

export type Kilowatts = number;
export type KilowattHours = number;
export type Percent = number;

export const DEFAULT_TIMEZONE = 'America/Grenada';
export const DEFAULT_TERRITORY = 'GD';

/** Caribbean currencies Tropos can hold amounts in (ISO 4217). Territories choose theirs in configuration. */
export type CurrencyCode = 'XCD' | 'USD' | 'BBD' | 'TTD' | 'JMD' | 'BSD' | 'KYD' | 'BZD' | 'GYD';
export const CURRENCY_MINOR_DIGITS: Record<CurrencyCode, number> = { XCD: 2, USD: 2, BBD: 2, TTD: 2, JMD: 2, BSD: 2, KYD: 2, BZD: 2, GYD: 2 };
export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = { XCD: 'EC$', USD: 'US$', BBD: 'Bds$', TTD: 'TT$', JMD: 'J$', BSD: 'B$', KYD: 'CI$', BZD: 'BZ$', GYD: 'G$' };
export const isCurrency = (c: unknown): c is CurrencyCode => typeof c === 'string' && Object.hasOwn(CURRENCY_MINOR_DIGITS, c);

/** EC$ is pegged at 2.70 per US$ (ECCB). Display conversion only — settlement stays in XCD. */
export const XCD_PER_USD = 2.7;

export interface Money {
  /** Integer minor units (cents). */
  amountMinor: number;
  currency: CurrencyCode;
}

export function money(amountMinor: number, currency: CurrencyCode = 'XCD'): Money {
  if (!Number.isInteger(amountMinor)) throw new RangeError(`amountMinor must be an integer, got ${amountMinor}`);
  return { amountMinor, currency };
}

/** Convert a decimal major-unit amount (e.g. 12.34) to integer minor units with half-up rounding. */
export function toMinor(major: number, currency: CurrencyCode = 'XCD'): number {
  const f = 10 ** CURRENCY_MINOR_DIGITS[currency];
  // Round on a scaled value with an epsilon so 1.005 → 101, not 100.
  return Math.round((major + Math.sign(major) * Number.EPSILON) * f);
}

export function fromMinor(m: Money): number {
  return m.amountMinor / 10 ** CURRENCY_MINOR_DIGITS[m.currency];
}

export function addMoney(a: Money, b: Money): Money {
  if (a.currency !== b.currency) throw new Error(`currency mismatch ${a.currency}/${b.currency}`);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

/** Display-only conversion. Never used for charging or settlement. */
export function convertForDisplay(m: Money, to: CurrencyCode): Money {
  if (m.currency === to) return m;
  if (m.currency === 'XCD' && to === 'USD') return money(Math.round(m.amountMinor / XCD_PER_USD), 'USD');
  if (m.currency === 'USD' && to === 'XCD') return money(Math.round(m.amountMinor * XCD_PER_USD), 'XCD');
  // Other pairs need a dated, sourced rate; Tropos does not invent one.
  throw new Error(`no display rate configured for ${m.currency}→${to}`);
}

export function formatMoney(m: Money): string {
  const sym = CURRENCY_SYMBOL[m.currency];
  const v = fromMinor(m);
  const sign = v < 0 ? '−' : '';
  const [int, frac] = Math.abs(v).toFixed(CURRENCY_MINOR_DIGITS[m.currency]).split('.');
  return `${sign}${sym} ${int!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${frac ? `.${frac}` : ''}`;
}

/**
 * Split a VAT-INCLUSIVE gross amount into net + tax. Grenada VAT is 15%
 * (rate is versioned per tariff, not hard-coded at call sites).
 * Tax is computed as gross − round(gross / (1 + rate)) so net + tax === gross exactly.
 */
export function splitInclusiveTax(gross: Money, rate: number): { net: Money; tax: Money; gross: Money } {
  const netMinor = Math.round(gross.amountMinor / (1 + rate));
  return { net: money(netMinor, gross.currency), tax: money(gross.amountMinor - netMinor, gross.currency), gross };
}

export function isUtcIso(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(s);
}

export function clampPercent(p: number): Percent {
  return Math.min(100, Math.max(0, p));
}
