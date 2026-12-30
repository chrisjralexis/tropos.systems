// Stage 5, regression by an independent tester role (an AI): the defects that it confirmed. Each test states what is expected; every one FAILED on 3b3157c and
// passes since the corrections (docs/qa/stage5-regression.md has the numbers). SYNTHETIC only. PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { secondInstance, U } from './helpers';
import { FieldStore, memoryKV, type WorkPackage } from '../../../apps/field/src/offline';
import { createTransport } from '../../../apps/field/src/transport';
import { compare, DAY, fieldTeam, gateway, kit, megawatts, MIN, official, PG, publish, solarDiesel, type Kit } from './s5-reg-core-kit';

let k: Kit, f: Awaited<ReturnType<typeof fieldTeam>>, local = '', other = '';
beforeAll(async () => { k = await kit(); f = await fieldTeam(k); local = await k.person('local', 'ten_reap', 'charge_operator', ['reap-grand-anse']); other = (await k.sys(`SELECT s.id FROM charging_sessions s JOIN payments p ON p.session_id=s.id WHERE s.tenant_id='ten_reap' AND s.site_id<>'reap-grand-anse' AND s.state='completed' AND p.status='captured' AND p.provider='wallet' ORDER BY s.id LIMIT 1`))[0].id; });
afterAll(async () => { await k.h.close(); });
const twice = async (work: (two: Awaited<ReturnType<typeof secondInstance>>) => Promise<void>) => { const two = await secondInstance(k.h); try { await work(two); } finally { await two.close(); } };

