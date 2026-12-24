// C.10.1: choosing jobs and people by name in Field dispatch. What a service provider may see of a customer is decided by
// the delegation in force: these installations, these activities, now. All people, organisations and equipment are synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { describedAnswers, operationsOf } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
let seen: Set<string>; // every answer of this area is held against docs/api/openapi.yaml (C.10.6)
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const at = (days: number) => new Date(h.deps.now().getTime() + days * 86_400_000).toISOString();
const req = (method: string, path: string, as: string | undefined, body?: unknown) => h.req(method, path, { as, body });
const SVC = 'c101.service@example.invalid', DISP = 'c101.dispatch@example.invalid', SUP = 'c101.supervisor@example.invalid', T1 = 'c101.tech@example.invalid', GONE = 'c101.gone@example.invalid', GDISP = 'c101.other@example.invalid';
let delegation = '', visitId = '';

type Job = { workOrderId: string; provider: { tenantId: string; name: string } | null; activities: string[]; siteName: string; organisation: string; openVisits: number };
const jobs = async (as: string) => { const r = await req('GET', '/v1/field/dispatch/work-orders', as); expect(r.status, JSON.stringify(r.json)).toBe(200); return r.json.data as Job[]; };
const c101 = (js: Job[]) => js.filter((j) => j.workOrderId.startsWith('wo_c101_'));

