// What Field and Edge share: permission for a service partner, labels of equipment, and which source of a value wins (ADR-0009, ADR-0010; docs/98 §2; migration 0069).
//
//  • Service delegations: a provider organisation (e.g. REAP) proposes to work on named installations of a customer
//    organisation, for named activities and a period; the customer approves or declines; either side can revoke. The
//    provider's people never become members of the customer organisation. A delegation is in force only while
//    status = active AND now is inside [effectiveFrom, expiresAt); expiry is derived, never stored.
//  • Asset references: the non-secret QR/label reference of an energy device. Resolving one returns the equipment
//    passport ONLY to a caller who may already see that device (organisation access, or a provider field role under a
//    delegation in force for that installation); everyone else gets 404, so a scanned or guessed label reveals nothing.
//  • Source precedence: which acquisition source supplies a parameter when several report it.
import type { Context, Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  ACQUISITION_SOURCES, ASSET_REF_PATTERN, DEFAULT_SOURCE_PRECEDENCE, DELEGATION_ACTIVITIES, MAX_DELEGATION_DAYS, PRECEDENCE_PARAMETERS,
  delegationState, idempotencyKey, type DelegationStatus, type Permission, type PrecedenceParameter,
} from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, createOnce, cut, iso, newId, requireAuth } from './common';
import type { Queryable } from '../db/db';
import { endConsent } from './evidence';
import { ApiError } from '../http/errors';
import { hasPerm, siteAllowed, siteScope, tenantsWith, type Principal } from '../auth/principal';

type Row = Record<string, unknown>;
const consentOf = (d: Row) => ({ id: d.id as string, provider: d.provider_tenant_id as string, customer: d.customer_tenant_id as string, sites: d.energy_site_ids as string[] });
/** Ends the access of a service company, and with it that it may see findings. Also used while a restored system is reconciled (modules/recovery.ts). */
export async function endDelegation(q: Queryable, c: Context<Env>, d: Row, by: { userId: string; reason: string; side: 'customer' | 'provider' | 'recovery' }, now: Date): Promise<void> {
  const u = await q.query(`UPDATE service_delegations SET status='revoked', revoked_by=$2, revoked_at=$3, revoke_reason=$4 WHERE id=$1 AND status IN ('proposed','active') RETURNING id`,
    [d.id, by.userId, now, by.reason]);
  if (!u.rows.length) throw new ApiError('conflict', 'the delegation changed concurrently');
  await endConsent(q, c, consentOf(d), now);
  for (const t of [d.customer_tenant_id as string, d.provider_tenant_id as string]) {
    await audit(q, c, { tenantId: t, action: 'field.delegation.revoked', category: 'config', targetType: 'service_delegation', targetId: d.id as string, detail: { by: by.side } });
  }
}
const notFound = (what: string) => new ApiError('not_found', `${what} not found`);
const FIELD_PERMS: readonly Permission[] = ['field.work', 'field.dispatch', 'field.review'];

/** `known`: names read for this list. The customer always sees which installations are asked for; the provider learns their
 *  names only once the customer has approved, so that a proposal cannot be used to look up installations. */
function delegationDto(r: Row, now: Date, known?: { orgs: Map<string, string>; sites: Map<string, string>; mine: string[] }) {
  const d = { status: r.status as DelegationStatus, effectiveFrom: iso(r.effective_from)!, expiresAt: iso(r.expires_at)! };
  return {
    id: r.id, providerTenantId: r.provider_tenant_id, customerTenantId: r.customer_tenant_id,
    provider: known?.orgs.get(r.provider_tenant_id as string) ?? null, customer: known?.orgs.get(r.customer_tenant_id as string) ?? null,
    installations: known && (known.mine.includes(r.customer_tenant_id as string) || ['active', 'revoked'].includes(d.status)) ? (r.energy_site_ids as string[]).map((id) => ({ id, name: known.sites.get(id) ?? null })) : null,
    energySiteIds: r.energy_site_ids, activities: r.activities, reference: r.reference ?? null,
    effectiveFrom: d.effectiveFrom, expiresAt: d.expiresAt, status: d.status, state: delegationState(d, now),
    requestedBy: r.requested_by, requestedAt: iso(r.requested_at), decidedBy: r.decided_by ?? null, decidedAt: iso(r.decided_at),
    decisionNote: r.decision_note ?? null, revokedBy: r.revoked_by ?? null, revokedAt: iso(r.revoked_at), revokeReason: r.revoke_reason ?? null,
  };
}

