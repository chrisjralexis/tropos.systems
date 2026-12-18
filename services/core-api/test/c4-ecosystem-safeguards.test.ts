// Phase C.4.6: cross-ecosystem safeguards carried from C.3 (archive vs charging start, assignment churn,
// email_verified handling). Real races need PostgreSQL (separate pooled connections); on PGlite requests serialise.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const ACTIVE = `('requested','authorising','handshake','charging','suspended','finishing','interrupted')`;

describe('C.4.6 archive racing a charging start', () => {
  it('a vehicle is never archived while a session for it is active, whatever the interleaving (20 rounds)', async () => {
    const [driver] = await sys(`SELECT id FROM users WHERE email=$1`, [U.driver]);
    for (let i = 0; i < 20; i++) {
      await sys(`UPDATE charging_sessions SET state='failed', ended_at=now(), failure_reason='C.4 test cleanup' WHERE user_id=$1 AND state IN ${ACTIVE}`, [driver.id]);
      await sys(`UPDATE connectors SET status='available' WHERE charger_id='chg_reap_grand_anse' AND connector_no=2`); // free it, or the start fails for an unrelated reason
      const add = await h.req('POST', '/v1/vehicles', { as: U.driver, body: { make: 'Synthetic', model: 'C4 race', plate: `C4R ${i}`, batteryKwh: 50, inlet: 'CCS2' } });
      expect(add.status).toBe(201);
      const [start, archive] = await Promise.all([
        h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 2, vehicleId: add.json.id, idempotencyKey: `c4-race-${i}-0001` } }),
        h.req('POST', `/v1/vehicles/${add.json.id}/archive`, { as: U.driver }),
      ]);
      const [v] = await sys(`SELECT archived_at IS NOT NULL AS archived FROM vehicles WHERE id=$1`, [add.json.id]);
      const [{ n }] = await sys(`SELECT count(*)::int AS n FROM charging_sessions WHERE vehicle_id=$1 AND state IN ${ACTIVE}`, [add.json.id]);
      // Exactly one side wins: either the charge started (and the archive was refused), or the vehicle was archived
      // (and the start was refused). Never an active session on an archived vehicle.
      expect(v.archived && n > 0, `round ${i}: start ${start.status}, archive ${archive.status}`).toBe(false);
      // When the charge did start and is active, the archive must have been refused (409 active_session).
      if (n > 0) expect(archive.status, `round ${i}: archive ${archive.status} while a session is active`).toBe(409);
    }
  });
});

describe('C.4.6 concurrent assignment changes', () => {
  const FLEET = 'ten_gog';
  let vehicle = '', drivers: string[] = [];
  beforeAll(async () => {
    const add = await h.req('POST', '/v1/fleet/vehicles', { as: U.fleetMgr, body: { tenantId: FLEET, make: 'Synthetic', model: 'C4 assign', plate: 'C4A 1', batteryKwh: 60, inlet: 'CCS2' } });
    expect(add.status, JSON.stringify(add.json)).toBe(201);
    vehicle = add.json.id;
    drivers = (await sys(`SELECT user_id FROM memberships WHERE tenant_id=$1 AND role='fleet_driver' ORDER BY user_id LIMIT 2`, [FLEET])).map((r) => r.user_id);
    expect(drivers.length).toBeGreaterThanOrEqual(1);
  });
  it('simultaneous assignments leave exactly one open assignment, and every refusal is a clean 4xx (never 500)', async () => {
    for (let i = 0; i < 10; i++) {
      const rs = await Promise.all([0, 1, 0, 1].map((k) => h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: vehicle, userId: drivers[k % drivers.length] } })));
      expect(rs.every((r) => r.status === 201 || (r.status >= 400 && r.status < 500)), `round ${i}: ${rs.map((r) => r.status).join(',')}`).toBe(true);
      expect((await sys(`SELECT count(*)::int AS n FROM vehicle_assignments WHERE vehicle_id=$1 AND valid_to IS NULL`, [vehicle]))[0].n).toBe(1);
    }
  });
  it('an assignment racing an archive never leaves an open assignment on an archived vehicle', async () => {
    for (let i = 0; i < 10; i++) {
      const add = await h.req('POST', '/v1/fleet/vehicles', { as: U.fleetMgr, body: { tenantId: FLEET, make: 'Synthetic', model: 'C4 assign', plate: `C4B ${i}`, batteryKwh: 60, inlet: 'CCS2' } });
      const [as, ar] = await Promise.all([h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: add.json.id, userId: drivers[0] } }), h.req('POST', `/v1/fleet/vehicles/${add.json.id}/archive`, { as: U.fleetMgr })]);
      const [x] = await sys(`SELECT v.archived_at IS NOT NULL AS archived, (SELECT count(*)::int FROM vehicle_assignments a WHERE a.vehicle_id=v.id AND a.valid_to IS NULL) AS open FROM vehicles v WHERE v.id=$1`, [add.json.id]);
      expect(x.archived && x.open > 0, `round ${i}: assign ${as.status}, archive ${ar.status}`).toBe(false);
    }
  });
});
