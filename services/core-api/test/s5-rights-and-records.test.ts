// Stage 5, the corrections of the second regression: the rules behind the defects, at every door and not only at the one where a defect was found.
// s5-reg-core-defects.test.ts holds the cases of the tester. SYNTHETIC only. PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assessComparability, type RegionalEntry } from '@tropos/shared';
import { secondInstance, U } from './helpers';
import { siteCondition, type Principal } from '../src/auth/principal';
import { buildJournal } from '../src/modules/accounting';
import { DAY, fieldTeam, kit, PG, type Kit } from './s5-reg-core-kit';

const ADMIN2 = 'admin2@example.invalid', HERE = 'reap-grand-anse';
let k: Kit;
beforeAll(async () => { k = await kit(); });
afterAll(async () => { await k.h.close(); });

describe('a role that is limited to some sites', () => {
  let local = '', elsewhere = { session: '', payment: '', charger: '' };
  beforeAll(async () => {
    local = await k.person('local', 'ten_reap', 'charge_operator', [HERE]);
    const s = (await k.sys(`SELECT s.id, s.charger_id, p.id AS pay FROM charging_sessions s JOIN payments p ON p.session_id=s.id WHERE s.tenant_id='ten_reap' AND s.site_id<>$1 AND s.state='completed' AND p.status='captured' ORDER BY s.id LIMIT 1`, [HERE]))[0];
    elsewhere = { session: s.id, payment: s.pay, charger: s.charger_id };
  });
  const sitesOf = async (ids: string[]) => (await k.sys('SELECT DISTINCT site_id FROM charging_sessions WHERE id = ANY($1)', [ids])).map((x: any) => x.site_id);

  it('sees every figure of the own site and none of another one', async () => {
    const pays = k.ok(await k.get('/v1/payments', local)).data; expect(pays.length).toBeGreaterThan(0); expect(await sitesOf(pays.map((p: any) => p.sessionId))).toEqual([HERE]);
    const all = k.ok(await k.get('/v1/tariffs', U.operator)).data, mine = k.ok(await k.get('/v1/tariffs', local)).data; expect(new Set(all.map((t: any) => t.siteId)).size).toBeGreaterThan(1); expect([...new Set(mine.map((t: any) => t.siteId))]).toEqual([HERE]);
    const q = 'from=2026-10-01&to=2026-11-20', whole = k.ok(await k.get(`/v1/reports/operator?${q}`, U.operator)), part = k.ok(await k.get(`/v1/reports/operator?${q}`, local));
    expect(part.sites).toEqual(whole.sites.filter((s: any) => s.siteId === HERE)); expect(part.failedPayments).toBeLessThanOrEqual(whole.failedPayments);
    const days = async (as: string) => k.ok(await k.get('/v1/reports/sessions-daily?days=60', as)).days.reduce((n: number, d: any) => n + d.sessions, 0), counted = await days(local);
    expect(counted).toBe((await k.sys(`SELECT count(*)::int n FROM charging_sessions WHERE site_id=$1 AND state='completed' AND ended_at > $2::timestamptz - interval '60 days'`, [HERE, k.at(0)]))[0].n); expect(counted).toBeGreaterThan(0); expect(counted).toBeLessThan(await days(U.operator));
  });
  it('is told "not found" for everything of another site, and changes nothing there', async () => {
    await k.sys(`INSERT INTO csms_transactions (id,source,station_id,tenant_id,charger_id,csms_tx_id,state,reconciliation,created_at) VALUES ('ctx_s5_far','SYNTHETIC','S5','ten_reap',$1,'t1','ended','unmatched',$2)`, [elsewhere.charger, k.at(0)]);
    await k.sys(`INSERT INTO charger_commands (id,tenant_id,charger_id,command,state,requested_by) VALUES ('cmd_s5_far','ten_reap',$1,'hard_reset','completed','usr_operator')`, [elsewhere.charger]);
    await k.sys(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,site_id,session_id,description) VALUES ('sup_s5_far','ten_reap','usr_driver','billing',(SELECT site_id FROM chargers WHERE id=$1),$2,'SYNTHETIC'), ('sup_s5_none','ten_reap','usr_driver','app',NULL,NULL,'SYNTHETIC')`, [elsewhere.charger, elsewhere.session]);
    const asked: [string, string, object?][] = [['GET', `/v1/sessions/${elsewhere.session}`], ['POST', `/v1/sessions/${elsewhere.session}/stop`, {}], ['GET', `/v1/sessions/${elsewhere.session}/receipt`], ['GET', `/v1/chargers/${elsewhere.charger}/messages`], ['GET', '/v1/commands/cmd_s5_far'],
      ['POST', `/v1/chargers/${elsewhere.charger}/commission`, {}], ['POST', '/v1/csms/transactions/ctx_s5_far/resolve', { note: 'SYNTHETIC checked' }], ...['sup_s5_far', 'sup_s5_none'].flatMap((x): [string, string, object?][] => [['GET', `/v1/support/cases/${x}/events`], ['POST', `/v1/support/cases/${x}/reply`, { body: 'SYNTHETIC' }],
        ['GET', `/v1/support/cases/${x}/assignees`], ['POST', `/v1/support/cases/${x}/assign`, { userId: null }], ['POST', `/v1/support/cases/${x}/decision`, { decision: 'decline', reason: 'SYNTHETIC' }]])];
    for (const [method, path, body] of asked) expect((await k.h.req(method, path, { as: local, body })).status, `${method} ${path}`).toBe(404);
    expect(k.ok(await k.get('/v1/csms/transactions', local)).data).toEqual([]); expect(k.ok(await k.get('/v1/csms/transactions', U.operator)).data.map((t: any) => t.id)).toContain('ctx_s5_far');
    expect(k.ok(await k.get('/v1/support/cases', local)).data.filter((x: any) => x.siteId !== HERE)).toEqual([]);
    for (const [method, path] of asked.filter(([m]) => m === 'GET')) expect((await k.h.req(method, path, { as: U.operator })).status, `${path} for the whole organisation`).toBe(200);
  });
  it('gets no figure that cannot be told apart by site, and makes no site', async () => {
    for (const path of ['/v1/accounting/journal?tenantId=ten_reap&from=2026-11-01&to=2026-11-20', '/v1/payments/unconfirmed?tenantId=ten_reap', '/v1/payments/recon-cases?tenantId=ten_reap', '/v1/payments/reconciliation?tenantId=ten_reap&date=2026-11-19', '/v1/audit-events', '/v1/departments', '/v1/billing/statements']) {
      expect((await k.get(path, local)).status, path).toBe(403); expect((await k.get(path, U.operator)).status, `${path} for the whole organisation`).toBe(200); }
    const site = { id: 's5-new-site', tenantId: 'ten_reap', network: 'reap', name: 'SYNTHETIC', address: 'SYNTHETIC', parish: 'St. George', lat: 12, lng: -61.7, access: 'public', hours: '24/7', amenities: [] };
    expect((await k.post('/v1/sites', local, site)).status).toBe(403); expect(await k.sys(`SELECT 1 FROM sites WHERE id='s5-new-site'`)).toEqual([]);
  });
  it('still sees the own private sessions, and acts on the own site', async () => {
    await k.sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_s5_local','ten_public','driver')`); await k.h.forget(local);
    const s = k.ok(await k.post('/v1/sites/reap-grand-anse/tariffs', local, { energyPriceMinorPerKwh: 95, reason: 'SYNTHETIC', effectiveFrom: k.at(20 * DAY) }), 201); expect(s.siteId).toBe(HERE);
    await k.sys(`UPDATE charging_sessions SET user_id='usr_s5_local' WHERE id=$1`, [elsewhere.session]);
    expect(k.ok(await k.get(`/v1/sessions/${elsewhere.session}`, local)).id).toBe(elsewhere.session); expect(k.ok(await k.get('/v1/sessions?scope=mine', local)).data.map((x: any) => x.id)).toEqual([elsewhere.session]);
  });
  it('two roles add up: the whole of one organisation and one site of another; an empty list of sites opens nothing', () => {
    const p = (...m: [string, string[] | null][]): Principal => ({ userId: 'u', email: 'e', displayName: 'd', permissions: new Set(), memberships: m.map(([tenantId, siteIds]) => ({ tenantId, tenantName: tenantId, role: 'charge_operator' as const, siteIds })) });
    const of = (x: Principal) => { const args: unknown[] = ['first']; return [siteCondition(x, 'sessions.read', args, 's.site_id', 's.tenant_id', 'st.host_tenant_id'), ...args.slice(1)]; };
    expect(of(p(['ten_a', null]))).toEqual(['true']);
    expect(of(p(['ten_a', null], ['ten_b', ['b1']]))).toEqual(['(s.tenant_id = ANY($2::text[]) OR st.host_tenant_id = ANY($2::text[]) OR s.site_id = ANY($3::text[]))', ['ten_a'], ['b1']]);
    expect(of(p(['ten_a', []])).slice(1)).toEqual([[], []]);
  });
});

