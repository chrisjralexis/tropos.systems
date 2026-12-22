// C.10.3C: what a driver's report is about, what is sent, and what came back. Pure (no React Native): unit-tested.
//
// The report screen used to show the design's sample session (a made-up receipt, date and amount) to signed-in drivers.
// A report is now about exactly one of: a session of the driver's own, a charging site, or neither; and says which.
import type { LiveHistoryItem } from './liveMapping';
import { ISSUE_ROUTING } from './liveMapping';
import { currencyLabel, moneyText, receiptAvailable } from './chargingFlow';

export interface ReportTarget {
  /** null: the report is about a place, not a charge. */
  sessionId: string | null;
  siteId: string | null;
  title: string;
  /** Date, receipt and energy: only what Tropos holds for this session. */
  detail: string;
  /** What the driver paid, when a refund of it can be asked for; otherwise null. */
  refundableMinor: number | null;
  currency: string | null;
}

export function reportTarget(h: Pick<LiveHistoryItem, 'sessionId' | 'siteId' | 'site' | 'date' | 'kwh' | 'grossMinor' | 'currency' | 'receiptNumber' | 'paymentStatus'>): ReportTarget {
  const paid = receiptAvailable(h) && h.paymentStatus === 'captured' && !!h.grossMinor && h.grossMinor > 0;
  return {
    sessionId: h.sessionId, siteId: h.siteId || null, title: h.site,
    detail: [h.date, h.receiptNumber, h.kwh === '—' ? 'energy not known' : `${h.kwh} kWh`, h.grossMinor == null ? null : moneyText(h.grossMinor, h.currency)].filter(Boolean).join(' · '),
    refundableMinor: paid ? h.grossMinor : null, currency: h.currency,
  };
}
export const siteTarget = (s: { id: string; name: string; address: string }): ReportTarget =>
  ({ sessionId: null, siteId: s.id, title: s.name, detail: s.address, refundableMinor: null, currency: null });

export type ReportCall =
  | { kind: 'refund'; sessionId: string; amountMinor: number; reason: string }
  | { kind: 'case'; category: 'charger_fault' | 'billing' | 'other'; sessionId?: string; siteId?: string; description: string };

/** Asks for money back only when the reason is about money and the driver paid for that session; otherwise a report. */
export function reportCall(reasonIx: number, reasonLabel: string, note: string, target: ReportTarget | null): ReportCall {
  const route = ISSUE_ROUTING[reasonIx] ?? 'other';
  const text = note.trim() ? `${reasonLabel}. ${note.trim()}` : reasonLabel;
  if (route === 'refund' && target?.sessionId && target.refundableMinor) return { kind: 'refund', sessionId: target.sessionId, amountMinor: target.refundableMinor, reason: text };
  return { kind: 'case', category: route === 'refund' ? 'billing' : route, ...(target?.sessionId ? { sessionId: target.sessionId } : {}), ...(target?.siteId ? { siteId: target.siteId } : {}), description: text };
}

/** What will happen, in the driver's words, before they press Send. */
export function reportNotice(call: ReportCall, target: ReportTarget | null): string {
  if (call.kind === 'refund') return `You are asking for ${moneyText(call.amountMinor, target?.currency ?? null)} back. The operator sees the session's meter reading and price beside your report, and decides.`;
  if (target?.sessionId) return 'The operator sees the session\'s meter reading and price beside your report.';
  if (target) return 'The operator of this station gets your report. No charging session is attached.';
  return 'No session or station is attached. Say in the note which charger it is about, so the operator can find it.';
}

export const caseRef = (id: string) => `CS-${id.replace(/^sup_/, '').toUpperCase()}`;

export interface MyCase { id: string; category: string; sessionId: string | null; state: string; decision: string | null; decisionReason: string | null; requestedAmountMinor: number | null; /** Of the payment; null when nothing was paid. */ currency?: string | null; createdAt: string; updatedAt: string }
export interface CaseView { id: string; ref: string; title: string; about: string; status: string; tone: 'ok' | 'warn' | 'muted'; outcome: string | null }

