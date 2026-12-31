// Tropos Energy — performance analytics and REAP technical services.
//
// • GET /v1/energy/kpi-methods, GET /v1/energy/sites/:id/performance: every indicator with unit,
//   period, provenance and methodology; currency and emission factor come from the site's territory.
// • Structured inspections (thermal drone, electrical, power quality, commissioning, diagnostics,
//   preventive, warranty assessment) with findings → follow-up work orders → closure evidence.
// • Warranty claims and equipment replacement (the replaced device stays in the register,
//   decommissioned and linked to its replacement).
// Technicians (workorders.write on the site) record inspections and findings; closing an inspection,
// accepting a risk and warranty decisions need energy.write. Everything is tenant-isolated (RLS) and audited.
import type { Hono } from 'hono';
import { z } from 'zod';
import { tariffStanding } from '../services/energy-tariff';
import { computePerformance, emissionFactor, factorNote, type PerformanceInput, KPI_METHODS, MONEY_KPIS, EMISSION_FACTORS, DEFAULT_TIMEZONE, idempotencyKey, isCopilotQuestion, localDate } from '@tropos/shared';
import type { Deps, Env } from './common';
import { stillIs, audit, body, createOnce, iso, newId, num, queryParams, requireAuth, localStart, localEndOfToday } from './common';
import { ctxFor, siteAllowed, type Principal } from '../auth/principal';
import { permissionsFor, type Role } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { deriveRecommendations, type DataBasis } from '../services/energy-report';
import { copilotCautions, copilotEvidence } from '../services/copilot-evidence';
import { CHANNELS, markOf } from '../services/energy-basis';
import { batteryDays, EQUIPMENT_SQL, equipmentIn } from '../services/equipment';
import { ApiError, notFound } from '../http/errors';
import { lifecycleAt, serviceOf } from './energy';

type Row = Record<string, unknown>;
const Period = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });
const THERMOGRAPHY_MIN_WM2 = 600; // IEC TS 62446-3 minimum irradiance for PV thermography


export const PERF_SITE_SQL = `SELECT e.*, t.currency, t.timezone AS territory_timezone, t.emission_factor_id, t.name AS territory_name FROM energy_sites e LEFT JOIN territories t ON t.code=e.territory WHERE e.id=$1`;

export const DATA_BASIS_NOTE: Record<DataBasis, string> = {
  none: 'No telemetry received for this period.',
  synthetic: 'Synthetic (simulated) telemetry — not actual plant performance.',
  mixed: 'Mix of simulated and received telemetry — treat as indicative only.',
  reported: 'Readings supplied by a file or by a manufacturer\'s portal, in whole or in part. Tropos did not read them from the meter itself.',
  measured: 'Telemetry received from the site integration.',
};

const PROV_ORDER = ['measured', 'reported', 'calculated', 'estimated', 'simulated'] as const;
/**
 * Provenance of one interval for the KPI calculator (DATA-01, Phase C.2.2C). Before: the row's `source` was passed
 * as-is, so simulated rows (quality 'simulated', source 'measured') produced a Generation KPI labelled "measured"
 * under a "synthetic" data basis. Now: the weakest of the row's source, its quality ('simulated' beats everything)
 * and any per-channel provenance (migration 0024), the same rule the site summary already applies per channel.
 */
export function intervalProvenance(r: Row): (typeof PROV_ORDER)[number] {
  // Of the channels that hold something; the mark of the row alone says nothing about a channel that came from elsewhere (C.11A).
  const holding = CHANNELS.filter(([, col]) => r[col] != null), over = holding.length ? holding : CHANNELS;
  const marks = over.map(([k]) => markOf(r, k)).map((m) => (m.quality === 'simulated' ? 'simulated' : m.source as string));
  return PROV_ORDER[Math.max(...marks.map((m) => Math.max(0, PROV_ORDER.indexOf(m as never))))]!;
}

const PERF_CHANNEL = { generation: 'gen', consumption: 'cons', grid_import: 'imp', grid_export: 'exp', battery_charge: 'bch', battery_discharge: 'bdis', poa_irradiation: 'poa' } as const;
/** One row for the calculator: only the channels that count, each with its own provenance (energy-basis.ts). */
export function performanceInterval(r: Row) {
  const out = { t: new Date(r.interval_start as string).getTime(), gen: null, cons: null, imp: null, exp: null, bch: null, bdis: null, poa: null, missing: true, sources: {} } as PerformanceInput['intervals'][number];
  for (const [k, col] of CHANNELS) {
    const m = markOf(r, k); if (r[col] == null || m.quality === 'missing' || m.quality === 'suspect') continue;
    out[PERF_CHANNEL[k]] = Number(r[col]); out.missing = false; out.sources![PERF_CHANNEL[k]] = m.quality === 'simulated' ? 'simulated' : m.source;
  }
  return out;
}