describe('platform staff and customers', () => {
  it('nobody becomes both, by a grant or by an invitation, in either order', async () => {
    const both = async () => (await k.sys(`SELECT user_id FROM memberships GROUP BY user_id HAVING bool_or(tenant_id='ten_platform') AND bool_or(tenant_id<>'ten_platform')`)).map((x: any) => x.user_id), was = await both(); expect(was).toEqual([]);
    expect((await k.post('/v1/memberships', U.admin, { userId: 'usr_admin2', tenantId: 'ten_harbour', role: 'energy_manager' })).status).toBe(403); expect((await k.post('/v1/memberships', U.admin, { userId: 'usr_energymgr', tenantId: 'ten_platform', role: 'platform_admin' })).status).toBe(403);
    for (const [email, tenantId, role] of [[ADMIN2, 'ten_harbour', 'energy_manager'], [U.energyMgr, 'ten_platform', 'platform_admin']] as const) {
      const inv = k.ok(await k.post('/v1/invitations', U.admin, { tenantId, email, role }), 201); expect((await k.post('/v1/invitations/accept', undefined, { token: inv.token, displayName: 'SYNTHETIC Both' })).status, `${email} into ${tenantId}`).toBe(403); }
    expect(await both()).toEqual([]); expect(await k.sys(`SELECT 1 FROM audit_events WHERE action='membership.granted' AND target_id IN ('usr_admin2','usr_energymgr') AND correlation_id <> 'seed'`)).toEqual([]);
  });
  it('a new colleague of the platform and a new member of a customer are still admitted', async () => {
    for (const [email, tenantId, role] of [['s5.staff@example.invalid', 'ten_platform', 'platform_admin'], ['s5.customer@example.invalid', 'ten_harbour', 'energy_owner']] as const) {
      const inv = k.ok(await k.post('/v1/invitations', U.admin, { tenantId, email, role }), 201); k.ok(await k.post('/v1/invitations/accept', undefined, { token: inv.token, displayName: 'SYNTHETIC New' }), 201); }
  });
  it.runIf(PG)('PostgreSQL: both invitations accepted at the same moment make one of the two', async () => {
    const two = await secondInstance(k.h);
    try {
      for (let i = 0; i < 6; i++) {
        const email = `s5.race${i}@example.invalid`; await k.person(`race${i}`, 'ten_public', 'driver'); await k.sys(`DELETE FROM memberships WHERE user_id=$1`, [`usr_s5_race${i}`]);
        const a = k.ok(await k.post('/v1/invitations', U.admin, { tenantId: 'ten_platform', email, role: 'platform_admin' }), 201), b = k.ok(await k.post('/v1/invitations', U.admin, { tenantId: 'ten_harbour', email, role: 'energy_owner' }), 201);
        const r = await Promise.all([k.h.req('POST', '/v1/invitations/accept', { body: { token: a.token, displayName: 'SYNTHETIC A' } }), two.req('POST', '/v1/invitations/accept', { body: { token: b.token, displayName: 'SYNTHETIC B' } })]);
        expect(r.map((x) => x.status).sort(), `round ${i}`).toEqual([201, 403]); }
    } finally { await two.close(); }
  });
});

