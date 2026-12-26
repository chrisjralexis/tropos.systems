// Work on site: visits, forms, measurements, instruments, working time, offline sync and review (Tropos Field C.9F.1; ADR-0009; docs/98 §3 and §5; migration 0071).
//
// Who acts on a visit:
//  • Own staff (visit.provider_tenant_id IS NULL): permissions in the owner organisation, narrowed to the installation.
//  • A provider's people (provider visit): the permission in the PROVIDER organisation AND the visit's delegation in
//    force (active and inside its period). Delegation never adds customer membership; customer rows are reached through
//    app.delegated_sites, which this module computes per request from delegations in force for the caller's field roles.
//  • Doing the work (start, record, submit) additionally requires being the visit's assignee.
// The work order stays authoritative: no visit action changes the work order. "Verified" is supervisor verification of
// recorded activity — never commissioning acceptance, report approval or any professional sign-off.
//
// Offline sync (docs/98 §5) is operation-based. Each operation has a client id; a replay returns the stored result. A
// stale base version on a material record becomes a recorded conflict; an operation from someone who has lost authority
// (assignment, delegation or membership) is quarantined for a supervisor and never applied. Nothing is last-write-wins.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import {
  DELEGATION_ACTIVITIES, FIELD_SYNC_KINDS, FIELD_SYNC_PROTOCOL, FORM_TEMPLATES, LOCATION_SOURCES, MEASUREMENT_PROVENANCE, OBSERVATION_KINDS,
  OFFLINE_VISIT_ACTIONS, ROLE_PERMISSIONS, VISIT_ACTIONS, WORK_ORDER_ACTIVITIES, WORK_PACKAGE_OFFLINE_HOURS, DEFAULT_TIMEZONE, calibrationState, formTemplate, localDate, validateFormAnswers,
  type FieldSyncResult, type Permission, type Role, type VisitAction,
} from '@tropos/shared';
import type { Deps, Env } from './common';
import { stillIs, audit, body, iso, newId, requireAuth, plausibleYear } from './common';
import { ApiError } from '../http/errors';
import { hasPerm, siteAllowed, tenantsWith, type Principal } from '../auth/principal';
import type { DbContext, Queryable } from '../db/db';
import { registerFieldDiagnostics } from './field-diagnostics';

type Row = Record<string, unknown>;
const notFound = (what: string) => new ApiError('not_found', `${what} not found`);
const FIELD_PERMS: readonly Permission[] = ['field.work', 'field.dispatch', 'field.review'];
const CONTEXT_PERMS: readonly Permission[] = [...FIELD_PERMS, 'workorders.read', 'workorders.write'];
const s = (v: unknown) => v as string;
const LIST_LIMIT = 500, CLOCK_TOLERANCE_MS = 5 * 60_000; // a phone may be a few minutes ahead

function tenantsWithAny(p: Principal, perms: readonly Permission[]): string[] {
  const out = new Set<string>();
  for (const perm of perms) { const t = tenantsWith(p, perm); if (t !== '*') for (const x of t) out.add(x); }
  return [...out];
}

const VISIT_SQL = `SELECT v.*, d.status AS del_status, d.activities AS del_activities, d.effective_from AS del_from, d.expires_at AS del_expires, w.title AS wo_title, w.kind AS wo_kind, w.state AS wo_state,
    e.name AS site_name, e.timezone AS site_timezone, ot.name AS owner_name, pt.name AS provider_name FROM service_visits v JOIN work_orders w ON w.id=v.work_order_id JOIN energy_sites e ON e.id=v.energy_site_id
    JOIN tenants ot ON ot.id=v.tenant_id LEFT JOIN tenants pt ON pt.id=v.provider_tenant_id
    LEFT JOIN service_delegations d ON d.id=v.delegation_id`;

// What an operation of the telephone carries, for each kind. docs/api/openapi.yaml describes the same (test/openapi.ts holds one against the other).
const ObsP = z.object({ kind: z.enum(OBSERVATION_KINDS), severity: z.enum(['low', 'medium', 'high', 'critical']).optional(), text: z.string().trim().min(1).max(4000),
  deviceId: z.string().max(64).optional(), documentId: z.string().max(64).optional(), recordedAt: z.iso.datetime({ offset: true }),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), source: z.enum(LOCATION_SOURCES) }).optional() });
const MeasP = z.object({ parameter: z.string().regex(/^[a-z][a-z0-9_]{1,63}$/), value: z.number().finite(), unit: z.string().trim().min(1).max(16), provenance: z.enum(MEASUREMENT_PROVENANCE),
  method: z.string().max(500).optional(), instrumentId: z.string().max(64).optional(), deviceId: z.string().max(64).optional(), observedAt: z.iso.datetime({ offset: true }),
  supersedesId: z.string().max(64).optional(), correctionReason: z.string().trim().min(5).max(500).optional() });
const FormP = z.object({ formKey: z.string().max(64), answers: z.record(z.string(), z.unknown()) });
const TransP = z.object({ action: z.enum(OFFLINE_VISIT_ACTIONS), note: z.string().max(2000).optional() });
const TimeP = z.object({ kind: z.enum(['travel', 'work', 'standby']), startedAt: z.iso.datetime({ offset: true }), endedAt: z.iso.datetime({ offset: true }), note: z.string().max(1000).optional() });
export const SYNC_PAYLOADS = { 'visit.transition': TransP, 'observation.create': ObsP, 'measurement.create': MeasP, 'form.save': FormP, 'time.record': TimeP };

/** How a refusal names each action ("a verified visit cannot be submitted"). */
const DONE: Record<VisitAction, string> = { assign: 'assigned', unassign: 'unassigned', accept: 'accepted', decline: 'declined', start: 'started', pause: 'paused', resume: 'resumed',
  submit: 'submitted', verify: 'verified', request_changes: 'sent back for changes', close: 'closed', cancel: 'cancelled' };