/** Performance indicators for one site row (joined with its territory) over [from, to). Used by the API and client reports. */
export async function sitePerformance(q: Queryable, s: Row, from: Date, to: Date, now: Date) {
  const service = serviceOf(s, from, to), days = service.days; // readings are expected only while the facility was in service
  const data = {
    iv: (await q.query<Row>(`SELECT interval_start, generation_kwh, consumption_kwh, grid_import_kwh, grid_export_kwh, battery_charge_kwh, battery_discharge_kwh, poa_irradiation_kwh_m2, source, quality, channel_provenance
      FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3`, [s.id, service.from.toISOString(), service.to.toISOString()])).rows, // from its first day of service on (C.10.8)
    devices: (await q.query<Row>(`SELECT ${EQUIPMENT_SQL} FROM energy_devices d WHERE d.energy_site_id=$1`, [s.id])).rows,
    alarms: (await q.query<Row>(`SELECT device_id, severity, raised_at, cleared_at FROM alarms WHERE energy_site_id=$1 AND raised_at < $3 AND (cleared_at IS NULL OR cleared_at >= $2)`, [s.id, from.toISOString(), to.toISOString()])).rows,
  };
  const zone = String(s.timezone ?? s.territory_timezone ?? 'UTC'), equipment = equipmentIn(data.devices, service, zone);
  const inverters = equipment.filter((d) => d.kind === 'inverter'), inverterOf = new Map(inverters.map((d) => [d.id, d]));
  const batteries = equipment.filter((d) => d.kind === 'battery');
  // The cycles are of the whole installation. With the capacity of one battery missing they were divided by the others alone, and were too many.
  const battery = batteries.some((d) => d.capacityKwh == null) ? null : batteries.reduce((a, d) => a + d.capacityKwh! * d.share, 0);
  const lifecycle = lifecycleAt(s, to, now), planned = lifecycle === 'planned';
  const factor = (() => { try { return s.emission_factor_id ? emissionFactor(s.emission_factor_id as string) : null; } catch { return null; } })(); // no factor of the territory: no avoided emissions (docs/53 §6)
  const n = (v: unknown) => (v == null ? null : Number(v));
  // C.11I: only the demonstration has alarms of its equipment. No connector, gateway or file brings them yet (docs/53 §4a), so for every other
  // facility "no alarm" means that nobody looked. A connector that reads alarms has to say here from when to when it did.
  const faultsWatched = s.record_kind === 'synthetic';
  const kpis = planned ? [] : computePerformance({
    dcKwp: num(s.dc_kwp), days, service: { from: service.from.getTime(), to: service.to.getTime() }, refYieldPerDay: num(s.ref_yield_kwh_per_kwp_day), timeZone: zone,
    intervals: data.iv.map((r) => performanceInterval(r)),
    inverterCount: inverters.reduce((a, d) => a + d.share, 0), batteryUsableKwh: battery || null, batteryRecorded: batteryDays(data.devices),
    // A fault of a device counts in the days of its service: from its first day, and to its last also when nobody cleared the alarm.
    inverterFaults: data.alarms.filter((a) => inverterOf.has(a.device_id as string) && (a.severity === 'major' || a.severity === 'critical'))
      .map((a) => ({ inverter: a.device_id as string, raisedAt: Math.max(new Date(a.raised_at as string).getTime(), inverterOf.get(a.device_id as string)!.since), clearedAt: Math.min(a.cleared_at ? new Date(a.cleared_at as string).getTime() : Infinity, inverterOf.get(a.device_id as string)!.until) })),
    faultsWatched, alarmSource: s.record_kind === 'synthetic' ? 'simulated' : 'measured',
    alarms: data.alarms.map((a) => ({ severity: a.severity as string, raisedAt: new Date(a.raised_at as string).getTime(), clearedAt: a.cleared_at ? new Date(a.cleared_at as string).getTime() : null })),
    tariffs: { importMinorPerKwh: n(s.import_tariff_minor_per_kwh), exportMinorPerKwh: n(s.export_credit_minor_per_kwh), ...tariffStanding(s, service, zone) },
    emissionFactorKgPerKwh: factor?.gridKgCo2PerKwh ?? null, emissionFactorNote: factorNote(factor), periodEnd: to.getTime(), now: now.getTime(),
  });
  const sim = data.iv.filter((r) => r.quality === 'simulated').length;
  const dataBasis: DataBasis = !data.iv.length ? 'none' : sim === data.iv.length ? 'synthetic' : sim ? 'mixed'
    : data.iv.some((r) => !performanceInterval(r).missing && intervalProvenance(r) !== 'measured') ? 'reported' : 'measured'; // C.10.9: a file is not a measurement of Tropos
  // Start of the newest interval that holds a usable reading: how current the figures are. Null when there is none.
  const newest = data.iv.reduce((t, r) => (performanceInterval(r).missing ? t : Math.max(t, new Date(r.interval_start as string).getTime())), 0);
  return { days, since: service.from, until: planned ? service.from : service.to, lifecycle, planned, factor, kpis, dataBasis, faultsWatched, latestReading: newest ? new Date(newest).toISOString() : null };
}

