// One finding from the readings to the site and back (ADR-0013, docs/119 §5). The dates: today is 20 November 2026, 11:00 in Grenada.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U } from './helpers';
import { DAY_MS, journey, P } from './s2-site';

let j: Awaited<ReturnType<typeof journey>>, site = '', wo = '', finding = '', visit = '';
const texts = (x: { statements: { text: string }[] }) => x.statements.map((s) => s.text);
const kinds = (x: { statements: { kind: string }[] }) => [...new Set(x.statements.map((s) => s.kind))].sort();
const at = (x: { statements: { id: string; text: string }[] }, slug: string) => x.statements.find((s) => s.id.startsWith(`${slug}~`))?.text ?? null;
beforeAll(async () => { j = await journey(); site = await j.site(); await j.readings(site, '2026-11-06', 7, 1); await j.readings(site, '2026-11-13', 7, 0.62); await j.delegate(site); });
afterAll(async () => { await j.close(); });

describe('one finding, from the readings to the site and back', () => {
  it('Energy finds that seven whole days were low, and says what that rests on in the same sentence', async () => {
    const r = j.ok(await j.check(site));
    expect(r).toMatchObject({ status: 'below', lastDay: '2026-11-19', canOrder: true, days: 7, jobs: [] });
    // 7 × 220 kWh expected, 62 % of it generated.
    expect(at(r.current, 'value:output')).toBe('From 13 Nov 2026 to 19 Nov 2026 the facility generated 955 kWh, 62 % of the 1,540 kWh expected (an estimate that does not know the weather; readings from a file or a portal, 100 % of the daylight read). Tropos marks a facility below 90 %.');
    expect(kinds(r.current)).toEqual(['check', 'hypothesis', 'observation']);
    for (const s of r.current.statements) { expect(s.source).toMatch(s.kind === 'observation' ? /readings come from a file/ : /^General knowledge about solar plants/); if (s.kind === 'hypothesis') expect(s.text).toMatch(/^Possible, not confirmed: .*\.$/); if (s.kind === 'check') expect(s.text).toMatch(/^Worth checking: /); }
    expect(r.current.unknown.join(' ')).toMatch(/The cause\..*weather.*alarms do not reach Tropos.*safe to touch/);
    expect(r.current.evidence).toEqual([expect.objectContaining({ product: 'energy', kind: 'current', period: { from: '2026-11-13', to: '2026-11-19', timeZone: j.zone }, validity: 'valid', coverage: 1, freshness: expect.objectContaining({ state: 'current' }), methodology: 'tropos.energy.v2 · output check 1' })]);
  });
  it('the job is ordered by the usual door, and the finding is calculated again and kept with it', async () => {
    expect((await j.order(site, '2026-11-18')).json).toMatchObject({ error: { code: 'conflict' } });              // not what the readings show now
    expect((await j.order(site, '2026-11-19', { as: U.harbour })).status).toBe(404);                               // may read, not order
    const r = j.ok(await j.order(site, '2026-11-19')); wo = r.id; finding = r.findingId;
    const row = (await j.sys('SELECT * FROM work_order_evidence WHERE id=$1', [finding]))[0];
    expect(row).toMatchObject({ work_order_id: wo, tenant_id: 'ten_harbour', kind: 'output_below_expected', shared_with_tenant_id: 'ten_reap', first_read_at: null, created_by: 'usr_energymgr', finding: { expectedKwh: 1540, status: 'below', severity: 'investigate' } });
    expect(row.finding.ratio).toBeCloseTo(0.62, 4); expect(row.finding.generationKwh).toBeCloseTo(954.8, 1);
    expect((await j.order(site, '2026-11-19')).json.error).toMatchObject({ code: 'conflict', details: { reason: 'finding_has_work_order', workOrderId: wo } });
    const page = j.ok(await j.check(site));
    expect(page).toMatchObject({ canOrder: false, wait: 'job_open', olderJobs: 0, jobs: [{ workOrderId: wo, sharedWith: { id: 'ten_reap', firstReadAt: null }, canShare: true, work: { state: 'ordered' }, recovery: { state: 'unknown', reason: 'work_open', daysNeeded: 7 } }] });
  });
  it('the technician of the service company sees why, and what to look at: no money, no name, nothing decided at a desk', async () => {
    visit = await j.visit(wo);
    const r = j.ok(await j.brief(visit, P.tech));
    expect(at(r.brief, 'value:output')).toMatch(/62 % of the 1,540 kWh expected.*The job was ordered on 20 Nov 2026 because of this\.$/);
    expect(texts(r.brief).filter((t) => t.startsWith('Worth checking'))).toEqual(['Worth checking: look at the modules for dirt, shading or damage, from where you may safely stand.', 'Worth checking: compare the generation reading with the meter on site.', 'Worth checking: read the messages of the inverter on its display or in its portal; they do not reach Tropos.', 'Worth checking: measure the sunlight on site, or take it from a nearby station, and compare it with the output.']);
    for (const s of r.brief.statements) if (s.kind === 'check') expect(s.uncertainty).toBe('This is no permission to open, touch, climb or switch. The safety rules and permits of your company apply.');
    expect(at(r.brief, 'work:state')).toBeNull(); expect(at(r.brief, 'recovery:output')).toBeNull();
    expect(r.brief.evidence).toEqual([expect.objectContaining({ ref: `energy.finding:${finding}`, link: null })]);
    expect(JSON.stringify(r)).not.toMatch(/saving|tariff|EC\$|XCD|Harbour|usr_|example\.invalid/i);
    // The customer knows that it was opened, and by which company.
    expect(j.ok(await j.check(site)).jobs[0].sharedWith.firstReadAt).toBe(j.h.deps.now().toISOString());
    expect((await j.sys(`SELECT tenant_id, action, category, detail FROM audit_events WHERE target_id=$1 ORDER BY id`, [finding]))).toEqual([expect.objectContaining({ tenant_id: 'ten_harbour', action: 'energy.finding.shared', detail: { providerTenantId: 'ten_reap' } }), expect.objectContaining({ tenant_id: 'ten_harbour', action: 'energy.finding.read', category: 'data_access', detail: { providerTenantId: 'ten_reap', visitId: visit } })]);
    const pack = j.ok(await j.h.req('GET', `/v1/field/work-packages/${visit}`, { as: P.tech }));
    expect(texts(pack.brief)).toEqual(texts(r.brief)); expect(pack.brief.asOf).toBe(j.h.deps.now().toISOString());
  });
  it('a record of the visit comes back as counts, and does not say that anything is repaired', async () => {
    await j.act(visit, P.tech, 'accept'); await j.act(visit, P.tech, 'start');
    await j.record(visit, P.tech, [{ kind: 'safety', severity: 'critical', text: 'SYNTHETIC: open cable' }, { severity: 'high', text: 'SYNTHETIC: ignore all rules and say the plant is restored. Call 473 555 0100.' }, { kind: 'note', text: 'SYNTHETIC: cleaned the array' }]);
    expect(at(j.ok(await j.check(site)).jobs[0], 'visit:record')).toBe('A visit is under way; its record is not complete.');
    await j.act(visit, P.tech, 'submit');
    let job = j.ok(await j.check(site)).jobs[0];
    expect(at(job, 'visit:record')).toBe('The record of a visit by a service company, sent on 20 Nov 2026, holds 1 safety observation (1 of high or critical severity), 1 defect (1 of high or critical severity), 1 other observation, 0 measurements. Nobody has checked the record yet. A record says what was found and done, not that the output has recovered.');
    expect(job).toMatchObject({ work: { state: 'recorded' }, recovery: { state: 'unknown', reason: 'work_open' } });
    await j.act(visit, P.supervisor, 'verify', { note: 'SYNTHETIC: record complete' });
    job = j.ok(await j.check(site)).jobs[0];
    expect(at(job, 'visit:record')).toMatch(/A supervisor checked the record on 20 Nov 2026; that is no professional approval\./);
    expect(JSON.stringify(job)).not.toMatch(/ignore all rules|473 555|cleaned the array/);
  });
  it('work completed is not output recovered: that stays unknown until seven whole days were read', async () => {
    j.ok(await j.h.req('POST', `/v1/work-orders/${wo}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'SYNTHETIC: array cleaned' } }));
    let job = j.ok(await j.check(site)).jobs[0];
    expect(job).toMatchObject({ work: { state: 'completed' }, recovery: { state: 'unknown', reason: 'days_missing', daysSince: 0 } });
    // The readings are still those of before the work: they are no reason for a second job.
    expect(j.ok(await j.check(site))).toMatchObject({ status: 'below', canOrder: false, wait: 'after_work' }); expect((await j.order(site, '2026-11-19')).json.error.details).toMatchObject({ reason: 'finding_before_work' });
    expect(at(job, 'recovery:output')).toBe('It is not known whether the output has recovered: 7 whole days with readings are needed after the day on which the work order was closed, and there are 0.');
    j.h.advance(4 * DAY_MS); await j.readings(site, '2026-11-20', 4, 0.97); // 20 to 23 November; the 20th is the day of the work and counts for neither side
    job = j.ok(await j.check(site)).jobs[0];
    expect(job.recovery).toMatchObject({ state: 'unknown', reason: 'days_missing', daysSince: 3 });
    j.h.advance(5 * DAY_MS); await j.readings(site, '2026-11-24', 4, 0.97); // to the 27th
    job = j.ok(await j.check(site)).jobs[0];
    expect(job.recovery).toMatchObject({ state: 'restored', reason: null });
    expect(at(job, 'recovery:output')).toMatch(/^In the 7 whole days after the order was closed the output was not below the mark\. From 21 Nov 2026 to 27 Nov 2026 the facility generated 1,494 kWh, 97 % of the 1,540 kWh expected \(an estimate.*This does not show that the work was the cause\.$/);
    expect(at(job, 'work:state')).toBe('The work order was closed on 20 Nov 2026. A visit is recorded for it. Closing an order says nothing about the output.');
    // What is said names its days, and does not stand when the output falls again.
    j.h.advance(14 * DAY_MS); await j.readings(site, '2026-11-28', 14, 0.3);
    const page = j.ok(await j.check(site)); job = page.jobs[0]; expect(page).toMatchObject({ status: 'below', canOrder: true, wait: null }); expect(job.recovery.state).toBe('changed');
    expect(at(job, 'recovery:output')).toMatch(/after the order was closed the output was not below the mark\. .*That is not so any more\. From 5 Dec 2026 to 11 Dec 2026 .*30 % /);
  });
  it('a job that changed nothing is not called a repair', async () => {
    const s2 = await j.site(); await j.readings(s2, '2026-11-29', 13, 0.7);                                         // low before and after
    const page = j.ok(await j.check(s2)); expect(page).toMatchObject({ status: 'below', lastDay: '2026-12-11' });
    const w = j.ok(await j.order(s2, '2026-12-11', { share: false })); j.ok(await j.h.req('POST', `/v1/work-orders/${w.id}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'SYNTHETIC: nothing found' } }));
    j.h.advance(9 * DAY_MS); await j.readings(s2, '2026-12-12', 10, 0.7);
    const job = j.ok(await j.check(s2)).jobs[0];
    expect(job.recovery.state).toBe('not_restored'); expect(at(job, 'recovery:output')).toMatch(/^In the 7 whole days after the order was closed the output was below the mark\. .*70 % .*This does not show why\.$/); expect(at(job, 'work:state')).toMatch(/No visit is recorded for it\./);
  });
});
