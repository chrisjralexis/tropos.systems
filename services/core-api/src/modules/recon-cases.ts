// Payment reconciliation cases (Phase 6.2 §11) — provider-neutral. A payment whose provider outcome is unknown
// (status 'authorised' past the confirmation window: the capture or top-up answer was lost) is investigated through a
// case with an append-only history (migration 0033):
//   open → search (our references, at the provider if a lookup exists) → evidence (from the PROVIDER: settlement
//   report, portal record, signed webhook, or the simulated provider) → discrepancy detection → escalate → resolve.
// Resolution rules:
//   * only on provider evidence whose status decides the case (captured → capture confirmed; declined / not found →
//     not captured); "unknown" never resolves;
//   * never when the evidence's amount or currency differs from the payment (escalate instead);
//   * by a different person from the one who recorded that evidence (four eyes);
//   * applied once: the payment must still be 'authorised'; a top-up credit is protected by the 0021 unique index.
// Nothing here retries a capture, re-sends a charger command or marks a payment paid on an operator's statement.
import type { Hono } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { cut, stillIs, arg, audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import { wholeOrg, type Principal } from '../auth/principal';
import type { Queryable } from '../db/db';
import { allocateReceipt } from '../services/payments';
import { CAPTURE_UNCONFIRMED_MS } from '../services/charging';

type Row = Record<string, unknown>;
const EVIDENCE_SOURCES = ['provider_settlement_report', 'provider_portal_record', 'signed_webhook'] as const;

export function registerReconCases(app: Hono<Env>, deps: Deps) {
  const cutoff = () => new Date(deps.now().getTime() - CAPTURE_UNCONFIRMED_MS).toISOString();
  /** The payment, if the caller holds payments.reconcile for its organisation; otherwise 404 (no existence leak). */
  async function paymentFor(p: Principal, id: string) {
    const pay = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM payments WHERE id=$1', [id]))).rows[0];
    if (!pay || !wholeOrg(p, 'payments.reconcile', pay.tenant_id as string)) throw notFound('payment');
    return pay;
  }
  async function caseFor(p: Principal, id: string) {
    const k = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM payment_recon_cases WHERE id=$1', [id]))).rows[0];
    if (!k || !wholeOrg(p, 'payments.reconcile', k.tenant_id as string)) throw notFound('reconciliation case');
    return k;
  }
  const event = (q: Queryable, k: Row, kind: string, actor: string, detail: object) =>
    q.query('INSERT INTO payment_recon_events (case_id, tenant_id, kind, actor_user_id, at, detail) VALUES ($1,$2,$3,$4,$5,$6)', [k.id, k.tenant_id, kind, actor, deps.now().toISOString(), JSON.stringify(detail)]);
  /** Compare provider evidence with the payment. Amount, currency and — when the payment already carries the
   *  provider's reference (from the authorisation answer) — the provider reference must all match; a different
   *  reference means the evidence is about another transaction, however similar the amount. */
  const discrepancy = (pay: Row, ev: { amountMinor: number | null; currency: string | null; providerRef?: string | null }) => {
    const out: string[] = [];
    if (ev.providerRef && pay.provider_ref && ev.providerRef !== pay.provider_ref) out.push(`provider reference: Tropos ${pay.provider_ref}, provider ${ev.providerRef}`);
    if (ev.amountMinor != null && ev.amountMinor !== num(pay.amount_minor)) out.push(`amount: Tropos ${num(pay.amount_minor)}, provider ${ev.amountMinor} (minor units)`);
    if (ev.currency && ev.currency !== pay.currency) out.push(`currency: Tropos ${pay.currency}, provider ${ev.currency}`);
    return out;
  };

  /**
   * Phase 6.5: an unresolved LATE CAPTURE — a signed "captured" event held as needs_review for a payment recorded
   * failed or declined, received after the payment's last resolved case (if any). Such a payment may have money at the
   * provider that Tropos does not record, so it needs a person to settle it through an exception case. Returns the
   * latest such event, or null.
   */
  const lateCapture = async (q: Queryable, pay: Row): Promise<{ eventId: string; receivedAt: string } | null> => {
    // Phase 6.6: the payment's own flag (migration 0036) is the single source of truth; it is set by the webhook
    // handler and cleared when an exception case settles it. (6.5 compared timestamps, which failed when the late
    // event and the earlier resolution carried the same instant.) The latest held event is returned for the record.
    if ((pay.status !== 'failed' && pay.status !== 'declined') || !pay.under_review_since) return null;
    const w = (await q.query<Row>(`SELECT event_id, received_at FROM payment_webhooks WHERE provider=$1 AND payload->>'providerRef' = $2 AND event_type='payment.captured' AND outcome='needs_review' ORDER BY received_at DESC LIMIT 1`, [pay.provider, pay.provider_ref])).rows[0];
    return { eventId: (w?.event_id as string) ?? 'unknown', receivedAt: iso(w?.received_at ?? pay.under_review_since)! };
  };


  // Payments whose provider outcome is unknown, with any open case.
  app.get('/v1/payments/unconfirmed', async (c) => {
    const p = requireAuth(c);
    const tenantId = arg(z.string().min(1), c.req.query('tenantId'));
    if (!wholeOrg(p, 'payments.reconcile', tenantId)) throw new ApiError('forbidden', 'payments.reconcile required for this organisation');
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT p.id, p.session_id, p.user_id, p.amount_minor, p.currency, p.provider, p.provider_ref, p.created_at, k.id case_id, k.state case_state
      FROM payments p LEFT JOIN payment_recon_cases k ON k.payment_id=p.id AND k.state <> 'resolved'
      WHERE p.tenant_id=$1 AND p.status='authorised' AND p.created_at < $2 ORDER BY p.created_at`, [tenantId, cutoff()]))).rows;
    // Phase 6.5: plus payments recorded failed/declined that have an unresolved late capture (exception cases).
    const exceptions = await deps.db.sys(async (q) => {
      const cands = (await q.query<Row>(`SELECT p.*, k.id case_id, k.state case_state FROM payments p
         LEFT JOIN payment_recon_cases k ON k.payment_id=p.id AND k.state <> 'resolved'
         WHERE p.tenant_id=$1 AND p.status IN ('failed','declined') AND p.under_review_since IS NOT NULL ORDER BY p.under_review_since`, [tenantId])).rows;
      const out: Row[] = [];
      for (const x of cands) { const lc = await lateCapture(q, x); if (lc) out.push({ ...x, late: lc }); }
      return out;
    });
    const item = (x: Row) => ({ paymentId: x.id, sessionId: x.session_id ?? null, kind: x.session_id ? 'charging session (card)' : 'wallet top-up', amount: { amountMinor: num(x.amount_minor), currency: x.currency },
      provider: x.provider, providerRef: x.provider_ref ?? null, createdAt: iso(x.created_at), case: x.case_id ? { id: x.case_id, state: x.case_state } : null });
    return c.json({ data: [...rows.map((x) => ({ ...item(x), exception: null, recordedStatus: 'authorised' })),
      ...exceptions.map((x) => ({ ...item(x), exception: 'late_capture_after_failure', recordedStatus: x.status, lateEvent: x.late }))],
      note: 'Outcome unknown: the provider may or may not have taken the money. Never retried automatically; no receipt until provider evidence resolves it. Exceptions: the provider reported a capture after Tropos recorded the payment as failed; nothing was credited; settle through an exception case.' });
  });

  app.post('/v1/payments/:id/recon-cases', async (c) => {
    const p = requireAuth(c);
    const pay = await paymentFor(p, c.req.param('id'));
    const unknownOutcome = pay.status === 'authorised' && iso(pay.created_at)! < cutoff();
    const id = newId('rcn');
    await deps.db.sys(async (q) => {
      // Phase 6.5: a payment recorded failed/declined with an unresolved late capture may also be investigated
      // (an EXCEPTION case). Anything else has a final, uncontested outcome and needs no case.
      const late = unknownOutcome ? null : await lateCapture(q, pay);
      if (!unknownOutcome && !late) throw new ApiError('conflict', 'only a payment whose provider outcome is unknown (authorised past the confirmation window), or one with a capture reported after it was recorded failed, needs a reconciliation case');
      const k = { id, tenant_id: pay.tenant_id };
      await q.query(`INSERT INTO payment_recon_cases (id, tenant_id, payment_id, state, opened_by, opened_at) VALUES ($1,$2,$3,'open',$4,$5)`, [id, pay.tenant_id, pay.id, p.userId, deps.now().toISOString()]);
      await event(q, k, 'opened', p.userId, { paymentId: pay.id, amountMinor: num(pay.amount_minor), currency: pay.currency, references: [pay.id, pay.session_id].filter(Boolean),
        ...(late ? { exception: 'late_capture_after_failure', recordedStatus: pay.status, lateEventId: late.eventId, lateEventReceivedAt: late.receivedAt } : {}) });
      await audit(q, c, { tenantId: pay.tenant_id as string, action: 'payment.recon_case.opened', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { caseId: id } });
    }).catch((e) => { if ((e as { code?: string }).code === '23505') throw new ApiError('conflict', 'this payment already has an open reconciliation case'); throw e; });
    return c.json({ id, state: 'open' }, 201);
  });

  app.get('/v1/payments/recon-cases', async (c) => {
    const p = requireAuth(c);
    const tenantId = arg(z.string().min(1), c.req.query('tenantId'));
    if (!wholeOrg(p, 'payments.reconcile', tenantId)) throw new ApiError('forbidden', 'payments.reconcile required for this organisation');
    const { rows, truncated } = cut((await deps.db.tx({ tenantIds: [tenantId], userId: p.userId }, (q) => q.query<Row>(`SELECT k.*, p.amount_minor, p.currency, p.status payment_status FROM payment_recon_cases k JOIN payments p ON p.id=k.payment_id WHERE k.tenant_id=$1
      ORDER BY (k.state='resolved'), k.opened_at DESC, k.id LIMIT 201`, [tenantId]))).rows);
    return c.json({ truncated, data: rows.map(dto) });
  });

  app.get('/v1/payments/recon-cases/:id', async (c) => {
    const p = requireAuth(c);
    const k = await caseFor(p, c.req.param('id'));
    const r = await deps.db.tx({ tenantIds: [k.tenant_id as string], userId: p.userId }, async (q) => ({
      k: (await q.query<Row>('SELECT k.*, p.amount_minor, p.currency, p.status payment_status, p.session_id, p.provider_ref, p.receipt_number FROM payment_recon_cases k JOIN payments p ON p.id=k.payment_id WHERE k.id=$1', [k.id])).rows[0]!,
      events: (await q.query<Row>('SELECT * FROM payment_recon_events WHERE case_id=$1 ORDER BY id', [k.id])).rows,
    }));
    return c.json({ ...dto(r.k), sessionId: r.k.session_id ?? null, providerRef: r.k.provider_ref ?? null, receiptNumber: r.k.receipt_number ?? null,
      events: r.events.map((e) => ({ kind: e.kind, actorIsYou: e.actor_user_id === p.userId, actor: e.actor_system ? `system: ${e.actor_system}` : 'person', at: iso(e.at), detail: e.detail })) });
  });

  // Search at the provider by OUR references (payment id, and the session id used as the capture reference).
  app.post('/v1/payments/recon-cases/:id/lookup', async (c) => {
    const p = requireAuth(c);
    const k = await caseFor(p, c.req.param('id'));
    if (k.state === 'resolved') throw new ApiError('conflict', 'the case is resolved');
    const pay = await paymentFor(p, k.payment_id as string);
    if (!deps.payments.lookup) throw new ApiError('conflict', 'this payment provider has no verified lookup; record evidence from the provider\'s own records instead');
    const refs = [pay.id as string, pay.session_id as string].filter(Boolean);
    const found: ({ reference: string } & import('../integrations/payments/types').ProviderLookup)[] = [];
    for (const ref of refs) found.push({ reference: ref, ...(await deps.payments.lookup(ref)) });
    // Phase 6.6: our references may find SEVERAL provider records. If they disagree (status, amount, currency or
    // provider reference) the outcome is a conflict: every record is kept in the history, the evidence is recorded as
    // "unknown" (so neither resolution can be applied on it), and a discrepancy is raised for escalation. Before, the
    // first match was taken and the others were silently discarded.
    const hits = found.filter((f) => f.found);
    const differs = (k: 'status' | 'amountMinor' | 'currency' | 'providerRef') => new Set(hits.map((x) => String(x[k]))).size > 1;
    const fields = (['status', 'amountMinor', 'currency', 'providerRef'] as const).filter(differs);
    const conflict = hits.length > 1 && fields.length > 0;
    const hit = conflict ? null : hits[0] ?? null;
    const disc = conflict ? [`provider records disagree (${fields.join(', ')}): ${hits.map((x) => `${x.reference} → ${x.status}${x.amountMinor != null ? ` ${x.amountMinor} ${x.currency ?? ''}`.trimEnd() : ''}`).join('; ')}; escalate to the provider`]
      : hit ? discrepancy(pay, hit) : [];
    await deps.db.sys(async (q) => {
      await event(q, k, 'search', p.userId, { provider: deps.payments.key, references: refs, results: found.map((f) => ({ reference: f.reference, found: f.found, status: f.status, providerRef: f.providerRef, amountMinor: f.amountMinor, currency: f.currency })) });
      await event(q, k, 'evidence', p.userId, { source: deps.payments.simulated ? 'simulated_provider' : 'provider_api', providerStatus: conflict ? 'unknown' : hit?.status ?? 'not_found', providerRef: hit?.providerRef ?? null,
        amountMinor: hit?.amountMinor ?? null, currency: hit?.currency ?? null, documentRef: `lookup ${deps.payments.key} ${deps.now().toISOString()}`, simulated: deps.payments.simulated, discrepancy: disc,
        ...(conflict ? { conflictingRecords: hits } : {}) });
      if (disc.length) await event(q, k, 'discrepancy', p.userId, { differences: disc });
    });
    return c.json({ results: found, discrepancy: disc, conflict, simulated: deps.payments.simulated });
  });

  const Evidence = z.object({ source: z.enum(EVIDENCE_SOURCES), providerStatus: z.enum(['captured', 'declined', 'not_found', 'unknown']), providerRef: z.string().max(120).optional(),
    amountMinor: z.number().int().min(0).optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(), documentRef: z.string().min(3).max(300), note: z.string().max(1000).optional() });
  app.post('/v1/payments/recon-cases/:id/evidence', async (c) => {
    const p = requireAuth(c);
    const k = await caseFor(p, c.req.param('id'));
    const req = await body(c, Evidence);
    if (k.state === 'resolved') throw new ApiError('conflict', 'the case is resolved');
    if (req.providerStatus === 'captured' && (req.amountMinor == null || !req.currency || !req.providerRef)) throw new ApiError('bad_request', 'evidence of a capture needs the provider reference, amount and currency as the provider recorded them');
    const pay = await paymentFor(p, k.payment_id as string);
    const disc = discrepancy(pay, { amountMinor: req.amountMinor ?? null, currency: req.currency ?? null, providerRef: req.providerRef ?? null });
    await deps.db.sys(async (q) => {
      await event(q, k, 'evidence', p.userId, { ...req, simulated: false, discrepancy: disc });
      if (disc.length) await event(q, k, 'discrepancy', p.userId, { differences: disc });
    });
    return c.json({ recorded: true, discrepancy: disc }, 201);
  });

  const Escalate = z.object({ reason: z.string().trim().min(10).max(1000) });
  app.post('/v1/payments/recon-cases/:id/escalate', async (c) => {
    const p = requireAuth(c);
    const k = await caseFor(p, c.req.param('id'));
    const req = await body(c, Escalate);
    if (k.state !== 'open') throw new ApiError('conflict', `a case that is ${k.state} cannot be escalated`);
    await deps.db.sys(async (q) => {
      await stillIs(q, 'payment_recon_cases.state', k.id as string, 'open');
      await q.query(`UPDATE payment_recon_cases SET state='escalated' WHERE id=$1`, [k.id]);
      await event(q, k, 'escalated', p.userId, { reason: req.reason });
      await audit(q, c, { tenantId: k.tenant_id as string, action: 'payment.recon_case.escalated', category: 'money', targetType: 'payment', targetId: k.payment_id as string, detail: { caseId: k.id } });
    });
    return c.json({ id: k.id, state: 'escalated' });
  });

  const Resolve = z.object({ resolution: z.enum(['capture_confirmed', 'not_captured_confirmed']), note: z.string().trim().min(10).max(1000) });
  app.post('/v1/payments/recon-cases/:id/resolve', async (c) => {
    const p = requireAuth(c);
    const k0 = await caseFor(p, c.req.param('id'));
    const req = await body(c, Resolve);
    const out = await deps.db.sys(async (q) => {
      const k = (await q.query<Row>('SELECT * FROM payment_recon_cases WHERE id=$1 FOR UPDATE', [k0.id])).rows[0]!;
      if (k.state === 'resolved') throw new ApiError('conflict', 'the case is already resolved');
      // Evidence counts from the latest escalation on: escalating hands the question to the provider, whose answer
      // then decides (the earlier records stay in the history, unchanged).
      const esc = (await q.query<Row>(`SELECT max(id) AS id FROM payment_recon_events WHERE case_id=$1 AND kind='escalated'`, [k.id])).rows[0]?.id;
      const all = (await q.query<Row>(`SELECT * FROM payment_recon_events WHERE case_id=$1 AND kind='evidence' AND id > coalesce($2::bigint, 0) ORDER BY id`, [k.id, esc ?? null])).rows;
      const ev = all.at(-1);
      // The latest evidence decides only if no earlier evidence points the other way: a "captured" record and a
      // "declined/not found" record for the same payment are a conflict for the provider to settle (escalate), not
      // something the most recent entry silently overrides. Corrections of amount or reference (same outcome) are fine.
      const outcomes = new Set(all.map((e) => (e.detail as { providerStatus?: string }).providerStatus).map((st) => (st === 'captured' ? 'captured' : st === 'declined' || st === 'not_found' ? 'not_captured' : null)).filter(Boolean));
      if (outcomes.size > 1) throw new ApiError('conflict', 'conflicting provider evidence (one record shows a capture, another shows none); escalate to the provider and resolve on its settlement answer');
      if (!ev) throw new ApiError('conflict', 'record provider evidence before resolving; an operator statement is not evidence');
      const d = ev.detail as { providerStatus: string; providerRef: string | null; amountMinor: number | null; currency: string | null; discrepancy: string[] };
      if (ev.actor_user_id === p.userId) throw new ApiError('forbidden', 'four eyes: the case is resolved by someone other than the person who recorded the evidence');
      if (d.discrepancy?.length) throw new ApiError('conflict', `the provider evidence differs from the payment (${d.discrepancy.join('; ')}); escalate to the provider instead of resolving`);
      const expected = d.providerStatus === 'captured' ? 'capture_confirmed' : ['declined', 'not_found'].includes(d.providerStatus) ? 'not_captured_confirmed' : null;
      if (!expected) throw new ApiError('conflict', 'the provider outcome is still unknown; the case cannot be resolved');
      if (expected !== req.resolution) throw new ApiError('conflict', `the evidence shows "${d.providerStatus}", which supports ${expected}, not ${req.resolution}`);
      const pay = (await q.query<Row>('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [k.payment_id])).rows[0]!;
      const opened = (await q.query<Row>(`SELECT detail FROM payment_recon_events WHERE case_id=$1 AND kind='opened' ORDER BY id LIMIT 1`, [k.id])).rows[0]?.detail as { exception?: string; recordedStatus?: string } | undefined;
      const exception = opened?.exception === 'late_capture_after_failure';
      if (exception) {
        // Phase 6.5 exception rules. The payment must still be in the status the case was opened for (a concurrent
        // change wins and this approval fails). The signed webhook that raised the contradiction is not enough: the
        // outcome needs INDEPENDENT provider evidence (settlement report or portal record). And "not found" does not
        // settle it: a signed capture exists, so only the provider's explicit decline (or capture) decides.
        if (pay.status !== opened?.recordedStatus) throw new ApiError('conflict', `the payment is now ${pay.status}; it changed since the exception case was opened`);
        if ((ev.detail as { source?: string }).source === 'signed_webhook') throw new ApiError('conflict', 'a capture reported after failure must be confirmed by independent provider evidence (a settlement report or portal record), not by the webhook alone');
        if (d.providerStatus === 'not_found') throw new ApiError('conflict', '"not found" does not settle a reported capture; obtain the provider\'s explicit decline or capture');
      } else if (pay.status !== 'authorised') throw new ApiError('conflict', `the payment is already ${pay.status}; nothing to apply`);
      let receipt: string | null = null;
      if (req.resolution === 'capture_confirmed') {
        receipt = await allocateReceipt(q, pay.tenant_id as string, deps.now());
        // Exception: a CORRECTION from failed/declined to captured, applied once under the row lock; the earlier
        // status stays in the audit trail and the case history. Normal case: authorised → captured.
        const from = exception ? [pay.status as string] : ['authorised'];
        const upd = await q.query(`UPDATE payments SET status='captured', provider_ref=coalesce(provider_ref, $2), receipt_number=$3 WHERE id=$1 AND status = ANY($4::text[]) RETURNING id`, [pay.id, d.providerRef, receipt, from]);
        if (!upd.rows.length) throw new ApiError('conflict', 'the payment changed while resolving; nothing was applied');
        if (!pay.session_id && pay.user_id) {
          // A wallet top-up the provider confirms: credit once (ledger_entries unique per payment, migration 0021).
          await q.query(`INSERT INTO wallets (user_id, tenant_id, currency, balance_minor) VALUES ($1,'ten_public',$2,0) ON CONFLICT DO NOTHING`, [pay.user_id, pay.currency]);
          await q.query('UPDATE wallets SET balance_minor = balance_minor + $2 WHERE user_id=$1', [pay.user_id, num(pay.amount_minor)]);
          await q.query(`INSERT INTO ledger_entries (tenant_id,user_id,kind,amount_minor,currency,payment_id) VALUES ($1,$2,'topup',$3,$4,$5)`, [pay.tenant_id, pay.user_id, num(pay.amount_minor), pay.currency, pay.id]);
        }
      } else if (!exception) {
        await q.query(`UPDATE payments SET status='failed' WHERE id=$1 AND status='authorised'`, [pay.id]);
      } // exception + not captured: the payment stays as recorded (failed/declined); the contradiction is closed.
      await q.query(`UPDATE payment_recon_cases SET state='resolved', resolution=$2, resolved_by=$3, resolved_at=$4 WHERE id=$1`, [k.id, req.resolution, p.userId, deps.now().toISOString()]);
      if (exception) await q.query(`UPDATE payments SET under_review_since = NULL WHERE id=$1`, [pay.id]);   // settled either way (0036)
      await event(q, k, 'resolved', p.userId, { resolution: req.resolution, note: req.note, basedOnEvidenceId: Number(ev.id), receiptNumber: receipt });
      await audit(q, c, { tenantId: k.tenant_id as string, action: `payment.recon_case.${req.resolution}`, category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { caseId: k.id, receipt } });
      const correction = exception && req.resolution === 'capture_confirmed' ? { from: pay.status as string, to: 'captured' } : null;
      if (correction) await audit(q, c, { tenantId: k.tenant_id as string, action: 'payment.correction.late_capture', category: 'money', targetType: 'payment', targetId: pay.id as string, detail: { caseId: k.id, ...correction, receipt, basedOnEvidenceId: Number(ev.id) } });
      return { receipt, paymentStatus: req.resolution === 'capture_confirmed' ? 'captured' : exception ? (pay.status as string) : 'failed', correction };
    });
    return c.json({ id: k0.id, state: 'resolved', resolution: req.resolution, ...out });
  });
}

function dto(k: Row) {
  return { id: k.id, paymentId: k.payment_id, tenantId: k.tenant_id, state: k.state, resolution: k.resolution ?? null, openedAt: iso(k.opened_at), resolvedAt: iso(k.resolved_at),
    amount: k.amount_minor == null ? null : { amountMinor: num(k.amount_minor), currency: k.currency }, paymentStatus: k.payment_status ?? null };
}
