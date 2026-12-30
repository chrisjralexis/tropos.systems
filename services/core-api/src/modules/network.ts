// Charging network management: sites, charger registration & commissioning,
// connectors and versioned tariffs.
import type { Hono } from 'hono';
import { z } from 'zod';
import { GRENADA_PARISHES, fromMinor, isCurrency } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import { ctxFor, hasPerm, siteAllowed, siteCondition, wholeOrg } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { assertWithinLimit } from './saas';

type Row = Record<string, unknown>;

const SiteCreate = z.object({
  tenantId: z.string().regex(/^ten_[a-z0-9_]+$/),
  id: z.string().regex(/^[a-z0-9-]{3,48}$/),
  network: z.string().min(2).max(16),
  name: z.string().trim().min(3).max(120),
  address: z.string().min(3).max(200),
  parish: z.enum(GRENADA_PARISHES),
  lat: z.number().min(11.9).max(12.6),
  lng: z.number().min(-61.85).max(-61.3),
  access: z.enum(['public', 'restricted']),
  hours: z.string().min(2).max(80),
  amenities: z.array(z.string().max(40)).max(12).default([]),
  accessNote: z.string().max(300).optional(),
});
const ChargerCreate = z.object({
  ocppId: z.string().regex(/^[A-Z0-9-]{4,40}$/),
  vendor: z.string().max(60).optional(),
  model: z.string().max(60).optional(),
  protocol: z.enum(['ocpp1.6j', 'ocpp2.0.1', 'sim']).default('sim'),
  connectors: z.array(z.object({ standard: z.enum(['CCS2', 'CCS1', 'Type 2', 'CHAdeMO', 'GB/T', 'NACS', 'J1772']), powerKw: z.number().positive().max(400), mode: z.enum(['AC', 'DC']) })).min(1).max(8),
});
const TariffCreate = z.object({
  energyPriceMinorPerKwh: z.number().int().min(0).max(10_000),
  idleFeeMinorPerMin: z.number().int().min(0).max(1_000).default(0),
  idleGraceMin: z.number().int().min(0).max(120).default(10),
  sessionFeeMinor: z.number().int().min(0).max(10_000).default(0),
  effectiveFrom: z.iso.datetime().optional(),
  reason: z.string().trim().min(3).max(300),
});