describe('administrators of an organisation', () => {
  it('an account that Tropos suspended is opened by Tropos only, also when the organisation had deactivated it before or does so afterwards', async () => {
    const state = async () => (await k.sys(`SELECT disabled_at IS NOT NULL AS off, suspended_by_platform AS platform FROM users WHERE id='usr_fleetmgr'`))[0], reason = { reason: 'SYNTHETIC suspicion' };
    k.ok(await k.post('/v1/users/usr_fleetmgr/deactivate', U.orgAdmin)); expect(await state()).toEqual({ off: true, platform: false }); k.ok(await k.post('/v1/users/usr_fleetmgr/reactivate', U.orgAdmin)); expect(await state()).toEqual({ off: false, platform: false });
    k.ok(await k.post('/v1/users/usr_fleetmgr/deactivate', U.orgAdmin)); k.ok(await k.post('/v1/platform/users/usr_fleetmgr/suspend', U.admin, reason)); expect(await state()).toEqual({ off: true, platform: true }); expect((await k.post('/v1/platform/users/usr_fleetmgr/suspend', U.admin, reason)).status).toBe(409);
    k.ok(await k.post('/v1/users/usr_fleetmgr/deactivate', U.orgAdmin)); const r = await k.post('/v1/users/usr_fleetmgr/reactivate', U.orgAdmin); expect(r.status).toBe(403); expect(r.json.error.message).toBe('Tropos has suspended this account; ask Tropos support to reactivate it'); expect(await state()).toEqual({ off: true, platform: true });
    k.ok(await k.post('/v1/platform/users/usr_fleetmgr/reactivate', U.admin, reason)); expect(await state()).toEqual({ off: false, platform: false }); k.ok(await k.post('/v1/users/usr_fleetmgr/deactivate', U.orgAdmin)); k.ok(await k.post('/v1/users/usr_fleetmgr/reactivate', U.orgAdmin));
  });
  it('an invitation is worth what its sender may do now: deactivated, removed, another organisation; that of the platform stays', async () => {
    const accept = async (by: string, tenantId: string, email: string, before: () => Promise<unknown>) => { const inv = k.ok(await k.post('/v1/invitations', by, { tenantId, email, role: 'fleet_manager' }), 201); await before(); return (await k.post('/v1/invitations/accept', undefined, { token: inv.token, displayName: 'SYNTHETIC guest' })).status; };
    const boss = await k.person('boss', 'ten_gog', 'org_admin');
    expect(await accept(boss, 'ten_gog', 's5.g1@example.invalid', async () => undefined)).toBe(201);
    expect(await accept(boss, 'ten_gog', 's5.g2@example.invalid', () => k.sys(`UPDATE users SET disabled_at=now() WHERE id='usr_s5_boss'`))).toBe(422); await k.sys(`UPDATE users SET disabled_at=NULL WHERE id='usr_s5_boss'`); await k.h.forget(boss);
    expect(await accept(boss, 'ten_gog', 's5.g3@example.invalid', () => k.sys(`UPDATE memberships SET role='fleet_driver' WHERE user_id='usr_s5_boss'`))).toBe(422);
    expect(await accept(U.admin, 'ten_gog', 's5.g4@example.invalid', async () => undefined)).toBe(201);
  });
  it('somebody whose right ended while the request was under way changes nothing', async () => {
    const [a] = [await k.person('chief', 'ten_green', 'org_admin'), await k.person('member', 'ten_green', 'charge_operator')]; await k.h.token(a);
    // The request is let in with the right, and the right is gone when the change is made: the check inside the transaction decides.
    const sys = k.h.deps.db.sys.bind(k.h.deps.db); let armed = true;
    k.h.deps.db.sys = (async (fn: any) => sys(async (q) => fn({ query: async (text: string, args?: unknown[]) => { if (armed && /access:|pg_advisory/.test(text + JSON.stringify(args ?? ''))) { armed = false; await q.query(`DELETE FROM memberships WHERE user_id='usr_s5_chief'`); } return q.query(text, args); } }))) as typeof sys;
    try { expect((await k.post('/v1/memberships/revoke', a, { userId: 'usr_s5_member', tenantId: 'ten_green', role: 'charge_operator' })).status).toBe(403); } finally { k.h.deps.db.sys = sys; }
    expect(armed).toBe(false); expect(await k.sys(`SELECT role FROM memberships WHERE user_id='usr_s5_member'`)).toEqual([{ role: 'charge_operator' }]);
  });
});

