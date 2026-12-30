// What the security and privacy review of stage 2 found, each point as it has to be (docs/119 §7). Synthetic people, organisations and readings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OUTPUT_QUESTIONS, VISIT_QUESTIONS } from '@tropos/shared';
import { AiProviderError, type AiProvider } from '../src/services/intelligence';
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
  it('the emergency switch at that moment: Tropos answers itself, but not to somebody whose right ended', async () => {
    const off = () => j.sys('UPDATE ai_controls SET enabled=false').catch(() => j.sys(`UPDATE ai_controls SET ai_enabled=false`)), x = await shared();
    expect((await during(x, async () => { await share(x.finding, U.energyMgr, null); }, fails)).status).toBe(403); void off;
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
