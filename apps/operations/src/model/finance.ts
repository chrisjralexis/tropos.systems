// Finance view model for the operator console (Phase 6.2 §11), extracted from live.ts and PlatformConsole.tsx.
// Money is never added across currencies and a missing amount is never zero (sumMoney). VAT-inclusive refunds are
// never subtracted from an ex-VAT figure: the VAT share of a refund is not recorded per refund.
import { sumMoney, type MoneyLike } from './format';

export interface SiteRevenue { gross: MoneyLike | null; net: MoneyLike | null; tax: MoneyLike | null; energyKwh: number | null; missing?: { energy: number; price: number } }
export interface PaymentRecord { refunded: MoneyLike | null }

/** Decimal XCD input, not parseFloat's permissive prefix parsing or silent cent rounding. */
export function parseTariffMinor(input: string): number | null {
  const text = input.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(text)) return null;
  const value = Math.round(Number(text) * 100);
  return Number.isFinite(value) && value >= 0 && value <= 1000 ? value : null;
}

export function revenueSummary(sites: SiteRevenue[], payments: PaymentRecord[]) {
  const gross = sumMoney(sites.map((r) => r.gross)), net = sumMoney(sites.map((r) => r.net)), tax = sumMoney(sites.map((r) => r.tax));
  const complete = !gross.mixed && !gross.missing && gross.total != null &&
    !net.mixed && !net.missing && net.total != null && !tax.mixed && !tax.missing && tax.total != null &&
    gross.currency === net.currency && gross.currency === tax.currency;
  const missing = (k: 'energy' | 'price') => sites.reduce((a, r) => a + (r.missing?.[k] ?? 0), 0);
  // Refunds: only those actually made (amount > 0), per currency; VAT-inclusive.
  const refunds = sumMoney(payments.map((p) => p.refunded).filter((m): m is MoneyLike => !!m && m.amountMinor > 0));
  return {
    complete, currency: complete ? gross.currency : null, gross: complete ? gross.total : null, net: complete ? net.total : null, tax: complete ? tax.total : null,
    /** null: there were sessions, and none has a meter reading. The two counts say what the figures do not contain. */
    energyKwh: sites.length && sites.every((r) => r.energyKwh == null) ? null : sites.reduce((a, r) => a + (r.energyKwh ?? 0), 0), sessionsWithoutEnergy: missing('energy'), sessionsWithoutPrice: missing('price'),
    refunds: refunds.mixed ? null : refunds.total ?? 0, refundsCurrency: refunds.currency, refundsMixed: refunds.mixed,
    /** Gross after refunds, only in one currency; both figures are VAT-inclusive, so the subtraction is like for like. */
    grossAfterRefunds: complete && !refunds.mixed && (refunds.total == null || refunds.currency === gross.currency) ? Math.round(((gross.total ?? 0) - (refunds.total ?? 0)) * 100) / 100 : null,
  };
}

// ── reconciliation ──
export interface ReconReport { matched: number; balanced: boolean; missingAtProvider: { paymentId: string; providerRef: string; amountMinor: number }[]; missingInTropos: { providerRef: string; amountMinor: number }[];
  amountMismatches: { paymentId: string; providerRef: string; troposMinor: number; providerMinor: number }[]; refundMismatches: { providerRef: string; troposMinor: number; providerMinor: number }[];
  unconfirmed?: { paymentId: string; sessionId: string | null; amountMinor: number; currency: string; createdAt: string }[] }