describe('records', () => {
  it('the journal has the days of the organisation: every line on the day of its receipt, also in another time zone', async () => {
    const at = '2026-11-15T02:30:00Z', p = (await k.sys(`SELECT id FROM payments WHERE tenant_id='ten_reap' AND status='captured' AND session_id IS NOT NULL ORDER BY id LIMIT 1`))[0].id; await k.sys('UPDATE payments SET created_at=$2 WHERE id=$1', [p, at]);
    const session = (await k.sys('SELECT session_id FROM payments WHERE id=$1', [p]))[0].session_id, dates = (lines: any[]) => [...new Set(lines.filter((l) => l.memo.includes(session)).map((l) => l.date))];
    expect(dates(k.ok(await k.get('/v1/accounting/journal?tenantId=ten_reap&from=2026-11-14&to=2026-11-15', U.operator)).lines)).toEqual(['2026-11-14']); expect(dates(k.ok(await k.get('/v1/accounting/journal?tenantId=ten_reap&from=2026-11-15&to=2026-11-16', U.operator)).lines)).toEqual([]);
    const ctx = { tenantIds: ['ten_reap'], userId: null }; for (const [zone, day] of [['UTC', '2026-11-15'], ['Pacific/Auckland', '2026-11-15'], ['America/Los_Angeles', '2026-11-14']] as const) expect(dates(await buildJournal(k.h.deps, ctx, 'ten_reap', new Date('2026-11-13'), new Date('2026-11-17'), zone)), zone).toEqual([day]);
  });
  it('a depot without a recorded site has no load, not a load of nothing', async () => {
    await k.sys(`UPDATE depots SET site_id=NULL WHERE id='dpt_tanteen_depot'`); const d = k.ok(await k.get('/v1/fleet/depots', U.fleetMgr)).data.find((x: any) => x.id === 'dpt_tanteen_depot');
    expect([d.chargingNow, d.chargingElsewhere, d.loadKw, d.headroomKw]).toEqual([null, null, null, null]); expect(d.loadNote).toContain('not recorded');
  });
  it('a withdrawn consent takes only the readings of that person and that vehicle', async () => {
    const rows = async () => Object.fromEntries((await k.sys(`SELECT vehicle_id, count(*)::int n FROM vehicle_telemetry GROUP BY 1`)).map((x: any) => [x.vehicle_id, x.n])), was = await rows(); expect(Object.keys(was).length).toBeGreaterThan(1);
    const c = k.ok(await k.post('/v1/consents', U.driver, { vehicleId: 'veh_kona', provider: 'sim.oem', scopes: ['soc'] }), 201), r = k.ok(await k.post(`/v1/consents/${c.id}/revoke`, U.driver)); expect(r.telemetryRowsErased).toBe(was.veh_kona); const { veh_kona: _gone, ...others } = was; expect(await rows()).toEqual(others);
  });
  it('a supervisor neither sends back nor closes the own visit, and somebody who never held a visit still sends nothing', async () => {
    const f = await fieldTeam(k), v = await f.visit('sup'); k.ok(await f.act(v, f.sup, 'submit'));
    for (const [action, x] of [['verify', {}], ['request_changes', { note: 'SYNTHETIC own' }]] as const) expect((await f.act(v, f.sup, action, x)).status, action).toBe(403);
    k.ok(await f.act(v, f.sup2, 'verify')); expect((await f.act(v, f.sup, 'close')).status).toBe(403); k.ok(await f.act(v, f.sup2, 'close'));
    expect((await f.send(U.host, f.note(v))).status).toBe(403);
  });
});

