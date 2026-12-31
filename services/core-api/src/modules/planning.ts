// Backends for the six Operations screens that were design samples:
//   fleet charging schedule (advisory), depots & capacity, roles & data-access matrix,
//   decarbonisation report with workings, grid impact (charging load profile).
// Nothing here controls equipment: plans are advisory records a person acts on.
// Utility-side data (system load, feeder headroom) is NOT available to Tropos and is returned as null.
import type { Hono } from 'hono';
import { localDate, DEFAULT_TIMEZONE, csvCell } from '@tropos/shared';
import { z } from 'zod';
import { avoidedTransportKg, factorNote, localHour as zoneHour, MIN_AGGREGATE_GROUP, permissionsFor, ROLES, type Role } from '@tropos/shared';
import { inService, usable } from '../services/energy-basis';
import { dataBasis, reportBasis, sourceOf, suppressGroups, territoryFactor, territoryScope } from '../services/aggregate';
import type { Deps, Env } from './common';
import { cut, audit, body, iso, newId, num, queryParams, requireAuth, localStart, localEndOfToday, REPORT_ZONE } from './common';
import { ctxFor, hasPerm, tenantsWith } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { loadFleet } from './fleet';

type Row = Record<string, unknown>;
const ICE_L_PER_100KM = 8.1; // VERIFY with ministry before publication
const EV_KM_PER_KWH = 6.1;   // estimated fleet average
const PEAK = { from: 17, to: 21 }; // local evening peak (AST) — utility to confirm
const CHARGE_EFF = 0.9;
const DEFAULT_KW = 7.2; // assumed when the depot charger power is unknown
/** Fleet planning hour (the evening peak is defined for the GD pilot; per-fleet zones are a Phase 6 item). */
const localHour = (d: Date, tz = DEFAULT_TIMEZONE) => zoneHour(d.getTime(), tz);


/** Advisory plan: charge as late as possible to meet the departure, avoiding the evening peak when that still fits. */
export function planCharge(input: { now: Date; departureAt: Date; kwhNeeded: number; kw: number }): { start: Date; end: Date; fits: boolean; avoidsPeak: boolean } {
  const hours = input.kwhNeeded / CHARGE_EFF / input.kw;
  const ms = hours * 3_600_000;
  const latestStart = new Date(input.departureAt.getTime() - ms - 30 * 60_000); // 30-min buffer
  if (latestStart.getTime() < input.now.getTime()) {
    const end = new Date(input.now.getTime() + ms);
    return { start: input.now, end, fits: end.getTime() <= input.departureAt.getTime(), avoidsPeak: false };
  }
  // Prefer starting after the evening peak if it still finishes before the deadline.
  let start = new Date(Math.max(input.now.getTime(), latestStart.getTime() - 6 * 3_600_000));
  for (let t = start.getTime(); t <= latestStart.getTime(); t += 15 * 60_000) {
    const s = new Date(t), e = new Date(t + ms);
    let peak = false;
    for (let x = t; x < e.getTime(); x += 15 * 60_000) { const h = localHour(new Date(x)); if (h >= PEAK.from && h < PEAK.to) { peak = true; break; } }
    if (!peak) { start = s; return { start, end: e, fits: true, avoidsPeak: true }; }
  }
  return { start: latestStart, end: new Date(latestStart.getTime() + ms), fits: true, avoidsPeak: false };
}

const CATEGORIES: { key: string; label: string; note: string; full: (p: Set<string>) => boolean; partial: (p: Set<string>) => boolean }[] = [
  { key: 'telemetry', label: 'Battery and charging status', note: 'Consented vehicle telemetry', full: (p) => p.has('telemetry.vehicle.read'), partial: (p) => p.has('vehicles.read_own') },
  { key: 'schedule', label: 'Vehicle readiness and schedule', note: 'Departure and required charge', full: (p) => p.has('fleet.schedule'), partial: (p) => p.has('vehicles.read') || p.has('vehicles.read_own') },
  { key: 'cost', label: 'Charging cost and energy', note: 'By vehicle, department and depot', full: (p) => p.has('reports.tenant') && p.has('sessions.read'), partial: (p) => p.has('sessions.read_own') },
  { key: 'billing', label: 'Invoices and billing', note: 'Organisation level', full: (p) => p.has('reports.tenant') && p.has('users.manage'), partial: (p) => p.has('reports.tenant') },
  { key: 'location', label: 'Vehicle location', note: 'Only with a separate location consent', full: () => false, partial: (p) => p.has('telemetry.vehicle.read') },
  { key: 'assignment', label: 'Driver assignment', note: 'Who is driving what', full: (p) => p.has('vehicles.write'), partial: (p) => p.has('vehicles.read') || p.has('vehicles.read_own') },
  { key: 'users', label: 'Users and roles', note: 'Invitations, memberships', full: (p) => p.has('users.manage'), partial: () => false },
  { key: 'audit', label: 'Audit log', note: 'Own organisation', full: (p) => p.has('audit.read'), partial: () => false },
];

