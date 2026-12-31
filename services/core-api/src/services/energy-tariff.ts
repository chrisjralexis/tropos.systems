// From when to when the confirmed rates of a facility hold (migration 0101). One rate stands for every period in Tropos, so a rate that was confirmed for this year
// is not confirmed for the year before: the amounts are still worked out, and are said to rest on it.
import { localDate } from '@tropos/shared';
import { dateOnly, iso } from '../modules/common';

type Row = Record<string, unknown>;
export interface TariffStanding { confirmed: boolean; /** Why confirmed rates do not count as confirmed here. null: they do, or nobody has confirmed them. */ note: string | null }

/** `window`: the part of the period in which the facility was in service, [from, to). */
export function tariffStanding(s: Row, window: { from: Date; to: Date }, zone: string): TariffStanding {
  if (!s.tariffs_confirmed) return { confirmed: false, note: null };
  const from = dateOnly(s.tariff_effective_from), to = dateOnly(s.tariff_effective_to);
  if (!(window.from < window.to) || (!from && !to)) return { confirmed: true, note: null };
  const first = localDate(window.from, zone), last = localDate(new Date(window.to.getTime() - 1), zone);
  if ((!from || from <= first) && (!to || last <= to)) return { confirmed: true, note: null };
  return { confirmed: false, note: `site tariffs are confirmed only ${[from && `from ${from}`, to && `until ${to}`].filter(Boolean).join(' ')}, which is not the whole of this period` };
}

/** What is recorded about the rates, for a person who may see them. */
export const tariffRecord = (s: Row) => ({ source: (s.tariff_source as string | null) ?? null, effectiveFrom: dateOnly(s.tariff_effective_from), effectiveTo: dateOnly(s.tariff_effective_to), confirmedAt: iso(s.tariffs_confirmed_at) });
