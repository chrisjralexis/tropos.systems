// Phase C.3 follow-up to C.2.2D (FLT-01, FLT-02, import preview). Archived fleet vehicles leave every active
// register and count, cannot be assigned or connected, keep their history; a vehicle cannot be archived mid-charge;
// the CSV dry run reports licence problems before the customer confirms. ENFORCE mode; SYNTHETIC data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce' }); });
afterAll(async () => { await h.close(); });

const FLEET = 'ten_c3_fleet';
const OWNER = `${FLEET}.owner@example.invalid`;
const MGR = 'c3.fleet.manager@example.invalid';
const DRV = 'c3.fleet.driver@example.invalid';
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const veh = (i: number) => ({ tenantId: FLEET, make: 'Synthetic', model: 'C3 Van', plate: `C3 ${100 + i}`, batteryKwh: 60, inlet: 'CCS2' });

describe('C.3 fleet lifecycle: archived vehicles', () => {
  let a = '', b = '', driverId = '', deptId = '';
  beforeAll(async () => {
    const org = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: FLEET, name: 'SYNTHETIC C.3 fleet', kind: 'fleet', territory: 'GD', planId: 'fleet_per_vehicle', products: ['operations'], adminEmail: OWNER } });
    await h.req('POST', '/v1/invitations/accept', { body: { token: org.json.adminInvitation.token, displayName: 'SYNTHETIC owner' } });
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: FLEET, planId: 'fleet_per_vehicle', bundle: [], billingPeriod: 'annual', limits: { vehicle: 3, user: 10 }, reason: 'SYNTHETIC C.3 lifecycle' } })).status).toBe(201);
    for (const [email, role] of [[MGR, 'fleet_manager'], [DRV, 'fleet_driver']] as const) {
      const inv = await h.req('POST', '/v1/invitations', { as: OWNER, body: { tenantId: FLEET, email, role } });
      const acc = await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC' } });
      if (role === 'fleet_driver') driverId = acc.json.userId;
    }
    deptId = (await h.req('POST', '/v1/departments', { as: OWNER, body: { tenantId: FLEET, name: 'Works', budgetMinor: 1000 } })).json.id;
    a = (await h.req('POST', '/v1/fleet/vehicles', { as: MGR, body: { ...veh(1), departmentId: deptId } })).json.id;
    b = (await h.req('POST', '/v1/fleet/vehicles', { as: MGR, body: { ...veh(2), departmentId: deptId } })).json.id;
  });

  it('FLT-02: a vehicle with a charging session in progress cannot be archived', async () => {
    const [site] = await sys(`SELECT s.id site_id, c.id charger_id FROM sites s JOIN chargers c ON c.site_id=s.id WHERE s.access='public' LIMIT 1`);
    const [tariff] = await sys(`SELECT id FROM tariff_versions WHERE site_id=$1 LIMIT 1`, [site.site_id]);
    await sys(`INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,vehicle_id,site_id,charger_id,connector_no,tariff_version_id,payment_method,state,requested_at,simulated)
      VALUES ('ses_c3_active',(SELECT tenant_id FROM sites WHERE id=$1),$2,$3,$4,$1,$5,1,$6,'wallet','charging',now(),true)`, [site.site_id, FLEET, driverId, a, site.charger_id, tariff.id]);
    const r = await h.req('POST', `/v1/fleet/vehicles/${a}/archive`, { as: MGR });
    expect(r.status).toBe(409);
    expect(r.json.error.details.reason).toBe('active_session');
  });

  it('FLT-01: an archived vehicle leaves readiness, department counts and licence usage; it cannot be assigned; its history stays', async () => {
    expect((await h.req('POST', `/v1/fleet/vehicles/${b}/archive`, { as: MGR })).status).toBe(200);
    const ready = await h.req('GET', '/v1/fleet/readiness', { as: MGR });
    expect(ready.json.data.map((v: any) => v.id ?? v.vehicleId)).not.toContain(b);
    const depts = await h.req('GET', '/v1/departments', { as: MGR });
    expect(Number(depts.json.data.find((d: any) => d.id === deptId).vehicles)).toBe(1);
    expect((await h.req('POST', '/v1/fleet/assignments', { as: MGR, body: { vehicleId: b, userId: driverId } })).status).toBe(404);
    const sub = await h.req('GET', '/v1/subscription', { as: OWNER, tenant: FLEET });
    expect(sub.json.usage.find((u: any) => u.unit === 'vehicle').used).toBe(1);
    // History: the archived row and anything referencing it remain.
    expect((await sys(`SELECT archived_at IS NOT NULL a FROM vehicles WHERE id=$1`, [b]))[0].a).toBe(true);
    expect((await sys(`SELECT count(*)::int n FROM charging_sessions WHERE vehicle_id=$1`, [a]))[0].n).toBe(1);
  });

  it('archived personal vehicles cannot start a telematics connection', async () => {
    const add = await h.req('POST', '/v1/vehicles', { as: U.driver, body: { make: 'Synthetic', model: 'C3 Car', plate: 'C3 PERSONAL', batteryKwh: 50, inlet: 'CCS2' } });
    expect(add.status, JSON.stringify(add.json)).toBe(201);
    expect((await h.req('POST', `/v1/vehicles/${add.json.id}/archive`, { as: U.driver })).status).toBe(200);
    const r = await h.req('POST', '/v1/consents', { as: U.driver, body: { vehicleId: add.json.id, provider: 'sim.oem', scopes: ['soc'], noticeVersion: 'privacy-notice-2026-11' } });
    expect(r.status).toBe(404);
  });

  it('CSV dry run reports licence headroom before confirmation; the import refuses the same file', async () => {
    const csv = 'plate,make,model,battery_kwh,inlet\nC3 201,S,V,60,CCS2\nC3 202,S,V,60,CCS2\nC3 203,S,V,60,CCS2\n'; // 1 active + 3 > 3
    const dry = await h.req('POST', '/v1/fleet/vehicles/import', { as: MGR, body: { tenantId: FLEET, csv, dryRun: true } });
    expect(dry.status).toBe(422);
    expect(dry.json.error.details.licence).toMatchObject({ allowed: false, reason: 'limit_reached', used: 1, limit: 3, adding: 3 });
    expect(dry.json.error.details.errors[0].message).toMatch(/licence: licensed limit reached \(1 in use \+ 3 in this file > 3 licensed\)/);
    const two = 'plate,make,model,battery_kwh,inlet\nC3 201,S,V,60,CCS2\nC3 202,S,V,60,CCS2\n';
    const ok = await h.req('POST', '/v1/fleet/vehicles/import', { as: MGR, body: { tenantId: FLEET, csv: two, dryRun: true } });
    expect(ok.status).toBe(200);
    expect(ok.json.licence).toMatchObject({ allowed: true, used: 1, limit: 3, adding: 2 });
    // Transaction-level enforcement is retained: the real import of the same file is refused (409) and writes nothing.
    const real = await h.req('POST', '/v1/fleet/vehicles/import', { as: MGR, body: { tenantId: FLEET, csv, dryRun: false } });
    expect(real.status).toBe(409);
    expect(real.json.error.details.reason).toBe('limit_reached');
    expect((await sys(`SELECT count(*)::int n FROM vehicles WHERE tenant_id=$1 AND plate LIKE 'C3 20%'`, [FLEET]))[0].n).toBe(0);
  });
});
