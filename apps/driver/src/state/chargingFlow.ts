// The Driver's charging journey, derived only from what Tropos Core says about the session.
//
// Pure functions (no React, no network) so every rule is unit-tested:
//  - a phase is never inferred from a request that failed or timed out;
//  - "completed" (energy delivered, session closed) is distinct from "settled" (payment captured);
//  - money is shown in the session's own currency, with the tax rate of the tariff that priced it.
import { CURRENCY_SYMBOL, isCurrency } from '@tropos/shared';
import { TroposApiError, type SessionView } from '@tropos/api-client';

export type ChargingPhase =
  | 'authorising' // waiting for the charger to accept the start
  | 'connecting' // charger accepted; waiting for the vehicle
  | 'charging'
  | 'suspended' // the vehicle or charger paused power delivery
  | 'stopping' // stop requested; charger has not confirmed the end yet
  | 'finalising' // charger confirmed the end; Tropos is pricing and taking payment
  | 'interrupted' // the charger stopped reporting; the final reading is not yet known
  | 'completed'
  | 'failed';

/** Server states that still need watching. `interrupted` is included: it can still end with a reading. */
export const OPEN_STATES = ['requested', 'authorising', 'handshake', 'charging', 'suspended', 'finishing', 'interrupted'] as const;

/**
 * May a retry of this top-up be another payment? Only after Tropos Core has said that the first one took nothing (a declined card, a refused
 * request) or that nobody knows and a person has looked. Otherwise the retry carries the same key, and one payment stays one payment.
 * C.10.7: the key was kept after a declined card, so the same amount was answered with the same refusal for as long as the app was open.
 */
export function topupIsOver(e: unknown): boolean {
  if (!(e instanceof TroposApiError) || e.status < 400 || e.status >= 500 || [401, 408, 425, 429].includes(e.status)) return false;
  return (e.details as { reason?: string } | undefined)?.reason !== 'request_in_progress';
}

/** What a driver needs to know after a top-up that did not finish; null: the message of Tropos Core says it. */
export function topupProblem(e: unknown): string | null {
  const reason = e instanceof TroposApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
  if (e instanceof TroposApiError && (e.code === 'timeout' || e.code === 'network')) return 'Tropos did not confirm the top-up. Try again: the same amount is never taken twice for this.';
  if (reason === 'request_in_progress') return 'This top-up is still being confirmed. Wait a minute, then try again; it is never taken twice.';
  if (reason === 'previous_attempt_unknown') return 'The payment provider never confirmed the earlier top-up. Check your statement: if the money was taken, report it under Support. You can start a new top-up now.';
  if (reason === 'card_declined') return 'The card was declined. Nothing was added and nothing was charged.';
  return null;
}

export function phaseOf(s: Pick<SessionView, 'state'> & { stopRequestedAt?: string | null }): ChargingPhase {
  switch (s.state) {
    case 'requested':
    case 'authorising': return 'authorising';
    case 'handshake': return 'connecting';
    case 'charging': return s.stopRequestedAt ? 'stopping' : 'charging';
    case 'suspended': return s.stopRequestedAt ? 'stopping' : 'suspended';
    case 'finishing': return 'finalising';
    case 'interrupted': return 'interrupted';
    case 'completed': return 'completed';
    default: return 'failed';
  }
}

export const isTerminal = (p: ChargingPhase) => p === 'completed' || p === 'failed';
/** Stop can be pressed: the charger can still act on it. Not while stopping/finalising (already sent) or interrupted. */
export const canStop = (p: ChargingPhase) => p === 'authorising' || p === 'connecting' || p === 'charging' || p === 'suspended';

export const PHASE_LABEL: Record<ChargingPhase, string> = {
  authorising: 'AUTHORISING',
  connecting: 'CONNECTING TO VEHICLE',
  charging: 'CHARGING',
  suspended: 'PAUSED BY VEHICLE OR CHARGER',
  stopping: 'STOPPING',
  finalising: 'FINALISING',
  interrupted: 'CONNECTION TO CHARGER LOST',
  completed: 'COMPLETED',
  failed: 'NOT STARTED',
};

