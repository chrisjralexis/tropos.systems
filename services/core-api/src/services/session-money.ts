// What charging sessions cost, and how much of that is known (B79).
//
// A completed session has a price (`gross_minor`), and a price of 0 is a price: the charging was free. A session without a price is not free,
// its cost is not known. The same goes for the energy of a session without both meter readings. A sum over sessions therefore says how
// complete it is, and a figure that would need the missing part is null. What is known stands beside it under a name of its own.
import { money, type CurrencyCode, type Money } from '@tropos/shared';

/** Sessions of one group (a vehicle, a department, a month) in one currency; `cur` null: sessions without a price. */
export interface SessionPart { cur: string | null; n: number; free: number; gross: number; wh: number; unmetered: number }

/**
 * complete: every session has a price, in one currency (the sum may be a genuine zero). partial: some have none. unavailable: none has one.
 * mixed_currency: priced in more than one currency, which is never added together. no_sessions: nothing was charged.
 */
export type CostState = 'complete' | 'partial' | 'unavailable' | 'mixed_currency' | 'no_sessions';

/** Columns for a `SessionPart` over `charging_sessions s`. Group by `SESSION_CUR` and what the sum is for. */
export const SESSION_CUR = 'CASE WHEN s.gross_minor IS NULL THEN NULL ELSE s.currency END';
export const SESSION_PART = `${SESSION_CUR} AS cur, count(s.id) AS n, count(s.id) FILTER (WHERE s.gross_minor = 0) AS free, coalesce(sum(s.gross_minor),0) AS gross,
  coalesce(sum(s.meter_stop_wh - s.meter_start_wh),0) AS wh, count(s.id) FILTER (WHERE s.meter_stop_wh IS NULL OR s.meter_start_wh IS NULL) AS unmetered`;
export const partOf = (r: Record<string, unknown>): SessionPart => ({ cur: (r.cur as string | null) ?? null, n: Number(r.n), free: Number(r.free), gross: Number(r.gross), wh: Number(r.wh), unmetered: Number(r.unmetered) });

const kwh1 = (wh: number) => Math.round(wh / 100) / 10;

/** `own`: the currency of a sum without a session, for example that of the organisation; null when that is not one currency either. */
export function sessionTotals(parts: readonly SessionPart[], own: string | null) {
  const add = (f: (p: SessionPart) => number, of = parts) => of.reduce((a, p) => a + f(p), 0);
  const priced = parts.filter((p) => p.cur != null && p.n > 0), curs = [...new Set(priced.map((p) => p.cur!))].sort();
  const sessions = add((p) => p.n), pricedSessions = add((p) => p.n, priced), unpricedSessions = sessions - pricedSessions, unmetered = add((p) => p.unmetered), wh = add((p) => p.wh);
  const costState: CostState = !sessions ? 'no_sessions' : curs.length > 1 ? 'mixed_currency' : !pricedSessions ? 'unavailable' : unpricedSessions ? 'partial' : 'complete';
  const amounts = curs.map((c) => ({ sessions: add((p) => p.n, priced.filter((p) => p.cur === c)), gross: money(add((p) => p.gross, priced.filter((p) => p.cur === c)), c as CurrencyCode) }));
  const knownCost: Money | null = curs.length === 1 ? amounts[0]!.gross : costState === 'no_sessions' && own ? money(0, own as CurrencyCode) : null;
  return {
    sessions, pricedSessions, freeSessions: add((p) => p.free, priced), unpricedSessions, sessionsWithoutEnergy: unmetered,
    /** Null as soon as one session has no reading; `knownEnergyKwh` is the energy of the others. */
    energyKwh: unmetered ? null : kwh1(wh), knownEnergyKwh: sessions && unmetered === sessions ? null : kwh1(wh),
    cost: costState === 'complete' || costState === 'no_sessions' ? knownCost : null, knownCost, amounts, costState, mixedCurrency: costState === 'mixed_currency',
    /** For a cost per kilometre: watt-hours, only when every session has a reading. */
    completeWh: unmetered ? null : wh,
  };
}
