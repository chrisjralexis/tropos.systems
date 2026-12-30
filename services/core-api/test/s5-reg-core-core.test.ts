// Stage 5, regression of Tropos Core by an independent tester role (an AI): sessions, rights, separation, audit, simultaneous decisions. SYNTHETIC only.
// The cases (C01 to C34) and what was expected were written down before the first run. PostgreSQL: TEST_DATABASE_URL; what needs it says so.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import { secondInstance, U } from './helpers';
import { kit, PG, DAY, MIN, type Kit } from './s5-reg-core-kit';

let k: Kit;
beforeAll(async () => { k = await kit(); });
afterAll(async () => { await k.h.close(); });
const bearer = async (method: string, path: string, token: string, body?: unknown) => { const r = await k.h.app.request(path, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json() as any }; };
const session = async (email: string) => k.ok(await k.post('/v1/auth/session', undefined, { idToken: await k.h.token(email) }), 201) as { accessToken: string; refreshToken: string; sessionId: string };

describe('sessions', () => {
  it('C02 C03 C04 C05: age, renewal, a stolen renewal, revocation from another device, and of nobody else', async () => {
    const a = await session(U.synth1), b = await session(U.synth1), other = await session(U.driver);
    expect((await bearer('GET', '/v1/me', a.accessToken)).status).toBe(200);
    expect((await bearer('POST', `/v1/auth/sessions/${other.sessionId}/revoke`, a.accessToken)).status).toBe(404); expect((await bearer('GET', '/v1/me', other.accessToken)).status).toBe(200);
    expect((await bearer('POST', `/v1/auth/sessions/${b.sessionId}/revoke`, a.accessToken)).status).toBe(200);
    expect((await bearer('GET', '/v1/me', b.accessToken)).status).toBe(401); expect((await k.post('/v1/auth/refresh', undefined, { refreshToken: b.refreshToken })).status).toBe(401); // at once, and it cannot be renewed
    k.h.advance(16 * MIN); expect((await bearer('GET', '/v1/me', a.accessToken)).status).toBe(401);
    const c = k.ok(await k.post('/v1/auth/refresh', undefined, { refreshToken: a.refreshToken })); expect((await bearer('GET', '/v1/me', c.accessToken)).status).toBe(200);
    expect((await k.post('/v1/auth/refresh', undefined, { refreshToken: a.refreshToken })).status).toBe(401); // the old one again: somebody has a copy
    expect((await bearer('GET', '/v1/me', c.accessToken)).status).toBe(401); expect((await k.post('/v1/auth/refresh', undefined, { refreshToken: c.refreshToken })).status).toBe(401);
  });
  it('C01 C33: signed out everywhere; no other key, audience or algorithm', async () => {
    const s = await session(U.fleetDriver), old = await k.h.token(U.fleetDriver); expect((await k.post('/v1/auth/logout-all', U.fleetDriver)).status).toBe(200); k.h.forget(U.fleetDriver);
    for (const t of [s.accessToken, old]) { expect((await bearer('GET', '/v1/wallet', t)).status).toBe(401); expect((await bearer('POST', '/v1/notifications/read', t, {})).status).toBe(401); }
    const jwt = (key: string, audience: string) => new SignJWT({ ep: 0 }).setProtectedHeader({ alg: 'HS256' }).setSubject('usr_admin').setIssuer('tropos-dev').setAudience(audience).setExpirationTime('8h').sign(new TextEncoder().encode(key));
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: 'usr_admin', iss: 'tropos-dev', aud: 'tropos-api', ep: 0, exp: 4e9 })).toString('base64url')}.`;
    for (const t of [await jwt('x'.repeat(40), 'tropos-api'), await jwt(k.h.deps.cfg.DEV_AUTH_SECRET, 'somebody-else'), none]) expect((await bearer('GET', '/v1/platform/overview', t)).status).toBe(401);
  });
  it('C06 C07: a suspended account loses everything at once and its old tokens stay refused; a role that is taken away is gone at the next request', async () => {
    const mail = await k.person('leaver', 'ten_harbour', 'energy_owner'), s = await session(mail);
    expect((await bearer('GET', '/v1/energy/sites/esite_harbour_cold', s.accessToken)).status).toBe(200);
    k.ok(await k.post('/v1/platform/users/usr_s5_leaver/suspend', U.admin, { reason: 'SYNTHETIC: telephone lost' }));
    expect((await bearer('GET', '/v1/me', s.accessToken)).status).toBe(401); expect((await k.post('/v1/auth/refresh', undefined, { refreshToken: s.refreshToken })).status).toBe(401);
    k.ok(await k.post('/v1/platform/users/usr_s5_leaver/reactivate', U.admin, { reason: 'SYNTHETIC: found again' })); expect((await bearer('GET', '/v1/me', s.accessToken)).status).toBe(401);
    k.h.forget(mail); expect((await k.get('/v1/energy/sites/esite_harbour_cold', mail)).status).toBe(200);
    k.ok(await k.post('/v1/memberships/revoke', U.admin, { userId: 'usr_s5_leaver', tenantId: 'ten_harbour', role: 'energy_owner' })); expect((await k.get('/v1/energy/sites/esite_harbour_cold', mail)).status).toBe(401);
    k.h.forget(mail); expect([403, 404]).toContain((await k.get('/v1/energy/sites/esite_harbour_cold', mail)).status);
  });
  it('C34: a suspended organisation; the other organisation of the same person goes on working', async () => {
    const mail = await k.person('two', 'ten_coral', 'energy_owner'); await k.sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_s5_two','ten_harbour','energy_owner')`);
    const both = (kind: string) => k.post('/v1/platform/approvals', U.admin, { kind, tenantId: 'ten_coral', reason: 'SYNTHETIC: contract ended' }).then(async (r) => k.ok(await k.post(`/v1/platform/approvals/${k.ok(r, 201).id}/decide`, U.admin2, { decision: 'approve', note: 'SYNTHETIC' })));
    await both('tenant_suspend'); k.h.forget(mail);
    expect((await k.get('/v1/energy/sites/esite_coral_resort', mail)).status).toBe(404); expect((await k.get('/v1/energy/sites/esite_harbour_cold', mail)).status).toBe(200);
    expect(k.ok(await k.get('/v1/energy/sites', mail)).data.map((x: any) => x.id)).toEqual(['esite_harbour_cold']);
    await both('tenant_reactivate'); expect((await k.get('/v1/energy/sites/esite_coral_resort', mail)).status).toBe(200);
  });
});

