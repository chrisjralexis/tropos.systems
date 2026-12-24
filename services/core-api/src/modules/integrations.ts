// Read-only vendor connections for energy sites: register, enable/disable, inspect health, poll now.
// No endpoint here can send anything to equipment; connectors expose read methods only.
import type { Hono } from 'hono';
import { integration, INTEGRATION_REGISTER, LEVEL_LABEL, VERIFICATION_LEVELS } from '@tropos/shared';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, localStart, newId, num, REPORT_ZONE, requireAuth } from './common';
import { siteAllowed } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { CONNECTORS, connector } from '../integrations/energy/connectors';
import { pollConnections } from '../services/energy-connectors';

type Row = Record<string, unknown>;

const view = (r: Row, write: boolean) => ({
  id: r.id, energySiteId: r.energy_site_id, adapter: r.adapter, vendor: connector(r.adapter as string)?.vendor ?? r.adapter,
  verification: connector(r.adapter as string)?.verification ?? null, mode: r.mode, sourceRef: r.scope_ref, enabled: r.enabled,
  pollState: r.poll_state, status: r.status, pollIntervalS: num(r.poll_interval_s), lastSuccessAt: iso(r.last_success_at), lastAttemptAt: iso(r.last_attempt_at),
  nextAttemptAt: iso(r.next_attempt_at), consecutiveFailures: num(r.consecutive_failures), lastError: r.last_error ?? null,
  requestsToday: num(r.requests_count), dailyQuota: connector(r.adapter as string)?.dailyQuota ?? null,
  /** How far the vendor data has been fetched; a connection behind the present walks forward one window per poll. */
  dataThrough: iso(r.cursor_at),
  // The secret's NAME is shown to people who can manage the connection; its value never leaves the runtime.
  secretRef: write ? r.secret_ref ?? null : r.secret_ref ? 'configured' : null,
});

/** Connector keys → integration register keys. */
const REGISTER_KEY: Record<string, string> = { 'huawei.fusionsolar': 'huawei.fusionsolar', 'solaredge.monitoring': 'solaredge.monitoring', solaredge: 'solaredge.monitoring' };

