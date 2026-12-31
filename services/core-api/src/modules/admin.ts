// Administration: the audit log, organisations and their first administrator, users, departments, health of the system and failed jobs.
import type { Hono } from 'hono';
import { z } from 'zod';
import { createHash, randomBytes } from 'node:crypto';
import { planById } from '@tropos/shared';
import { healthChecks, partChecks } from '../services/monitor';
import { profileOf } from '../config';
import type { Deps, Env } from './common';
import { audit, body, cut, iso, newId, num, requireAuth } from './common';
import { ctxWhole, hasPerm } from '../auth/principal';
import { sendInvitation } from './identity';
import { ApiError } from '../http/errors';
import { redactString } from '../obs/log';

type Row = Record<string, unknown>;

const AuditQuery = z.object({ category: z.enum(['auth', 'money', 'charger', 'data_access', 'config', 'consent', 'energy', 'support']).optional(),
  before: z.string().regex(/^\d{1,18}$/).optional(), limit: z.coerce.number().int().min(1).max(200).default(200) });

const AMOUNT = /tariff|savings|Minor(PerKwh)?$/i;
/** The same entry without the amounts in it. */
const withoutAmounts = (v: unknown): unknown => (Array.isArray(v) ? v.map(withoutAmounts) : v && typeof v === 'object' && !(v instanceof Date) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, AMOUNT.test(k) ? 'not shown to your role' : withoutAmounts(x)])) : v);
export function registerAdmin(app: Hono<Env>, deps: Deps) {
  app.get('/v1/audit-events', async (c) => {
    const p = requireAuth(c);
    const whole = ctxWhole(p, 'audit.read'); // an entry names no site
    if (!whole.tenantIds.length) throw new ApiError('forbidden', 'audit.read required for the whole organisation');
    // C.10.6: filter and page here. Operations filtered the newest 200 entries in the browser, so "Money" could look empty while there
    // were entries. `before` is the id of the last entry seen; the order is by time, then id, so pages neither overlap nor skip.
    const f = AuditQuery.safeParse({ category: c.req.query('category'), before: c.req.query('before'), limit: c.req.query('limit') });
    if (!f.success) throw new ApiError('bad_request', 'category, before or limit is not valid', f.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
    const { category, before, limit } = f.data;
    const rows = (await deps.db.tx(whole, (q) => q.query<Row>(
      `SELECT id, tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail, occurred_at FROM audit_events
       WHERE ($1::text IS NULL OR category=$1) AND ($2::bigint IS NULL OR (occurred_at, id) < (SELECT b.occurred_at, b.id FROM audit_events b WHERE b.id=$2::bigint))
       ORDER BY occurred_at DESC, id DESC LIMIT $3`, [category ?? null, before ?? null, limit + 1]))).rows;
    // Who may read the log and not the money of that organisation sees that a tariff was changed, not to what (stage 1, second challenge). The entry itself stays as it is.
    const data = rows.slice(0, limit).map((r) => ({ ...r, detail: r.tenant_id && !hasPerm(p, 'reports.tenant', r.tenant_id as string) ? withoutAmounts(r.detail) : r.detail, id: num(r.id), occurred_at: iso(r.occurred_at) }));
    return c.json({ data, nextBefore: rows.length > limit ? String(data.at(-1)!.id) : null });
  });

  app.get('/v1/tenants', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'tenants.manage')) throw new ApiError('forbidden', 'tenants.manage required');
    // Inventory counts only (the quantities licences are based on, docs/49): no sessions, energy or money.
    const rows = (await deps.db.query<Row>(`SELECT t.id, t.slug, t.name, t.kind, t.territory, t.plan_id, t.products,
      (SELECT count(*) FROM memberships m WHERE m.tenant_id=t.id) members,
      (SELECT count(*) FROM sites s WHERE s.tenant_id=t.id) charging_sites,
      (SELECT count(*) FROM chargers ch WHERE ch.tenant_id=t.id) chargers,
      (SELECT count(*) FROM energy_sites e WHERE e.tenant_id=t.id) energy_sites
      FROM tenants t ORDER BY t.id`)).rows;
    return c.json({ data: rows.map((r) => ({ ...r, members: num(r.members), chargingSites: num(r.charging_sites), chargers: num(r.chargers), energySites: num(r.energy_sites), charging_sites: undefined, energy_sites: undefined })) });
  });

  app.get('/v1/users', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'users.manage')) throw new ApiError('forbidden', 'users.manage required');
    const tenants = p.memberships.filter((m) => m.role === 'org_admin' || m.role === 'platform_admin').map((m) => m.tenantId);
    const all = p.memberships.some((m) => m.role === 'platform_admin');
    const rows = (await deps.db.query<Row>(`SELECT u.id, u.display_name, u.mfa_enrolled, m.tenant_id, m.role, m.site_ids FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE $1 OR m.tenant_id = ANY($2) ORDER BY m.tenant_id, u.id`, [all, tenants])).rows;
    return c.json({ data: rows });
  });

  app.get('/v1/system/health', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const r = await deps.db.sys(async (q) => ({
      integrations: (await q.query<Row>(`SELECT adapter, status, count(*) n FROM integration_connections GROUP BY 1,2 ORDER BY 1`)).rows,
      // C.10.6: a charger that is only planned (every connector is) cannot report, so it does not make the service degraded.
      chargers: (await q.query<Row>(`SELECT count(*) FILTER (WHERE NOT planned) n, count(*) FILTER (WHERE planned) planned, count(*) FILTER (WHERE NOT planned AND last_seen_at > now() - interval '15 minutes') online
        FROM (SELECT ch.last_seen_at, EXISTS (SELECT 1 FROM connectors k WHERE k.charger_id=ch.id) AND NOT EXISTS (SELECT 1 FROM connectors k WHERE k.charger_id=ch.id AND k.status<>'planned') planned FROM chargers ch) x`)).rows[0]!,
      lastEnergy: (await q.query<Row>(`SELECT max(interval_start) t FROM energy_intervals`)).rows[0]!,
    }));
    const checks = (await Promise.all([healthChecks(deps), partChecks(deps, 5_000)])).flat();
    return c.json({
      status: checks.every((x) => x.ok) ? 'ok' : 'degraded', checks, jobs: await deps.jobs.stats(),
      rateLimitStore: deps.cfg.RATE_LIMIT_STORE, profile: profileOf(deps.cfg),
      database: deps.db.kind, simulation: deps.charging.simulated,
      chargers: { total: num(r.chargers.n), online: num(r.chargers.online), planned: num(r.chargers.planned) },
      energyLatestInterval: iso(r.lastEnergy.t),
      integrations: r.integrations.map((i) => ({ adapter: i.adapter, status: i.status, count: num(i.n) })),
    });
  });
}

