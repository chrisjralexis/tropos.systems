// A driver’s vehicles, the consent to read them, and the last reading with its source and age.
import type { Context, Hono } from 'hono';
import { ConsentGrantRequest, VehicleCreateRequest, freshness, STALE_AFTER_S, type DataPoint, type VehicleDto } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, iso, lockVehicle, newId, num, requireAuth } from './common';
import type { Queryable } from '../db/db';
import { ctxFor, hasPerm } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';

type Row = Record<string, unknown>;
const NOTICE_VERSION = 'privacy-notice-2026-11';

function point(value: number | null, unit: string, observedAt: string | null, provider: string | null, now: Date): DataPoint<number> {
  if (value == null || !observedAt || !provider) return { value: null, unit, source: 'reported', quality: 'missing', observedAt: null, receivedAt: null, provider: provider ?? 'none' };
  const fr = freshness(observedAt, STALE_AFTER_S.vehicleSoc, now);
  return { value, unit, source: 'reported', quality: provider.startsWith('sim.') ? 'simulated' : fr === 'live' ? 'good' : 'suspect', observedAt, receivedAt: observedAt, provider };
}

export function registerVehicles(app: Hono<Env>, deps: Deps) {
  app.get('/v1/vehicles', async (c) => {
    const p = requireAuth(c);
    const scope = c.req.query('scope') === 'tenant' ? 'tenant' : 'mine';
    if (scope === 'tenant' && !hasPerm(p, 'vehicles.read')) throw new ApiError('forbidden', 'vehicles.read required');
    const ctx = ctxFor(p, scope === 'tenant' ? 'vehicles.read' : undefined);
    const now = deps.now();
    const rows = await deps.db.tx(ctx, async (q) => {
      const vs = (await q.query<Row>(scope === 'mine'
        ? `SELECT v.* FROM vehicles v WHERE v.archived_at IS NULL AND (v.owner_user_id=$1 OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id=v.id AND a.user_id=$1 AND (a.valid_to IS NULL OR a.valid_to > now()))) ORDER BY v.id`
        : `SELECT v.* FROM vehicles v WHERE v.archived_at IS NULL AND v.owner_user_id IS NULL AND $1::text IS NOT NULL ORDER BY v.id`, [p.userId])).rows;
      const ids = vs.map((v) => v.id);
      const consents = (await q.query<Row>(`SELECT * FROM consents WHERE vehicle_id = ANY($1) AND revoked_at IS NULL`, [ids])).rows;
      const tele = (await q.query<Row>(`SELECT DISTINCT ON (t.vehicle_id) t.* FROM vehicle_telemetry t JOIN consents k ON k.id=t.consent_id AND k.revoked_at IS NULL
        WHERE t.vehicle_id = ANY($1) ORDER BY t.vehicle_id, t.observed_at DESC`, [ids])).rows;
      const assignments = (await q.query<Row>(`SELECT * FROM vehicle_assignments WHERE vehicle_id = ANY($1) AND valid_to IS NULL`, [ids])).rows;
      return { vs, consents, tele, assignments };
    });
    const data: VehicleDto[] = rows.vs.map((v) => {
      const k = rows.consents.find((x) => x.vehicle_id === v.id);
      const t = k ? rows.tele.find((x) => x.vehicle_id === v.id) : undefined;
      const scopes = (k?.scopes as string[]) ?? [];
      return {
        id: v.id as string, make: v.make as string, model: v.model as string, plate: v.plate as string, batteryKwh: num(v.battery_kwh), inlet: v.inlet as string, kmPerKwh: v.km_per_kwh == null ? null : num(v.km_per_kwh),
        soc: point(scopes.includes('soc') && t ? num(t.soc_pct) : null, '%', iso(t?.observed_at), (t?.provider as string) ?? null, now),
        range: point(scopes.includes('range') && t ? num(t.range_km) : null, 'km', iso(t?.observed_at), (t?.provider as string) ?? null, now),
        telematics: { linked: Boolean(k), provider: (k?.provider as string) ?? null, consentId: (k?.id as string) ?? null, scopes },
        ownership: v.owner_user_id ? 'personal' : 'fleet',
        assignment: (() => { const a = rows.assignments.find((x) => x.vehicle_id === v.id); return a ? { userId: a.user_id as string, departureAt: iso(a.departure_at), requiredSocPct: a.required_soc_pct == null ? null : num(a.required_soc_pct), note: (a.note as string) ?? null } : null; })(),
      };
    });
    return c.json({ data });
  });

  // A driver registers their own vehicle (personal, in the public driver tenant). Never a fleet vehicle:
  // fleet vehicles are created and assigned in Operations.
  app.post('/v1/vehicles', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'consents.manage_own')) throw new ApiError('forbidden', 'not permitted');
    const req = await body(c, VehicleCreateRequest);
    const id = newId('veh');
    const plate = req.plate.replace(/\s+/g, ' ').toUpperCase();
    try {
      await deps.db.tx(ctxFor(p), (q) => q.query(
        `INSERT INTO vehicles (id,tenant_id,owner_user_id,make,model,plate,battery_kwh,inlet,km_per_kwh,telematics) VALUES ($1,'ten_public',$2,$3,$4,$5,$6,$7,$8,'none')`,
        [id, p.userId, req.make, req.model, plate, req.batteryKwh, req.inlet, req.kmPerKwh ?? null]));
    } catch (e) {
      if (/vehicles_active_plate|duplicate key/.test((e as Error).message)) throw new ApiError('conflict', 'a vehicle with this plate is already registered', { reason: 'plate_registered' });
      throw e;
    }
    await deps.db.sys((q) => audit(q, c, { tenantId: 'ten_public', action: 'vehicle.registered', category: 'data_access', targetType: 'vehicle', targetId: id }));
    return c.json({ id, make: req.make, model: req.model, plate, batteryKwh: req.batteryKwh, inlet: req.inlet, kmPerKwh: req.kmPerKwh ?? null, ownership: 'personal' }, 201);
  });

  // Remove one of the driver's own vehicles. Archived, not deleted: receipts still reference it.
  app.post('/v1/vehicles/:id/archive', async (c) => {
    const p = requireAuth(c);
    const ctx = ctxFor(p);
    const v = (await deps.db.tx(ctx, (q) => q.query<Row>('SELECT * FROM vehicles WHERE id=$1 AND owner_user_id=$2 AND archived_at IS NULL', [c.req.param('id'), p.userId]))).rows[0];
    if (!v) throw notFound('vehicle'); // other people's and fleet vehicles are indistinguishable from missing ones
    const linked = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT id FROM consents WHERE vehicle_id=$1 AND subject_user_id=$2 AND revoked_at IS NULL', [v.id, p.userId]))).rows[0];
    if (linked) throw new ApiError('conflict', 'disconnect this vehicle\'s data sharing first', { reason: 'consent_active', consentId: linked.id });
    await deps.db.tx(ctx, async (q) => {
      // SAFE-01: the active-session check and the archive happen under the vehicle lock that session start also takes.
      await lockVehicle(q, v.id as string);
      if ((await q.query<Row>(`SELECT 1 FROM charging_sessions WHERE vehicle_id=$1 AND state IN ('requested','authorising','handshake','charging','suspended','finishing','interrupted') LIMIT 1`, [v.id])).rows[0])
        throw new ApiError('conflict', 'this vehicle has a charging session in progress', { reason: 'active_session' });
      await q.query('UPDATE vehicles SET archived_at=$2 WHERE id=$1 AND owner_user_id=$3', [v.id, deps.now().toISOString(), p.userId]);
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: v.tenant_id as string, action: 'vehicle.archived', category: 'data_access', targetType: 'vehicle', targetId: v.id as string }));
    return c.json({ id: v.id, archived: true });
  });

  app.get('/v1/consents', async (c) => {
    const p = requireAuth(c);
    const rows = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM consents WHERE subject_user_id=$1 ORDER BY granted_at DESC', [p.userId]))).rows;
    return c.json({ data: rows.map((r) => ({ id: r.id, vehicleId: r.vehicle_id, purpose: r.purpose, provider: r.provider, scopes: r.scopes, grantedAt: iso(r.granted_at), revokedAt: iso(r.revoked_at), noticeVersion: r.notice_version })) });
  });

  app.post('/v1/consents', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'consents.manage_own')) throw new ApiError('forbidden', 'not permitted');
    const req = await body(c, ConsentGrantRequest);
    const v = (await deps.db.tx(ctxFor(p), (q) => q.query<Row>('SELECT * FROM vehicles WHERE id=$1 AND owner_user_id=$2 AND archived_at IS NULL', [req.vehicleId, p.userId]))).rows[0];
    if (!v) throw notFound('vehicle');
    if (req.provider !== 'sim.oem' && deps.cfg.SIMULATION === 'on') throw new ApiError('unprocessable', 'only the simulated OEM provider is available in this sandbox');
    const id = newId('cns');
    await deps.db.tx({ tenantIds: [], userId: p.userId }, async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`consent:${req.vehicleId}`]); // two at once left two in force
      await q.query(`UPDATE consents SET revoked_at=now() WHERE vehicle_id=$1 AND subject_user_id=$2 AND revoked_at IS NULL`, [req.vehicleId, p.userId]);
      await q.query(`INSERT INTO consents (id,tenant_id,subject_user_id,vehicle_id,purpose,provider,scopes,notice_version) VALUES ($1,$2,$3,$4,'vehicle_telemetry',$5,$6,$7)`,
        [id, v.tenant_id, p.userId, req.vehicleId, req.provider, req.scopes, NOTICE_VERSION]);
    });
    await deps.db.sys((q) => audit(q, c, { tenantId: v.tenant_id as string, action: 'consent.granted', category: 'consent', targetType: 'vehicle', targetId: v.id as string, detail: { consentId: id, scopes: req.scopes } }));
    return c.json({ id, vehicleId: req.vehicleId, scopes: req.scopes, noticeVersion: NOTICE_VERSION }, 201);
  });

  app.post('/v1/consents/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const k = (await deps.db.tx({ tenantIds: [], userId: p.userId }, (q) => q.query<Row>('SELECT * FROM consents WHERE id=$1 AND subject_user_id=$2', [c.req.param('id'), p.userId]))).rows[0];
    if (!k) throw notFound('consent');
    if (k.revoked_at) return c.json({ id: k.id, revokedAt: iso(k.revoked_at) });
    const deleted = await deps.db.sys((q) => endVehicleConsent(q, c, k));
    return c.json({ id: k.id, revokedAt: deps.now().toISOString(), telemetryRowsErased: deleted });
  });
}

/** Ends the consent to the data of a vehicle and erases what was collected under it; answers how many readings those were. Also used while a restored system is reconciled. */
export async function endVehicleConsent(q: Queryable, c: Context<Env>, k: Row, because: Record<string, unknown> = {}): Promise<number> {
  await q.query('UPDATE consents SET revoked_at=now() WHERE id=$1', [k.id]);
  // Data minimisation: whoever takes the consent back gets rid of what was collected of this vehicle under it and under each earlier consent of
  // the same person. (A renewed consent ends the one before; its readings used to stay behind, and the answer said that there were none.)
  const r = await q.query<Row>('DELETE FROM vehicle_telemetry t USING consents x WHERE x.id=t.consent_id AND x.vehicle_id=$1 AND x.subject_user_id=$2 RETURNING 1', [k.vehicle_id, k.subject_user_id]);
  await audit(q, c, { tenantId: k.tenant_id as string, action: 'consent.revoked', category: 'consent', targetType: 'vehicle', targetId: k.vehicle_id as string, detail: { consentId: k.id, telemetryRowsErased: r.rows.length, ...because } });
  return r.rows.length;
}