export function registerIntegrations(app: Hono<Env>, deps: Deps) {
  // Verification register (docs/54): every integration's level, evidence and blocker.
  app.get('/v1/integrations/register', (c) => { requireAuth(c); return c.json({ levels: VERIFICATION_LEVELS.map((l) => ({ id: l, label: LEVEL_LABEL[l] })), data: INTEGRATION_REGISTER.map((x) => ({ ...x, levelLabel: LEVEL_LABEL[x.level], productionAllowed: x.level === 'approved_for_production' })) }); });
  const site = async (id: string) => (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id FROM energy_sites WHERE id=$1', [id]))).rows[0];
  const conn = async (id: string) => (await deps.db.sys((q) => q.query<Row>(`SELECT * FROM integration_connections WHERE id=$1 AND mode='live_readonly'`, [id]))).rows[0];

  app.get('/v1/energy/connectors', (c) => {
    requireAuth(c);
    return c.json({ data: CONNECTORS.map((k) => ({ key: k.key, vendor: k.vendor, dailyQuota: k.dailyQuota, maxWindowDays: k.maxWindowDays, verification: k.verification, readOnly: true })),
      pollingEnabled: deps.cfg.ENERGY_CONNECTORS === 'on' });
  });

  app.get('/v1/energy/connections', async (c) => {
    const p = requireAuth(c);
    const s = await site(c.req.query('energySiteId') ?? '');
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT * FROM integration_connections WHERE energy_site_id=$1 AND mode='live_readonly' ORDER BY created_at`, [s.id]))).rows;
    const write = siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string);
    return c.json({ data: rows.map((r) => view(r, write)), pollingEnabled: deps.cfg.ENERGY_CONNECTORS === 'on' });
  });

  const Create = z.object({
    energySiteId: z.string().min(3).max(64),
    adapter: z.string().refine((k) => !!connector(k), 'no read-only connector for this adapter'),
    sourceRef: z.string().min(1).max(64).regex(/^[A-Za-z0-9_.=-]+$/),
    secretRef: z.string().regex(/^env:\/\/[A-Z][A-Z0-9_]{2,63}$/, 'secretRef must name a secret, e.g. env://SOLAREDGE_KEY_HARBOUR — never the key itself'),
    pollIntervalS: z.number().int().min(300).max(86_400).default(900),
  });
  app.post('/v1/energy/connections', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Create);
    const s = await site(req.energySiteId);
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (!siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string)) throw new ApiError('forbidden', 'energy.write required');
    const commissioned = (await deps.db.sys((q) => q.query<Row>('SELECT commissioned_on FROM energy_sites WHERE id=$1', [s.id]))).rows[0]?.commissioned_on;
    if (!commissioned || new Date(commissioned as string).getTime() > deps.now().getTime()) throw new ApiError('unprocessable', 'planned facilities have no equipment to connect until commissioning');
    const id = newId('int');
    try {
      await deps.db.sys(async (q) => {
        await q.query(`INSERT INTO integration_connections (id,tenant_id,adapter,scope_ref,secret_ref,status,energy_site_id,mode,enabled,poll_interval_s,poll_state,created_at)
          VALUES ($1,$2,$3,$4,$5,'pending_authorisation',$6,'live_readonly',false,$7,'disabled',$8)`, [id, s.tenant_id, req.adapter, req.sourceRef, req.secretRef, s.id, req.pollIntervalS, deps.now().toISOString()]);
        await audit(q, c, { tenantId: s.tenant_id as string, action: 'integration.connection.created', category: 'config', targetType: 'integration', targetId: id, detail: { adapter: req.adapter, energySiteId: s.id } });
      });
    } catch (e) {
      if (/duplicate key|unique/i.test((e as Error).message)) throw new ApiError('conflict', 'this vendor source is already connected');
      throw e;
    }
    return c.json(view((await conn(id))!, true), 201);
  });

  const Toggle = z.object({ enabled: z.boolean(), reason: z.string().trim().min(3).max(300) });
  app.post('/v1/energy/connections/:id/enable', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Toggle);
    const r = await conn(c.req.param('id'));
    if (!r || !siteAllowed(p, 'energy.read', r.tenant_id as string, r.energy_site_id as string)) throw notFound('connection');
    if (!siteAllowed(p, 'energy.write', r.tenant_id as string, r.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required');
    if (req.enabled && connector(r.adapter as string)?.verification === 'pending_official_spec' && deps.cfg.ALLOW_UNVERIFIED_CONNECTORS !== 'on')
      throw new ApiError('conflict', 'this connector is built to an unconfirmed vendor specification and cannot be enabled until the specification is confirmed (docs/45-huawei-fusionsolar.md)');
    // Production runs only integrations whose register level is approved_for_production (docs/54).
    const reg = integration(REGISTER_KEY[r.adapter as string] ?? (r.adapter as string));
    if (req.enabled && deps.cfg.TROPOS_ENV === 'production' && (!reg || reg.level !== 'approved_for_production'))
      throw new ApiError('conflict', `${reg?.name ?? r.adapter} is at verification level "${reg ? LEVEL_LABEL[reg.level] : 'unknown'}"; only integrations approved for production can be enabled in production`);
    await deps.db.sys(async (q) => {
      await q.query(`UPDATE integration_connections SET enabled=$2, poll_state=$3, status=$4, next_attempt_at=$5, consecutive_failures=0 WHERE id=$1`,
        [r.id, req.enabled, req.enabled ? 'pending' : 'disabled', req.enabled ? 'active' : 'pending_authorisation', deps.now().toISOString()]);
      await audit(q, c, { tenantId: r.tenant_id as string, action: req.enabled ? 'integration.connection.enabled' : 'integration.connection.disabled', category: 'config', targetType: 'integration', targetId: r.id as string, detail: { reason: req.reason } });
    });
    return c.json(view((await conn(r.id as string))!, true));
  });

  // Historical backfill (Phase 6 WS5): move the fetch cursor back to a local date. The runner then walks forward one
  // vendor window per poll, inside the daily quota, until it reaches the present. Read-only; existing values are
  // upserted by precedence and missing intervals never overwrite held data.
  const Backfill = z.object({ from: z.iso.date(), reason: z.string().trim().min(3).max(300) });
  app.post('/v1/energy/connections/:id/backfill', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Backfill);
    const r = await conn(c.req.param('id'));
    if (!r || !siteAllowed(p, 'energy.read', r.tenant_id as string, r.energy_site_id as string)) throw notFound('connection');
    if (!siteAllowed(p, 'energy.write', r.tenant_id as string, r.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required');
    const zone = String((await deps.db.sys((q) => q.query<Row>('SELECT timezone FROM energy_sites WHERE id=$1', [r.energy_site_id]))).rows[0]?.timezone ?? REPORT_ZONE);
    const start = localStart(req.from, zone);
    const now = deps.now();
    if (start >= now) throw new ApiError('bad_request', 'from must be in the past');
    if (now.getTime() - start.getTime() > 3 * 366 * 86_400_000) throw new ApiError('bad_request', 'backfill is limited to 3 years (vendor retention varies; import older history by CSV)');
    await deps.db.sys(async (q) => {
      await q.query(`UPDATE integration_connections SET cursor_at=$2, next_attempt_at=$3 WHERE id=$1`, [r.id, start.toISOString(), now.toISOString()]);
      await audit(q, c, { tenantId: r.tenant_id as string, action: 'integration.connection.backfill', category: 'energy', targetType: 'integration', targetId: r.id as string, detail: { from: req.from, timeZone: zone, reason: req.reason } });
    });
    const days = Math.ceil((now.getTime() - start.getTime()) / 86_400_000);
    const k = connector(r.adapter as string);
    const windows = k ? Math.ceil(days / k.maxWindowDays) : null;
    return c.json({ ...view((await conn(r.id as string))!, true), backfill: { from: req.from, timeZone: zone, days, windows, estimatedDays: k && windows ? Math.ceil(windows / Math.max(1, k.dailyQuota - 1)) : null } });
  });

  app.post('/v1/energy/connections/:id/poll', async (c) => {
    const p = requireAuth(c);
    const r = await conn(c.req.param('id'));
    if (!r || !siteAllowed(p, 'energy.read', r.tenant_id as string, r.energy_site_id as string)) throw notFound('connection');
    if (!siteAllowed(p, 'energy.write', r.tenant_id as string, r.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required');
    if (deps.cfg.ENERGY_CONNECTORS !== 'on') throw new ApiError('conflict', 'vendor polling is switched off in this environment (ENERGY_CONNECTORS=off)');
    const [res] = await pollConnections(deps, { force: r.id as string });
    return c.json({ result: res ?? null, connection: view((await conn(r.id as string))!, true) });
  });
}
