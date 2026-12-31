// Session view model for the operator console (Phase 6.1 §10), extracted from live.ts with typed inputs so it can be
// tested without a browser. Money is never added across currencies; missing amounts are never zero in totals.
import { dayHm, dur, sumMoney, type MoneyLike } from './format';

/** The fields of an operator session (GET /v1/sessions?scope=tenant) that the console uses. */
export interface OperatorSession {
  id: string; state: string; siteId: string; receiptNumber?: string | null; vehiclePlate?: string | null;
  paymentMethod?: string | null; paymentStatus?: string | null; chargerOcppId: string; connectorNo: number;
  requestedAt?: string | null; startedAt: string | null; endedAt: string | null; energyKwh: number | null; gross: MoneyLike | null;
}

export type PaymentLabel = 'IN PROGRESS' | 'FAILED' | 'INVOICED' | 'PAID' | string;
/** What the operator sees in the payment column. A completed session whose payment is not captured shows the
 *  payment status itself (for example AUTHORISED while a card outcome is unconfirmed), never PAID. */
export function paymentLabel(x: Pick<OperatorSession, 'state' | 'paymentMethod' | 'paymentStatus'>): PaymentLabel {
  // C.6.1: an interrupted session is not "in progress": Tropos lost the charger and the final reading is unknown. It is
  // settled from the CSMS meter values when the charger reports the end (or the operator reconciles it).
  if (x.state === 'interrupted') return 'CHARGER LOST · AWAITING READING';
  if (x.state !== 'completed') return x.state === 'failed' ? 'FAILED' : 'IN PROGRESS';
  if (x.paymentMethod === 'fleet_account') return 'INVOICED';
  if (x.paymentStatus === 'captured') return 'PAID';
  return (x.paymentStatus ?? '—').toUpperCase();
}
export const paymentTone = (l: PaymentLabel): 'ok' | 'bad' | 'neutral' => (l === 'PAID' || l === 'INVOICED' ? 'ok' : l === 'FAILED' || l.startsWith('CHARGER LOST') ? 'bad' : 'neutral');

export interface SessionRow { id: string; driver: string; charger: string; start: string; dur: string; kwh: string; cost: string; currency: string | null; payment: PaymentLabel; tone: 'ok' | 'bad' | 'neutral' }
/** One row of the sessions table. The cost carries its own currency (sites may bill in different currencies). */
export function sessionRow(x: OperatorSession, money: (major: number, dp?: number) => string, now = Date.now()): SessionRow {
  const payment = paymentLabel(x);
  return {
    id: x.receiptNumber ?? x.id.slice(0, 14),
    driver: x.vehiclePlate ?? (x.paymentMethod === 'fleet_account' ? 'Fleet account' : 'Driver (private)'),
    charger: `${x.chargerOcppId} · ${x.connectorNo}`,
    start: dayHm(x.startedAt ?? x.requestedAt ?? null), dur: dur(x.startedAt, x.endedAt, now),
    kwh: x.energyKwh == null ? '—' : x.energyKwh.toFixed(1),
    cost: x.gross ? money(x.gross.amountMinor / 100, 2) : '—', currency: x.gross?.currency ?? null,
    payment, tone: paymentTone(payment),
  };
}

/** GET /v1/reports/sessions-daily: completed charging per local day, added up by Core over the whole period, and what is
 *  going on now. (The console used to add up the latest 500 sessions, so a busy network's older days were too low: B47.) */
export interface DailySessions {
  period: { from: string; to: string; timeZone: string };
  days: { day: string; sessions: number; energyKwh: number | null; missingEnergy?: number; amounts: { sessions: number; gross: MoneyLike }[]; unpriced: number }[];
  now: { active: number; activeSites: number; interrupted: number };
}

/** Today's completed sessions: energy, count and revenue (null total if currencies differ or nothing is priced). */
export function todayTotals(d: DailySessions) {
  const x = d.days.at(-1)!;
  return { count: x.sessions, energyKwh: x.energyKwh, revenue: sumMoney(x.amounts.map((a) => a.gross)) };
}

/** Completed-session amounts per day, for ONE currency (the console's). Sessions in another currency are counted in
 *  `otherCurrency`, never converted or added; sessions without a price in `unpriced`. A day on which no session has a price
 *  yet is null, not 0. */
export function amountByDay(d: DailySessions, currency: string) {
  return { keys: d.days.map((x) => x.day), values: d.days.map((x) => x.unpriced && !x.amounts.length ? null : x.amounts.filter((a) => a.gross.currency === currency).reduce((n, a) => n + a.gross.amountMinor / 100, 0)),
    otherCurrency: d.days.flatMap((x) => x.amounts).filter((a) => a.gross.currency !== currency).reduce((n, a) => n + a.sessions, 0), unpriced: d.days.reduce((n, x) => n + x.unpriced, 0) };
}
