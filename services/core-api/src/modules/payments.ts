// Provider-neutral payment flows on top of PaymentProvider:
//  • hosted checkout for wallet top-ups (card data stays with the provider)
//  • signed, replay-protected, de-duplicated webhooks that settle or fail payments
//  • daily reconciliation of the Tropos ledger against the provider's settlement report
// Live payments stay disabled: only the sandbox provider is wired (see docs/21-payments.md).
import type { Hono } from 'hono';
import { CAPTURE_UNCONFIRMED_MS } from '../services/charging';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { idempotencyKey } from '@tropos/shared';
import { walletCurrency } from './charging';
import { audit, body, idempotent, newId, num, requireAuth, systemActor } from './common';
import { wholeOrg } from '../auth/principal';
import { ApiError } from '../http/errors';
import { allocateReceipt } from '../services/payments';
import { notify } from './driver';
import { signWebhook } from '../integrations/payments/sandbox';
import { recordSecurityEvent } from '../services/security';
import { clientIp } from '../http/client-ip';
import { webhookSecrets, type WebhookEvent } from '../integrations/payments/types';

type Row = Record<string, unknown>;

export type WebhookOutcome = 'applied' | 'already_applied' | 'duplicate' | 'unknown_payment' | 'amount_mismatch' | 'needs_review';