export function registerJobsAdmin(app: Hono<Env>, deps: Deps) {
  // C.5.4 (journey D): the failure status of background jobs, so a platform administrator can see what failed and why
  // before re-queuing it. Payloads are never returned (they can hold identifiers); errors are redacted.
  app.get('/v1/system/jobs', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const state = c.req.query('state') ?? 'dead';
    if (!['queued', 'running', 'done', 'dead'].includes(state)) throw new ApiError('bad_request', 'state must be queued, running, done or dead');
    const { rows, truncated } = cut((await deps.db.sys((q) => q.query<Row>(`SELECT id, kind, state, attempts, max_attempts, last_error, run_at, updated_at FROM jobs WHERE state=$1 ORDER BY updated_at DESC, id DESC LIMIT 201`, [state]))).rows);
    return c.json({ truncated, data: rows.map((j) => ({ id: num(j.id), kind: j.kind, state: j.state, attempts: num(j.attempts), maxAttempts: num(j.max_attempts),
      lastError: j.last_error == null ? null : redactString(String(j.last_error)), runAt: iso(j.run_at), updatedAt: iso(j.updated_at) })) });
  });

  app.post('/v1/system/jobs/:id/retry', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    if (!/^\d{1,15}$/.test(c.req.param('id')) || !(await deps.jobs.retry(Number(c.req.param('id'))))) throw new ApiError('not_found', 'dead job not found');
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'system.job.retried', category: 'config', targetType: 'job', targetId: c.req.param('id') }));
    return c.json({ requeued: true });
  });
}

