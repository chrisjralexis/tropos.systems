// Tropos Energy asset management, ingestion and client reporting.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import { DEFAULT_TIMEZONE, GRENADA_PARISHES, VENDORS, localDate, zoneOffsetHours, canMoveWorkOrder, type WorkOrderState } from '@tropos/shared';
import { ENERGY_SITES } from '@tropos/shared/fixtures';
import type { Deps, Env } from './common';
import { stillIs, audit, body, encodeCursor, iso, newId, num, pageParams, queryParams, requireAuth, systemActor, localStart, localStartOfToday, plausibleYear } from './common';
import { recordSecurityEvent } from '../services/security';
import { ctxFor, hasPerm, siteAllowed, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { instrumentEvidenceAccess, visitEvidenceAccess } from './field';
import { ADAPTERS, adapter } from '../integrations/energy/vendors';
import { generateIntervals } from '../integrations/energy/synthetic';
import { reportCsv, reportHtml, restricted, type ReportKind } from '../services/energy-report';
import { buildReportInput } from '../services/energy-report-input';
import { assertWithinLimit } from './saas';
import { validateUpload } from '../storage/objects';
import { eligibleAssignees } from './maintenance';

type Row = Record<string, unknown>;
export const DOC_KINDS = ['datasheet', 'warranty', 'commissioning_report', 'inspection_report', 'thermal_image', 'power_quality_report', 'sld', 'statement', 'photo', 'client_report', 'closure_evidence', 'calibration_certificate'] as const;
const DEVICE_KINDS = ['pv_array', 'inverter', 'battery', 'meter', 'ev_charger', 'gateway', 'irradiance_sensor'] as const;

export function registerAssets(app: Hono<Env>, deps: Deps) {
  const writable = async (p: Principal, siteId: string) => {
    const s = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, timezone FROM energy_sites WHERE id=$1', [siteId]))).rows[0];
    if (!s || !hasPerm(p, 'energy.write', s.tenant_id as string) || !siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    return s;
  };

  // C.9.5 F1: the actual commissioning date is never written here (see energy-commissioning.ts and migration 0059).
  const NO_DIRECT_COMMISSIONING = z.never({ error: 'commissionedOn is not accepted here: a facility becomes operating only through an accepted commissioning record, or an audited legacy attestation (POST /v1/energy/sites/:id/legacy-commissioning). Use targetCommissioningOn for a planned date.' }).optional();
  const SiteIn = z.object({
    tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), portfolio: z.string().trim().min(2).max(80),
    id: z.string().regex(/^esite_[a-z0-9_]{3,40}$/), name: z.string().trim().min(3).max(120),
    segment: z.enum(['residential', 'commercial', 'industrial', 'utility']), parish: z.enum(GRENADA_PARISHES),
    lat: z.number().min(11.9).max(12.6), lng: z.number().min(-61.85).max(-61.3),
    dcKwp: z.number().positive().max(100_000), commissionedOn: NO_DIRECT_COMMISSIONING, targetCommissioningOn: z.iso.date().optional(), refYieldPerDay: z.number().min(2).max(7).default(4.4),
    acKw: z.number().positive().max(100_000).optional(), locationPrecision: z.enum(['surveyed', 'approximate']).default('surveyed'),
  });
  app.post('/v1/energy/sites', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SiteIn);
    if (!hasPerm(p, 'energy.write', req.tenantId)) throw new ApiError('forbidden', 'energy.write required for this organisation');
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      if ((await q.query<Row>('SELECT 1 FROM energy_sites WHERE id=$1', [req.id])).rows[0]) throw new ApiError('conflict', 'site id already exists');
      // COMM-03: an Energy site needs the Energy product, not just a spare site unit.
      await assertWithinLimit(deps, q, req.tenantId, 'site', { features: ['energy.monitoring'] });
      let pf = (await q.query<Row>('SELECT id FROM portfolios WHERE tenant_id=$1 AND name=$2', [req.tenantId, req.portfolio])).rows[0]?.id as string | undefined;
      if (!pf) { pf = newId('pf'); await q.query('INSERT INTO portfolios (id,tenant_id,name) VALUES ($1,$2,$3)', [pf, req.tenantId, req.portfolio]); }
      // Sites created through the API are real client records (record_kind defaults to 'client'); never synthetic.
      await q.query(`INSERT INTO energy_sites (id,tenant_id,portfolio_id,name,segment,parish,lat,lng,dc_kwp,target_commissioning_on,ref_yield_kwh_per_kwp_day,ac_kw,location_precision) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [req.id, req.tenantId, pf, req.name, req.segment, req.parish, req.lat, req.lng, req.dcKwp, req.targetCommissioningOn ?? null, req.refYieldPerDay, req.acKw ?? null, req.locationPrecision]);
      await audit(q, c, { tenantId: req.tenantId, action: 'energy.site.created', category: 'energy', targetType: 'energy_site', targetId: req.id });
    });
    return c.json({ id: req.id }, 201);
  });

  /** What an edit really changed, with the value before and after: capacity and tariffs decide every figure of a facility, so a later reader has to
   *  find out from the record what they were (C.11H; before, only the names of the fields were kept). */
  const changesOf = (before: Row, req: Record<string, unknown>, columns: Record<string, string>) => Object.fromEntries(Object.entries(columns).flatMap(([field, column]) => {
    if (req[field] === undefined) return [];
    const to = req[field], old = before[column] ?? null, from = typeof to === 'number' && old != null ? num(old) : old;
    return from === to ? [] : [[field, { from, to }]];
  }));
  const SitePatch = z.object({ name: z.string().trim().min(3).max(120).optional(), dcKwp: z.number().positive().max(100_000).optional(), refYieldPerDay: z.number().min(2).max(7).optional(),
    acKw: z.number().positive().max(100_000).optional(), lat: z.number().min(11.9).max(12.6).optional(), lng: z.number().min(-61.85).max(-61.3).optional(), commissionedOn: NO_DIRECT_COMMISSIONING, targetCommissioningOn: z.iso.date().optional(),
    importTariffMinorPerKwh: z.number().int().min(0).max(1000).optional(), exportCreditMinorPerKwh: z.number().int().min(0).max(1000).optional(),
    /** Somebody has compared both rates with the bill of the utility. A rate that is changed without saying so is a placeholder again (stage 5: no door wrote the mark, and a changed rate kept it). */ tariffsConfirmed: z.boolean().optional(),
    /** Where both rates come from and on which days they hold; null takes an entry back. */ tariffSource: z.string().trim().min(3).max(300).nullable().optional(), tariffEffectiveFrom: z.iso.date().nullable().optional(), tariffEffectiveTo: z.iso.date().nullable().optional() });
  app.post('/v1/energy/sites/:id/update', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, SitePatch);
    const s = await writable(p, c.req.param('id'));
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      const before = (await q.query<Row>('SELECT *, target_commissioning_on::text AS target_commissioning_on, tariff_effective_from::text AS tariff_effective_from, tariff_effective_to::text AS tariff_effective_to FROM energy_sites WHERE id=$1 FOR UPDATE', [s.id])).rows[0]!;
      const rate = (given: number | undefined, column: string) => given !== undefined && num(before[column]) !== given;
      const otherRate = rate(req.importTariffMinorPerKwh, 'import_tariff_minor_per_kwh') || rate(req.exportCreditMinorPerKwh, 'export_credit_minor_per_kwh');
      const confirmed = req.tariffsConfirmed ?? (otherRate ? false : !!before.tariffs_confirmed);
      // Source and days belong to the rates: with another rate they are said again, or are not known.
      const about = <T,>(given: T | null | undefined, column: string) => (given !== undefined ? given : otherRate ? null : (before[column] as T | null));
      const tariff = { tariffSource: about(req.tariffSource, 'tariff_source'), tariffEffectiveFrom: about(req.tariffEffectiveFrom, 'tariff_effective_from'), tariffEffectiveTo: about(req.tariffEffectiveTo, 'tariff_effective_to') };
      if (tariff.tariffEffectiveFrom && tariff.tariffEffectiveTo && tariff.tariffEffectiveTo < tariff.tariffEffectiveFrom) throw new ApiError('bad_request', 'the last day of the tariffs is before their first day');
      const same = confirmed && !!before.tariffs_confirmed && req.tariffsConfirmed === undefined; // an edit of something else confirms nothing anew
      await q.query(`UPDATE energy_sites SET tariffs_confirmed=$11, tariff_source=$12, tariff_effective_from=$13::date, tariff_effective_to=$14::date, tariffs_confirmed_by=$15, tariffs_confirmed_at=$16, name=coalesce($2,name), dc_kwp=coalesce($3,dc_kwp), ref_yield_kwh_per_kwp_day=coalesce($4,ref_yield_kwh_per_kwp_day),
        import_tariff_minor_per_kwh=coalesce($5,import_tariff_minor_per_kwh), export_credit_minor_per_kwh=coalesce($6,export_credit_minor_per_kwh),
        ac_kw=coalesce($7,ac_kw), target_commissioning_on=coalesce($10::date,target_commissioning_on),
        -- Surveyed coordinates replace approximate ones (both must be given).
        lat=CASE WHEN $8::float8 IS NOT NULL AND $9::float8 IS NOT NULL THEN $8 ELSE lat END, lng=CASE WHEN $8::float8 IS NOT NULL AND $9::float8 IS NOT NULL THEN $9 ELSE lng END,
        location_precision=CASE WHEN $8::float8 IS NOT NULL AND $9::float8 IS NOT NULL THEN 'surveyed' ELSE location_precision END WHERE id=$1`,
        [s.id, req.name ?? null, req.dcKwp ?? null, req.refYieldPerDay ?? null, req.importTariffMinorPerKwh ?? null, req.exportCreditMinorPerKwh ?? null, req.acKw ?? null, req.lat ?? null, req.lng ?? null, req.targetCommissioningOn ?? null, confirmed,
          tariff.tariffSource, tariff.tariffEffectiveFrom, tariff.tariffEffectiveTo, !confirmed ? null : same ? before.tariffs_confirmed_by : p.userId, !confirmed ? null : same ? before.tariffs_confirmed_at : deps.now().toISOString()]);
      const changes = changesOf(before, { ...req, tariffsConfirmed: confirmed, ...tariff }, { tariffsConfirmed: 'tariffs_confirmed', tariffSource: 'tariff_source', tariffEffectiveFrom: 'tariff_effective_from', tariffEffectiveTo: 'tariff_effective_to', name: 'name', dcKwp: 'dc_kwp', refYieldPerDay: 'ref_yield_kwh_per_kwp_day', acKw: 'ac_kw', lat: 'lat', lng: 'lng', targetCommissioningOn: 'target_commissioning_on',
        importTariffMinorPerKwh: 'import_tariff_minor_per_kwh', exportCreditMinorPerKwh: 'export_credit_minor_per_kwh' });
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.site.updated', category: 'energy', targetType: 'energy_site', targetId: s.id as string, detail: { changes } });
    });
    return c.json({ id: s.id, updated: Object.keys(req) });
  });

  const DeviceIn = z.object({ kind: z.enum(DEVICE_KINDS), manufacturer: z.string().trim().min(2).max(60), model: z.string().trim().min(1).max(80), serial: z.string().trim().min(3).max(60),
    ratedKw: z.number().positive().max(100_000).optional(), capacityKwh: z.number().positive().max(100_000).optional(), dcKwp: z.number().positive().max(100_000).optional(),
    adapter: z.string().max(40).default('none'), warrantyUntil: z.iso.date().optional(), installedOn: z.iso.date().optional() });
  app.post('/v1/energy/sites/:id/devices', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, DeviceIn);
    plausibleYear(req.warrantyUntil, 'the end of the warranty'); plausibleYear(req.installedOn, 'the installation');
    const s = await writable(p, c.req.param('id'));
    if (req.adapter !== 'none' && !VENDORS.some((v) => v.key === req.adapter)) throw new ApiError('bad_request', 'unknown adapter key (see /v1/integrations/vendors)');
    const id = newId('edev');
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      if ((await q.query<Row>('SELECT 1 FROM energy_devices WHERE manufacturer=$1 AND serial=$2', [req.manufacturer, req.serial])).rows[0]) throw new ApiError('conflict', 'a device with this manufacturer and serial already exists');
      // COMM-01: energy assets are a licensed quantity (in-service devices). A warranty replacement swaps one device
      // for another in a single transaction and is not a net addition, so it is not counted again.
      await assertWithinLimit(deps, q, s.tenant_id as string, 'asset', { features: ['energy.monitoring'] });
      await q.query(`INSERT INTO energy_devices (id,tenant_id,energy_site_id,kind,manufacturer,model,serial,rated_kw,capacity_kwh,dc_kwp,adapter,warranty_until,installed_on) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [id, s.tenant_id, s.id, req.kind, req.manufacturer, req.model, req.serial, req.ratedKw ?? null, req.capacityKwh ?? null, req.dcKwp ?? null, req.adapter, req.warrantyUntil ?? null, req.installedOn ?? null]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'energy.device.added', category: 'energy', targetType: 'device', targetId: id, detail: { kind: req.kind, manufacturer: req.manufacturer } });
    });
    return c.json({ id }, 201);
  });

  const DevicePatch = z.object({ status: z.enum(['in_service', 'faulted', 'maintenance', 'decommissioned']).optional(), warrantyUntil: z.iso.date().nullable().optional(), model: z.string().trim().min(1).max(80).optional(), adapter: z.string().max(40).optional() });
  app.post('/v1/energy/devices/:id/update', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, DevicePatch); plausibleYear(req.warrantyUntil, 'the end of the warranty');
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM energy_devices WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!d) throw notFound('device');
    const at = await writable(p, d.energy_site_id as string);
    if (req.adapter && req.adapter !== 'none' && !VENDORS.some((v) => v.key === req.adapter)) throw new ApiError('bad_request', 'unknown adapter key (see /v1/integrations/vendors)');
    await deps.db.tx({ tenantIds: [d.tenant_id as string], userId: p.userId }, async (q) => {
      const before = (await q.query<Row>('SELECT *, warranty_until::text AS warranty_until FROM energy_devices WHERE id=$1 FOR UPDATE', [d.id])).rows[0]!;
      // C.11H: equipment that is taken out has a last day, or the indicators go on counting it. Bringing it back is an addition like any other: it is
      // counted against the plan, and what was exchanged stays out, because its place is taken.
      const out = before.status === 'decommissioned', leaves = req.status === 'decommissioned' && !out, returns = !!req.status && req.status !== 'decommissioned' && out;
      if (returns && before.replaced_by) throw new ApiError('conflict', 'this equipment was exchanged and its place is taken. Register it as a new device if it is used again');
      if (returns) await assertWithinLimit(deps, q, d.tenant_id as string, 'asset', { features: ['energy.monitoring'] });
      if (leaves || returns) await q.query('UPDATE energy_devices SET decommissioned_on=$2::date WHERE id=$1', [d.id, leaves ? localDate(deps.now(), String(at.timezone ?? DEFAULT_TIMEZONE)) : null]);
      await q.query(`UPDATE energy_devices SET status=coalesce($2,status), warranty_until=CASE WHEN $3::boolean THEN $4::date ELSE warranty_until END, model=coalesce($5,model), adapter=coalesce($6,adapter) WHERE id=$1`,
        [d.id, req.status ?? null, req.warrantyUntil !== undefined, req.warrantyUntil ?? null, req.model ?? null, req.adapter ?? null]);
      await audit(q, c, { tenantId: d.tenant_id as string, action: 'energy.device.updated', category: 'energy', targetType: 'device', targetId: d.id as string,
        detail: { changes: changesOf(before, req, { status: 'status', warrantyUntil: 'warranty_until', model: 'model', adapter: 'adapter' }) } });
    });
    return c.json({ id: d.id, updated: Object.keys(req) });
  });

  app.get('/v1/energy/devices', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    const pg = pageParams(c, 500, 1000);
    const a = pg.after ?? [null, null, null];
    const raw = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>(`SELECT d.*, e.name AS site_name, (SELECT i.status FROM integration_connections i WHERE i.tenant_id=d.tenant_id AND i.adapter=d.adapter LIMIT 1) AS connection
      FROM energy_devices d JOIN energy_sites e ON e.id=d.energy_site_id
      WHERE ($1::text IS NULL OR d.energy_site_id=$1) AND ($2::text IS NULL OR (d.energy_site_id, d.kind, d.id) > ($2, $3, $4))
      ORDER BY d.energy_site_id, d.kind, d.id LIMIT $5`, [c.req.query('energySiteId') ?? null, a[0], a[1], a[2], pg.limit]))).rows;
    const rows = raw.filter((d) => siteAllowed(p, 'energy.read', d.tenant_id as string, d.energy_site_id as string));
    const last = raw[raw.length - 1];
    const nextCursor = raw.length === pg.limit && last ? encodeCursor([last.energy_site_id as string, last.kind as string, last.id as string]) : null;
    const today = localDate(deps.now(), DEFAULT_TIMEZONE);
    // The state of the connection, as on the page of the facility; the list said "simulated" for every device that has an adapter (C.10.7).
    return c.json({ nextCursor, data: rows.map((d) => {
      const w = d.warranty_until instanceof Date ? d.warranty_until.toISOString().slice(0, 10) : (d.warranty_until as string | null);
      return { id: d.id, assetRef: d.asset_ref ?? null, energySiteId: d.energy_site_id, siteName: d.site_name, kind: d.kind, manufacturer: d.manufacturer, model: d.model, serial: d.serial, status: d.status,
        ratedKw: d.rated_kw == null ? null : num(d.rated_kw), capacityKwh: d.capacity_kwh == null ? null : num(d.capacity_kwh), dcKwp: d.dc_kwp == null ? null : num(d.dc_kwp),
        adapter: d.adapter, integration: d.adapter === 'none' ? 'no_telemetry' : d.connection ?? 'not_connected', warrantyUntil: w, warrantyState: !w ? 'unknown' : w < today ? 'expired' : w < new Date(Date.parse(today) + 90 * 86_400_000).toISOString().slice(0, 10) ? 'expiring' : 'valid' };
    }) });
  });

  // Work order lifecycle + inspection findings (thermal drone, power quality, etc.).
  const WoState = z.object({ state: z.enum(['open', 'scheduled', 'in_progress', 'done', 'cancelled']), findings: z.string().max(4000).optional(), assigneeUserId: z.string().regex(/^usr_[a-z0-9_]+$/).optional() });
  app.post('/v1/work-orders/:id/state', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, WoState);
    const w = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM work_orders WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!w || !siteAllowed(p, 'workorders.write', w.tenant_id as string, (w.energy_site_id ?? w.site_id) as string)) throw notFound('work order');
    // C.5.4 (JRN-B-01): the lifecycle is enforced. Repeating the current state is a no-op (a double submit), except
    // that findings may still be added while work is open; a done or cancelled order never changes again.
    const from = w.state as WorkOrderState;
    if (from === req.state && (from === 'done' || from === 'cancelled' || (!req.findings && !req.assigneeUserId))) return c.json({ id: w.id, state: from, changed: false });
    if (from !== req.state && !canMoveWorkOrder(from, req.state)) throw new ApiError('conflict', `a work order cannot move from ${from.replace('_', ' ')} to ${req.state.replace('_', ' ')}`);
    if (req.state === 'done' && !req.findings && !w.findings) throw new ApiError('unprocessable', 'record findings before closing a work order');
    if (req.assigneeUserId && !(await eligibleAssignees(deps, w.tenant_id as string, (w.energy_site_id ?? w.site_id) as string)).some((a) => a.userId === req.assigneeUserId)) throw new ApiError('unprocessable', 'assignee is not allowed to work on this site');
    await deps.db.tx({ tenantIds: [w.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'work_orders.state', w.id as string, from);
      await q.query(`UPDATE work_orders SET state=$2, findings=coalesce($3,findings), assignee_user_id=coalesce($4,assignee_user_id), completed_at=CASE WHEN $2='done' THEN $5::timestamptz ELSE NULL END, updated_at=$5 WHERE id=$1`,
        [w.id, req.state, req.findings ?? null, req.assigneeUserId ?? null, deps.now().toISOString()]);
      if (req.state === 'done' && w.device_id) await q.query(`UPDATE energy_devices SET status='in_service' WHERE id=$1 AND status IN ('faulted','maintenance')`, [w.device_id]);
      if (req.state === 'done' && w.alarm_id) await q.query(`UPDATE alarms SET cleared_at=coalesce(cleared_at,$2) WHERE id=$1`, [w.alarm_id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: w.tenant_id as string, action: `workorder.${req.state}`, category: w.charger_id ? 'charger' : 'energy', targetType: 'work_order', targetId: w.id as string });
    });
    return c.json({ id: w.id, state: req.state, changed: true });
  });

  // Documents: metadata + checksum. Binary upload goes to object storage (not provisioned in the sandbox).
  const DocIn = z.object({ ownerType: z.enum(['energy_site', 'device', 'work_order', 'site', 'charger', 'inspection', 'finding']), ownerId: z.string().max(64), kind: z.enum(DOC_KINDS),
    filename: z.string().min(1).max(160).regex(/^[\w .()-]+$/), sha256: z.string().regex(/^[a-f0-9]{64}$/), sizeBytes: z.number().int().positive().max(200_000_000) });
  // C.9F.1: evidence attached to a Field visit. Owned by the visit's (customer) organisation; who may attach or read it is
  // decided per request by visitEvidenceAccess (assignee with authority, reviewers, the owner's work-order readers).
  const visitAccess = new WeakMap<Principal, Map<string, { write: boolean; read: boolean }>>();
  async function ownerTenantFor(p: Principal, ownerType: string, ownerId: string) {
    // C.10.6: the calibration certificate of an instrument, by the same per-request decision (supervisors attach, field staff read).
    if (ownerType !== 'service_visit' && ownerType !== 'field_instrument') return ownerTenant(ownerType, ownerId);
    const a = /^[A-Za-z0-9_-]{1,64}$/.test(ownerId) ? await (ownerType === 'service_visit' ? visitEvidenceAccess : instrumentEvidenceAccess)(deps, p, ownerId) : null;
    if (!a) return null;
    if (!visitAccess.has(p)) visitAccess.set(p, new Map());
    visitAccess.get(p)!.set(ownerId, { write: a.write, read: a.read });
    return { tenantId: a.tenantId, siteId: a.siteId, visitId: ownerId };
  }
  async function ownerTenant(ownerType: string, ownerId: string): Promise<{ tenantId: string; siteId: string; visitId?: string } | null> {
    const sql: Record<string, string> = {
      energy_site: 'SELECT tenant_id, id AS site FROM energy_sites WHERE id=$1', device: 'SELECT tenant_id, energy_site_id AS site FROM energy_devices WHERE id=$1',
      work_order: 'SELECT tenant_id, coalesce(energy_site_id, site_id) AS site FROM work_orders WHERE id=$1', site: 'SELECT tenant_id, id AS site FROM sites WHERE id=$1', charger: 'SELECT tenant_id, site_id AS site FROM chargers WHERE id=$1',
      inspection: 'SELECT tenant_id, energy_site_id AS site FROM inspections WHERE id=$1', finding: 'SELECT tenant_id, energy_site_id AS site FROM inspection_findings WHERE id=$1',
    };
    if (!Object.hasOwn(sql, ownerType) || !/^[A-Za-z0-9_-]{1,64}$/.test(ownerId)) return null; // unknown owner type → not found (was a 500)
    const r = (await deps.db.sys((q) => q.query<Row>(sql[ownerType]!, [ownerId]))).rows[0];
    return r ? { tenantId: r.tenant_id as string, siteId: r.site as string } : null;
  }
  app.post('/v1/documents', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, DocIn);
    const o = await ownerTenant(req.ownerType, req.ownerId);
    if (!o || !(siteAllowed(p, 'workorders.write', o.tenantId, o.siteId) || siteAllowed(p, 'energy.write', o.tenantId, o.siteId) || siteAllowed(p, 'sites.write', o.tenantId, o.siteId))) throw notFound(req.ownerType);
    const id = newId('doc');
    await deps.db.tx({ tenantIds: [o.tenantId], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO documents (id,tenant_id,owner_type,owner_id,kind,storage_ref,sha256) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, o.tenantId, req.ownerType, req.ownerId, req.kind, `pending-upload://${o.tenantId}/${id}/${req.filename}`, req.sha256]);
      await audit(q, c, { tenantId: o.tenantId, action: 'document.registered', category: 'energy', targetType: req.ownerType, targetId: req.ownerId, detail: { documentId: id, kind: req.kind, sizeBytes: req.sizeBytes } });
    });
    return c.json({ id, storageRef: `pending-upload://${o.tenantId}/${id}/${req.filename}`, uploadStatus: 'object storage not provisioned in sandbox' }, 201);
  });
  const canWriteOwner = (p: Principal, o: { tenantId: string; siteId: string; visitId?: string }) => o.visitId ? !!visitAccess.get(p)?.get(o.visitId)?.write
    : siteAllowed(p, 'workorders.write', o.tenantId, o.siteId) || siteAllowed(p, 'energy.write', o.tenantId, o.siteId) || siteAllowed(p, 'sites.write', o.tenantId, o.siteId);
  const canReadOwner = (p: Principal, o: { tenantId: string; siteId: string; visitId?: string }) => o.visitId ? !!visitAccess.get(p)?.get(o.visitId)?.read
    : siteAllowed(p, 'workorders.read', o.tenantId, o.siteId) || siteAllowed(p, 'energy.read', o.tenantId, o.siteId) || siteAllowed(p, 'sites.read', o.tenantId, o.siteId);
  const docDto = (d: Row) => ({ id: d.id, kind: d.kind, filename: d.filename ?? null, contentType: d.content_type ?? null, sizeBytes: d.size_bytes == null ? null : num(d.size_bytes), sha256: d.sha256, state: d.state, scanStatus: d.scan_status ?? 'not_scanned', uploadedBy: d.uploaded_by ?? null, createdAt: iso(d.created_at) });

  app.get('/v1/documents', async (c) => {
    const p = requireAuth(c);
    const ownerType = c.req.query('ownerType') ?? '', ownerId = c.req.query('ownerId') ?? '';
    const o = await ownerTenantFor(p, ownerType, ownerId);
    if (!o || !canReadOwner(p, o)) throw notFound('owner');
    const pg = pageParams(c, 100, 500);
    const a = pg.after ?? [null, null];
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT *, created_at::text AS ckey FROM documents WHERE owner_type=$1 AND owner_id=$2 AND deleted_at IS NULL
      AND ($3::timestamptz IS NULL OR (created_at, id) < ($3::timestamptz, $4)) ORDER BY created_at DESC, id DESC LIMIT $5`, [ownerType, ownerId, a[0], a[1], pg.limit]))).rows;
    const last = rows[rows.length - 1];
    return c.json({ data: rows.map(docDto), nextCursor: rows.length === pg.limit && last ? encodeCursor([last.ckey as string, last.id as string]) /* full microsecond precision */ : null });
  });

  // Secure upload: raw body (≤15 MB), declared type must match the bytes, server computes SHA-256,
  // object key is generated (tenant/doc id), never from the file name. Audited.
  const UpQ = z.object({ ownerType: z.enum(['energy_site', 'device', 'work_order', 'site', 'charger', 'inspection', 'finding', 'service_visit', 'field_instrument']), ownerId: z.string().max(64), kind: z.enum(DOC_KINDS) });
  app.post('/v1/documents/upload', async (c) => {
    const p = requireAuth(c);
    const q = queryParams(c, UpQ);
    const o = await ownerTenantFor(p, q.ownerType, q.ownerId);
    if (!o || !canWriteOwner(p, o)) throw notFound(q.ownerType);
    let filename: string;
    try { filename = decodeURIComponent(c.req.header('x-filename') ?? ''); } catch { throw new ApiError('bad_request', 'x-filename must be percent-encoded UTF-8'); }
    const contentType = (c.req.header('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    const err = validateUpload(filename, contentType, bytes);
    if (err) throw new ApiError('unprocessable', err);
    const sha = createHash('sha256').update(bytes).digest('hex');
    // C.9.4.8 (CORE-C93-01): optional Idempotency-Key, scoped to the organisation and the uploading user.
    const idemKey = c.req.header('idempotency-key')?.trim() || null;
    if (idemKey !== null && !/^[A-Za-z0-9_.:-]{8,128}$/.test(idemKey)) throw new ApiError('bad_request', 'Idempotency-Key must be 8–128 characters: letters, digits, _ . : -');
    const findByKey = () => deps.db.tx({ tenantIds: [o.tenantId], userId: p.userId }, (qq) => qq.query<Row>(
      'SELECT * FROM documents WHERE tenant_id=$1 AND uploaded_by=$2 AND upload_idempotency_key=$3', [o.tenantId, p.userId, idemKey])).then((r) => r.rows[0]);
    /** The same key must mean the same upload: same file, same owner, same kind, same name. Anything else is a conflict. */
    const replay = async (d: Row) => {
      const same = d.sha256 === sha && d.owner_type === q.ownerType && d.owner_id === q.ownerId && d.kind === q.kind && d.filename === filename && d.content_type === contentType;
      if (!same) throw new ApiError('conflict', 'this Idempotency-Key was already used for a different upload; use a new key for a new file');
      if (d.deleted_at) throw new ApiError('conflict', 'the document created with this Idempotency-Key has since been deleted; use a new key to upload it again');
      // Same answer as the original request: a file rejected by the malware scan stays rejected.
      if (d.state === 'rejected') throw new ApiError('unprocessable', 'file rejected: malware detected');
      await deps.db.tx({ tenantIds: [o.tenantId], userId: p.userId }, (qq) => audit(qq, c, { tenantId: o.tenantId, action: 'document.upload.replayed', category: 'energy', targetType: q.ownerType, targetId: q.ownerId, detail: { documentId: d.id } }));
      c.header('idempotent-replayed', 'true');
      return c.json(docDto(d), 200);
    };
    if (idemKey) { const prior = await findByKey(); if (prior) return replay(prior); }
    const id = newId('doc');
    const key = `${o.tenantId.replace(/[^a-z0-9_]/g, '')}/${id}`;
    // C.9.6 §15.5: claim the key before writing the object, so orphan reconciliation never treats an upload still in
    // progress (or one whose transaction is still open) as an orphan. The claim is released once the row commits.
    const ctxT = { tenantIds: [o.tenantId], userId: p.userId };
    await deps.db.tx(ctxT, (qq) => qq.query('INSERT INTO storage_upload_intents (object_key, tenant_id) VALUES ($1,$2)', [key, o.tenantId]));
    const release = () => deps.db.tx(ctxT, (qq) => qq.query('DELETE FROM storage_upload_intents WHERE object_key=$1', [key])).catch(() => undefined);
    // Quarantine first: the object is written, but nobody can download it until the scan decides.
    try { await deps.objects.put(key, bytes, contentType); } catch (e) { await release(); throw e; }
    let inserted = false;
    try {
      inserted = await deps.db.tx({ tenantIds: [o.tenantId], userId: p.userId }, async (qq) => {
        const r = await qq.query(`INSERT INTO documents (id,tenant_id,owner_type,owner_id,kind,storage_ref,sha256,filename,content_type,size_bytes,uploaded_by,state,scan_status,created_at,upload_idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'quarantined','pending',$12,$13)
          ON CONFLICT (tenant_id, uploaded_by, upload_idempotency_key) WHERE upload_idempotency_key IS NOT NULL DO NOTHING RETURNING id`,
          [id, o.tenantId, q.ownerType, q.ownerId, q.kind, `${deps.objects.kind}://${key}`, sha, filename, contentType, bytes.length, p.userId, deps.now().toISOString(), idemKey]);
        if (!r.rows.length) return false;
        await audit(qq, c, { tenantId: o.tenantId, action: 'document.uploaded', category: 'energy', targetType: q.ownerType, targetId: q.ownerId, detail: { documentId: id, kind: q.kind, sizeBytes: bytes.length, contentType, idempotent: !!idemKey } });
        await qq.query('DELETE FROM storage_upload_intents WHERE object_key=$1', [key]);
        return true;
      });
    } catch (e) {
      // The database did not record the document: the quarantined object would be an orphan nobody can reach.
      // The claim is released only when the object is gone; otherwise reconciliation reports an interrupted upload.
      await deps.objects.delete(key).then(release).catch((err) => deps.alerts.alert('documents.orphan', 'a stored upload could not be removed after its database record failed; remove it from object storage', { key, error: String((err as Error)?.message ?? err) }));
      throw e;
    }
    if (!inserted) {
      // A concurrent request with the same key won the race: drop our copy and answer with theirs.
      await deps.objects.delete(key).then(release).catch((err) => deps.alerts.alert('documents.orphan', 'a stored upload could not be removed after its database record failed; remove it from object storage', { key, error: String((err as Error)?.message ?? err) }));
      const winner = await findByKey();
      if (!winner) throw new ApiError('conflict', 'a concurrent upload with this Idempotency-Key did not complete; retry with the same key');
      return replay(winner);
    }
    const outcome = await scanDocument(deps, id, bytes);
    if (outcome.state === 'rejected') throw new ApiError('unprocessable', 'file rejected: malware detected');
    return c.json(docDto({ id, kind: q.kind, filename, content_type: contentType, size_bytes: bytes.length, sha256: sha, state: outcome.state, scan_status: outcome.scanStatus, uploaded_by: p.userId, created_at: deps.now() }), 201);
  });

  async function docFor(p: Principal, id: string, write: boolean) {
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM documents WHERE id=$1 AND deleted_at IS NULL', [id]))).rows[0];
    if (!d) throw notFound('document');
    const o = await ownerTenantFor(p, d.owner_type as string, d.owner_id as string);
    if (!o || o.tenantId !== d.tenant_id || !(write ? canWriteOwner(p, o) : canReadOwner(p, o))) throw notFound('document');
    return d;
  }
  // Download through the API only (private bucket). Served as an attachment with a sandbox CSP.
  app.get('/v1/documents/:id/content', async (c) => {
    const p = requireAuth(c);
    const d = await docFor(p, c.req.param('id'), false);
    if (d.state === 'quarantined') throw new ApiError('conflict', 'document is awaiting a malware scan');
    if (d.state !== 'stored') throw new ApiError('not_found', 'document has no stored content (metadata only)');
    const key = String(d.storage_ref).replace(/^(local|s3):\/\//, '');
    const obj = await deps.objects.get(key);
    if (!obj) throw new ApiError('not_found', 'stored object missing');
    if (createHash('sha256').update(obj.bytes).digest('hex') !== d.sha256) throw new ApiError('internal', 'stored object failed its integrity check');
    await deps.db.sys((q) => audit(q, c, { tenantId: d.tenant_id as string, action: 'document.downloaded', category: 'data_access', targetType: 'document', targetId: d.id as string }));
    return new Response(obj.bytes, { headers: { 'content-type': d.content_type as string, 'content-disposition': `attachment; filename="${String(d.filename).replace(/"/g, '')}"`, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, no-store', 'x-correlation-id': c.get('cid') } });
  });
  app.post('/v1/documents/:id/delete', async (c) => {
    const p = requireAuth(c);
    const d = await docFor(p, c.req.param('id'), true);
    try {
      await deps.db.tx({ tenantIds: [d.tenant_id as string], userId: p.userId }, async (q) => {
        await q.query('UPDATE documents SET deleted_at=$2 WHERE id=$1', [d.id, deps.now().toISOString()]);
        await audit(q, c, { tenantId: d.tenant_id as string, action: 'document.deleted', category: 'energy', targetType: 'document', targetId: d.id as string });
      });
    } catch (e) {
      // C.9.6.2 (C962-03): commissioning evidence is retained by the database while a submitted or accepted record, or a
      // confirmed attestation, relies on it. Disposal follows the owner-approved retention procedure, not this endpoint.
      if ((e as { code?: string }).code === '23514') throw new ApiError('conflict', 'This document is commissioning evidence and is retained while the commissioning record or attestation relies on it.');
      throw e;
    }
    return c.json({ id: d.id, deleted: true, note: 'Removed from listings; the stored object is retained until the retention sweep.' });
  });

  // Ad-hoc report PREVIEW — HTML (print to PDF) or CSV, generated from current data. It is not a controlled report:
  // controlled reports (reference, revisions, review, approval, issue, acknowledgement) live in energy-reports.ts.
  // C962-10: the x-report-sha256 header is the digest of exactly the variant this viewer receives, so a viewer who
  // may not see financial figures never receives a digest that commits to them.
  const ReportQ = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), format: z.enum(['html', 'csv']).default('html'), kind: z.enum(['performance', 'annual', 'maintenance', 'inspection']).default('performance') });
  type ReportReq = { from?: string; to?: string; kind: ReportKind };
  async function buildReport(p: Principal, siteId: string, rq: ReportReq) {
    const site = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, timezone FROM energy_sites WHERE id=$1', [siteId]))).rows[0];
    if (!site || !siteAllowed(p, 'energy.read', site.tenant_id as string, site.id as string)) throw notFound('energy site');
    const zone = String(site.timezone ?? DEFAULT_TIMEZONE); // the facility's own calendar (C.11A: it was Grenada's, and a day elsewhere lost its last hours)
    const to = rq.to ? localStart(rq.to, zone) : localStartOfToday(deps.now(), zone);
    const from = rq.from ? localStart(rq.from, zone) : new Date(to.getTime() - (rq.kind === 'annual' ? 365 : 30) * 86_400_000);
    if (!(from < to)) throw new ApiError('bad_request', 'from must be before to');
    if (to.getTime() - from.getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'period too long (max 400 days)');
    const money = siteAllowed(p, 'reports.tenant', site.tenant_id as string, site.id as string);
    const built = await buildReportInput(deps, ctxFor(p, 'energy.read'), site.id as string, from, to, money, rq.kind);
    if (!built) throw notFound('energy site');
    const input = money ? built.input : { ...built.input, ...restricted(built.input) };
    const csv = reportCsv(input);
    return { ...built, input, from, to, csv, sha256: createHash('sha256').update(csv).digest('hex') };
  }
  app.get('/v1/energy/sites/:id/report', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    const rq = queryParams(c, ReportQ);
    const { input, s: siteRow, from, to, csv, sha256 } = await buildReport(p, c.req.param('id'), rq);
    await deps.db.sys((q) => audit(q, c, { tenantId: siteRow.tenant_id as string, action: `energy.report.${rq.format}`, detail: { kind: rq.kind }, category: 'data_access', targetType: 'energy_site', targetId: siteRow.id as string }));
    const fname = `tropos-${rq.kind}-${siteRow.id}-${from.toISOString().slice(0, 10)}_${to.toISOString().slice(0, 10)}`;
    if (rq.format === 'csv') return c.body(csv, 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${fname}.csv"`, 'x-report-sha256': sha256 });
    return c.body(reportHtml(input), 200, { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `inline; filename="${fname}.html"`, 'x-report-sha256': sha256, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:" });
  });

  // C.9.6.2: acknowledgement of an uncontrolled preview is retired. Customers acknowledge or dispute a specific issued
  // revision (POST /v1/energy/report-revisions/{id}/acknowledgements). Earlier acknowledgements stay readable below.
  app.post('/v1/energy/sites/:id/report/acknowledgements', (c) => {
    requireAuth(c);
    return c.json({ error: { code: 'gone', message: 'Acknowledge a specific issued report revision instead: POST /v1/energy/report-revisions/{id}/acknowledgements.' } }, 410);
  });
  app.get('/v1/energy/sites/:id/report/acknowledgements', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.read')) throw new ApiError('forbidden', 'energy.read required');
    const site = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id FROM energy_sites WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!site || !siteAllowed(p, 'energy.read', site.tenant_id as string, site.id as string)) throw notFound('energy site');
    const money = siteAllowed(p, 'reports.tenant', site.tenant_id as string, site.id as string);
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>(`SELECT a.* FROM report_acknowledgements a
      WHERE a.energy_site_id=$1 ORDER BY a.acknowledged_at DESC LIMIT 200`, [site.id]))).rows;
    const d = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
    return c.json({ data: rows.map((a) => ({ id: a.id, kind: a.kind, from: d(a.period_from), to: d(a.period_to), status: a.status, note: a.note ?? null,
      // C963-03: a digest is shown only to a viewer who may see the variant it commits to (pre-0065 rows have no
      // variant and committed to full content, so they are withheld from viewers without financial visibility).
      reportSha256: money || a.variant === 'restricted' ? a.report_sha256 : null, variant: (a.variant as string | null) ?? null,
      revisionId: (a.revision_id as string | null) ?? null, acknowledgedByUserId: a.acknowledged_by, acknowledgedAt: iso(a.acknowledged_at) })) });
  });

  // Customer acknowledgement of completed maintenance: the customer confirms or disputes, once; a dispute alerts REAP and does not change
  // the technician's record. Only a role of the customer may (reports.acknowledge, as for a report). Read access was enough before
  // (C.10.7): the technician who did the work, or a reviewer, could record the acceptance of the customer.
  const WoAck = z.object({ status: z.enum(['accepted', 'disputed']), note: z.string().max(2000).optional() });
  app.post('/v1/work-orders/:id/customer-acknowledgement', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, WoAck);
    if (req.status === 'disputed' && !req.note?.trim()) throw new ApiError('unprocessable', 'say what is disputed');
    const w = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM work_orders WHERE id=$1', [c.req.param('id')]))).rows[0];
    const allowed = (perm: 'workorders.read' | 'reports.acknowledge') => !!w && siteAllowed(p, perm, w.tenant_id as string, (w.energy_site_id ?? w.site_id) as string);
    if (!w || !(allowed('workorders.read') || allowed('reports.acknowledge'))) throw notFound('work order');
    if (!allowed('reports.acknowledge')) throw new ApiError('forbidden', 'only the customer confirms or disputes finished work');
    if (w.state !== 'done') throw new ApiError('conflict', 'only completed work can be acknowledged');
    if (w.customer_ack_status) throw new ApiError('conflict', `already ${w.customer_ack_status}`);
    await deps.db.tx({ tenantIds: [w.tenant_id as string], userId: p.userId }, async (q) => {
      const set = (await q.query<Row>(`UPDATE work_orders SET customer_ack_status=$2, customer_ack_by=$3, customer_ack_at=$4, customer_ack_note=$5 WHERE id=$1 AND customer_ack_status IS NULL RETURNING id`,
        [w.id, req.status, p.userId, deps.now().toISOString(), req.note ?? null])).rows[0];
      if (!set) throw new ApiError('conflict', 'answered meanwhile'); // two people at once: the second is told, not thanked
      await audit(q, c, { tenantId: w.tenant_id as string, action: `workorder.customer_${req.status}`, category: w.charger_id ? 'charger' : 'energy', targetType: 'work_order', targetId: w.id as string });
    });
    if (req.status === 'disputed') deps.alerts.alert(`workorder.disputed.${w.id}`, `Customer disputed completed work order ${w.id}: ${w.title}`, { workOrder: w.id as string });
    return c.json({ id: w.id, customerAck: req.status });
  });

  // ── Multi-brand ingestion (simulated vendor payloads → raw → normalised) ──
  app.get('/v1/integrations/adapters', (c) => c.json({ data: ADAPTERS.map((a) => ({ key: a.key, vendor: a.vendor, path: a.path, status: a.status, assessment: VENDORS.find((v) => v.key === a.key)?.status ?? 'verify' })) }));

  const Sim = z.object({ energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/), date: z.iso.date() });
  app.post('/v1/integrations/:adapter/simulate', async (c) => {
    const p = requireAuth(c);
    if (deps.cfg.SIMULATION !== 'on') throw new ApiError('forbidden', 'simulation disabled');
    const a = adapter(c.req.param('adapter'));
    if (!a) throw notFound('adapter');
    const req = await body(c, Sim);
    const s = await writable(p, req.energySiteId);
    const fx = ENERGY_SITES.find((x) => x.id === s.id) ?? { ...ENERGY_SITES[1]!, id: s.id as string, tenantId: s.tenant_id as string };
    // Local midnight in the site's own time zone (no fixed offset).
    const off = zoneOffsetHours(String(s.timezone ?? 'UTC'), new Date(`${req.date}T12:00:00Z`));
    const dayStart = Date.parse(`${req.date}T00:00:00Z`) - off * 3_600_000;
    const truth = generateIntervals(fx, { days: 1, end: new Date(dayStart + 86_400_000), scenarios: false }).map((r) => ({ t: Date.parse(r.interval_start), genKwh: r.generation_kwh }));
    const payload = a.simulate(truth, { tzOffsetH: off, sourceRef: `SIM-${s.id}` });
    return c.json(await ingest(c, p, a.key, s, payload, `SIM-${s.id}`), 201);
  });

  async function ingest(c: Context<Env, any>, p: Principal, adapterKey: string, s: Row, payload: unknown, sourceRef: string) {
    const a = adapter(adapterKey)!;
    const raw = JSON.stringify(payload);
    const sha = createHash('sha256').update(raw).digest('hex');
    let rows: ReturnType<typeof a.normalise> = [];
    let error: string | null = null;
    try { rows = a.normalise(payload, { tzOffsetH: zoneOffsetHours(String(s.timezone ?? 'UTC')) }); } catch (e) { error = (e as Error).message; }
    return deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (q) => {
      // Duplicates are per source and site: the same bytes for another customer's plant are that plant's data.
      const dup = (await q.query<Row>('SELECT id FROM telemetry_raw WHERE adapter=$1 AND source_ref=$2 AND energy_site_id=$3 AND sha256=$4', [a.key, sourceRef, s.id, sha])).rows[0];
      if (dup) return { rawId: num(dup.id), duplicate: true, normalisedRows: 0, error: null };
      const ins = (await q.query<Row>(`INSERT INTO telemetry_raw (tenant_id,adapter,source_ref,energy_site_id,observed_from,observed_to,payload,sha256,normalised_rows,normalise_error,received_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
        [s.tenant_id, a.key, sourceRef, s.id, rows[0]?.intervalStart ?? null, rows.at(-1)?.intervalStart ?? null, raw, sha, rows.length, error, deps.now().toISOString()])).rows[0]!;
      for (const r of rows) {
        // Vendor-reported generation fills/overrides the interval; other channels are kept.
        await q.query(`INSERT INTO energy_intervals (tenant_id,energy_site_id,interval_start,generation_kwh,source,quality,provider,received_at) VALUES ($1,$2,$3,$4,$8,$5,$6,$7)
          ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=EXCLUDED.generation_kwh, source=EXCLUDED.source, provider=EXCLUDED.provider, received_at=EXCLUDED.received_at, channel_provenance=energy_intervals.channel_provenance - 'generation',
          quality=CASE WHEN EXCLUDED.quality='missing' THEN 'missing' ELSE 'simulated' END
          WHERE tropos_interval_rank(energy_intervals.source, energy_intervals.quality, energy_intervals.provider) = 0 -- simulated data never displaces real data`,
          [s.tenant_id, s.id, r.intervalStart, r.generationKwh, r.quality === 'missing' ? 'missing' : 'simulated', `sim.${a.key}`, deps.now().toISOString(), r.derivation === 'hourly_split' ? 'calculated' : 'reported']); // C.11H: as the live path stores it
      }
      await audit(q, c, { tenantId: s.tenant_id as string, action: error ? 'telemetry.ingest.rejected' : 'telemetry.ingest', category: 'energy', targetType: 'energy_site', targetId: s.id as string, detail: { adapter: a.key, rows: rows.length, rawId: num(ins.id) } });
      return { rawId: num(ins.id), duplicate: false, normalisedRows: rows.length, missing: rows.filter((r) => r.quality === 'missing').length, error };
    });
  }

  app.get('/v1/integrations/raw', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'energy.write')) throw new ApiError('forbidden', 'energy.write required');
    const rows = (await deps.db.tx(ctxFor(p, 'energy.write'), (q) => q.query<Row>(`SELECT id, adapter, source_ref, energy_site_id, observed_from, observed_to, received_at, sha256, normalised_rows, normalise_error FROM telemetry_raw WHERE ($1::text IS NULL OR energy_site_id=$1) ORDER BY id DESC LIMIT 100`, [c.req.query('energySiteId') ?? null]))).rows;
    return c.json({ data: rows.map((r) => ({ id: num(r.id), adapter: r.adapter, sourceRef: r.source_ref, energySiteId: r.energy_site_id, observedFrom: iso(r.observed_from), observedTo: iso(r.observed_to), receivedAt: iso(r.received_at), sha256: r.sha256, normalisedRows: num(r.normalised_rows), error: r.normalise_error ?? null })) });
  });
}

/**
 * Scan a quarantined document and settle its state. Clean → stored. Infected → rejected, object
 * deleted, security event. Scanner unavailable → stays quarantined (the documents.scan job retries).
 * No scanner configured (demo/staging) → stored and marked not_scanned.
 */
export async function scanDocument(deps: Deps, id: string, bytes?: Uint8Array): Promise<{ state: string; scanStatus: string }> {
  const d = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM documents WHERE id=$1', [id]))).rows[0];
  if (!d || d.state !== 'quarantined') return { state: (d?.state as string) ?? 'missing', scanStatus: (d?.scan_status as string) ?? 'not_scanned' };
  const key = String(d.storage_ref).replace(/^(local|s3):\/\//, '');
  const set = (state: string, scan: string, detail: string | null) => deps.db.sys((q) => q.query('UPDATE documents SET state=$2, scan_status=$3, scan_detail=$4, scanned_at=$5 WHERE id=$1', [id, state, scan, detail, deps.now().toISOString()]));
  if (deps.scanner.kind === 'none') { await set('stored', 'not_scanned', null); return { state: 'stored', scanStatus: 'not_scanned' }; }
  const content = bytes ?? (await deps.objects.get(key))?.bytes;
  if (!content) { await set('quarantined', 'error', 'object missing'); return { state: 'quarantined', scanStatus: 'error' }; }
  const v = await deps.scanner.scan(content);
  if (v.verdict === 'clean') { await set('stored', 'clean', null); return { state: 'stored', scanStatus: 'clean' }; }
  if (v.verdict === 'infected') {
    await deps.objects.delete(key);
    await set('rejected', 'infected', v.signature);
    await deps.db.sys((q) => audit(q, systemActor(`scan-${id}`), { tenantId: d.tenant_id as string, action: 'document.rejected.malware', category: 'data_access', targetType: 'document', targetId: id, detail: { signature: v.signature } }));
    await recordSecurityEvent(deps, { kind: 'upload.quarantined', userId: (d.uploaded_by as string) ?? null, tenantId: d.tenant_id as string, detail: { document: id, signature: v.signature } });
    return { state: 'rejected', scanStatus: 'infected' };
  }
  await set('quarantined', 'error', v.detail);
  await deps.jobs.enqueue('documents.scan', { id }, { dedupeKey: `scan:${id}`, maxAttempts: 8 });
  return { state: 'quarantined', scanStatus: 'error' };
}