/** Apply one verified provider event. Idempotent: the (provider, event id) pair is recorded first. */
export async function applyWebhook(deps: Deps, provider: string, e: WebhookEvent): Promise<{ outcome: WebhookOutcome; paymentId: string | null }> {
  let notifyUser: { userId: string; ok: boolean; amountMinor: number } | null = null;
  const res = await deps.db.sys(async (q) => {
    const ins = (await q.query<Row>(`INSERT INTO payment_webhooks (provider,event_id,event_type,payload,received_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (provider,event_id) DO NOTHING RETURNING id`,
      [provider, e.id, e.type, JSON.stringify(e), deps.now().toISOString()])).rows[0];
    if (!ins) return { outcome: 'duplicate' as WebhookOutcome, paymentId: null };
    const done = async (outcome: WebhookOutcome, paymentId: string | null) => {
      await q.query('UPDATE payment_webhooks SET processed_at=$2, outcome=$3 WHERE id=$1', [ins.id, deps.now().toISOString(), outcome]);
      return { outcome, paymentId };
    };
    const actor = systemActor(`webhook-${provider}-${e.id}`);

    if (e.type === 'payment.captured' || e.type === 'payment.failed') {
      const pay = (await q.query<Row>('SELECT * FROM payments WHERE provider=$1 AND provider_ref=$2 FOR UPDATE', [provider, e.providerRef])).rows[0];
      if (!pay) return done('unknown_payment', null);
      if (num(pay.amount_minor) !== e.amountMinor || pay.currency !== e.currency) {
        deps.alerts.alert(`payments.amount_mismatch.${pay.id}`, `Provider reported ${e.currency} ${e.amountMinor} for payment ${pay.id} (expected ${pay.currency} ${num(pay.amount_minor)})`);
        return done('amount_mismatch', pay.id as string);
      }
      if (pay.status !== 'authorised') {
        // Already final. A failure reported for a captured payment is a reversal: never auto-applied.
        if (e.type === 'payment.failed' && pay.status === 'captured') {
          deps.alerts.alert(`payments.reversal.${pay.id}`, `Provider reports failure for captured payment ${pay.id}; manual review required`);
          return done('needs_review', pay.id as string);
        }
        // The dangerous direction (Phase 6.4): the provider says it TOOK the money for a payment Tropos recorded as
        // failed or declined (for example after a reconciliation case resolved "not captured"). Never re-apply a capture
        // automatically (no receipt, no wallet credit); alert, and record it on the payment's reconciliation case.
        if (e.type === 'payment.captured' && (pay.status === 'failed' || pay.status === 'declined')) {
          deps.alerts.alert(`payments.contradiction.${pay.id}`, `Provider reports capture for ${pay.status} payment ${pay.id}; manual review required`);
          const k = (await q.query<Row>('SELECT id, tenant_id FROM payment_recon_cases WHERE payment_id=$1 ORDER BY opened_at DESC LIMIT 1', [pay.id])).rows[0];
          // Attributed to the system (migration 0035), never to the person who handled the earlier case.
          if (k) await q.query(`INSERT INTO payment_recon_events (case_id, tenant_id, kind, actor_user_id, actor_system, at, detail) VALUES ($1, $2, 'discrepancy', NULL, $3, $4, $5)`,
            [k.id, k.tenant_id, `webhook:${provider}:${e.id}`, deps.now().toISOString(), JSON.stringify({ source: 'signed_webhook', providerStatus: 'captured', providerRef: e.providerRef, eventId: e.id, amountMinor: e.amountMinor, currency: e.currency,
              differences: [`provider reported a capture after the case was resolved; Tropos records the payment as ${pay.status}. Not applied: open an exception case and review with the provider`] })]);
          await q.query(`UPDATE payments SET under_review_since = coalesce(under_review_since, $2) WHERE id=$1`, [pay.id, deps.now().toISOString()]);
          await audit(q, actor, { tenantId: pay.tenant_id as string, action: 'payment.contradiction', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { provider, eventId: e.id, recordedStatus: pay.status } });
          return done('needs_review', pay.id as string);
        }
        return done('already_applied', pay.id as string);
      }
      if (e.type === 'payment.failed') {
        await q.query(`UPDATE payments SET status='failed' WHERE id=$1`, [pay.id]);
        await audit(q, actor, { tenantId: pay.tenant_id as string, action: 'payment.failed', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { provider } });
        if (pay.user_id) notifyUser = { userId: pay.user_id as string, ok: false, amountMinor: e.amountMinor };
        return done('applied', pay.id as string);
      }
      const receipt = await allocateReceipt(q, pay.tenant_id as string, deps.now());
      await q.query(`UPDATE payments SET status='captured', receipt_number=$2 WHERE id=$1`, [pay.id, receipt]);
      if (!pay.session_id && pay.user_id) {
        // Wallet top-up: credit only now that the provider has confirmed capture.
        await q.query(`INSERT INTO wallets (user_id, tenant_id, currency, balance_minor) VALUES ($1,'ten_public',$2,0) ON CONFLICT DO NOTHING`, [pay.user_id, pay.currency]);
        await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [pay.user_id, e.amountMinor]);
        await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ($1,$2,'topup',$3,$4,$5)`, [pay.tenant_id, pay.user_id, e.amountMinor, pay.currency, pay.id]);
        notifyUser = { userId: pay.user_id as string, ok: true, amountMinor: e.amountMinor };
      }
      await audit(q, actor, { tenantId: pay.tenant_id as string, action: 'payment.captured', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { provider, receipt } });
      return done('applied', pay.id as string);
    }

    // Chargebacks: recorded and alerted; never an automatic debit of the customer. A lost case is booked as a loss.
    if (e.type === 'chargeback.opened' || e.type === 'chargeback.won' || e.type === 'chargeback.lost') {
      const pay = (await q.query<Row>('SELECT * FROM payments WHERE provider=$1 AND provider_ref=$2', [provider, e.providerRef])).rows[0];
      if (!pay) return done('unknown_payment', null);
      if (e.currency !== pay.currency || e.amountMinor <= 0 || e.amountMinor > num(pay.amount_minor)) {
        deps.alerts.alert(`payments.chargeback_amount.${pay.id}`, `Chargeback amount ${e.currency} ${e.amountMinor} is invalid for payment ${pay.id}`);
        return done('amount_mismatch', pay.id as string);
      }
      const open = (await q.query<Row>(`SELECT * FROM payment_disputes WHERE payment_id=$1 AND state='open' FOR UPDATE`, [pay.id])).rows[0];
      if (e.type === 'chargeback.opened') {
        if (open) return done('already_applied', pay.id as string);
        await q.query(`INSERT INTO payment_disputes (id,tenant_id,payment_id,provider,provider_case_ref,amount_minor,currency,reason,opened_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [newId('dsp'), pay.tenant_id, pay.id, provider, e.id, e.amountMinor, e.currency, e.detail ?? null, e.occurredAt]);
        deps.alerts.alert(`payments.chargeback.${pay.id}`, `Chargeback opened on payment ${pay.id} (${e.currency} ${(e.amountMinor / 100).toFixed(2)}); respond with evidence before the provider deadline`);
      } else {
        if (!open) return done('needs_review', pay.id as string);
        await q.query(`UPDATE payment_disputes SET state=$2, closed_at=$3 WHERE id=$1`, [open.id, e.type === 'chargeback.won' ? 'won' : 'lost', e.occurredAt]);
      }
      await audit(q, actor, { tenantId: pay.tenant_id as string, action: `payment.${e.type}`, category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { provider, amountMinor: e.amountMinor } });
      return done('applied', pay.id as string);
    }

    // Refund events reconcile the outbox (providers that complete refunds asynchronously).
    const op = (await q.query<Row>(`SELECT o.* FROM payment_operations o JOIN payments p ON p.id=o.payment_id WHERE p.provider=$1 AND (o.provider_ref=$2 OR p.provider_ref=$2) AND o.kind='refund' AND o.amount_minor=$3 ORDER BY o.created_at DESC LIMIT 1`,
      [provider, e.providerRef, e.amountMinor])).rows[0];
    if (!op) return done('unknown_payment', null);
    if (e.type === 'refund.failed') {
      deps.alerts.alert(`payments.refund_failed.${op.id}`, `Provider reports refund ${op.refund_id} failed; manual review required`);
      return done('needs_review', op.payment_id as string);
    }
    return done(op.state === 'done' ? 'already_applied' : 'needs_review', op.payment_id as string);
  });
  const n = notifyUser as { userId: string; ok: boolean; amountMinor: number } | null;
  if (n) {
    await notify(deps, { userId: n.userId, kind: 'receipts', title: n.ok ? 'Top-up received' : 'Top-up failed',
      body: n.ok ? `EC$ ${(n.amountMinor / 100).toFixed(2)} was added to your Tropos wallet.` : 'Your card payment did not go through. Nothing was charged; you can try again.', refType: 'payment', refId: res.paymentId ?? undefined });
  }
  return res;
}

