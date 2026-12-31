// Payment integrity: receipt numbering and refunds via an outbox.
//
// Refunds are decided inside a database transaction (validated against what is
// refundable, recorded as `approved`, queued in payment_operations). The
// provider call happens AFTER commit, in processOutbox(), and is retried
// idempotently — a crash between decision and provider call cannot lose or
// double a refund. Wallet / fleet-invoice payments need no provider call.

import { localDate, DEFAULT_TIMEZONE } from '@tropos/shared';
import type { Queryable } from '../db/db';
import type { Deps, Actor } from '../modules/common';
import { audit, newId, num, systemActor } from '../modules/common';
import { ApiError } from '../http/errors';

type Row = Record<string, unknown>;
const MAX_ATTEMPTS = 5;

/** Sequential, gap-free per operator and year: R-REAP-2026-000123. Must run inside the capturing transaction.
 *  The year is the operator's LOCAL year (tenants.timezone, default America/Grenada): a payment at 23:30 on 31 December
 *  local time belongs to that year's sequence even though it is already 1 January in UTC (Phase 6.4 §6). */
export async function allocateReceipt(q: Queryable, tenantId: string, at: Date): Promise<string> {
  const tz = (await q.query<{ timezone: string | null }>('SELECT timezone FROM tenants WHERE id=$1', [tenantId])).rows[0]?.timezone ?? DEFAULT_TIMEZONE;
  const year = Number(localDate(at, tz).slice(0, 4));
  const r = (await q.query<{ n: string }>(
    `INSERT INTO receipt_sequences (tenant_id, year, next_no) VALUES ($1,$2,2)
     ON CONFLICT (tenant_id, year) DO UPDATE SET next_no = receipt_sequences.next_no + 1
     RETURNING next_no - 1 AS n`, [tenantId, year])).rows[0]!;
  const code = tenantId.replace(/^ten_/, '').toUpperCase().slice(0, 8);
  return `R-${code}-${year}-${String(num(r.n)).padStart(6, '0')}`;
}

