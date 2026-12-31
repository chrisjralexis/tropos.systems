// C.10.9: what sign-in, people and organisations, the operation of the platform, reporting to institutions and the rest of Energy answer,
// held against docs/api/openapi.yaml (recovery mode: s51-recovery-mode). One walk through each; the rules themselves are tested where they belong. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { sealAudit } from '../src/services/security';
import { harness, U } from './helpers';
import { describedAnswers, operationsOf, problemsOf } from './openapi';

const AREA = /^\/(healthz|readyz)$|^\/v1\/(auth\/|me$|me\/(privacy|profile|export|erasure)$|users|invitations|memberships|tenants$|subscription$|access\/|notifications|meta$|capabilities$|territories$|emission-factors$|plans|integrations\/|system\/|platform\/(?!ai|recovery)|reports\/schedules|ecosystem\/|energy\/sites\/\{id\}\/(recommendations|ev-balance|copilot)$)/;
const SITE = 'esite_harbour_cold', IND = 'ops.charging_sessions';
let h: Awaited<ReturnType<typeof harness>>, seen: Set<string>;
beforeAll(async () => { h = await harness({ CROSS_PRODUCT_REPORTING: 'on' }); seen = describedAnswers(h, AREA); });
afterAll(async () => { await h.close(); });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const ok = async (method: 'GET' | 'POST', path: string, body?: object, as: string = U.admin) => { const r = await h.req(method, path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBeLessThan(300); return r.json; };
const get = (path: string, as?: string) => ok('GET', path, undefined, as), post = (path: string, body: object = {}, as?: string) => ok('POST', path, body, as);

it('what a deployment is, before anybody has signed in', async () => {
  for (const p of ['/healthz', '/readyz', '/v1/meta', '/v1/capabilities', '/v1/territories', '/v1/emission-factors', '/v1/plans', '/v1/plans/catalogue', '/v1/integrations/vendors', '/v1/integrations/adapters'])
    expect((await h.req('GET', p)).status, p).toBe(200);
  const ready = await (async () => { h.deps.heartbeat.draining = true; try { return await h.req('GET', '/readyz'); } finally { h.deps.heartbeat.draining = false; } })();
  expect(ready.status).toBe(503); expect(ready.json).toEqual({ status: 'not_ready', reason: 'shutting down' });
});

describe('signing in', () => {
  it('a session is started, renewed, listed, ended one by one and all together', async () => {
    const start = async () => (await h.req('POST', '/v1/auth/session', { body: { idToken: (await h.req('POST', '/v1/auth/dev-login', { body: { email: U.tech } })).json.token } })).json;
    const app = createApp(h.deps, h.svc), as = async (token: string, method: string, path: string) => { const r = await app.request(path, { method, headers: { authorization: `Bearer ${token}` } }), json = await r.json() as any; expect(problemsOf(method, path, r.status, json), path).toEqual([]); return { status: r.status, json }; };
    const one = await start(), two = await start(); const next = await h.req('POST', '/v1/auth/refresh', { body: { refreshToken: one.refreshToken } });
    expect(next.status).toBe(200); expect(next.json.refreshToken).not.toBe(one.refreshToken); expect(next.json.sessionId).toBe(one.sessionId);
    const mine = await as(next.json.accessToken, 'GET', '/v1/auth/sessions'); expect(mine.json.data.filter((s: any) => s.current).map((s: any) => s.id)).toEqual([one.sessionId]); expect(mine.json.data.length).toBeGreaterThanOrEqual(2);
    expect((await as(next.json.accessToken, 'POST', `/v1/auth/sessions/${two.sessionId}/revoke`)).json).toEqual({ revoked: true }); seen.add('post /v1/auth/sessions/{id}/revoke'); // asked with a session, not with the token of the harness
    expect((await as(two.accessToken, 'GET', '/v1/me')).status).toBe(401);
    await get('/v1/auth/sessions', U.tech); await post('/v1/auth/logout', {}, U.tech); expect((await post('/v1/auth/logout-all', {}, U.fleetDriver))).toEqual({ signedOut: true });
  });
  it('the caller, their choices and a copy of their data', async () => {
    expect((await get('/v1/me', U.energyMgr)).memberships[0]).toMatchObject({ role: 'energy_manager' }); await get('/v1/me/privacy', U.driver); await post('/v1/me/privacy', { notify: { email: true } }, U.driver); await post('/v1/me/profile', { phone: null }, U.driver);
    await post('/v1/me/export', {}, U.driver); await post('/v1/me/erasure', { confirm: 'ERASE MY ACCOUNT' }, U.shuttle); await get('/v1/notifications', U.driver); await post('/v1/notifications/read', {}, U.driver);
  });
});

it('people of an organisation: invited, accepted, given a role, stopped and recovered', async () => {
  const org = await post('/v1/tenants', { id: 'ten_c109', name: 'SYNTHETIC organisation', kind: 'energy_client', planId: 'energy_per_site', products: ['energy'], adminEmail: 'c109.admin@example.invalid' }); await get('/v1/tenants');
  await post('/v1/platform/subscriptions', { tenantId: 'ten_c109', planId: 'energy_per_site', billingPeriod: 'monthly', trialDays: 30, limits: { site: 1, user: 'unlimited' }, reason: 'SYNTHETIC trial of the test' });
  const admin = (await h.req('POST', '/v1/invitations/accept', { body: { token: org.adminInvitation.token, displayName: 'SYNTHETIC administrator' } })); expect(admin.status, JSON.stringify(admin.json)).toBe(201);
  const A = 'c109.admin@example.invalid', inv = await post('/v1/invitations', { tenantId: 'ten_c109', email: 'c109.owner@example.invalid', role: 'energy_owner', siteIds: ['esite_c109'] }, A);
  const person = (await h.req('POST', '/v1/invitations/accept', { body: { token: inv.token, displayName: 'SYNTHETIC owner' } })).json; expect(person).toMatchObject({ tenantId: 'ten_c109', role: 'energy_owner' });
  const other = await post('/v1/invitations', { tenantId: 'ten_c109', email: 'c109.other@example.invalid', role: 'energy_owner' }, A); await post(`/v1/invitations/${other.id}/revoke`, {}, A);
  expect((await get('/v1/invitations', A)).data.map((x: any) => `${x.state} ${x.siteIds}`).sort()).toEqual(['accepted esite_c109', 'accepted null', 'revoked null']);
  await post('/v1/memberships', { userId: person.userId, tenantId: 'ten_c109', role: 'energy_manager' }, A); await post('/v1/memberships/revoke', { userId: person.userId, tenantId: 'ten_c109', role: 'energy_manager' }, A);
  expect((await get('/v1/users', A)).data.map((x: any) => x.role).sort()).toEqual(['energy_owner', 'org_admin']);
  expect(await post(`/v1/users/${person.userId}/deactivate`, {}, A)).toEqual({ userId: person.userId, active: false }); await post(`/v1/users/${person.userId}/reactivate`, {}, A);
  expect(await post(`/v1/users/${person.userId}/recover`, {}, A)).toMatchObject({ userId: person.userId, token: expect.any(String) });
  expect(await get('/v1/subscription', A)).toMatchObject({ tenantId: 'ten_c109', subscription: { status: 'trial', trialDaysLeft: 30, priced: false } }); await get('/v1/access/matrix', A);
  // An organisation that does not exist has no roles, not roles with nobody in them; another one is not named to its neighbour.
  expect((await h.req('GET', '/v1/access/matrix?tenantId=ten_nobody', { as: U.admin })).status).toBe(404); expect((await h.req('GET', '/v1/access/matrix?tenantId=ten_harbour', { as: A })).status).toBe(404);
  expect((await get('/v1/access/matrix?tenantId=ten_c109')).tenantId).toBe('ten_c109');
});

describe('the operation of the platform', () => {
  it('support access: asked for by one person, allowed by another, ended early', async () => {
    const a = await post('/v1/platform/approvals', { kind: 'support_access', tenantId: 'ten_harbour', reason: 'SYNTHETIC: a reading is missing', permissions: ['energy.read'], durationMinutes: 30 });
    expect((await h.req('POST', `/v1/platform/approvals/${a.id}/decide`, { as: U.admin, body: { decision: 'approve', note: 'SYNTHETIC: my own' } })).status).toBe(403);
    const d = await post(`/v1/platform/approvals/${a.id}/decide`, { decision: 'approve', note: 'SYNTHETIC: agreed' }, U.admin2); expect(d).toMatchObject({ state: 'approved', grantId: expect.any(String) });
    expect((await get('/v1/platform/access-grants')).data).toEqual([expect.objectContaining({ id: d.grantId, active: true, permissions: ['energy.read'], revokedAt: null })]); await get('/v1/platform/approvals');
    await post(`/v1/platform/access-grants/${d.grantId}/revoke`); expect((await get('/v1/platform/access-grants')).data[0]).toMatchObject({ active: false, revokedAt: expect.any(String) });
  });
  it('accounts, incidents, events and the seal of the audit log', async () => {
    const id = (await get('/v1/platform/users?tenantId=ten_green')).data[0].id; await post(`/v1/platform/users/${id}/suspend`, { reason: 'SYNTHETIC: a lost phone' }); expect(await post(`/v1/platform/users/${id}/reactivate`, { reason: 'SYNTHETIC: found again' })).toEqual({ id, suspended: false });
    const i = await post('/v1/platform/incidents', { severity: 'S3', title: 'SYNTHETIC incident', note: 'SYNTHETIC: nobody is affected', tenantId: 'ten_harbour' }); expect(await post(`/v1/platform/incidents/${i.id}/update`, { status: 'resolved', severity: 'S4', note: 'SYNTHETIC: over' })).toEqual({ id: i.id, status: 'resolved', severity: 'S4' });
    expect((await get('/v1/platform/incidents')).data[0].timeline.map((x: any) => x.kind)).toEqual(['note', 'status', 'severity', 'note']); await get('/v1/platform/security-events');
    expect(await post('/v1/platform/audit/seal')).toEqual({ sealed: 0, hash: null }); await sealAudit(h.deps, 0); // the route leaves the last minute out
    expect(await get('/v1/platform/audit/verify')).toMatchObject({ ok: true, seals: 1, brokenSealId: null });
  });
  it('health, jobs and messages: an error is shown without addresses or keys', async () => {
    const error = "'550 no mailbox person@example.org, sent Bearer abc.def.ghijklmnop'";
    const [job] = await sys(`INSERT INTO jobs (kind, state, attempts, max_attempts, last_error, run_at) VALUES ('c109.synthetic','dead',5,5,${error},now()) RETURNING id`);
    const m = (await sys(`SELECT id FROM outbound_messages LIMIT 1`))[0]; await sys(`UPDATE outbound_messages SET state='failed', secret_ciphertext=NULL, last_error=${error} WHERE id=$1`, [m.id]);
    for (const path of ['/v1/platform/jobs', '/v1/system/jobs', '/v1/platform/messages']) { const text = JSON.stringify(await get(path)); expect(text, path).toContain('550 no mailbox'); expect(text, path).not.toMatch(/person@example\.org|ghijklmnop/); }
    await post(`/v1/system/jobs/${job.id}/retry`); const waits = (await sys(`SELECT id FROM outbound_messages WHERE state='queued' LIMIT 1`))[0]; if (waits) await post(`/v1/platform/messages/${waits.id}/cancel`); expect(waits).toBeTruthy();
    for (const path of ['/v1/platform/overview', '/v1/system/health', '/v1/platform/integrations', '/v1/integrations/register']) await get(path);
  });
  it('territories and licensed quantities', async () => {
    const t = { code: 'XT', name: 'SYNTHETIC territory', currency: 'XCD', timezone: 'America/St_Lucia', utcOffsetHours: -4, vatRateBps: 1250, reason: 'SYNTHETIC: only for the test' };
    expect((await post('/v1/platform/territories', t)).readiness.length).toBeGreaterThan(0); expect((await get('/v1/platform/territories/XT/history')).versions).toHaveLength(1);
    const s = await post('/v1/platform/subscriptions', { tenantId: 'ten_harbour', planId: 'energy_per_site', bundle: ['fleet_per_vehicle'], billingPeriod: 'agreement', limits: { site: 3 }, agreementRef: 'EA-SYNTHETIC', reason: 'SYNTHETIC quantities' }); await get('/v1/platform/subscriptions');
    expect(await post(`/v1/platform/subscriptions/${s.id}/status`, { status: 'past_due', reason: 'SYNTHETIC: a late invoice' })).toMatchObject({ id: s.id, status: 'past_due' });
  });
});

describe('what was left of Energy, and reporting to institutions', () => {
  it('advice, charging against sunlight, and the assistant while AI is off', async () => {
    await get(`/v1/energy/sites/${SITE}/recommendations`, U.harbour); expect((await get(`/v1/energy/sites/${SITE}/ev-balance`, U.harbour)).evChargingKwh).toMatchObject({ value: null, source: 'unavailable' }); await get('/v1/energy/sites/esite_coral_resort/ev-balance', U.energyMgr);
    expect(await post(`/v1/energy/sites/${SITE}/copilot`, { question: 'How did this site perform over the last 30 days?' }, U.harbour)).toMatchObject({ answer: null, ai: { status: 'unavailable' } });
  });
  it('a file of a simulated portal, and the plan of drafts', async () => {
    await post('/v1/integrations/huawei.fusionsolar/simulate', { energySiteId: SITE, date: '2026-11-18' }, U.energyMgr); expect((await post('/v1/integrations/huawei.fusionsolar/simulate', { energySiteId: SITE, date: '2026-11-18' }, U.energyMgr)).duplicate).toBe(true); await get('/v1/integrations/raw', U.energyMgr);
    const s = await post('/v1/reports/schedules', { energySiteId: SITE, cadence: 'monthly' }, U.energyMgr); await sys(`UPDATE report_schedules SET paused_at=now(), paused_reason='SYNTHETIC: the preparer left' WHERE id=$1`, [s.id]);
    expect((await get(`/v1/reports/schedules?energySiteId=${SITE}`, U.energyMgr)).data[0]).toMatchObject({ id: s.id, status: 'paused', delivery: 'none' }); expect((await post(`/v1/reports/schedules/${s.id}/resume`, {}, U.energyMgr)).status).toBe('active');
  });
  it('a consent to report: given, seen, taken back', async () => {
    const c = { tenantId: 'ten_gog', jurisdiction: 'GD', indicator: IND }, first = await post('/v1/ecosystem/consents', c, U.orgAdmin); expect(await post('/v1/ecosystem/consents', c, U.orgAdmin)).toEqual({ id: first.id, changed: false, active: true });
    expect((await get('/v1/ecosystem/consents?tenantId=ten_gog', U.orgAdmin)).consents[0]).toMatchObject({ id: first.id, active: true }); await get(`/v1/ecosystem/own-preview?tenantId=ten_gog&indicator=${IND}&period=2026`, U.orgAdmin);
    expect(await post('/v1/ecosystem/consents/revoke', c, U.orgAdmin)).toMatchObject({ active: false });
  });
});

it('a copy of a technician’s data has their visits and working times, and not the words about a customer’s installation', async () => {
  await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, title, kind, state, created_by, created_at) VALUES ('wo_c109','ten_reap','esite_reap_office','SYNTHETIC customer job','preventive','open','usr_energymgr',now())`);
  await sys(`INSERT INTO service_visits (id, tenant_id, energy_site_id, work_order_id, activity, title, instructions, state, assignee_user_id, created_by, created_at, updated_at) VALUES ('sv_c109','ten_reap','esite_reap_office','wo_c109','inspection','SYNTHETIC customer job','SYNTHETIC gate code','assigned','usr_tech','usr_energymgr',now(),now())`);
  await sys(`INSERT INTO field_time_entries (id, tenant_id, visit_id, user_id, kind, started_at, ended_at, created_at) VALUES ('ft_c109','ten_reap','sv_c109','usr_tech','work','2026-11-19T12:00:00Z','2026-11-19T14:00:00Z',now())`);
  await sys(`INSERT INTO field_observations (id, visit_id, tenant_id, energy_site_id, kind, text, author_user_id, author_tenant_id, recorded_at, received_at) VALUES ('fo_c109','sv_c109','ten_reap','esite_reap_office','note','SYNTHETIC words about the installation','usr_tech','ten_reap',now(),now())`);
  const mine = await post('/v1/me/export', {}, U.tech), text = JSON.stringify(mine);
  expect(mine.fieldVisits).toEqual([expect.objectContaining({ id: 'sv_c109', state: 'assigned' })]); expect(mine.fieldTime).toEqual([expect.objectContaining({ id: 'ft_c109', kind: 'work' })]); expect(mine.fieldNotes).toHaveLength(1);
  expect(text).not.toMatch(/gate code|customer job|words about the installation/); expect((await post('/v1/me/export', {}, U.operator)).fieldTime).toEqual([]);
});

it('what is open at an organisation that leaves (C.11B; its workflow: c11b-leaving)', async () => { expect((await h.req('GET', '/v1/platform/organisations/ten_harbour/offboarding', { as: U.admin })).status).toBe(200); });

it('every operation of these areas answered and was held against the document', () => {
  expect(operationsOf(AREA).filter((o) => !seen.has(o))).toEqual([]);
});
