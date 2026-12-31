// Stage 5.1 (B79, B80). What a fleet's charging cost is complete, partly known, not known or a genuine zero, and each is told apart; and who can be
// given a vehicle. The expected figures are worked out here by hand from the sessions below, not with the functions of Core. SYNTHETIC only.
// PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { secondInstance, U } from './helpers';
import { kit, PG, type Kit } from './s5-reg-core-kit';

let k: Kit, site: any;
const FROM = '2025-03-01', TO = '2025-04-01', Q = `?from=${FROM}&to=${TO}`; // a month in which the seed has no session
const V = 'veh_gog_001', V2 = 'veh_gog_002';
let seq = 0;
/** One completed fleet session of `kwh` (null: no reading at the end) and `gross` cents (null: no price). */
const add = (o: { gross: number | null; kwh?: number | null; cur?: string; v?: string; state?: string }) => k.sys(
  `INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,vehicle_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,gross_minor,net_minor,tax_minor,currency)
   VALUES ($1,$2,'ten_gog','usr_fleetdriver',$3,$4,$5,1,$6,$7,'fleet_account',1000,$8,'2025-03-10T12:00:00Z','2025-03-10T12:00:00Z','2025-03-10T13:00:00Z',$9::bigint,$9::bigint,CASE WHEN $9::bigint IS NULL THEN NULL ELSE 0 END,$10)`,
  [`ses_s51_${++seq}`, site.tenant_id, o.v ?? V, site.site_id, site.charger_id, o.state ?? 'completed', site.tariff_version_id, o.kwh === null ? null : 1000 + (o.kwh ?? 10) * 1000, o.gross, o.cur ?? (o.gross == null ? null : 'XCD')]);
const clear = () => k.sys(`DELETE FROM charging_sessions WHERE id LIKE 'ses_s51_%'`);
const costs = async () => { const r = k.ok(await k.get(`/v1/fleet/costs${Q}`, U.fleetMgr)); return { all: r.totals, one: (id = V) => r.data.find((x: any) => x.vehicleId === id) }; };
const dept = async (id: string) => k.ok(await k.get(`/v1/departments${Q}`, U.orgAdmin)).data.find((d: any) => d.id === id);
const lines = async () => k.ok(await k.get('/v1/billing/statements', U.orgAdmin)).data.filter((r: any) => r.month === '2025-03');
const EC = (amountMinor: number) => ({ amountMinor, currency: 'XCD' });

beforeAll(async () => {
  k = await kit(); [site] = await k.sys(`SELECT tenant_id, site_id, charger_id, tariff_version_id FROM charging_sessions WHERE tenant_id='ten_reap' ORDER BY id LIMIT 1`);
  await k.sys(`UPDATE vehicles SET km_per_kwh=5, department_id=(SELECT id FROM departments WHERE tenant_id='ten_gog' ORDER BY id LIMIT 1) WHERE id IN ('${V}','${V2}')`);
});
afterAll(async () => { await k.h.close(); });

