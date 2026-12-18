// Phase C.3B: Driver charging negative cases not covered elsewhere. A driver can only charge with a vehicle that is
// theirs (or assigned to them) and still in their garage; an archived fleet vehicle is no longer assigned. Nothing is
// created when a start is refused. SYNTHETIC data, simulated charging only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const start = (as: string, key: string, vehicleId: string) =>
  h.req('POST', '/v1/sessions', { as, body: { siteId: 'reap-grand-anse', connectorNo: 2, vehicleId, idempotencyKey: key } });
const sessionsFor = async (vehicleId: string) => (await sys(`SELECT count(*)::int n FROM charging_sessions WHERE vehicle_id=$1`, [vehicleId]))[0].n;

describe('C.3B charging: vehicle eligibility', () => {
  it('a vehicle removed from the garage cannot start a charge (422), and no session is created', async () => {
    const add = await h.req('POST', '/v1/vehicles', { as: U.driver, body: { make: 'Synthetic', model: 'C3B Car', plate: 'C3B 1', batteryKwh: 50, inlet: 'CCS2' } });
    expect(add.status).toBe(201);
    expect((await h.req('POST', `/v1/vehicles/${add.json.id}/archive`, { as: U.driver })).status).toBe(200);
    const r = await start(U.driver, 'c3b-archived-0001', add.json.id);
    expect(r.status).toBe(422);
    expect(r.json.error.message).toMatch(/removed from your garage/);
    expect(await sessionsFor(add.json.id)).toBe(0);
  });

  it("another person's vehicle is not found (404), and no session is created", async () => {
    const add = await h.req('POST', '/v1/vehicles', { as: U.driver, body: { make: 'Synthetic', model: 'C3B Car', plate: 'C3B 2', batteryKwh: 50, inlet: 'CCS2' } });
    expect(add.status).toBe(201);
    const r = await start(U.synth1, 'c3b-foreign-0001', add.json.id);
    expect(r.status).toBe(404);
    expect(await sessionsFor(add.json.id)).toBe(0);
  });

  it('an archived fleet vehicle is no longer assigned: the fleet driver cannot charge with it', async () => {
    const [v] = await sys(`SELECT a.vehicle_id FROM vehicle_assignments a JOIN users u ON u.id=a.user_id WHERE u.email=$1 AND (a.valid_to IS NULL OR a.valid_to > now()) LIMIT 1`, [U.fleetDriver]);
    expect(v, 'seed has an assigned fleet vehicle').toBeTruthy();
    expect((await h.req('POST', `/v1/fleet/vehicles/${v.vehicle_id}/archive`, { as: U.fleetMgr })).status).toBe(200);
    const r = await start(U.fleetDriver, 'c3b-fleet-archived-0001', v.vehicle_id);
    expect(r.status).toBe(404); // archiving ended the assignment
    expect((await sys(`SELECT count(*)::int n FROM charging_sessions WHERE vehicle_id=$1 AND requested_at > now() - interval '1 minute'`, [v.vehicle_id]))[0].n).toBe(0);
  });
});
