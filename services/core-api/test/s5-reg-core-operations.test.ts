// Stage 5, regression of Tropos Operations by an independent tester role (an AI): what is open stays visible, commands and refunds once, sums agree. SYNTHETIC only.
// Cases O01 to O18, written down before the first run. PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { secondInstance, U } from './helpers';
import { DAY, kit, MIN, PG, type Kit } from './s5-reg-core-kit';

let k: Kit, charger = '';
beforeAll(async () => { k = await kit(); charger = (await k.sys(`SELECT id FROM chargers WHERE tenant_id='ten_reap' AND lifecycle='live' ORDER BY id LIMIT 1`))[0].id; });
afterAll(async () => { await k.h.close(); });
const FINANCE = 'finance.controller@example.invalid';

describe('long lists', () => {
  it('O01: every session of the network is reached page by page, once', async () => {
    const all = (await k.sys(`SELECT s.id FROM charging_sessions s JOIN sites t ON t.id=s.site_id WHERE s.tenant_id='ten_reap'`)).map((x: any) => x.id).sort(), got: string[] = []; let before: string | null = null;
    do { const p: any = k.ok(await k.get(`/v1/sessions?scope=tenant&limit=60${before ? `&before=${encodeURIComponent(before)}` : ''}`, U.operator)); got.push(...p.data.map((x: any) => x.id)); before = p.nextBefore; } while (before);
    expect(all.length).toBeGreaterThan(120); expect(new Set(got).size).toBe(got.length); expect(got.sort()).toEqual(all);
  });
  it('O02 O03 O04: an old open job, an old open report and an old open alarm stay in the list behind hundreds of finished ones', async () => {
    await k.sys(`INSERT INTO work_orders (id,tenant_id,charger_id,site_id,kind,title,state,created_by,created_at) SELECT 'wo_s5_'||n,'ten_reap',$1,(SELECT site_id FROM chargers WHERE id=$1),'corrective','SYNTHETIC',CASE WHEN n=1 THEN 'open' ELSE 'cancelled' END,'usr_operator','2026-01-01'::timestamptz + make_interval(days=>n) FROM generate_series(1,260) n`, [charger]);
    await k.sys(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,description,state,created_at) SELECT 'sup_s5_'||n,'ten_reap','usr_driver','app','SYNTHETIC',CASE WHEN n=1 THEN 'waiting' ELSE 'resolved' END,'2026-01-01'::timestamptz + make_interval(days=>n) FROM generate_series(1,260) n`);
    await k.sys(`INSERT INTO alarms (id,tenant_id,charger_id,severity,message,source,raised_at,cleared_at) SELECT 'alm_s5_'||n,'ten_reap',$1,'major','SYNTHETIC','reported',$2::timestamptz - make_interval(days=>CASE WHEN n=1 THEN 200 ELSE 1 END),CASE WHEN n=1 THEN NULL ELSE $2::timestamptz END FROM generate_series(1,260) n`, [charger, k.at(0)]);
    for (const [path, id] of [['/v1/work-orders', 'wo_s5_1'], ['/v1/support/cases', 'sup_s5_1'], ['/v1/chargers/alarms', 'alm_s5_1']]) { const r = k.ok(await k.get(path!, U.operator)); expect(r.data.some((x: any) => x.id === id), path).toBe(true); expect(r.truncated, path).toBe(true); }
  });
  it('O05 O06: no limit on payments with an unknown outcome, or on chargers', async () => {
    await k.sys(`INSERT INTO payments (id,tenant_id,user_id,provider,amount_minor,currency,status,created_at) SELECT 'pay_s5_'||n,'ten_reap','usr_driver','pay.sandbox',1000,'XCD','authorised',$1 FROM generate_series(1,320) n`, [k.at(-DAY)]); expect(k.ok(await k.get('/v1/payments/unconfirmed?tenantId=ten_reap', U.operator)).data).toHaveLength(320);
    await expect(k.sys(`DELETE FROM payments WHERE id LIKE 'pay_s5_%'`)).rejects.toThrow(/payment/i); // the database keeps payments; the later sums do not count what was not taken
    await k.sys(`INSERT INTO chargers (id,tenant_id,site_id,ocpp_id,protocol,adapter,lifecycle) SELECT 'chg_s5_'||n,'ten_green',(SELECT id FROM sites WHERE tenant_id='ten_green' ORDER BY id LIMIT 1),'S5-'||n,'sim','sim.ocpp16','registered' FROM generate_series(1,620) n`); const r = k.ok(await k.get('/v1/chargers', U.greenOp)).data; expect(r.filter((x: any) => x.id.startsWith('chg_s5_'))).toHaveLength(620);
  });
});

describe('chargers', () => {
  it('O08: a command by a double click is one; without an answer it is unknown, not done; another operator has no charger', async () => {
    const send = (key: string, as = U.operator) => k.post(`/v1/chargers/${charger}/commands`, as, { command: 'hard_reset', idempotencyKey: key }), a = k.ok(await send('s5-reset-0001'), 202), b = k.ok(await send('s5-reset-0001'), 202); expect(b.id).toBe(a.id); expect((await k.sys(`SELECT count(*)::int n FROM charger_commands WHERE charger_id=$1`, [charger]))[0].n).toBe(1);
    expect((await send('s5-reset-0001', U.greenOp)).status).toBe(404); await k.sys(`UPDATE chargers SET last_seen_at=$2 WHERE id=$1`, [charger, k.at(-DAY)]); expect(k.ok(await send('s5-reset-0002'), 202).state).toBe('timeout');
  });
  it('O10: a silent charger is missing data and no outage, a reported fault is; the groups add up to the chargers in operation', async () => {
    await k.sys(`UPDATE chargers SET last_seen_at=$1 WHERE tenant_id='ten_reap'`, [k.at(0)]); const ids = (await k.sys(`SELECT c.id FROM chargers c JOIN sites s ON s.id=c.site_id WHERE c.tenant_id='ten_reap' AND c.lifecycle='live' AND s.lifecycle='live' ORDER BY c.id`)).map((x: any) => x.id);
    await k.sys(`UPDATE connectors SET status='available' WHERE tenant_id='ten_reap' AND status<>'planned'`); await k.sys(`UPDATE alarms SET cleared_at=$1 WHERE cleared_at IS NULL AND tenant_id='ten_reap'`, [k.at(0)]);
    await k.sys(`UPDATE chargers SET last_seen_at=$2 WHERE id=$1`, [ids[0], k.at(-20 * MIN)]); await k.sys(`UPDATE connectors SET status='faulted', status_observed_at=$2 WHERE charger_id=$1 AND connector_no=1`, [ids[1], k.at(0)]);
    const e = k.ok(await k.get('/v1/intelligence/evidence/operations.chargers:ten_reap', U.operator)), said = e.statements.map((s: any) => s.text), of = (id: string) => e.statements.filter((s: any) => s.subject?.id === id).map((s: any) => s.text).join(' ');
    expect(of(ids[0])).toMatch(/missing data|not evidence of an outage/i); expect(of(ids[1])).toMatch(/fault/i); expect(of(ids[1])).not.toMatch(/missing data/i); expect(said.join(' ')).toContain(String(ids.length));
    const listed = k.ok(await k.get('/v1/chargers', U.operator)).data.find((c: any) => c.id === ids[0]); expect(listed.connectors.every((c: any) => !['available', 'inuse'].includes(c.status))).toBe(true); // never "available" when nobody has heard from it
  });
});

describe('money of the operator', () => {
  it('O09: a refund never exceeds what was taken, needs the right to it, and one key gives one', async () => {
    const pay = (await k.sys(`SELECT id, amount_minor::int a FROM payments WHERE tenant_id='ten_reap' AND status='captured' AND provider='wallet' ORDER BY id LIMIT 1`))[0], back = (amountMinor: number, key: string, as = U.operator) => k.post(`/v1/payments/${pay.id}/refunds`, as, { amountMinor, reason: 'SYNTHETIC', idempotencyKey: key });
    const w = async () => Number((await k.sys(`SELECT balance_minor b FROM wallets w JOIN payments p ON p.user_id=w.user_id WHERE p.id=$1`, [pay.id]))[0].b), was = await w();
    k.ok(await back(100, 's5-back-0001'), 201); k.ok(await back(100, 's5-back-0001'), 201); expect((await back(200, 's5-back-0001')).status).toBe(409); expect((await back(pay.a - 99, 's5-back-0002')).status).toBe(422); k.ok(await back(pay.a - 100, 's5-back-0003'), 201); expect((await back(1, 's5-back-0004')).status).toBe(409); expect(await w() - was).toBe(pay.a);
    expect((await back(1, 's5-back-0005', U.orgAdmin)).status).toBe(404); expect((await k.sys('SELECT status FROM payments WHERE id=$1', [pay.id]))[0].status).toBe('refunded');
  });
  it.runIf(PG)('O09 PostgreSQL, two instances: two refunds with different keys at the same moment do not give back more than was taken', async () => {
    const two = await secondInstance(k.h); try {
      for (const u of [U.operator, FINANCE]) await k.h.token(u); const pays = await k.sys(`SELECT id, amount_minor::int a FROM payments WHERE tenant_id='ten_reap' AND status='captured' AND provider='wallet' ORDER BY id LIMIT 4`);
      for (const p of pays) { const r = await Promise.all([0, 1, 2, 3].map((i) => (i % 2 ? k.h : two).req('POST', `/v1/payments/${p.id}/refunds`, { as: i % 2 ? U.operator : FINANCE, body: { amountMinor: Math.ceil(p.a * 0.6), reason: 'SYNTHETIC', idempotencyKey: `s5-two-${p.id}-${i}` } }))); expect(r.map((x) => x.status).sort()).toEqual([201, 422, 422, 422]);
        expect((await k.sys(`SELECT coalesce(sum(amount_minor),0)::int s FROM ledger_entries WHERE payment_id=$1 AND kind='refund'`, [p.id]))[0].s).toBe(Math.ceil(p.a * 0.6)); }
    } finally { await two.close(); }
  });
  it('O11: the report of the period is the sum of its sessions, the days add up to it, the journal balances', async () => {
    const from = '2026-10-01', to = '2026-11-20', r = k.ok(await k.get(`/v1/reports/operator?from=${from}&to=${to}`, U.operator)), own = (await k.sys(`SELECT count(*)::int n, sum(gross_minor)::bigint g, sum(net_minor)::bigint net, sum(tax_minor)::bigint tax FROM charging_sessions WHERE tenant_id='ten_reap' AND state='completed' AND ended_at >= '2026-10-01T04:00:00Z' AND ended_at < '2026-11-20T04:00:00Z'`))[0];
    const sum = (f: (s: any) => number) => r.sites.reduce((a: number, s: any) => a + f(s), 0); expect([sum((s) => s.sessions), sum((s) => s.gross.amountMinor), sum((s) => s.net.amountMinor), sum((s) => s.tax.amountMinor)]).toEqual([own.n, Number(own.g), Number(own.net), Number(own.tax)]); expect(Number(own.net) + Number(own.tax)).toBe(Number(own.g));
    const d = k.ok(await k.get('/v1/reports/sessions-daily?days=30', U.operator)), back = (await k.sys(`SELECT count(*)::int n, sum(gross_minor)::bigint g FROM charging_sessions WHERE tenant_id='ten_reap' AND state='completed' AND ended_at >= $1`, [`${d.days[0].day}T04:00:00Z`]))[0];
    expect(d.days.reduce((a: number, x: any) => a + x.sessions, 0)).toBe(back.n); expect(d.days.reduce((a: number, x: any) => a + x.amounts.reduce((b: number, y: any) => b + y.gross.amountMinor, 0), 0)).toBe(Number(back.g)); expect(d.days).toHaveLength(30);
    expect(k.ok(await k.get(`/v1/accounting/journal?tenantId=ten_reap&from=${from}&to=${to}`, U.operator)).balanced).toBe(true);
  });
  it('O14: a price is not set for yesterday; a planned price keeps its day when another is set before it, and one is in force', async () => {
    const set = (energyPriceMinorPerKwh: number, ms?: number) => k.post('/v1/sites/reap-true-blue/tariffs', U.operator, { energyPriceMinorPerKwh, reason: 'SYNTHETIC', ...(ms == null ? {} : { effectiveFrom: k.at(ms) }) }); expect((await set(50, -DAY)).status).toBe(422); k.ok(await set(210, 3 * DAY), 201); k.ok(await set(205, DAY), 201); k.ok(await set(201), 201);
    const at = async () => { const t = k.ok(await k.get('/v1/tariffs?siteId=reap-true-blue', U.operator)).data; expect(t.filter((x: any) => x.current)).toHaveLength(1); return t.find((x: any) => x.current).energyPriceMinorPerKwh; }, seen = [await at()]; for (const d of [1, 2]) { k.h.advance(d * DAY + MIN); seen.push(await at()); } expect(seen).toEqual([201, 205, 210]);
  });
});

describe('fleet and jobs', () => {
  it('O12 O13 O17: one driver for a vehicle, no driver of others; unknown capacity is unknown; a vehicle that charges is not archived', async () => {
    const give = (userId: string, vehicleId = 'veh_gog_003') => k.post('/v1/fleet/assignments', U.fleetMgr, { vehicleId, userId, requiredSocPct: 80 }); expect((await give('usr_shuttle')).status).toBe(422); expect((await give('usr_fleetdriver', 'veh_coral_s1')).status).toBe(404); k.ok(await give('usr_fleetdriver'), 201); k.h.advance(1000); k.ok(await give('usr_fleetdriver'), 201);
    expect((await k.sys(`SELECT count(*)::int n FROM vehicle_assignments WHERE vehicle_id='veh_gog_003' AND valid_to IS NULL`))[0].n).toBe(1); for (const d of k.ok(await k.get('/v1/fleet/depots', U.fleetMgr)).data) expect([d.capacityKw, d.headroomKw]).toEqual([null, null]);
    await k.sys(`UPDATE chargers SET last_seen_at=$1`, [k.at(0)]); await k.sys(`UPDATE connectors SET status='available' WHERE status='faulted'`); const s = k.ok(await k.post('/v1/sessions', U.fleetDriver, { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_gog_003', paymentMethod: 'fleet_account', idempotencyKey: 's5-fleet-0001' }), 201); expect(s.state, s.failureReason).toBe('authorising'); expect((await k.post('/v1/fleet/vehicles/veh_gog_003/archive', U.fleetMgr)).status).toBe(409);
    k.h.advance(MIN); await k.h.svc.tick(); const end = k.ok(await k.post(`/v1/sessions/${s.id}/stop`, U.fleetDriver)); expect(end.state).toBe('completed'); k.ok(await k.post('/v1/fleet/vehicles/veh_gog_003/archive', U.fleetMgr)); const costs = k.ok(await k.get('/v1/fleet/costs', U.fleetMgr)).data; expect(costs.find((x: any) => x.vehicleId === 'veh_gog_003').sessions).toBeGreaterThan(0);
    expect(k.ok(await k.get('/v1/fleet/readiness', U.fleetMgr)).data.some((x: any) => x.id === 'veh_gog_003')).toBe(false);
  });
  it('O15 O16: a job is closed with what was found, and not opened again; a report goes to somebody of the same organisation who may', async () => {
    const w = 'wo_s5_1', state = (s: string, x = {}) => k.post(`/v1/work-orders/${w}/state`, U.operator, { state: s, ...x }); k.ok(await state('in_progress')); expect((await state('done')).status).toBe(422); k.ok(await state('done', { findings: 'SYNTHETIC: cable changed' })); for (const s of ['open', 'in_progress', 'cancelled']) expect((await state(s)).status, s).toBe(409);
    const give = (userId: string, expectedAssigneeUserId?: string | null) => k.post('/v1/support/cases/sup_s5_1/assign', U.operator, { userId, ...(expectedAssigneeUserId === undefined ? {} : { expectedAssigneeUserId }) }); expect((await give('usr_green_op')).status).toBe(422); expect((await give('usr_driver')).status).toBe(422); k.ok(await give('usr_finance', null)); expect((await give('usr_operator', null)).status).toBe(409);
  });
});