describe('what the charging of a fleet cost', () => {
  it('REPRODUCED: sessions without a price are not EC$ 0.00, and the energy is still known', async () => {
    await clear(); for (let i = 0; i < 20; i++) await add({ gross: null, kwh: 20 });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ sessions: 20, pricedSessions: 0, unpricedSessions: 20, freeSessions: 0, energyKwh: 400, cost: null, knownCost: null, costPerKm: null, costState: 'unavailable', mixedCurrency: false, amounts: [] });
    expect(one().estKm).toBe(2000);
  });
  it('free charging is a genuine zero and stays one', async () => {
    await clear(); await add({ gross: 0 }); await add({ gross: 0 });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ sessions: 2, pricedSessions: 2, freeSessions: 2, unpricedSessions: 0, cost: EC(0), knownCost: EC(0), costPerKm: EC(0), costState: 'complete' });
  });
  it('all priced: 30.00 for 100 km is 0.30 for a kilometre', async () => {
    await clear(); await add({ gross: 1000 }); await add({ gross: 2000 });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ sessions: 2, cost: EC(3000), knownCost: EC(3000), energyKwh: 20, estKm: 100, costPerKm: EC(30), costState: 'complete' });
  });
  it('partly priced: the known part has its own name, and nothing that needs the rest is given', async () => {
    await clear(); await add({ gross: 1000 }); await add({ gross: 0 }); await add({ gross: null });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ sessions: 3, pricedSessions: 2, freeSessions: 1, unpricedSessions: 1, cost: null, knownCost: EC(1000), costPerKm: null, costState: 'partial', energyKwh: 30, amounts: [{ sessions: 2, gross: EC(1000) }] });
  });
  it('one vehicle with a missing price makes the fleet incomplete, not the other vehicle', async () => {
    await clear(); await add({ gross: 1000 }); await add({ gross: null, v: V2 });
    const { all, one } = await costs();
    expect(one()).toMatchObject({ cost: EC(1000), costState: 'complete', costPerKm: EC(20) }); expect(one(V2)).toMatchObject({ cost: null, costState: 'unavailable' });
    expect(all).toMatchObject({ cost: null, knownCost: EC(1000), costState: 'partial', costPerKm: null });
  });
  it('nothing charged: zero cost, no cost per kilometre, and it says that there was no session', async () => {
    await clear(); await add({ gross: 500, state: 'interrupted' });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ sessions: 0, cost: EC(0), energyKwh: 0, estKm: 0, costPerKm: null, costState: 'no_sessions' });
  });
  it('two currencies are listed and never added, with or without a missing price', async () => {
    await clear(); await add({ gross: 1000 }); await add({ gross: 700, cur: 'USD', v: V2 }); await add({ gross: null });
    const { all, one } = await costs();
    expect(all).toMatchObject({ cost: null, knownCost: null, costPerKm: null, costState: 'mixed_currency', mixedCurrency: true, unpricedSessions: 1, amounts: [{ sessions: 1, gross: { amountMinor: 700, currency: 'USD' } }, { sessions: 1, gross: EC(1000) }] });
    expect(one(V2)).toMatchObject({ cost: { amountMinor: 700, currency: 'USD' }, costState: 'complete', mixedCurrency: false });
  });
  it('a currency without a price is not a price', async () => {
    await clear(); await add({ gross: null, cur: 'XCD' });
    expect((await costs()).all).toMatchObject({ cost: null, costState: 'unavailable', pricedSessions: 0 });
  });
  it('a session without a final reading: the cost is known, the energy and the kilometres are not', async () => {
    await clear(); await add({ gross: 1000 }); await add({ gross: 1000, kwh: null });
    const { all, one } = await costs();
    for (const x of [all, one()]) expect(x).toMatchObject({ cost: EC(2000), costState: 'complete', energyKwh: null, knownEnergyKwh: 10, sessionsWithoutEnergy: 1, estKm: null, costPerKm: null });
    await clear(); await add({ gross: 1000, kwh: null }); expect((await costs()).all).toMatchObject({ energyKwh: null, knownEnergyKwh: null });
  });
  it('a vehicle without an efficiency has no kilometres: not 0 km', async () => {
    await clear(); await add({ gross: 1000 }); await k.sys(`UPDATE vehicles SET km_per_kwh=NULL WHERE id='${V}'`);
    try { const { all, one } = await costs(); for (const x of [all, one()]) expect(x).toMatchObject({ cost: EC(1000), estKm: null, costPerKm: null }); } finally { await k.sys(`UPDATE vehicles SET km_per_kwh=5 WHERE id='${V}'`); }
  });

  it('the department and the statement tell the same: vehicle, department, statement and total agree in every case', async () => {
    const id = (await k.sys(`SELECT department_id d FROM vehicles WHERE id='${V}'`))[0].d;
    await k.sys(`UPDATE departments SET budget_minor=5000 WHERE id=$1`, [id]);
    await clear(); expect(await dept(id)).toMatchObject({ sessions: 0, spend: EC(0), spendState: 'no_sessions', usedPct: 0, overBudget: false }); expect(await lines()).toEqual([]);
    await add({ gross: 1000 }); await add({ gross: 0, v: V2 });
    expect(await dept(id)).toMatchObject({ sessions: 2, freeSessions: 1, spend: EC(1000), knownSpend: EC(1000), spendState: 'complete', usedPct: 20, overBudget: false, energyKwh: 20 });
    expect(await lines()).toEqual([expect.objectContaining({ sessions: 2, gross: EC(1000), net: EC(1000), tax: EC(0), costState: 'complete', unpricedSessions: 0, energyKwh: 20 })]);
    // One price missing: within the budget is not known any more.
    await add({ gross: null });
    expect(await dept(id)).toMatchObject({ sessions: 3, unpricedSessions: 1, spend: null, knownSpend: EC(1000), spendState: 'partial', usedPct: null, overBudget: null, energyKwh: 30 });
    const two = await lines(); expect(two).toHaveLength(2);
    expect(two.find((r: any) => r.gross)).toMatchObject({ sessions: 2, gross: EC(1000), costState: 'partial', unpricedSessions: 1 });
    expect(two.find((r: any) => !r.gross)).toMatchObject({ sessions: 1, gross: null, net: null, tax: null, costState: 'unavailable', unpricedSessions: 1, energyKwh: 10 });
    expect((await costs()).all).toMatchObject({ knownCost: EC(1000), unpricedSessions: 1, costState: 'partial' });
    // Already over it: that is known, whatever is missing.
    await add({ gross: 4500 }); expect(await dept(id)).toMatchObject({ spend: null, knownSpend: EC(5500), overBudget: true, usedPct: null });
    // Only sessions without a price; then only sessions in another currency.
    await clear(); await add({ gross: null }); expect(await dept(id)).toMatchObject({ spend: null, knownSpend: null, spendState: 'unavailable', overBudget: null });
    await clear(); await add({ gross: 700, cur: 'USD' }); expect(await dept(id)).toMatchObject({ spend: null, knownSpend: null, spendState: 'mixed_currency', otherCurrencySessions: 1, overBudget: null });
    await clear();
  });
});