beforeAll(async () => {
  h = await harness(); seen = describedAnswers(h, '/v1/field');
  for (const [id, email, name, tenant, role] of [
    ['usr_c101_svc', SVC, 'SYNTHETIC Service Manager', 'ten_reap', 'service_manager'], ['usr_c101_disp', DISP, 'SYNTHETIC Dispatcher', 'ten_reap', 'dispatcher'], ['usr_c101_sup', SUP, 'SYNTHETIC Supervisor', 'ten_reap', 'field_supervisor'],
    ['usr_c101_t1', T1, 'SYNTHETIC Technician', 'ten_reap', 'field_technician'], ['usr_c101_gone', GONE, 'SYNTHETIC Former Technician', 'ten_reap', 'field_technician'], ['usr_c101_other', GDISP, 'SYNTHETIC Other Dispatcher', 'ten_green', 'dispatcher'],
  ]) {
    await sys('INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,$3,false)', [id, email, name]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  await sys(`UPDATE users SET disabled_at=$1 WHERE id='usr_c101_gone'`, [at(-1)]);
  const s = await req('POST', '/v1/energy/sites', U.energyMgr, { id: 'esite_c101_other', tenantId: 'ten_harbour', portfolio: 'C101', name: 'SYNTHETIC C.10.1 second installation', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10, acKw: 8 });
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  for (const [id, site, kind, state] of [['wo_c101_prev', 'esite_harbour_cold', 'preventive', 'open'], ['wo_c101_corr', 'esite_harbour_cold', 'corrective', 'open'], ['wo_c101_done', 'esite_harbour_cold', 'preventive', 'done'], ['wo_c101_elsewhere', 'esite_c101_other', 'preventive', 'open']])
    await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour',$2,$3,$4,$5,'usr_energymgr')`, [id, site, kind, `SYNTHETIC ${id}`, state]);
});
afterAll(async () => { await h.close(); });

describe('which jobs a dispatcher may choose', () => {
  it('without a delegation a provider sees none of the customer\'s jobs', async () => {
    for (const who of [SVC, DISP]) expect(c101(await jobs(who))).toEqual([]);
    expect((await req('GET', '/v1/field/dispatch/people?workOrderId=wo_c101_prev&providerTenantId=ten_reap', DISP)).status).toBe(404);
  });
  it('under a delegation: open jobs at the delegated installation, of the kinds the customer approved, and nothing else', async () => {
    const d = await req('POST', '/v1/service-delegations', SVC, { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'], activities: ['preventive_maintenance'], effectiveFrom: at(-1), expiresAt: at(60) });
    delegation = d.json.id;
    const listed = async (as: string) => (await req('GET', '/v1/service-delegations', as)).json.data.find((x: { id: string }) => x.id === delegation);
    // The customer sees what it is asked to approve; the provider cannot use a request to look up an installation's name.
    expect(await listed(U.harbour)).toMatchObject({ provider: expect.stringContaining('REAP'), customer: expect.any(String), installations: [{ id: 'esite_harbour_cold', name: expect.any(String) }] });
    expect((await listed(SVC)).installations).toBeNull();
    expect(c101(await jobs(DISP))).toEqual([]); // proposed, not approved
    expect((await req('POST', `/v1/service-delegations/${delegation}/decision`, U.harbour, { decision: 'approve' })).status).toBe(200);
    expect((await listed(SVC)).installations).toEqual([{ id: 'esite_harbour_cold', name: expect.any(String) }]);
    expect(c101(await jobs(DISP))).toEqual([expect.objectContaining({ workOrderId: 'wo_c101_prev', provider: { tenantId: 'ten_reap', name: expect.any(String) }, activities: ['preventive_maintenance'], openVisits: 0 })]);
    expect(Object.keys(c101(await jobs(DISP))[0]!).sort()).toEqual(['activities', 'dueOn', 'energySiteId', 'kind', 'openVisits', 'organisation', 'provider', 'siteName', 'state', 'title', 'workOrderId']); // no findings, cost, or the customer's people
  });
  it('an approval that starts later is told apart from a refusal, and opens nothing before its day (C.11A)', async () => {
    const list = async (as: string) => (await req('GET', '/v1/field/dispatch/work-orders', as)).json;
    const ask = async (from: number) => (await req('POST', '/v1/service-delegations', SVC, { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_c101_other'], activities: ['corrective_maintenance'], effectiveFrom: at(from), expiresAt: at(60) })).json.id as string;
    const decide = (id: string, decision: string) => req('POST', `/v1/service-delegations/${id}/decision`, U.harbour, { decision, note: 'SYNTHETIC decision' });
    const later = await ask(2), refused = await ask(2), revoked = await ask(2), jobsBefore = c101((await list(DISP)).data);
    expect((await list(DISP)).startsLater).toEqual([]); // asked for, not approved
    await decide(later, 'approve'); await decide(refused, 'decline'); await decide(revoked, 'approve'); await req('POST', `/v1/service-delegations/${revoked}/revoke`, U.harbour, { reason: 'SYNTHETIC no longer needed' });
    expect((await list(DISP)).startsLater).toEqual([{ id: later, provider: expect.stringContaining('REAP'), organisation: expect.any(String), siteNames: ['SYNTHETIC C.10.1 second installation'], activities: ['corrective_maintenance'], effectiveFrom: at(2) }]);
    expect(c101((await list(DISP)).data)).toEqual(jobsBefore); // no job of that installation before its day
    expect((await req('POST', '/v1/field/visits', DISP, { workOrderId: 'wo_c101_elsewhere', activity: 'corrective_maintenance', providerTenantId: 'ten_reap' })).status).toBe(404);
    expect((await list(GDISP)).startsLater).toEqual([]); // another provider learns nothing
    await req('POST', `/v1/service-delegations/${later}/revoke`, U.harbour, { reason: 'SYNTHETIC end of test' }); expect((await list(DISP)).startsLater).toEqual([]);
  });
  it('another provider and a person without a dispatch permission get nothing', async () => {
    expect(c101(await jobs(GDISP))).toEqual([]);
    expect((await req('GET', '/v1/field/dispatch/work-orders', T1)).status).toBe(403);
    expect((await req('GET', '/v1/field/dispatch/work-orders', undefined)).status).toBe(401);
  });
  it('the owner sees all its own open jobs, for its own staff', async () => {
    const own = c101(await jobs(U.energyMgr));
    expect(own.map((j) => j.workOrderId).sort()).toEqual(['wo_c101_corr', 'wo_c101_elsewhere', 'wo_c101_prev']);
    expect(own.every((j) => j.provider === null)).toBe(true);
    expect(own.find((j) => j.workOrderId === 'wo_c101_corr')!.activities[0]).toBe('corrective_maintenance');
  });
});

describe('who can be sent', () => {
  it('people of the performing organisation who do field work, by name; never someone who left', async () => {
    const r = await req('GET', '/v1/field/dispatch/people?workOrderId=wo_c101_prev&providerTenantId=ten_reap', DISP);
    expect(r.status).toBe(200);
    const ids = r.json.data.map((x: { userId: string }) => x.userId);
    expect(r.json.data).toContainEqual({ userId: 'usr_c101_t1', name: 'SYNTHETIC Technician', role: 'field_technician' });
    expect(ids).toContain('usr_c101_sup');
    for (const no of ['usr_c101_gone', 'usr_c101_disp', 'usr_c101_other']) expect(ids).not.toContain(no);
  });
  it('is refused for a job outside the delegation, another provider, or the wrong organisation', async () => {
    for (const [as, q] of [[DISP, 'workOrderId=wo_c101_elsewhere&providerTenantId=ten_reap'], [GDISP, 'workOrderId=wo_c101_prev&providerTenantId=ten_green'], [GDISP, 'workOrderId=wo_c101_prev&providerTenantId=ten_reap'], [DISP, 'workOrderId=wo_c101_prev'], [T1, 'workOrderId=wo_c101_prev&providerTenantId=ten_reap'], [DISP, 'workOrderId=wo_none&providerTenantId=ten_reap']] as const)
      expect([as, q, (await req('GET', `/v1/field/dispatch/people?${q}`, as)).status]).toEqual([as, q, 404]);
  });
  it('a chosen job, activity and person make a visit; it can be given to somebody else later', async () => {
    const [job] = c101(await jobs(DISP));
    const v = await req('POST', '/v1/field/visits', DISP, { workOrderId: job!.workOrderId, activity: job!.activities[0], providerTenantId: job!.provider!.tenantId });
    expect(v.json).toMatchObject({ state: 'planned' }); visitId = v.json.id;
    const who = await req('GET', `/v1/field/dispatch/people?visitId=${visitId}`, DISP);
    expect(who.json.data.map((x: { userId: string }) => x.userId)).toContain('usr_c101_t1');
    expect((await req('POST', `/v1/field/visits/${visitId}/transition`, DISP, { action: 'assign', assigneeUserId: 'usr_c101_t1' })).status).toBe(200);
    expect(c101(await jobs(DISP))[0]!.openVisits).toBe(1);
    for (const as of [T1, GDISP, U.harbour]) expect([as, (await req('GET', `/v1/field/dispatch/people?visitId=${visitId}`, as)).status]).toEqual([as, 404]);
  });
});

describe('who may do what with a visit (C.10.6)', () => {
  it('the owner may call a provider\'s visit off, and is not offered to choose its people', async () => {
    const can = async (as: string) => (await req('GET', '/v1/field/visits?scope=team', as)).json.data.find((v: { id: string }) => v.id === visitId).can;
    expect(await can(DISP)).toMatchObject({ dispatch: true, cancel: true });
    // The energy manager acts for the customer here: what is offered is what Core accepts.
    expect(await can(U.energyMgr)).toMatchObject({ dispatch: false, cancel: true });
    expect((await req('GET', `/v1/field/dispatch/people?visitId=${visitId}`, U.energyMgr)).status).toBe(404);
    expect(await can(U.harbour)).toMatchObject({ dispatch: false, cancel: false });
  });
});

describe('names', () => {
  it('colleagues are named; the customer learns the provider, not the provider\'s person', async () => {
    for (const as of [DISP, SUP]) {
      const r = await req('GET', '/v1/field/visits?scope=team', as);
      expect(r.json.people.usr_c101_t1).toBe('SYNTHETIC Technician');
      expect(r.json.data.find((v: { id: string }) => v.id === visitId)).toMatchObject({ organisation: expect.any(String), provider: expect.any(String) });
    }
    const list = await req('GET', '/v1/field/visits?scope=team', U.harbour), one = await req('GET', `/v1/field/visits/${visitId}`, U.harbour); // the customer's own person; the energy manager also works for REAP
    expect(one.json.visit.provider).toBeTruthy();
    for (const r of [list, one]) { expect(r.status).toBe(200); expect(JSON.stringify(r.json)).not.toContain('SYNTHETIC Technician'); expect(JSON.stringify(r.json)).not.toContain('SYNTHETIC Dispatcher'); }
  });
  it('when the customer revokes the delegation, its jobs disappear from the provider\'s list at once', async () => {
    expect((await req('POST', `/v1/service-delegations/${delegation}/revoke`, U.harbour, { reason: 'C.10.1 test revocation' })).status).toBe(200);
    expect(c101(await jobs(DISP))).toEqual([]);
    expect((await req('GET', '/v1/field/dispatch/people?workOrderId=wo_c101_prev&providerTenantId=ten_reap', DISP)).status).toBe(404);
  });

  it('both dispatch lists answered in this file, as the API document describes it', () => {
    expect(operationsOf('/v1/field').filter((o) => /dispatch/.test(o) && !seen.has(o))).toEqual([]);
  });
});
