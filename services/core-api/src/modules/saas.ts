// SaaS commercial structure: plans, bundles, subscriptions, trials, licensed quantities, measured usage.
// Deliberately no prices and no billing: amounts live in REAP's commercial agreements (price_ref points to them),
// and Tropos produces usage evidence for REAP's invoicing. Suspension uses the two-person approval (tenant_suspend).
import type { Hono } from 'hono';
import { z } from 'zod';
import { DEFAULT_TIMEZONE, PLANS, localDate, planById, type Feature } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import type { Queryable } from '../db/db';
import type { Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
export const UNITS = ['site', 'charger', 'vehicle', 'asset', 'user'] as const;
export type Unit = (typeof UNITS)[number];

const COUNT: Record<Unit, string> = {
  site: `SELECT (SELECT count(*) FROM sites WHERE tenant_id=$1) + (SELECT count(*) FROM energy_sites WHERE tenant_id=$1) AS n`,
  charger: `SELECT count(*) AS n FROM chargers WHERE tenant_id=$1 AND lifecycle <> 'retired'`,
  vehicle: `SELECT count(*) AS n FROM vehicles WHERE tenant_id=$1 AND archived_at IS NULL AND owner_user_id IS NULL`, // archived and personal vehicles are not licensed fleet vehicles
  asset: `SELECT count(*) AS n FROM energy_devices WHERE tenant_id=$1 AND decommissioned_on IS NULL`,
  user: `SELECT count(DISTINCT user_id) AS n FROM memberships WHERE tenant_id=$1`,
};
export const countUnit = async (q: Queryable, tenantId: string, unit: Unit) => num((await q.query<Row>(COUNT[unit], [tenantId])).rows[0]!.n);

export async function currentSubscription(q: Queryable, tenantId: string) {
  const s = (await q.query<Row>(`SELECT * FROM subscriptions WHERE tenant_id=$1 AND status <> 'cancelled'`, [tenantId])).rows[0];
  if (!s) return null;
  const limits = (await q.query<Row>('SELECT unit, quantity, unlimited FROM subscription_limits WHERE subscription_id=$1', [s.id])).rows;
  return { s, limits: Object.fromEntries(limits.map((l) => [l.unit as string, l.unlimited ? 'unlimited' : num(l.quantity)])) as Partial<Record<Unit, number | 'unlimited'>> };
}

export type EntitlementReason = 'internal' | 'consumer' | 'first_administrator' | 'licensed' | 'unlimited' | 'no_subscription' | 'not_licensed' | 'feature_not_licensed' | 'limit_reached' | 'past_due_grace_ended';
export interface EntitlementDecision { allowed: boolean; reason: EntitlementReason; used?: number; limit?: number | null }

/**
 * Explicit entitlement policy for adding ONE more licensed unit (docs/49). Existing units and historical
 * records are never affected. Must run inside the transaction that creates the unit: a per-tenant/unit
 * transaction-scoped advisory lock serialises concurrent creations so a licence cannot be exceeded.
 *
 * `features` (Phase C.2.2B, COMM-03 / C2-LIC-03): the unit may be added only if the subscription's plan or bundle
 * includes at least one of these product features. Quantity alone is not a product right: spare "site" units on a
 * fleet-only plan do not license an Energy site or a public charging network. Roles are not checked here; they are
 * authorisation, not subscription rights.
 *
 * Users (COMM-02 / C2-LIC-02): a licensed user is a distinct person with at least one membership in the
 * organisation. Pending invitations are not seats; the seat is taken when the invitation is accepted or a membership
 * is granted, which is where this check runs. People in the consumer organisation (drivers) are not licensed seats.
 */
export async function decideEntitlement(q: Queryable, tenantId: string, unit: Unit, now: Date, graceDays: number, features?: Feature[], count = 1): Promise<EntitlementDecision> {
  await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`entitlement:${tenantId}:${unit}`]);
  const t = (await q.query<Row>('SELECT billing_class, kind FROM tenants WHERE id=$1', [tenantId])).rows[0];
  if (t?.billing_class === 'internal') return { allowed: true, reason: 'internal' };
  if (t?.kind === 'consumer' && unit === 'user') return { allowed: true, reason: 'consumer' };
  const sub = (await q.query<Row>(`SELECT * FROM subscriptions WHERE tenant_id=$1 AND status <> 'cancelled'`, [tenantId])).rows[0];
  // Platform onboarding (POST /v1/tenants) invites the organisation's first administrator before REAP records the
  // subscription; that one person is allowed so the customer can be set up. Everyone after needs a licensed seat.
  if (!sub && unit === 'user' && (await countUnit(q, tenantId, 'user')) === 0) return { allowed: true, reason: 'first_administrator' };
  if (!sub) return { allowed: false, reason: 'no_subscription' };
  if (features?.length) {
    const have = new Set([sub.plan_id as string, ...((sub.bundle as string[] | null) ?? [])].flatMap((id) => planById(id)?.features ?? []));
    if (!features.some((f) => have.has(f))) return { allowed: false, reason: 'feature_not_licensed' };
  }
  if (sub.status === 'past_due') {
    const end = new Date(String(iso(sub.current_period_end))).getTime() + graceDays * 86_400_000;
    if (now.getTime() > end) return { allowed: false, reason: 'past_due_grace_ended' };
  }
  const lim = (await q.query<Row>('SELECT quantity, unlimited FROM subscription_limits WHERE subscription_id=$1 AND unit=$2', [sub.id, unit])).rows[0];
  if (!lim) return { allowed: false, reason: 'not_licensed', limit: 0 };
  if (lim.unlimited) return { allowed: true, reason: 'unlimited', limit: null };
  const used = await countUnit(q, tenantId, unit), limit = num(lim.quantity);
  // `count` > 1 previews a batch (CSV dry run): allowed only if all of it fits.
  return used + count <= limit ? { allowed: true, reason: 'licensed', used, limit } : { allowed: false, reason: 'limit_reached', used, limit };
}

