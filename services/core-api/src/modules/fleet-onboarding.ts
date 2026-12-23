// Customer fleet vehicle onboarding (Phase C.2.2D, defect C2-WF-01). Before this, a fleet customer could not add a
// vehicle: POST /v1/fleet/vehicles did not exist and QA seeded vehicles with SQL.
//
// Rules, in the order they run:
// - Authorisation: vehicles.write in the vehicle's organisation (fleet managers and organisation administrators).
// - Validation: the same make/model/plate/battery/inlet rules as driver-registered vehicles (shared schema), plus an
//   optional ISO 3779 VIN and a department of the same organisation. Plates are normalised (upper case, single
//   spaces) before the duplicate check.
// - Duplicates: an active vehicle with the same plate in the organisation, or the same VIN anywhere, is refused
//   (also enforced by unique indexes, so concurrent requests cannot both succeed).
// - Licence: each new vehicle counts against the `vehicle` quantity and needs the fleet product (assertWithinLimit,
//   inside the creating transaction under the entitlement lock). Archived vehicles do not count.
// - Audit: every registration, edit, archive and import is audited with who and what.
// - Telemetry: a new vehicle has NO telematics. The response says so; nothing is inferred or simulated.
// CSV import validates every row first and writes all rows or none, in one transaction.
import type { Hono } from 'hono';
import { z } from 'zod';
import { CsvParseError, decimal, readCsvTable, VehicleCreateRequest } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, lockVehicle, newId, requireAuth } from './common';
import { hasPerm, type Principal } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import type { Queryable } from '../db/db';
import { assertWithinLimit, decideEntitlement, REASON_TEXT } from './saas';

type Row = Record<string, unknown>;
const VIN = z.string().trim().toUpperCase().regex(/^[A-HJ-NPR-Z0-9]{17}$/, '17 characters, letters and digits except I, O and Q');
const FleetVehicleIn = VehicleCreateRequest.extend({
  tenantId: z.string().regex(/^ten_[a-z0-9_]+$/),
  vin: VIN.optional(),
  departmentId: z.string().max(64).nullable().optional(),
  depot: z.string().trim().max(60).optional(),
});
const FleetVehiclePatch = VehicleCreateRequest.partial().extend({ vin: VIN.nullable().optional(), departmentId: z.string().max(64).nullable().optional(), depot: z.string().trim().max(60).nullable().optional() });
export const MAX_FLEET_IMPORT_ROWS = 500;
const TELEMATICS_NOTE = 'No telematics connected: battery level, range and odometer are unavailable until a connection with the driver\'s or fleet\'s consent is set up.';
const normPlate = (p: string) => p.trim().replace(/\s+/g, ' ').toUpperCase();

function requireFleetWrite(p: Principal, tenantId: string) {
  if (!hasPerm(p, 'vehicles.write', tenantId)) throw new ApiError('forbidden', 'vehicles.write required for this organisation');
}

/** Duplicate and reference checks shared by single registration, edit and import. Returns problems, never throws. */
async function problems(q: Queryable, tenantId: string, v: { plate?: string; vin?: string | null; departmentId?: string | null }, exceptId?: string): Promise<string[]> {
  const out: string[] = [];
  if (v.plate && (await q.query<Row>(`SELECT 1 FROM vehicles WHERE tenant_id=$1 AND plate=$2 AND archived_at IS NULL AND id <> coalesce($3,'')`, [tenantId, v.plate, exceptId ?? null])).rows[0])
    out.push(`plate ${v.plate} is already registered in this organisation`);
  if (v.vin && (await q.query<Row>(`SELECT 1 FROM vehicles WHERE vin=$1 AND archived_at IS NULL AND id <> coalesce($2,'')`, [v.vin, exceptId ?? null])).rows[0])
    out.push(`VIN ${v.vin} is already registered`);
  if (v.departmentId && !(await q.query<Row>(`SELECT 1 FROM departments WHERE id=$1 AND tenant_id=$2`, [v.departmentId, tenantId])).rows[0])
    out.push('department not found in this organisation');
  return out;
}