export interface ExceptionRow { kind: string; reference: string; tropos: number | null; provider: number | null; action: string }
export function reconExceptions(r: ReconReport): ExceptionRow[] {
  return [
    ...r.missingAtProvider.map((x) => ({ kind: 'Missing at provider', reference: x.paymentId, tropos: x.amountMinor / 100, provider: null, action: 'Check the provider record; do not re-capture' })),
    ...r.missingInTropos.map((x) => ({ kind: 'Missing in Tropos', reference: x.providerRef, tropos: null, provider: x.amountMinor / 100, action: 'Match it to an unconfirmed payment through a reconciliation case' })),
    ...r.amountMismatches.map((x) => ({ kind: 'Amount mismatch', reference: x.paymentId, tropos: x.troposMinor / 100, provider: x.providerMinor / 100, action: 'Escalate to the provider' })),
    ...r.refundMismatches.map((x) => ({ kind: 'Refund mismatch', reference: x.providerRef, tropos: x.troposMinor / 100, provider: x.providerMinor / 100, action: 'Escalate to the provider' })),
    ...(r.unconfirmed ?? []).map((x) => ({ kind: 'Outcome unknown', reference: x.paymentId, tropos: x.amountMinor / 100, provider: null, action: 'Open a reconciliation case' })),
  ];
}

export type CaseEventKind = 'opened' | 'search' | 'evidence' | 'discrepancy' | 'escalated' | 'resolved' | 'note';
export interface CaseEvent { kind: CaseEventKind; actorIsYou: boolean; at: string; detail: any }
/** Plain-language line for one entry of a case's append-only history. */
export function caseEventText(e: CaseEvent): string {
  const d = e.detail ?? {};
  switch (e.kind) {
    case 'opened': return `Case opened for ${d.paymentId} (${(d.amountMinor / 100).toFixed(2)} ${d.currency}); references ${(d.references ?? []).join(', ')}`;
    case 'search': return `Searched ${d.provider} by our references: ${(d.results ?? []).map((r: any) => `${r.reference} → ${r.found ? r.status : 'not found'}`).join('; ')}`;
    case 'evidence': return `Provider evidence (${String(d.source).replace(/_/g, ' ')}${d.simulated ? ', SIMULATED' : ''}): ${d.providerStatus}${d.amountMinor != null ? ` ${(d.amountMinor / 100).toFixed(2)} ${d.currency}` : ''}${d.providerRef ? ` · ${d.providerRef}` : ''}${d.documentRef ? ` · ${d.documentRef}` : ''}`;
    case 'discrepancy': return `Discrepancy: ${(d.differences ?? []).join('; ')}`;
    case 'escalated': return `Escalated: ${d.reason}`;
    case 'resolved': return `Resolved as ${String(d.resolution).replace(/_/g, ' ')}${d.receiptNumber ? ` · receipt ${d.receiptNumber}` : ''}: ${d.note}`;
    default: return d.text ?? '';
  }
}
/**
 * What the screen offers (the API decides; this only explains). Resolution needs the latest evidence to be from the
 * provider, to decide the outcome, to match amount and currency, and to have been recorded by someone else.
 */
export function resolutionHint(state: string, events: CaseEvent[]): { canResolve: boolean; resolution: 'capture_confirmed' | 'not_captured_confirmed' | null; reason: string } {
  if (state === 'resolved') return { canResolve: false, resolution: null, reason: 'Resolved; the case is final.' };
  const ev = [...events].reverse().find((e) => e.kind === 'evidence');
  if (!ev) return { canResolve: false, resolution: null, reason: 'Record provider evidence first (an operator statement is not evidence).' };
  if (ev.detail?.discrepancy?.length) return { canResolve: false, resolution: null, reason: 'The provider evidence differs from the payment: escalate to the provider.' };
  if (ev.actorIsYou) return { canResolve: false, resolution: null, reason: 'Four eyes: someone other than the person who recorded the evidence resolves the case.' };
  const s = ev.detail?.providerStatus;
  if (s === 'captured') return { canResolve: true, resolution: 'capture_confirmed', reason: 'The provider shows a capture of the same amount and currency.' };
  if (s === 'declined' || s === 'not_found') return { canResolve: true, resolution: 'not_captured_confirmed', reason: `The provider shows "${s.replace('_', ' ')}".` };
  return { canResolve: false, resolution: null, reason: 'The provider outcome is still unknown.' };
}
