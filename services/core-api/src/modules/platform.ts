// REAP platform administration: organisations, accounts, health, jobs, integrations, incidents,
// security events, audit integrity — with least privilege.
//
// • Platform administrators see platform metadata (names, counts, states), never customer records.
// • Customer data needs a support-access grant (≤ 8 h, specific permissions) approved by a second
//   person: another platform administrator, or an administrator of the customer organisation.
// • Sensitive operations (support access, suspending/reactivating an organisation, shortening a
//   retention period) are approval requests; the database rejects self-approval.
// • Suspending a compromised USER account is immediate (one person) because speed matters; it is
//   audited, raises a security event and can be reversed.
import { redactString } from '../obs/log';
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { GRANTABLE_PERMISSIONS, type Permission } from '@tropos/shared';
import type { Deps, Env } from './common';
import { cut, audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError, notFound } from '../http/errors';
import { recordSecurityEvent, sealAudit, verifyAuditChain } from '../services/security';
import { healthChecks, partChecks } from '../services/monitor';
import { redactAddress } from '../services/messages';
import { clientIp } from '../http/client-ip';
import { snapshotTerritory, territoryReadiness } from './regional';

type Row = Record<string, unknown>;
const isPlatformAdmin = (p: { memberships: { role: string }[] }) => p.memberships.some((m) => m.role === 'platform_admin');
const APPROVAL_TTL_H = 24;

function requirePlatform(c: Context<Env>) {
  const p = requireAuth(c);
  if (!isPlatformAdmin(p)) throw new ApiError('forbidden', 'platform administrators only');
  return p;
}

const ApprovalIn = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('support_access'), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), reason: z.string().trim().min(10).max(500),
    permissions: z.array(z.enum(GRANTABLE_PERMISSIONS as unknown as [Permission, ...Permission[]])).min(1).max(GRANTABLE_PERMISSIONS.length),
    durationMinutes: z.number().int().min(15).max(480).default(60) }),
  z.object({ kind: z.literal('tenant_suspend'), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), reason: z.string().trim().min(10).max(500) }),
  z.object({ kind: z.literal('tenant_reactivate'), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), reason: z.string().trim().min(10).max(500) }),
  z.object({ kind: z.literal('territory_activate'), territoryCode: z.string().regex(/^[A-Z]{2}$/), reason: z.string().trim().min(10).max(500) }),
  z.object({ kind: z.literal('retention_shorten'), dataClass: z.string().min(2).max(60), retainDays: z.number().int().min(1).max(3650), reason: z.string().trim().min(10).max(500) }),
]);
type ApprovalReq = z.infer<typeof ApprovalIn>;

/** The words of an error without addresses, tokens or keys: a mail server may repeat the recipient (C.10.9; `/v1/system/jobs` did so already). */
const cleared = (e: unknown) => (e == null ? null : redactString(String(e)));
const view = (r: Row) => ({ id: r.id, kind: r.kind, tenantId: r.tenant_id ?? null, payload: r.payload, reason: r.reason, state: r.state,
  requestedBy: r.requested_by, requestedAt: iso(r.requested_at), expiresAt: iso(r.expires_at), decidedBy: r.decided_by ?? null, decidedAt: iso(r.decided_at), decisionNote: r.decision_note ?? null });