describe('a comparison', () => {
  const entry = (jurisdiction: string, periodBasis: string, basisOf?: Record<string, string>): RegionalEntry => ({ jurisdiction, synthetic: true, periodBasis, basisOf, registerVersions: ['1'], indicators: Object.fromEntries(['re_generation_share', 're_capacity_share'].map((x) => [x, { value: 1, unit: '%', coverage: 'complete', method: 'm@1', inputStatus: 'reported' }])) });
  it('takes the way a period was built from the files that an indicator rests on', () => {
    const r = assessComparability([entry('A', 'annual dataset', { re_capacity_share: 'annual dataset' }), entry('B', '12 monthly datasets', { re_capacity_share: 'annual dataset' })], ['re_generation_share', 're_capacity_share']).indicators;
    expect([r.re_generation_share!.comparable, r.re_capacity_share!.comparable]).toEqual([false, true]);
  });
  it('is not made for a period that has not ended', () => {
    const two = [entry('A', 'annual dataset'), entry('B', 'annual dataset')]; expect(assessComparability(two, ['re_generation_share']).comparable).toBe(true);
    expect(assessComparability(two, ['re_generation_share'], false).indicators.re_generation_share).toMatchObject({ comparable: false, assessment: 'incomparable', reasons: ['The period has not ended.'] });
  });
});
