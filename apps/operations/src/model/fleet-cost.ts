// What a fleet's charging cost, in words (Stage 5.1, B79). Core says how complete a sum is (`costState`); the console never shows an incomplete one as if
// it were the whole, and never shows what is not known as 0. The label itself says "known" when only a part is known, so that a figure read alone, on a
// phone or in a CSV file, is not taken for the total.
import type { MoneyLike } from './format';
import { amount } from './money';

export type CostState = 'complete' | 'partial' | 'unavailable' | 'mixed_currency' | 'no_sessions';
/** One vehicle or the totals of `GET /v1/fleet/costs`. Everything after `cost` came with Stage 5.1; an older Core leaves it out. */
export interface FleetCost {
  sessions: number; energyKwh: number | null; cost: MoneyLike | null; mixedCurrency?: boolean; estKm?: number | null; costPerKm?: MoneyLike | null;
  costState?: CostState; knownCost?: MoneyLike | null; knownEnergyKwh?: number | null; unpricedSessions?: number; freeSessions?: number; sessionsWithoutEnergy?: number; amounts?: { sessions: number; gross: MoneyLike }[];
}
export const costState = (c: FleetCost): CostState => c.costState ?? (c.cost ? 'complete' : c.mixedCurrency ? 'mixed_currency' : 'unavailable');
const n = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;
const noPrice = (c: FleetCost) => `${c.unpricedSessions ?? 0} of ${n(c.sessions, 'session')} ${c.unpricedSessions === 1 ? 'has' : 'have'} no price`;
/** "EC$ 10.00 + US$ 7.00": what is known in several currencies, side by side. */
const each = (c: FleetCost, dp: number) => (c.amounts ?? []).map((a) => amount(a.gross, dp)).join(' + ');

/** The cost and what it is worth. `known`: only a part is known, and the label has to say so. */
export function costWords(c: FleetCost, dp = 0): { value: string; known: boolean; note: string } {
  const st = costState(c);
  if (st === 'complete') return { value: amount(c.cost, dp), known: false, note: c.cost?.amountMinor === 0 ? (c.freeSessions ? `${n(c.freeSessions, 'session')}, free of charge` : 'nothing was charged') : 'every session has a price' };
  if (st === 'no_sessions') return { value: amount(c.cost, dp), known: false, note: 'no charging in this period' };
  if (st === 'partial') return { value: amount(c.knownCost, dp), known: true, note: `incomplete: ${noPrice(c)}` };
  if (st === 'mixed_currency') return { value: '—', known: false, note: `${each(c, dp) || 'charged in more than one currency'}: not added together${c.unpricedSessions ? `, and ${noPrice(c)}` : ''}` };
  return { value: '—', known: false, note: c.sessions ? `not known: ${c.sessions === 1 ? 'the session has' : `none of ${c.sessions} sessions has`} a price` : 'not known' };
}

export function energyWords(c: FleetCost): { value: number | null; known: boolean; note: string | null } {
  if (c.energyKwh != null) return { value: c.energyKwh, known: false, note: null };
  const gap = `${c.sessionsWithoutEnergy ?? 0} of ${n(c.sessions, 'session')} without a meter reading`;
  return c.knownEnergyKwh == null ? { value: null, known: false, note: `not known: ${gap}` } : { value: c.knownEnergyKwh, known: true, note: `incomplete: ${gap}` };
}

export function perKmWords(c: FleetCost): { value: string; note: string } {
  if (c.costPerKm) return { value: amount(c.costPerKm, 2), note: 'km estimated from energy' };
  const st = costState(c);
  return { value: '—', note: st === 'no_sessions' ? 'no charging in this period' : st !== 'complete' ? `not calculated: ${st === 'mixed_currency' ? 'more than one currency' : noPrice(c)}`
    : c.sessionsWithoutEnergy ? 'not calculated: a session has no meter reading' : 'not calculated: the efficiency of a vehicle is not recorded' };
}

/** Several vehicles as one, for example those of a depot; what one of them lacks, all of them lack. */
export function together(rows: FleetCost[]): FleetCost {
  const add = (f: (c: FleetCost) => number | null | undefined) => rows.reduce((a, c) => a + (f(c) ?? 0), 0), of = new Map<string, { sessions: number; gross: MoneyLike }>();
  for (const r of rows) for (const a of r.amounts ?? (r.cost && r.sessions ? [{ sessions: r.sessions, gross: r.cost }] : [])) {
    const x = of.get(a.gross.currency); of.set(a.gross.currency, { sessions: (x?.sessions ?? 0) + a.sessions, gross: { currency: a.gross.currency, amountMinor: (x?.gross.amountMinor ?? 0) + a.gross.amountMinor } });
  }
  const used = rows.filter((r) => r.sessions > 0), amounts = [...of.values()], sessions = add((r) => r.sessions), states = used.map(costState);
  const st: CostState = !sessions ? 'no_sessions' : amounts.length > 1 || states.includes('mixed_currency') ? 'mixed_currency' : !amounts.length ? 'unavailable' : states.some((x) => x !== 'complete') ? 'partial' : 'complete';
  const known = amounts.length === 1 ? amounts[0]!.gross : st === 'no_sessions' ? rows.find((r) => r.cost)?.cost ?? null : null, lacks = used.some((r) => r.energyKwh == null), read = used.filter((r) => r.energyKwh != null || r.knownEnergyKwh != null);
  return { sessions, costState: st, cost: st === 'complete' || st === 'no_sessions' ? known : null, knownCost: known, amounts, unpricedSessions: add((r) => r.unpricedSessions), freeSessions: add((r) => r.freeSessions), sessionsWithoutEnergy: add((r) => r.sessionsWithoutEnergy),
    energyKwh: lacks ? null : add((r) => r.energyKwh), knownEnergyKwh: used.length && !read.length ? null : read.reduce((a, r) => a + (r.energyKwh ?? r.knownEnergyKwh)!, 0) };
}