/** The same fact for a reader of an AI answer: the facility was in service on only some of the days asked about. */
function partOfPeriod(s: Row, perf: { days: number; lifecycle: string }, from: Date, to: Date, timeZone: string): string | null {
  const all = Math.round((to.getTime() - from.getTime()) / 86_400_000), days = Math.round(perf.days);
  if (days >= all) return null;
  const w = serviceOf(s, from, to), last = localDate(new Date(w.to.getTime() - 1), timeZone);
  return `The facility was in service on ${days} of these ${all} days${perf.lifecycle === 'closed' ? ` and was closed after ${last}` : ''}. The figures are about the days in service.`;
}

export function registerEnergyServices(app: Hono<Env>, deps: Deps) {
  const site = async (p: Principal, id: string) => {
    const s = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>(PERF_SITE_SQL, [id]))).rows[0];
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    return s;
  };
  const can = (p: Principal, s: Row, perm: 'workorders.write' | 'energy.write') => siteAllowed(p, perm, s.tenant_id as string, (s.energy_site_id ?? s.id) as string);

  // ── Performance analytics ─────────────────────────────────────────────────────────────────
  app.get('/v1/energy/kpi-methods', (c) => { requireAuth(c); return c.json({ data: KPI_METHODS, emissionFactors: EMISSION_FACTORS }); });

  app.get('/v1/energy/sites/:id/performance', async (c) => {
    const p = requireAuth(c);
    const s = await site(p, c.req.param('id'));
    const q0 = queryParams(c, Period);
    const to = q0.to ? localStart(q0.to, String(s.timezone ?? DEFAULT_TIMEZONE)) : localEndOfToday(deps.now(), String(s.timezone ?? DEFAULT_TIMEZONE));
    const from = q0.from ? localStart(q0.from, String(s.timezone ?? DEFAULT_TIMEZONE)) : new Date(to.getTime() - 30 * 86_400_000);
    if (!(from < to) || to.getTime() - from.getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'invalid period (max 400 days)');
    const perf = await deps.db.tx(ctxFor(p, 'energy.read'), (q) => sitePerformance(q, s, from, to, deps.now()));
    // Financial indicators only for roles with tenant reporting (technicians see energy, not money).
    const money = siteAllowed(p, 'reports.tenant', s.tenant_id as string, s.id as string);
    return c.json({
      energySiteId: s.id, period: { from: from.toISOString(), to: to.toISOString(), days: (to.getTime() - from.getTime()) / 86_400_000, inServiceDays: perf.days }, lifecycle: perf.lifecycle,
      currency: (s.currency as string) ?? null, timezone: s.timezone, emissionFactor: perf.factor ? { id: perf.factor.id, kgPerKwh: perf.factor.gridKgCo2PerKwh, status: perf.factor.status, note: factorNote(perf.factor) } : null,
      dataBasis: perf.dataBasis,
      kpis: perf.kpis.filter((k) => money || !MONEY_KPIS.has(k.id)).map((k) => ({ ...k, method: KPI_METHODS.find((m) => m.id === k.id) })),
      note: perf.planned ? 'Planned facility: no performance indicators until commissioning and real telemetry.' : DATA_BASIS_NOTE[perf.dataBasis],
      // Advisory only: each states why, data, assumptions, limitations and implications; none is a control action.
      recommendations: perf.planned ? [] : deriveRecommendations({ kpis: perf.kpis, site: {} as never, recommendation: null, inspections: [] }),
    });
  });

  // ── C.8.8 Energy Copilot (demonstration path; docs/85) ──────────────────────────────────────
  // The indicators are the validated calculations above (sitePerformance, last 30 days); the model only EXPLAINS them,
  // citing evidence refs, labelling inferences as hypotheses. It cannot act. With AI off, over budget or not entitled, the
  // same evidence is returned without an answer, so the Energy product never depends on AI.
  /** C.9.3.11: fresh check (not the request's cached principal) that the requester may still read this site's Energy
   *  data: account active, organisation active, and a membership granting energy.read whose site restriction includes
   *  the site, or an active support grant with energy.read. */
  async function copilotStillAuthorised(userId: string, tenantId: string, siteId: string): Promise<boolean> {
    return deps.db.sys(async (q) => {
      const u = (await q.query<{ disabled_at: unknown }>('SELECT disabled_at FROM users WHERE id=$1', [userId])).rows[0];
      if (!u || u.disabled_at) return false;
      const ms = (await q.query<{ role: Role; site_ids: string[] | null }>(
        "SELECT m.role, m.site_ids FROM memberships m JOIN tenants t ON t.id=m.tenant_id WHERE m.user_id=$1 AND m.tenant_id=$2 AND t.status='active'", [userId, tenantId])).rows;
      if (ms.some((m) => permissionsFor([m.role]).has('energy.read') && (!m.site_ids || m.site_ids.includes(siteId)))) return true;
      const g = (await q.query<{ permissions: string[] }>('SELECT permissions FROM support_access_grants WHERE grantee_user_id=$1 AND tenant_id=$2 AND revoked_at IS NULL AND starts_at <= $3 AND expires_at > $3', [userId, tenantId, deps.now().toISOString()])).rows;
      return g.some((x) => x.permissions.includes('energy.read'));
    });
  }
  const CopilotIn = z.object({ question: z.string().trim().min(3).max(500), idempotencyKey: z.string().min(8).max(100).optional() });
  app.post('/v1/energy/sites/:id/copilot', async (c) => {
    const p = requireAuth(c);
    const s = await site(p, c.req.param('id'));
    const req = await body(c, CopilotIn);
    const tz = String(s.timezone ?? DEFAULT_TIMEZONE);
    const to = localEndOfToday(deps.now(), tz), from = new Date(to.getTime() - 30 * 86_400_000);
    const perf = await deps.db.tx(ctxFor(p, 'energy.read'), (q) => sitePerformance(q, s, from, to, deps.now()));
    const money = siteAllowed(p, 'reports.tenant', s.tenant_id as string, s.id as string);
    const evidence = perf.planned ? [] : copilotEvidence(perf.kpis, { from, to, days: (to.getTime() - from.getTime()) / 86_400_000, timeZone: tz, money, currency: (s.currency as string | null) ?? null });
    const r = perf.planned || !evidence.length
      ? { status: 'unavailable' as const, reason: 'no_indicators', detail: 'this site has no calculated indicators for the period (planned facility or no data)' }
      : await deps.ai.ask({ feature: 'energy.copilot', tenantId: s.tenant_id as string, userId: p.userId, dataClass: perf.dataBasis === 'synthetic' ? 'synthetic' : 'customer',
        question: req.question, freeText: !isCopilotQuestion(req.question), evidence, idempotencyKey: req.idempotencyKey ? `copilot:${p.userId}:${req.idempotencyKey}` : undefined,
        stillAuthorised: () => copilotStillAuthorised(p.userId, s.tenant_id as string, s.id as string) });
    return c.json({
      energySiteId: s.id, period: { from: from.toISOString(), to: to.toISOString() }, timezone: tz, dataBasis: perf.dataBasis, latestReading: perf.latestReading, evidence,
      cautions: perf.planned ? [] : copilotCautions(evidence, perf.dataBasis, partOfPeriod(s, perf, from, to, tz)),
      answer: r.status === 'ok' ? r.output : null,
      ai: r.status === 'ok' ? { status: 'ok', provider: r.usage.provider, model: r.usage.model, costUsd: r.usage.costUsd, cached: r.cached } : { status: r.status, reason: r.reason, detail: r.detail },
      notice: 'Advisory explanation of calculated indicators. It does not control equipment and is not an engineering assessment; hypotheses need checking on site.',
    });
  });

  // ── Inspections ───────────────────────────────────────────────────────────────────────────
  const InspectionIn = z.object({
    energySiteId: z.string().regex(/^esite_[a-z0-9_]+$/), kind: z.enum(['thermal_drone', 'electrical', 'power_quality', 'commissioning', 'performance_diagnostic', 'preventive', 'warranty_assessment']),
    title: z.string().trim().min(3).max(200), performedOn: z.iso.date(), standard: z.string().max(120).optional(), irradianceWm2: z.number().min(0).max(1500).optional(),
    ambientC: z.number().min(-10).max(60).optional(), conditions: z.string().max(300).optional(), summary: z.string().max(4000).optional(),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional(),
  });
  app.post('/v1/inspections', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, InspectionIn);
    const s = await site(p, req.energySiteId);
    if (!can(p, s, 'workorders.write')) throw new ApiError('forbidden', 'workorders.write required on this site');
    const validity = req.kind === 'thermal_drone' && (req.irradianceWm2 == null || req.irradianceWm2 < THERMOGRAPHY_MIN_WM2)
      ? `Irradiance ${req.irradianceWm2 ?? 'not recorded'} W/m² — below the ${THERMOGRAPHY_MIN_WM2} W/m² minimum for PV thermography (IEC TS 62446-3); ΔT findings may be understated.` : null;
    const made = await createOnce(deps, p, { route: 'POST /v1/inspections', key: req.idempotencyKey, request: req, ctx: { tenantIds: [s.tenant_id as string], userId: p.userId }, create: async (q) => {
      const id = newId('ins');
      await q.query(`INSERT INTO inspections (id,tenant_id,energy_site_id,kind,title,standard,performed_on,inspector_user_id,irradiance_wm2,ambient_c,conditions,summary,validity_note,created_by,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$8,$14)`, [id, s.tenant_id, s.id, req.kind, req.title, req.standard ?? null, req.performedOn, p.userId, req.irradianceWm2 ?? null, req.ambientC ?? null, req.conditions ?? null, req.summary ?? null, validity, deps.now().toISOString()]);
      await audit(q, c, { tenantId: s.tenant_id as string, action: 'inspection.created', category: 'energy', targetType: 'inspection', targetId: id, detail: { kind: req.kind } });
      return { id };
    } });
    return c.json(await inspectionView(p, made.id), 201); // as it is now, also when the form is sent again
  });

  async function inspectionView(p: Principal, id: string) {
    const r = await deps.db.tx(ctxFor(p, 'energy.read'), async (q) => ({
      i: (await q.query<Row>('SELECT * FROM inspections WHERE id=$1', [id])).rows[0],
      f: (await q.query<Row>('SELECT * FROM inspection_findings WHERE inspection_id=$1 ORDER BY created_at', [id])).rows,
    }));
    if (!r.i || !siteAllowed(p, 'energy.read', r.i.tenant_id as string, r.i.energy_site_id as string)) throw notFound('inspection');
    return {
      id: r.i.id, energySiteId: r.i.energy_site_id, kind: r.i.kind, title: r.i.title, standard: r.i.standard ?? null, performedOn: iso(r.i.performed_on)?.slice(0, 10) ?? null,
      irradianceWm2: r.i.irradiance_wm2 == null ? null : num(r.i.irradiance_wm2), ambientC: r.i.ambient_c == null ? null : num(r.i.ambient_c), conditions: r.i.conditions ?? null,
      summary: r.i.summary ?? null, validityNote: r.i.validity_note ?? null, status: r.i.status, createdAt: iso(r.i.created_at), submittedAt: iso(r.i.submitted_at), closedAt: iso(r.i.closed_at),
      findings: r.f.map(findingDto),
    };
  }
  const findingDto = (f: Row) => ({ id: f.id, deviceId: f.device_id ?? null, equipmentRef: f.equipment_ref ?? null, location: f.location ?? null, lat: f.lat ?? null, lng: f.lng ?? null,
    defectClass: f.defect_class, severity: f.severity, observation: f.observation, deltaTC: f.delta_t_c == null ? null : num(f.delta_t_c), recommendation: f.recommendation ?? null,
    status: f.status, workOrderId: f.work_order_id ?? null, evidenceDocumentId: f.evidence_document_id ?? null, resolutionNote: f.resolution_note ?? null, resolvedAt: iso(f.resolved_at) });

  app.get('/v1/inspections', async (c) => {
    const p = requireAuth(c);
    const s = await site(p, c.req.query('energySiteId') ?? '');
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>(`SELECT i.*, (SELECT count(*) FROM inspection_findings f WHERE f.inspection_id=i.id) AS n,
      (SELECT count(*) FROM inspection_findings f WHERE f.inspection_id=i.id AND f.status IN ('open','work_ordered')) AS open FROM inspections i WHERE energy_site_id=$1 ORDER BY performed_on DESC, created_at DESC`, [s.id]))).rows;
    return c.json({ data: rows.map((i) => ({ id: i.id, kind: i.kind, title: i.title, performedOn: iso(i.performed_on)?.slice(0, 10) ?? null, status: i.status, findings: num(i.n), openFindings: num(i.open), validityNote: i.validity_note ?? null })) });
  });
  app.get('/v1/inspections/:id', async (c) => c.json(await inspectionView(requireAuth(c), c.req.param('id'))));

  const loadInspection = async (p: Principal, id: string) => {
    const i = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM inspections WHERE id=$1', [id]))).rows[0];
    if (!i || !siteAllowed(p, 'energy.read', i.tenant_id as string, i.energy_site_id as string)) throw notFound('inspection');
    return i;
  };
  const FindingIn = z.object({
    deviceId: z.string().max(64).optional(), equipmentRef: z.string().max(80).optional(), location: z.string().max(200).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(),
    defectClass: z.enum(['hotspot', 'bypass_diode', 'cell_crack', 'soiling', 'shading', 'string_offline', 'connector_overheating', 'inverter_fault', 'cabling', 'earthing', 'protection', 'labelling', 'vegetation', 'structural', 'pq_voltage', 'pq_harmonics', 'pq_flicker', 'documentation', 'other']),
    severity: z.enum(['critical', 'major', 'minor', 'observation']), observation: z.string().trim().min(5).max(2000), deltaTC: z.number().min(-50).max(200).optional(), recommendation: z.string().max(2000).optional(),
    /** One per submitted form, the same for every retry of it (Stage 5.1). */ idempotencyKey: idempotencyKey.optional(),
  });
  app.post('/v1/inspections/:id/findings', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, FindingIn);
    const i = await loadInspection(p, c.req.param('id'));
    if (!can(p, i, 'workorders.write')) throw new ApiError('forbidden', 'workorders.write required on this site');
    const answer = await createOnce(deps, p, { route: `POST /v1/inspections/${i.id as string}/findings`, key: req.idempotencyKey, request: req, ctx: { tenantIds: [i.tenant_id as string], userId: p.userId },
      before: async () => { if (i.status === 'closed') throw new ApiError('conflict', 'inspection is closed'); }, create: async (q) => {
      const id = newId('fnd');
      await stillIs(q, 'inspections.status', i.id as string, i.status);
      if (req.deviceId && !(await q.query<Row>('SELECT 1 FROM energy_devices WHERE id=$1 AND energy_site_id=$2', [req.deviceId, i.energy_site_id])).rows[0]) throw new ApiError('unprocessable', 'device is not part of this site');
      await q.query(`INSERT INTO inspection_findings (id,inspection_id,tenant_id,energy_site_id,device_id,equipment_ref,location,lat,lng,defect_class,severity,observation,delta_t_c,recommendation,created_by,created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [id, i.id, i.tenant_id, i.energy_site_id, req.deviceId ?? null, req.equipmentRef ?? null, req.location ?? null, req.lat ?? null, req.lng ?? null,
        req.defectClass, req.severity, req.observation, req.deltaTC ?? null, req.recommendation ?? null, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: i.tenant_id as string, action: 'inspection.finding.recorded', category: 'energy', targetType: 'inspection', targetId: i.id as string, detail: { finding: id, defectClass: req.defectClass, severity: req.severity } });
      return { id, status: 'open' };
    } });
    return c.json(answer, 201);
  });

  app.post('/v1/inspections/:id/submit', async (c) => {
    const p = requireAuth(c);
    const i = await loadInspection(p, c.req.param('id'));
    if (!can(p, i, 'workorders.write')) throw new ApiError('forbidden', 'workorders.write required on this site');
    if (i.status !== 'draft') throw new ApiError('conflict', `inspection is ${i.status}`);
    await deps.db.tx({ tenantIds: [i.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'inspections.status', i.id as string, 'draft');
      await q.query(`UPDATE inspections SET status='submitted', submitted_at=$2 WHERE id=$1`, [i.id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: i.tenant_id as string, action: 'inspection.submitted', category: 'energy', targetType: 'inspection', targetId: i.id as string });
    });
    return c.json(await inspectionView(p, i.id as string));
  });

  const loadFinding = async (p: Principal, id: string) => {
    const f = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM inspection_findings WHERE id=$1', [id]))).rows[0];
    if (!f || !siteAllowed(p, 'energy.read', f.tenant_id as string, f.energy_site_id as string)) throw notFound('finding');
    return f;
  };
  // Follow-up corrective work order from a finding.
  app.post('/v1/findings/:id/work-order', async (c) => {
    const p = requireAuth(c);
    const f = await loadFinding(p, c.req.param('id'));
    if (!can(p, f, 'workorders.write')) throw new ApiError('forbidden', 'workorders.write required on this site');
    if (f.status !== 'open') throw new ApiError('conflict', `finding is ${f.status}`);
    const wo = newId('wo');
    const due = new Date(deps.now().getTime() + ({ critical: 2, major: 14, minor: 45, observation: 90 } as Record<string, number>)[f.severity as string]! * 86_400_000).toISOString().slice(0, 10);
    await deps.db.tx({ tenantIds: [f.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'inspection_findings.status', f.id as string, 'open'); // one finding, one work order
      await q.query(`INSERT INTO work_orders (id,tenant_id,energy_site_id,device_id,kind,title,state,due_on,created_by,created_at) VALUES ($1,$2,$3,$4,'corrective',$5,'open',$6,$8,$7)`,
        [wo, f.tenant_id, f.energy_site_id, f.device_id ?? null, `${String(f.severity).toUpperCase()}: ${String(f.defect_class).replace(/_/g, ' ')}${f.equipment_ref ? ` at ${f.equipment_ref}` : ''}`.slice(0, 200), due, deps.now().toISOString(), p.userId]);
      await q.query(`UPDATE inspection_findings SET status='work_ordered', work_order_id=$2 WHERE id=$1`, [f.id, wo]);
      await audit(q, c, { tenantId: f.tenant_id as string, action: 'inspection.finding.work_ordered', category: 'energy', targetType: 'work_order', targetId: wo, detail: { finding: f.id } });
    });
    return c.json({ findingId: f.id, workOrderId: wo, dueOn: due }, 201);
  });

  // Closure with evidence: a document attached to the finding (photo/thermal image/closure evidence).
  const Resolve = z.object({ evidenceDocumentId: z.string().regex(/^doc_[A-Za-z0-9]+$/), note: z.string().trim().min(5).max(1000) });
  app.post('/v1/findings/:id/resolve', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Resolve);
    const f = await loadFinding(p, c.req.param('id'));
    if (!can(p, f, 'workorders.write')) throw new ApiError('forbidden', 'workorders.write required on this site');
    if (!['open', 'work_ordered'].includes(f.status as string)) throw new ApiError('conflict', `finding is ${f.status}`);
    await deps.db.tx({ tenantIds: [f.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'inspection_findings.status', f.id as string, f.status);
      const d = (await q.query<Row>(`SELECT id FROM documents WHERE id=$1 AND owner_type='finding' AND owner_id=$2 AND state='stored' AND deleted_at IS NULL`, [req.evidenceDocumentId, f.id])).rows[0];
      if (!d) throw new ApiError('unprocessable', 'closure evidence must be a stored document attached to this finding');
      if (f.work_order_id) {
        const w = (await q.query<Row>('SELECT state FROM work_orders WHERE id=$1', [f.work_order_id])).rows[0];
        if (w && w.state !== 'done') throw new ApiError('conflict', 'complete the follow-up work order first');
      }
      await q.query(`UPDATE inspection_findings SET status='resolved', evidence_document_id=$2, resolution_note=$3, resolved_at=$4, resolved_by=$5 WHERE id=$1`, [f.id, req.evidenceDocumentId, req.note, deps.now().toISOString(), p.userId]);
      await audit(q, c, { tenantId: f.tenant_id as string, action: 'inspection.finding.resolved', category: 'energy', targetType: 'finding', targetId: f.id as string, detail: { evidence: req.evidenceDocumentId } });
    });
    return c.json({ id: f.id, status: 'resolved' });
  });

  const Accept = z.object({ reason: z.string().trim().min(10).max(1000) });
  app.post('/v1/findings/:id/accept-risk', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Accept);
    const f = await loadFinding(p, c.req.param('id'));
    if (!can(p, f, 'energy.write')) throw new ApiError('forbidden', 'energy.write required (asset manager decision)');
    if (f.severity === 'critical') throw new ApiError('unprocessable', 'critical findings cannot be risk-accepted; they must be resolved');
    // A finding that was resolved with evidence stays resolved: accepting its risk replaced the evidence (C.10.7).
    if (!['open', 'work_ordered'].includes(f.status as string)) throw new ApiError('conflict', `finding is ${f.status}`);
    await deps.db.tx({ tenantIds: [f.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'inspection_findings.status', f.id as string, f.status);
      await q.query(`UPDATE inspection_findings SET status='risk_accepted', resolution_note=$2, resolved_at=$3, resolved_by=$4 WHERE id=$1`, [f.id, req.reason, deps.now().toISOString(), p.userId]);
      await audit(q, c, { tenantId: f.tenant_id as string, action: 'inspection.finding.risk_accepted', category: 'energy', targetType: 'finding', targetId: f.id as string });
    });
    return c.json({ id: f.id, status: 'risk_accepted' });
  });

  app.post('/v1/inspections/:id/close', async (c) => {
    const p = requireAuth(c);
    const i = await loadInspection(p, c.req.param('id'));
    if (!can(p, i, 'energy.write')) throw new ApiError('forbidden', 'energy.write required to close an inspection');
    if (i.status !== 'submitted') throw new ApiError('conflict', 'submit the inspection before closing it');
    await deps.db.tx({ tenantIds: [i.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'inspections.status', i.id as string, 'submitted'); // and nobody adds a finding from here on
      const open = num((await q.query<Row>(`SELECT count(*) n FROM inspection_findings WHERE inspection_id=$1 AND status IN ('open','work_ordered')`, [i.id])).rows[0]!.n);
      if (open) throw new ApiError('conflict', `${open} finding(s) still open`);
      await q.query(`UPDATE inspections SET status='closed', closed_at=$2, closed_by=$3 WHERE id=$1`, [i.id, deps.now().toISOString(), p.userId]);
      await audit(q, c, { tenantId: i.tenant_id as string, action: 'inspection.closed', category: 'energy', targetType: 'inspection', targetId: i.id as string });
    });
    return c.json(await inspectionView(p, i.id as string));
  });

  // ── Warranty claims and equipment replacement ───────────────────────────────────────────────
  const ClaimIn = z.object({ deviceId: z.string().max(64), findingId: z.string().max(64).optional(), faultDescription: z.string().trim().min(10).max(2000), manufacturerRef: z.string().max(80).optional() });
  app.post('/v1/warranty-claims', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ClaimIn);
    const d = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM energy_devices WHERE id=$1', [req.deviceId]))).rows[0];
    if (!d || !siteAllowed(p, 'energy.read', d.tenant_id as string, d.energy_site_id as string)) throw notFound('device');
    if (!siteAllowed(p, 'energy.write', d.tenant_id as string, d.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required');
    const id = newId('wcl');
    const now = deps.now().toISOString();
    const drafted = await deps.db.tx({ tenantIds: [d.tenant_id as string], userId: p.userId }, async (q) => {
      // The finding belongs to the same facility (C.11E; it was not looked at, so that a claim could name a finding of another one).
      if (req.findingId && !(await q.query('SELECT 1 FROM inspection_findings WHERE id=$1 AND energy_site_id=$2 AND tenant_id=$3', [req.findingId, d.energy_site_id, d.tenant_id])).rows[0]) throw notFound('finding');
      // The same claim twice is one draft: sent again after a lost answer, or by two people at once (C.11E). Locked, so that both cannot be first.
      await q.query('SELECT 1 FROM energy_devices WHERE id=$1 FOR UPDATE', [d.id]);
      const same = (await q.query<Row>(`SELECT id FROM warranty_claims WHERE device_id=$1 AND status='draft' AND fault_description=$2 AND finding_id IS NOT DISTINCT FROM $3 LIMIT 1`, [d.id, req.faultDescription, req.findingId ?? null])).rows[0];
      if (same) return same.id as string;
      await q.query(`INSERT INTO warranty_claims (id,tenant_id,energy_site_id,device_id,finding_id,fault_description,manufacturer_ref,history,created_by,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)`,
        [id, d.tenant_id, d.energy_site_id, d.id, req.findingId ?? null, req.faultDescription, req.manufacturerRef ?? null, JSON.stringify([{ at: now, status: 'draft', by: p.userId }]), p.userId, now]);
      await audit(q, c, { tenantId: d.tenant_id as string, action: 'warranty.claim.created', category: 'energy', targetType: 'device', targetId: d.id as string, detail: { claim: id } });
      return null;
    });
    return c.json({ id: drafted ?? id, status: 'draft', deviceId: d.id, warrantyUntil: iso(d.warranty_until)?.slice(0, 10) ?? null }, drafted ? 200 : 201);
  });

  app.get('/v1/warranty-claims', async (c) => {
    const p = requireAuth(c);
    const s = await site(p, c.req.query('energySiteId') ?? '');
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM warranty_claims WHERE energy_site_id=$1 ORDER BY created_at DESC', [s.id]))).rows;
    return c.json({ data: rows.map((w) => ({ id: w.id, deviceId: w.device_id, findingId: w.finding_id ?? null, faultDescription: w.fault_description, manufacturerRef: w.manufacturer_ref ?? null, status: w.status, history: w.history, replacementDeviceId: w.replacement_device_id ?? null, updatedAt: iso(w.updated_at) })) });
  });

  const NEXT: Record<string, string[]> = { draft: ['submitted', 'closed'], submitted: ['approved', 'rejected'], approved: ['replaced', 'closed'], rejected: ['closed'], replaced: ['closed'], closed: [] };
  const ClaimUpd = z.object({ status: z.enum(['submitted', 'approved', 'rejected', 'replaced', 'closed']), note: z.string().trim().min(3).max(1000), manufacturerRef: z.string().max(80).optional(),
    replacement: z.object({ manufacturer: z.string().trim().min(2).max(80), model: z.string().trim().min(1).max(80), serial: z.string().trim().min(1).max(80) }).optional() });
  app.post('/v1/warranty-claims/:id/status', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ClaimUpd);
    const w = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT * FROM warranty_claims WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!w || !siteAllowed(p, 'energy.read', w.tenant_id as string, w.energy_site_id as string)) throw notFound('warranty claim');
    if (!siteAllowed(p, 'energy.write', w.tenant_id as string, w.energy_site_id as string)) throw new ApiError('forbidden', 'energy.write required');
    if (!NEXT[w.status as string]!.includes(req.status)) throw new ApiError('conflict', `cannot move a ${w.status} claim to ${req.status}`);
    if (req.status === 'replaced' && !req.replacement) throw new ApiError('unprocessable', 'replacement equipment details required');
    const now = deps.now().toISOString();
    let newDevice: string | null = null;
    await deps.db.tx({ tenantIds: [w.tenant_id as string], userId: p.userId }, async (q) => {
      await stillIs(q, 'warranty_claims.status', w.id as string, w.status); // one claim, one new device
      if (req.status === 'replaced' && req.replacement) {
        const old = (await q.query<Row>(`SELECT d.*, coalesce(e.timezone, 'UTC') AS site_tz FROM energy_devices d JOIN energy_sites e ON e.id=d.energy_site_id WHERE d.id=$1`, [w.device_id])).rows[0]!;
        newDevice = newId('edev').toLowerCase();
        await q.query(`INSERT INTO energy_devices (id,tenant_id,energy_site_id,kind,manufacturer,model,adapter,serial,rated_kw,capacity_kwh) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [newDevice, old.tenant_id, old.energy_site_id, old.kind, req.replacement.manufacturer, req.replacement.model, old.adapter, req.replacement.serial, old.rated_kw ?? null, old.capacity_kwh ?? null]);
        await q.query('UPDATE energy_devices SET decommissioned_on=$2, replaced_by=$3 WHERE id=$1', [old.id, localDate(new Date(now), old.site_tz as string), newDevice]); // the facility's own day: in UTC, an evening in the Caribbean is already tomorrow
      }
      const history = [...((w.history as unknown[]) ?? []), { at: now, status: req.status, by: p.userId, note: req.note }];
      await q.query('UPDATE warranty_claims SET status=$2, history=$3, manufacturer_ref=coalesce($4, manufacturer_ref), replacement_device_id=coalesce($5, replacement_device_id), updated_at=$6 WHERE id=$1',
        [w.id, req.status, JSON.stringify(history), req.manufacturerRef ?? null, newDevice, now]);
      await audit(q, c, { tenantId: w.tenant_id as string, action: `warranty.claim.${req.status}`, category: 'energy', targetType: 'device', targetId: w.device_id as string, detail: { claim: w.id, replacement: newDevice } });
    });
    return c.json({ id: w.id, status: req.status, replacementDeviceId: newDevice });
  });
}
