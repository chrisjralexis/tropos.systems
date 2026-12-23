// Phase C.2.2D, C2-WF-01: a fleet customer registers its own vehicles through the API (no SQL), within its licence.
// Acceptance: twenty vehicles registered by the customer; the twenty-first refused when the licence is twenty.
// ENFORCE mode, SYNTHETIC organisations and vehicles only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce' }); });
afterAll(async () => { await h.close(); });

const FLEET = 'ten_c22_fleet';
const OWNER = `${FLEET}.owner@example.invalid`;
const MANAGER = 'c22.fleet.manager@example.invalid';
const DRIVER = 'c22.fleet.onboard.driver@example.invalid';
const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const vehicle = (i: number, extra: Record<string, unknown> = {}) => ({ tenantId: FLEET, make: 'Synthetic', model: 'EV Van', plate: `GD ${1000 + i}`, batteryKwh: 60, inlet: 'CCS2', ...extra });

async function join(email: string, role: string) {
  const inv = await h.req('POST', '/v1/invitations', { as: OWNER, body: { tenantId: FLEET, email, role } });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC' } })).status).toBe(201);
}

describe('C.2.2D C2-WF-01: customer fleet onboarding', () => {
  let deptId = '';
  beforeAll(async () => {
    const org = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: FLEET, name: 'SYNTHETIC C.2.2 fleet', kind: 'fleet', territory: 'GD', planId: 'fleet_per_vehicle', products: ['operations'], adminEmail: OWNER } });
    expect(org.status, JSON.stringify(org.json)).toBe(201);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: org.json.adminInvitation.token, displayName: 'SYNTHETIC owner' } })).status).toBe(201);
    const sub = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: FLEET, planId: 'fleet_per_vehicle', bundle: [], billingPeriod: 'annual', limits: { vehicle: 20, user: 10, site: 2 }, reason: 'SYNTHETIC C.2.2 fleet onboarding' } });
    expect(sub.status, JSON.stringify(sub.json)).toBe(201);
    await join(MANAGER, 'fleet_manager');
    await join(DRIVER, 'fleet_driver');
    const d = await h.req('POST', '/v1/departments', { as: OWNER, body: { tenantId: FLEET, name: 'Public Works', budgetMinor: 100000 } });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    deptId = d.json.id;
  });

  it('ACCEPTANCE: the fleet manager registers twenty vehicles through the API; the twenty-first is refused (licence 20)', async () => {
    for (let i = 1; i <= 19; i++) {
      const r = await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(i, i === 1 ? { departmentId: deptId, vin: '1HGBH41JXMN109186' } : {}) });
      expect(r.status, `vehicle ${i}: ${JSON.stringify(r.json)}`).toBe(201);
      expect(r.json.telematics).toEqual({ connected: false, note: expect.stringMatching(/No telematics connected/) });
    }
    // The 20th slot raced by three requests: exactly one wins.
    const race = await Promise.all([20, 21, 22].map((i) => h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(i) })));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    const over = await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(30) });
    expect(over.status).toBe(409);
    expect(over.json.error.message).toMatch(/cannot add a vehicle: licensed limit reached \(20 of 20\)/);
    const list = await h.req('GET', '/v1/vehicles?scope=tenant', { as: MANAGER });
    expect(list.json.data.filter((v: any) => v.ownership === 'fleet')).toHaveLength(20);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE tenant_id=$1 AND action='fleet.vehicle.registered'`, [FLEET]))[0].n).toBe(20);
  });

  it('validation and duplicates: bad plate, unknown inlet, bad VIN, same plate, same VIN, foreign department', async () => {
    await h.req('POST', '/v1/fleet/vehicles/' + (await sys(`SELECT id FROM vehicles WHERE tenant_id=$1 AND plate='GD 1019'`, [FLEET]))[0].id + '/archive', { as: MANAGER }); // free one slot
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(40, { plate: 'GD<script>' }) })).status).toBe(400);
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(40, { inlet: 'Schuko' }) })).status).toBe(400);
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(40, { vin: 'IOQ' }) })).status).toBe(400);
    const dupPlate = await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(1, { plate: 'gd   1001' }) }); // normalised to "GD 1001"
    expect(dupPlate.status).toBe(409);
    expect(dupPlate.json.error.message).toMatch(/plate GD 1001 is already registered/);
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(41, { vin: '1HGBH41JXMN109186' }) })).json.error.message).toMatch(/VIN .* already registered/);
    const [otherDept] = await sys(`SELECT id FROM departments WHERE tenant_id <> $1 LIMIT 1`, [FLEET]);
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(42, { departmentId: otherDept.id }) })).json.error.message).toMatch(/department not found/);
    // An archived plate can be registered again (history kept on the archived row).
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(19) })).status).toBe(201);
  });

  it('editing, department and driver assignment; permissions and tenant isolation', async () => {
    const [v] = await sys(`SELECT id FROM vehicles WHERE tenant_id=$1 AND plate='GD 1002'`, [FLEET]);
    const up = await h.req('POST', `/v1/fleet/vehicles/${v.id}/update`, { as: MANAGER, body: { model: 'EV Van LR', departmentId: deptId, kmPerKwh: 5.5 } });
    expect(up.status, JSON.stringify(up.json)).toBe(200);
    expect((await sys(`SELECT model, department_id, km_per_kwh::text k FROM vehicles WHERE id=$1`, [v.id]))[0]).toEqual({ model: 'EV Van LR', department_id: deptId, k: '5.50' });
    expect((await h.req('POST', `/v1/fleet/vehicles/${v.id}/update`, { as: MANAGER, body: { plate: 'GD 1003' } })).status).toBe(409);
    const [drv] = await sys(`SELECT id FROM users WHERE email=$1`, [DRIVER]);
    expect((await h.req('POST', '/v1/fleet/assignments', { as: MANAGER, body: { vehicleId: v.id, userId: drv.id } })).status).toBe(201);
    // The fleet driver may not register vehicles; another organisation may not see or edit them.
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: DRIVER, body: vehicle(50) })).status).toBe(403);
    expect((await h.req('POST', '/v1/fleet/vehicles', { as: U.fleetMgr, body: vehicle(50) })).status).toBe(403);
    expect((await h.req('POST', `/v1/fleet/vehicles/${v.id}/update`, { as: U.fleetMgr, body: { model: 'x' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/fleet/vehicles/${v.id}/archive`, { as: U.operator })).status).toBe(404);
  });

  it('a plan without the fleet product cannot register vehicles, even with spare vehicle units', async () => {
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: FLEET, planId: 'cpo_per_charger', bundle: [], billingPeriod: 'annual', limits: { vehicle: 100, user: 10, site: 2, charger: 2 }, reason: 'SYNTHETIC C.2.2 plan change' } })).status).toBe(201);
    const r = await h.req('POST', '/v1/fleet/vehicles', { as: MANAGER, body: vehicle(60) });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/ops\.fleet/);
    expect((await h.req('GET', '/v1/vehicles?scope=tenant', { as: MANAGER })).json.data.filter((v: any) => v.ownership === 'fleet')).toHaveLength(20); // nothing removed
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: FLEET, planId: 'fleet_per_vehicle', bundle: [], billingPeriod: 'annual', limits: { vehicle: 25, user: 10, site: 2 }, reason: 'SYNTHETIC C.2.2 plan change' } })).status).toBe(201);
  });

  it('refuses malformed CSV before creating vehicles', async () => {
    const header = 'plate,make,model,battery_kwh,inlet\n';
    for (const row of ['GD 9901,Synthetic,Van,60,CCS2,extra', 'GD 9901,Synthetic,Van,6"0",CCS2', 'GD 9901,Synthetic,Van,0x40,CCS2', 'GD 9901,Synthetic,Van,60,"CCS2']) {
      const r = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: header + row, dryRun: false } });
      expect(r.status, row).toBe(422); expect(r.json.error.details.created).toBe(0); expect(r.json.error.details.errors[0].line).toBe(2);
    }
  });
  it('C.10.8A: says what to write instead of a number it cannot read, and takes a file as a spreadsheet saves it', async () => {
    const post = (csv: string) => h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv, dryRun: true } });
    const bad = await post('plate,make,model,battery_kwh,inlet,km_per_kwh\nGD 9902,Synthetic,Van,"60,5",CCS2,5.5\nGD 9903,Synthetic,Van,60 kWh,CCS2,\n\nGD 9904,Synthetic,Van,60,5,CCS2,5.5\n');
    const errors = (bad.json.errors ?? bad.json.error.details.errors) as { line: number; message: string }[];
    expect(errors.map((e) => e.line)).toEqual([2, 3, 5]);
    expect(errors[0]!.message).toBe('battery_kwh: "60,5" is not a number; write it with a point for decimals and without a unit');
    expect(errors[2]!.message).toMatch(/expected 6 CSV columns, found 7: is there a comma inside a number/);
    const good = await post('plate,make,model,battery_kwh,inlet,km_per_kwh,vin,department,depot\r\nGD 9902,Synthetic,Van,60.5,CCS2\r\nGD 9903,Synthetic,Van,60,CCS2,5.5\r\n');
    expect(good.status).toBe(200); expect(good.json).toMatchObject({ rows: 2, valid: 2, created: 0, errors: [] });
    expect((await post('plate,make,plate,model,battery_kwh,inlet\nGD 9902,Synthetic,GD 9903,Van,60,CCS2\n')).json.error.details).toMatchObject({ errors: [{ line: 1, message: 'two columns "plate"; keep one' }] });
  });
  it('CSV import: dry run reports every problem by line; a valid file imports all rows or none', async () => {
    const bad = 'plate,make,model,battery_kwh,inlet,vin,department\nGD 2001,Synthetic,Van,60,CCS2,,Public Works\nGD 2001,Synthetic,Van,60,CCS2,,\nGD 2003,Synthetic,Van,900,CCS2,,\nGD 2004,Synthetic,Van,60,CCS2,,Nowhere\nGD 1001,Synthetic,Van,60,CCS2,,\n';
    const r = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: bad, dryRun: false } });
    expect(r.status).toBe(422);
    const rep = r.json.error.details;
    expect(r.json.error.message).toMatch(/4 problems in the file; nothing was imported/);
    expect(rep.created).toBe(0);
    expect(rep.errors.map((e: any) => e.line)).toEqual([3, 4, 5, 6]);
    expect(rep.errors.map((e: any) => e.message).join(' | ')).toMatch(/appears twice in the file.*batteryKwh.*department "Nowhere" not found.*plate GD 1001 is already registered/);
    const good = 'plate,make,model,battery_kwh,inlet,km_per_kwh,department\nGD 3001,Synthetic,Van,60,CCS2,5.2,Public Works\nGD 3002,Synthetic,Car,40,Type 2,,\nGD 3003,Synthetic,Bus,300,CCS2,,\n';
    const dry = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: good, dryRun: true } });
    expect(dry.status).toBe(422); // battery 300 kWh is outside 5–250 (bus batteries need a schema review, not a silent clip)
    const good2 = good.replace('GD 3003,Synthetic,Bus,300', 'GD 3003,Synthetic,Bus,240');
    const dry2 = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: good2, dryRun: true } });
    expect(dry2.json).toMatchObject({ rows: 3, valid: 3, created: 0, dryRun: true, errors: [] });
    expect((await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: good2, dryRun: false } })).json.created).toBe(3);
    // C.5.4 bulk-import review: the import is one audit record with its count; the same file again is refused whole
    // (already registered) and writes nothing; another organisation does not see the vehicles.
    const imp = await sys(`SELECT detail FROM audit_events WHERE tenant_id=$1 AND action='fleet.vehicle.imported'`, [FLEET]);
    expect(imp).toHaveLength(1);
    expect(imp[0].detail).toMatchObject({ count: 3 });
    const again = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: good2, dryRun: false } });
    expect(again.status).toBe(422);
    expect(again.json.error.details.errors.filter((e: any) => /already registered/.test(e.message)).map((e: any) => e.line)).toEqual([2, 3, 4]);
    expect(again.json.error.details.created).toBe(0);
    expect((await sys(`SELECT count(*)::int n FROM vehicles WHERE tenant_id=$1 AND plate LIKE 'GD 300%'`, [FLEET]))[0].n).toBe(3);
    expect(((await h.req('GET', '/v1/vehicles?scope=tenant', { as: U.fleetMgr })).json.data as any[]).some((v) => String(v.plate).startsWith('GD 300'))).toBe(false);
    // Licence 25, 23 in use: a two-row file would make 25 (fine), a three-row file is refused whole.
    const three = 'plate,make,model,battery_kwh,inlet\nGD 4001,S,V,60,CCS2\nGD 4002,S,V,60,CCS2\nGD 4003,S,V,60,CCS2\n';
    const over = await h.req('POST', '/v1/fleet/vehicles/import', { as: MANAGER, body: { tenantId: FLEET, csv: three, dryRun: false } });
    expect(over.status).toBe(409);
    expect((await sys(`SELECT count(*)::int n FROM vehicles WHERE tenant_id=$1 AND plate LIKE 'GD 400%'`, [FLEET]))[0].n).toBe(0); // all or nothing
    expect((await h.req('POST', '/v1/fleet/vehicles/import', { as: U.fleetMgr, body: { tenantId: FLEET, csv: three, dryRun: true } })).status).toBe(403);
  });
});
