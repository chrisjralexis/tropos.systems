// Fleet and enterprise management: readiness, assignments, costs, departments,
// budgets and fleet billing statements. Vehicle ids, telemetry, sessions and
// assignments are the same records the Driver app uses.
import { notify } from './driver';
import type { Hono } from 'hono';
import { z } from 'zod';
import { freshness, STALE_AFTER_S, money, type CurrencyCode, type Money, DEFAULT_TIMEZONE } from '@tropos/shared';
import type { Queryable } from '../db/db';
import type { Deps, Env } from './common';
import { partOf, SESSION_CUR, SESSION_PART, sessionTotals, type CostState } from '../services/session-money';
import { audit, body, iso, lockVehicle, num, queryParams, requireAuth, localStart, localEndOfToday, localMonthStart } from './common';
import { ctxFor, ctxWhole, hasPerm, tenantsWith, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { ACTIVE_STATES } from '../services/charging';

type Row = Record<string, unknown>;
const Period = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional() });

export type Readiness = 'READY' | 'CHARGING' | 'WAITING' | 'DATA STALE' | 'ACTION REQUIRED' | 'NO DATA' | 'UNASSIGNED';

/** Readiness from measured SoC, its freshness, the departure requirement and whether it is charging. Calculated value. */
export function readiness(input: { soc: number | null; fresh: 'live' | 'stale' | 'unavailable'; requiredSoc: number | null; departureAt: string | null; charging: boolean; kwhNeeded: number | null; chargeKw: number; now: Date }): { status: Readiness; reason: string } {
  if (input.fresh === 'unavailable' || input.soc == null) return { status: 'NO DATA', reason: 'No consented telemetry for this vehicle — readiness cannot be calculated.' };
  if (input.fresh === 'stale') return { status: 'DATA STALE', reason: 'Last reading is old; do not dispatch on this figure.' };
  if (input.requiredSoc == null || !input.departureAt) return { status: input.charging ? 'CHARGING' : 'UNASSIGNED', reason: 'No departure requirement set.' };
  if (input.soc >= input.requiredSoc) return { status: 'READY', reason: `At ${input.soc}% against ${input.requiredSoc}% required.` };
  const hours = (Date.parse(input.departureAt) - input.now.getTime()) / 3_600_000;
  const need = input.kwhNeeded ?? 0;
  const achievable = hours > 0 ? hours * input.chargeKw : 0;
  if (input.charging) return achievable >= need ? { status: 'CHARGING', reason: `Needs ${need.toFixed(1)} kWh; on track before departure.` } : { status: 'ACTION REQUIRED', reason: `Needs ${need.toFixed(1)} kWh but only ${achievable.toFixed(1)} kWh is possible before departure.` };
  return achievable >= need ? { status: 'WAITING', reason: `Not plugged in; ${need.toFixed(1)} kWh still achievable before departure.` } : { status: 'ACTION REQUIRED', reason: `Not charging and ${need.toFixed(1)} kWh is needed before departure.` };
}