/** Decide a refund (inside the caller's transaction). Returns the refund id. */
export async function decideRefund(q: Queryable, actor: Actor, input: { paymentId: string; amountMinor: number; reason: string }): Promise<{ refundId: string; refundableAfterMinor: number }> {
  const pay = (await q.query<Row>('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [input.paymentId])).rows[0];
  if (!pay) throw new ApiError('not_found', 'payment not found');
  if (!['captured', 'partially_refunded'].includes(pay.status as string)) throw new ApiError('conflict', `payment is ${pay.status}`);
  const committed = num((await q.query<Row>(`SELECT coalesce(sum(amount_minor),0) AS s FROM refunds WHERE payment_id=$1 AND state IN ('approved','processed')`, [pay.id])).rows[0]!.s);
  const refundable = num(pay.amount_minor) - committed;
  if (input.amountMinor > refundable) throw new ApiError('unprocessable', 'refund exceeds captured amount', { refundableMinor: refundable });
  const refundId = newId('rfd');
  await q.query(`INSERT INTO refunds (id,tenant_id,payment_id,amount_minor,reason,actor_user_id,state) VALUES ($1,$2,$3,$4,$5,$6,'approved')`,
    [refundId, pay.tenant_id, pay.id, input.amountMinor, input.reason, actor.userId]);
  await q.query(`INSERT INTO payment_operations (id,tenant_id,kind,payment_id,refund_id,amount_minor) VALUES ($1,$2,'refund',$3,$4,$5)`,
    [newId('pop'), pay.tenant_id, pay.id, refundId, input.amountMinor]);
  await audit(q, actor, { tenantId: pay.tenant_id as string, action: 'payment.refund.approved', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { refundId, amountMinor: input.amountMinor } });
  return { refundId, refundableAfterMinor: refundable - input.amountMinor };
}

/** Execute queued provider operations. Safe to call concurrently and repeatedly. */
export async function processOutbox(deps: Deps, limit = 20): Promise<{ done: number; failed: number }> {
  if (await deps.recovery.waiting()) return { done: 0, failed: 0 }; // also when a request asks for it
  const ops = (await deps.db.sys((q) => q.query<Row>(
    `SELECT o.*, p.provider, p.provider_ref, p.currency, p.user_id FROM payment_operations o JOIN payments p ON p.id=o.payment_id
     WHERE o.state='pending' ORDER BY o.created_at LIMIT $1`, [limit]))).rows;
  let done = 0, failed = 0;
  for (const op of ops) {
    const local = op.provider === 'wallet' || op.provider === 'fleet_invoice';
    let providerRef: string | null = null, error: string | null = null;
    if (!local) {
      try {
        const r = await deps.payments.refund({ providerRef: (op.provider_ref as string) ?? '', amountMinor: num(op.amount_minor), currency: op.currency as string, reference: op.id as string });
        if (r.status !== 'processed') error = 'provider declined refund'; else providerRef = r.providerRef;
      } catch (e) { error = (e as Error).message; }
    }
    await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>(`SELECT state, attempts FROM payment_operations WHERE id=$1 FOR UPDATE`, [op.id])).rows[0]!;
      if (cur.state !== 'pending') return; // processed by a concurrent worker
      const actor = systemActor(`outbox-${op.id}`);
      if (error) {
        const attempts = num(cur.attempts) + 1;
        await q.query(`UPDATE payment_operations SET attempts=$2, last_error=$3, state=$4 WHERE id=$1`, [op.id, attempts, error, attempts >= MAX_ATTEMPTS ? 'failed' : 'pending']);
        if (attempts >= MAX_ATTEMPTS) { failed++; await audit(q, actor, { tenantId: op.tenant_id as string, action: 'payment.refund.failed', category: 'money', targetType: 'payment', targetId: op.payment_id as string }); }
        return;
      }
      await q.query(`UPDATE payment_operations SET state='done', attempts=attempts+1, provider_ref=$2, processed_at=$3 WHERE id=$1`, [op.id, providerRef, deps.now().toISOString()]);
      await q.query(`UPDATE refunds SET state='processed' WHERE id=$1`, [op.refund_id]);
      const sums = (await q.query<Row>(`SELECT p.amount_minor, coalesce(sum(r.amount_minor) FILTER (WHERE r.state='processed'),0) AS refunded FROM payments p LEFT JOIN refunds r ON r.payment_id=p.id WHERE p.id=$1 GROUP BY p.amount_minor`, [op.payment_id])).rows[0]!;
      await q.query(`UPDATE payments SET status=$2 WHERE id=$1`, [op.payment_id, num(sums.refunded) >= num(sums.amount_minor) ? 'refunded' : 'partially_refunded']);
      if (op.provider === 'wallet' && op.user_id) {
        await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [op.user_id, num(op.amount_minor)]);
        await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ('ten_public',$1,'refund',$2,$3,$4)`, [op.user_id, num(op.amount_minor), op.currency, op.payment_id]);
      }
      await audit(q, actor, { tenantId: op.tenant_id as string, action: 'payment.refund.processed', category: 'money', targetType: 'payment', targetId: op.payment_id as string, detail: { refundId: op.refund_id, amountMinor: num(op.amount_minor) } });
      done++;
    });
  }
  return { done, failed };
}

/**
 * Phase 6.6: the payment status every view shows. A payment recorded failed/declined for which the provider later
 * reported a capture (migration 0036 under_review_since, set by the webhook handler) is "under_review" until an
 * exception case settles it: neither definitively failed nor captured. Use in SELECTs as `${effectivePaymentStatusSql('pay')} AS payment_status`.
 */
export const effectivePaymentStatusSql = (alias: string) => `CASE WHEN ${alias}.under_review_since IS NOT NULL THEN 'under_review' ELSE ${alias}.status END`;