export const REASON_TEXT: Record<EntitlementReason, string> = {
  internal: 'internal organisation', consumer: 'consumer accounts are not licensed seats', first_administrator: 'the organisation\'s first administrator (onboarding)', licensed: 'within licence', unlimited: 'unlimited licence',
  feature_not_licensed: 'the subscription does not include the product or feature this needs',
  no_subscription: 'the organisation has no active subscription', not_licensed: 'the subscription does not include this unit',
  limit_reached: 'licensed limit reached', past_due_grace_ended: 'the subscription is past due and the grace period has ended',
};

/** Apply the policy: enforce → refuse (409); report → allow and alert. Never touches existing units. */
export async function assertWithinLimit(deps: Pick<Deps, 'cfg' | 'now' | 'alerts'>, q: Queryable, tenantId: string, unit: Unit, opts: { features?: Feature[] } = {}) {
  const d = await decideEntitlement(q, tenantId, unit, deps.now(), deps.cfg.ENTITLEMENT_GRACE_DAYS, opts.features);
  if (d.allowed) return d;
  const msg = `cannot add a ${unit}: ${REASON_TEXT[d.reason]}${d.reason === 'limit_reached' ? ` (${d.used} of ${d.limit})` : ''}${d.reason === 'feature_not_licensed' ? ` (${opts.features!.join(' or ')})` : ''}; contact REAP to extend the subscription`;
  // A missing product right is "forbidden" (403); a full quantity or lapsed subscription is a "conflict" (409).
  if (deps.cfg.ENTITLEMENT_MODE === 'enforce') throw new ApiError(d.reason === 'feature_not_licensed' ? 'forbidden' : 'conflict', msg, { reason: d.reason, unit, used: d.used ?? null, limit: d.limit ?? null });
  deps.alerts.alert(`saas.entitlement.${tenantId}.${unit}`, `[report mode] ${tenantId}: ${msg}`, { reason: d.reason });
  return d;
}