/** What happened to the money for a session that has ended. */
export type Settlement = 'settled' | 'fleet_account' | 'payment_failed' | 'under_review' | 'pending' | 'not_charged';

export function settlementOf(s: Pick<SessionView, 'state'> & { paymentStatus?: string | null; paymentMethod?: string | null; price?: SessionView['price'] }): Settlement {
  if (s.state === 'failed') return 'not_charged';
  if (s.state !== 'completed') return 'pending';
  if (s.paymentMethod === 'fleet_account' || s.paymentStatus === 'fleet_invoice') return 'fleet_account';
  if (s.paymentStatus === 'captured' || s.paymentStatus === 'partially_refunded' || s.paymentStatus === 'refunded') return 'settled';
  // Phase 6.6: the provider reported a capture after Tropos recorded a failure; a person is checking it with the provider.
  if (s.paymentStatus === 'under_review') return 'under_review';
  if (s.paymentStatus === 'failed' || s.paymentStatus === 'declined') return 'payment_failed';
  return 'pending';
}

export const SETTLEMENT_HEADLINE: Record<Settlement, string> = {
  settled: 'SESSION COMPLETE · PAID',
  fleet_account: 'SESSION COMPLETE · BILLED TO FLEET ACCOUNT',
  payment_failed: 'SESSION COMPLETE · PAYMENT NOT TAKEN',
  under_review: 'SESSION COMPLETE · PAYMENT UNDER REVIEW',
  pending: 'SESSION COMPLETE · PAYMENT PENDING',
  not_charged: 'SESSION ENDED · NOTHING CHARGED',
};

export function paymentLine(s: { paymentMethod?: string | null; paymentStatus?: string | null; state: string }): { text: string; tag: string; tone: 'ok' | 'warn' | 'muted'; suggestTopup: boolean } {
  const st = settlementOf(s as never);
  const via = s.paymentMethod === 'card_sandbox' ? 'sandbox card' : s.paymentMethod === 'fleet_account' ? 'fleet account' : 'Tropos wallet (sandbox)';
  if (st === 'settled') return { text: s.paymentMethod === 'card_sandbox' ? 'Paid by sandbox card' : `Paid from ${via}`, tag: s.paymentStatus === 'refunded' ? 'REFUNDED' : s.paymentStatus === 'partially_refunded' ? 'PART REFUNDED' : 'SETTLED', tone: 'ok', suggestTopup: false };
  if (st === 'fleet_account') return { text: 'Billed to your fleet account', tag: 'INVOICED', tone: 'muted', suggestTopup: false };
  if (st === 'under_review') return { text: 'Your payment is under review: the provider reported it after it was recorded as not taken. REAP is checking with the provider. Do not pay again; you will not be charged twice. We will notify you of the outcome.', tag: 'UNDER REVIEW', tone: 'warn', suggestTopup: false };
  if (st === 'payment_failed') return { text: `Payment from ${via} was not taken. REAP operations will contact you; you can also top up and report the issue.`, tag: 'UNPAID', tone: 'warn', suggestTopup: true };
  if (st === 'not_charged') return { text: 'The session did not start, so nothing was charged.', tag: 'NO CHARGE', tone: 'muted', suggestTopup: false };
  return { text: 'Payment is being confirmed.', tag: 'PENDING', tone: 'muted', suggestTopup: false };
}

/** Payment status in the driver's words, on History and the receipt. */
const PAYMENT_WORD: Record<string, string> = { captured: 'PAID', refunded: 'REFUNDED', partially_refunded: 'PART REFUNDED', fleet_invoice: 'BILLED TO FLEET', failed: 'NOT TAKEN', declined: 'NOT TAKEN', under_review: 'UNDER REVIEW', pending: 'PENDING' };
export const paymentWord = (status: string | null | undefined): string => (status ? PAYMENT_WORD[status] ?? status.replace(/_/g, ' ').toUpperCase() : 'NOTHING TAKEN');