/** Organisation onboarding (platform admin) and department management (organisation admin). */
export function registerOnboarding(app: Hono<Env>, deps: Deps) {
  const TenantIn = z.object({
    id: z.string().regex(/^ten_[a-z0-9_]{3,40}$/), name: z.string().trim().min(3).max(120), kind: z.enum(['cpo', 'fleet', 'government', 'site_host', 'energy_client', 'consumer']),
    territory: z.string().regex(/^[A-Z]{2}$/).default('GD'), planId: z.string().max(40), products: z.array(z.enum(['driver', 'operations', 'energy'])).min(1),
    adminEmail: z.email().max(254),
  });
  app.post('/v1/tenants', async (c) => {
    const p = requireAuth(c);
    if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, TenantIn);
    if (!planById(req.planId)) throw new ApiError('bad_request', 'unknown plan');
    if (deps.cfg.AUTH_MODE === 'dev' && !req.adminEmail.endsWith('@example.invalid')) throw new ApiError('unprocessable', 'sandbox organisations use @example.invalid administrators');
    const token = randomBytes(24).toString('base64url');
    const invId = newId('inv');
    const expires = new Date(deps.now().getTime() + 7 * 86_400_000).toISOString();
    await deps.db.sys(async (q) => {
      if ((await q.query('SELECT 1 FROM tenants WHERE id=$1', [req.id])).rows[0]) throw new ApiError('conflict', 'organisation id already exists');
      const terr = (await q.query<Row>('SELECT status FROM territories WHERE code=$1', [req.territory])).rows[0];
      if (!terr || terr.status !== 'active') throw new ApiError('unprocessable', `territory ${req.territory} is not active on the platform`);
      await q.query(`INSERT INTO tenants (id, slug, name, kind, territory, plan_id, products) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [req.id, req.id.replace(/^ten_/, '').replace(/_/g, '-'), req.name, req.kind, req.territory, req.planId, req.products]);
      await q.query(`INSERT INTO invitations (id,tenant_id,email,role,token_hash,invited_by,expires_at) VALUES ($1,$2,lower($3),'org_admin',$4,$5,$6)`,
        [invId, req.id, req.adminEmail, createHash('sha256').update(token).digest('hex'), p.userId, expires]);
      await audit(q, c, { tenantId: req.id, action: 'tenant.onboarded', category: 'config', targetType: 'tenant', targetId: req.id, detail: { kind: req.kind, plan: req.planId } });
    });
    const delivery = await sendInvitation(deps, { id: invId, tenantId: req.id, email: req.adminEmail, role: 'org_admin', token, expires, by: p.userId });
    return c.json({ id: req.id, adminInvitation: { id: invId, expiresAt: expires, delivery, ...(deps.cfg.TROPOS_ENV === 'production' ? {} : { token }) } }, 201);
  });

  const DeptIn = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), name: z.string().trim().min(2).max(80), budgetMinor: z.number().int().min(0).max(1_000_000_000).default(0) });
  app.post('/v1/departments', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, DeptIn);
    if (!hasPerm(p, 'users.manage', req.tenantId)) throw new ApiError('forbidden', 'organisation administrators only');
    const id = newId('dep');
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      await q.query('INSERT INTO departments (id, tenant_id, name, budget_minor) VALUES ($1,$2,$3,$4)', [id, req.tenantId, req.name, req.budgetMinor]);
      await audit(q, c, { tenantId: req.tenantId, action: 'department.created', category: 'config', targetType: 'department', targetId: id });
    });
    return c.json({ id, tenantId: req.tenantId, name: req.name, budgetMinor: req.budgetMinor }, 201);
  });
}