const CASE_TITLE: Record<string, string> = { charger_fault: 'Charger problem', billing: 'Payment question', app: 'App problem', access: 'Access problem', other: 'Report' };
const CASE_STATE: Record<string, string> = { open: 'SENT', in_progress: 'BEING HANDLED', waiting: 'ANSWERED', resolved: 'CLOSED', closed: 'CLOSED' };

/** One of the driver's own reports. The amount is in the currency that was paid; without one no amount is shown. */
export function caseView(c: MyCase, history: readonly Pick<LiveHistoryItem, 'sessionId' | 'site' | 'date' | 'currency'>[]): CaseView {
  const h = c.sessionId ? history.find((x) => x.sessionId === c.sessionId) : undefined;
  const sent = new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'America/Grenada' });
  const currency = c.currency ?? h?.currency;
  const asked = c.requestedAmountMinor != null && currency ? `${moneyText(c.requestedAmountMinor, currency)} back asked` : null;
  return {
    id: c.id, ref: caseRef(c.id), title: c.requestedAmountMinor != null ? 'Refund request' : CASE_TITLE[c.category] ?? 'Report',
    about: [`Sent ${sent}`, h ? `${h.site}, ${h.date}` : null, asked].filter(Boolean).join(' · '),
    status: c.decision === 'refund' ? 'REFUND APPROVED' : c.decision === 'decline' ? 'DECLINED' : CASE_STATE[c.state] ?? c.state.replace(/_/g, ' ').toUpperCase(),
    tone: c.decision === 'refund' ? 'ok' : c.decision === 'decline' ? 'warn' : 'muted',
    outcome: c.decisionReason?.trim() || null,
  };
}

// ── History: filters over the sessions already loaded ───────────────────────────────────────────
export type HistoryPeriod = '30d' | '90d' | 'all';
export const HISTORY_PERIODS: { id: HistoryPeriod; label: string }[] = [{ id: '30d', label: 'Last 30 days' }, { id: '90d', label: 'Last 90 days' }, { id: 'all', label: 'All' }];
const DAYS: Record<HistoryPeriod, number | null> = { '30d': 30, '90d': 90, all: null };

export function filterHistory<T extends { at?: string | null; vehicleId?: string | null }>(items: readonly T[], f: { period: HistoryPeriod; vehicleId: string | null }, now: Date): T[] {
  const days = DAYS[f.period];
  const from = days == null ? null : now.getTime() - days * 86_400_000;
  return items.filter((x) => (from == null || (!!x.at && Date.parse(x.at) >= from)) && (!f.vehicleId || x.vehicleId === f.vehicleId));
}
/** Earlier sessions can still fall inside the chosen period: only then is "Show earlier sessions" useful. */
export function earlierMayMatch(items: readonly { at?: string | null }[], period: HistoryPeriod, now: Date): boolean {
  const days = DAYS[period];
  if (days == null || !items.length) return true;
  const oldest = Math.min(...items.map((x) => (x.at ? Date.parse(x.at) : now.getTime())));
  return oldest >= now.getTime() - days * 86_400_000;
}

// ── Wallet activity (GET /v1/wallet → ledger) ───────────────────────────────────────────────────
export interface LedgerLine { kind: string; amountMinor: number; currency: string; sessionId: string | null; siteId: string | null; receiptNumber: string | null; createdAt: string }
export interface LedgerView { key: string; title: string; detail: string; amount: string; credit: boolean }
const LEDGER_TITLE: Record<string, string> = { topup: 'Top-up', charge: 'Charging', refund: 'Refund' };
export function ledgerView(l: LedgerLine, i: number, siteName: (id: string) => string | null): LedgerView {
  const when = new Date(l.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' });
  const title = LEDGER_TITLE[l.kind] ?? l.kind.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  return {
    key: `${l.createdAt}-${i}`, title, credit: l.amountMinor > 0,
    detail: [when, l.siteId ? siteName(l.siteId) : null].filter(Boolean).join(' · '),
    amount: `${l.amountMinor > 0 ? '+' : l.amountMinor < 0 ? '−' : ''}${currencyLabel(l.currency)} ${(Math.abs(l.amountMinor) / 100).toFixed(2)}`,
  };
}