/** Fleet vehicles with consented telemetry freshness, assignment and live charging (no audit side effect). */
export async function loadFleet(deps: Deps, p: Principal) {
  const now = deps.now();
  const rows = await deps.db.tx(ctxFor(p, 'vehicles.read'), async (q) => ({
    v: (await q.query<Row>(`SELECT v.*, d.name AS department FROM vehicles v LEFT JOIN departments d ON d.id=v.department_id WHERE v.owner_user_id IS NULL AND v.archived_at IS NULL ORDER BY v.id` /* FLT-01: archived vehicles are not in the active fleet */)).rows,
    a: (await q.query<Row>(`SELECT a.*, a.user_id FROM vehicle_assignments a WHERE a.valid_to IS NULL`)).rows,
    t: (await q.query<Row>(`SELECT DISTINCT ON (t.vehicle_id) t.* FROM vehicle_telemetry t JOIN consents k ON k.id=t.consent_id AND k.revoked_at IS NULL ORDER BY t.vehicle_id, t.observed_at DESC`)).rows,
    s: (await q.query<Row>(`SELECT s.vehicle_id, s.state, s.site_id, s.connector_no, c.ocpp_id, s.last_power_w FROM charging_sessions s JOIN chargers c ON c.id=s.charger_id WHERE s.state = ANY($1) AND s.vehicle_id IS NOT NULL`, [ACTIVE_STATES])).rows,
  }));
  // B80: an assignment is not ended when its driver can no longer drive for the organisation (the account may be back tomorrow, and the record is
  // history); the vehicle asks for a person instead, whatever its battery says.
  const users = new Map((await deps.db.sys((q) => q.query<Row>(`SELECT u.id, u.display_name, u.disabled_at, u.erased_at,
    ARRAY(SELECT m.tenant_id FROM memberships m WHERE m.user_id=u.id AND m.role='fleet_driver') AS drives FROM users u WHERE u.id = ANY($1)`, [rows.a.map((a) => a.user_id)]))).rows.map((u) => [u.id, u]));
  const data = rows.v.map((v) => {
    const a = rows.a.find((x) => x.vehicle_id === v.id);
    const t = rows.t.find((x) => x.vehicle_id === v.id);
    const s = rows.s.find((x) => x.vehicle_id === v.id);
    const observedAt = iso(t?.observed_at);
    const fr = t ? freshness(observedAt, STALE_AFTER_S.vehicleSoc, now) : 'unavailable';
    const soc = t?.soc_pct == null ? null : num(t.soc_pct);
    const req = a?.required_soc_pct == null ? null : num(a.required_soc_pct);
    const kwhNeeded = soc != null && req != null ? Math.max(0, ((req - soc) / 100) * num(v.battery_kwh)) : null;
    const driver = a ? users.get(a.user_id) : undefined, canDrive = !!driver && !driver.disabled_at && !driver.erased_at && (driver.drives as string[]).includes(v.tenant_id as string);
    const r = a && !canDrive ? { status: 'ACTION REQUIRED' as const, reason: 'The assigned driver’s account is deactivated or no longer has the role of fleet driver. Assign another driver.' } : readiness({ soc, fresh: fr, requiredSoc: req, departureAt: iso(a?.departure_at), charging: Boolean(s), kwhNeeded, chargeKw: s?.last_power_w ? num(s.last_power_w) / 1000 : 7.2, now });
    return {
      id: v.id, tenantId: v.tenant_id, make: v.make, model: v.model, plate: v.plate, depot: v.depot, department: v.department ?? null, batteryKwh: num(v.battery_kwh), inlet: v.inlet,
      soc: { value: soc, unit: '%', source: 'reported', quality: !t ? 'missing' : (t.provider as string).startsWith('sim.') ? 'simulated' : 'good', observedAt, receivedAt: iso(t?.received_at), provider: (t?.provider as string) ?? 'none' },
      freshness: fr, telematics: v.telematics,
      assignment: a ? { userId: a.user_id, driver: (driver?.display_name as string | undefined) ?? 'Unknown', driverActive: canDrive, departureAt: iso(a.departure_at), requiredSocPct: req, note: a.note ?? null } : null,
      charging: s ? { state: s.state, siteId: s.site_id, charger: s.ocpp_id, connectorNo: num(s.connector_no), powerKw: s.last_power_w == null ? null : num(s.last_power_w) / 1000 } : null,
      readiness: r.status, reason: r.reason, kwhNeeded,
    };
  });
  return data;
}