export function registerPlatform(app: Hono<Env>, deps: Deps) {
  const ip = (c: Context<Env>) => clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS);

  // ── Overview: organisations with counts and states (no customer records) ───────────────────
  app.get('/v1/platform/overview', async (c) => {
    requirePlatform(c);
    const r = await deps.db.sys(async (q) => ({
      tenants: (await q.query<Row>(`SELECT t.id, t.name, t.kind, t.territory, t.plan_id, t.products, t.status, t.status_reason, t.created_at,
          (SELECT count(*) FROM memberships m WHERE m.tenant_id=t.id) AS members,
          (SELECT count(*) FROM sites s WHERE s.tenant_id=t.id) AS sites,
          (SELECT count(*) FROM chargers ch WHERE ch.tenant_id=t.id) AS chargers,
          (SELECT count(*) FROM energy_sites e WHERE e.tenant_id=t.id) AS energy_sites,
          (SELECT count(*) FROM vehicles v WHERE v.tenant_id=t.id AND v.archived_at IS NULL AND v.owner_user_id IS NULL) AS vehicles
        FROM tenants t ORDER BY t.name`)).rows,
      openIncidents: Number((await q.query<Row>(`SELECT count(*) n FROM incidents WHERE status <> 'resolved'`)).rows[0]!.n),
      pendingApprovals: Number((await q.query<Row>(`SELECT count(*) n FROM approval_requests WHERE state='pending' AND expires_at > $1`, [deps.now().toISOString()])).rows[0]!.n),
      securityHigh24h: Number((await q.query<Row>(`SELECT count(*) n FROM security_events WHERE severity='high' AND at > $1`, [new Date(deps.now().getTime() - 86_400_000).toISOString()])).rows[0]!.n),
    }));
    const checks = (await Promise.all([healthChecks(deps), partChecks(deps, 5_000)])).flat();
    return c.json({
      health: { status: checks.every((x) => x.ok) ? 'ok' : 'degraded', checks }, jobs: await deps.jobs.stats(),
      openIncidents: r.openIncidents, pendingApprovals: r.pendingApprovals, securityHigh24h: r.securityHigh24h,
      tenants: r.tenants.map((t) => ({ id: t.id, name: t.name, kind: t.kind, territory: t.territory, planId: t.plan_id, products: t.products, status: t.status, statusReason: t.status_reason ?? null,
        createdAt: iso(t.created_at), counts: { members: num(t.members), sites: num(t.sites), chargers: num(t.chargers), energySites: num(t.energy_sites), vehicles: num(t.vehicles) } })),
    });
  });

  // Users of one organisation: account administration (identity and roles only).
  app.get('/v1/platform/users', async (c) => {
    requirePlatform(c);
    const tenantId = c.req.query('tenantId');
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT u.id, u.email, u.display_name, u.disabled_at, u.created_at, array_agg(m.tenant_id || ':' || m.role ORDER BY m.tenant_id) AS roles
      FROM users u JOIN memberships m ON m.user_id=u.id WHERE ($1::text IS NULL OR m.tenant_id=$1) AND u.erased_at IS NULL GROUP BY u.id ORDER BY u.email LIMIT 500`, [tenantId ?? null]))).rows;
    return c.json({ data: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, disabled: !!u.disabled_at, createdAt: iso(u.created_at), roles: u.roles })) });
  });

  // Immediate suspension of a compromised account (revokes every session).
  const Suspend = z.object({ reason: z.string().trim().min(10).max(300) });
  app.post('/v1/platform/users/:id/suspend', async (c) => {
    const p = requirePlatform(c);
    const req = await body(c, Suspend);
    const id = c.req.param('id');
    if (id === p.userId) throw new ApiError('forbidden', 'you cannot suspend yourself');
    const u = (await deps.db.sys((q) => q.query<Row>('SELECT id FROM users WHERE id=$1', [id]))).rows[0];
    if (!u) throw notFound('user');
    // C.9.2.5 (ADM-C92-01): guarded, so a repeated or concurrent suspension cannot overwrite the original suspension
    // time or record a second audit event; an erased account cannot be suspended. Mirrors reactivation (409).
    await deps.db.sys(async (q) => {
      const cur = (await q.query<Row>('SELECT disabled_at, erased_at, suspended_by_platform FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (cur?.erased_at) throw new ApiError('conflict', 'this account has been erased');
      // An account that its organisation has deactivated can still be suspended here: otherwise the organisation could open it again.
      if (cur?.disabled_at && cur.suspended_by_platform) throw new ApiError('conflict', 'this account is already suspended');
      await q.query('UPDATE users SET disabled_at=coalesce(disabled_at,$2), suspended_by_platform=true, session_epoch=session_epoch+1 WHERE id=$1', [id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: 'platform.user.suspended', category: 'auth', targetType: 'user', targetId: id, detail: { reason: req.reason } });
    });
    await deps.sessions.revokeAll(id, 'platform_suspension');
    await recordSecurityEvent(deps, { kind: 'admin.user_suspended', userId: id, ip: ip(c), detail: { by: p.userId } });
    return c.json({ id, suspended: true });
  });

  // C.9.1 (C91-CON-01): undo a suspension without editing the database. A reason is required; the person signs in again
  // (their sessions were revoked at suspension and stay revoked); audited and recorded as a security event.
  app.post('/v1/platform/users/:id/reactivate', async (c) => {
    const p = requirePlatform(c);
    const req = await body(c, Suspend);
    const id = c.req.param('id');
    const done = await deps.db.sys(async (q) => {
      const u = (await q.query<Row>('SELECT id, disabled_at, erased_at FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!u || u.erased_at) return 'missing' as const;
      if (!u.disabled_at) return 'active' as const;
      await q.query('UPDATE users SET disabled_at=NULL, suspended_by_platform=false WHERE id=$1', [id]);
      await audit(q, c, { tenantId: null, action: 'platform.user.reactivated', category: 'auth', targetType: 'user', targetId: id, detail: { reason: req.reason } });
      return 'ok' as const;
    });
    if (done === 'missing') throw notFound('user');
    if (done === 'active') throw new ApiError('conflict', 'this account is not suspended');
    await recordSecurityEvent(deps, { kind: 'admin.user_reactivated', userId: id, ip: ip(c), detail: { by: p.userId } });
    return c.json({ id, suspended: false });
  });

  // Failed background jobs (payload keys only — payloads may reference customer records).
  app.get('/v1/platform/jobs', async (c) => {
    requirePlatform(c);
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT id, kind, state, attempts, max_attempts, last_error, run_at, updated_at, dedupe_key FROM jobs WHERE state = ANY($1) ORDER BY (state <> 'dead'), id DESC LIMIT 201`,
      [(c.req.query('state') ?? 'dead').split(',').filter((x) => ['queued', 'running', 'done', 'dead'].includes(x)).slice(0, 5)]))).rows);
    return c.json({ truncated, data: rows.map((j) => ({ id: num(j.id), kind: j.kind, state: j.state, attempts: num(j.attempts), maxAttempts: num(j.max_attempts), lastError: cleared(j.last_error), runAt: iso(j.run_at), updatedAt: iso(j.updated_at) })) });
  });

  // C.7.3: transactional messages (platform administrators). Recipients are redacted; message bodies, links and
  // secrets are never returned (the secret is ciphertext at rest and erased after delivery).
  const MSG_STATES = ['queued', 'sending', 'sent', 'failed', 'unknown', 'not_configured', 'rate_limited', 'cancelled', 'delivered', 'bounced'];
  app.get('/v1/platform/messages', async (c) => {
    requirePlatform(c);
    const states = (c.req.query('state') ?? MSG_STATES.join(',')).split(',').filter((x) => MSG_STATES.includes(x)).slice(0, MSG_STATES.length);
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT id, channel, template, recipient, tenant_id, jurisdiction, subject_type, subject_id, state, provider, attempts, last_error, created_at, sent_at,
        secret_ciphertext IS NOT NULL AS holds_secret FROM outbound_messages WHERE state = ANY($1) ORDER BY created_at DESC, id LIMIT 201`, [states]))).rows);
    const counts = Object.fromEntries((await deps.db.sys((q) => q.query<Row>(`SELECT state, count(*)::int n FROM outbound_messages GROUP BY state`))).rows.map((r) => [r.state, num(r.n)]));
    return c.json({ provider: deps.mail.name, counts, truncated, data: rows.map((m) => ({ id: m.id, channel: m.channel, template: m.template, recipient: redactAddress(String(m.recipient)), tenantId: m.tenant_id ?? null,
      jurisdiction: m.jurisdiction ?? null, subject: m.subject_type ? { type: m.subject_type, id: m.subject_id } : null, state: m.state, provider: m.provider ?? null, attempts: num(m.attempts),
      lastError: cleared(m.last_error), holdsSecret: !!m.holds_secret, createdAt: iso(m.created_at), sentAt: iso(m.sent_at) })) });
  });
  app.post('/v1/platform/messages/:id/cancel', async (c) => {
    const p = requirePlatform(c);
    const r = await deps.db.sys(async (q) => {
      const u = (await q.query<Row>(`UPDATE outbound_messages SET state='cancelled', secret_ciphertext=NULL, last_error='cancelled by a platform administrator', updated_at=$2 WHERE id=$1 AND state='queued' RETURNING id`, [c.req.param('id'), deps.now().toISOString()])).rows[0];
      if (!u) { if (!(await q.query<Row>('SELECT 1 FROM outbound_messages WHERE id=$1', [c.req.param('id')])).rows[0]) throw notFound('message'); throw new ApiError('conflict', 'only a queued message can be cancelled'); }
      await audit(q, c, { tenantId: null, action: 'platform.message.cancelled', category: 'config', targetType: 'message', targetId: String(u.id) });
      return u;
    });
    void p;
    return c.json({ id: r.id, state: 'cancelled' });
  });

  // Integration health across organisations (states only).
  app.get('/v1/platform/integrations', async (c) => {
    requirePlatform(c);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT i.id, i.tenant_id, t.name AS tenant, i.adapter, i.mode, i.status, i.enabled, i.poll_state, i.last_success_at, i.consecutive_failures, i.last_error
      FROM integration_connections i JOIN tenants t ON t.id=i.tenant_id ORDER BY i.tenant_id, i.adapter`))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, tenantId: r.tenant_id, tenant: r.tenant, adapter: r.adapter, mode: r.mode, status: r.status, enabled: r.enabled, pollState: r.poll_state,
      lastSuccessAt: iso(r.last_success_at), consecutiveFailures: num(r.consecutive_failures), lastError: cleared(r.last_error) })) });
  });

  // ── Approvals (two-person rule) ────────────────────────────────────────────────────────────
  app.post('/v1/platform/approvals', async (c) => {
    const p = requirePlatform(c);
    const req: ApprovalReq = await body(c, ApprovalIn);
    const tenantId = 'tenantId' in req ? req.tenantId : null;
    if (tenantId) {
      const t = (await deps.db.sys((q) => q.query<Row>('SELECT id, status FROM tenants WHERE id=$1', [tenantId]))).rows[0];
      if (!t) throw notFound('organisation');
      if (tenantId === 'ten_platform') throw new ApiError('unprocessable', 'the platform organisation is not a customer');
      if (req.kind === 'tenant_suspend' && t.status === 'suspended') throw new ApiError('conflict', 'organisation already suspended');
      if (req.kind === 'tenant_reactivate' && t.status !== 'suspended') throw new ApiError('conflict', 'organisation is not suspended');
    }
    if (req.kind === 'territory_activate') {
      const t = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM territories WHERE code=$1', [req.territoryCode]))).rows[0];
      if (!t) throw notFound('territory');
      if (t.status === 'active') throw new ApiError('conflict', 'territory is already active');
      const blockers = territoryReadiness(t);
      if (blockers.length) throw new ApiError('unprocessable', `territory not ready: ${blockers.join('; ')}`);
    }
    if (req.kind === 'retention_shorten') {
      const pol = (await deps.db.sys((q) => q.query<Row>('SELECT retain_days, action FROM retention_policies WHERE data_class=$1', [req.dataClass]))).rows[0];
      if (!pol) throw notFound('retention policy');
      if (pol.action === 'keep') throw new ApiError('unprocessable', 'financial and audit records are kept; their retention cannot be shortened here');
    }
    const id = newId('apr');
    const { reason, kind } = req;
    const payload = req.kind === 'support_access' ? { permissions: req.permissions, durationMinutes: req.durationMinutes, grantee: p.userId }
      : req.kind === 'retention_shorten' ? { dataClass: req.dataClass, retainDays: req.retainDays }
      : req.kind === 'territory_activate' ? { territoryCode: req.territoryCode } : {};
    await deps.db.sys(async (q) => {
      await q.query(`INSERT INTO approval_requests (id,kind,tenant_id,payload,reason,requested_by,requested_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, kind, tenantId, JSON.stringify(payload), reason, p.userId, deps.now().toISOString(), new Date(deps.now().getTime() + APPROVAL_TTL_H * 3_600_000).toISOString()]);
      await audit(q, c, { tenantId, action: `platform.approval.requested.${kind}`, category: 'config', targetType: 'approval', targetId: id });
    });
    await recordSecurityEvent(deps, { kind: 'admin.approval_requested', userId: p.userId, tenantId, ip: ip(c), detail: { approval: id, kind } });
    return c.json(view((await deps.db.sys((q) => q.query<Row>('SELECT * FROM approval_requests WHERE id=$1', [id]))).rows[0]!), 201);
  });

  // Platform admins see all approvals; an organisation's admins see support-access requests for their organisation.
  app.get('/v1/platform/approvals', async (c) => {
    const p = requireAuth(c);
    const orgAdminOf = p.memberships.filter((m) => m.role === 'org_admin').map((m) => m.tenantId);
    if (!isPlatformAdmin(p) && !orgAdminOf.length) throw new ApiError('forbidden', 'administrators only');
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT * FROM approval_requests WHERE ($1 OR (kind='support_access' AND tenant_id = ANY($2))) AND ($3::text IS NULL OR state=$3) ORDER BY (state <> 'pending'), requested_at DESC, id LIMIT 201`,
      [isPlatformAdmin(p), orgAdminOf, c.req.query('state') ?? null]))).rows);
    return c.json({ truncated, data: rows.map(view) });
  });

  const Decide = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().min(3).max(300) });
  app.post('/v1/platform/approvals/:id/decide', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Decide);
    const a = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM approval_requests WHERE id=$1', [c.req.param('id')]))).rows[0];
    const customerAdmin = a?.kind === 'support_access' && p.memberships.some((m) => m.role === 'org_admin' && m.tenantId === a.tenant_id);
    if (!a || !(isPlatformAdmin(p) || customerAdmin)) throw notFound('approval');
    if (a.requested_by === p.userId) throw new ApiError('forbidden', 'a second person must decide (two-person rule)');
    if (a.state !== 'pending') throw new ApiError('conflict', `approval is ${a.state}`);
    if (new Date(a.expires_at as string).getTime() <= deps.now().getTime()) {
      await deps.db.sys((q) => q.query(`UPDATE approval_requests SET state='expired' WHERE id=$1`, [a.id]));
      throw new ApiError('conflict', 'approval request expired');
    }
    const now = deps.now();
    let grantId: string | null = null;
    await deps.db.sys(async (q) => {
      const upd = await q.query(`UPDATE approval_requests SET state=$2, decided_by=$3, decided_at=$4, decision_note=$5 WHERE id=$1 AND state='pending' RETURNING id`,
        [a.id, req.decision === 'approve' ? 'approved' : 'rejected', p.userId, now.toISOString(), req.note]);
      if (!upd.rows.length) throw new ApiError('conflict', 'approval already decided');
      await audit(q, c, { tenantId: (a.tenant_id as string) ?? null, action: `platform.approval.${req.decision === 'approve' ? 'approved' : 'rejected'}.${a.kind}`, category: 'config', targetType: 'approval', targetId: a.id as string });
      if (req.decision !== 'approve') return;
      const payload = a.payload as Record<string, any>;
      if (a.kind === 'support_access') {
        grantId = newId('sag');
        await q.query(`INSERT INTO support_access_grants (id,tenant_id,grantee_user_id,permissions,reason,approval_id,starts_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [grantId, a.tenant_id, a.requested_by, payload.permissions, a.reason, a.id, now.toISOString(), new Date(now.getTime() + Number(payload.durationMinutes) * 60_000).toISOString()]);
        await audit(q, c, { tenantId: a.tenant_id as string, action: 'platform.support_access.granted', category: 'data_access', targetType: 'grant', targetId: grantId, detail: { grantee: a.requested_by, permissions: payload.permissions, minutes: payload.durationMinutes } });
      } else if (a.kind === 'tenant_suspend' || a.kind === 'tenant_reactivate') {
        const suspend = a.kind === 'tenant_suspend';
        await q.query('UPDATE tenants SET status=$2, status_reason=$3, status_changed_at=$4 WHERE id=$1', [a.tenant_id, suspend ? 'suspended' : 'active', a.reason, now.toISOString()]);
        await audit(q, c, { tenantId: a.tenant_id as string, action: suspend ? 'platform.tenant.suspended' : 'platform.tenant.reactivated', category: 'config', targetType: 'tenant', targetId: a.tenant_id as string });
      } else if (a.kind === 'territory_activate') {
        const t = (await q.query<Row>('SELECT * FROM territories WHERE code=$1 FOR UPDATE', [payload.territoryCode])).rows[0];
        const blockers = t ? territoryReadiness(t) : ['territory missing'];
        if (blockers.length) throw new ApiError('conflict', `territory no longer ready: ${blockers.join('; ')}`);
        await q.query(`UPDATE territories SET status='active' WHERE code=$1`, [payload.territoryCode]);
        await snapshotTerritory(q, payload.territoryCode, `activated (approval ${a.id}): ${a.reason}`, p.userId, now);
        await audit(q, c, { tenantId: null, action: 'territory.activated', category: 'config', targetType: 'territory', targetId: payload.territoryCode, detail: { approval: a.id } });
      } else if (a.kind === 'retention_shorten') {
        await q.query('UPDATE retention_policies SET retain_days=$2 WHERE data_class=$1', [payload.dataClass, payload.retainDays]);
        await audit(q, c, { tenantId: null, action: 'privacy.retention.changed', category: 'config', targetType: 'retention', targetId: payload.dataClass, detail: { retainDays: payload.retainDays, approval: a.id } });
      }
    });
    if (a.kind === 'tenant_suspend' && req.decision === 'approve') {
      // Everyone whose only access was through the suspended organisation loses it on the next request.
      const users = (await deps.db.sys((q) => q.query<Row>('SELECT DISTINCT user_id FROM memberships WHERE tenant_id=$1', [a.tenant_id]))).rows;
      for (const u of users) await deps.sessions.revokeAll(u.user_id as string, 'organisation_suspended');
    }
    await recordSecurityEvent(deps, { kind: a.kind === 'support_access' && grantId ? 'admin.access_granted' : a.kind === 'tenant_suspend' && req.decision === 'approve' ? 'admin.tenant_suspended' : a.kind === 'tenant_reactivate' && req.decision === 'approve' ? 'admin.tenant_reactivated' : 'admin.approval_decided',
      userId: p.userId, tenantId: (a.tenant_id as string) ?? null, ip: ip(c), detail: { approval: a.id, decision: req.decision } });
    return c.json({ ...view((await deps.db.sys((q) => q.query<Row>('SELECT * FROM approval_requests WHERE id=$1', [a.id]))).rows[0]!), grantId });
  });

  app.get('/v1/platform/access-grants', async (c) => {
    const p = requireAuth(c);
    const orgAdminOf = p.memberships.filter((m) => m.role === 'org_admin').map((m) => m.tenantId);
    if (!isPlatformAdmin(p) && !orgAdminOf.length) throw new ApiError('forbidden', 'administrators only');
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT g.*, u.display_name AS grantee FROM support_access_grants g JOIN users u ON u.id=g.grantee_user_id
      WHERE ($1 OR g.tenant_id = ANY($2)) ORDER BY (g.revoked_at IS NOT NULL OR g.expires_at <= $3), g.starts_at DESC, g.id LIMIT 201`, [isPlatformAdmin(p), orgAdminOf, deps.now().toISOString()]))).rows); // who has access now, first
    const now = deps.now().getTime();
    return c.json({ truncated, data: rows.map((g) => ({ id: g.id, tenantId: g.tenant_id, grantee: g.grantee, granteeUserId: g.grantee_user_id, permissions: g.permissions, reason: g.reason, approvalId: g.approval_id,
      startsAt: iso(g.starts_at), expiresAt: iso(g.expires_at), revokedAt: iso(g.revoked_at), active: !g.revoked_at && new Date(g.expires_at as string).getTime() > now })) });
  });

  // The grantee, any platform admin, or the customer's org admin can end a grant early.
  app.post('/v1/platform/access-grants/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const g = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM support_access_grants WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!g || !(isPlatformAdmin(p) || p.memberships.some((m) => m.role === 'org_admin' && m.tenantId === g.tenant_id))) throw notFound('grant');
    if (g.revoked_at) return c.json({ id: g.id, revoked: true });
    // C.9.2.5 (ADM-C92-02): only the request that actually revokes records it; a concurrent revoke is idempotent and
    // never overwrites who revoked the grant or duplicates the audit and security events.
    const won = await deps.db.sys(async (q) => {
      const upd = await q.query('UPDATE support_access_grants SET revoked_at=$2, revoked_by=$3 WHERE id=$1 AND revoked_at IS NULL RETURNING id', [g.id, deps.now().toISOString(), p.userId]);
      if (!upd.rows.length) return false;
      await audit(q, c, { tenantId: g.tenant_id as string, action: 'platform.support_access.revoked', category: 'data_access', targetType: 'grant', targetId: g.id as string });
      return true;
    });
    if (!won) return c.json({ id: g.id, revoked: true });
    await recordSecurityEvent(deps, { kind: 'admin.access_revoked', userId: p.userId, tenantId: g.tenant_id as string, ip: ip(c), detail: { grant: g.id } });
    return c.json({ id: g.id, revoked: true });
  });

  // ── Incidents ─────────────────────────────────────────────────────────────────────────────
  const IncidentIn = z.object({ severity: z.enum(['S1', 'S2', 'S3', 'S4']), title: z.string().trim().min(5).max(200), tenantId: z.string().regex(/^ten_[a-z0-9_]+$/).optional(), note: z.string().trim().min(3).max(2000) });
  app.post('/v1/platform/incidents', async (c) => {
    const p = requirePlatform(c);
    const req = await body(c, IncidentIn);
    const id = newId('inc');
    await deps.db.sys(async (q) => {
      await q.query(`INSERT INTO incidents (id,severity,title,tenant_id,opened_by,opened_at) VALUES ($1,$2,$3,$4,$5,$6)`, [id, req.severity, req.title, req.tenantId ?? null, p.userId, deps.now().toISOString()]);
      await q.query(`INSERT INTO incident_events (incident_id,at,actor_user_id,kind,body) VALUES ($1,$2,$3,'note',$4)`, [id, deps.now().toISOString(), p.userId, req.note]);
      await audit(q, c, { tenantId: req.tenantId ?? null, action: 'platform.incident.opened', category: 'config', targetType: 'incident', targetId: id, detail: { severity: req.severity } });
    });
    if (req.severity === 'S1' || req.severity === 'S2') deps.alerts.alert(`incident.${id}`, `${req.severity} incident opened: ${req.title}`);
    return c.json({ id, severity: req.severity, status: 'open' }, 201);
  });

  app.get('/v1/platform/incidents', async (c) => {
    requirePlatform(c);
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT i.*, (SELECT json_agg(json_build_object('at', e.at, 'kind', e.kind, 'body', e.body, 'actor', e.actor_user_id) ORDER BY e.id) FROM incident_events e WHERE e.incident_id=i.id) AS timeline
      FROM incidents i ORDER BY (i.status='resolved'), i.opened_at DESC, i.id LIMIT 201`))).rows);
    return c.json({ truncated, data: rows.map((i) => ({ id: i.id, severity: i.severity, title: i.title, status: i.status, tenantId: i.tenant_id ?? null, openedAt: iso(i.opened_at), resolvedAt: iso(i.resolved_at), source: i.source, timeline: i.timeline ?? [] })) });
  });

  const IncidentUpd = z.object({ status: z.enum(['open', 'mitigated', 'resolved']).optional(), severity: z.enum(['S1', 'S2', 'S3', 'S4']).optional(), note: z.string().trim().min(3).max(2000) });
  app.post('/v1/platform/incidents/:id/update', async (c) => {
    const p = requirePlatform(c);
    const req = await body(c, IncidentUpd);
    const i = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM incidents WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!i) throw notFound('incident');
    const at = deps.now().toISOString();
    await deps.db.sys(async (q) => {
      if (req.status && req.status !== i.status) {
        await q.query('UPDATE incidents SET status=$2, resolved_at=$3 WHERE id=$1', [i.id, req.status, req.status === 'resolved' ? at : null]);
        await q.query(`INSERT INTO incident_events (incident_id,at,actor_user_id,kind,body) VALUES ($1,$2,$3,'status',$4)`, [i.id, at, p.userId, `${i.status} → ${req.status}`]);
      }
      if (req.severity && req.severity !== i.severity) {
        await q.query('UPDATE incidents SET severity=$2 WHERE id=$1', [i.id, req.severity]);
        await q.query(`INSERT INTO incident_events (incident_id,at,actor_user_id,kind,body) VALUES ($1,$2,$3,'severity',$4)`, [i.id, at, p.userId, `${i.severity} → ${req.severity}`]);
      }
      await q.query(`INSERT INTO incident_events (incident_id,at,actor_user_id,kind,body) VALUES ($1,$2,$3,'note',$4)`, [i.id, at, p.userId, req.note]);
      await audit(q, c, { tenantId: (i.tenant_id as string) ?? null, action: 'platform.incident.updated', category: 'config', targetType: 'incident', targetId: i.id as string, detail: { status: req.status ?? null, severity: req.severity ?? null } });
    });
    return c.json({ id: i.id, status: req.status ?? i.status, severity: req.severity ?? i.severity });
  });

  // ── Security events and audit integrity ───────────────────────────────────────────────────
  app.get('/v1/platform/security-events', async (c) => {
    requirePlatform(c);
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT id, at, kind, severity, user_id, tenant_id, source, detail FROM security_events WHERE ($1::text IS NULL OR severity=$1) ORDER BY id DESC LIMIT 300`, [c.req.query('severity') ?? null]))).rows;
    return c.json({ data: rows.map((e) => ({ id: num(e.id), at: iso(e.at), kind: e.kind, severity: e.severity, userId: e.user_id ?? null, tenantId: e.tenant_id ?? null, source: e.source ?? null, detail: e.detail })) });
  });

  app.post('/v1/platform/audit/seal', async (c) => {
    requirePlatform(c);
    return c.json(await sealAudit(deps));
  });
  app.get('/v1/platform/audit/verify', async (c) => {
    requirePlatform(c);
    const r = await verifyAuditChain(deps);
    if (!r.ok) deps.alerts.alert('audit.chain.broken', `Audit chain verification failed at seal ${r.brokenSealId}: ${r.reason}`);
    return c.json(r);
  });
}