export function registerField(app: Hono<Env>, deps: Deps) {
  // ── Authority ──
  async function delegatedSites(p: Principal): Promise<string[]> {
    const providers = tenantsWithAny(p, FIELD_PERMS);
    if (!providers.length) return [];
    const now = deps.now();
    const rows = (await deps.db.sys((q) => q.query<{ site: string }>(`SELECT DISTINCT unnest(energy_site_ids) AS site FROM service_delegations
      WHERE status='active' AND provider_tenant_id = ANY($1::text[]) AND effective_from <= $2 AND expires_at > $2`, [providers, now]))).rows;
    return rows.map((r) => r.site);
  }
  async function requestCtx(p: Principal): Promise<DbContext> {
    return { tenantIds: tenantsWithAny(p, CONTEXT_PERMS), userId: p.userId, delegatedSites: await delegatedSites(p) };
  }
  async function loadVisit(id: string): Promise<Row | null> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    return (await deps.db.sys((q) => q.query<Row>(`${VISIT_SQL} WHERE v.id=$1`, [id]))).rows[0] ?? null;
  }
  const live = (v: Row) => {
    if (v.provider_tenant_id == null) return true;
    const now = deps.now().getTime();
    return v.del_status === 'active' && new Date(s(v.del_from)).getTime() <= now && new Date(s(v.del_expires)).getTime() > now;
  };
  /** May `p` use `perm` on this visit in the organisation that performs it? */
  const actsWith = (p: Principal, v: Row, perm: Permission) => v.provider_tenant_id == null
    ? siteAllowed(p, perm, s(v.tenant_id), s(v.energy_site_id))
    : hasPerm(p, perm, s(v.provider_tenant_id)) && live(v);
  const isWorker = (p: Principal, v: Row) => v.assignee_user_id === p.userId && actsWith(p, v, 'field.work');
  const canDispatch = (p: Principal, v: Row) => actsWith(p, v, 'field.dispatch') || (v.provider_tenant_id == null && siteAllowed(p, 'workorders.write', s(v.tenant_id), s(v.energy_site_id)));
  const canReview = (p: Principal, v: Row) => actsWith(p, v, 'field.review');
  const ownerCanCancel = (p: Principal, v: Row) => siteAllowed(p, 'workorders.write', s(v.tenant_id), s(v.energy_site_id));
  const canSee = (p: Principal, v: Row) => v.assignee_user_id === p.userId
    || siteAllowed(p, 'workorders.read', s(v.tenant_id), s(v.energy_site_id))
    || (v.provider_tenant_id != null && (hasPerm(p, 'field.dispatch', s(v.provider_tenant_id)) || hasPerm(p, 'field.review', s(v.provider_tenant_id))))
    || (v.provider_tenant_id == null && (siteAllowed(p, 'field.dispatch', s(v.tenant_id), s(v.energy_site_id)) || siteAllowed(p, 'field.review', s(v.tenant_id), s(v.energy_site_id))));
  /** The organisation on whose behalf the actor works on this visit (owns time entries and sync records). */
  const actorTenant = (v: Row) => s(v.provider_tenant_id ?? v.tenant_id);

  /** Who may be assigned: field.work in the performing organisation (and, for own staff, at this installation). */
  async function eligibleWorkers(v: Row): Promise<{ userId: string; name: string; role: Role }[]> {
    const tenant = s(v.provider_tenant_id ?? v.tenant_id);
    const ms = (await deps.db.sys((q) => q.query<{ id: string; name: string; role: Role; site_ids: string[] | null }>(`SELECT u.id, u.display_name AS name, m.role, m.site_ids FROM memberships m JOIN tenants t ON t.id=m.tenant_id JOIN users u ON u.id=m.user_id
      WHERE m.tenant_id=$1 AND t.status='active' AND u.disabled_at IS NULL AND u.erased_at IS NULL ORDER BY u.display_name, u.id`, [tenant]))).rows;
    const ok = ms.filter((m) => (ROLE_PERMISSIONS[m.role] ?? []).includes('field.work') && (v.provider_tenant_id != null || m.site_ids == null || m.site_ids.includes(s(v.energy_site_id))));
    return [...new Map(ok.map((m) => [m.id, { userId: m.id, name: m.name, role: m.role }])).values()];
  }
  const eligibleWorker = async (userId: string, v: Row) => (await eligibleWorkers(v)).some((w) => w.userId === userId);
  /** C.10.1: names of the caller's own colleagues only. Of another organisation's people the caller learns the organisation. */
  async function people(p: Principal, ids: unknown[]): Promise<Record<string, string>> {
    const mine = tenantsWithAny(p, CONTEXT_PERMS), wanted = [...new Set(ids.filter((x): x is string => typeof x === 'string'))];
    if (!mine.length || !wanted.length) return {};
    const rows = (await deps.db.sys((q) => q.query<{ id: string; name: string }>(`SELECT DISTINCT u.id, u.display_name AS name FROM users u JOIN memberships m ON m.user_id=u.id
      WHERE u.id = ANY($1::text[]) AND m.tenant_id = ANY($2::text[]) AND u.erased_at IS NULL`, [wanted, mine]))).rows;
    return Object.fromEntries(rows.map((r) => [r.id, r.name]));
  }

  function visitDto(v: Row, p: Principal) {
    return {
      id: v.id, tenantId: v.tenant_id, organisation: v.owner_name ?? null, energySiteId: v.energy_site_id, siteName: v.site_name ?? null, workOrderId: v.work_order_id,
      workOrder: { title: v.wo_title ?? null, kind: v.wo_kind ?? null, state: v.wo_state ?? null },
      providerTenantId: v.provider_tenant_id ?? null, provider: v.provider_name ?? null, delegationId: v.delegation_id ?? null,
      delegationInForce: v.provider_tenant_id == null ? null : live(v),
      activity: v.activity, title: v.title, instructions: v.instructions ?? null,
      form: v.form_key ? { key: v.form_key, version: v.form_version } : null,
      state: v.state, assigneeUserId: v.assignee_user_id ?? null, scheduledStart: iso(v.scheduled_start), scheduledEnd: iso(v.scheduled_end),
      version: v.version, createdBy: v.created_by, createdAt: iso(v.created_at), updatedAt: iso(v.updated_at), submittedAt: iso(v.submitted_at),
      verifiedBy: v.verified_by ?? null, verifiedAt: iso(v.verified_at), reviewNote: v.review_note ?? null, cancelReason: v.cancel_reason ?? null,
      // Verified means a supervisor checked the recorded activity; it is never commissioning acceptance or report approval.
      verificationMeaning: 'supervisor verification of recorded activity (not commissioning acceptance or professional approval)',
      // `dispatch`: may choose or change the person. `cancel`: also the owner of the installation, who may call the visit off
      // but does not see the provider's people (C.10.6: they were offered "Change person", which Core then refused).
      can: { work: isWorker(p, v), dispatch: canDispatch(p, v), cancel: canDispatch(p, v) || ownerCanCancel(p, v), review: canReview(p, v) && v.assignee_user_id !== p.userId },
    };
  }

  // ── Transition (REST and sync share it) ──
  async function transition(c: Context<Env>, p: Principal, v: Row, action: VisitAction, opts: { note?: string; assigneeUserId?: string; clientOpId?: string; ctx?: DbContext; /** Runs in the same transaction, so the change and its record cannot be separated. */ record?: (q: Queryable, version: number) => Promise<void> }): Promise<{ state: string; version: number }> {
    const rule = VISIT_ACTIONS[action];
    const by = rule.by;
    if (action === 'cancel') {
      if (!canDispatch(p, v) && !ownerCanCancel(p, v)) throw new ApiError('forbidden', 'field.dispatch (performing organisation) or workorders.write (owner) required');
    } else if (by === 'dispatch' && !canDispatch(p, v)) throw new ApiError('forbidden', 'field.dispatch required in the organisation performing this visit');
    else if (by === 'review' && !canReview(p, v)) throw new ApiError('forbidden', 'field.review required in the organisation performing this visit');
    else if (by === 'assignee' && !isWorker(p, v)) throw new ApiError('forbidden', 'only the assigned person can do this');
    if (action === 'verify' && v.assignee_user_id === p.userId) throw new ApiError('forbidden', 'a person cannot verify their own visit');
    if (!(rule.from as readonly string[]).includes(s(v.state))) throw new ApiError('conflict', `${/^[aeiou]/.test(s(v.state)) ? 'an' : 'a'} ${s(v.state).replace('_', ' ')} visit cannot be ${DONE[action]}`);
    const note = opts.note?.trim() || null;
    if (['decline', 'request_changes', 'cancel'].includes(action) && (!note || note.length < 5)) throw new ApiError('unprocessable', 'a reason of at least 5 characters is required');
    let assignee: string | null = s(v.assignee_user_id ?? '') || null;
    if (action === 'assign') {
      if (!opts.assigneeUserId) throw new ApiError('bad_request', 'assigneeUserId is required');
      if (!(await eligibleWorker(opts.assigneeUserId, v))) throw new ApiError('unprocessable', 'that person cannot be assigned: field.work is required in the organisation performing the visit');
      assignee = opts.assigneeUserId;
    }
    if (action === 'unassign' || action === 'decline') assignee = null;
    if (action === 'submit' && v.form_key) {
      const t = formTemplate(s(v.form_key), Number(v.form_version))!;
      const r = (await deps.db.sys((q) => q.query<{ answers: Record<string, unknown> }>('SELECT answers FROM field_form_responses WHERE visit_id=$1 AND form_key=$2', [v.id, v.form_key]))).rows[0];
      const problem = validateFormAnswers(t, r?.answers ?? {}, true);
      if (problem) throw new ApiError('unprocessable', `the ${t.title} form is incomplete: ${problem}`);
    }
    if (action === 'submit' && (await deps.db.sys((q) => q.query('SELECT 1 FROM edge_diagnostic_sessions WHERE visit_id=$1 AND ended_at IS NULL', [v.id]))).rows.length) {
      throw new ApiError('conflict', 'end the diagnostic session before submitting the visit');
    }
    const now = deps.now();
    const to = rule.to;
    const ctx = opts.ctx ?? await requestCtx(p);
    await deps.db.tx(ctx, async (q) => {
      if (action === 'cancel') {
        // C.9EF: an open diagnostic session ends with the visit (the database refuses cancelling while one is open).
        await q.query(`UPDATE edge_diagnostic_sessions SET ended_at=$2, ended_by=$3, end_note='ended because the visit was cancelled' WHERE visit_id=$1 AND ended_at IS NULL`, [v.id, now, p.userId]);
      }
      const u = await q.query<{ version: number }>(`UPDATE service_visits SET state=$3, version=version+1, assignee_user_id=$4, updated_at=$5,
          submitted_at=CASE WHEN $3='submitted' THEN $5 ELSE submitted_at END,
          verified_by=CASE WHEN $3='verified' THEN $6 ELSE verified_by END, verified_at=CASE WHEN $3='verified' THEN $5 ELSE verified_at END,
          review_note=CASE WHEN $3 IN ('verified','changes_requested') THEN $7 ELSE review_note END,
          cancel_reason=CASE WHEN $3='cancelled' THEN $7 ELSE cancel_reason END
        WHERE id=$1 AND version=$2 RETURNING version`, [v.id, v.version, to, assignee, now, p.userId, note]);
      if (!u.rows.length) throw new ApiError('conflict', 'the visit changed meanwhile; reload it');
      // Provider staff act for the provider; anyone else (own staff, or the owner cancelling) acts for the owner.
      const actorOrg = v.provider_tenant_id != null && FIELD_PERMS.some((perm) => hasPerm(p, perm, s(v.provider_tenant_id))) ? s(v.provider_tenant_id) : s(v.tenant_id);
      await q.query(`INSERT INTO service_visit_events (id, visit_id, tenant_id, energy_site_id, from_state, to_state, action, assignee_user_id, actor_user_id, actor_tenant_id, note, client_op_id, at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [newId('sve'), v.id, v.tenant_id, v.energy_site_id, v.state, to, action, assignee, p.userId, actorOrg, note, opts.clientOpId ?? null, now]);
      for (const t of new Set([s(v.tenant_id), ...(v.provider_tenant_id ? [s(v.provider_tenant_id)] : [])])) {
        await audit(q, c, { tenantId: t, action: `field.visit.${action}`, category: 'energy', targetType: 'service_visit', targetId: s(v.id), detail: { from: v.state, to, offline: !!opts.clientOpId } });
      }
      await opts.record?.(q, u.rows[0]!.version);
    });
    return { state: to, version: Number(v.version) + 1 };
  }

  // ── Visits ──
  const CreateVisit = z.object({
    workOrderId: z.string().min(1).max(64), activity: z.enum(DELEGATION_ACTIVITIES), providerTenantId: z.string().regex(/^ten_[a-z0-9_]+$/).optional(),
    title: z.string().trim().min(1).max(200).optional(), instructions: z.string().trim().max(4000).optional(),
    formKey: z.string().max(64).optional(), assigneeUserId: z.string().max(64).optional(),
    scheduledStart: z.iso.datetime({ offset: true }).optional(), scheduledEnd: z.iso.datetime({ offset: true }).optional(),
  });
  app.post('/v1/field/visits', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, CreateVisit);
    const wo = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, energy_site_id, title, state FROM work_orders WHERE id=$1', [req.workOrderId]))).rows[0];
    let provider: string | null = null, delegationId: string | null = null;
    if (req.providerTenantId) {
      if (!wo?.energy_site_id || !hasPerm(p, 'field.dispatch', req.providerTenantId)) throw notFound('work order');
      const now = deps.now();
      const d = (await deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM service_delegations WHERE status='active' AND provider_tenant_id=$1 AND customer_tenant_id=$2
        AND $3 = ANY(energy_site_ids) AND $4 = ANY(activities) AND effective_from <= $5 AND expires_at > $5 ORDER BY expires_at DESC LIMIT 1`,
        [req.providerTenantId, wo.tenant_id, wo.energy_site_id, req.activity, now]))).rows[0];
      // Same answer whether the work order exists or not: a provider cannot probe a customer it has no delegation from.
      if (!d) throw notFound('work order');
      provider = req.providerTenantId; delegationId = d.id;
    } else if (!wo?.energy_site_id || !(siteAllowed(p, 'field.dispatch', s(wo.tenant_id), s(wo.energy_site_id)) || siteAllowed(p, 'workorders.write', s(wo.tenant_id), s(wo.energy_site_id)))) {
      throw notFound('work order');
    }
    if (['done', 'cancelled'].includes(s(wo.state))) throw new ApiError('conflict', `the work order is ${s(wo.state)}`);
    let form: { key: string; version: number } | null = null;
    if (req.formKey) {
      const t = formTemplate(req.formKey);
      if (!t || !t.activities.includes(req.activity)) throw new ApiError('unprocessable', 'that form is not available for this activity');
      form = { key: t.key, version: t.version };
    }
    if (req.scheduledStart && req.scheduledEnd && Date.parse(req.scheduledEnd) <= Date.parse(req.scheduledStart)) throw new ApiError('unprocessable', 'scheduledEnd must be after scheduledStart');
    const draft = { provider_tenant_id: provider, tenant_id: wo.tenant_id, energy_site_id: wo.energy_site_id };
    if (req.assigneeUserId && !(await eligibleWorker(req.assigneeUserId, draft))) throw new ApiError('unprocessable', 'that person cannot be assigned: field.work is required in the organisation performing the visit');
    const id = newId('svv');
    const now = deps.now();
    const state = req.assigneeUserId ? 'assigned' : 'planned';
    await deps.db.tx(await requestCtx(p), async (q) => {
      await q.query(`INSERT INTO service_visits (id, tenant_id, energy_site_id, work_order_id, provider_tenant_id, delegation_id, activity, title, instructions, form_key, form_version,
          state, assignee_user_id, scheduled_start, scheduled_end, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17)`,
        [id, wo.tenant_id, wo.energy_site_id, wo.id, provider, delegationId, req.activity, req.title ?? s(wo.title), req.instructions ?? null, form?.key ?? null, form?.version ?? null,
          state, req.assigneeUserId ?? null, req.scheduledStart ?? null, req.scheduledEnd ?? null, p.userId, now]);
      await q.query(`INSERT INTO service_visit_events (id, visit_id, tenant_id, energy_site_id, from_state, to_state, action, assignee_user_id, actor_user_id, actor_tenant_id, at)
        VALUES ($1,$2,$3,$4,NULL,$5,'create',$6,$7,$8,$9)`, [newId('sve'), id, wo.tenant_id, wo.energy_site_id, state, req.assigneeUserId ?? null, p.userId, provider ?? wo.tenant_id, now]);
      for (const t of new Set([s(wo.tenant_id), ...(provider ? [provider] : [])])) {
        await audit(q, c, { tenantId: t, action: 'field.visit.created', category: 'energy', targetType: 'service_visit', targetId: id, detail: { workOrderId: wo.id, provider, delegationId, activity: req.activity } });
      }
    });
    return c.json({ id, state, version: 1 }, 201);
  });

  // ── Dispatch choices (C.10.1): jobs and people by name, so that nobody has to know an identifier ──
  /** The work order and who would perform it, if `p` may send a visit there; the same 404 for every other case. */
  async function dispatchTarget(p: Principal, workOrderId: string, provider: string | null): Promise<Row> {
    const wo = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, energy_site_id FROM work_orders WHERE id=$1', [workOrderId]))).rows[0];
    if (!wo?.energy_site_id) throw notFound('work order');
    if (provider == null) {
      if (!siteAllowed(p, 'field.dispatch', s(wo.tenant_id), s(wo.energy_site_id)) && !siteAllowed(p, 'workorders.write', s(wo.tenant_id), s(wo.energy_site_id))) throw notFound('work order');
    } else if (!(await delegationsOf(p)).some((d) => d.provider === provider && d.customer === wo.tenant_id && d.sites.includes(s(wo.energy_site_id)))) throw notFound('work order');
    return { tenant_id: wo.tenant_id, energy_site_id: wo.energy_site_id, provider_tenant_id: provider };
  }
  /** Delegations in force for organisations in which `p` dispatches. */
  /** Approved, but not in force yet: for a dispatcher the difference between "wait until that day" and "refused" (C.11A). It opens nothing: no job, no name of a person. */
  async function startingLater(p: Principal) {
    const providers = tenantsWithAny(p, ['field.dispatch']);
    if (!providers.length) return [];
    return (await deps.db.sys((q) => q.query<Row>(`SELECT d.id, t.name AS provider, o.name AS customer, d.effective_from, d.activities, (SELECT coalesce(jsonb_agg(e.name ORDER BY e.name), '[]') FROM energy_sites e WHERE e.id = ANY(d.energy_site_ids)) AS sites
      FROM service_delegations d JOIN tenants t ON t.id=d.provider_tenant_id JOIN tenants o ON o.id=d.customer_tenant_id
      WHERE d.status='active' AND d.provider_tenant_id = ANY($1::text[]) AND d.effective_from > $2 AND d.expires_at > $2 ORDER BY d.effective_from, d.id LIMIT 50`, [providers, deps.now()]))).rows
      .map((d) => ({ id: d.id, provider: d.provider, organisation: d.customer, siteNames: d.sites, activities: d.activities, effectiveFrom: iso(d.effective_from) }));
  }
  async function delegationsOf(p: Principal) {
    const providers = tenantsWithAny(p, ['field.dispatch']);
    if (!providers.length) return [];
    return (await deps.db.sys((q) => q.query<{ provider: string; provider_name: string; customer: string; sites: string[]; activities: string[] }>(`SELECT d.provider_tenant_id AS provider, t.name AS provider_name, d.customer_tenant_id AS customer,
        d.energy_site_ids AS sites, d.activities FROM service_delegations d JOIN tenants t ON t.id=d.provider_tenant_id
      WHERE d.status='active' AND d.provider_tenant_id = ANY($1::text[]) AND d.effective_from <= $2 AND d.expires_at > $2`, [providers, deps.now()]))).rows;
  }
  app.get('/v1/field/dispatch/work-orders', async (c) => {
    const p = requireAuth(c);
    const own = tenantsWithAny(p, ['field.dispatch', 'workorders.write']);
    if (!own.length) throw new ApiError('forbidden', 'field.dispatch or workorders.write required');
    const delegations = await delegationsOf(p);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT w.id, w.tenant_id, w.energy_site_id, w.kind, w.title, w.state, w.due_on, e.name AS site_name, t.name AS tenant_name,
        (SELECT count(*)::int FROM service_visits v WHERE v.work_order_id=w.id AND v.state NOT IN ('verified','closed','cancelled')) AS open_visits
      FROM work_orders w JOIN energy_sites e ON e.id=w.energy_site_id JOIN tenants t ON t.id=w.tenant_id
      WHERE w.state NOT IN ('done','cancelled') AND (w.tenant_id = ANY($1::text[]) OR w.energy_site_id = ANY($2::text[]))
      ORDER BY w.due_on NULLS LAST, w.created_at DESC, w.id LIMIT 500`, [own, [...new Set(delegations.flatMap((d) => d.sites))]]))).rows;
    return c.json({ truncated: rows.length === 500, startsLater: await startingLater(p), data: rows.flatMap((w) => {
      const suited = WORK_ORDER_ACTIVITIES[s(w.kind)] ?? DELEGATION_ACTIVITIES;
      const job = { workOrderId: w.id, title: w.title, kind: w.kind, state: w.state, dueOn: w.due_on ? String(iso(w.due_on)).slice(0, 10) : null, energySiteId: w.energy_site_id, siteName: w.site_name, organisation: w.tenant_name, openVisits: w.open_visits };
      const out: unknown[] = [];
      if (siteAllowed(p, 'field.dispatch', s(w.tenant_id), s(w.energy_site_id)) || siteAllowed(p, 'workorders.write', s(w.tenant_id), s(w.energy_site_id)))
        out.push({ ...job, provider: null, activities: [...new Set([...suited, ...DELEGATION_ACTIVITIES])] });
      // As a provider: only jobs that an activity of a delegation in force is meant for.
      for (const tenantId of new Set(delegations.map((d) => d.provider))) {
        const ds = delegations.filter((d) => d.provider === tenantId && d.customer === w.tenant_id && d.sites.includes(s(w.energy_site_id)));
        const activities = suited.filter((a) => ds.some((d) => d.activities.includes(a)));
        if (activities.length) out.push({ ...job, provider: { tenantId, name: ds[0]!.provider_name }, activities });
      }
      return out;
    }) });
  });
  app.get('/v1/field/dispatch/people', async (c) => {
    const p = requireAuth(c);
    const visitId = c.req.query('visitId');
    let target: Row;
    if (visitId) { target = await visibleVisit(p, visitId); if (!canDispatch(p, target)) throw notFound('visit'); }
    else target = await dispatchTarget(p, c.req.query('workOrderId') ?? '', c.req.query('providerTenantId') || null);
    return c.json({ data: await eligibleWorkers(target) });
  });

  app.get('/v1/field/visits', async (c) => {
    const p = requireAuth(c);
    const scope = c.req.query('scope') === 'team' ? 'team' : 'mine';
    const state = c.req.query('state'), siteId = c.req.query('energySiteId');
    const ctx = await requestCtx(p);
    if (!ctx.tenantIds.length) throw new ApiError('forbidden', 'a field or work-order permission is required');
    // RLS decides which visits the caller's organisations and delegated installations admit; the work order and
    // installation names are then read for exactly those visits (a provider cannot read the customer's tables directly).
    const ids = (await deps.db.tx(ctx, (q) => q.query<{ id: string }>(`SELECT v.id FROM service_visits v WHERE ($1::text IS NULL OR v.state=$1) AND ($2 = 'team' OR v.assignee_user_id=$3) AND ($4::text IS NULL OR v.energy_site_id=$4)
      ORDER BY CASE WHEN v.state IN ('closed','cancelled') THEN 2 WHEN v.state='verified' THEN 1 ELSE 0 END, coalesce(v.scheduled_start, v.created_at) DESC, v.id LIMIT ${LIST_LIMIT + 1}`, [state ?? null, scope, p.userId, siteId ?? null]))).rows.map((r) => r.id);
    const truncated = ids.length > LIST_LIMIT; if (truncated) ids.pop(); // open visits come first, so only finished ones are left out
    const rows = ids.length ? (await deps.db.sys((q) => q.query<Row>(`${VISIT_SQL} WHERE v.id = ANY($1::text[]) ORDER BY coalesce(v.scheduled_start, v.created_at) DESC, v.id`, [ids]))).rows : [];
    // RLS bounds the rows to the caller's organisations and delegated installations; the role rules narrow further.
    const seen = rows.filter((v) => canSee(p, v));
    return c.json({ truncated, data: seen.map((v) => visitDto(v, p)), people: await people(p, seen.map((v) => v.assignee_user_id)) });
  });

  async function visibleVisit(p: Principal, id: string): Promise<Row> {
    const v = await loadVisit(id);
    if (!v || !canSee(p, v)) throw notFound('visit');
    return v;
  }

  app.get('/v1/field/visits/:id', async (c) => {
    const p = requireAuth(c);
    const v = await visibleVisit(p, c.req.param('id'));
    const ctx = await requestCtx(p);
    const detail = await deps.db.tx(ctx, async (q) => ({
      events: (await q.query<Row>('SELECT * FROM service_visit_events WHERE visit_id=$1 ORDER BY seq', [v.id])).rows,
      observations: (await q.query<Row>('SELECT * FROM field_observations WHERE visit_id=$1 ORDER BY recorded_at, id', [v.id])).rows,
      measurements: (await q.query<Row>('SELECT * FROM field_measurements WHERE visit_id=$1 ORDER BY observed_at, id', [v.id])).rows,
      forms: (await q.query<Row>('SELECT * FROM field_form_responses WHERE visit_id=$1', [v.id])).rows,
    }));
    const superseded = new Set(detail.measurements.map((m) => m.supersedes_id).filter(Boolean));
    const used = [...new Set([...detail.measurements, ...detail.observations].map((r) => r.device_id).filter(Boolean))];
    const devices = used.length ? (await deps.db.sys((q) => q.query<Row>('SELECT id, kind, manufacturer, model FROM energy_devices WHERE id = ANY($1::text[]) AND energy_site_id=$2', [used, v.energy_site_id]))).rows : [];
    // A provider whose delegation has ended keeps its visit record but no longer sees the customer's observations.
    const recordsVisible = v.provider_tenant_id == null || tenantsWithAny(p, CONTEXT_PERMS).includes(s(v.tenant_id)) || live(v);
    return c.json({
      visit: visitDto(v, p),
      recordsVisible,
      people: await people(p, [v.assignee_user_id, v.created_by, v.verified_by, ...detail.events.flatMap((e) => [e.actor_user_id, e.assignee_user_id])]),
      // What a reviewer needs to recognise the equipment a record is about.
      equipment: Object.fromEntries(devices.map((d) => [d.id, [d.manufacturer, d.model].filter(Boolean).join(' ') || s(d.kind)])),
      events: detail.events.map((e) => ({ id: e.id, action: e.action, from: e.from_state ?? null, to: e.to_state, assigneeUserId: e.assignee_user_id ?? null, actorUserId: e.actor_user_id, actorTenantId: e.actor_tenant_id, note: e.note ?? null, offline: !!e.client_op_id, at: iso(e.at) })),
      observations: detail.observations.map((o) => ({ id: o.id, kind: o.kind, severity: o.severity ?? null, text: o.text, deviceId: o.device_id ?? null, documentId: o.document_id ?? null,
        location: o.lat == null ? null : { lat: Number(o.lat), lng: Number(o.lng), source: o.location_source }, authorUserId: o.author_user_id, authorTenantId: o.author_tenant_id,
        recordedAt: iso(o.recorded_at), receivedAt: iso(o.received_at) })),
      measurements: detail.measurements.map((m) => ({ id: m.id, parameter: m.parameter, value: Number(m.value), unit: m.unit, provenance: m.provenance, method: m.method ?? null,
        deviceId: m.device_id ?? null, instrumentId: m.instrument_id ?? null, instrument: m.instrument_label ?? null, supersedesId: m.supersedes_id ?? null, correctionReason: m.correction_reason ?? null,
        superseded: superseded.has(m.id), observerUserId: m.observer_user_id, observedAt: iso(m.observed_at), receivedAt: iso(m.received_at) })),
      forms: detail.forms.map((f) => ({ key: f.form_key, version: f.form_version, answers: f.answers, responseVersion: f.version, updatedBy: f.updated_by, updatedAt: iso(f.updated_at) })),
    });
  });

  const Transition = z.object({ action: z.enum(Object.keys(VISIT_ACTIONS) as [VisitAction, ...VisitAction[]]), note: z.string().max(2000).optional(),
    assigneeUserId: z.string().max(64).optional(), baseVersion: z.number().int().positive().optional() });
  app.post('/v1/field/visits/:id/transition', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Transition);
    const v = await visibleVisit(p, c.req.param('id'));
    if (req.baseVersion != null && req.baseVersion !== Number(v.version)) throw new ApiError('conflict', 'the visit changed meanwhile; reload it');
    const r = await transition(c, p, v, req.action, { note: req.note, assigneeUserId: req.assigneeUserId });
    return c.json({ id: v.id, ...r });
  });

  /** Minimum offline package (docs/98 §5): no financial data; expires with the delegation at the latest. */
  app.get('/v1/field/work-packages/:visitId', async (c) => {
    const p = requireAuth(c);
    const v = await loadVisit(c.req.param('visitId'));
    if (!v || !isWorker(p, v)) throw notFound('visit');
    if (['planned', 'closed', 'cancelled', 'verified'].includes(s(v.state))) throw new ApiError('conflict', `a ${s(v.state)} visit has no work package`);
    const site = (await deps.db.sys((q) => q.query<Row>('SELECT id, name, parish, lat, lng FROM energy_sites WHERE id=$1', [v.energy_site_id]))).rows[0]!;
    const devices = (await deps.db.sys((q) => q.query<Row>(`SELECT id, asset_ref, kind, manufacturer, model, serial, status FROM energy_devices WHERE energy_site_id=$1 ORDER BY kind, id`, [v.energy_site_id]))).rows;
    const now = deps.now();
    let expires = now.getTime() + WORK_PACKAGE_OFFLINE_HOURS * 3_600_000;
    if (v.provider_tenant_id != null) expires = Math.min(expires, new Date(s(v.del_expires)).getTime());
    const instrumentsTenant = actorTenant(v);
    const instruments = (await deps.db.tx({ tenantIds: [instrumentsTenant], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM field_instruments WHERE tenant_id=$1 AND retired_at IS NULL ORDER BY name', [instrumentsTenant]))).rows;
    const today = localDate(now, s(v.site_timezone));
    const form = v.form_key ? formTemplate(s(v.form_key), Number(v.form_version)) : null;
    const response = v.form_key ? (await deps.db.tx(await requestCtx(p), (q) => q.query<Row>('SELECT answers, version FROM field_form_responses WHERE visit_id=$1 AND form_key=$2', [v.id, v.form_key]))).rows[0] : undefined;
    return c.json({
      protocol: FIELD_SYNC_PROTOCOL, generatedAt: now.toISOString(), expiresAt: new Date(expires).toISOString(),
      visit: visitDto(v, p),
      installation: { id: site.id, name: site.name, parish: site.parish ?? null, lat: site.lat == null ? null : Number(site.lat), lng: site.lng == null ? null : Number(site.lng) },
      equipment: devices.map((d) => ({ id: d.id, assetRef: d.asset_ref, kind: d.kind, manufacturer: d.manufacturer ?? null, model: d.model ?? null, serial: d.serial ?? null, status: d.status ?? null })),
      form, formResponse: response ? { answers: response.answers, version: response.version } : null,
      instruments: instruments.map((i) => ({ id: i.id, name: i.name, serial: i.serial ?? null, calibrationDueOn: i.calibration_due_on ? String(iso(i.calibration_due_on)).slice(0, 10) : null,
        calibrationState: calibrationState({ calibrationDocumentId: (i.calibration_document_id as string) ?? null, calibrationDueOn: i.calibration_due_on ? String(iso(i.calibration_due_on)).slice(0, 10) : null }, today) })),
      notIncluded: ['prices, rates and costs', 'other installations of the organisation', 'reports and financial records'],
    });
  });

  app.get('/v1/field/forms', (c) => { requireAuth(c); return c.json({ data: FORM_TEMPLATES }); });

  // ── Sync ──
  const Op = z.object({
    opId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/), kind: z.enum(FIELD_SYNC_KINDS), visitId: z.string().min(1).max(64),
    baseVersion: z.number().int().nonnegative().nullable().optional(), payload: z.record(z.string(), z.unknown()), createdAt: z.iso.datetime({ offset: true }).optional(),
  });
  const SyncReq = z.object({ protocol: z.literal(FIELD_SYNC_PROTOCOL), operations: z.array(Op).min(1).max(200) });

  /** The certificate on record at that moment. Recorded again (a mistyped date), the same certificate counts with its corrected date; one that only
   *  the instrument's own row knows (recorded by an earlier build) counts from the last change of that row. */
  async function certificateAt(instrumentId: string, at: Date): Promise<{ calibrationDocumentId: string | null; calibrationDueOn: string | null }> {
    const c = (await deps.db.sys((q) => q.query<Row>(`WITH known AS (
        SELECT document_id, due_on, recorded_at FROM field_instrument_certificates WHERE instrument_id=$1
        UNION ALL SELECT i.calibration_document_id, i.calibration_due_on, i.updated_at FROM field_instruments i WHERE i.id=$1 AND i.calibration_document_id IS NOT NULL AND i.calibration_due_on IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM field_instrument_certificates h WHERE h.instrument_id=i.id AND h.document_id=i.calibration_document_id))
      SELECT a.document_id, (SELECT b.due_on FROM known b WHERE b.document_id=a.document_id ORDER BY b.recorded_at DESC LIMIT 1) AS due_on
      FROM known a WHERE a.recorded_at <= $2 ORDER BY a.recorded_at DESC LIMIT 1`, [instrumentId, at]))).rows[0];
    return { calibrationDocumentId: c ? s(c.document_id) : null, calibrationDueOn: c ? String(iso(c.due_on)).slice(0, 10) : null };
  }

  type OpResult = { opId: string; result: FieldSyncResult; reason?: string; entityId?: string; version?: number; original?: OpResult };
  class Reject extends Error { constructor(public reason: string, public conflict = false) { super(reason); } }

  async function record(q: Queryable, tenant: string, p: Principal, op: z.infer<typeof Op>, result: Exclude<FieldSyncResult, 'duplicate'>, extra: { reason?: string; entityId?: string; version?: number }) {
    await q.query(`INSERT INTO field_sync_operations (op_id, tenant_id, user_id, visit_id, kind, result, reason, entity_id, new_version, payload, client_created_at, received_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [op.opId, tenant, p.userId, op.visitId, op.kind, result, extra.reason ?? null, extra.entityId ?? null, extra.version ?? null,
      result === 'conflict' || result === 'quarantined' ? JSON.stringify({ baseVersion: op.baseVersion ?? null, payload: op.payload }) : null, op.createdAt ?? null, deps.now()]);
  }

  /** The same operation can arrive twice at once (two browser tabs, or a retry while the first request still runs). The
   *  operation id is unique, so one of them is stored; the other then finds it and returns the original result. */
  async function processOp(c: Context<Env>, p: Principal, op: z.infer<typeof Op>): Promise<OpResult> {
    try { return await applyOp(c, p, op); } catch (e) {
      if ((e as { code?: string }).code !== '23505' && !/duplicate key/.test(String((e as Error)?.message))) throw e;
      return applyOp(c, p, op);
    }
  }
  async function applyOp(c: Context<Env>, p: Principal, op: z.infer<typeof Op>): Promise<OpResult> {
    const prior = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM field_sync_operations WHERE op_id=$1', [op.opId]))).rows[0];
    if (prior) {
      if (prior.user_id !== p.userId) return { opId: op.opId, result: 'rejected', reason: 'operation id already used' };
      return { opId: op.opId, result: 'duplicate', original: { opId: op.opId, result: prior.result as FieldSyncResult, reason: (prior.reason as string) ?? undefined, entityId: (prior.entity_id as string) ?? undefined, version: (prior.new_version as number) ?? undefined } };
    }
    const v = await loadVisit(op.visitId);
    // Someone who never held the visit learns nothing about it.
    const held = v && (v.assignee_user_id === p.userId || (await deps.db.sys((q) => q.query('SELECT 1 FROM service_visit_events WHERE visit_id=$1 AND assignee_user_id=$2 LIMIT 1', [v.id, p.userId]))).rows.length > 0);
    if (!v || !held) return { opId: op.opId, result: 'rejected', reason: 'visit not found' };
    const sender = actorTenant(v);
    const lost = v.assignee_user_id !== p.userId ? 'no longer assigned to this visit'
      : v.provider_tenant_id != null && !live(v) ? 'the service delegation is not in force'
      : !actsWith(p, v, 'field.work') ? 'field.work is no longer held in the organisation performing this visit' : null;
    if (lost) {
      await deps.db.tx({ tenantIds: [sender], userId: p.userId }, async (q) => {
        await record(q, sender, p, op, 'quarantined', { reason: lost });
        await audit(q, c, { tenantId: sender, action: 'field.sync.quarantined', category: 'energy', targetType: 'service_visit', targetId: s(v.id), detail: { opId: op.opId, kind: op.kind, reason: lost } });
      });
      return { opId: op.opId, result: 'quarantined', reason: lost };
    }
    const ctx = await requestCtx(p);
    const store = async (result: 'conflict' | 'rejected', reason: string) => {
      await deps.db.tx(ctx, async (q) => {
        await record(q, sender, p, op, result, { reason });
        if (result === 'conflict') await audit(q, c, { tenantId: sender, action: 'field.sync.conflict', category: 'energy', targetType: 'service_visit', targetId: s(v.id), detail: { opId: op.opId, kind: op.kind, reason } });
      });
      return { opId: op.opId, result, reason } as OpResult;
    };
    try {
      if (op.kind === 'visit.transition') {
        const t = TransP.safeParse(op.payload);
        if (!t.success) throw new Reject('invalid transition payload');
        if (op.baseVersion == null || op.baseVersion !== Number(v.version)) throw new Reject(`the visit is now version ${v.version} (${v.state}); it changed while offline`, true);
        let r: { state: string; version: number };
        try { r = await transition(c, p, v, t.data.action, { note: t.data.note, clientOpId: op.opId, ctx,
          record: (q, version) => record(q, sender, p, op, 'applied', { entityId: s(v.id), version }) }); } catch (e) { if (e instanceof ApiError) throw new Reject(e.message); throw e; }
        return { opId: op.opId, result: 'applied', entityId: s(v.id), version: r.version };
      }
      if (op.kind === 'time.record') {
        const t = TimeP.safeParse(op.payload);
        if (!t.success) throw new Reject('invalid time entry');
        const ms = Date.parse(t.data.endedAt) - Date.parse(t.data.startedAt);
        if (!(ms > 0 && ms <= 86_400_000)) throw new Reject('a time entry must end after it starts and last at most 24 hours');
        if (Date.parse(t.data.endedAt) > deps.now().getTime() + CLOCK_TOLERANCE_MS) throw new Reject('the end lies in the future; time is recorded after it was worked');
        const id = newId('fte');
        await deps.db.tx(ctx, async (q) => {
          await q.query(`INSERT INTO field_time_entries (id, tenant_id, visit_id, user_id, kind, started_at, ended_at, note, client_op_id, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [id, sender, v.id, p.userId, t.data.kind, t.data.startedAt, t.data.endedAt, t.data.note ?? null, op.opId, deps.now()]);
          await record(q, sender, p, op, 'applied', { entityId: id });
        });
        return { opId: op.opId, result: 'applied', entityId: id };
      }
      // Records belong to an active visit. If the visit moved on while the person was offline, a supervisor decides.
      if (v.state !== 'in_progress') throw new Reject(`the visit is ${s(v.state).replace('_', ' ')}; records can only be added while it is in progress`, true);
      if (op.kind === 'observation.create') {
        const o = ObsP.safeParse(op.payload);
        if (!o.success) throw new Reject('invalid observation');
        await checkDevice(v, o.data.deviceId);
        if (o.data.documentId) {
          const d = (await deps.db.sys((q) => q.query<Row>(`SELECT 1 FROM documents WHERE id=$1 AND tenant_id=$2 AND owner_type='service_visit' AND owner_id=$3 AND deleted_at IS NULL`, [o.data.documentId, v.tenant_id, v.id]))).rows[0];
          if (!d) throw new Reject('the evidence document is not attached to this visit');
        }
        const id = newId('fob');
        await deps.db.tx(ctx, async (q) => {
          await q.query(`INSERT INTO field_observations (id, visit_id, tenant_id, energy_site_id, device_id, kind, severity, text, document_id, lat, lng, location_source, author_user_id, author_tenant_id, client_op_id, recorded_at, received_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`, [id, v.id, v.tenant_id, v.energy_site_id, o.data.deviceId ?? null, o.data.kind, o.data.severity ?? null, o.data.text,
            o.data.documentId ?? null, o.data.location?.lat ?? null, o.data.location?.lng ?? null, o.data.location?.source ?? null, p.userId, sender, op.opId, o.data.recordedAt, deps.now()]);
          await record(q, sender, p, op, 'applied', { entityId: id });
        });
        return { opId: op.opId, result: 'applied', entityId: id };
      }
      if (op.kind === 'measurement.create') {
        const m = MeasP.safeParse(op.payload);
        if (!m.success) throw new Reject('invalid measurement');
        if ((m.data.supersedesId == null) !== (m.data.correctionReason == null)) throw new Reject('a correction names the measurement it replaces and a reason');
        if (m.data.provenance === 'instrument' && !m.data.instrumentId) throw new Reject('an instrument reading names the instrument');
        await checkDevice(v, m.data.deviceId);
        let label: string | null = null;
        if (m.data.instrumentId) {
          const i = (await deps.db.sys((q) => q.query<Row>('SELECT id, name, serial, retired_at FROM field_instruments WHERE id=$1 AND tenant_id=$2', [m.data.instrumentId, sender]))).rows[0];
          if (!i) throw new Reject('unknown instrument');
          // Judged at the time of the reading, which may be days before it arrives; a phone with a fast clock is judged at the arrival.
          const taken = new Date(Math.min(Date.parse(m.data.observedAt), deps.now().getTime()));
          if (i.retired_at && taken > new Date(s(i.retired_at))) throw new Reject(`${s(i.name)} was taken out of use on ${localDate(new Date(s(i.retired_at)), s(v.site_timezone))}, before this reading`);
          label = `${s(i.name)}${i.serial ? ` (serial ${s(i.serial)})` : ''} — ${calibrationState(await certificateAt(s(i.id), taken), localDate(taken, s(v.site_timezone))).replace(/_/g, ' ')} at time of reading`;
        }
        if (m.data.supersedesId) {
          const old = (await deps.db.sys((q) => q.query<Row>('SELECT id, (SELECT 1 FROM field_measurements x WHERE x.supersedes_id=m.id) AS taken FROM field_measurements m WHERE id=$1 AND visit_id=$2', [m.data.supersedesId, v.id]))).rows[0];
          if (!old) throw new Reject('the measurement to correct is not part of this visit');
          if (old.taken) throw new Reject('that measurement has already been corrected', true);
        }
        const id = newId('fms');
        await deps.db.tx(ctx, async (q) => {
          await q.query(`INSERT INTO field_measurements (id, visit_id, tenant_id, energy_site_id, device_id, parameter, value, unit, provenance, method, instrument_id, instrument_label, supersedes_id, correction_reason,
              observer_user_id, observer_tenant_id, client_op_id, observed_at, received_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
            [id, v.id, v.tenant_id, v.energy_site_id, m.data.deviceId ?? null, m.data.parameter, m.data.value, m.data.unit, m.data.provenance, m.data.method ?? null, m.data.instrumentId ?? null, label,
              m.data.supersedesId ?? null, m.data.correctionReason ?? null, p.userId, sender, op.opId, m.data.observedAt, deps.now()]);
          await record(q, sender, p, op, 'applied', { entityId: id });
        });
        return { opId: op.opId, result: 'applied', entityId: id };
      }
      // form.save
      const f = FormP.safeParse(op.payload);
      if (!f.success) throw new Reject('invalid form');
      if (f.data.formKey !== v.form_key) throw new Reject('that form is not attached to this visit');
      const problem = validateFormAnswers(formTemplate(s(v.form_key), Number(v.form_version))!, f.data.answers, false);
      if (problem) throw new Reject(problem);
      const cur = (await deps.db.sys((q) => q.query<Row>('SELECT id, version FROM field_form_responses WHERE visit_id=$1 AND form_key=$2', [v.id, v.form_key]))).rows[0];
      const base = op.baseVersion ?? 0;
      if ((cur ? Number(cur.version) : 0) !== base) throw new Reject(`the form is now version ${cur ? cur.version : 0}; someone saved it while you were offline`, true);
      const id = cur ? s(cur.id) : newId('ffr');
      const version = base + 1;
      await deps.db.tx(ctx, async (q) => {
        const r = cur
          ? await q.query(`UPDATE field_form_responses SET answers=$2, version=version+1, updated_by=$3, updated_at=$4 WHERE id=$1 AND version=$5 RETURNING id`, [id, JSON.stringify(f.data.answers), p.userId, deps.now(), base])
          : await q.query(`INSERT INTO field_form_responses (id, visit_id, tenant_id, energy_site_id, form_key, form_version, answers, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (visit_id, form_key) DO NOTHING RETURNING id`,
            [id, v.id, v.tenant_id, v.energy_site_id, v.form_key, v.form_version, JSON.stringify(f.data.answers), p.userId, deps.now()]);
        if (!r.rows.length) throw new Reject('the form was saved concurrently', true);
        await record(q, sender, p, op, 'applied', { entityId: id, version });
      });
      return { opId: op.opId, result: 'applied', entityId: id, version };
    } catch (e) {
      if (e instanceof Reject) return store(e.conflict ? 'conflict' : 'rejected', e.reason);
      throw e;
    }
  }
  async function checkDevice(v: Row, deviceId?: string) {
    if (!deviceId) return;
    const d = (await deps.db.sys((q) => q.query('SELECT 1 FROM energy_devices WHERE id=$1 AND energy_site_id=$2', [deviceId, v.energy_site_id]))).rows[0];
    if (!d) throw new Reject('that equipment is not at this installation');
  }

  app.post('/v1/field/sync', async (c) => {
    const p = requireAuth(c);
    if (!tenantsWithAny(p, ['field.work']).length) throw new ApiError('forbidden', 'field.work required');
    const req = await body(c, SyncReq);
    if (new Set(req.operations.map((o) => o.opId)).size !== req.operations.length) throw new ApiError('bad_request', 'operation ids must be unique within a request');
    const results: OpResult[] = [];
    for (const op of req.operations) results.push(await processOp(c, p, op)); // in order: later operations may depend on earlier ones
    return c.json({ protocol: FIELD_SYNC_PROTOCOL, results });
  });

  app.get('/v1/field/sync/exceptions', async (c) => {
    const p = requireAuth(c);
    const tenants = tenantsWithAny(p, ['field.review']);
    if (!tenants.length) throw new ApiError('forbidden', 'field.review required');
    const rows = (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>(`SELECT * FROM field_sync_operations WHERE tenant_id = ANY($1::text[])
      AND result IN ('conflict','quarantined') AND ($2 = 'all' OR resolution IS NULL) ORDER BY received_at DESC LIMIT 500`, [tenants, c.req.query('include') === 'resolved' ? 'all' : 'open']))).rows;
    const visits = new Map((await deps.db.sys((q) => q.query<Row>('SELECT v.id, v.title, e.name AS site_name FROM service_visits v JOIN energy_sites e ON e.id=v.energy_site_id WHERE v.id = ANY($1::text[])', [rows.map((r) => r.visit_id).filter(Boolean)]))).rows.map((v) => [v.id, v]));
    const visitOf = (id: unknown) => { const v = visits.get(id); return v ? { title: v.title, siteName: v.site_name } : null; };
    return c.json({ people: await people(p, rows.flatMap((r) => [r.user_id, r.resolved_by])), data: rows.map((r) => ({ opId: r.op_id, tenantId: r.tenant_id, userId: r.user_id, visitId: r.visit_id, visit: visitOf(r.visit_id), kind: r.kind, result: r.result, reason: r.reason, payload: r.payload,
      clientCreatedAt: iso(r.client_created_at), receivedAt: iso(r.received_at), resolution: r.resolution ?? null, resolvedBy: r.resolved_by ?? null, resolvedAt: iso(r.resolved_at), resolutionNote: r.resolution_note ?? null })) });
  });

  const Resolve = z.object({ resolution: z.enum(['discarded', 'reentered']), note: z.string().trim().min(5).max(1000) });
  app.post('/v1/field/sync/exceptions/:opId/resolve', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Resolve);
    const tenants = tenantsWithAny(p, ['field.review']);
    if (!tenants.length) throw notFound('sync exception');
    const r = await deps.db.tx({ tenantIds: tenants, userId: p.userId }, async (q) => {
      const row = (await q.query<Row>(`SELECT * FROM field_sync_operations WHERE op_id=$1 AND result IN ('conflict','quarantined')`, [c.req.param('opId')])).rows[0];
      if (!row) throw notFound('sync exception');
      if (row.user_id === p.userId) throw new ApiError('forbidden', 'a person cannot resolve their own sync exception');
      if (row.resolution) throw new ApiError('conflict', 'already resolved');
      await stillIs(q, 'field_sync_operations.resolution', row.op_id as string, null, 'op_id');
      await q.query(`UPDATE field_sync_operations SET resolution=$2, resolved_by=$3, resolved_at=$4, resolution_note=$5 WHERE op_id=$1 AND resolution IS NULL`, [row.op_id, req.resolution, p.userId, deps.now(), req.note]);
      await audit(q, c, { tenantId: s(row.tenant_id), action: 'field.sync.resolved', category: 'energy', targetType: 'service_visit', targetId: s(row.visit_id ?? ''), detail: { opId: row.op_id, result: row.result, resolution: req.resolution } });
      return row;
    });
    // Resolution records the decision only. Nothing in a quarantined or conflicting operation is ever applied by it.
    return c.json({ opId: r.op_id, resolution: req.resolution, applied: false });
  });

  registerFieldDiagnostics(app, deps, { visibleVisit, isWorker, live, requestCtx, recordsVisible: (p, v) => v.provider_tenant_id == null || tenantsWithAny(p, CONTEXT_PERMS).includes(s(v.tenant_id)) || live(v) });

  // ── Instruments ──
  const instrumentDto = (i: Row) => {
    const due = i.calibration_due_on ? String(iso(i.calibration_due_on)).slice(0, 10) : null;
    return { id: i.id, tenantId: i.tenant_id, name: i.name, manufacturer: i.manufacturer ?? null, model: i.model ?? null, serial: i.serial ?? null,
      calibrationDocumentId: i.calibration_document_id ?? null, calibrationDueOn: due, retiredAt: iso(i.retired_at),
      calibrationState: calibrationState({ calibrationDocumentId: (i.calibration_document_id as string) ?? null, calibrationDueOn: due }, localDate(deps.now(), DEFAULT_TIMEZONE)) };
  };
  app.get('/v1/field/instruments', async (c) => {
    const p = requireAuth(c);
    const tenants = tenantsWithAny(p, FIELD_PERMS);
    if (!tenants.length) throw new ApiError('forbidden', 'a field permission is required');
    const rows = (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>('SELECT * FROM field_instruments WHERE tenant_id = ANY($1::text[]) ORDER BY name, id', [tenants]))).rows;
    return c.json({ data: rows.map((r) => instrumentDto(r)) });
  });
  const InstrumentIn = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), name: z.string().trim().min(1).max(120), manufacturer: z.string().trim().max(120).optional(),
    model: z.string().trim().max(120).optional(), serial: z.string().trim().max(120).optional() });
  async function calibrationDoc(tenantId: string, documentId: string) {
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT state FROM documents WHERE id=$1 AND tenant_id=$2 AND deleted_at IS NULL', [documentId, tenantId]))).rows[0];
    if (!d) throw new ApiError('unprocessable', 'the calibration document must be a document of the same organisation');
    if (d.state !== 'stored') throw new ApiError('unprocessable', 'the calibration document has not passed scanning yet');
  }
  app.post('/v1/field/instruments', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, InstrumentIn);
    if (!hasPerm(p, 'field.review', req.tenantId)) throw new ApiError('forbidden', 'field.review required in that organisation');
    const id = newId('fin');
    const now = deps.now();
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      if (req.serial && (await q.query('SELECT 1 FROM field_instruments WHERE tenant_id=$1 AND serial=$2', [req.tenantId, req.serial])).rows.length) throw new ApiError('conflict', 'an instrument with that serial already exists');
      await q.query(`INSERT INTO field_instruments (id, tenant_id, name, manufacturer, model, serial, created_by, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)`,
        [id, req.tenantId, req.name, req.manufacturer ?? null, req.model ?? null, req.serial ?? null, p.userId, now]);
      await audit(q, c, { tenantId: req.tenantId, action: 'field.instrument.registered', category: 'config', targetType: 'field_instrument', targetId: id });
    });
    return c.json({ id, calibrationState: 'no_calibration_evidence' }, 201);
  });
  const Calibration = z.object({ documentId: z.string().min(1).max(64), dueOn: z.iso.date() });
  app.post('/v1/field/instruments/:id/calibration', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Calibration);
    plausibleYear(req.dueOn, 'the next calibration');
    const tenants = tenantsWithAny(p, ['field.review']);
    const i = tenants.length ? (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>('SELECT * FROM field_instruments WHERE id=$1', [c.req.param('id')]))).rows[0] : undefined;
    if (!i) throw notFound('instrument');
    await calibrationDoc(s(i.tenant_id), req.documentId);
    const now = deps.now();
    await deps.db.tx({ tenantIds: [s(i.tenant_id)], userId: p.userId }, async (q) => {
      await q.query('UPDATE field_instruments SET calibration_document_id=$2, calibration_due_on=$3, updated_at=$4 WHERE id=$1', [i.id, req.documentId, req.dueOn, now]);
      await q.query('INSERT INTO field_instrument_certificates (id, tenant_id, instrument_id, document_id, due_on, recorded_by, recorded_at) VALUES ($1,$2,$3,$4,$5,$6,$7)', [newId('fic'), i.tenant_id, i.id, req.documentId, req.dueOn, p.userId, now]);
      await audit(q, c, { tenantId: s(i.tenant_id), action: 'field.instrument.calibration_recorded', category: 'config', targetType: 'field_instrument', targetId: s(i.id), detail: { documentId: req.documentId, dueOn: req.dueOn } });
    });
    return c.json(instrumentDto({ ...i, calibration_document_id: req.documentId, calibration_due_on: req.dueOn }));
  });

  /** Lost, broken or replaced: it can no longer be chosen for a reading. The readings made with it, and its certificates, stay. */
  const Retire = z.object({ reason: z.string().trim().min(5).max(500) }).strict();
  app.post('/v1/field/instruments/:id/retire', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Retire);
    const tenants = tenantsWithAny(p, ['field.review']);
    const i = tenants.length ? (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>('SELECT * FROM field_instruments WHERE id=$1', [c.req.param('id')]))).rows[0] : undefined;
    if (!i) throw notFound('instrument');
    const now = deps.now();
    await deps.db.tx({ tenantIds: [s(i.tenant_id)], userId: p.userId }, async (q) => {
      const u = await q.query('UPDATE field_instruments SET retired_at=$2, updated_at=$2 WHERE id=$1 AND retired_at IS NULL RETURNING id', [i.id, now]);
      if (!u.rows.length) throw new ApiError('conflict', 'this instrument is already retired');
      await audit(q, c, { tenantId: s(i.tenant_id), action: 'field.instrument.retired', category: 'config', targetType: 'field_instrument', targetId: s(i.id), detail: { reason: req.reason } });
    });
    return c.json(instrumentDto({ ...i, retired_at: now }));
  });

  // ── Time entries (no rates, costs or pay) ──
  app.get('/v1/field/time-entries', async (c) => {
    const p = requireAuth(c);
    const team = c.req.query('scope') === 'team';
    const tenants = tenantsWithAny(p, team ? ['field.review'] : FIELD_PERMS);
    if (!tenants.length) throw new ApiError('forbidden', team ? 'field.review required' : 'a field permission is required');
    const rows = (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>(`SELECT t.*, t.status <> 'rejected' AND EXISTS (SELECT 1 FROM field_time_entries o WHERE o.tenant_id=t.tenant_id AND o.user_id=t.user_id AND o.id<>t.id AND o.status<>'rejected'
        AND o.started_at < t.ended_at AND o.ended_at > t.started_at) AS overlaps
      FROM (SELECT * FROM field_time_entries WHERE tenant_id = ANY($1::text[]) AND ($2 OR user_id=$3) AND ($4::text IS NULL OR visit_id=$4) ORDER BY started_at DESC, id LIMIT ${LIST_LIMIT + 1}) t
      ORDER BY t.started_at DESC, t.id`, [tenants, team, p.userId, c.req.query('visitId') ?? null]))).rows;
    const truncated = rows.length > LIST_LIMIT; if (truncated) rows.pop();
    return c.json({ truncated, data: rows.map((t) => ({ id: t.id, tenantId: t.tenant_id, visitId: t.visit_id, userId: t.user_id, kind: t.kind, startedAt: iso(t.started_at), endedAt: iso(t.ended_at),
      minutes: Math.round((new Date(s(t.ended_at)).getTime() - new Date(s(t.started_at)).getTime()) / 60_000), note: t.note ?? null, status: t.status,
      decidedBy: t.decided_by ?? null, decidedAt: iso(t.decided_at), overlaps: t.overlaps, decisionNote: t.decision_note ?? null })) });
  });
  const TimeDecision = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(1000).optional() });
  app.post('/v1/field/time-entries/:id/decision', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, TimeDecision);
    const tenants = tenantsWithAny(p, ['field.review']);
    const t = tenants.length ? (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>('SELECT * FROM field_time_entries WHERE id=$1', [c.req.param('id')]))).rows[0] : undefined;
    if (!t) throw notFound('time entry');
    if (t.user_id === p.userId) throw new ApiError('forbidden', 'a person cannot approve their own time');
    if (t.status !== 'recorded') throw new ApiError('conflict', `the time entry is already ${s(t.status)}`);
    if (req.decision === 'reject' && (!req.note || req.note.length < 5)) throw new ApiError('unprocessable', 'a reason of at least 5 characters is required');
    const status = req.decision === 'approve' ? 'approved' : 'rejected';
    await deps.db.tx({ tenantIds: [s(t.tenant_id)], userId: p.userId }, async (q) => {
      const u = await q.query(`UPDATE field_time_entries SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5 WHERE id=$1 AND status='recorded' RETURNING id`, [t.id, status, p.userId, deps.now(), req.note ?? null]);
      if (!u.rows.length) throw new ApiError('conflict', 'the time entry was decided concurrently');
      await audit(q, c, { tenantId: s(t.tenant_id), action: `field.time.${status}`, category: 'energy', targetType: 'field_time_entry', targetId: s(t.id) });
    });
    return c.json({ id: t.id, status });
  });
}