export interface ReconciliationReport {
  date: string; provider: string; simulated: boolean;
  matched: number;
  missingAtProvider: { paymentId: string; providerRef: string; amountMinor: number }[];
  missingInTropos: { providerRef: string; kind: string; amountMinor: number }[];
  amountMismatches: { paymentId: string; providerRef: string; troposMinor: number; providerMinor: number }[];
  refundMismatches: { providerRef: string; troposMinor: number; providerMinor: number }[];
  /** Payments whose provider outcome is UNKNOWN (capture or top-up answer lost; still 'authorised' after the
   *  confirmation window). Listed for human review against the provider's records; never retried or settled here. */
  unconfirmed: { paymentId: string; sessionId: string | null; userId: string | null; amountMinor: number; currency: string; createdAt: string; status: 'outcome_unknown'; action: string }[];
  balanced: boolean;
}

/** Compare one UTC day of provider-settled payments with Tropos records (all tenants, or one). */
export async function reconcile(deps: Deps, date: string, tenantId?: string): Promise<ReconciliationReport> {
  const from = `${date}T00:00:00.000Z`;
  const to = new Date(Date.parse(from) + 86_400_000).toISOString();
  const confirmBefore = new Date(Math.min(Date.parse(to), deps.now().getTime()) - CAPTURE_UNCONFIRMED_MS).toISOString();
  const { pays, refunds, open } = await deps.db.sys(async (q) => ({
    open: (await q.query<Row>(`SELECT id, session_id, user_id, amount_minor, currency, created_at FROM payments WHERE provider=$1 AND status='authorised' AND created_at < $2 AND ($3::text IS NULL OR tenant_id=$3) ORDER BY created_at`,
      [deps.payments.key, confirmBefore, tenantId ?? null])).rows,
    pays: (await q.query<Row>(`SELECT id, provider_ref, amount_minor FROM payments WHERE provider=$1 AND status IN ('captured','partially_refunded','refunded') AND created_at >= $2 AND created_at < $3 AND ($4::text IS NULL OR tenant_id=$4)`,
      [deps.payments.key, from, to, tenantId ?? null])).rows,
    refunds: (await q.query<Row>(`SELECT p.provider_ref, sum(o.amount_minor) AS s FROM payment_operations o JOIN payments p ON p.id=o.payment_id WHERE p.provider=$1 AND o.kind='refund' AND o.state='done' AND o.processed_at >= $2 AND o.processed_at < $3 AND ($4::text IS NULL OR p.tenant_id=$4) GROUP BY p.provider_ref`,
      [deps.payments.key, from, to, tenantId ?? null])).rows,
  }));
  const lines = await deps.payments.settlement(date);
  const caps = new Map(lines.filter((l) => l.kind === 'capture').map((l) => [l.providerRef, l]));
  const known = new Set(pays.map((p) => p.provider_ref as string));
  const r: ReconciliationReport = { date, provider: deps.payments.key, simulated: deps.payments.simulated, matched: 0, missingAtProvider: [], missingInTropos: [], amountMismatches: [], refundMismatches: [], balanced: true,
    unconfirmed: open.map((p) => ({ paymentId: p.id as string, sessionId: (p.session_id as string) ?? null, userId: (p.user_id as string) ?? null, amountMinor: num(p.amount_minor), currency: p.currency as string,
      createdAt: new Date(p.created_at as string).toISOString(), status: 'outcome_unknown' as const,
      action: 'Check this payment in the provider\'s records (reference = paymentId); apply the provider\'s signed webhook or record a decision. It is never retried automatically and has no receipt until confirmed.' })) };
  for (const p of pays) {
    const l = caps.get(p.provider_ref as string);
    if (!l) r.missingAtProvider.push({ paymentId: p.id as string, providerRef: p.provider_ref as string, amountMinor: num(p.amount_minor) });
    else if (l.amountMinor !== num(p.amount_minor)) r.amountMismatches.push({ paymentId: p.id as string, providerRef: l.providerRef, troposMinor: num(p.amount_minor), providerMinor: l.amountMinor });
    else r.matched++;
  }
  // Provider lines for other tenants are out of scope when reconciling a single tenant.
  if (!tenantId) for (const l of caps.values()) if (!known.has(l.providerRef)) r.missingInTropos.push({ providerRef: l.providerRef, kind: l.kind, amountMinor: l.amountMinor });
  const provRefunds = new Map<string, number>();
  for (const l of lines.filter((x) => x.kind === 'refund')) provRefunds.set(l.providerRef, (provRefunds.get(l.providerRef) ?? 0) + l.amountMinor);
  for (const t of refunds) {
    const pv = provRefunds.get(t.provider_ref as string) ?? 0;
    if (pv !== num(t.s)) r.refundMismatches.push({ providerRef: t.provider_ref as string, troposMinor: num(t.s), providerMinor: pv });
  }
  r.balanced = !r.missingAtProvider.length && !r.missingInTropos.length && !r.amountMismatches.length && !r.refundMismatches.length && !r.unconfirmed.length;
  return r;
}

