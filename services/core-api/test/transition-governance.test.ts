// Phase 6.2 §6–7: per-jurisdiction methodology governance (API and app role), stated uncertainty, data quality.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const E = { c: 'transition.contributor@example.invalid', r: 'transition.reviewer@example.invalid', p: 'transition.publisher@example.invalid', v: 'transition.viewer@example.invalid', xa: 'transition.islanda@example.invalid' };
const as = <T>(userId: string, fn: (q: any) => Promise<T>) => h.deps.db.tx({ tenantIds: [], userId }, fn);
const propose = (who: string, code: string, body: object) => h.req('POST', `/v1/transition/jurisdictions/${code}/method-decisions`, { as: who, body: {
  subjectKind: 'factor', subject: 'diesel_ipcc2006_v1', version: '1', decision: 'approved', institution: 'Statistics office (synthetic)', reference: 'SYN-TEST-1', decidedOn: '2026-11-01', effectiveFrom: '2025', ...body } });

describe('methodology approval is per jurisdiction and needs two people', () => {
  it('Grenada\'s synthetic approvals do not apply to Island A', async () => {
    const gd = (await h.req('GET', '/v1/transition/jurisdictions/GD/methods?period=2025', { as: E.v })).json;
    const xa = (await h.req('GET', '/v1/transition/jurisdictions/XA/methods?period=2025', { as: E.xa })).json;
    const s = (j: any, k: string, v: string) => j.subjects.find((x: any) => x.subject === k && x.version === v).approval;
    expect(s(gd, 're_generation_share', '2.0')).toMatchObject({ status: 'approved', synthetic: true, reference: expect.stringMatching(/^SYNTHETIC-/) });
    expect(s(xa, 're_generation_share', '2.0').status).toBe('not_approved');
    expect(s(gd, 're_supply_share', '1.0').status).toBe('not_approved');
    expect(s(gd, 're_generation_share', '2.0').synthetic).toBe(true);
    // Before the effective period it is not approved.
    expect(s((await h.req('GET', '/v1/transition/jurisdictions/GD/methods?period=2022', { as: E.v })).json, 're_generation_share', '2.0').status).toBe('not_approved');
  });

  it('a proposal is not an approval until a different publisher confirms it', async () => {
    expect((await propose(E.v, 'GD', {})).status).toBe(403);
    expect((await propose(E.c, 'GD', {})).status).toBe(403);
    expect((await propose(E.r, 'GD', { subject: 'nonexistent' })).status).toBe(400);
    expect((await propose(E.r, 'GD', { subjectKind: 'method', subject: 're_generation_share', version: '1.0' })).status).toBe(409); // retired
    const p = await propose(E.r, 'GD', {});
    expect(p.status).toBe(201);
    const pending = (await h.req('GET', '/v1/transition/jurisdictions/GD/methods?period=2025', { as: E.v })).json;
    expect(pending.subjects.find((x: any) => x.subject === 'diesel_ipcc2006_v1').approval.status).toBe('not_approved');
    expect((await h.req('POST', `/v1/transition/method-decisions/${p.json.id}/confirm`, { as: E.r })).status).toBe(403);
    expect((await h.req('POST', `/v1/transition/method-decisions/${p.json.id}/confirm`, { as: E.xa })).status).toBe(404);
    expect((await h.req('POST', `/v1/transition/method-decisions/${p.json.id}/confirm`, { as: E.p })).status).toBe(200);
    expect((await h.req('POST', `/v1/transition/method-decisions/${p.json.id}/confirm`, { as: E.p })).status).toBe(409);
    const after = (await h.req('GET', '/v1/transition/jurisdictions/GD/methods?period=2025', { as: E.v })).json;
    expect(after.subjects.find((x: any) => x.subject === 'diesel_ipcc2006_v1').approval).toMatchObject({ status: 'approved', reference: 'SYN-TEST-1' });
    // A publisher cannot confirm their own proposal.
    const own = await propose(E.p, 'GD', { reference: 'SYN-TEST-2' });
    expect((await h.req('POST', `/v1/transition/method-decisions/${own.json.id}/confirm`, { as: E.p })).json.error.message).toMatch(/separation of duties/);
  });

  it('the database enforces the same rules for the application role; history is append-only', async () => {
    const ins = (sql: string, a: unknown[]) => (q: any) => q.query(sql, a);
    const row = `INSERT INTO transition_method_decisions (jurisdiction,subject_kind,subject,version,decision,institution,reference,decided_on,effective_from,synthetic,proposed_by) VALUES ($1,'method','re_supply_share','1.0','approved','Inst','REF','2026-01-01','2025',$2,$3) RETURNING id`;
    await expect(as('usr_tr_viewer', ins(row, ['GD', true, 'usr_tr_viewer']))).rejects.toThrow();
    await expect(as('usr_tr_xa', ins(row, ['GD', true, 'usr_tr_xa']))).rejects.toThrow();
    await expect(as('usr_tr_review', ins(row, ['GD', true, 'usr_tr_publish']))).rejects.toThrow();     // as someone else
    await expect(h.deps.db.sys(ins(row, ['GD', false, 'usr_tr_review']))).rejects.toThrow(/synthetic/);   // demo jurisdiction holds synthetic decisions only
    const id = (await as<any>('usr_tr_publish', ins(row, ['GD', true, 'usr_tr_publish']))).rows[0].id;
    await expect(as('usr_tr_publish', ins(`INSERT INTO transition_method_confirmations (decision_id,jurisdiction,confirmed_by) VALUES ($1,'GD','usr_tr_publish')`, [id]))).rejects.toThrow(/separation of duties/);
    await expect(as('usr_tr_review', ins(`INSERT INTO transition_method_confirmations (decision_id,jurisdiction,confirmed_by) VALUES ($1,'GD','usr_tr_review')`, [id]))).rejects.toThrow();
    await expect(h.deps.db.sys(ins(`UPDATE transition_method_decisions SET reference='edited' WHERE id=$1`, [id]))).rejects.toThrow(/append-only/);
    await expect(h.deps.db.sys(ins(`DELETE FROM transition_method_confirmations`, []))).rejects.toThrow(/append-only/);
  });

  it('a release manifest records the confirmed approvals in force, never pending proposals', async () => {
    const rel = (await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025', { as: E.v })).json;
    expect(rel.manifest.methodApprovals.map((a: any) => `${a.subject}@${a.version}`)).toEqual(['re_generation_share@2.0', 're_capacity_share@1.0']);
    expect(rel.manifest.methodApprovals.every((a: any) => a.synthetic)).toBe(true);
  });
});

describe('stated measurement uncertainty', () => {
  const series = (qs: string) => h.req('GET', `/v1/transition/jurisdictions/GD/series?${qs}`, { as: E.v });
  it('2026 months with stated bounds give a conservative interval; months without stated uncertainty say "not quantified"', async () => {
    const m = (await series('granularity=monthly&from=2026-09&to=2026-09')).json.points[0];
    const u = m.indicators.re_generation_share;
    expect(u.status).toBe('calculated');
    const d = (await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2026-09', { as: E.v })).json;
    const g = d.indicators.find((i: any) => i.indicator === 're_generation_share');
    expect(g.uncertainty).toMatchObject({ quantified: true, confidence: 'low' });
    expect(g.uncertainty.lower).toBeLessThan(g.value);
    expect(g.uncertainty.upper).toBeGreaterThan(g.value);
    expect(g.uncertainty.method).toMatch(/No independence between errors is assumed/);
    const y = (await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: E.v })).json.indicators.find((i: any) => i.indicator === 're_generation_share');
    expect(y.uncertainty).toMatchObject({ quantified: false, lower: null, upper: null });
    expect(y.uncertainty.note).toMatch(/No interval is assumed/);
    const co2 = d.indicators.find((i: any) => i.indicator === 'diesel_generation_co2');
    expect(co2.uncertainty.note).toMatch(/factor's own uncertainty is not quantified/);
  });
});

describe('national data-quality dashboard', () => {
  it('lists overdue datasets, coverage gaps, approvals, revisions and unavailable indicators; drafts only to those who may see them', async () => {
    const q = (await h.req('GET', '/v1/transition/jurisdictions/GD/quality', { as: E.v })).json;
    expect(q.deadlinesNote).toMatch(/illustrative/);
    const cap2023 = q.datasets.find((d: any) => d.kind === 'capacity' && d.period === '2023');
    expect(cap2023).toMatchObject({ state: 'not published', overdue: true });
    expect(q.datasets.find((d: any) => d.kind === 'generation' && d.period === '2026-09').state).toBe('published');
    expect(q.datasets.find((d: any) => d.kind === 'generation' && d.period === '2026-10')).toMatchObject({ state: 'published', overdue: false });
    expect(q.coverageGaps.some((g: any) => g.period === '2023' && g.indicator === 're_generation_share')).toBe(true);
    expect(q.coverageGaps.some((g: any) => g.period === '2026-10')).toBe(true);
    expect(q.awaitingReview).toEqual([]);                                   // a viewer never sees drafts
    expect(q.summary.methodsApproved).toBeGreaterThanOrEqual(2);
    expect(q.uncertainty.withStatedUncertainty).toBeGreaterThan(0);
    const rq = (await h.req('GET', '/v1/transition/jurisdictions/GD/quality', { as: E.r })).json;
    expect(rq.awaitingReview.map((d: any) => d.id)).toContain('tds_gd_gen_2025_v2');
    expect(rq.datasets.find((d: any) => d.kind === 'capacity' && d.period === '2023').state).toBe('not submitted');
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/quality', { as: E.xa })).status).toBe(404);
  });
});

describe('Phase 6.2 §8: templates and preview', () => {
  it('a generation template lists every system and technology with nothing pre-declared; previous N/A only as a hint', async () => {
    const t = await h.req('GET', '/v1/transition/jurisdictions/GD/templates/generation?period=2026-11', { as: E.c });
    expect(t.status).toBe(200);
    expect(t.headers.get('content-type')).toMatch(/text\/csv/);
    const lines = (t.json as string).trim().split('\n');
    expect(lines[0]).toMatch(/^system_id,period,metric,technology,value,data_status,note,coverage,lower,upper/);
    const rows = lines.slice(1).map((l) => l.split(','));
    expect(rows).toHaveLength(3 * 12);
    expect(new Set(rows.map((r) => r[0]))).toEqual(new Set(['GD-MAIN', 'GD-CARRIACOU', 'GD-PM']));
    expect(rows.every((r) => r[4] === '' && r[5] === '' && r[7] === '')).toBe(true);           // value, status and coverage blank
    expect(lines.filter((l) => /hint: declared not_applicable in 2026-10/.test(l)).length).toBeGreaterThan(0);
    const imp = (await h.req('GET', '/v1/transition/jurisdictions/GD/templates/imports_exports?period=2026', { as: E.c })).json as string;
    expect(imp.trim().split('\n')).toHaveLength(1 + 3 * 2);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/templates/generation', { as: E.xa })).status).toBe(404);
  });

  it('preview validates without storing, with guidance per row, the version it would create and an indicator preview', async () => {
    const count = async () => (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM transition_datasets`))).rows[0].n;
    const before = await count();
    const tpl = ((await h.req('GET', '/v1/transition/jurisdictions/GD/templates/generation?period=2026-11', { as: E.c })).json as string).trim();
    const blank = await h.req('POST', '/v1/transition/submissions/preview', { as: E.c, body: { jurisdiction: 'GD', kind: 'generation', period: '2026-11', synthetic: true, csv: tpl } });
    expect(blank.json.ok).toBe(false);
    expect(blank.json.issues[0].guidance).toMatch(/State every row/);
    // Fill the template: diesel and solar values, everything else not_applicable, then duplicate one row.
    const filled = tpl.split('\n').map((l, i) => { if (i === 0) return l; const f = l.split(','); f[6] = '';
      if (['diesel', 'solar_utility'].includes(f[3]!)) { f[4] = f[2] === 'diesel_litres' ? '1000' : '10'; f[5] = 'reported'; } else { f[5] = 'reported'; f[7] = 'not_applicable'; } return f.join(','); });
    const ok = await h.req('POST', '/v1/transition/submissions/preview', { as: E.c, body: { jurisdiction: 'GD', kind: 'generation', period: '2026-11', synthetic: true, csv: filled.join('\n') } });
    expect(ok.json).toMatchObject({ ok: true, wouldCreate: { version: 1, supersedesOnPublication: null } });
    expect(ok.json.indicatorPreview.find((i: any) => i.indicator === 're_generation_share').status).toBe('calculated');
    const dup = await h.req('POST', '/v1/transition/submissions/preview', { as: E.c, body: { jurisdiction: 'GD', kind: 'generation', period: '2026-11', synthetic: true, csv: [...filled, filled[1]].join('\n') } });
    expect(dup.json.issues.find((i: any) => /duplicate/.test(i.message)).guidance).toMatch(/authoritative/);
    const real = await h.req('POST', '/v1/transition/submissions/preview', { as: E.c, body: { jurisdiction: 'GD', kind: 'generation', period: '2026-11', synthetic: false, csv: filled.join('\n') } });
    expect(real.json).toMatchObject({ ok: false, provenance: expect.stringMatching(/demonstration jurisdiction/) });
    expect(await count()).toBe(before);
    expect((await h.req('POST', '/v1/transition/submissions/preview', { as: E.v, body: { jurisdiction: 'GD', kind: 'generation', period: '2026-11', synthetic: true, csv: tpl } })).status).toBe(403);
  });
});

describe('Phase 6.2 §5 and §9: project pipeline and policy workspace', () => {
  it('project stages are kept apart; the pipeline scenario is labelled and counts only approved-or-later projects', async () => {
    const r = (await h.req('GET', '/v1/transition/jurisdictions/GD/register', { as: E.v })).json;
    const st = (k: string) => r.stages.find((x: any) => x.stage === k);
    expect(st('approved')).toMatchObject({ projects: 1, acMw: 10 });
    expect(st('feasibility').acMw).toBe(15);
    expect(st('procurement')).toMatchObject({ storageMw: 4, storageMwh: 8 });
    expect(r.totals.commissioned.acMw).toBe(14.2);
    expect(r.pipelineScenario.label).toMatch(/SCENARIO — not installed capacity/);
    expect(r.pipelineScenario.baseline).toMatchObject({ period: '2025' });
    // 2027: +1.2 MW (Carriacou hybrid); 2028: +10 MW (solar park). Feasibility and proposed projects are not counted.
    expect(r.pipelineScenario.steps.map((x: any) => [x.year, x.addedReMw])).toEqual([['2027', 1.2], ['2028', 11.2]]);
    expect(r.pipelineScenario.steps[1].projectedReCapacityShare).toBeGreaterThan(r.pipelineScenario.baseline.share);
    expect(r.pipelineScenario.target).toMatchObject({ code: 'E-2', value: 60 });
    expect(r.projects.find((p: any) => p.name.startsWith('Synthetic solar park')).milestones).toHaveLength(3);
  });

  it('the NDC workspace separates observations, projections and declared status; economy-wide targets stay apart', async () => {
    const n = (await h.req('GET', '/v1/transition/jurisdictions/GD/ndc', { as: E.v })).json;
    const e1 = n.targets.find((t: any) => t.code === 'E-1');
    expect(e1.group).toBe('energy_and_transport');
    expect(e1.milestones[0]).toMatchObject({ period: '2027', value: 20, unit: '%' });
    expect(e1.projections[0]).toMatchObject({ scenario: 'Planned pipeline (synthetic)', value: 38 });
    expect(e1.progress.period).toBe('2025');                                         // complete years only are comparable
    expect(e1.progress.trajectory.map((x: any) => x.kind)).toContain('observed_year_to_date');
    expect(e1.progress.trajectory.find((x: any) => x.kind === 'observed_year_to_date').period).toMatch(/^2026 \(to 09\)$/);
    expect(n.targets.find((t: any) => t.code === 'X-1').group).toBe('economy_wide_and_other');
    expect(n.policy.policies.map((x: any) => `${x.policyVersion}:${x.status}`)).toEqual(['1.0:superseded', '2.0:draft']);
    expect(n.policy.deadlines[0]).toMatchObject({ status: 'upcoming', overdue: false });
    expect(n.policy.distinctions.projections).toMatch(/never observations/);
  });

  it('policy submissions: milestone units must match the target; projections need a scenario; contributions keep their own unit', async () => {
    const H = 'record_type,ref,target_code,title,date,period,value,unit,status,responsible,evidence_ref,conditionality,policy_version,scenario,note';
    const pv = (rows: string) => h.req('POST', '/v1/transition/submissions/preview', { as: 'transition.ministry-data@example.invalid', body: { jurisdiction: 'GD', kind: 'policy', period: '2026', synthetic: true, csv: `${H}\n${rows}` } });
    const bad = await pv('milestone,M1,E-1,Interim,,2027,600,MW,declared,,,,,,\nprojection,P1,E-1,Scenario,,2030,40,%,scenario,,,,,,\nmilestone,M2,Z-9,Unknown target,,2027,10,%,declared,,,,,,');
    const msgs = bad.json.issues.map((i: any) => i.message).join(' | ');
    expect(msgs).toMatch(/unit "MW" is not comparable with target E-1/);
    expect(msgs).toMatch(/projection names its scenario/);
    expect(msgs).toMatch(/Z-9 is not in the published NDC tracker/);
    const ok = await pv('contribution,C9,E-2,Rooftop programme,,,3,MW,planned,,,,,,\nmilestone,M3,E-2,Interim,,2029,45,%,declared,,,,,,');
    expect(ok.json.ok).toBe(true);
  });
});
