// Phase 6.4 §7: view models for Refunds & disputes and the Support inbox, extracted from live.ts with tests
// (tests/cases.test.ts). Pure functions over the support-case shape returned by GET /v1/support/cases.

import { amount } from './money';

/** A support case as Tropos Core returns it (the fields the console uses). */
export interface SupportCase {
  id: string;
  state: 'open' | 'in_progress' | 'waiting' | 'resolved' | string;
  category: string;
  channel: string;
  reporter: string;
  /** C.6.1: the assigned staff member (null = unassigned). */
  assigneeUserId?: string | null;
  assigneeName?: string | null;
  description: string;
  ageHours: number;
  siteName: string | null;
  receiptNumber: string | null;
  /** The currency of every amount in the case; null when nothing was paid. */
  currency: string | null;
  paidMinor: number | null;
  requestedAmountMinor: number | null;
  decision: 'refund' | 'decline' | null;
  evidence: { energyKwh: number | null; failureReason?: string | null } | null;
}

export type RefundKind = 'full' | 'partial' | 'decline' | null;
export type CaseSla = 'REFUNDED' | 'DECLINED' | 'AWAITING DRIVER' | 'OPEN OVER 24 H' | 'OPEN';

/** On-screen reference: sup_ab12 → CS-AB12 (disputes) or SP-AB12 (support). */
export const caseRef = (id: string, prefix: 'CS' | 'SP') => id.replace(/^sup_/, `${prefix}-`).toUpperCase();

/** "5h" under a day, otherwise "2d". */
export const ageLabel = (hours: number) => (hours < 24 ? `${Math.round(hours)}h` : `${Math.round(hours / 24)}d`);

/** A decided case shows its decision; an undecided one is waiting on the driver or open. No response time is recorded in
 *  Tropos, so no case is "on track" or "in breach" of one (C.10.3C; the KPI already said so in C.10.1). */
export const caseSla = (x: SupportCase): CaseSla =>
  x.decision === 'refund' ? 'REFUNDED' : x.decision === 'decline' ? 'DECLINED' : x.state === 'waiting' ? 'AWAITING DRIVER' : x.ageHours > 24 ? 'OPEN OVER 24 H' : 'OPEN';

/** Badge colours [background, foreground] (design palette). */
export const slaStyle = (sla: CaseSla): [string, string] =>
  sla === 'OPEN OVER 24 H' ? ['#FDF1EF', '#8E2B20'] : sla === 'AWAITING DRIVER' ? ['#FDF6E7', '#7A4E06'] : sla === 'DECLINED' ? ['#F2F0EB', '#54576A'] : sla === 'REFUNDED' ? ['#E7F0EE', '#0E3336'] : ['#E6F4F0', '#0A6E55'];

/** Undecided cases first, the oldest of them on top; decided cases after them, latest first. Core answers newest first. */
export const queueOrder = (cases: readonly SupportCase[]): SupportCase[] =>
  [...cases].sort((a, b) => Number(!!a.decision) - Number(!!b.decision) || (a.decision ? a.ageHours - b.ageHours : b.ageHours - a.ageHours));

/** What the driver disputes: the amount asked for, or the whole payment. null when neither is recorded (never 0). */
export const disputedMinor = (x: SupportCase): number | null => x.requestedAmountMinor ?? x.paidMinor;

/** An amount of the case in the currency it was paid in, never in the console's (B57). */
export const caseAmount = (x: Pick<SupportCase, 'currency'>, minor: number | null): string => (minor == null || !x.currency ? '—' : amount({ amountMinor: minor, currency: x.currency }, 2));

/** Nothing is left to do on it. */
export const isFinished = (x: Pick<SupportCase, 'state'>) => x.state === 'resolved' || x.state === 'closed';

/** KPI counts over undecided cases. */
export function disputeCounts(cases: readonly SupportCase[]) {
  const open = cases.filter((x) => !x.decision);
  return { open: open.length, waiting: open.filter((x) => x.state === 'waiting').length, breaching: open.filter((x) => x.ageHours > 24).length };
}

/** Amount shown for the chosen outcome: full = paid; partial = requested (paid if none requested); decline = 0. */
export function refundAmountMinor(kind: RefundKind, x: SupportCase): number {
  if (kind === 'decline') return 0;
  return ((kind === 'partial' ? x.requestedAmountMinor : null) ?? x.paidMinor ?? 0);
}

/** The body for POST /v1/support/cases/{id}/decision. */
export function refundDecision(kind: RefundKind, x: SupportCase, declineReason: string):
  { decision: 'decline'; reason: string } | { decision: 'refund'; amountMinor: number | undefined; reason: string } {
  if (kind === 'decline') return { decision: 'decline', reason: declineReason.trim() };
  return kind === 'partial'
    ? { decision: 'refund', amountMinor: x.requestedAmountMinor ?? undefined, reason: 'Partial refund — operator review of meter evidence' }
    : { decision: 'refund', amountMinor: x.paidMinor ?? undefined, reason: 'Full refund — operator review of meter evidence' };
}

/** Evidence line for the selected dispute. */
export const evidenceText = (x: SupportCase) =>
  x.evidence ? `${x.evidence.energyKwh == null ? '—' : x.evidence.energyKwh.toFixed(1)} kWh measured at the charge point${x.evidence.failureReason ? ' · ' + x.evidence.failureReason : ''}` : 'No session linked';

/** Support inbox = every case except billing disputes with a requested amount. null (could not be loaded) stays null. */
export const supportCasesOf = (cases: readonly SupportCase[] | null): SupportCase[] | null =>
  cases == null ? null : cases.filter((x) => x.category !== 'billing' || !x.requestedAmountMinor);

export const supportChannel = (ch: string) => (ch === 'in_app' ? 'In-app' : ch === 'whatsapp' ? 'WhatsApp' : ch === 'phone' ? 'Phone' : ch);
export const supportState = (st: string) => st.toUpperCase().replace('_', ' ');
export const supportStateStyle = (st: string): [string, string] => (st === 'resolved' ? ['#E6F4F0', '#0A6E55'] : st === 'waiting' ? ['#FDF6E7', '#7A4E06'] : ['#EEF1FE', '#2B54D8']);