describe('who can be given a vehicle', () => {
  const D = 'usr_fleetdriver', give = (userId = D, vehicleId = 'veh_gog_004', at: any = k) => at.post('/v1/fleet/assignments', U.fleetMgr, { vehicleId, userId, requiredSocPct: 80 });
  const open = async (v = 'veh_gog_004') => (await k.sys(`SELECT user_id FROM vehicle_assignments WHERE vehicle_id=$1 AND valid_to IS NULL`, [v])).map((r: any) => r.user_id);
  const asked = async (v = 'veh_gog_004') => k.ok(await k.get('/v1/fleet/readiness', U.fleetMgr)).data.find((x: any) => x.id === v);
  const audits = async () => Number((await k.sys(`SELECT count(*)::int n FROM audit_events WHERE action='fleet.vehicle.assigned' AND target_id='veh_gog_004'`))[0].n);

  it('REPRODUCED: a deactivated driver is refused with a reason, and the refusal changes nothing', async () => {
    k.ok(await give(), 201); const before = [await open(), await audits()]; expect(before[0]).toEqual([D]); expect((await asked()).assignment.driverActive).toBe(true);
    k.ok(await k.post(`/v1/users/${D}/deactivate`, U.admin, {}));
    const r = await give(); expect(r.status).toBe(422); expect(r.json.error.message).toMatch(/deactivated/); expect(r.json.error.details).toEqual({ reason: 'driver_inactive' });
    expect([await open(), await audits()]).toEqual(before);
    expect(k.ok(await k.get('/v1/fleet/drivers', U.fleetMgr)).data.some((d: any) => d.id === D)).toBe(false);
    // The rule for what he already has: the record stays, the vehicle asks for a person.
    expect(await asked()).toMatchObject({ readiness: 'ACTION REQUIRED', reason: expect.stringMatching(/another driver/), assignment: { userId: D, driverActive: false } });
    k.ok(await k.post(`/v1/users/${D}/reactivate`, U.admin, {})); k.h.advance(1000);
    k.ok(await give(), 201); expect((await asked()).assignment.driverActive).toBe(true);
  });
  it('a driver whose role was withdrawn keeps the history and gets nothing new', async () => {
    const n = (await k.sys(`SELECT count(*)::int n FROM vehicle_assignments WHERE user_id='${D}'`))[0].n;
    const [m] = await k.sys(`DELETE FROM memberships WHERE user_id='${D}' AND tenant_id='ten_gog' AND role='fleet_driver' RETURNING granted_by`);
    try {
      const r = await give(); expect([r.status, r.json.error.details?.reason]).toEqual([422, 'not_a_driver']); expect((await asked()).assignment.driverActive).toBe(false);
      expect((await k.sys(`SELECT count(*)::int n FROM vehicle_assignments WHERE user_id='${D}'`))[0].n).toBe(n);
    } finally { await k.sys(`INSERT INTO memberships (tenant_id,user_id,role,granted_by) VALUES ('ten_gog','${D}','fleet_driver',$1)`, [m.granted_by]); }
  });
  it('an erased account is refused too', async () => {
    await k.sys(`UPDATE users SET erased_at=now() WHERE id='${D}'`); try { expect((await give()).json.error.details).toEqual({ reason: 'driver_inactive' }); } finally { await k.sys(`UPDATE users SET erased_at=NULL WHERE id='${D}'`); }
  });
  it.skipIf(!PG)('PostgreSQL: a deactivation that is under way is waited for, and then seen', async () => {
    const other = await secondInstance(k.h); let done!: () => void; const held = new Promise<void>((r) => { done = r; });
    try {
      let locked!: () => void; const ready = new Promise<void>((r) => { locked = r; });
      const off = other.deps.db.sys(async (q: any) => { await q.query(`UPDATE users SET disabled_at=now() WHERE id='${D}'`); locked(); await held; });
      await ready; const before = await audits(); const asking = give(); await new Promise((r) => setTimeout(r, 300)); expect(await audits()).toBe(before); done(); await off;
      expect((await asking).json.error.details).toEqual({ reason: 'driver_inactive' }); expect(await audits()).toBe(before);
    } finally { done(); await k.sys(`UPDATE users SET disabled_at=NULL WHERE id='${D}'`); await other.close?.(); }
  });
});