export function registerPayments(app: Hono<Env>, deps: Deps) {
  const Checkout = z.object({ amountMinor: z.number().int().min(1_000).max(100_000), idempotencyKey, returnUrl: z.string().url().max(300).optional() });
  // Hosted checkout for a wallet top-up. The wallet is credited only when the signed webhook confirms capture.
  app.post('/v1/wallet/topups/checkout', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Checkout);
    const out = await idempotent(deps, p, 'POST /v1/wallet/topups/checkout', req.idempotencyKey, req, async () => {
      const payId = newId('pay');
      const cur = await walletCurrency(deps, p.userId);
      const co = await deps.payments.createCheckout({ amountMinor: req.amountMinor, currency: cur, reference: payId, returnUrl: req.returnUrl ?? 'tropos://wallet', description: 'Tropos wallet top-up' });
      await deps.db.sys(async (q) => {
        await q.query(`INSERT INTO payments (id,tenant_id,user_id,provider,provider_ref,amount_minor,currency,status,created_at) VALUES ($1,'ten_public',$2,$3,$4,$5,$7,'authorised',$6)`, [payId, p.userId, deps.payments.key, co.providerRef, req.amountMinor, deps.now().toISOString(), cur]);
        await audit(q, c, { tenantId: 'ten_public', action: 'wallet.topup.checkout', category: 'money', targetType: 'payment', targetId: payId, detail: { amountMinor: req.amountMinor } });
      });
      return { status: 201, body: { paymentId: payId, checkoutUrl: co.checkoutUrl, expiresAt: co.expiresAt, status: 'pending', simulated: deps.payments.simulated } as unknown };
    });
    return c.json(out.body as object, out.status as 201);
  });

  app.get('/v1/payments/:id/status', async (c) => {
    const p = requireAuth(c);
    const r = (await deps.db.sys((q) => q.query<Row>(`SELECT p.id, p.user_id, p.status, p.receipt_number, (p.under_review_since IS NOT NULL) AS under_review
      FROM payments p WHERE p.id=$1`, [c.req.param('id')]))).rows[0];
    if (!r || r.user_id !== p.userId) throw new ApiError('not_found', 'payment not found');
    return c.json({ id: r.id, status: r.status === 'authorised' ? 'pending' : r.under_review ? 'under_review' : r.status, receiptNumber: r.receipt_number ?? null });
  });

  // Provider → Tropos. Unauthenticated by design: authenticity comes from the HMAC signature only.
  app.post('/v1/payments/webhooks/:provider', async (c) => {
    const provider = c.req.param('provider');
    if (provider !== deps.payments.key) throw new ApiError('not_found', 'unknown payment provider');
    const raw = await c.req.text();
    // Provider-specific secrets; during rotation both the current and the previous secret verify.
    const secrets = webhookSecrets(process.env, provider, deps.cfg.PAYMENT_WEBHOOK_SECRET);
    let e: ReturnType<typeof deps.payments.verifyWebhook> = null;
    for (const secret of secrets) { e = deps.payments.verifyWebhook(raw, { 'x-tropos-signature': c.req.header('x-tropos-signature') }, secret, deps.now()); if (e) break; }
    if (!e) {
      deps.log.warn('payment webhook rejected', { provider, reason: 'signature_or_payload' });
      await recordSecurityEvent(deps, { kind: 'webhook.signature_invalid', ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS), detail: { provider } });
      throw new ApiError('unauthenticated', 'invalid webhook signature');
    }
    const r = await applyWebhook(deps, provider, e);
    return c.json({ received: true, outcome: r.outcome });
  });

  // Simulator only: plays the provider's role after the payer "completes" hosted checkout.
  const Complete = z.object({ paymentId: z.string().min(3).max(64), outcome: z.enum(['captured', 'failed']) });
  app.post('/v1/payments/sandbox/complete', async (c) => {
    if (!deps.payments.simulated || deps.cfg.TROPOS_ENV === 'production') throw new ApiError('not_found', 'not available');
    const p = requireAuth(c);
    const req = await body(c, Complete);
    const pay = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM payments WHERE id=$1', [req.paymentId]))).rows[0];
    if (!pay || pay.user_id !== p.userId) throw new ApiError('not_found', 'payment not found');
    const ev: WebhookEvent = { id: `evt_${newId('sbx')}`, type: req.outcome === 'captured' ? 'payment.captured' : 'payment.failed', providerRef: pay.provider_ref as string, amountMinor: num(pay.amount_minor), currency: pay.currency as string, occurredAt: deps.now().toISOString() };
    const raw = JSON.stringify(ev);
    const secret = webhookSecrets(process.env, deps.payments.key, deps.cfg.PAYMENT_WEBHOOK_SECRET)[0]!;
    const verified = deps.payments.verifyWebhook(raw, { 'x-tropos-signature': signWebhook(secret, raw, deps.now()) }, secret, deps.now());
    if (!verified) throw new ApiError('unprocessable', 'sandbox signature failed');
    if (req.outcome === 'captured') (deps.payments as { ledger?: { providerRef: string; kind: 'capture'; amountMinor: number; currency: string; settledAt: string }[] }).ledger?.push({ providerRef: ev.providerRef, kind: 'capture', amountMinor: ev.amountMinor, currency: ev.currency, settledAt: deps.now().toISOString() });
    const r = await applyWebhook(deps, deps.payments.key, verified);
    return c.json({ outcome: r.outcome, eventId: ev.id });
  });

  const Recon = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), tenantId: z.string().min(3).max(64) });
  app.get('/v1/payments/reconciliation', async (c) => {
    const p = requireAuth(c);
    const q = Recon.safeParse({ date: c.req.query('date'), tenantId: c.req.query('tenantId') });
    if (!q.success) throw new ApiError('bad_request', 'date (YYYY-MM-DD) and tenantId are required');
    if (!wholeOrg(p, 'payments.reconcile', q.data.tenantId)) throw new ApiError('forbidden', 'payments.reconcile required for this organisation');
    return c.json(await reconcile(deps, q.data.date, q.data.tenantId));
  });
}