/** How far back the daily job completes what was used, so that a stopped worker leaves no hole in the evidence. */
const USAGE_BACK_DAYS = 35;

/** Daily job: measure usage per tenant; alert on over-limit and ended trials (no automatic suspension). Days are the organisation's local days.
 *  What it HAS (sites, chargers …) is counted now. What it USED is measured for the days that have ended, from the sessions themselves: the
 *  job runs in the first minutes of a day, and measuring that day only recorded nothing (C.10.7). */
export async function measureUsage(deps: Deps): Promise<number> {
  const at = deps.now().toISOString();
  const tenants = (await deps.db.sys((q) => q.query<Row>(`SELECT id, timezone FROM tenants WHERE kind <> 'platform'`))).rows;
  for (const t of tenants) {
    await deps.db.sys(async (q) => {
      const tid = t.id as string, zone = String(t.timezone ?? DEFAULT_TIMEZONE), day = localDate(deps.now(), zone);
      const put = (day: string, unit: string, qty: number) => q.query(`INSERT INTO usage_snapshots (tenant_id,day,unit,quantity,measured_at) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (tenant_id,day,unit) DO UPDATE SET quantity=excluded.quantity, measured_at=excluded.measured_at`, [tid, day, unit, qty, at]);
      for (const u of UNITS) await put(day, u, await countUnit(q, tid, u));
      // Yesterday and today always, and every earlier day on which something was charged.
      const used = (await q.query<Row>(`SELECT to_char(d.day, 'YYYY-MM-DD') AS day, count(cs.id) n, count(cs.meter_stop_wh - cs.meter_start_wh) metered, coalesce(sum(cs.meter_stop_wh - cs.meter_start_wh),0) wh
        FROM generate_series($2::date - $4::int, $2::date, interval '1 day') AS d(day)
        LEFT JOIN charging_sessions cs ON cs.tenant_id=$1 AND cs.state='completed' AND cs.ended_at >= (d.day::timestamp AT TIME ZONE $3) AND cs.ended_at < ((d.day::timestamp + interval '1 day') AT TIME ZONE $3)
        GROUP BY d.day HAVING count(cs.id) > 0 OR d.day >= $2::date - 1`, [tid, day, zone, USAGE_BACK_DAYS])).rows;
      for (const x of used) {
        await put(x.day as string, 'session', num(x.n));
        // A day on which no session has both meter readings has no figure of energy; 0 kWh would be a measurement of nothing (these figures go into invoices).
        if (num(x.metered) || !num(x.n)) await put(x.day as string, 'energy_kwh', Math.round(num(x.wh)) / 1000);
        if (num(x.metered) < num(x.n)) deps.alerts.alert(`saas.usage_unmetered.${tid}.${x.day}`, `${num(x.n) - num(x.metered)} of ${num(x.n)} sessions of ${tid} on ${x.day} have no meter reading at their start or end; their energy is not in the usage`);
      }
      const sub = await currentSubscription(q, tid);
      if (!sub) return;
      for (const u of UNITS) {
        const lim = sub.limits[u];
        if (typeof lim === 'number') { const used = await countUnit(q, tid, u); if (used > lim) deps.alerts.alert(`saas.over_limit.${tid}.${u}`, `${tid} uses ${used} ${u}s against a licence of ${lim}`); }
      }
      if (sub.s.status === 'trial' && String(iso(sub.s.trial_ends_on)).slice(0, 10) < day) deps.alerts.alert(`saas.trial_ended.${tid}`, `Trial for ${tid} ended on ${String(iso(sub.s.trial_ends_on)).slice(0, 10)}; REAP to convert or cancel`);
    });
  }
  return tenants.length;
}

const isPlatform = (p: Principal) => p.memberships.some((m) => m.role === 'platform_admin');
const features = (planIds: string[]) => [...new Set(planIds.flatMap((id) => planById(id)?.features ?? []))] as Feature[];