export function registerPlanning(app: Hono<Env>, deps: Deps) {
  const fleetTenant = (p: { memberships: { tenantId: string; role: string }[] }) => p.memberships.find((m) => m.role === 'fleet_manager' || m.role === 'org_admin' || m.role === 'platform_admin')?.tenantId ?? null;

  // ── Fleet charging schedule (advisory) ──
  type ScheduleRow = { vehicleId: string; plate: string; model: string; depot: string | null; departureAt: string | null; requiredSocPct: number | null; socPct: number | null;
    freshness: string; chargerKw: number; kwSource: string; accepted: boolean; status: string; reason: string; start: string | null; end: string | null; kwhNeeded: number | null;
    batteryKwh: number; driverUserId: string | null };
  const METHODOLOGY = `kWh needed = (required − current SoC) × battery; hours = kWh ÷ ${CHARGE_EFF} ÷ charger kW; latest start = departure − hours − 30 min; prefer a window outside the evening peak. Calculated; a person starts charging.`;
  /** The advisory schedule for the caller's fleet, calculated now. Shared by the schedule view and saved plans. */
  async function computeSchedule(p: Parameters<typeof loadFleet>[1]): Promise<ScheduleRow[]> {
    const now = deps.now();
    const fleet = await loadFleet(deps, p);
    const depots = (await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(`SELECT d.*, (SELECT max(k.power_kw) FROM chargers ch JOIN connectors k ON k.charger_id=ch.id WHERE ch.site_id=d.site_id) AS max_kw FROM depots d`))).rows;
    const accepted = (await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(`SELECT DISTINCT ON (vehicle_id) * FROM charging_plans WHERE window_end > $1 ORDER BY vehicle_id, created_at DESC`, [now.toISOString()]))).rows;
    return fleet.filter((v) => v.assignment?.departureAt).map((v) => {
      const dep = depots.find((d) => d.name === v.depot);
      const kw = dep?.max_kw != null ? Math.min(num(dep.max_kw), v.inlet === 'Type 2' ? 22 : num(dep.max_kw)) : DEFAULT_KW;
      const base = { vehicleId: v.id, plate: v.plate, model: v.model, depot: v.depot, departureAt: v.assignment!.departureAt, requiredSocPct: v.assignment!.requiredSocPct, socPct: v.soc.value, freshness: v.freshness,
        chargerKw: kw, kwSource: dep?.max_kw != null ? 'depot charger (reported)' : `assumed ${DEFAULT_KW} kW — depot charger power not recorded`, accepted: accepted.some((a) => a.vehicle_id === v.id),
        batteryKwh: v.batteryKwh, driverUserId: (v.assignment as { userId?: string | null } | null)?.userId ?? null };
      if (v.soc.value == null || v.assignment!.requiredSocPct == null) return { ...base, status: 'NO DATA', reason: v.soc.value == null ? 'No battery reading — cannot plan without telemetry (never guessed).' : 'No required charge set.', start: null, end: null, kwhNeeded: null };
      const kwhNeeded = Math.max(0, ((v.assignment!.requiredSocPct - v.soc.value) / 100) * v.batteryKwh);
      if (kwhNeeded === 0) return { ...base, status: 'READY', reason: 'Already at or above the required charge.', start: null, end: null, kwhNeeded: 0 };
      const plan = planCharge({ now, departureAt: new Date(v.assignment!.departureAt!), kwhNeeded, kw });
      return { ...base, kwhNeeded: Math.round(kwhNeeded * 10) / 10, start: plan.start.toISOString(), end: plan.end.toISOString(),
        status: !plan.fits ? 'WILL MISS' : v.freshness === 'stale' ? 'PLAN ON STALE DATA' : plan.avoidsPeak ? 'OFF-PEAK' : 'PEAK REQUIRED',
        reason: !plan.fits ? 'Not enough time at this charging power to reach the required charge.' : plan.avoidsPeak ? `Avoids the ${PEAK.from}:00–${PEAK.to}:00 evening peak.` : 'Must overlap the evening peak to meet the departure.' };
    }) as ScheduleRow[];
  }
  app.get('/v1/fleet/schedule', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'fleet.schedule') && !hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'fleet.schedule required');
    const rows = (await computeSchedule(p)).map(({ batteryKwh: _b, driverUserId: _d, ...r }) => r);
    return c.json({ mode: 'advisory', controlEnabled: false, generatedAt: deps.now().toISOString(), peakWindowLocal: `${PEAK.from}:00–${PEAK.to}:00`, methodology: METHODOLOGY, data: rows });
  });

  const Accept = z.object({ vehicleIds: z.array(z.string().regex(/^veh_[a-z0-9_]+$/)).min(1).max(200) });
  app.post('/v1/fleet/schedule/accept', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'fleet.schedule')) throw new ApiError('forbidden', 'fleet.schedule required');
    const req = await body(c, Accept);
    const r = await computeSchedule(p);
    const plans = r.filter((x) => req.vehicleIds.includes(x.vehicleId) && x.start && x.end);
    if (!plans.length) throw new ApiError('unprocessable', 'none of these vehicles has a plan to accept');
    const t = fleetTenant(p);
    await deps.db.tx(ctxFor(p, 'fleet.schedule'), async (q) => {
      for (const x of plans) {
        const v = (await q.query<Row>('SELECT tenant_id FROM vehicles WHERE id=$1', [x.vehicleId])).rows[0];
        if (!v) throw notFound('vehicle');
        await q.query(`INSERT INTO charging_plans (id,tenant_id,vehicle_id,window_start,window_end,planned_kw,energy_kwh,basis,created_by,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [newId('plan'), v.tenant_id, x.vehicleId, x.start, x.end, x.chargerKw, x.kwhNeeded ?? 0, `${x.status}: ${x.reason}`, p.userId, deps.now().toISOString()]);
      }
      await audit(q, c, { tenantId: t, action: 'fleet.schedule.accepted', category: 'config', detail: { vehicles: plans.map((x) => x.vehicleId) } });
    });
    return c.json({ accepted: plans.length, note: 'Advisory plan recorded. Charging is started by drivers or depot staff; Tropos does not control chargers automatically.' }, 201);
  });

  // ── C.9.4.5 (B21): saved, versioned ADVISORY fleet plans ──
  // A plan is a snapshot a person accepts or rejects. It never controls a charger (controls_chargers is fixed false in
  // the schema, and no code reads a plan to send charger commands).
  const PlanCreate = z.object({
    title: z.string().trim().min(1).max(120).optional(),
    vehicleIds: z.array(z.string().regex(/^veh_[A-Za-z0-9_]+$/)).min(1).max(200).optional(),
    priorities: z.record(z.string().regex(/^veh_[A-Za-z0-9_]+$/), z.number().int().min(1).max(5)).optional(),
    note: z.string().max(1000).optional(),
  }).strict();
  const Decision = z.object({ decision: z.enum(['accepted', 'rejected']), note: z.string().max(1000).optional() }).strict();
  const planDto = (r: Row, items?: Row[]) => ({
    id: r.id as string, planGroupId: r.plan_group_id as string, version: num(r.version), previousPlanId: (r.previous_plan_id as string | null) ?? null,
    title: r.title as string, status: r.status as string, note: (r.note as string | null) ?? null,
    methodology: r.methodology as string, peakWindowLocal: r.peak_window_local as string, generatedAt: iso(r.generated_at),
    createdBy: { id: r.created_by as string, name: (r.created_by_name as string | null) ?? null }, createdAt: iso(r.created_at),
    decidedBy: r.decided_by ? { id: r.decided_by as string, name: (r.decided_by_name as string | null) ?? null } : null, decidedAt: iso(r.decided_at), decisionNote: (r.decision_note as string | null) ?? null,
    mode: 'advisory' as const, controlsChargers: false as const,
    ...(items ? { items: items.map((i) => ({
      vehicleId: i.vehicle_id as string, vehicle: i.vehicle_label as string, driverUserId: (i.driver_user_id as string | null) ?? null, depot: (i.depot as string | null) ?? null,
      departureAt: iso(i.departure_at), requiredSocPct: i.required_soc_pct == null ? null : Number(i.required_soc_pct), socPct: i.soc_pct == null ? null : Number(i.soc_pct),
      socFreshness: (i.soc_freshness as string | null) ?? null, batteryKwh: i.battery_kwh == null ? null : Number(i.battery_kwh),
      energyNeededKwh: i.energy_needed_kwh == null ? null : Number(i.energy_needed_kwh), chargerKw: Number(i.charger_kw), kwSource: i.kw_source as string,
      windowStart: iso(i.window_start), windowEnd: iso(i.window_end), advisoryStatus: i.advisory_status as string, reason: i.reason as string, priority: num(i.priority),
    })) } : {}),
  });
  const PLAN_SELECT = `SELECT f.* FROM fleet_plans f`;
  /** Display names of the people who created or decided plans (the request role cannot read users; reviewed sys read of names only). */
  const withNames = async (rows: Row[]): Promise<Row[]> => {
    const ids = [...new Set(rows.flatMap((r) => [r.created_by, r.decided_by]).filter(Boolean))];
    const names = new Map(ids.length ? (await deps.db.sys((q) => q.query<Row>('SELECT id, display_name FROM users WHERE id = ANY($1)', [ids]))).rows.map((u) => [u.id, u.display_name]) : []);
    return rows.map((r) => ({ ...r, created_by_name: names.get(r.created_by) ?? null, decided_by_name: r.decided_by ? names.get(r.decided_by) ?? null : null }));
  };
  const canReadPlans = (p: Parameters<typeof hasPerm>[0]) => hasPerm(p, 'fleet.schedule') || hasPerm(p, 'vehicles.read');

  /** Snapshot the current schedule into a new plan version (inside the caller's transaction). */
  // The schedule is calculated BEFORE the write transaction opens (it reads in its own transactions; nesting them
  // would hold two connections per request).
  async function snapshot(q: Parameters<Parameters<typeof deps.db.tx>[1]>[0], p: Parameters<typeof loadFleet>[1], tenantId: string, input: z.infer<typeof PlanCreate>,
    prev: Row | null, c: Parameters<typeof audit>[1], schedule: ScheduleRow[]) {
    const rows = schedule.filter((r) => !input.vehicleIds || input.vehicleIds.includes(r.vehicleId));
    if (input.vehicleIds) {
      const missing = input.vehicleIds.filter((id) => !rows.some((r) => r.vehicleId === id));
      if (missing.length) throw new ApiError('unprocessable', `no departure is set for ${missing.length} of these vehicles (or they are not in your fleet); set departures on Vehicle readiness first`);
    }
    if (!rows.length) throw new ApiError('unprocessable', 'no vehicle has a departure set; set departures on Vehicle readiness first');
    const id = newId('fpl');
    const group = (prev?.plan_group_id as string | undefined) ?? id;
    const version = prev ? num(prev.version) + 1 : 1;
    const now = deps.now().toISOString();
    if (prev) {
      const sup = await q.query(`UPDATE fleet_plans SET status='superseded' WHERE id=$1 AND status IN ('proposed','accepted') RETURNING id`, [prev.id]);
      if (!sup.rows.length) throw new ApiError('conflict', 'this plan has already been revised, or it was rejected; open its latest version');
    }
    await q.query(`INSERT INTO fleet_plans (id, tenant_id, plan_group_id, version, previous_plan_id, title, status, note, methodology, peak_window_local, generated_at, created_by, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,'proposed',$7,$8,$9,$10,$11,$10)`,
      [id, tenantId, group, version, prev?.id ?? null, input.title ?? (prev?.title as string | undefined) ?? `Advisory charging plan ${now.slice(0, 10)}`, input.note ?? null, METHODOLOGY, `${PEAK.from}:00–${PEAK.to}:00`, now, p.userId]);
    const prevPriorities = new Map<string, number>();
    if (prev) for (const r of (await q.query<Row>('SELECT vehicle_id, priority FROM fleet_plan_items WHERE plan_id=$1', [prev.id])).rows) prevPriorities.set(r.vehicle_id as string, num(r.priority));
    for (const r of rows) {
      const veh = (await q.query<Row>('SELECT tenant_id FROM vehicles WHERE id=$1', [r.vehicleId])).rows[0];
      // A person in several organisations plans one organisation at a time (choose it with x-tropos-tenant).
      if (!veh || veh.tenant_id !== tenantId) { if (input.vehicleIds) throw notFound('vehicle'); continue; }
      await q.query(`INSERT INTO fleet_plan_items (plan_id, tenant_id, vehicle_id, vehicle_label, driver_user_id, depot, departure_at, required_soc_pct, soc_pct, soc_freshness, battery_kwh, energy_needed_kwh,
          charger_kw, kw_source, window_start, window_end, advisory_status, reason, priority) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [id, tenantId, r.vehicleId, `${r.plate} · ${r.model}`, r.driverUserId, r.depot, r.departureAt, r.requiredSocPct, r.socPct, r.freshness, r.batteryKwh, r.kwhNeeded,
          r.chargerKw, r.kwSource, r.start, r.end, r.status, r.reason, input.priorities?.[r.vehicleId] ?? prevPriorities.get(r.vehicleId) ?? 3]);
    }
    await audit(q, c, { tenantId, action: prev ? 'fleet.plan.revised' : 'fleet.plan.created', category: 'config', targetType: 'fleet_plan', targetId: id, detail: { version, vehicles: rows.length, previousPlanId: prev?.id ?? null } });
    return id;
  }
  const loadPlan = async (p: Parameters<typeof ctxFor>[0], id: string) => {
    const got = await deps.db.tx(ctxFor(p, 'vehicles.read'), async (q) => {
      const r = (await q.query<Row>(`${PLAN_SELECT} WHERE f.id=$1`, [id])).rows[0];
      if (!r) return null;
      const items = (await q.query<Row>('SELECT * FROM fleet_plan_items WHERE plan_id=$1 ORDER BY priority, departure_at NULLS LAST, vehicle_id', [id])).rows;
      const history = (await q.query<Row>(`${PLAN_SELECT} WHERE f.plan_group_id=$1 ORDER BY f.version DESC`, [r.plan_group_id])).rows;
      return { r, items, history };
    });
    if (!got) return null;
    const [r, ...history] = await withNames([got.r, ...got.history]);
    return { ...planDto(r!, got.items), history: history.map((h) => planDto(h)) };
  };

  app.get('/v1/fleet/plans', async (c) => {
    const p = requireAuth(c);
    if (!canReadPlans(p)) throw new ApiError('forbidden', 'fleet.schedule or vehicles.read required');
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(
      `${PLAN_SELECT} WHERE f.status IN ('proposed','accepted','rejected') ORDER BY (f.status <> 'proposed'), f.created_at DESC, f.id LIMIT 101`))).rows, 100);
    const counts = (await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(`SELECT plan_id, count(*)::int n FROM fleet_plan_items WHERE plan_id = ANY($1) GROUP BY plan_id`, [rows.map((r) => r.id)]))).rows;
    return c.json({ mode: 'advisory', controlsChargers: false, truncated, data: (await withNames(rows)).map((r) => ({ ...planDto(r), vehicles: num(counts.find((x) => x.plan_id === r.id)?.n) })) });
  });

  app.get('/v1/fleet/plans/:id', async (c) => {
    const p = requireAuth(c);
    if (!canReadPlans(p)) throw new ApiError('forbidden', 'fleet.schedule or vehicles.read required');
    const plan = await loadPlan(p, c.req.param('id'));
    if (!plan) throw notFound('plan');
    return c.json(plan);
  });

  app.post('/v1/fleet/plans', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'fleet.schedule')) throw new ApiError('forbidden', 'fleet.schedule required');
    const input = await body(c, PlanCreate);
    const tenantId = tenantsWith(p, 'fleet.schedule')[0];
    if (!tenantId) throw new ApiError('forbidden', 'fleet.schedule required');
    const schedule = await computeSchedule(p);
    const id = await deps.db.tx(ctxFor(p, 'fleet.schedule'), (q) => snapshot(q, p, tenantId, input, null, c, schedule));
    return c.json(await loadPlan(p, id), 201);
  });

  app.post('/v1/fleet/plans/:id/revise', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'fleet.schedule')) throw new ApiError('forbidden', 'fleet.schedule required');
    const input = await body(c, PlanCreate);
    const schedule = await computeSchedule(p);
    const id = await deps.db.tx(ctxFor(p, 'fleet.schedule'), async (q) => {
      const prev = (await q.query<Row>('SELECT * FROM fleet_plans WHERE id=$1 FOR UPDATE', [c.req.param('id')])).rows[0];
      if (!prev) throw notFound('plan');
      if (!tenantsWith(p, 'fleet.schedule').includes(prev.tenant_id as string)) throw notFound('plan');
      return snapshot(q, p, prev.tenant_id as string, input, prev, c, schedule);
    });
    return c.json(await loadPlan(p, id), 201);
  });

  app.post('/v1/fleet/plans/:id/decision', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'fleet.schedule')) throw new ApiError('forbidden', 'fleet.schedule required');
    const d = await body(c, Decision);
    await deps.db.tx(ctxFor(p, 'fleet.schedule'), async (q) => {
      const cur = (await q.query<Row>('SELECT * FROM fleet_plans WHERE id=$1', [c.req.param('id')])).rows[0];
      if (!cur || !tenantsWith(p, 'fleet.schedule').includes(cur.tenant_id as string)) throw notFound('plan');
      // Conditional update: two people deciding at once cannot both succeed.
      const r = await q.query(`UPDATE fleet_plans SET status=$2, decided_by=$3, decided_at=$4, decision_note=$5 WHERE id=$1 AND status='proposed' RETURNING id`,
        [cur.id, d.decision, p.userId, deps.now().toISOString(), d.note ?? null]);
      if (!r.rows.length) throw new ApiError('conflict', `this plan is ${cur.status}; only a proposed plan can be accepted or rejected`);
      await audit(q, c, { tenantId: cur.tenant_id as string, action: `fleet.plan.${d.decision}`, category: 'config', targetType: 'fleet_plan', targetId: cur.id as string, detail: { version: num(cur.version) } });
    });
    return c.json({ ...(await loadPlan(p, c.req.param('id'))), note: 'Advisory only: accepting a plan does not start, schedule or limit any charger. Drivers or depot staff start charging.' });
  });

  // ── Depots ──
  app.get('/v1/fleet/depots', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'vehicles.read required');
    const fleet = await loadFleet(deps, p);
    const depots = (await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(`SELECT d.*, s.name AS site_name FROM depots d LEFT JOIN sites s ON s.id=d.site_id ORDER BY d.name`))).rows;
    return c.json({ data: depots.map((d) => {
      const vs = fleet.filter((v) => v.depot === d.name);
      // The load of a depot is what charges AT the depot. A vehicle that belongs to it and charges somewhere else is no load here. Which site the depot
      // is has to be recorded; until then the load is not known, which is not the same as none.
      const here = d.site_id ? vs.filter((v) => v.charging?.siteId === d.site_id) : null;
      // One vehicle that charges with an unknown power makes the load unknown: as 0 kW it gave the depot room on its connection that it may not have.
      // Before the energy flows there is no power to report, and the load is 0.
      const mute = here ? here.filter((v) => v.charging?.state === 'charging' && v.charging.powerKw == null).length : 0, loadKw = here && !mute ? Math.round(here.reduce((a, v) => a + (v.charging?.powerKw ?? 0), 0) * 10) / 10 : null;
      const cap = d.capacity_kw == null ? null : num(d.capacity_kw);
      return { id: d.id, name: d.name, siteId: d.site_id ?? null, siteName: d.site_name ?? null, capacityKw: cap, bays: d.bays == null ? null : num(d.bays),
        vehicles: vs.map((v) => ({ id: v.id, plate: v.plate, model: v.model, socPct: v.soc.value, freshness: v.freshness, charging: v.charging, readiness: v.readiness })),
        chargingNow: here && here.length, chargingElsewhere: here && vs.filter((v) => v.charging).length - here.length, loadKw, loadNote: !here ? 'The charging site of this depot is not recorded, so its load is not known.' : mute ? `The charging power of ${mute} vehicle${mute === 1 ? '' : 's'} here is not reported, so the load is not known.` : null,
        headroomKw: cap == null || loadKw == null ? null : Math.round((cap - loadKw) * 10) / 10, capacityNote: cap == null ? 'Connection capacity not recorded — ask the site electrician or utility.' : 'Reported by the fleet manager.' };
    }) });
  });
  const DepotIn = z.object({ capacityKw: z.number().positive().max(10_000).nullable().optional(), bays: z.number().int().min(0).max(500).nullable().optional(), siteId: z.string().max(64).nullable().optional() });
  app.post('/v1/fleet/depots/:id', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'vehicles.write')) throw new ApiError('forbidden', 'vehicles.write required');
    const req = await body(c, DepotIn);
    const r = await deps.db.tx(ctxFor(p, 'vehicles.write'), async (q) => {
      const d = (await q.query<Row>('SELECT * FROM depots WHERE id=$1', [c.req.param('id')])).rows[0];
      if (!d) throw notFound('depot');
      await q.query(`UPDATE depots SET capacity_kw=CASE WHEN $2::boolean THEN $3 ELSE capacity_kw END, bays=CASE WHEN $4::boolean THEN $5 ELSE bays END, site_id=CASE WHEN $6::boolean THEN $7 ELSE site_id END WHERE id=$1`,
        [d.id, req.capacityKw !== undefined, req.capacityKw ?? null, req.bays !== undefined, req.bays ?? null, req.siteId !== undefined, req.siteId ?? null]);
      await audit(q, c, { tenantId: d.tenant_id as string, action: 'fleet.depot.updated', category: 'config', targetType: 'depot', targetId: d.id as string, detail: req });
      return d.id;
    });
    return c.json({ id: r, updated: true });
  });

  // ── Roles & data access (derived from the actual RBAC, not a drawing) ──
  app.get('/v1/access/matrix', async (c) => {
    const p = requireAuth(c);
    const ts = tenantsWith(p, 'users.manage');
    const allowedTenants = ts === '*' ? null : new Set([...(ts as string[]), ...p.memberships.filter((m) => m.role === 'fleet_manager').map((m) => m.tenantId)]);
    if (allowedTenants && allowedTenants.size === 0) throw new ApiError('forbidden', 'organisation administrators and fleet managers only');
    const tenantId = c.req.query('tenantId') ?? [...(allowedTenants ?? new Set(p.memberships.map((m) => m.tenantId)))][0]!;
    if (allowedTenants && !allowedTenants.has(tenantId)) throw notFound('organisation');
    // A platform administrator may ask for any organisation, but one that does not exist has no roles to show (C.10.9: it had some, with 0 people).
    if (!allowedTenants && !(await deps.db.sys((q) => q.query('SELECT 1 FROM tenants WHERE id=$1', [tenantId]))).rows.length) throw notFound('organisation');
    const r = await deps.db.sys(async (q) => ({
      members: (await q.query<Row>(`SELECT role, count(*)::int n FROM memberships WHERE tenant_id=$1 GROUP BY role`, [tenantId])).rows,
      location: (await q.query<Row>(`SELECT count(*)::int n FROM consents WHERE tenant_id=$1 AND revoked_at IS NULL AND 'location' = ANY(scopes)`, [tenantId])).rows[0]!,
      telemetry: (await q.query<Row>(`SELECT count(*)::int n FROM consents WHERE tenant_id=$1 AND revoked_at IS NULL`, [tenantId])).rows[0]!,
      access: (await q.query<Row>(`SELECT occurred_at, actor_role, action, target_type FROM audit_events WHERE tenant_id=$1 AND category='data_access' ORDER BY occurred_at DESC LIMIT 20`, [tenantId])).rows,
    }));
    const roles = ROLES.filter((rr) => r.members.some((m) => m.role === rr) || ['fleet_manager', 'org_admin', 'fleet_driver'].includes(rr)) as Role[];
    return c.json({
      tenantId, roles: roles.map((role) => ({ role, members: num(r.members.find((m) => m.role === role)?.n) })),
      rows: CATEGORIES.map((cat) => ({ key: cat.key, label: cat.label, note: cat.note, cells: roles.map((role) => { const perms = permissionsFor([role]) as Set<string>; return cat.full(perms) ? 'full' : cat.partial(perms) ? 'own_or_aggregate' : 'none'; }) })),
      monitoring: [
        { key: 'telemetry', label: 'Battery, charging and readiness', state: num(r.telemetry.n) > 0 ? 'ON' : 'OFF', note: `${num(r.telemetry.n)} active vehicle consent(s). Each driver can revoke in Tropos Driver.` },
        { key: 'location', label: 'Vehicle location', state: num(r.location.n) > 0 ? 'ON' : 'OFF', note: num(r.location.n) > 0 ? `${num(r.location.n)} consent(s) include location.` : 'No consent includes location. It cannot be collected.' },
        { key: 'behaviour', label: 'Driving-behaviour analytics', state: 'NOT AVAILABLE', note: 'Tropos does not collect driving behaviour.' },
      ],
      recentAccess: r.access.map((a) => ({ at: iso(a.occurred_at), role: a.actor_role, action: a.action, object: a.target_type ?? null })),
      source: 'Derived from the permission model in packages/shared/src/rbac.ts and this organisation’s memberships and consents.',
    });
  });

  // ── Decarbonisation report (aggregate) ──
  const Period = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), format: z.enum(['json', 'csv']).default('json') });
  const emissions = async (from: Date, to: Date, terr: { code: string; name: string; emissionFactorId: string | null }) => {
    const factor = territoryFactor(terr.emissionFactorId); // never another territory's factor
    const b = reportBasis(deps);
    const args = [from.toISOString(), to.toISOString(), terr.code];
    const chWhere = `cs.state='completed' AND cs.ended_at >= $1 AND cs.ended_at < $2 AND s.territory = $3`;
    const ivWhere = `i.interval_start >= $1 AND i.interval_start < $2 AND e.territory = $3`;
    const r = await deps.db.sys(async (q) => ({
      ch: (await q.query<Row>(`SELECT count(*)::int n, count(cs.meter_stop_wh - cs.meter_start_wh)::int metered, sum(cs.meter_stop_wh - cs.meter_start_wh)/1000.0 kwh, bool_or(cs.simulated) sim,
          count(*) FILTER (WHERE cs.simulated)::int nsim FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${chWhere} AND ${b.sessions('cs')}`, args)).rows[0]!,
      solar: (await q.query<Row>(`SELECT count(DISTINCT i.energy_site_id)::int n, sum(${usable('generation_kwh', 'i.')}) kwh, bool_or(i.quality='simulated') sim
          FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE ${ivWhere} AND ${b.intervals('i')} AND ${inService('i', 'e')}`, args)).rows[0]!,
      excluded: b.includeSynthetic ? null : (await q.query<Row>(`SELECT (SELECT count(*) FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id WHERE ${chWhere} AND cs.simulated) sessions,
          (SELECT count(*) FROM energy_intervals i JOIN energy_sites e ON e.id=i.energy_site_id WHERE ${ivWhere} AND i.quality='simulated') intervals`, args)).rows[0]!,
    }));
    const simCh = !!r.ch.sim, simSolar = !!r.solar.sim;
    const kwh = num(r.ch.kwh), sessions = num(r.ch.n);
    const suppressed = sessions < MIN_AGGREGATE_GROUP;
    // Sessions without both meter readings are in no figure. When none has them the energy is not known, and nothing that is worked out from it either.
    const unread = !suppressed && num(r.ch.metered) === 0, withheld = suppressed || unread, energyComplete = suppressed ? null : num(r.ch.metered) === sessions;
    const part = unread ? ' No session of the period has both meter readings.' : energyComplete === false ? ' Some sessions have no meter reading at their start or end; their energy is not in this figure.' : '', of = (source: string) => (unread ? 'unavailable' : source);
    const km = kwh * EV_KM_PER_KWH;
    const litres = (km / 100) * ICE_L_PER_100KM;
    const avoidedT = factor ? avoidedTransportKg(kwh, EV_KM_PER_KWH, ICE_L_PER_100KM, factor) / 1000 : null;
    const solarSuppressed = num(r.solar.n) < MIN_AGGREGATE_GROUP, solarUnread = !solarSuppressed && r.solar.kwh == null;
    const rows = [
      { key: 'energy', label: 'Energy delivered to electric vehicles', value: withheld ? null : Math.round(kwh) / 1000, unit: 'MWh', source: of(sourceOf(simCh, 'measured')), basis: (simCh ? 'Metered at the charge point; includes simulated charging sessions.' : 'Metered at the charge point.') + part },
      { key: 'avoided', label: 'Greenhouse gas emissions avoided', value: withheld || avoidedT == null ? null : Math.round(avoidedT * 10) / 10, unit: 'tonnes CO₂e', source: factor ? of('estimated') : 'unavailable',
        basis: factor ? `Petrol at ${ICE_L_PER_100KM} l/100 km displaced, minus grid emissions at ${factor.gridKgCo2PerKwh} kg/kWh (${factor.id}, status: ${factor.status}). ${factorNote(factor) ?? ''}`.trim() + part : `No emission factor is configured for ${terr.name}; no other territory's factor is substituted.` },
      { key: 'km', label: 'Electric vehicle-kilometres', value: withheld ? null : Math.round(km / 100) / 10, unit: 'thousand km', source: of('estimated'), basis: `Delivered energy × ${EV_KM_PER_KWH} km/kWh (fleet average; odometer data not yet used).${part}` },
      { key: 'litres', label: 'Petrol displaced', value: withheld ? null : Math.round(litres), unit: 'litres', source: of('estimated'), basis: `Kilometres × ${ICE_L_PER_100KM} l/100 km.${part}` },
      { key: 'renewable', label: 'Solar generation on monitored sites', value: solarSuppressed || solarUnread ? null : Math.round(num(r.solar.kwh)) / 1000, unit: 'MWh', source: solarUnread ? 'unavailable' : sourceOf(simSolar, 'reported'), basis: `Monitored REAP client systems (${solarSuppressed ? 'fewer than ' + MIN_AGGREGATE_GROUP + ' sites — suppressed' : num(r.solar.n) + ' sites' + (solarUnread ? ', none with a usable reading of its generation' : '')}).` },
      { key: 'renewable_share', label: 'Share of charging from renewable generation', value: null, unit: '%', source: 'unavailable', basis: 'Needs grid renewable share from the utility and per-site solar/charging metering. Not available.' },
      { key: 'fuel_cost', label: 'Fuel import substitution', value: null, unit: 'EC$', source: 'unavailable', basis: 'Needs the customs-declared landed fuel cost for the period. Not available.' },
    ];
    return { period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }, territory: { code: terr.code, name: terr.name }, scope: `Tropos network data for ${terr.name} only — not national statistics`, sessions: suppressed ? null : sessions, energyComplete, suppressed, rows,
      dataBasis: dataBasis(b, { containsSynthetic: simCh || simSolar, excludedSyntheticSessions: num(r.excluded?.sessions), excludedSyntheticIntervals: num(r.excluded?.intervals), factor }),
      methodology: { emissionFactorId: factor?.id ?? null, factorStatus: factor?.status ?? null, factorNote: factorNote(factor), iceLitresPer100km: ICE_L_PER_100KM, evKmPerKwh: EV_KM_PER_KWH, minimumGroup: MIN_AGGREGATE_GROUP, status: 'Draft methodology — requires ministry sign-off before publication (GOV-01).' } };
  };
  app.get('/v1/reports/emissions', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.aggregate')) throw new ApiError('forbidden', 'reports.aggregate required');
    const q = queryParams(c, Period);
    const to = q.to ? localStart(q.to) : localEndOfToday(deps.now());
    const from = q.from ? localStart(q.from) : localStart(`${localDate(new Date(to.getTime() - 1), REPORT_ZONE).slice(0, 4)}-01-01`);
    if (!(from < to)) throw new ApiError('bad_request', 'from must be before to');
    const r = await emissions(from, to, await territoryScope(deps, p, c.req.query('territory')));
    await deps.db.sys((qq) => audit(qq, c, { tenantId: p.memberships[0]?.tenantId ?? null, action: q.format === 'csv' ? 'report.emissions.exported' : 'report.emissions.viewed', category: 'data_access', detail: r.period }));
    if (q.format === 'csv') {
      const esc = csvCell; // shared formula-safe encoder (Phase 6.6)
      const lines = [['Measure', 'Value', 'Unit', 'Source', 'Method'], ...r.rows.map((x) => [x.label, x.value ?? '—', x.unit, x.source, x.basis]), [], ['Methodology', r.methodology.status], ['Emission factor', r.methodology.emissionFactorId ? `${r.methodology.emissionFactorId} (${r.methodology.factorStatus}). ${r.methodology.factorNote ?? ''}`.trim() : 'not configured'], ['Data basis', r.dataBasis.official ? 'official' : `not official: ${r.dataBasis.reasons.join(' ')}`]];
      c.header('content-type', 'text/csv; charset=utf-8');
      c.header('content-disposition', `attachment; filename="tropos-decarbonisation-${r.period.from}-${r.period.to}.csv"`);
      return c.body(lines.map((l) => l.map(esc).join(',')).join('\n'));
    }
    return c.json(r);
  });

  // ── Grid impact: charging load profile (measured); utility data unavailable ──
  app.get('/v1/reports/grid', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'reports.aggregate')) throw new ApiError('forbidden', 'reports.aggregate required');
    const q = queryParams(c, Period);
    const to = q.to ? localStart(q.to) : localEndOfToday(deps.now());
    const from = q.from ? localStart(q.from) : new Date(to.getTime() - 30 * 86_400_000);
    const terr = await territoryScope(deps, p, c.req.query('territory'));
    const b = reportBasis(deps);
    const gridWhere = `cs.state='completed' AND cs.started_at IS NOT NULL AND cs.ended_at > cs.started_at AND cs.ended_at >= $1 AND cs.started_at < $2 AND s.territory = $3`;
    const all = (await deps.db.sys((qq) => qq.query<Row>(`SELECT cs.started_at, cs.ended_at, (cs.meter_stop_wh - cs.meter_start_wh) wh, cs.simulated FROM charging_sessions cs JOIN sites s ON s.id=cs.site_id
      WHERE ${gridWhere}`, [from.toISOString(), to.toISOString(), terr.code]))).rows;
    const counted = b.includeSynthetic ? all : all.filter((x) => !x.simulated), rows = counted.filter((x) => x.wh != null); // without both readings there is no power: it was drawn as 0 kW
    const simGrid = rows.some((x) => !!x.simulated);
    const days = Math.max(1, (to.getTime() - from.getTime()) / 86_400_000);
    const byHour = new Array(24).fill(0) as number[]; // kWh per local hour over the period
    const sessionsInHour = Array.from({ length: 24 }, () => 0);
    for (const s of rows) {
      const a = new Date(s.started_at as string).getTime(), b = new Date(s.ended_at as string).getTime();
      const kwPer = num(s.wh) / 1000 / ((b - a) / 3_600_000);
      const hit = new Set<number>();
      for (let t = a; t < b; t += 15 * 60_000) { const h = zoneHour(t, terr.timezone); hit.add(h); byHour[h]! += kwPer * (Math.min(15 * 60_000, b - t) / 3_600_000); }
      for (const h of hit) sessionsInHour[h]!++;
    }
    // An hour reflecting fewer than the minimum number of sessions is withheld (with secondary suppression).
    const hourGroups = suppressGroups(sessionsInHour.map((n, hour) => ({ hour, n })));
    const avgKw = byHour.map((kwh) => Math.round((kwh / days) * 10) / 10); // average kW in each hour-of-day
    const total = byHour.reduce((x, y) => x + y, 0);
    const peakKwh = byHour.slice(PEAK.from, PEAK.to).reduce((x, y) => x + y, 0);
    const suppressed = rows.length < MIN_AGGREGATE_GROUP;
    const maxH = avgKw.indexOf(Math.max(...avgKw));
    return c.json({
      period: { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }, sessions: suppressed ? null : counted.length, energyComplete: suppressed ? null : rows.length === counted.length, suppressed,
      territory: { code: terr.code, name: terr.name, timezone: terr.timezone },
      scope: `Tropos charging sessions in ${terr.name} only. This is not grid demand: Tropos has no utility data.`,
      chargingProfileKw: suppressed ? null : avgKw.map((kw, h) => ({ hour: h, avgKw: hourGroups[h]!.suppressed ? null : kw, suppressed: hourGroups[h]!.suppressed })), source: sourceOf(simGrid, 'measured'),
      dataBasis: dataBasis(b, { containsSynthetic: simGrid, excludedSyntheticSessions: all.length - counted.length }),
      chargingPeak: suppressed || hourGroups[maxH]!.suppressed ? null : { hour: maxH, avgKw: avgKw[maxH] }, shareInEveningPeak: suppressed || total === 0 ? null : Math.round((peakKwh / total) * 1000) / 1000,
      systemLoad: null, feeders: null, utilityData: 'unavailable — no feed from the utility (GRENLEC). System peak, coincidence and feeder headroom cannot be calculated.',
      recommendation: { mode: 'advisory', text: `Shift fleet charging out of ${PEAK.from}:00–${PEAK.to}:00 where departures allow (see the fleet charging schedule).` },
    });
  });
}
