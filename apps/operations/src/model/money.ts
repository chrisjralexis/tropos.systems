// Which currency a live screen speaks (C.10.3C).
//
// The prototype had an EC$/USD button that divided every figure by 2.7. On live data it changed the numbers but not the
// labels taken from the record ("EC$ 18.70" for EC$ 50.50), and the tariff form asked for a price "in USD" that Tropos Core
// stores in the site's currency. Live amounts are now always shown in the currency they were recorded in. Nothing is
// converted: Tropos holds no approved exchange rate.
import { CURRENCY_SYMBOL } from '@tropos/shared';
import type { MoneyLike } from './format';

export const symbolOf = (code: string): string => (CURRENCY_SYMBOL as Record<string, string>)[code] ?? code;

/** The currency most of the records carry; the fallback when there is none. Records in another currency keep their own label. */
export function mainCurrency(records: readonly (Partial<MoneyLike> | string | null | undefined)[], fallback = 'XCD'): string {
  const n = new Map<string, number>();
  for (const r of records) { const c = typeof r === 'string' ? r : r?.currency; if (c) n.set(c, (n.get(c) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? fallback;
}

/** "EC$ 1,234" in the record's own currency; "—" when there is no amount (for example, more than one currency). */
export function amount(m: MoneyLike | null | undefined, dp = 0): string {
  return m ? `${symbolOf(m.currency)} ${(m.amountMinor / 100).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })}` : '—';
}