/** Currency shown with an amount: the transaction's own currency. Never converted. */
export function currencyLabel(code: string | null | undefined): string {
  if (!code) return '—';
  return isCurrency(code) ? CURRENCY_SYMBOL[code] : code;
}

/** Tax label from the tariff's rate, e.g. "VAT 15%". Only Grenada's tax name is configured; elsewhere "Tax". */
export function taxLabel(rate: number | null | undefined, territory: string | null | undefined): string {
  if (rate == null) return 'Tax';
  const pct = Math.round(rate * 10000) / 100;
  return `${territory === 'GD' ? 'VAT' : 'Tax'} ${pct}%`;
}

/** Minor units → "12.34" for the currency's minor digits (all supported currencies use 2). */
export const amount = (minor: number) => (minor / 100).toFixed(2);
/** An amount as it is always written: "EC$ 12.34". Unknown amount → "—". */
export const moneyText = (minor: number | null | undefined, code: string | null | undefined): string => (minor == null ? '—' : `${currencyLabel(code)} ${amount(minor)}`);

export type StartProblem =
  | { kind: 'insufficient_balance'; minimumMinor: number | null; message: string }
  | { kind: 'currency_mismatch'; message: string }
  | { kind: 'active_session'; sessionId: string; message: string }
  | { kind: 'tariff_changed'; tariffVersionId: string | null; message: string }
  | { kind: 'unconfirmed'; message: string } // the request timed out: the session may or may not exist
  | { kind: 'refused'; message: string };

export function startProblem(e: unknown): StartProblem {
  if (e instanceof TroposApiError) {
    const d = (e.details ?? {}) as { reason?: string; sessionId?: string; tariffVersionId?: string; minimumMinor?: number };
    if (e.code === 'timeout' || e.code === 'network') return { kind: 'unconfirmed', message: 'Tropos did not confirm the start. Checking whether a session was opened…' };
    if (d.reason === 'insufficient_balance') return { kind: 'insufficient_balance', minimumMinor: d.minimumMinor ?? null, message: e.message.replace(/^payment_declined: /, '') };
    if (d.reason === 'currency_mismatch') return { kind: 'currency_mismatch', message: e.message.replace(/^payment_declined: /, '') };
    if (d.reason === 'active_session' && d.sessionId) return { kind: 'active_session', sessionId: d.sessionId, message: 'You already have a charging session in progress.' };
    if (d.reason === 'tariff_changed') return { kind: 'tariff_changed', tariffVersionId: d.tariffVersionId ?? null, message: 'The price at this station has changed. Review the new price before charging.' };
    return { kind: 'refused', message: e.message };
  }
  return { kind: 'refused', message: 'Something went wrong.' };
}

/** A stop request that failed is not a stop: the app keeps showing the session and its real state. */
export function stopProblem(e: unknown): string {
  if (e instanceof TroposApiError && (e.code === 'timeout' || e.code === 'network'))
    return 'Tropos did not confirm the stop. Charging may still be in progress; the screen will update when the charger reports. Try again, or use the charger\'s own stop button.';
  if (e instanceof TroposApiError && e.code === 'upstream_unavailable')
    return 'The charger did not accept the stop. Charging may still be in progress. Try again, or use the charger\'s own stop button.';
  return e instanceof TroposApiError ? e.message : 'The stop could not be sent.';
}

/** Estimate of the cost so far from the session's own tariff (VAT-inclusive energy price + session fee).
 *  Labelled as an estimate: the priced amount comes from Tropos when the session ends. */
export function estimateMinor(kwh: number | null, t: SessionView['tariff'] | null | undefined): number | null {
  if (kwh == null || !t) return null;
  return Math.round(kwh * t.energyPriceMinorPerKwh) + (t.sessionFeeMinor ?? 0);
}

/** Phase 6.6: a receipt states that money was taken. Offer it only for a CONFIRMED payment with a receipt number. */
export const receiptAvailable = (r: { paymentStatus?: string | null; receiptNumber?: string | null }) =>
  !!r.receiptNumber && (r.paymentStatus === 'captured' || r.paymentStatus === 'refunded' || r.paymentStatus === 'partially_refunded');