/** Tenants in which the caller holds any of `perms` (own memberships; platform scope never counts here). */
function tenantsWithAny(p: Principal, perms: readonly Permission[]): string[] {
  const out = new Set<string>();
  for (const perm of perms) { const t = tenantsWith(p, perm); if (t !== '*') for (const x of t) out.add(x); }
  return [...out];
}

/** Whose delegations the caller sees: of whole organisations, and those that name one of the caller's own facilities (a role limited to some sites). */
function delegationScope(p: Principal): { whole: string[]; sites: string[] } {
  const s = (['delegations.manage', 'delegations.approve'] as const).map((perm) => siteScope(p, perm));
  return { whole: [...new Set(s.flatMap((x) => x.tenants))], sites: [...new Set(s.flatMap((x) => x.sites))] };
}

/**
 * The delegation in force that lets `p` (a field role in a provider organisation) work on `siteId` of `tenantId`
 * for `activity` (any activity when omitted), or null. Server-side, per request; used by Field (C.9F.1) and Edge
 * diagnostic sessions (C.9EF). A revoked user loses access because memberships are read per request.
 */
export async function delegationInForce(deps: Deps, p: Principal, tenantId: string, siteId: string, activity?: string): Promise<string | null> {
  const providers = tenantsWithAny(p, FIELD_PERMS);
  if (!providers.length) return null;
  const now = deps.now();
  const r = (await deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM service_delegations
    WHERE status='active' AND customer_tenant_id=$1 AND provider_tenant_id = ANY($2::text[]) AND $3 = ANY(energy_site_ids)
      AND effective_from <= $4 AND expires_at > $4 AND ($5::text IS NULL OR $5 = ANY(activities))
    ORDER BY expires_at DESC LIMIT 1`, [tenantId, providers, siteId, now, activity ?? null]))).rows[0];
  return r?.id ?? null;
}

export function registerFieldEdge(app: Hono<Env>, deps: Deps) {
  // ── Service delegations ──
  const Propose = z.object({
    providerTenantId: z.string().regex(/^ten_[a-z0-9_]+$/), customerTenantId: z.string().regex(/^ten_[a-z0-9_]+$/),
    energySiteIds: z.array(z.string().min(1).max(64)).min(1).max(200), activities: z.array(z.enum(DELEGATION_ACTIVITIES)).min(1).max(DELEGATION_ACTIVITIES.length),
    effectiveFrom: z.iso.datetime({ offset: true }), expiresAt: z.iso.datetime({ offset: true }), reference: z.string().trim().min(1).max(120).optional(),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional(),
  });
  app.post('/v1/service-delegations', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Propose);
    if (!hasPerm(p, 'delegations.manage', req.providerTenantId)) throw new ApiError('forbidden', 'delegations.manage required in the provider organisation');
    if (req.providerTenantId === req.customerTenantId) throw new ApiError('unprocessable', 'a delegation is between two different organisations');
    const from = Date.parse(req.effectiveFrom), to = Date.parse(req.expiresAt);
    if (!(to > from)) throw new ApiError('unprocessable', 'expiresAt must be after effectiveFrom');
    if (to - from > MAX_DELEGATION_DAYS * 86_400_000) throw new ApiError('unprocessable', `a delegation may cover at most ${MAX_DELEGATION_DAYS} days`);
    if (to <= deps.now().getTime()) throw new ApiError('unprocessable', 'the period has already ended');
    const sites = [...new Set(req.energySiteIds)];
    // Existence of the customer's installations is checked server-side; the answer does not distinguish "not yours"
    // from "does not exist", so a provider cannot probe another organisation's site ids.
    const found = (await deps.db.sys((q) => q.query<{ id: string }>(`SELECT e.id FROM energy_sites e JOIN tenants t ON t.id=e.tenant_id
      WHERE e.tenant_id=$1 AND t.status='active' AND e.id = ANY($2::text[])`, [req.customerTenantId, sites]))).rows.map((r) => r.id);
    if (found.length !== sites.length) throw new ApiError('unprocessable', 'every installation must belong to the customer organisation');
    const answer = await createOnce(deps, p, { route: 'POST /v1/service-delegations', key: req.idempotencyKey, request: req, ctx: { tenantIds: [req.providerTenantId, req.customerTenantId], userId: p.userId }, create: async (q) => {
      const id = newId('sdl');
      const now = deps.now();
      await q.query(`INSERT INTO service_delegations (id, provider_tenant_id, customer_tenant_id, energy_site_ids, activities, reference, effective_from, expires_at, requested_by, requested_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, req.providerTenantId, req.customerTenantId, sites, [...new Set(req.activities)], req.reference ?? null, req.effectiveFrom, req.expiresAt, p.userId, now]);
      for (const t of [req.providerTenantId, req.customerTenantId]) {
        await audit(q, c, { tenantId: t, action: 'field.delegation.proposed', category: 'config', targetType: 'service_delegation', targetId: id,
          detail: { providerTenantId: req.providerTenantId, customerTenantId: req.customerTenantId, sites: sites.length, activities: req.activities } });
      }
      return { id, status: 'proposed' };
    } });
    return c.json(answer, 201);
  });

  app.get('/v1/service-delegations', async (c) => {
    const p = requireAuth(c);
    const tenants = tenantsWithAny(p, ['delegations.manage', 'delegations.approve']);
    if (!tenants.length) throw new ApiError('forbidden', 'delegations.manage or delegations.approve required');
    const { whole, sites } = delegationScope(p);
    const now = deps.now();
    const { rows, truncated } = cut((await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>(`SELECT * FROM service_delegations
      WHERE provider_tenant_id = ANY($1::text[]) OR customer_tenant_id = ANY($1::text[]) OR (customer_tenant_id = ANY($2::text[]) AND energy_site_ids && $3::text[])
      ORDER BY (status NOT IN ('proposed','active') OR expires_at <= $4), requested_at DESC, id LIMIT 501`, [whole, tenants, sites, now]))).rows, 500); // what is proposed or in force first
    const named = async (sql: string, ids: string[]) => new Map((await deps.db.sys((q) => q.query<{ id: string; name: string }>(sql, [[...new Set(ids)]]))).rows.map((x) => [x.id, x.name]));
    const known = { mine: tenants, orgs: await named('SELECT id, name FROM tenants WHERE id = ANY($1::text[])', rows.flatMap((r) => [r.provider_tenant_id as string, r.customer_tenant_id as string])),
      sites: await named('SELECT id, name FROM energy_sites WHERE id = ANY($1::text[])', rows.flatMap((r) => r.energy_site_ids as string[])) };
    return c.json({ truncated, data: rows.map((r) => delegationDto(r, now, known)) });
  });

  /** Load a delegation the caller may act on (as provider or customer); 404 otherwise. */
  async function loadVisible(p: Principal, id: string): Promise<Row> {
    const tenants = tenantsWithAny(p, ['delegations.manage', 'delegations.approve']);
    if (!tenants.length) throw notFound('service delegation');
    const r = (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>('SELECT * FROM service_delegations WHERE id=$1', [id]))).rows[0];
    const { whole, sites } = delegationScope(p);
    if (!r || !(whole.includes(r.provider_tenant_id as string) || whole.includes(r.customer_tenant_id as string) || (r.energy_site_ids as string[]).some((x) => sites.includes(x)))) throw notFound('service delegation');
    return r;
  }
  /** The customer's side: the person answers for every facility that the delegation names. */
  const answersFor = (p: Principal, d: Row) => (d.energy_site_ids as string[]).every((x) => siteAllowed(p, 'delegations.approve', d.customer_tenant_id as string, x));

  const Decision = z.object({ decision: z.enum(['approve', 'decline']), note: z.string().trim().max(1000).optional() });
  app.post('/v1/service-delegations/:id/decision', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Decision);
    const d = await loadVisible(p, c.req.param('id'));
    if (!hasPerm(p, 'delegations.approve', d.customer_tenant_id as string)) throw new ApiError('forbidden', 'only the customer organisation decides on a delegation');
    if (!answersFor(p, d)) throw new ApiError('forbidden', 'the delegation covers a facility that you do not answer for');
    // Independence: a person who also belongs to the provider organisation (e.g. provider staff holding a role in the
    // customer's organisation to manage its assets) cannot grant the provider access on the customer's behalf.
    if (p.memberships.some((m) => m.tenantId === d.provider_tenant_id)) throw new ApiError('forbidden', 'a member of the provider organisation cannot decide on its delegation');
    if (d.status !== 'proposed') throw new ApiError('conflict', `the delegation is already ${d.status}`);
    const now = deps.now();
    if (req.decision === 'approve' && new Date(d.expires_at as string).getTime() <= now.getTime()) throw new ApiError('conflict', 'the delegation period has already ended; ask for a new proposal');
    const status = req.decision === 'approve' ? 'active' : 'declined';
    await deps.db.tx({ tenantIds: [d.customer_tenant_id as string, d.provider_tenant_id as string], userId: p.userId }, async (q) => {
      const u = await q.query(`UPDATE service_delegations SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5 WHERE id=$1 AND status='proposed' RETURNING id`,
        [d.id, status, p.userId, now, req.note ?? null]);
      if (!u.rows.length) throw new ApiError('conflict', 'the delegation was decided concurrently');
      if (status === 'active') await endConsent(q, c, consentOf(d), now);
      for (const t of [d.customer_tenant_id as string, d.provider_tenant_id as string]) {
        await audit(q, c, { tenantId: t, action: `field.delegation.${req.decision === 'approve' ? 'approved' : 'declined'}`, category: 'config', targetType: 'service_delegation', targetId: d.id as string });
      }
    });
    return c.json({ id: d.id, status });
  });

  const Revoke = z.object({ reason: z.string().trim().min(5).max(1000) });
  app.post('/v1/service-delegations/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Revoke);
    const d = await loadVisible(p, c.req.param('id'));
    const side = answersFor(p, d) ? 'customer' : hasPerm(p, 'delegations.manage', d.provider_tenant_id as string) ? 'provider' : null;
    if (!side) throw new ApiError('forbidden', 'delegations.approve (customer) or delegations.manage (provider) required');
    if (d.status !== 'proposed' && d.status !== 'active') throw new ApiError('conflict', `the delegation is already ${d.status}`);
    await deps.db.tx({ tenantIds: [d.customer_tenant_id as string, d.provider_tenant_id as string], userId: p.userId }, (q) => endDelegation(q, c, d, { userId: p.userId, reason: req.reason, side }, deps.now()));
    return c.json({ id: d.id, status: 'revoked' });
  });

  // ── Asset references (QR labels) ──
  app.get('/v1/assets/resolve', async (c) => {
    const p = requireAuth(c);
    const ref = (c.req.query('ref') ?? '').trim().toUpperCase();
    if (!ASSET_REF_PATTERN.test(ref)) throw new ApiError('bad_request', 'ref must look like TA- followed by 16 hexadecimal characters');
    const d = (await deps.db.sys((q) => q.query<Row>(`SELECT d.id, d.tenant_id, d.energy_site_id, d.kind, d.manufacturer, d.model, d.serial, d.status, d.asset_ref,
        d.rated_kw, d.capacity_kwh, d.dc_kwp, d.warranty_until, e.name AS site_name
      FROM energy_devices d JOIN energy_sites e ON e.id=d.energy_site_id WHERE d.asset_ref=$1`, [ref]))).rows[0];
    // A label grants nothing: the caller must already be able to see this device. Otherwise 404, the same answer as
    // for a reference that does not exist.
    if (!d) throw notFound('asset');
    const tenant = d.tenant_id as string, site = d.energy_site_id as string;
    let access: 'organisation' | 'delegation' | null = siteAllowed(p, 'energy.read', tenant, site) ? 'organisation' : null;
    let delegationId: string | null = null;
    if (!access) { delegationId = await delegationInForce(deps, p, tenant, site); if (delegationId) access = 'delegation'; }
    if (!access) throw notFound('asset');
    if (access === 'delegation') {
      await deps.db.tx({ tenantIds: [tenant], userId: p.userId }, (q) => audit(q, c, { tenantId: tenant, action: 'field.asset.resolved_under_delegation', category: 'data_access',
        targetType: 'device', targetId: d.id as string, detail: { delegationId } }));
    }
    const w = d.warranty_until instanceof Date ? d.warranty_until.toISOString().slice(0, 10) : (d.warranty_until as string | null) ?? null;
    const n = (v: unknown) => (v == null ? null : Number(v));
    return c.json({ assetRef: d.asset_ref, deviceId: d.id, tenantId: tenant, energySiteId: site, siteName: d.site_name, kind: d.kind, manufacturer: d.manufacturer,
      model: d.model, serial: d.serial, status: d.status ?? null, ratedKw: n(d.rated_kw), capacityKwh: n(d.capacity_kwh), dcKwp: n(d.dc_kwp), warrantyUntil: w,
      access, delegationId });
  });

  app.post('/v1/energy/devices/:id/asset-ref/reissue', async (c) => {
    const p = requireAuth(c);
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, energy_site_id, asset_ref FROM energy_devices WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!d || !siteAllowed(p, 'energy.read', d.tenant_id as string, d.energy_site_id as string)) throw notFound('device');
    if (!siteAllowed(p, 'energy.write', d.tenant_id as string, d.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required for this installation');
    const ref = `TA-${randomBytes(8).toString('hex').toUpperCase()}`;
    await deps.db.tx({ tenantIds: [d.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query('UPDATE energy_devices SET asset_ref=$2 WHERE id=$1', [d.id, ref]);
      await audit(q, c, { tenantId: d.tenant_id as string, action: 'energy.device.asset_ref_reissued', category: 'energy', targetType: 'device', targetId: d.id as string });
    });
    return c.json({ deviceId: d.id, assetRef: ref, previousRefStopsResolving: true });
  });

  // ── Source precedence ──
  app.get('/v1/energy/source-precedence', async (c) => {
    const p = requireAuth(c);
    const tenantId = c.req.query('tenantId') ?? '';
    const siteId = c.req.query('energySiteId') ?? null;
    if (!/^ten_[a-z0-9_]+$/.test(tenantId)) throw new ApiError('bad_request', 'tenantId is required');
    if (!hasPerm(p, 'energy.read', tenantId)) throw notFound('organisation');
    if (siteId && !siteAllowed(p, 'energy.read', tenantId, siteId)) throw notFound('installation');
    const rows = await deps.db.tx({ tenantIds: [tenantId], userId: p.userId }, async (q) => {
      // The installation must belong to this organisation, whatever rows exist (no answer for a foreign site id).
      if (siteId && !(await q.query('SELECT 1 FROM energy_sites WHERE id=$1 AND tenant_id=$2', [siteId, tenantId])).rows.length) throw notFound('installation');
      return (await q.query<Row>(`SELECT energy_site_id, parameter, sources, updated_by, updated_at
        FROM energy_source_precedence WHERE tenant_id=$1 AND (energy_site_id IS NULL OR energy_site_id=$2)`, [tenantId, siteId])).rows;
    });
    const data = PRECEDENCE_PARAMETERS.map((parameter) => {
      const site = rows.find((r) => r.parameter === parameter && r.energy_site_id === siteId && siteId);
      const org = rows.find((r) => r.parameter === parameter && r.energy_site_id == null);
      const r = site ?? org;
      return { parameter, sources: r ? r.sources : DEFAULT_SOURCE_PRECEDENCE[parameter], origin: site ? 'installation' : org ? 'organisation' : 'default',
        updatedBy: r?.updated_by ?? null, updatedAt: iso(r?.updated_at) };
    });
    return c.json({ tenantId, energySiteId: siteId, data });
  });

  const SetPrecedence = z.object({
    tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), energySiteId: z.string().min(1).max(64).nullable().optional(),
    parameter: z.enum(PRECEDENCE_PARAMETERS), sources: z.array(z.enum(ACQUISITION_SOURCES)).min(1).max(ACQUISITION_SOURCES.length),
  });
  app.post('/v1/energy/source-precedence', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SetPrecedence);
    const siteId = req.energySiteId ?? null;
    if (!hasPerm(p, 'energy.read', req.tenantId)) throw notFound('organisation');
    if (siteId ? !siteAllowed(p, 'energy.write', req.tenantId, siteId) : !hasPerm(p, 'energy.write', req.tenantId)) throw new ApiError('forbidden', 'energy.write required');
    if (new Set(req.sources).size !== req.sources.length) throw new ApiError('unprocessable', 'a source may appear only once');
    const now = deps.now();
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      if (siteId && !(await q.query('SELECT 1 FROM energy_sites WHERE id=$1 AND tenant_id=$2', [siteId, req.tenantId])).rows.length) throw notFound('installation');
      await q.query(`INSERT INTO energy_source_precedence (id, tenant_id, energy_site_id, parameter, sources, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (tenant_id, energy_site_id, parameter) DO UPDATE SET sources=EXCLUDED.sources, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at`,
        [newId('esp'), req.tenantId, siteId, req.parameter, req.sources, p.userId, now]);
      await audit(q, c, { tenantId: req.tenantId, action: 'energy.source_precedence.set', category: 'energy', targetType: siteId ? 'energy_site' : 'tenant', targetId: siteId ?? req.tenantId,
        detail: { parameter: req.parameter as PrecedenceParameter, sources: req.sources } });
    });
    return c.json({ tenantId: req.tenantId, energySiteId: siteId, parameter: req.parameter, sources: req.sources });
  });
}