describe('Core: access', () => {
  it('D01 HIGH: one platform administrator cannot make another one a member of a customer', async () => {
    const r = await k.post('/v1/memberships', U.admin, { userId: 'usr_admin2', tenantId: 'ten_harbour', role: 'energy_manager' }); await k.h.forget('admin2@example.invalid'); const seen = (await k.get('/v1/energy/sites/esite_harbour_cold', 'admin2@example.invalid')).status; await k.sys(`DELETE FROM memberships WHERE user_id='usr_admin2' AND tenant_id='ten_harbour'`); expect([r.status, seen]).toEqual([403, 403]);
  });
  it('D01 HIGH: one platform administrator cannot make a member of a customer a platform administrator', async () => {
    const r = await k.post('/v1/memberships', U.admin, { userId: 'usr_energymgr', tenantId: 'ten_platform', role: 'platform_admin' }); await k.sys(`DELETE FROM memberships WHERE user_id='usr_energymgr' AND tenant_id='ten_platform'`); await k.h.forget(U.energyMgr); expect(r.status).toBe(403);
  });
  describe('D02 MEDIUM: an operator for one site gets only this site', () => {
    const pay = async () => (await k.sys('SELECT id FROM payments WHERE session_id=$1', [other]))[0].id;
    it('reads no session, receipt or payment of another site', async () => { const list = k.ok(await k.get('/v1/sessions?scope=tenant&limit=100', local)).data; expect([...new Set(list.map((s: any) => s.siteId))]).toEqual(['reap-grand-anse']); expect([(await k.get(`/v1/sessions/${other}`, local)).status, (await k.get(`/v1/payments/${await pay()}`, local)).status]).toEqual([404, 404]); });
    it('neither does the owner of one site, a role that Operations describes as "Sees charging at their own sites"', async () => { const so = await k.person('host1', 'ten_reap', 'site_owner', ['reap-grand-anse']); expect(k.ok(await k.get('/v1/chargers', so)).data).toHaveLength(1); expect([...new Set(k.ok(await k.get('/v1/sessions?scope=tenant&limit=100', so)).data.map((s: any) => s.siteId))]).toEqual(['reap-grand-anse']); });
    it('pays back no payment of another site', async () => { expect((await k.post(`/v1/payments/${await pay()}/refunds`, local, { amountMinor: 1, reason: 'SYNTHETIC', idempotencyKey: 's5-local-0001' })).status).toBe(404); });
    it('sets no price for another site', async () => { expect((await k.post('/v1/sites/reap-airport/tariffs', local, { energyPriceMinorPerKwh: 1, reason: 'SYNTHETIC', effectiveFrom: k.at(9 * DAY) })).status).toBe(404); });
    it('gets no report about another site', async () => { expect(k.ok(await k.get('/v1/reports/operator?from=2026-10-01&to=2026-11-20', local)).sites.map((s: any) => s.siteId ?? s.id)).toEqual(['reap-grand-anse']); });
  });
  it('D02 MEDIUM: whoever answers for one facility does not give a company access to another one', async () => {
    const own = await k.person('owner1', 'ten_harbour', 'energy_owner', ['esite_nowhere']); expect((await k.get('/v1/energy/sites/esite_harbour_cold', own)).status).toBe(404);
    const d = k.ok(await k.post('/v1/service-delegations', f.svc, { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'], activities: ['inspection'], effectiveFrom: k.at(-DAY), expiresAt: k.at(9 * DAY) }), 201); expect((await k.post(`/v1/service-delegations/${d.id}/decision`, own, { decision: 'approve' })).status).not.toBe(200);
  });
  it('D09 MEDIUM: an account that Tropos has suspended is not opened again by the organisation', async () => {
    k.ok(await k.post('/v1/platform/users/usr_fleetmgr/suspend', U.admin, { reason: 'SYNTHETIC suspicion' })); const r = await k.post('/v1/users/usr_fleetmgr/reactivate', U.orgAdmin); await k.sys(`UPDATE users SET disabled_at=NULL WHERE id='usr_fleetmgr'`); expect(r.status).toBe(403);
  });
  it('D10 MEDIUM: an invitation ends with the right of the person who sent it', async () => {
    const boss = await k.person('boss', 'ten_gog', 'org_admin'), inv = k.ok(await k.post('/v1/invitations', boss, { tenantId: 'ten_gog', email: 's5.friend@example.invalid', role: 'org_admin' }), 201); k.ok(await k.post('/v1/memberships/revoke', U.orgAdmin, { userId: 'usr_s5_boss', tenantId: 'ten_gog', role: 'org_admin' })); expect((await k.post('/v1/invitations/accept', undefined, { token: inv.token, displayName: 'SYNTHETIC friend' })).status).toBe(422);
  });
  it('D15 LOW: a removal that found nothing is not recorded as done', async () => { expect((await k.post('/v1/memberships/revoke', U.orgAdmin, { userId: 'usr_fleetdriver', tenantId: 'ten_gog', role: 'org_admin' })).status).toBe(404); expect((await k.sys(`SELECT count(*)::int n FROM audit_events WHERE action='membership.revoked' AND target_id='usr_fleetdriver'`))[0].n).toBe(0); });
  it('D17 LOW: a file name that is not well written is refused and is no error of the server', async () => { const v = await f.visit('t1'), r = await k.h.app.request(`/v1/documents/upload?ownerType=service_visit&ownerId=${v}&kind=inspection_report`, { method: 'POST', headers: { authorization: `Bearer ${await k.h.token(f.t1)}`, 'content-type': 'application/pdf', 'x-filename': '%E0%A4%A', 'idempotency-key': 's5-name-0001' }, body: '%PDF-1.4 SYNTHETIC' }); expect(r.status).toBeLessThan(500); });
  it('D21 LOW: the action of a rejected approval is written as a word', async () => { const a = k.ok(await k.post('/v1/platform/approvals', U.admin, { kind: 'tenant_suspend', tenantId: 'ten_green', reason: 'SYNTHETIC reason for this' }), 201); k.ok(await k.post(`/v1/platform/approvals/${a.id}/decide`, 'admin2@example.invalid', { decision: 'reject', note: 'SYNTHETIC no' })); const actions = (await k.sys('SELECT action FROM audit_events WHERE target_id=$1', [a.id])).map((x: any) => x.action); expect(actions).toContain('platform.approval.rejected.tenant_suspend'); });
  it.runIf(PG)('D20 LOW PostgreSQL: two administrators who remove each other at once leave one', async () => {
    const [a, b] = [await k.person('adm1', 'ten_green', 'org_admin'), await k.person('adm2', 'ten_green', 'org_admin')]; await k.sys(`DELETE FROM memberships WHERE tenant_id='ten_green' AND role='org_admin' AND user_id NOT LIKE 'usr_s5_%'`); for (const x of [a, b]) await k.h.token(x);
    await twice(async (two) => { await Promise.all([k.h.req('POST', '/v1/memberships/revoke', { as: a, body: { userId: 'usr_s5_adm2', tenantId: 'ten_green', role: 'org_admin' } }), two.req('POST', '/v1/memberships/revoke', { as: b, body: { userId: 'usr_s5_adm1', tenantId: 'ten_green', role: 'org_admin' } })]); }); expect((await k.sys(`SELECT count(*)::int n FROM memberships WHERE tenant_id='ten_green' AND role='org_admin'`))[0].n).toBeGreaterThan(0);
  });
});

describe('Field', () => {
  it('D04 MEDIUM: work of a technician who left before it arrived is kept for the supervisor', async () => {
    const v = await f.visit('t2'); await k.sys(`UPDATE memberships SET role='dispatcher' WHERE user_id='usr_s5_t2'`); await k.h.forget(f.t2);
    const n = f.note(v, 'SYNTHETIC burnt smell'), r = await f.send(f.t2, n); expect(r.status, JSON.stringify(r.json)).toBe(200); expect(r.json.results[0].result).toBe('quarantined'); expect(JSON.stringify(k.ok(await k.get('/v1/field/sync/exceptions', f.sup)).data)).toContain('SYNTHETIC burnt smell');
  });
  it('D08 MEDIUM: the supervisor hears of a photo that did not arrive because the visit was called off', async () => {
    const v = await f.visit('t1'); k.ok(await f.act(v, U.energyMgr, 'cancel', { note: 'SYNTHETIC: closed today' })); 
    // The real store and the real transport of the phone: the photo was taken while the visit was in progress, and is sent after it was called off.
    const store = new FieldStore(memoryKV(), 'usr_s5_t1', () => k.h.deps.now()), transport = createTransport({ api: '', bearer: () => k.h.token(f.t1), fetch: ((u: string, i: RequestInit) => k.h.app.request(u, i)) as typeof fetch });
    await store.savePackage({ visit: { id: v, version: 3, state: 'in_progress' }, expiresAt: k.at(DAY) } as unknown as WorkPackage);
    await store.enqueueEvidence(v, new Blob(['%PDF-1.4 SYNTHETIC'], { type: 'application/pdf' }), 'burnt.pdf', 'application/pdf', { kind: 'defect', text: 'SYNTHETIC burnt connector', recordedAt: k.at(0) });
    await store.flush(transport); const found = k.ok(await k.get('/v1/field/sync/exceptions', f.sup)).data.filter((x: any) => x.visitId === v);
    expect(found).toHaveLength(1); expect(JSON.stringify(found[0].payload)).toContain('SYNTHETIC burnt connector [A file belongs to this and was not accepted: burnt.pdf.'); expect((await store.kept()).map((o) => o.kind)).toEqual(['evidence']); expect((await store.attention())[0]!.result).toBe('upload_failed');
  });
  it('D16 LOW: nobody sends back or closes the own visit', async () => { const v = await f.visit('sup'); k.ok(await f.act(v, f.sup, 'submit')); expect((await f.act(v, f.sup, 'request_changes', { note: 'SYNTHETIC own' })).status).toBe(403); });
});

describe('Transition: a comparison only of what is alike', () => {
  it('D05 MEDIUM: a yearly file about capacity does not turn twelve months of generation into a yearly dataset', async () => {
    await publish(k, 'BB', 'generation', '2022', solarDiesel(100, 900)); for (let m = 1; m <= 12; m++) await publish(k, 'LC', 'generation', `2022-${String(m).padStart(2, '0')}`, solarDiesel(10, 90)); const q = 'period=2022&jurisdictions=BB,LC', of = (r: any) => r.comparability.re_generation_share.comparable; expect(of(await compare(k, q))).toBe(false); await publish(k, 'LC', 'capacity', '2022', megawatts(20, 80)); expect(of(await compare(k, q))).toBe(false);
  }, 60_000);
  it('D06 MEDIUM: a year that has not ended is not compared, and is not the year that a page opens with', async () => {
    for (const p of ['2026', '2031']) for (const c of ['BB', 'LC']) await publish(k, c, 'generation', p, solarDiesel(300, 700)); const open = k.ok(await k.get('/v1/transition/regional', official('BB', 2))); expect(open.period).toBe('2025'); expect((await compare(k, 'period=2026')).comparability.re_generation_share.comparable).toBe(false); expect((await compare(k, 'period=2031')).comparability.re_generation_share.comparable).toBe(false);
  });
});

describe('Edge', () => {
  it('D07 MEDIUM: a day of readings every ten seconds is complete, or says that it is not', async () => {
    const g = await gateway(k, 10); k.ok(await g.enrol(), 201); k.ok(await g.approve()); await g.map(); await k.sys(`INSERT INTO edge_observations (tenant_id,energy_site_id,gateway_id,device_id,parameter,value,unit,quality,observed_at,collected_at,received_at,batch_id,profile)
      SELECT 'ten_harbour','esite_harbour_cold',$1,'edev_harbour_inv1',p,CASE WHEN p='ac_energy_total_kwh' THEN n*0.05 ELSE 1 END,'kW','good',t,t,t,'s5','synthetic.inverter@1' FROM generate_series(0,8639) n, unnest(ARRAY['ac_energy_total_kwh','ac_power_kw','dc_power_kw','grid_voltage_v']) p, LATERAL (SELECT $2::timestamptz - interval '1 day' + n*interval '10 seconds' + interval '5 seconds' AS t) x`, [g.id, k.at(0)]);
    const r = k.ok(await k.get('/v1/edge/observations?energySiteId=esite_harbour_cold', U.energyMgr)); expect(r.truncated === true || r.counters[0].observedKwh > 431, `${r.data.length} rows, last ${r.data.at(-1).observedAt} of ${r.to}, ${r.counters[0].observedKwh} kWh`).toBe(true);
  });
});

describe('Driver', () => {
  it('D03 MEDIUM: whoever takes the consent back gets rid of all telemetry of the vehicle, also of an earlier consent', async () => {
    const n = async () => (await k.sys(`SELECT count(*)::int n FROM vehicle_telemetry WHERE vehicle_id='veh_kona'`))[0].n; expect(await n()).toBeGreaterThan(0); const c = k.ok(await k.post('/v1/consents', U.driver, { vehicleId: 'veh_kona', provider: 'sim.oem', scopes: ['soc'] }), 201); k.ok(await k.post(`/v1/consents/${c.id}/revoke`, U.driver)); expect(await n()).toBe(0);
  });
  it('D11 MEDIUM: an old open report stays in the own list', async () => { await k.sys(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,description,state,created_at) SELECT 'sup_s5d_'||n,'ten_reap','usr_driver','app','SYNTHETIC',CASE WHEN n=1 THEN 'waiting' ELSE 'resolved' END,'2026-06-01'::timestamptz + make_interval(days=>n) FROM generate_series(1,60) n`); const r = k.ok(await k.get('/v1/support/cases/mine', U.driver)); expect(r.data.some((x: any) => x.id === 'sup_s5d_1')).toBe(true); });
  it('D19 LOW: the number of unread messages is that of all messages', async () => { await k.sys(`INSERT INTO notifications (id,user_id,kind,title,body,created_at) SELECT 'ntf_s5_'||n,'usr_drv_01','session','SYNTHETIC','SYNTHETIC',$1 FROM generate_series(1,130) n`, [k.at(0)]); const all = (await k.sys(`SELECT count(*)::int n FROM notifications WHERE user_id='usr_drv_01' AND read_at IS NULL`))[0].n; expect(k.ok(await k.get('/v1/notifications', U.synth1)).unread).toBe(all); });
  it.runIf(PG)('D12 MEDIUM PostgreSQL: four requests at once for one session make one', async () => {
    const ids = (await k.sys(`SELECT s.id FROM charging_sessions s JOIN payments p ON p.session_id=s.id WHERE s.user_id='usr_driver' AND s.state='completed' AND p.status='captured' AND NOT EXISTS (SELECT 1 FROM support_cases c WHERE c.session_id=s.id) ORDER BY s.id LIMIT 5`)).map((x: any) => x.id); await k.h.token(U.driver); expect(ids.length).toBeGreaterThan(2);
    await twice(async (two) => { for (const id of ids) await Promise.all([0, 1, 2, 3].map((i) => (i % 2 ? k.h : two).req('POST', `/v1/sessions/${id}/refund-request`, { as: U.driver, body: { amountMinor: 1, reason: 'SYNTHETIC wrong' } }))); }); expect((await k.sys(`SELECT count(*)::int n FROM support_cases WHERE session_id = ANY($1) AND state NOT IN ('resolved','closed') GROUP BY session_id`, [ids])).map((x: any) => x.n)).toEqual(ids.map(() => 1));
  });
});

describe('Operations', () => {
  it('D11 MEDIUM: refused field work and deliveries of a charger that nobody has looked at do not fall out of the list without a word', async () => {
    await k.sys(`INSERT INTO field_sync_operations (op_id,tenant_id,user_id,kind,result,reason,payload,received_at) SELECT 'op_s5d_'||lpad(n::text,5,'0'),'ten_reap','usr_s5_t1','observation.create','quarantined','SYNTHETIC','{}',$1::timestamptz - make_interval(mins=>n) FROM generate_series(1,510) n`, [k.at(0)]);
    await k.sys(`INSERT INTO csms_transactions (id,source,station_id,tenant_id,charger_id,csms_tx_id,state,reconciliation,created_at) SELECT 'ctx_s5d_'||n,'SYNTHETIC','S5','ten_reap',(SELECT id FROM chargers WHERE tenant_id='ten_reap' LIMIT 1),'t'||n,'ended','unmatched',$1::timestamptz - make_interval(mins=>n) FROM generate_series(1,230) n`, [k.at(0)]);
    const a = k.ok(await k.get('/v1/field/sync/exceptions', f.sup)), b = k.ok(await k.get('/v1/csms/transactions', U.operator)); expect([a.truncated === true || a.data.length >= 510, b.truncated === true || b.data.length >= 230], `${a.data.length} of 510 or more, ${b.data.length} of 230`).toEqual([true, true]);
  });
  it('D13 MEDIUM: a payment of the evening of 30 November has this day in the journal of November', async () => {
    const p = (await k.sys(`SELECT id, receipt_number r FROM payments WHERE tenant_id='ten_reap' AND status='captured' ORDER BY id LIMIT 1`))[0]; await k.sys(`UPDATE payments SET created_at='2026-12-01T00:30:00Z' WHERE id=$1`, [p.id]);
    const j = k.ok(await k.get('/v1/accounting/journal?tenantId=ten_reap&from=2026-11-01&to=2026-12-01', U.operator)); expect(j.lines.length).toBeGreaterThan(0); expect(j.lines.filter((l: any) => l.date > '2026-11-30')).toEqual([]);
  });
  it('D14 MEDIUM: the load of a depot is that of the vehicles that charge there', async () => {
    await k.sys('UPDATE chargers SET last_seen_at=$1', [k.at(0)]); k.ok(await k.post('/v1/fleet/depots/dpt_tanteen_depot', U.fleetMgr, { siteId: 'gog-ministerial', capacityKw: 40 })); const s = k.ok(await k.post('/v1/sessions', U.fleetDriver, { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_gog_001', paymentMethod: 'fleet_account', idempotencyKey: 's5-depot-0001' }), 201); expect(s.state).toBe('authorising'); k.h.advance(20_000); await k.h.svc.tick();
    const d = k.ok(await k.get('/v1/fleet/depots', U.fleetMgr)).data.find((x: any) => x.vehicles.some((v: any) => v.id === 'veh_gog_001')); expect([d.chargingNow, d.loadKw, d.headroomKw], `depot at ${d.siteId}, charging at reap-grand-anse`).toEqual([0, 0, 40]);
  });
  it('D18 LOW: a command for a connector that does not exist leaves no command that "the station did not answer"', async () => {
    const c = (await k.sys(`SELECT id FROM chargers WHERE tenant_id='ten_reap' AND lifecycle='live' ORDER BY id LIMIT 1`))[0].id; expect((await k.post(`/v1/chargers/${c}/commands`, U.operator, { command: 'unlock_connector', connectorNo: 9, idempotencyKey: 's5-nocon-0001' })).status).toBe(404); expect((await k.sys(`SELECT count(*)::int n FROM charger_commands WHERE charger_id=$1 AND connector_no=9`, [c]))[0].n).toBe(0);
  });
});
void MIN;