function view(sub: { s: Row; limits: Partial<Record<Unit, number | 'unlimited'>> } | null, billingClass: string, planId: string, usage: Record<string, number>, today: string) {
  const plans = [sub ? (sub.s.plan_id as string) : planId, ...((sub?.s.bundle as string[]) ?? [])];
  return {
    plan: planById(plans[0]!) ?? null, bundle: plans.slice(1).map((id) => planById(id)).filter(Boolean), features: features(plans),
    subscription: sub ? {
      id: sub.s.id, status: sub.s.status, billingPeriod: sub.s.billing_period, startedOn: String(iso(sub.s.started_on)).slice(0, 10),
      trialEndsOn: sub.s.trial_ends_on ? String(iso(sub.s.trial_ends_on)).slice(0, 10) : null,
      trialDaysLeft: sub.s.trial_ends_on ? Math.max(0, Math.ceil((Date.parse(String(iso(sub.s.trial_ends_on))) - Date.parse(today)) / 86_400_000)) : null,
      currentPeriod: { start: String(iso(sub.s.current_period_start)).slice(0, 10), end: String(iso(sub.s.current_period_end)).slice(0, 10) },
      agreementRef: sub.s.agreement_ref ?? null, priced: sub.s.price_ref != null,
    } : null,
    billingClass,
    // licensed: a number, 'unlimited' (explicitly authorised), or null = not licensed (new units refused when enforcing).
    usage: UNITS.map((u) => ({ unit: u, used: usage[u] ?? 0, licensed: billingClass === 'internal' ? 'unlimited' : (sub?.limits[u] ?? null) })),
    note: 'Commercial terms and prices are held in REAP agreements, not in Tropos. Usage figures are measurements for invoicing, not invoices.',
  };
}