export function registerFleet(app: Hono<Env>, deps: Deps) {
  app.get('/v1/fleet/readiness', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'vehicles.read required');
    const data = await loadFleet(deps, p);
    await deps.db.sys((q) => audit(q, c, { tenantId: p.memberships.find((m) => m.role === 'fleet_manager' || m.role === 'platform_admin')?.tenantId ?? null, action: 'fleet.telemetry.viewed', category: 'data_access', detail: { vehicles: data.length } }));
    return c.json({ data, generatedAt: deps.now().toISOString(), methodology: 'readiness = measured SoC vs required SoC; achievable kWh = hours to departure × charging power (7.2 kW default when not charging). Calculated.' });
  });

  /**
   * B80: who can be given a vehicle: a fleet driver of the vehicle's organisation, with an active account, in an active organisation. Asked
   * inside the transaction that assigns, and both rows are held until it ends: a deactivation or a withdrawn role that comes at the same moment
   * is either seen here or waits until the assignment exists, where `loadFleet` marks it.
   */
  async function mustDrive(q: Queryable, userId: string, tenantId: string): Promise<void> {
    const u = (await q.query<Row>(`SELECT u.disabled_at, u.erased_at, t.status FROM memberships m JOIN users u ON u.id=m.user_id JOIN tenants t ON t.id=m.tenant_id
      WHERE m.user_id=$1 AND m.tenant_id=$2 AND m.role='fleet_driver' FOR SHARE OF u, m`, [userId, tenantId])).rows[0];
    if (!u) throw new ApiError('unprocessable', 'user is not a fleet driver in this organisation', { reason: 'not_a_driver' });
    if (u.disabled_at || u.erased_at) throw new ApiError('unprocessable', 'this driver’s account is deactivated: choose another driver, or ask an administrator to reactivate the account', { reason: 'driver_inactive' });
    if (u.status !== 'active') throw new ApiError('unprocessable', 'this organisation is not active', { reason: 'organisation_inactive' });
  }

  const Assign = z.object({ vehicleId: z.string().regex(/^veh_[a-z0-9_]+$/), userId: z.string().regex(/^usr_[a-z0-9_]+$/), departureAt: z.iso.datetime().optional(), requiredSocPct: z.number().min(10).max(100).optional(), note: z.string().max(200).optional() });
  app.post('/v1/fleet/assignments', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Assign);
    const v = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id, plate FROM vehicles WHERE id=$1 AND owner_user_id IS NULL AND archived_at IS NULL' /* FLT-01: no new assignment to an archived vehicle */, [req.vehicleId]))).rows[0];
    if (!v || !hasPerm(p, 'vehicles.write', v.tenant_id as string)) throw notFound('vehicle');
    const now = deps.now().toISOString();
    await deps.db.sys(async (q) => { // the driver's account and membership are read and held here, which a request-scoped role cannot do
      // SAFE-02: an archive may have committed since the check above; under the vehicle lock (shared with archive and
      // charging start) the vehicle must still be active.
      await lockVehicle(q, v.id as string);
      if ((await q.query<Row>('SELECT archived_at FROM vehicles WHERE id=$1', [v.id])).rows[0]?.archived_at) throw notFound('vehicle');
      await mustDrive(q, req.userId, v.tenant_id as string);
      await q.query(`UPDATE vehicle_assignments SET valid_to=$2 WHERE vehicle_id=$1 AND valid_to IS NULL`, [v.id, now]);
      await q.query(`INSERT INTO vehicle_assignments (vehicle_id,user_id,tenant_id,valid_from,departure_at,required_soc_pct,note,assigned_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [v.id, req.userId, v.tenant_id, now, req.departureAt ?? null, req.requiredSocPct ?? null, req.note ?? null, p.userId]);
      await audit(q, c, { tenantId: v.tenant_id as string, action: 'fleet.vehicle.assigned', category: 'config', targetType: 'vehicle', targetId: v.id as string, detail: { driver: req.userId, departureAt: req.departureAt ?? null, requiredSocPct: req.requiredSocPct ?? null } });
    });
      await notify(deps, { userId: req.userId, tenantId: v.tenant_id as string, kind: 'fleet', title: `${v.plate} assigned to you`,
      body: `${req.departureAt ? 'Departure ' + new Date(req.departureAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: DEFAULT_TIMEZONE }) : 'No departure set'}${req.requiredSocPct != null ? ` · charge to ${req.requiredSocPct}%` : ''}`, refType: 'vehicle', refId: v.id as string });
    return c.json({ vehicleId: v.id, userId: req.userId, departureAt: req.departureAt ?? null, requiredSocPct: req.requiredSocPct ?? null }, 201);
  });

  app.post('/v1/fleet/assignments/:vehicleId/end', async (c) => {
    const p = requireAuth(c);
    const v = (await deps.db.sys((q) => q.query<Row>('SELECT id, tenant_id FROM vehicles WHERE id=$1', [c.req.param('vehicleId')]))).rows[0];
    if (!v || !hasPerm(p, 'vehicles.write', v.tenant_id as string)) throw notFound('vehicle');
    await deps.db.tx({ tenantIds: [v.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query(`UPDATE vehicle_assignments SET valid_to=$2 WHERE vehicle_id=$1 AND valid_to IS NULL`, [v.id, deps.now().toISOString()]);
      await audit(q, c, { tenantId: v.tenant_id as string, action: 'fleet.vehicle.unassigned', category: 'config', targetType: 'vehicle', targetId: v.id as string });
    });
    return c.json({ vehicleId: v.id, ended: true });
  });

  app.get('/v1/fleet/drivers', async (c) => {
    const p = requireAuth(c);
    const t = tenantsWith(p, 'vehicles.write');
    if (t !== '*' && !t.length) throw new ApiError('forbidden', 'vehicles.write required');
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT m.tenant_id, u.id, u.display_name FROM memberships m JOIN users u ON u.id=m.user_id JOIN tenants t ON t.id=m.tenant_id WHERE m.role='fleet_driver' AND u.disabled_at IS NULL AND u.erased_at IS NULL AND t.status='active' AND ($1 OR m.tenant_id = ANY($2)) ORDER BY u.display_name`, [t === '*', t === '*' ? [] : t]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, displayName: r.display_name, tenantId: r.tenant_id })) });
  });

  // Fleet energy & cost per vehicle (payer view): sessions paid by the fleet organisation. What is not known is null and
  // `costState` says why; the known part has a name of its own (services/session-money.ts).
  app.get('/v1/fleet/costs', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'vehicles.read required');
    const per = queryParams(c, Period);
    const to = per.to ? localStart(per.to) : localEndOfToday(deps.now()) // default: through the end of today (local);
    const from = per.from ? localStart(per.from) : new Date(to.getTime() - 30 * 86_400_000);
    const rows = (await deps.db.tx(ctxFor(p, 'vehicles.read'), (q) => q.query<Row>(
      `SELECT v.id, v.plate, v.model, v.km_per_kwh, d.name AS department, (SELECT t.currency FROM tenants t WHERE t.id=v.tenant_id) AS tcur, ${SESSION_PART}
       FROM vehicles v LEFT JOIN departments d ON d.id=v.department_id
       LEFT JOIN charging_sessions s ON s.vehicle_id=v.id AND s.state='completed' AND s.ended_at >= $1 AND s.ended_at < $2
       -- FLT-01: vehicles archived before the period are not listed; one archived during it keeps its sessions in the totals.
       WHERE v.owner_user_id IS NULL AND (v.archived_at IS NULL OR v.archived_at >= $1) GROUP BY v.id, v.plate, v.model, v.km_per_kwh, d.name, ${SESSION_CUR} ORDER BY v.id`, [from.toISOString(), to.toISOString()]))).rows;
    // Kilometres are estimated from the energy and the vehicle's efficiency, so both have to be known.
    const perKm = (cost: Money | null, km: number | null) => (cost && km ? money(Math.round(cost.amountMinor / km), cost.currency) : null);
    const vehicles = [...new Set(rows.map((r) => r.id))].map((id) => {
      const mine = rows.filter((r) => r.id === id), r = mine[0]!, { completeWh, ...sum } = sessionTotals(mine.map(partOf), r.tcur as string);
      const km = !sum.sessions ? 0 : completeWh == null || r.km_per_kwh == null ? null : (completeWh / 1000) * num(r.km_per_kwh);
      return { km, row: { vehicleId: r.id, plate: r.plate, model: r.model, department: r.department ?? null, ...sum, estKm: km == null ? null : Math.round(km), costPerKm: perKm(sum.cost, km) } };
    });
    const owners = [...new Set(rows.map((r) => r.tcur as string))], { completeWh: _w, ...all } = sessionTotals(rows.map(partOf), owners.length === 1 ? owners[0]! : null);
    const km = vehicles.some((v) => v.km == null) ? null : vehicles.reduce((a, v) => a + v.km!, 0);
    return c.json({ period: { from: from.toISOString(), to: to.toISOString() }, data: vehicles.map((v) => v.row), totals: { ...all, estKm: km == null ? null : Math.round(km), costPerKm: perKm(all.cost, km) },
      methodology: 'Energy from meter delta; cost from priced sessions (a price of 0 is a price); km estimated from vehicle efficiency (estimated). A total that lacks the price or the reading of a session is null; the known part stands in knownCost and knownEnergyKwh.' });
  });

  // Departments: budget vs spend (spend attributed through the vehicle's department).
  app.get('/v1/departments', async (c) => {
    const p = requireAuth(c);
    const whole = ctxWhole(p, 'reports.tenant'); // a department and a statement belong to no site
    if (!whole.tenantIds.length) throw new ApiError('forbidden', 'reports.tenant required for the whole organisation');
    const per = queryParams(c, Period);
    const to = per.to ? localStart(per.to) : localEndOfToday(deps.now()) // default: through the end of today (local);
    const from = per.from ? localStart(per.from) : localMonthStart(to, undefined, true);
    const { ds, ss } = await deps.db.tx(whole, async (q) => ({
      ds: (await q.query<Row>(`SELECT d.*, (SELECT count(*) FROM vehicles v WHERE v.department_id=d.id AND v.archived_at IS NULL) AS vehicles FROM departments d ORDER BY d.name`)).rows,
      ss: (await q.query<Row>(`SELECT v.department_id, ${SESSION_PART} FROM charging_sessions s JOIN vehicles v ON v.id=s.vehicle_id
        WHERE v.department_id IS NOT NULL AND s.state='completed' AND s.ended_at >= $1 AND s.ended_at < $2 GROUP BY v.department_id, ${SESSION_CUR}`, [from.toISOString(), to.toISOString()])).rows,
    }));
    return c.json({ period: { from: from.toISOString(), to: to.toISOString() }, data: ds.map((d) => {
      const budget = num(d.budget_minor), parts = ss.filter((s) => s.department_id === d.id).map(partOf), sum = sessionTotals(parts, d.currency as string);
      // The budget is in the department's currency; a session in another one is counted and makes the spend incomplete.
      const other = parts.filter((x) => x.cur != null && x.cur !== d.currency).reduce((a, x) => a + x.n, 0), known = parts.find((x) => x.cur === d.currency)?.gross ?? 0;
      const spendState: CostState = other ? 'mixed_currency' : sum.costState, whole = spendState === 'complete' || spendState === 'no_sessions';
      return { id: d.id, tenantId: d.tenant_id, name: d.name, vehicles: num(d.vehicles), budget: money(budget, d.currency as CurrencyCode),
        sessions: sum.sessions, pricedSessions: sum.pricedSessions, freeSessions: sum.freeSessions, unpricedSessions: sum.unpricedSessions, otherCurrencySessions: other, sessionsWithoutEnergy: sum.sessionsWithoutEnergy,
        spend: whole ? money(known, d.currency as CurrencyCode) : null, knownSpend: sum.sessions && sum.pricedSessions === other ? null : money(known, d.currency as CurrencyCode), spendState, amounts: sum.amounts,
        energyKwh: sum.energyKwh, knownEnergyKwh: sum.knownEnergyKwh,
        // What is known can already be over the budget; that it is within the budget is only known when nothing is missing.
        usedPct: budget > 0 && whole ? Math.round((known / budget) * 1000) / 10 : null, overBudget: budget > 0 && known > budget ? true : whole || budget <= 0 ? false : null };
    }) });
  });

  const Budget = z.object({ budgetMinor: z.number().int().min(0).max(100_000_000), reason: z.string().trim().min(3).max(200) });
  app.post('/v1/departments/:id/budget', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Budget);
    const d = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM departments WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!d || !hasPerm(p, 'users.manage', d.tenant_id as string)) throw notFound('department');
    await deps.db.tx({ tenantIds: [d.tenant_id as string], userId: p.userId }, async (q) => {
      await q.query('UPDATE departments SET budget_minor=$2 WHERE id=$1', [d.id, req.budgetMinor]);
      await audit(q, c, { tenantId: d.tenant_id as string, action: 'department.budget.changed', category: 'money', targetType: 'department', targetId: d.id as string, detail: { from: num(d.budget_minor), to: req.budgetMinor, reason: req.reason } });
    });
    return c.json({ id: d.id, budget: money(req.budgetMinor, d.currency as CurrencyCode) });
  });

  // Enterprise billing record: fleet-account sessions grouped by month and department (statement, not a tax invoice).
  app.get('/v1/billing/statements', async (c) => {
    const p = requireAuth(c);
    const whole = ctxWhole(p, 'reports.tenant'); // a department and a statement belong to no site
    if (!whole.tenantIds.length) throw new ApiError('forbidden', 'reports.tenant required for the whole organisation');
    const rows = (await deps.db.tx(whole, (q) => q.query<Row>(
      `SELECT to_char(date_trunc('month', s.ended_at AT TIME ZONE coalesce((SELECT tr.timezone FROM tenants tn JOIN territories tr ON tr.code=tn.territory WHERE tn.id=s.driver_tenant_id),'UTC')),'YYYY-MM') AS month,
         coalesce(d.name,'Unallocated') AS department, s.tenant_id AS operator, ${SESSION_PART}, sum(s.net_minor) AS net, sum(s.tax_minor) AS tax
       FROM charging_sessions s LEFT JOIN vehicles v ON v.id=s.vehicle_id LEFT JOIN departments d ON d.id=v.department_id
       WHERE s.state='completed' AND s.payment_method='fleet_account' AND tropos_visible(s.driver_tenant_id)
       GROUP BY 1,2,3,4 ORDER BY 1 DESC, 2`))).rows;
    // Sessions without a price have a line of their own, without an amount, and the other lines of that month and department say so.
    const same = (a: Row, b: Row) => a.month === b.month && a.department === b.department && a.operator === b.operator;
    return c.json({ data: rows.map((r) => {
      const { completeWh: _w, ...sum } = sessionTotals([partOf(r)], null), amount = (v: unknown) => (r.cur == null ? null : money(num(v), r.cur as CurrencyCode));
      const unpriced = rows.filter((x) => x.cur == null && same(x, r)).reduce((a, x) => a + num(x.n), 0);
      return { month: r.month, department: r.department, operatorTenantId: r.operator, sessions: sum.sessions, energyKwh: sum.energyKwh, knownEnergyKwh: sum.knownEnergyKwh, sessionsWithoutEnergy: sum.sessionsWithoutEnergy,
        freeSessions: sum.freeSessions, gross: amount(r.gross), net: amount(r.net), tax: amount(r.tax), costState: r.cur == null ? 'unavailable' : unpriced ? 'partial' : 'complete', unpricedSessions: unpriced };
    }), note: 'Statement of fleet-account charging. Not a tax invoice; invoicing rules to be confirmed with an accountant.' });
  });
}