describe('separation of customers', () => {
  it('C08 C09: what belongs to somebody else and what does not exist get the same answer, and a refused change leaves nothing', async () => {
    const one = async (sql: string) => (await k.sys(sql))[0]?.id as string;
    await k.sys(`INSERT INTO support_cases (id,tenant_id,reporter_user_id,category,description) VALUES ('sup_s5_secret','ten_reap','usr_driver','app','SYNTHETIC private words')`);
    await k.sys(`INSERT INTO work_orders (id,tenant_id,energy_site_id,kind,title,state,created_by) VALUES ('wo_s5_secret','ten_coral','esite_coral_resort','corrective','SYNTHETIC private job','open','usr_energymgr')`);
    const id = { ses: await one(`SELECT id FROM charging_sessions WHERE tenant_id='ten_reap' AND driver_tenant_id='ten_public' AND state='completed' LIMIT 1`), pay: await one(`SELECT id FROM payments WHERE tenant_id='ten_reap' LIMIT 1`), chg: await one(`SELECT id FROM chargers WHERE tenant_id='ten_reap' LIMIT 1`) };
    const cases: [string, string, string, string, object?][] = [
      ['GET', '/v1/sessions/#', id.ses, U.greenOp], ['POST', '/v1/sessions/#/stop', id.ses, U.greenOp, {}], ['GET', '/v1/sessions/#/receipt', id.ses, U.greenOp], ['GET', '/v1/payments/#/status', id.pay, U.synth1],
      ['POST', '/v1/payments/#/refunds', id.pay, U.greenOp, { amountMinor: 100, reason: 'SYNTHETIC', idempotencyKey: 's5-foreign-01' }], ['POST', '/v1/chargers/#/commands', id.chg, U.greenOp, { command: 'hard_reset', idempotencyKey: 's5-foreign-02' }],
      ['GET', '/v1/chargers/#/messages', id.chg, U.greenOp], ['POST', '/v1/chargers/#/commission', id.chg, U.greenOp, {}], ['GET', '/v1/support/cases/#/events', 'sup_s5_secret', U.greenOp], ['POST', '/v1/support/cases/#/reply', 'sup_s5_secret', U.greenOp, { body: 'SYNTHETIC' }],
      ['POST', '/v1/support/cases/#/assign', 'sup_s5_secret', U.greenOp, { userId: 'usr_green_op' }], ['POST', '/v1/support/cases/#/decision', 'sup_s5_secret', U.greenOp, { decision: 'decline', reason: 'SYNTHETIC' }], ['POST', '/v1/work-orders/#/state', 'wo_s5_secret', U.tech, { state: 'in_progress' }],
      ['POST', '/v1/work-orders/#/assign', 'wo_s5_secret', U.greenOp, { assigneeUserId: null }], ['GET', '/v1/energy/sites/#', 'esite_coral_resort', U.harbour], ['POST', '/v1/sites/#/tariffs', 'reap-airport', U.greenOp, { energyPriceMinorPerKwh: 1, reason: 'SYNTHETIC' }],
      ['POST', '/v1/departments/#/budget', 'dep_gog_health', U.host, { budgetMinor: 1, reason: 'SYNTHETIC' }], ['POST', '/v1/fleet/vehicles/#/archive', 'veh_gog_001', U.host, {}], ['POST', '/v1/fleet/assignments/#/end', 'veh_gog_001', U.host, {}], ['POST', '/v1/consents/#/revoke', 'cns_kona', U.synth1, {}]];
    const before = await k.sys(`SELECT (SELECT count(*)::int FROM audit_events WHERE tenant_id IN ('ten_reap','ten_coral','ten_gog')) a, (SELECT count(*)::int FROM notifications) n, (SELECT count(*)::int FROM case_events) c, (SELECT count(*)::int FROM refunds) r, (SELECT count(*)::int FROM charger_commands) m, (SELECT count(*)::int FROM tariff_versions) t`);
    for (const [method, path, real, as, body] of cases) {
      const answer = async (x: string) => { const r = await k.h.req(method, path.replace('#', x), { as, body: body && JSON.parse(JSON.stringify(body).replace('s5-foreign', `s5-${x.slice(-6).replace(/[^a-z0-9]/gi, 'x')}`)) }); return { status: r.status, error: { ...r.json?.error, correlationId: '' } }; };
      const foreign = await answer(real), invented = await answer(real.replace(/[a-z0-9]{2}$/i, 'zz')); expect(foreign.status, `${method} ${path}`).toBe(404); expect(foreign, `${method} ${path}`).toEqual(invented);
      expect(JSON.stringify(foreign)).not.toMatch(/private|Coral|REAP|usr_/i);
    }
    expect(await k.sys(`SELECT (SELECT count(*)::int FROM audit_events WHERE tenant_id IN ('ten_reap','ten_coral','ten_gog')) a, (SELECT count(*)::int FROM notifications) n, (SELECT count(*)::int FROM case_events) c, (SELECT count(*)::int FROM refunds) r, (SELECT count(*)::int FROM charger_commands) m, (SELECT count(*)::int FROM tariff_versions) t`)).toEqual(before);
  });
  it('C10 C11: lists and filters with a foreign identifier', async () => {
    const sites = new Set((await k.sys(`SELECT id FROM sites WHERE tenant_id='ten_green'`)).map((x: any) => x.id));
    for (const q of ['', '&siteId=reap-grand-anse', '&vehicleId=veh_gog_001']) expect(k.ok(await k.get(`/v1/sessions?scope=tenant&limit=500${q}`, U.greenOp)).data.every((s: any) => sites.has(s.siteId)), q).toBe(true);
    for (const [path, as] of [['/v1/audit-events', U.greenOp], ['/v1/support/cases', U.greenOp], ['/v1/chargers', U.greenOp], ['/v1/payments', U.greenOp], ['/v1/work-orders', U.greenOp], ['/v1/chargers/alarms', U.greenOp], ['/v1/csms/transactions?status=all', U.greenOp], ['/v1/users', U.orgAdmin], ['/v1/invitations', U.orgAdmin], ['/v1/departments', U.orgAdmin], ['/v1/fleet/depots', U.host], ['/v1/fleet/readiness', U.host]] as const) {
      const text = JSON.stringify(k.ok(await k.get(path, as)).data), mine = as === U.greenOp ? 'ten_green' : as === U.orgAdmin ? 'ten_gog' : 'ten_coral'; expect(text.match(/ten_[a-z_]+/g)?.filter((t) => t !== mine && t !== 'ten_platform') ?? [], path).toEqual([]);
      if (path.includes('fleet')) expect(text).not.toMatch(/GOV \d/); }
    for (const path of ['/v1/payments/unconfirmed?tenantId=ten_reap', '/v1/payments/recon-cases?tenantId=ten_reap', '/v1/payments/reconciliation?tenantId=ten_reap&date=2026-11-19', '/v1/accounting/journal?tenantId=ten_reap&from=2026-11-01&to=2026-11-20', '/v1/access/matrix?tenantId=ten_reap']) expect([403, 404], path).toContain((await k.get(path, U.greenOp)).status);
    expect(k.ok(await k.get('/v1/payments?sessionId=ses_h0229', U.greenOp)).data).toEqual([]);
  });
  it.runIf(PG)('C12 C13 PostgreSQL: no table shows or takes a row of another organisation from the application role, whatever a statement forgets', async () => {
    const owner = await k.h.owner(), tables = (await owner.query<{ t: string }>(`SELECT c.relname AS t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id' AND NOT a.attisdropped WHERE n.nspname='public' AND c.relkind='r' ORDER BY 1`)).rows.map((x) => x.t);
    expect(tables.length).toBeGreaterThan(60);
    const ctx = { tenantIds: ['ten_green'], userId: 'usr_green_op' }, seen: string[] = [], written: string[] = [], refused = new Set<string>();
    for (const t of tables) {
      await k.h.deps.db.tx(ctx, async (q) => { const n = Number((await q.query<any>(`SELECT count(*)::int n FROM ${t} WHERE tenant_id IS DISTINCT FROM 'ten_green'`)).rows[0].n); if (n) seen.push(`${t}: ${n}`); }).catch(() => { refused.add(t); });
      await k.h.deps.db.tx(ctx, async (q) => { const r = await q.query<any>(`UPDATE ${t} SET tenant_id=tenant_id WHERE tenant_id IS DISTINCT FROM 'ten_green' RETURNING 1`); if (r.rows.length) written.push(`${t}: ${r.rows.length}`); throw new Error('never kept'); }).catch(() => undefined);
    }
    // Public by design: charging sites, their chargers, connectors and prices.
    expect(seen.filter((x) => !/^(sites|chargers|connectors|tariff_versions): /.test(x))).toEqual([]); expect(written).toEqual([]);
    expect(refused.has('memberships')).toBe(true);
  });
  it('C26: the copy of an operator holds what the operator did, and nothing of the drivers', async () => {
    const copy = k.ok(await k.post('/v1/me/export', U.operator)); expect(copy.user.id).toBe('usr_operator'); const text = JSON.stringify(copy); expect(text).not.toMatch(/driver\.demo@|usr_driver"|veh_kona|Demo Driver/);
  });
  it('C32: somebody else’s message is not marked as read, and the answer does not say that it exists', async () => {
    await k.sys(`INSERT INTO notifications (id,user_id,kind,title,body,created_at) VALUES ('ntf_s5_1','usr_driver','system','SYNTHETIC','SYNTHETIC',$1)`, [k.at(0)]);
    expect(k.ok(await k.post('/v1/notifications/read', U.synth1, { ids: ['ntf_s5_1'] }))).toEqual(k.ok(await k.post('/v1/notifications/read', U.synth1, { ids: ['ntf_never'] }))); expect((await k.sys(`SELECT read_at FROM notifications WHERE id='ntf_s5_1'`))[0].read_at).toBeNull();
  });
});

describe('rights of administrators', () => {
  it('C28: no role above, no site of others, not one’s own access', async () => {
    for (const role of ['platform_admin', 'gov_analyst', 'utility_analyst']) expect((await k.post('/v1/invitations', U.orgAdmin, { tenantId: 'ten_gog', email: 's5.x@example.invalid', role })).status, role).toBe(403);
    for (const tenantId of ['ten_reap', 'ten_platform']) expect((await k.post('/v1/memberships', U.orgAdmin, { userId: 'usr_s5_leaver', tenantId, role: 'org_admin' })).status, tenantId).toBe(403);
    expect((await k.post('/v1/memberships/revoke', U.orgAdmin, { userId: 'usr_orgadmin', tenantId: 'ten_gog', role: 'org_admin' })).status).toBe(403);
    // A site of somebody else in one's own membership opens nothing, in no list that asks for single sites.
    const x = await k.person('foreign_site', 'ten_gog', 'charge_operator', ['reap-grand-anse', 'esite_harbour_cold']);
    expect(k.ok(await k.get('/v1/chargers', x)).data).toEqual([]); expect(k.ok(await k.get('/v1/chargers/alarms', x)).data).toEqual([]); expect(k.ok(await k.get('/v1/work-orders', x)).data).toEqual([]); expect((await k.get('/v1/work-orders?energySiteId=esite_harbour_cold', x)).json?.data ?? []).toEqual([]);
  });
  it('C20 C21: support access: a second person, only what was named, one organisation, and not a minute longer', async () => {
    const ask = k.ok(await k.post('/v1/platform/approvals', U.admin, { kind: 'support_access', tenantId: 'ten_reap', reason: 'SYNTHETIC: a charger question', permissions: ['chargers.read'], durationMinutes: 15 }), 201).id;
    expect((await k.post(`/v1/platform/approvals/${ask}/decide`, U.admin, { decision: 'approve', note: 'SYNTHETIC' })).status).toBe(403); expect((await k.get('/v1/intelligence/evidence/operations.chargers:ten_reap', U.admin)).status).toBe(404);
    k.ok(await k.post(`/v1/platform/approvals/${ask}/decide`, U.admin2, { decision: 'approve', note: 'SYNTHETIC' }));
    const chargers = k.ok(await k.get('/v1/chargers', U.admin)).data; expect(chargers.length).toBeGreaterThan(0); expect(chargers.every((c: any) => c.siteId.startsWith('reap-'))).toBe(true); expect((await k.get('/v1/intelligence/evidence/operations.chargers:ten_reap', U.admin)).status).toBe(200);
    expect((await k.get('/v1/sessions?scope=tenant', U.admin)).json?.data ?? []).toEqual([]); expect((await k.post(`/v1/chargers/${chargers[0].id}/commands`, U.admin, { command: 'hard_reset', idempotencyKey: 's5-support-01' })).status).toBe(404); expect((await k.get('/v1/intelligence/evidence/operations.chargers:ten_green', U.admin)).status).toBe(404);
    k.h.advance(15 * MIN); expect((await k.get('/v1/chargers', U.admin)).json?.data ?? []).toEqual([]); expect((await k.get('/v1/intelligence/evidence/operations.chargers:ten_reap', U.admin)).status).toBe(404);
  });
  it('C15 C16: no money or sessions by another form of the same report; no formula from a name that somebody typed', async () => {
    for (const as of [U.tech, U.fleetDriver, U.ministry, U.driver]) for (const path of ['/v1/reports/operator', '/v1/reports/host-statement?format=csv', '/v1/accounting/journal?tenantId=ten_reap&from=2026-11-01&to=2026-11-20&format=csv', '/v1/billing/statements']) expect((await k.get(path, as)).status, `${path} as ${as}`).toBe(403);
    await k.sys(`UPDATE sites SET name='=HYPERLINK("http://example.invalid")' WHERE id='reap-grand-anse'`); const r = await k.h.app.request('/v1/reports/host-statement?format=csv&from=2026-10-01', { headers: { authorization: `Bearer ${await k.h.token(U.host)}` } }), csv = await r.text();
    expect(csv).toContain('HYPERLINK'); expect(csv).not.toMatch(/(^|,|\n)"?=/); await k.sys(`UPDATE sites SET name='REAP Grand Anse' WHERE id='reap-grand-anse'`);
  });
});

describe('the audit log', () => {
  it('C17: cannot be changed by the application; a sealed entry that is altered or taken out is found', async () => {
    for (const sql of [`UPDATE audit_events SET action='x'`, 'DELETE FROM audit_events', 'DELETE FROM audit_seals']) await expect(k.h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_operator' }, (q) => q.query(sql)), sql).rejects.toThrow();
    await k.sys(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, correlation_id, detail, occurred_at) SELECT 'ten_reap','usr_operator','charge_operator','synthetic.s5.'||n,'config','s5','{}', now() - interval '2 hours' FROM generate_series(1,5) n`);
    const { sealAudit } = await import('../src/services/security'); await sealAudit(k.h.deps, -DAY * 400); const verify = async () => k.ok(await k.get('/v1/platform/audit/verify', U.admin)); expect(await verify()).toMatchObject({ ok: true, seals: 1 });
    // Somebody with the rights of the owner of the database, who also switches the triggers off.
    const owner = await k.h.owner(), forced = async (sql: string) => { await owner.exec('ALTER TABLE audit_events DISABLE TRIGGER USER'); try { await owner.query(sql); } finally { await owner.exec('ALTER TABLE audit_events ENABLE TRIGGER USER'); } };
    await forced(`UPDATE audit_events SET action='synthetic.s5.other' WHERE action='synthetic.s5.2'`); expect(await verify()).toMatchObject({ ok: false, reason: 'sealed rows were modified' }); await forced(`UPDATE audit_events SET action='synthetic.s5.2' WHERE action='synthetic.s5.other'`); expect((await verify()).ok).toBe(true);
    await forced(`DELETE FROM audit_events WHERE action='synthetic.s5.3'`); expect((await verify()).ok).toBe(false);
  });
  it('C30 C31: pages of the audit log neither lose nor repeat entries of the same moment; a foreign or broken position shows nothing', async () => {
    await k.sys(`INSERT INTO audit_events (tenant_id, action, category, correlation_id, detail, occurred_at) SELECT 'ten_green','synthetic.page.'||n,'support','s5','{}','2026-11-19T12:00:00Z' FROM generate_series(1,23) n`);
    const got: string[] = []; let before: string | null = null; do { const p: any = k.ok(await k.get(`/v1/audit-events?category=support&limit=5${before ? `&before=${before}` : ''}`, U.greenOp)); got.push(...p.data.map((x: any) => x.action)); before = p.nextBefore; } while (before);
    const mine = got.filter((a) => a.startsWith('synthetic.page.')); expect(mine).toHaveLength(23); expect(new Set(mine).size).toBe(23);
    const foreign = (await k.sys(`SELECT id FROM audit_events WHERE tenant_id='ten_reap' LIMIT 1`))[0].id; expect(k.ok(await k.get(`/v1/audit-events?before=${foreign}`, U.greenOp)).data).toEqual([]);
    for (const p of ['/v1/audit-events?before=x', '/v1/energy/devices?cursor=%7B%7D', '/v1/energy/devices?cursor=bm90anNvbg', '/v1/me/home-charging?cursor=zz']) expect((await k.get(p, p.includes('energy') ? U.energyMgr : p.includes('home') ? U.driver : U.greenOp)).status, p).toBe(400);
  });
});

describe('repeated and simultaneous', () => {
  it('C22: a key belongs to one person and one request', async () => {
    const top = (as: string, amountMinor: number) => k.post('/v1/wallet/topups', as, { amountMinor, idempotencyKey: 's5-shared-key' }), of = async (as: string) => k.ok(await k.get('/v1/wallet', as)).balance.amountMinor;
    const a0 = await of(U.synth1), b0 = await of(U.shuttle); k.ok(await top(U.synth1, 2000), 201); k.ok(await top(U.shuttle, 3000), 201); k.ok(await top(U.synth1, 2000), 201); expect((await top(U.synth1, 2001)).status).toBe(409);
    expect([await of(U.synth1) - a0, await of(U.shuttle) - b0]).toEqual([2000, 3000]);
  });
  it('C24: an import with one bad row leaves nothing', async () => {
    const n = async () => (await k.sys(`SELECT (SELECT count(*)::int FROM vehicles WHERE tenant_id='ten_gog') v, (SELECT count(*)::int FROM audit_events WHERE action LIKE 'fleet.%import%' OR action='fleet.vehicle.created') a`))[0], was = await n(), head = 'plate,make,model,battery_kwh,inlet';
    const load = (...rows: string[]) => k.post('/v1/fleet/vehicles/import', U.fleetMgr, { tenantId: 'ten_gog', dryRun: false, csv: [head, ...rows].join('\n') });
    for (const bad of ['S5 002,BYD,Atto 3,minus,CCS2', 'GOV 100,BYD,Atto 3,60,CCS2', 's5 001,BYD,Atto 3,60,CCS2']) { const r = await load('S5 001,BYD,Atto 3,60,CCS2', bad); expect(r.json?.created ?? [], JSON.stringify(r.json)).toEqual([]); expect(await n(), bad).toEqual(was); } // not a number; registered already; twice in the file
    k.ok(await load('S5 001,BYD,Atto 3,60,CCS2', 'S5 002,BYD,Atto 3,60,CCS2'), 201); expect((await n()).v).toBe(was.v + 2);
  });
  it.runIf(PG)('C19 C23 C27 PostgreSQL, two instances: one decision, one top-up, one membership, and never an internal error', async () => {
    const two = await secondInstance(k.h);
    try {
      const at = (i: number) => (i % 2 ? k.h : two), all = <T,>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
      const ask = k.ok(await k.post('/v1/platform/approvals', U.admin, { kind: 'support_access', tenantId: 'ten_harbour', reason: 'SYNTHETIC: two at once', permissions: ['energy.read'], durationMinutes: 15 }), 201).id; await k.person('owner2', 'ten_harbour', 'org_admin'); await k.h.token('s5.owner2@example.invalid'); await k.h.token(U.admin2);
      const d = await all(6, (i) => at(i).req('POST', `/v1/platform/approvals/${ask}/decide`, { as: i % 3 ? U.admin2 : 's5.owner2@example.invalid', body: { decision: i % 2 ? 'approve' : 'reject', note: 'SYNTHETIC' } })); expect(d.map((x) => x.status).sort()).toEqual([200, 409, 409, 409, 409, 409]);
      expect((await k.sys(`SELECT count(*)::int n FROM audit_events WHERE target_id=$1 AND action LIKE 'platform.approval.%.support_access' AND action NOT LIKE '%requested%'`, [ask]))[0].n).toBe(1);
      const was = k.ok(await k.get('/v1/wallet', U.driver)).balance.amountMinor, t = await all(8, (i) => at(i).req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 1500, idempotencyKey: 's5-once-0001' } })); expect(t.every((x) => [201, 409].includes(x.status))).toBe(true); expect(k.ok(await k.get('/v1/wallet', U.driver)).balance.amountMinor - was).toBe(1500);
      const inv = k.ok(await k.post('/v1/invitations', U.admin, { tenantId: 'ten_harbour', email: 's5.new@example.invalid', role: 'energy_owner' }), 201), acc = await all(5, (i) => at(i).req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: 'SYNTHETIC New' } })); expect(acc.map((x) => x.status).sort()).toEqual([201, 422, 422, 422, 422]);
    } finally { await two.close(); }
  });
  it('C29: a request that nobody can read is refused as such, and never an internal error', async () => {
    const odd = ['%27%20OR%201=1--', 'x'.repeat(3000), '%F0%9F%98%80', '%00', '..%2F..%2Fetc', '%25', 'null'];
    for (const p of ['/v1/sessions/#', '/v1/sites/#', '/v1/payments/#/status', '/v1/field/visits/#', '/v1/edge/gateways/#', '/v1/fleet/plans/#', '/v1/documents/#/content', '/v1/intelligence/evidence/#', '/v1/support/cases/#/events', '/v1/commands/#', '/v1/transition/jurisdictions/#/dashboard'])
      for (const x of odd) { const r = await k.h.app.request(p.replace('#', x), { headers: { authorization: `Bearer ${await k.h.token(U.operator)}` } }), text = await r.text(); expect(r.status, `${p} ${x.slice(0, 20)}`).toBeGreaterThanOrEqual(400); expect(r.status, `${p} ${x.slice(0, 20)} ${text.slice(0, 200)}`).toBeLessThan(500); expect(text).not.toMatch(/syntax error|SELECT |relation "|node_modules/); }
  });
});