export function registerSaas(app: Hono<Env>, deps: Deps) {
  app.get('/v1/plans/catalogue', (c) => c.json({ data: PLANS.map((p) => ({ ...p, priced: false })), note: 'No prices are held in Tropos.' }));

  // The caller's organisation (x-tropos-tenant or the first non-platform membership).
  app.get('/v1/subscription', async (c) => {
    const p = requireAuth(c);
    const tid = c.req.header('x-tropos-tenant') ?? p.memberships.find((m) => m.role !== 'platform_admin' && m.tenantId !== 'ten_public')?.tenantId;
    if (!tid || !p.memberships.some((m) => m.tenantId === tid)) throw notFound('organisation');
    // Membership verified above; counts include users (identity table, no app-role grant), so read via the reviewed path.
    const r = await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT plan_id, billing_class FROM tenants WHERE id=$1', [tid])).rows[0];
      const usage: Record<string, number> = {};
      for (const u of UNITS) usage[u] = await countUnit(q, tid, u);
      return { t, sub: await currentSubscription(q, tid), usage };
    });
    return c.json({ tenantId: tid, ...view(r.sub, String(r.t?.billing_class ?? 'customer'), (r.t?.plan_id as string) ?? 'consumer', r.usage, deps.now().toISOString().slice(0, 10)) });
  });

  app.get('/v1/platform/subscriptions', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const rows = await deps.db.sys(async (q) => {
      const ts = (await q.query<Row>(`SELECT id, name, plan_id, status, billing_class FROM tenants WHERE kind <> 'platform' ORDER BY id`)).rows;
      const out = [];
      for (const t of ts) {
        const usage: Record<string, number> = {};
        for (const u of UNITS) usage[u] = await countUnit(q, t.id as string, u);
        out.push({ tenantId: t.id, name: t.name, tenantStatus: t.status, ...view(await currentSubscription(q, t.id as string), String(t.billing_class), t.plan_id as string, usage, deps.now().toISOString().slice(0, 10)) });
      }
      return out;
    });
    return c.json({ data: rows });
  });

  const SubIn = z.object({
    tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), planId: z.string().max(40), bundle: z.array(z.string().max(40)).max(5).default([]),
    billingPeriod: z.enum(['monthly', 'quarterly', 'annual', 'agreement']), trialDays: z.number().int().min(1).max(90).optional(),
    agreementRef: z.string().max(80).optional(), priceRef: z.string().max(80).optional(),
    limits: z.partialRecord(z.enum(UNITS), z.union([z.number().int().min(0).max(100_000), z.literal('unlimited')])).default({}), reason: z.string().trim().min(10).max(500),
  });
  // Create or replace the current subscription (the previous one is cancelled, kept for history).
  app.post('/v1/platform/subscriptions', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, SubIn);
    for (const id of [req.planId, ...req.bundle]) if (!planById(id) || id === 'internal') throw new ApiError('unprocessable', `unknown or non-sellable plan ${id}`);
    const now = deps.now(), today = now.toISOString().slice(0, 10);
    const months = { monthly: 1, quarterly: 3, annual: 12, agreement: 12 }[req.billingPeriod];
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + months, now.getUTCDate())).toISOString().slice(0, 10);
    const trialEnd = req.trialDays ? new Date(now.getTime() + req.trialDays * 86_400_000).toISOString().slice(0, 10) : null;
    const id = newId('sub');
    await deps.db.sys(async (q) => {
      const t = (await q.query<Row>('SELECT id, kind FROM tenants WHERE id=$1', [req.tenantId])).rows[0];
      if (!t || t.kind === 'platform') throw notFound('organisation');
      await q.query(`UPDATE subscriptions SET status='cancelled', updated_at=$2 WHERE tenant_id=$1 AND status <> 'cancelled'`, [req.tenantId, now.toISOString()]);
      await q.query(`INSERT INTO subscriptions (id,tenant_id,plan_id,bundle,status,billing_period,started_on,trial_ends_on,current_period_start,current_period_end,agreement_ref,price_ref,notes,created_by,created_at,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$7,$9,$10,$11,$12,$13,$14,$14)`,
        [id, req.tenantId, req.planId, req.bundle, trialEnd ? 'trial' : 'active', req.billingPeriod, today, trialEnd, end, req.agreementRef ?? null, req.priceRef ?? null, req.reason, p.userId, now.toISOString()]);
      for (const [unit, qty] of Object.entries(req.limits)) await q.query('INSERT INTO subscription_limits (subscription_id,unit,quantity,unlimited) VALUES ($1,$2,$3,$4)', [id, unit, qty === 'unlimited' ? null : qty, qty === 'unlimited']);
      await q.query('UPDATE tenants SET plan_id=$2 WHERE id=$1', [req.tenantId, req.planId]);
      await audit(q, c, { tenantId: req.tenantId, action: 'saas.subscription.set', category: 'config', targetType: 'subscription', targetId: id, detail: { plan: req.planId, bundle: req.bundle, limits: req.limits, trialDays: req.trialDays ?? null, reason: req.reason } });
    });
    return c.json({ id, status: trialEnd ? 'trial' : 'active', currentPeriodEnd: end, trialEndsOn: trialEnd }, 201);
  });

  const StatusIn = z.object({ status: z.enum(['active', 'past_due', 'cancelled']), reason: z.string().trim().min(10).max(500) });
  app.post('/v1/platform/subscriptions/:id/status', async (c) => {
    const p = requireAuth(c);
    if (!isPlatform(p)) throw new ApiError('forbidden', 'platform admin only');
    const req = await body(c, StatusIn);
    const done = await deps.db.sys(async (q) => {
      const s = (await q.query<Row>('SELECT * FROM subscriptions WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!s) throw notFound('subscription');
      if (s.status === 'cancelled') throw new ApiError('conflict', 'subscription is cancelled; create a new one');
      await q.query('UPDATE subscriptions SET status=$2, updated_at=$3 WHERE id=$1', [s.id, req.status, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: `saas.subscription.${req.status}`, category: 'config', targetType: 'subscription', targetId: s.id as string, detail: { from: s.status, reason: req.reason } });
      return s;
    });
    return c.json({ id: done.id, status: req.status, note: 'Suspending access is a separate two-person decision (approval kind tenant_suspend).' });
  });
}
