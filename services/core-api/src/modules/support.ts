// Support, disputes and driver refund requests.
// A dispute is a support case linked to a session/payment. Operators decide
// (refund | decline) with a reason; refunds go through the payment outbox.
import { effectivePaymentStatusSql } from '../services/payments';
import { notify } from './driver';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { SupportCaseRequest, formatMoney, money, permissionsFor, type CurrencyCode, type Role } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, actorOf, audit, body, iso, newId, num, requireAuth, sessionWh } from './common';
import { ctxFor, hasPerm, siteAllowed, siteCondition, wholeOrg, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { decideRefund, processOutbox } from '../services/payments';

type Row = Record<string, unknown>;
/** The payment a case is about: the one it names, otherwise the latest one of its session. */
const CASE_PAYMENT_CURRENCY = `(SELECT p.currency FROM payments p WHERE p.id = sc.payment_id OR (sc.payment_id IS NULL AND p.session_id = sc.session_id) ORDER BY p.created_at DESC LIMIT 1)`;

/** A case about a site is for whoever may act on that site; one that names no site is for the whole organisation. */
const mayHandle = (p: Principal, sc: Row, perm: 'support.manage' | 'payments.refund' = 'support.manage') =>
  (sc.site_id ? siteAllowed(p, perm, sc.tenant_id as string, sc.site_id as string) : wholeOrg(p, perm, sc.tenant_id as string));

export function registerSupport(app: Hono<Env>, deps: Deps) {
  /** `onlyOpen`: the case is the only open one of its session. Two requests at the same moment both saw none and both made one; the lock lets the second one look again. */
  async function createCase(c: Context<Env, any>, fields: { onlyOpen?: boolean; tenantId: string; reporter: string; category: string; siteId?: string | null; sessionId?: string | null; paymentId?: string | null; description: string; requestedAmountMinor?: number | null; channel?: string }) {
    const id = newId('sup');
    await deps.db.sys(async (q) => {
      if (fields.onlyOpen) {
        await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`refund-request:${fields.sessionId}`]);
        const open = (await q.query<Row>(`SELECT id FROM support_cases WHERE session_id=$1 AND state NOT IN ('resolved','closed')`, [fields.sessionId])).rows[0];
        if (open) throw new ApiError('conflict', 'a request for this session is already open', { caseId: open.id });
      }
      await q.query(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,site_id,session_id,payment_id,description,requested_amount_minor,channel) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [id, fields.tenantId, fields.reporter, fields.category, fields.siteId ?? null, fields.sessionId ?? null, fields.paymentId ?? null, fields.description, fields.requestedAmountMinor ?? null, fields.channel ?? 'in_app']);
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'created',$4)`, [id, fields.tenantId, fields.reporter, fields.description]);
      await audit(q, c, { tenantId: fields.tenantId, action: fields.requestedAmountMinor ? 'support.refund_request.created' : 'support.case.created', category: 'support', targetType: 'support_case', targetId: id });
    });
    return id;
  }

  // Driver (or anyone signed in) reports an issue; routed to the site's operator.
  app.post('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SupportCaseRequest);
    let tenantId = 'ten_reap';
    if (req.siteId) {
      const s = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT tenant_id FROM sites WHERE id=$1', [req.siteId]))).rows[0];
      if (!s) throw notFound('site');
      tenantId = s.tenant_id as string;
    }
    if (req.sessionId) {
      const s = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT tenant_id, user_id FROM charging_sessions WHERE id=$1', [req.sessionId]))).rows[0];
      if (!s || s.user_id !== p.userId) throw notFound('session');
      tenantId = s.tenant_id as string;
    }
    const id = await createCase(c, { tenantId, reporter: p.userId, category: req.category, siteId: req.siteId, sessionId: req.sessionId, description: req.description });
    return c.json({ id, state: 'open', routedTo: tenantId }, 201);
  });

  // Driver requests a refund for their own completed session.
  const RefundReq = z.object({ amountMinor: z.number().int().positive().max(10_000_000), reason: z.string().trim().min(5).max(1000) });
  app.post('/v1/sessions/:id/refund-request', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, RefundReq);
    // Ownership is checked on the session (RLS: own sessions); the payment belongs to the operator, so it is read privileged.
    const s0 = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT * FROM charging_sessions WHERE id=$1', [c.req.param('id')]))).rows[0];
    const pay = s0 && s0.user_id === p.userId ? (await deps.db.sys((q) => q.query<Row>('SELECT id, amount_minor FROM payments WHERE session_id=$1 ORDER BY created_at DESC LIMIT 1', [s0.id]))).rows[0] : undefined;
    const s: Row | undefined = s0 ? { ...s0, payment_id: pay?.id ?? null, paid: pay?.amount_minor ?? null } : undefined;
    if (!s || s.user_id !== p.userId) throw notFound('session');
    if (s.state !== 'completed' || !s.payment_id) throw new ApiError('conflict', 'only completed, paid sessions can be disputed');
    if (req.amountMinor > num(s.paid)) throw new ApiError('unprocessable', 'requested amount exceeds what was paid', { paidMinor: num(s.paid) });
    const id = await createCase(c, { onlyOpen: true, tenantId: s.tenant_id as string, reporter: p.userId, category: 'billing', siteId: s.site_id as string, sessionId: s.id as string, paymentId: s.payment_id as string, description: req.reason, requestedAmountMinor: req.amountMinor });
    return c.json({ id, state: 'open', routedTo: s.tenant_id }, 201);
  });

  app.get('/v1/support/cases/mine', async (c) => {
    const p = requireAuth(c);
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT sc.id, sc.category, sc.session_id, sc.state, sc.decision, sc.decision_reason, sc.requested_amount_minor, sc.created_at, sc.updated_at, ${CASE_PAYMENT_CURRENCY} AS currency FROM support_cases sc WHERE sc.reporter_user_id=$1 ORDER BY (sc.state IN ('resolved','closed')), sc.created_at DESC, sc.id LIMIT 201`, [p.userId]))).rows);
    return c.json({ truncated, data: rows.map((r) => ({ id: r.id, category: r.category, sessionId: r.session_id, state: r.state, decision: r.decision, decisionReason: r.decision_reason,
      requestedAmountMinor: r.requested_amount_minor == null ? null : num(r.requested_amount_minor), currency: (r.currency as string) ?? null, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) })) });
  });

  // Operator inbox (support.manage). Reporter identity is a display name only.
  app.get('/v1/support/cases', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'support.manage')) throw new ApiError('forbidden', 'support.manage required');
    const kind = c.req.query('kind'); // 'disputes' → billing cases with money attached
    const args: unknown[] = [kind === 'disputes' ? 'x' : null];
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'support.manage'), (q) => q.query<Row>(
      `SELECT sc.*, st.name AS site_name, cs.meter_start_wh, cs.meter_stop_wh, cs.gross_minor, cs.state AS session_state, cs.failure_reason,
         pay.amount_minor AS paid_minor, pay.currency AS currency, ${effectivePaymentStatusSql('pay')} AS payment_status, pay.receipt_number,
         (SELECT coalesce(sum(amount_minor),0) FROM refunds r WHERE r.payment_id=pay.id AND r.state IN ('approved','processed')) AS refunded_minor
       FROM support_cases sc LEFT JOIN sites st ON st.id=sc.site_id LEFT JOIN charging_sessions cs ON cs.id=sc.session_id
       LEFT JOIN payments pay ON pay.id = coalesce(sc.payment_id, (SELECT id FROM payments WHERE session_id=sc.session_id ORDER BY created_at DESC LIMIT 1))
       WHERE ($1::text IS NULL OR (sc.category='billing' AND pay.id IS NOT NULL)) AND ${siteCondition(p, 'support.manage', args, 'sc.site_id', 'sc.tenant_id')} ORDER BY (sc.state IN ('resolved','closed')), sc.created_at DESC, sc.id LIMIT 201`, args))).rows);
    const reporters = await deps.db.sys((q) => q.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [[...new Set(rows.flatMap((r) => [r.reporter_user_id, r.assignee_user_id]).filter(Boolean))]]));
    const name = new Map(reporters.rows.map((u) => [u.id, u.display_name]));
    const now = deps.now().getTime();
    return c.json({ truncated, data: rows.map((r) => ({
      id: r.id, tenantId: r.tenant_id, category: r.category, channel: r.channel, state: r.state, siteId: r.site_id, siteName: r.site_name ?? null,
      sessionId: r.session_id, reporter: name.get(r.reporter_user_id) ?? 'Unknown', description: r.description,
      requestedAmountMinor: r.requested_amount_minor == null ? null : num(r.requested_amount_minor),
      /** Of every amount in this case: the currency of the payment. null when nothing was paid (B57). */
      currency: (r.currency as string) ?? null,
      paidMinor: r.paid_minor == null ? null : num(r.paid_minor), refundedMinor: num(r.refunded_minor), paymentStatus: r.payment_status ?? null, receiptNumber: r.receipt_number ?? null,
      evidence: r.session_id ? { energyKwh: ((wh) => (wh == null ? null : wh / 1000))(sessionWh(r.meter_start_wh, r.meter_stop_wh)), sessionState: r.session_state, failureReason: r.failure_reason ?? null, source: 'measured' } : null,
      assigneeUserId: r.assignee_user_id ?? null, assigneeName: r.assignee_user_id ? name.get(r.assignee_user_id) ?? null : null, decision: r.decision, decisionReason: r.decision_reason, ageHours: Math.round((now - Date.parse(iso(r.created_at)!)) / 360_000) / 10,
      createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) })) });
  });

  app.get('/v1/support/cases/:id/events', async (c) => {
    const p = requireAuth(c);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id, site_id, reporter_user_id FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !(sc.reporter_user_id === p.userId || mayHandle(p, sc))) throw notFound('case');
    // Assignment events name internal staff accounts: shown to the organisation's support staff, not to the reporter.
    const staff = mayHandle(p, sc);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT kind, body, actor_user_id, created_at FROM case_events WHERE case_id=$1 AND ($2 OR kind <> 'assigned') ORDER BY id`, [c.req.param('id'), staff]))).rows;
    return c.json({ data: rows.map((r) => ({ kind: r.kind, body: r.body, byOperator: r.actor_user_id !== sc.reporter_user_id, createdAt: iso(r.created_at) })) });
  });

  const Reply = z.object({ body: z.string().trim().min(2).max(2000), state: z.enum(['open', 'in_progress', 'waiting', 'resolved']).optional(),
    /** C.6.1: the state the client last saw; if it changed since (another operator replied or resolved), 409. */ expectedState: z.enum(['open', 'in_progress', 'waiting', 'resolved']).optional() });
  app.post('/v1/support/cases/:id/reply', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Reply);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !mayHandle(p, sc)) throw notFound('case');
    if (req.expectedState && req.expectedState !== sc.state) throw new ApiError('conflict', `the case is now ${sc.state}; reload it`);
    if (sc.state === 'resolved' && req.state !== 'open') throw new ApiError('conflict', 'the case is resolved; reopen it to reply');
    const next = req.state ?? (sc.state === 'open' ? 'waiting' : sc.state);
    await deps.db.tx({ tenantIds: [sc.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'reply',$4)`, [sc.id, sc.tenant_id, p.userId, req.body]);
      await q.query(`UPDATE support_cases SET state=$2, assignee_user_id=coalesce(assignee_user_id,$3), updated_at=now() WHERE id=$1`, [sc.id, next, p.userId]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: 'support.case.replied', category: 'support', targetType: 'support_case', targetId: sc.id as string, detail: { state: next } });
    });
    // C.10.3C: a reply was stored on the case but nothing told the driver, who has no other way to read it.
    if (sc.reporter_user_id !== p.userId) await notify(deps, { userId: sc.reporter_user_id as string, tenantId: sc.tenant_id as string, kind: 'support',
      title: next === 'resolved' ? 'Your report was resolved' : 'Reply to your report', body: req.body, refType: 'support_case', refId: sc.id as string });
    return c.json({ id: sc.id, state: next });
  });

  // C.5.4 (C2-QA-01): explicit assignment and reassignment. The assigner needs support.manage in the case's
  // organisation; the assignee must be able to handle support there too (never someone from another organisation or a
  // driver). A resolved case keeps its last assignee. Every change is a case event and an audit record.
  const Assign = z.object({ userId: z.string().max(80).nullable(), note: z.string().max(500).optional(),
    /** C.6.1: the assignee the client last saw (null = unassigned). If the case changed since, 409 instead of overwriting. */
    expectedAssigneeUserId: z.string().max(80).nullable().optional() });
  /** People who may be assigned a case: active accounts with support.manage in the case's organisation. Names and ids
   *  only; narrowly scoped to someone who may manage that case (C.6.1). */
  async function supportStaff(tenantId: string) {
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT u.id, u.display_name, array_agg(m.role) roles FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.tenant_id=$1 AND u.disabled_at IS NULL GROUP BY 1, 2 ORDER BY 2`, [tenantId]))).rows;
    return rows.filter((r) => permissionsFor(r.roles as Role[]).has('support.manage')).map((r) => ({ userId: r.id as string, displayName: r.display_name as string }));
  }
  app.get('/v1/support/cases/:id/assignees', async (c) => {
    const p = requireAuth(c);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id, site_id FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !mayHandle(p, sc)) throw notFound('case');
    return c.json({ data: await supportStaff(sc.tenant_id as string) });
  });
  app.post('/v1/support/cases/:id/assign', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Assign);
    const sc = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, site_id, state, assignee_user_id FROM support_cases WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!sc || !mayHandle(p, sc)) throw notFound('case');
    if (sc.state === 'resolved') throw new ApiError('conflict', 'a resolved case is not reassigned');
    if (req.expectedAssigneeUserId !== undefined && (sc.assignee_user_id ?? null) !== req.expectedAssigneeUserId) throw new ApiError('conflict', 'the case was assigned by someone else meanwhile; reload it');
    if (req.userId && !(await supportStaff(sc.tenant_id as string)).some((x) => x.userId === req.userId)) throw new ApiError('unprocessable', 'the assignee must handle support in this organisation');
    if ((sc.assignee_user_id ?? null) === req.userId) return c.json({ id: sc.id, assigneeUserId: req.userId, changed: false });
    await deps.db.tx({ tenantIds: [sc.tenant_id as string], userId: p.userId }, async (q) => {
      // Conditional on what was read: a concurrent assignment or resolution wins, and this request gets 409.
      const upd = await q.query<Row>(`UPDATE support_cases SET assignee_user_id=$2, updated_at=now() WHERE id=$1 AND assignee_user_id IS NOT DISTINCT FROM $3 AND state <> 'resolved' RETURNING id`, [sc.id, req.userId, sc.assignee_user_id ?? null]);
      if (!upd.rows.length) throw new ApiError('conflict', 'the case changed meanwhile; reload it');
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'assigned',$4)`, [sc.id, sc.tenant_id, p.userId,
        `${req.userId ? `assigned to ${req.userId}` : 'unassigned'}${sc.assignee_user_id ? ` (was ${sc.assignee_user_id})` : ''}${req.note ? `: ${req.note}` : ''}`]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: !req.userId ? 'support.case.unassigned' : sc.assignee_user_id ? 'support.case.reassigned' : 'support.case.assigned', category: 'support', targetType: 'support_case', targetId: sc.id as string,
        detail: { from: sc.assignee_user_id ?? null, to: req.userId } });
    });
    return c.json({ id: sc.id, assigneeUserId: req.userId, changed: true });
  });

  const Decision = z.object({ decision: z.enum(['refund', 'decline']), amountMinor: z.number().int().positive().optional(), reason: z.string().trim().min(5).max(500) });
  app.post('/v1/support/cases/:id/decision', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Decision);
    const sc = (await deps.db.sys((q) => q.query<Row>(`SELECT sc.*, coalesce(sc.payment_id, (SELECT id FROM payments WHERE session_id=sc.session_id ORDER BY created_at DESC LIMIT 1)) AS pay_id FROM support_cases sc WHERE sc.id=$1`, [c.req.param('id')]))).rows[0];
    if (!sc || !mayHandle(p, sc, 'payments.refund')) throw notFound('case');
    if (sc.decision) throw new ApiError('conflict', `already decided: ${sc.decision}`);
    if (req.decision === 'refund' && !sc.pay_id) throw new ApiError('unprocessable', 'case has no payment to refund');
    if (req.decision === 'refund' && !req.amountMinor && !sc.requested_amount_minor) throw new ApiError('bad_request', 'amountMinor required');
    let refund: { refundId: string } | null = null;
    let currency = 'XCD';
    await deps.db.sys(async (q) => {
      // Claim the decision first (Phase 5.5): two concurrent decisions — a double click, two operators, two API
      // instances — both passed the check above and could each issue a refund. Only the claim winner proceeds.
      const won = (await q.query(`UPDATE support_cases SET decision=$2, decision_reason=$3, state='resolved', payment_id=coalesce(payment_id,$4), updated_at=now() WHERE id=$1 AND decision IS NULL RETURNING id`,
        [sc.id, req.decision, req.reason, sc.pay_id])).rows[0];
      if (!won) throw new ApiError('conflict', 'already decided');
      if (sc.pay_id) currency = String((await q.query<Row>('SELECT currency FROM payments WHERE id=$1', [sc.pay_id])).rows[0]?.currency ?? currency);
      if (req.decision === 'refund') refund = await decideRefund(q, actorOf(c), { paymentId: sc.pay_id as string, amountMinor: req.amountMinor ?? num(sc.requested_amount_minor), reason: req.reason });
      await q.query(`INSERT INTO case_events (case_id,tenant_id,actor_user_id,kind,body) VALUES ($1,$2,$3,'decision',$4)`, [sc.id, sc.tenant_id, p.userId, `${req.decision}: ${req.reason}`]);
      await audit(q, c, { tenantId: sc.tenant_id as string, action: `dispute.${req.decision}`, category: req.decision === 'refund' ? 'money' : 'support', targetType: 'support_case', targetId: sc.id as string });
    });
      await notify(deps, { userId: sc.reporter_user_id as string, tenantId: sc.tenant_id as string, kind: 'support', title: req.decision === 'refund' ? 'Refund approved' : 'Your request was declined',
      body: req.decision === 'refund' ? `${formatMoney(money(req.amountMinor ?? num(sc.requested_amount_minor), currency as CurrencyCode))} is being refunded. ${req.reason}` : req.reason, refType: 'support_case', refId: sc.id as string });
    await processOutbox(deps);
    return c.json({ id: sc.id, decision: req.decision, state: 'resolved', refundId: refund ? (refund as { refundId: string }).refundId : null });
  });
}
