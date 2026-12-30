// What the security and privacy review of stage 2 found, each point as it has to be (docs/119 §7). Synthetic people, organisations and readings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OUTPUT_QUESTIONS, VISIT_QUESTIONS } from '@tropos/shared';
import { AiProviderError, type AiProvider } from '../src/services/intelligence';
import { findingSource } from '../src/services/output-evidence';
import { loadPrincipal } from '../src/auth/principal';
import { U } from './helpers';
import { DAY_MS, journey, P } from './s2-site';

let j: Awaited<ReturnType<typeof journey>>; const S = { second: 's2.second@example.invalid', operator: 's2.operator@example.invalid', om: 's2.om@example.invalid' };
const open = (ref: string, as: string) => j.h.req('GET', `/v1/intelligence/evidence/${encodeURIComponent(ref)}`, { as });
const share = (finding: string, as: string, shareWith: string | null) => j.h.req('POST', `/v1/energy/findings/${finding}/access`, { as, body: { shareWith } });
/** A low facility with a job, the finding shared with REAP, and a visit of its technician. */
async function shared() { const site = await j.site(); await j.readings(site, '2026-11-13', 7, 0.62); const delegation = await j.delegate(site), o = j.ok(await j.order(site, '2026-11-19')); return { site, delegation, wo: o.id as string, finding: o.findingId as string, visit: await j.visit(o.id) }; }
beforeAll(async () => {
  j = await journey({ AI_PROVIDER: 'mock' }); await j.budgets(['ten_harbour', 'ten_reap']);
  for (const [id, email, tenant, role] of [['usr_s2_second', S.second, 'ten_green', 'service_manager'], ['usr_s2_operator', S.operator, 'ten_harbour', 'charge_operator'], ['usr_s2_om', S.om, 'ten_harbour', 'om_technician']]) {
    await j.sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC person of the review',false)`, [id, email]); await j.sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
});
afterAll(async () => { await j.close(); });

describe('consent is for one company, given by whoever decides about access', () => {
  it('a second company with access to the same facility, and a visit of its own for the job, sees nothing', async () => {
    const x = await shared(), at = (d: number) => new Date(j.h.deps.now().getTime() + d * DAY_MS).toISOString();
    const d = j.ok(await j.h.req('POST', '/v1/service-delegations', { as: S.second, body: { providerTenantId: 'ten_green', customerTenantId: 'ten_harbour', energySiteIds: [x.site], activities: ['corrective_maintenance', 'inspection'], effectiveFrom: at(-1), expiresAt: at(30) } }));
    j.ok(await j.h.req('POST', `/v1/service-delegations/${d.id}/decision`, { as: U.harbour, body: { decision: 'approve' } }));
    const v = j.ok(await j.h.req('POST', '/v1/field/visits', { as: S.second, body: { workOrderId: x.wo, activity: 'inspection', providerTenantId: 'ten_green' } })).id;
    expect((await open(`energy.finding:${x.finding}`, S.second)).status).toBe(404); expect(j.ok(await j.brief(v, S.second)).brief).toBeNull();
    const row = (tenant: string) => j.h.deps.db.tx({ tenantIds: [tenant], userId: 'usr_x', delegatedSites: [x.site] }, (q) => q.query('SELECT id FROM work_order_evidence WHERE id=$1', [x.finding])).then((r) => r.rows.length);
    expect([await row('ten_reap'), await row('ten_green')]).toEqual([1, 0]);                                       // below the application as well
    // Named instead of the first: now the second, and the first no longer.
    j.ok(await share(x.finding, U.harbour, 'ten_green')); expect((await open(`energy.finding:${x.finding}`, S.second)).status).toBe(200); expect((await open(`energy.finding:${x.finding}`, P.tech)).status).toBe(404);
  });
  it('an organisation without access in force cannot be named, neither here nor in the database', async () => {
    const x = await shared(); expect((await share(x.finding, U.energyMgr, 'ten_green')).status).toBe(422); expect((await j.order(await (async () => { const s = await j.site(); await j.readings(s, '2026-11-13', 7, 0.6); return s; })(), '2026-11-19', { share: 'ten_reap' })).status).toBe(422);
    await expect(j.sys(`UPDATE work_order_evidence SET shared_with_tenant_id='ten_green' WHERE id=$1`, [x.finding])).rejects.toThrow(/no approved access/); await expect(j.sys(`UPDATE work_order_evidence SET shared_with_tenant_id=tenant_id WHERE id=$1`, [x.finding])).rejects.toThrow();
  });
  it('who may not read the output does not order for it, share it, or learn of it; a technician orders and does not share', async () => {
    const site = await j.site(); await j.readings(site, '2026-11-13', 7, 0.6); await j.delegate(site); const fine = await j.site(); await j.readings(fine, '2026-11-13', 7, 1);
    for (const s of [site, fine]) expect((await j.order(s, '2026-11-19', { as: S.operator, share: false })).status).toBe(404); // the same for a low and for a good facility
    expect((await j.order(site, '2026-11-19', { as: S.om })).status).toBe(403); const o = j.ok(await j.order(site, '2026-11-19', { as: S.om, share: false }));
    expect((await share(o.findingId, S.om, 'ten_reap')).status).toBe(404); expect((await share(o.findingId, S.operator, null)).status).toBe(404); expect(j.ok(await j.check(site, S.om))).toMatchObject({ companies: [], jobs: [{ canShare: false }] });
    j.ok(await share(o.findingId, U.harbour, 'ten_reap')); j.ok(await share(o.findingId, U.harbour, null));                                                    // the owner gives it and takes it back
  });
  it('a finding says that a job was ordered: without the right to work orders it is not opened', async () => { const x = await shared(); expect((await open(`energy.finding:${x.finding}`, P.reader)).status).toBe(404); });
  it('the customer sees who first opened it, once for each time that it is shared', async () => {
    const x = await shared(), reads = async () => (await j.sys(`SELECT detail FROM audit_events WHERE target_id=$1 AND action='energy.finding.read'`, [x.finding])).length;
    await Promise.all([1, 2, 3].map(() => j.brief(x.visit, P.tech))); await j.brief(x.visit, P.supervisor); expect(await reads()).toBe(1);
    j.ok(await share(x.finding, U.energyMgr, 'ten_reap')); await j.brief(x.visit, P.tech); expect(await reads()).toBe(1);                                       // the same company again changes nothing
    j.ok(await share(x.finding, U.energyMgr, null)); expect(j.ok(await j.check(x.site)).jobs[0].sharedWith).toBeNull(); j.ok(await share(x.finding, U.energyMgr, 'ten_reap')); await j.brief(x.visit, P.tech); expect(await reads()).toBe(2);
  });
});

describe('when the work is over', () => {
  it('the finding is closed to the people of the visit when the visit or the order is closed', async () => {
    const x = await shared(); j.ok(await j.brief(x.visit, P.tech)); j.ok(await j.h.req('POST', `/v1/work-orders/${x.wo}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'SYNTHETIC: done by the utility' } }));
    for (const as of [P.tech, P.supervisor]) { expect((await open(`energy.finding:${x.finding}`, as)).status, as).toBe(404); expect((await j.brief(x.visit, as)).json.brief ?? null, as).toBeNull(); }
    expect((await open(`energy.finding:${x.finding}`, U.harbour)).status).toBe(200);
  });
});

describe('while a model works, also when it fails', () => {
  const during = async (x: Awaited<ReturnType<typeof shared>>, what: () => Promise<unknown>, then: (real: AiProvider, r: any, s: any) => Promise<any>, as: string = P.tech) => {
    const real = j.h.deps.aiProvider!; j.h.deps.aiProvider = { ...real, complete: async (r, s) => { await what(); return then(real, r, s); } } as AiProvider;
    try { return await j.h.req('POST', `/v1/field/visits/${x.visit}/brief/ask`, { as, body: { question: VISIT_QUESTIONS[1] } }); } finally { j.h.deps.aiProvider = real; }
  };
  const answers = (real: AiProvider, r: any, s: any) => real.complete(r, s), fails = () => Promise.reject(new AiProviderError('SYNTHETIC', 'overloaded')), breaks = () => Promise.reject(new Error('SYNTHETIC'));
  it.each([['answers', answers], ['refuses', fails], ['breaks off', breaks]] as const)('consent taken back while the model %s: nothing is shown', async (_n, then) => {
    const x = await shared(), r = await during(x, () => share(x.finding, U.energyMgr, null), then); expect([403, 404]).toContain(r.status); expect(JSON.stringify(r.json)).not.toMatch(/kWh/);
  });
  it('the emergency switch at that moment: nothing is shown to somebody whose right ended, and Tropos answers itself where it did not', async () => {
    const x = await shared(), off = (v: boolean) => j.sys('UPDATE ai_controls SET emergency_off=$1', [v]);
    try { expect((await during(x, async () => { await share(x.finding, U.energyMgr, null); await off(true); }, answers)).status).toBe(403); } finally { await off(false); }
    const y = await shared(); try { expect(j.ok(await during(y, () => off(true), fails))).toMatchObject({ by: 'tropos' }); } finally { await off(false); }
  });
  it('readings corrected at that moment: the answer has the figures of now', async () => {
    const x = await shared(), r = await during(x, () => j.readings(x.site, '2026-11-19', 1, 0.9), answers); j.ok(r);
    expect(r.json).toMatchObject({ by: 'tropos', ai: { status: 'failed', reason: 'evidence_changed' } }); expect(r.json.statements[0].text).toMatch(/1,016 kWh, 66 %/); expect(JSON.stringify(r.json)).not.toMatch(/955 kWh/);
  });
  it('one simulated quarter hour does not make the readings of a customer synthetic', async () => {
    const x = await shared(); await j.sys(`UPDATE energy_intervals SET quality='simulated' WHERE energy_site_id=$1 AND interval_start='2026-11-19T16:00:00Z'`, [x.site]);
    const real = j.h.deps.aiProvider!; let sent = 0; j.h.deps.aiProvider = { ...real, external: true, complete: async (r, s) => { sent++; return real.complete(r, s); } } as AiProvider;
    try { const r = j.ok(await j.ask(x.site, OUTPUT_QUESTIONS[1])); expect(sent).toBe(0); expect(r).toMatchObject({ by: 'tropos', ai: { status: 'unavailable', reason: 'data_class_refused' } }); } finally { j.h.deps.aiProvider = real; }
  });
  it('a question is paid by the organisation through which the person reads', async () => {
    const x = await shared(), payer = async (as: string) => { j.ok(await j.h.req('POST', `/v1/field/visits/${x.visit}/brief/ask`, { as, body: { question: VISIT_QUESTIONS[1] } })); return (await j.sys('SELECT tenant_id FROM ai_usage ORDER BY created_at DESC, id DESC LIMIT 1'))[0].tenant_id; };
    expect(await payer(P.tech)).toBe('ten_reap'); j.h.advance(1000); expect(await payer(U.energyMgr)).toBe('ten_harbour');
  });
});

describe('one job for one finding', () => {
  it('five people at the same moment: one job, and four are told that it is open', async () => {
    const site = await j.site(); await j.readings(site, '2026-11-13', 7, 0.6); const rs = await Promise.all([1, 2, 3, 4, 5].map(() => j.order(site, '2026-11-19', { share: false })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]); for (const r of rs) if (r.status === 409) expect(r.json.error.details.reason).toBe('finding_has_work_order');
  });
});
describe('the switch of the product', () => {
  it('evidence of Tropos Energy is not there where Energy is switched off, by none of the doors', async () => {
    const x = await shared(), was = j.h.deps.cfg.CAPS.energy_monitoring; j.h.deps.cfg.CAPS.energy_monitoring = 'off';
    try { expect((await j.check(x.site)).status).toBe(503); expect((await open(`energy.finding:${x.finding}`, U.harbour)).status).toBe(404); expect(j.ok(await j.brief(x.visit, P.tech)).brief).toBeNull(); } finally { j.h.deps.cfg.CAPS.energy_monitoring = was; }
  });
});

describe('the second review: a service company sees the finding, and nothing besides', () => {
  const since = /after the finding|later than the finding|days since/;
  it('not the output of the days after it, and it is told that they are not shown', async () => {
    const x = await shared(); j.h.advance(2 * DAY_MS); await j.readings(x.site, '2026-11-20', 2, 0.5);
    const own = await j.visit(x.wo, { own: true, assignee: 'usr_s2_own' }), slugs = (r: any) => r.statements.map((s: any) => s.id.split('~')[0].split('#').at(-1));
    const brief = j.ok(await j.brief(x.visit, P.tech)).brief, asked = j.ok(await j.h.req('POST', `/v1/field/visits/${x.visit}/brief/ask`, { as: P.tech, body: { question: VISIT_QUESTIONS[0] } }));
    for (const r of [brief, asked, j.ok(await open(`energy.finding:${x.finding}`, P.supervisor))]) { expect(JSON.stringify(slugs(r))).not.toMatch(/latest/); expect(JSON.stringify(r)).not.toMatch(since); expect(JSON.stringify(r)).toMatch(/19 Nov 2026: only the finding is shown to a service company/); }
    expect(JSON.stringify(slugs(j.ok(await j.brief(own, P.own)).brief))).toMatch(/latest/); // the customer's own technician
  });
  it('nothing once its supervisor has checked the record, also while the order is open', async () => {
    const x = await shared(); for (const a of ['accept', 'start', 'submit']) await j.act(x.visit, P.tech, a); expect((await open(`energy.finding:${x.finding}`, P.supervisor)).status).toBe(200);
    await j.act(x.visit, P.supervisor, 'verify', { note: 'SYNTHETIC: complete' }); for (const as of [P.tech, P.supervisor]) { expect((await open(`energy.finding:${x.finding}`, as)).status).toBe(404); expect(j.ok(await j.brief(x.visit, as)).brief).toBeNull(); }
  });
  it('not what the customer changed at a desk; the customer is told what it was', async () => {
    const x = await shared(); await j.sys('UPDATE energy_sites SET dc_kwp=45 WHERE id=$1', [x.site]);
    expect(JSON.stringify(j.ok(await j.brief(x.visit, P.tech)))).toMatch(/something that Tropos holds about the facility was changed/); expect(JSON.stringify(j.ok(await j.brief(x.visit, P.tech)))).not.toMatch(/recorded size|time of service/);
    expect(JSON.stringify(j.ok(await open(`energy.finding:${x.finding}`, U.energyMgr)))).toMatch(/the recorded size, reference yield or time of service/);
  });
  it('nothing when the consent has gone to another company between the decision and the reading, or has been given anew', async () => {
    const x = await shared(), source = findingSource(j.h.deps), p = (await loadPrincipal(j.h.deps.db, 'usr_s2_tech', 'session', 'any', j.h.deps.now()))!, grant = (await source.authorise(p, x.finding))!;
    j.ok(await share(x.finding, U.energyMgr, null)); expect(await source.read(p, x.finding, grant, 'site')).toBeNull();
    j.ok(await share(x.finding, U.energyMgr, 'ten_reap')); expect(await source.read(p, x.finding, grant, 'site')).not.toBeNull(); // read, and written down
    expect((await j.sys(`SELECT 1 FROM audit_events WHERE target_id=$1 AND action='energy.finding.read'`, [x.finding])).length).toBe(1);
  });
  it('an old consent does not come back with a new approval; another access in force keeps it', async () => {
    const x = await shared(), see = async () => (await open(`energy.finding:${x.finding}`, P.supervisor)).status, revoke = async (id: string, as: string) => j.ok(await j.h.req('POST', `/v1/service-delegations/${id}/revoke`, { as, body: { reason: 'SYNTHETIC: contract ended' } }));
    const second = await j.delegate(x.site); await revoke(second, U.harbour); expect(await see()).toBe(200);
    await revoke(x.delegation, P.service); expect(await see()).toBe(404); expect(j.ok(await j.check(x.site)).jobs[0].sharedWith).toBeNull();
    expect((await j.sys(`SELECT detail FROM audit_events WHERE target_id=$1 AND action='energy.finding.unshared'`, [x.finding])).map((r) => r.detail)).toEqual([{ providerTenantId: 'ten_reap', because: 'access_ended' }]);
    await j.delegate(x.site); await j.visit(x.wo); expect(await see()).toBe(404); j.ok(await share(x.finding, U.energyMgr, 'ten_reap')); expect(await see()).toBe(200);
    // The access ends by its date, nobody revokes it: the next approval is a new one as well.
    j.h.advance(61 * DAY_MS); expect(await see()).toBe(404); await j.delegate(x.site); await j.visit(x.wo); expect(await see()).toBe(404);
  });
  it('a consent does not pass to an access that begins later: approved early, with a gap or without', async () => {
    const x = await shared(), at = (d: number) => new Date(j.h.deps.now().getTime() + d * DAY_MS).toISOString(), see = async () => (await open(`energy.finding:${x.finding}`, P.supervisor)).status;
    const later = j.ok(await j.h.req('POST', '/v1/service-delegations', { as: P.service, body: { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [x.site], activities: ['corrective_maintenance'], effectiveFrom: at(90), expiresAt: at(120) } }));
    j.ok(await j.h.req('POST', `/v1/service-delegations/${later.id}/decision`, { as: U.harbour, body: { decision: 'approve' } })); expect(await see()).toBe(200);
    j.h.advance(95 * DAY_MS); await j.visit(x.wo); expect(await see()).toBe(404); expect(j.ok(await j.check(x.site)).jobs[0].sharedWith).toBeNull();
    j.ok(await share(x.finding, U.energyMgr, 'ten_reap')); expect(await see()).toBe(200); expect(j.ok(await j.check(x.site)).jobs[0].sharedWith).toMatchObject({ id: 'ten_reap' });
    expect((await j.sys(`SELECT action FROM audit_events WHERE target_id=$1 AND action='energy.finding.shared'`, [x.finding])).length).toBe(2);
  });
  // The date of service itself cannot go away like this: the database refuses it. Until Stage 5 the test swallowed that refusal and changed the reference yield unnoticed.
  it('no reference yield any more: the customer reads what was changed, the company only that something was; nobody reads that readings were', async () => {
    const x = await shared(); await expect(j.sys('UPDATE energy_sites SET commissioned_on=NULL WHERE id=$1', [x.site])).rejects.toThrow(/a commissioning date is never moved once recorded/); await j.sys('UPDATE energy_sites SET ref_yield_kwh_per_kwp_day=0 WHERE id=$1', [x.site]);
    const own = JSON.stringify(j.ok(await open(`energy.finding:${x.finding}`, U.energyMgr))), theirs = JSON.stringify(j.ok(await j.brief(x.visit, P.tech)));
    expect(own).toMatch(/recorded size, reference yield or time of service of the facility was changed/); expect(theirs).toMatch(/something that is recorded about the facility has to be looked at first/); expect(theirs).toMatch(/something that Tropos holds about the facility was changed/);
    for (const t of [own, theirs]) expect(t).not.toMatch(/readings were added or corrected/); expect(theirs).not.toMatch(/date of service|time of service|reference yield of the facility is not|equipment was changed/);
  });
  it('the customer does not pay for a question of the company, also when it is asked at a visit whose access has ended', async () => {
    const x = await shared(); await j.delegate(x.site); j.ok(await j.h.req('POST', `/v1/service-delegations/${x.delegation}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC: replaced' } })); await j.visit(x.wo); j.h.advance(1000);
    const before = (await j.sys('SELECT id FROM ai_usage')).length; j.ok(await j.h.req('POST', `/v1/field/visits/${x.visit}/brief/ask`, { as: P.supervisor, body: { question: VISIT_QUESTIONS[1] } }));
    const used = await j.sys('SELECT tenant_id FROM ai_usage ORDER BY created_at DESC, id DESC'); expect(used.length).toBe(before + 1); expect(used[0].tenant_id).toBe('ten_reap');
  });
  it.skipIf(!process.env.TEST_DATABASE_URL)('an order for a finding and a warranty claim for the same equipment do not wait for each other', async () => {
    const site = await j.site(), device = `edev_s2_${site}`; await j.readings(site, '2026-11-13', 7, 0.6); const rows: number[] = [];
    await j.sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter, status) VALUES ($1,'ten_harbour',$2,'inverter','SYNTHETIC','X',$1,'none','in_service')`, [device, site]);
    const last = (j.ok(await j.check(site)) as { lastDay: string }).lastDay, order = () => j.h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: site, deviceId: device, kind: 'corrective', title: 'SYNTHETIC: look at the array', outputFinding: { lastDay: last, shareWith: null } } });
    for (let i = 0; i < 12; i++) rows.push(...(await Promise.all([j.h.req('POST', '/v1/warranty-claims', { as: U.energyMgr, body: { deviceId: device, faultDescription: `SYNTHETIC fault number ${i}` } }), order(), order()])).map((r) => r.status));
    expect(rows.filter((x) => x >= 500)).toEqual([]);
  });
});