async function insertVehicle(deps: Deps, q: Queryable, tenantId: string, v: z.infer<typeof FleetVehicleIn>) {
  await assertWithinLimit(deps, q, tenantId, 'vehicle', { features: ['ops.fleet'] });
  const id = newId('veh').toLowerCase();
  await q.query(`INSERT INTO vehicles (id,tenant_id,make,model,plate,battery_kwh,inlet,km_per_kwh,depot,department_id,vin,telematics) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'none')`,
    [id, tenantId, v.make, v.model, v.plate, v.batteryKwh, v.inlet, v.kmPerKwh ?? null, v.depot ?? null, v.departmentId ?? null, v.vin ?? null]);
  return id;
}

const isUnique = (e: unknown) => /vehicles_active_(plate|vin)|duplicate key/.test(String((e as Error)?.message ?? ''));

export function registerFleetOnboarding(app: Hono<Env>, deps: Deps) {
  app.post('/v1/fleet/vehicles', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, FleetVehicleIn);
    requireFleetWrite(p, req.tenantId);
    const v = { ...req, plate: normPlate(req.plate) };
    let id = '';
    try {
      await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
        const bad = await problems(q, req.tenantId, v);
        if (bad.length) throw new ApiError('conflict', bad.join('; '));
        id = await insertVehicle(deps, q, req.tenantId, v);
        await audit(q, c, { tenantId: req.tenantId, action: 'fleet.vehicle.registered', category: 'config', targetType: 'vehicle', targetId: id, detail: { plate: v.plate, departmentId: v.departmentId ?? null } });
      });
    } catch (e) { if (isUnique(e)) throw new ApiError('conflict', 'a vehicle with this plate or VIN is already registered'); throw e; }
    return c.json({ id, plate: v.plate, telematics: { connected: false, note: TELEMATICS_NOTE } }, 201);
  });

  app.post('/v1/fleet/vehicles/:id/update', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, FleetVehiclePatch);
    const cur = (await deps.db.sys((q) => q.query<Row>(`SELECT id, tenant_id FROM vehicles WHERE id=$1 AND owner_user_id IS NULL AND archived_at IS NULL`, [c.req.param('id')]))).rows[0];
    if (!cur || !hasPerm(p, 'vehicles.write', cur.tenant_id as string)) throw notFound('vehicle');
    const tenantId = cur.tenant_id as string;
    const plate = req.plate ? normPlate(req.plate) : undefined;
    try {
      await deps.db.tx({ tenantIds: [tenantId], userId: p.userId }, async (q) => {
        const bad = await problems(q, tenantId, { plate, vin: req.vin, departmentId: req.departmentId }, cur.id as string);
        if (bad.length) throw new ApiError('conflict', bad.join('; '));
        await q.query(`UPDATE vehicles SET make=coalesce($2,make), model=coalesce($3,model), plate=coalesce($4,plate), battery_kwh=coalesce($5,battery_kwh), inlet=coalesce($6,inlet),
            km_per_kwh=CASE WHEN $7::boolean THEN $8 ELSE km_per_kwh END, vin=CASE WHEN $9::boolean THEN $10 ELSE vin END,
            department_id=CASE WHEN $11::boolean THEN $12 ELSE department_id END, depot=CASE WHEN $13::boolean THEN $14 ELSE depot END WHERE id=$1`,
          [cur.id, req.make ?? null, req.model ?? null, plate ?? null, req.batteryKwh ?? null, req.inlet ?? null, req.kmPerKwh !== undefined, req.kmPerKwh ?? null,
            req.vin !== undefined, req.vin ?? null, req.departmentId !== undefined, req.departmentId ?? null, req.depot !== undefined, req.depot ?? null]);
        await audit(q, c, { tenantId, action: 'fleet.vehicle.updated', category: 'config', targetType: 'vehicle', targetId: cur.id as string, detail: { fields: Object.keys(req) } });
      });
    } catch (e) { if (isUnique(e)) throw new ApiError('conflict', 'a vehicle with this plate or VIN is already registered'); throw e; }
    return c.json({ id: cur.id, updated: Object.keys(req) });
  });

  // Archive: the vehicle leaves the active fleet (and the licence count); its sessions and history remain.
  app.post('/v1/fleet/vehicles/:id/archive', async (c) => {
    const p = requireAuth(c);
    const cur = (await deps.db.sys((q) => q.query<Row>(`SELECT id, tenant_id FROM vehicles WHERE id=$1 AND owner_user_id IS NULL AND archived_at IS NULL`, [c.req.param('id')]))).rows[0];
    if (!cur || !hasPerm(p, 'vehicles.write', cur.tenant_id as string)) throw notFound('vehicle');
    const now = deps.now().toISOString();
    await deps.db.tx({ tenantIds: [cur.tenant_id as string], userId: p.userId }, async (q) => {
      // FLT-02: never archive a vehicle in the middle of charging (its session, receipt and billing must complete on
      // an active record). The same rule as a driver removing a personal vehicle. SAFE-01: checked under the lock.
      await lockVehicle(q, cur.id as string);
      if ((await q.query<Row>(`SELECT 1 FROM charging_sessions WHERE vehicle_id=$1 AND state IN ('requested','authorising','handshake','charging','suspended','finishing','interrupted') LIMIT 1`, [cur.id])).rows[0])
        throw new ApiError('conflict', 'this vehicle has a charging session in progress; archive it after the session ends', { reason: 'active_session' });
      await q.query(`UPDATE vehicle_assignments SET valid_to=$2 WHERE vehicle_id=$1 AND valid_to IS NULL`, [cur.id, now]);
      await q.query(`UPDATE vehicles SET archived_at=$2 WHERE id=$1`, [cur.id, now]);
      await audit(q, c, { tenantId: cur.tenant_id as string, action: 'fleet.vehicle.archived', category: 'config', targetType: 'vehicle', targetId: cur.id as string });
    });
    return c.json({ id: cur.id, archivedAt: now });
  });

  /**
   * Bulk CSV: header `plate,make,model,battery_kwh,inlet[,km_per_kwh][,vin][,department][,depot]`. Every row is
   * validated (schema, duplicates in the file and in the organisation, department name, licence headroom) before
   * anything is written; then all rows are written in one transaction, or none. `dryRun` returns the report only.
   */
  const ImportIn = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), csv: z.string().min(1).max(500_000), dryRun: z.boolean().default(true) });
  app.post('/v1/fleet/vehicles/import', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, ImportIn);
    requireFleetWrite(p, req.tenantId);
    const errors: { line: number; message: string }[] = [];
    let table: ReturnType<typeof readCsvTable> = { header: [], headerLine: 1, rows: [] };
    try { table = readCsvTable(req.csv, { names: true }); } catch (e) {
      if (!(e instanceof CsvParseError)) throw e;
      errors.push({ line: e.line, message: e.message });
    }
    const { rows, headerLine } = table, header = table.header.map((h) => h.trim().toLowerCase());
    if (!errors.length) { // not when the file could not be read: then a missing column is not what is wrong with it
      const twice = header.find((h, i) => h && header.indexOf(h) !== i); if (twice) errors.push({ line: headerLine, message: `two columns "${twice}"; keep one` });
      for (const col of ['plate', 'make', 'model', 'battery_kwh', 'inlet']) if (!header.includes(col)) errors.push({ line: headerLine, message: `missing column ${col}` });
      if (rows.length > MAX_FLEET_IMPORT_ROWS) errors.push({ line: headerLine, message: `at most ${MAX_FLEET_IMPORT_ROWS} vehicles per file` });
      if (!rows.length) errors.push({ line: headerLine, message: 'no vehicle rows' });
    }
    const get = (r: string[], k: string) => { const i = header.indexOf(k); return i < 0 ? '' : (r[i] ?? '').trim(); };
    const parsed: { line: number; v: z.infer<typeof FleetVehicleIn>; department: string }[] = [];
    const fileLevel = errors.length > 0; // header or size problems: rows are not examined
    if (!fileLevel) {
      const seenPlates = new Set<string>(), seenVins = new Set<string>();
      rows.forEach(({ cells: r, line, problem }) => {
        if (problem) { errors.push({ line, message: problem }); return; }
        const bad = ['battery_kwh', 'km_per_kwh'].filter((k) => get(r, k) !== '' && decimal(get(r, k)) == null);
        if (bad.length) { errors.push({ line, message: bad.map((k) => `${k}: "${get(r, k).slice(0, 30)}" is not a number; write it with a point for decimals and without a unit`).join('; ') }); return; }
        const num0 = (s: string) => (s === '' ? undefined : decimal(s)!);
        const res = FleetVehicleIn.safeParse({ tenantId: req.tenantId, plate: get(r, 'plate'), make: get(r, 'make'), model: get(r, 'model'), batteryKwh: num0(get(r, 'battery_kwh')),
          inlet: get(r, 'inlet'), kmPerKwh: num0(get(r, 'km_per_kwh')), vin: get(r, 'vin') || undefined, depot: get(r, 'depot') || undefined });
        if (!res.success) { errors.push({ line, message: res.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') }); return; }
        const v = { ...res.data, plate: normPlate(res.data.plate) };
        if (seenPlates.has(v.plate)) errors.push({ line, message: `plate ${v.plate} appears twice in the file` });
        if (v.vin && seenVins.has(v.vin)) errors.push({ line, message: `VIN ${v.vin} appears twice in the file` });
        seenPlates.add(v.plate); if (v.vin) seenVins.add(v.vin);
        parsed.push({ line, v, department: get(r, 'department') });
      });
    }
    let created: string[] = [];
    let licence: { allowed: boolean; reason: string; used: number | null; limit: number | null; adding: number } | null = null;
    const warnings: string[] = [];
    const report = async (q: Queryable) => {
      const depts = (await q.query<Row>(`SELECT id, name FROM departments WHERE tenant_id=$1`, [req.tenantId])).rows;
      for (const x of parsed) {
        if (x.department) { const d = depts.find((d) => String(d.name).toLowerCase() === x.department.toLowerCase()); if (d) x.v.departmentId = d.id as string; else errors.push({ line: x.line, message: `department "${x.department}" not found` }); }
        for (const m of await problems(q, req.tenantId, { plate: x.v.plate, vin: x.v.vin })) errors.push({ line: x.line, message: m });
      }
      // Licence preview (C.3 follow-up): product right and headroom for the WHOLE file, so the customer learns before
      // confirming. Advisory: the import itself re-checks each row under the entitlement lock in its transaction.
      if (parsed.length) {
        const d = await decideEntitlement(q, req.tenantId, 'vehicle', deps.now(), deps.cfg.ENTITLEMENT_GRACE_DAYS, ['ops.fleet'], parsed.length);
        licence = { allowed: d.allowed, reason: d.reason, used: d.used ?? null, limit: d.limit ?? null, adding: parsed.length };
        if (!d.allowed) {
          const msg = `licence: ${REASON_TEXT[d.reason]}${d.reason === 'limit_reached' ? ` (${d.used} in use + ${parsed.length} in this file > ${d.limit} licensed)` : ''}`;
          // Enforce mode: a dry run, or an import that is refused anyway, lists it with the other problems. A real import
          // whose only problem is the licence goes on to the transaction, which refuses it with the documented 409.
          if (deps.cfg.ENTITLEMENT_MODE !== 'enforce') warnings.push(msg);
          else if (req.dryRun || errors.length) errors.push({ line: 1, message: msg });
        }
      }
    };
    try {
      await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
        // Every problem in one pass: schema errors above, then departments and duplicates for the rows that parsed.
        if (!fileLevel) await report(q);
        if (errors.length || req.dryRun) return;
        // All or nothing: a licence refusal on any row (assertWithinLimit throws) rolls back the whole file.
        for (const x of parsed) created.push(await insertVehicle(deps, q, req.tenantId, x.v));
        await audit(q, c, { tenantId: req.tenantId, action: 'fleet.vehicle.imported', category: 'config', targetType: 'vehicle', targetId: req.tenantId, detail: { count: created.length } });
      });
    } catch (e) {
      created = [];
      if (isUnique(e)) throw new ApiError('conflict', 'a vehicle in the file was registered by someone else meanwhile; nothing was imported');
      throw e;
    }
    errors.sort((a, b) => a.line - b.line);
    const body0 = { rows: rows.length, valid: errors.length ? 0 : parsed.length, created: created.length, dryRun: req.dryRun, errors: errors.slice(0, 200), licence, warnings, telematics: { connected: false, note: TELEMATICS_NOTE } };
    // Problems use the standard error envelope (422) with the full report in `details`, so clients read it the same
    // way as every other refusal; a clean dry run is 200 and an import 201.
    if (errors.length) throw new ApiError('unprocessable', `${errors.length} problem${errors.length === 1 ? '' : 's'} in the file; nothing was imported`, body0);
    return c.json(body0, req.dryRun ? 200 : 201);
  });
}

