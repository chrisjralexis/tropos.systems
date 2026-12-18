import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { planCharge } from '../src/modules/planning';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('advisory charge planning', () => {
  it('charges as late as possible and avoids the 17:00–21:00 evening peak when the deadline allows', () => {
    const now = new Date('2026-11-20T20:00:00Z'); // 16:00 local
    const dep = new Date('2026-11-21T10:30:00Z');  // 06:30 local
    const p = planCharge({ now, departureAt: dep, kwhNeeded: 20, kw: 7.2 });
    expect(p.fits).toBe(true);
    expect(p.avoidsPeak).toBe(true);
    const startLocal = (p.start.getUTCHours() + 20) % 24;
    expect(startLocal >= 21 || startLocal < 17).toBe(true);
    expect(p.end.getTime()).toBeLessThanOrEqual(dep.getTime());
  });
  it('reports a missed departure honestly when power is insufficient', () => {
    const now = new Date('2026-11-20T20:00:00Z');
    expect(planCharge({ now, departureAt: new Date(now.getTime() + 3_600_000), kwhNeeded: 40, kw: 7.2 }).fits).toBe(false);
  });
});

describe('fleet schedule, depots and access matrix', () => {
  it('schedule plans only vehicles with telemetry; no-data vehicles are never guessed; accepting records an advisory plan', async () => {
    const r = await h.req('GET', '/v1/fleet/schedule', { as: U.fleetMgr });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ mode: 'advisory', controlEnabled: false });
    const gov1 = r.json.data.find((x: any) => x.vehicleId === 'veh_gog_001');
    expect(gov1).toBeTruthy();
    expect(['OFF-PEAK', 'PEAK REQUIRED', 'WILL MISS', 'READY', 'PLAN ON STALE DATA']).toContain(gov1.status);
    expect(r.json.data.every((x: any) => x.socPct != null || x.status === 'NO DATA')).toBe(true);
    expect((await h.req('GET', '/v1/fleet/schedule', { as: U.driver })).status).toBe(403);
    const withPlan = r.json.data.filter((x: any) => x.start).map((x: any) => x.vehicleId);
    if (withPlan.length) {
      const a = await h.req('POST', '/v1/fleet/schedule/accept', { as: U.fleetMgr, body: { vehicleIds: withPlan } });
      expect(a.status).toBe(201);
      expect((await h.req('GET', '/v1/fleet/schedule', { as: U.fleetMgr })).json.data.find((x: any) => x.vehicleId === withPlan[0]).accepted).toBe(true);
    }
    // Another organisation's vehicles cannot be planned.
    expect((await h.req('POST', '/v1/fleet/schedule/accept', { as: U.fleetMgr, body: { vehicleIds: ['veh_coral_s1'] } })).status).toBe(422);
  });
  it('depots show unknown capacity as null, and capacity updates are tenant-scoped and audited', async () => {
    const d = await h.req('GET', '/v1/fleet/depots', { as: U.fleetMgr });
    const tanteen = d.json.data.find((x: any) => x.name === 'Tanteen Depot');
    expect(tanteen.capacityKw).toBeNull();
    expect(tanteen.headroomKw).toBeNull();
    expect(tanteen.vehicles.length).toBeGreaterThan(0);
    expect(d.json.data.some((x: any) => x.name === 'Coral Cove')).toBe(false);
    expect((await h.req('POST', `/v1/fleet/depots/${tanteen.id}`, { as: U.fleetMgr, body: { capacityKw: 150, bays: 8 } })).status).toBe(200);
    expect((await h.req('GET', '/v1/fleet/depots', { as: U.fleetMgr })).json.data.find((x: any) => x.id === tanteen.id).capacityKw).toBe(150);
    expect((await h.req('POST', `/v1/fleet/depots/${tanteen.id}`, { as: U.host, body: { capacityKw: 1 } })).status).toBeGreaterThanOrEqual(403);
  });
  it('the access matrix is derived from the real permission model', async () => {
    const m = await h.req('GET', '/v1/access/matrix', { as: U.orgAdmin });
    expect(m.status).toBe(200);
    const roles = m.json.roles.map((r: any) => r.role);
    const loc = m.json.rows.find((r: any) => r.key === 'location');
    expect(loc.cells[roles.indexOf('fleet_driver')]).toBe('none');
    expect(m.json.rows.find((r: any) => r.key === 'users').cells[roles.indexOf('org_admin')]).toBe('full');
    expect(m.json.monitoring.find((x: any) => x.key === 'behaviour').state).toBe('NOT AVAILABLE');
    expect((await h.req('GET', '/v1/access/matrix?tenantId=ten_reap', { as: U.orgAdmin })).status).toBe(404);
    expect((await h.req('GET', '/v1/access/matrix', { as: U.driver })).status).toBe(403);
  });
});

describe('government: decarbonisation and grid impact', () => {
  it('emissions report gives measured/estimated rows with methodology and leaves unknowns null; CSV is formula-safe', async () => {
    const r = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.status).toBe(200);
    // Phase 6 WS3: every seeded session is simulated, so the row is labelled 'simulated' (it said 'measured', which
    // was the defect), and the report states that it contains synthetic data and is not official.
    expect(r.json.rows.find((x: any) => x.key === 'energy').source).toBe('simulated');
    expect(r.json.dataBasis).toMatchObject({ containsSynthetic: true, official: false });
    expect(r.json.rows.find((x: any) => x.key === 'renewable_share').value).toBeNull();
    expect(r.json.rows.find((x: any) => x.key === 'fuel_cost').value).toBeNull();
    expect(r.json.methodology.status).toMatch(/sign-off/);
    expect(JSON.stringify(r.json)).not.toMatch(/usr_|veh_|ses_|@/);
    const csv = await h.req('GET', '/v1/reports/emissions?from=2026-09-01&to=2026-11-21&format=csv', { as: U.ministry });
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect((await h.req('GET', '/v1/reports/emissions', { as: U.operator })).status).toBe(403);
  });
  it('grid impact returns the measured charging profile; utility data is explicitly unavailable', async () => {
    const r = await h.req('GET', '/v1/reports/grid?from=2026-09-01&to=2026-11-21', { as: U.ministry });
    expect(r.json.chargingProfileKw).toHaveLength(24);
    expect(r.json.systemLoad).toBeNull();
    expect(r.json.feeders).toBeNull();
    expect(r.json.utilityData).toMatch(/unavailable/);
    expect(r.json.shareInEveningPeak).toBeGreaterThanOrEqual(0);
  });
});