/** For the document upload path: certificates of an instrument are attached by supervisors of its organisation and read by its field staff. */
export async function instrumentEvidenceAccess(deps: Deps, p: Principal, id: string): Promise<{ tenantId: string; siteId: string; write: boolean; read: boolean } | null> {
  const i = (await deps.db.sys((q) => q.query<Row>('SELECT tenant_id FROM field_instruments WHERE id=$1', [id]))).rows[0];
  if (!i) return null;
  const write = hasPerm(p, 'field.review', s(i.tenant_id));
  return { tenantId: s(i.tenant_id), siteId: '', write, read: write || FIELD_PERMS.some((x) => hasPerm(p, x, s(i.tenant_id))) };
}

/** For the document upload path: may `p` attach evidence to (write) or read evidence of this visit? */
export async function visitEvidenceAccess(deps: Deps, p: Principal, visitId: string): Promise<{ tenantId: string; siteId: string; write: boolean; read: boolean } | null> {
  const v = (await deps.db.sys((q) => q.query<Row>(`SELECT v.tenant_id, v.energy_site_id, v.provider_tenant_id, v.assignee_user_id, v.state, d.status AS del_status, d.effective_from AS del_from, d.expires_at AS del_expires
    FROM service_visits v LEFT JOIN service_delegations d ON d.id=v.delegation_id WHERE v.id=$1`, [visitId]))).rows[0];
  if (!v) return null;
  const now = deps.now().getTime();
  const inForce = v.provider_tenant_id == null || (v.del_status === 'active' && new Date(s(v.del_from)).getTime() <= now && new Date(s(v.del_expires)).getTime() > now);
  const acts = (perm: Permission) => v.provider_tenant_id == null ? siteAllowed(p, perm, s(v.tenant_id), s(v.energy_site_id)) : hasPerm(p, perm, s(v.provider_tenant_id)) && inForce;
  const write = v.assignee_user_id === p.userId && acts('field.work') && v.state === 'in_progress';
  const read = write || (v.assignee_user_id === p.userId && acts('field.work')) || acts('field.review') || acts('field.dispatch') || siteAllowed(p, 'workorders.read', s(v.tenant_id), s(v.energy_site_id));
  return { tenantId: s(v.tenant_id), siteId: s(v.energy_site_id), write, read };
}