export function registerNetwork(app: Hono<Env>, deps: Deps) {
  app.post('/v1/sites', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SiteCreate);
    if (!wholeOrg(p, 'sites.write', req.tenantId)) throw new ApiError('forbidden', 'sites.write required for this organisation');
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      const exists = (await q.query<Row>('SELECT 1 FROM sites WHERE id=$1', [req.id])).rows[0];
      if (exists) throw new ApiError('conflict', 'site id already exists');
      // C2-LIC-01: sites are a licensed quantity. A public site needs the charging-network product; a restricted site
      // (for example a private fleet depot) is allowed under either the charging-network or the fleet product.
      await assertWithinLimit(deps, q, req.tenantId, 'site', { features: req.access === 'public' ? ['ops.charging_network'] : ['ops.charging_network', 'ops.fleet'] });
      await q.query(`INSERT INTO sites (id,tenant_id,network,name,address,parish,lat,lng,access,lifecycle,hours,amenities,access_note,data_source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'planned',$10,$11,$12,'reported')`,
        [req.id, req.tenantId, req.network, req.name, req.address, req.parish, req.lat, req.lng, req.access, req.hours, req.amenities, req.accessNote ?? null]);
      await audit(q, c, { tenantId: req.tenantId, action: 'site.created', category: 'config', targetType: 'site', targetId: req.id });
    });
    return c.json({ id: req.id, lifecycle: 'planned' }, 201);
  });

  app.post('/v1/sites/:id/chargers', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ChargerCreate);
    const site = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, access FROM sites WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!site || !siteAllowed(p, 'sites.write', site.tenant_id as string, site.id as string)) throw notFound('site');
    const id = `chg_${newId('x').slice(2, 14)}`;
    await deps.db.tx({ tenantIds: [site.tenant_id as string], userId: p.userId }, async (q) => {
      if ((await q.query<Row>('SELECT 1 FROM chargers WHERE ocpp_id=$1', [req.ocppId])).rows[0]) throw new ApiError('conflict', 'OCPP id already registered');
      // C2-LIC-03: a new charger on a public site is public-network operation (charging-network product); on a
      // restricted site (private fleet depot) the fleet product also licenses it. Existing chargers, sessions and
      // history are never touched by a plan change: this runs only when a charger is added.
      await assertWithinLimit(deps, q, site.tenant_id as string, 'charger', { features: site.access === 'public' ? ['ops.charging_network'] : ['ops.charging_network', 'ops.fleet'] });
      await q.query(`INSERT INTO chargers (id,tenant_id,site_id,ocpp_id,protocol,adapter,vendor,model,lifecycle) VALUES ($1,$2,$3,$4,$5,'sim.ocpp16',$6,$7,'registered')`,
        [id, site.tenant_id, site.id, req.ocppId, req.protocol, req.vendor ?? null, req.model ?? null]);
      for (const [i, k] of req.connectors.entries())
        await q.query(`INSERT INTO connectors (charger_id,connector_no,tenant_id,standard,power_kw,mode,status) VALUES ($1,$2,$3,$4,$5,$6,'planned')`, [id, i + 1, site.tenant_id, k.standard, k.powerKw, k.mode]);
      await audit(q, c, { tenantId: site.tenant_id as string, action: 'charger.registered', category: 'config', targetType: 'charger', targetId: id, detail: { ocppId: req.ocppId, connectors: req.connectors.length } });
    });
    return c.json({ id, ocppId: req.ocppId, lifecycle: 'registered' }, 201);
  });

  /**
   * Commissioning (simulated): the charger must "boot" (BootNotification) and
   * send a heartbeat. Real hardware: this endpoint waits for those messages from
   * the CSMS and the site check-list (see docs/06-integrations.md).
   */
  app.post('/v1/chargers/:id/commission', async (c) => {
    const p = requireAuth(c);
    const ch = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM chargers WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!ch || !siteAllowed(p, 'sites.write', ch.tenant_id as string, ch.site_id as string)) throw notFound('charger');
    if (ch.lifecycle === 'live') throw new ApiError('conflict', 'already commissioned');
    const tariff = (await deps.db.sys((q) => q.query<Row>(`SELECT id FROM tariff_versions WHERE site_id=$1 AND effective_to IS NULL`, [ch.site_id]))).rows[0];
    if (!tariff) throw new ApiError('unprocessable', 'publish a tariff for the site before commissioning');
    if (!deps.charging.simulated) throw new ApiError('upstream_unavailable', 'awaiting BootNotification from the CSMS');
    const now = deps.now().toISOString();
    await deps.db.tx({ tenantIds: [ch.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`UPDATE chargers SET lifecycle='live', commissioned_at=$2, last_seen_at=$2, firmware=coalesce(firmware,'sim-1.0') WHERE id=$1`, [ch.id, now]);
      await q.query(`UPDATE connectors SET status='available', status_observed_at=$2 WHERE charger_id=$1`, [ch.id, now]);
      await q.query(`UPDATE sites SET lifecycle='live' WHERE id=$1 AND lifecycle IN ('planned','commissioning')`, [ch.site_id]);
      await audit(q, c, { tenantId: ch.tenant_id as string, action: 'charger.commissioned', category: 'charger', targetType: 'charger', targetId: ch.id as string, detail: { simulated: true } });
    });
    return c.json({ id: ch.id, lifecycle: 'live', commissionedAt: now, simulated: true });
  });

  app.get('/v1/tariffs', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sites.read')) throw new ApiError('forbidden', 'sites.read required');
    const args: unknown[] = [c.req.query('siteId') ?? null];
    const rows = (await deps.db.tx(ctxFor(p, 'sites.read'), (q) => q.query<Row>(
      `SELECT t.*, s.name AS site_name FROM tariff_versions t JOIN sites s ON s.id=t.site_id WHERE ($1::text IS NULL OR t.site_id=$1) AND tropos_visible(t.tenant_id) AND ${siteCondition(p, 'sites.read', args, 't.site_id', 't.tenant_id')} ORDER BY t.site_id, t.effective_from DESC`, args))).rows;
    const now = deps.now().getTime();
    // The current one is what a session that starts now is priced by: the latest that has begun. There is one for each site (C.10.7).
    const current = new Map<unknown, unknown>();
    for (const t of rows) if (!current.has(t.site_id) && Date.parse(iso(t.effective_from)!) <= now) current.set(t.site_id, !t.effective_to || Date.parse(iso(t.effective_to)!) > now ? t.id : null);
    return c.json({ data: rows.map((t) => ({ id: t.id, siteId: t.site_id, siteName: t.site_name, currency: t.currency,
      energyPriceMinorPerKwh: num(t.energy_price_minor_per_kwh), idleFeeMinorPerMin: num(t.idle_fee_minor_per_min), idleGraceMin: num(t.idle_grace_min), sessionFeeMinor: num(t.session_fee_minor),
      taxRate: num(t.tax_rate), effectiveFrom: iso(t.effective_from), effectiveTo: iso(t.effective_to),
      current: current.get(t.site_id) === t.id })) });
  });

  // New tariff version. The previous version is closed, never edited (sessions keep the version that priced them).
  app.post('/v1/sites/:id/tariffs', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, TariffCreate);
    const site = (await deps.db.sys((q) => q.query<Row>('SELECT s.id, s.tenant_id, s.territory, t.vat_rate_bps, t.currency FROM sites s JOIN territories t ON t.code=s.territory WHERE s.id=$1', [c.req.param('id')]))).rows[0];
    if (!site || !siteAllowed(p, 'tariffs.write', site.tenant_id as string, site.id as string)) throw notFound('site');
    const from = req.effectiveFrom ? new Date(req.effectiveFrom) : deps.now();
    if (from.getTime() < deps.now().getTime() - 60_000) throw new ApiError('unprocessable', 'tariffs cannot be back-dated');
    const id = `trf_${String(site.id).replace(/-/g, '_')}_${from.getTime().toString(36)}`;
    await deps.db.tx({ tenantIds: [site.tenant_id as string], userId: p.userId }, async (q) => {
      const prior = (await q.query<Row>(`SELECT id, energy_price_minor_per_kwh FROM tariff_versions WHERE site_id=$1 AND (effective_to IS NULL OR effective_to > $2) ORDER BY effective_from DESC LIMIT 1`, [site.id, from.toISOString()])).rows[0];
      // effective_to is set via the privileged path: the app role may not UPDATE tariff rows (immutability).
      await q.query(`INSERT INTO tariff_versions (id,tenant_id,site_id,currency,energy_price_minor_per_kwh,idle_fee_minor_per_min,idle_grace_min,session_fee_minor,tax_rate,effective_from,created_by,effective_to)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,(SELECT min(effective_from) FROM tariff_versions WHERE site_id=$3 AND effective_from > $10::timestamptz))`, // it ends where a price that is already planned begins (C.10.7)
        [id, site.tenant_id, site.id, site.currency, req.energyPriceMinorPerKwh, req.idleFeeMinorPerMin, req.idleGraceMin, req.sessionFeeMinor, num(site.vat_rate_bps) / 10_000, from.toISOString(), p.userId]);
      await audit(q, c, { tenantId: site.tenant_id as string, action: 'tariff.version.created', category: 'config', targetType: 'site', targetId: site.id as string,
        detail: { tariffId: id, priorId: prior?.id ?? null, priorPrice: prior && isCurrency(site.currency) ? fromMinor({ amountMinor: num(prior.energy_price_minor_per_kwh), currency: site.currency }) : null, newPrice: req.energyPriceMinorPerKwh / 100, reason: req.reason } });
    });
    await deps.db.sys((q) => q.query(`UPDATE tariff_versions SET effective_to=$3 WHERE site_id=$1 AND id<>$2 AND (effective_to IS NULL OR effective_to > $3) AND effective_from < $3`, [site.id, id, from.toISOString()]));
    return c.json({ id, siteId: site.id, effectiveFrom: from.toISOString(), taxRate: num(site.vat_rate_bps) / 10_000 }, 201);
  });

}
