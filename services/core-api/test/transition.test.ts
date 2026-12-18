// Phase 6 WS8: Tropos Transition — country isolation, unreleased-data leakage, the review workflow with separation
// of duties, immutability of published releases, regional opt-in, synthetic exclusion and the capability switch.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const T = { contrib: 'transition.contributor@example.invalid', review: 'transition.reviewer@example.invalid', publish: 'transition.publisher@example.invalid',
  viewer: 'transition.viewer@example.invalid', xa: 'transition.islanda@example.invalid', regional: 'transition.regional@example.invalid' };
const G = 'system_id,period,metric,technology,value,data_status,note';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const ind = (r: any, k: string) => r.json.indicators.find((x: any) => x.indicator === k);

describe('country dashboard and indicators', () => {
  it('computes the generation share from published data with an explicit numerator, denominator and boundary', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
    expect(r.status).toBe(200);
    // Renewable 6,400+7,900+3,500 + 900+420 + 90 = 19,210 MWh; fossil 199,000+9,300+1,250 = 209,550; battery discharge excluded.
    expect(ind(r, 're_generation_share')).toMatchObject({ value: 8.4, numerator: 19210, denominator: 228760, inputStatus: 'estimated', status: 'calculated' });
    expect(ind(r, 're_capacity_share').value).not.toBe(ind(r, 're_generation_share').value);
    expect(r.json.dataBasis).toMatchObject({ synthetic: true, official: false });
    expect(r.json.trend.map((t: any) => t.period)).toEqual(['2023', '2024', '2025', '2026']);
    // 2023 is published but incomplete (Petite Martinique missing): unavailable, never an understated share.
    expect(r.json.trend[0]).toMatchObject({ reGenerationShare: null, coverage: { generation: 'unavailable' } });
  });

  it('a system selection that omits nothing gives the national figure; one system alone is that system only', async () => {
    const one = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025&systems=GD-CARRIACOU', { as: T.viewer });
    expect(ind(one, 're_generation_share').denominator).toBe(10620);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025&systems=XA-MAIN', { as: T.viewer })).status).toBe(400);
  });

  it('register keeps commissioned and pipeline capacity apart; NDC progress never infers economy-wide achievement', async () => {
    const reg = (await h.req('GET', '/v1/transition/jurisdictions/GD/register', { as: T.viewer })).json;
    expect(reg.totals.commissioned).toMatchObject({ acMw: 14.2, storageMw: 2, storageMwh: 4 });
    expect(reg.totals.pipeline.acMw).toBe(30.2); // 10 approved + 15 feasibility + 4 proposed + 1.2 under construction (Phase 6.2 stages)
    const ndc = (await h.req('GET', '/v1/transition/jurisdictions/GD/ndc', { as: T.viewer })).json;
    expect(ndc.targets.find((t: any) => t.code === 'X-1').progress).toMatchObject({ assessed: false });
    const e1 = ndc.targets.find((t: any) => t.code === 'E-1');
    expect(e1.progress).toMatchObject({ assessed: true, value: 8.4, period: '2025', method: 're_generation_share@2.0', methodStatus: 'draft', coverage: 'complete',
      baseline: { value: 2, source: 'declared_in_ndc' }, gap: 41.6, progressPct: 13.3 });
    expect(e1.progress.indicatorProvenance.map((d: any) => d.id)).toContain('tds_gd_gen_2025');
    // The institution's declared status is kept apart from the calculated indicator, with both provenances.
    expect(e1.declaredStatus).toMatchObject({ implementationStatus: 'in_progress' });
    expect(e1.targetProvenance).toMatchObject({ datasetId: 'tds_gd_ndc_2025', synthetic: true });
    expect(ndc.targets.find((t: any) => t.code === 'T-1').progress).toMatchObject({ assessed: true, value: 266, unit: 'vehicles' });
  });
});

describe('isolation (negative tests)', () => {
  it('another country, commercial users and anonymous callers cannot read a country\'s data', async () => {
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.xa })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/jurisdictions/XA/dashboard', { as: T.viewer })).status).toBe(404);
    for (const who of [U.energyMgr, U.ministry, U.driver, U.operator, U.admin]) {
      expect((await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: who })).status, who).toBe(404);
      // C.5.2: a platform administrator may open Transition for onboarding only: no jurisdiction, no regional access.
      if (who === U.admin) expect((await h.req('GET', '/v1/transition/me', { as: who })).json).toMatchObject({ jurisdictions: [], regional: false, platformAdmin: true });
      else expect((await h.req('GET', '/v1/transition/me', { as: who })).status, who).toBe(403);
    }
    expect((await h.req('GET', '/v1/transition/regional?period=2025', { as: U.admin })).status).toBe(403);
    expect((await h.req('GET', '/v1/transition/me')).status).toBe(401);
  });

  it('unreleased submissions never leak to viewers (API and database), to other countries or to regional views', async () => {
    const viewerList = (await h.req('GET', '/v1/transition/submissions?jurisdiction=GD', { as: T.viewer })).json.data;
    expect(viewerList.every((d: any) => d.state === 'published' || d.state === 'superseded')).toBe(true);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.viewer })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.xa })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025_v2', { as: T.review })).status).toBe(200);
    // Database level: the viewer's RLS context sees no unreleased dataset or its rows.
    const uid = (await h.deps.db.sys((q) => q.query<any>(`SELECT id FROM users WHERE email=$1`, [T.viewer]))).rows[0].id;
    const raw = await h.deps.db.tx({ tenantIds: [], userId: uid }, async (q) => ({
      ds: (await q.query<any>(`SELECT id FROM transition_datasets WHERE state NOT IN ('published','superseded')`)).rows,
      rows: (await q.query<any>(`SELECT count(*)::int n FROM transition_observations WHERE dataset_id='tds_gd_gen_2025_v2'`)).rows[0].n,
    }));
    expect(raw).toEqual({ ds: [], rows: 0 });
  });
});

describe('submission → review → approval → publication', () => {
  it('rejects an invalid file and stores nothing', async () => {
    const r = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period: '2026', title: 'Bad file',
      csv: `${G}\nGD-MAIN,2026,generation_mwh,wind,,reported,`, sourceStatement: 'Utility monthly returns (test)', synthetic: true } });
    expect(r.status).toBe(422);
    expect(r.json.error.details.issues[0].message).toMatch(/missing is never zero/);
    expect((await h.req('GET', '/v1/transition/submissions?jurisdiction=GD', { as: T.contrib })).json.data.some((d: any) => d.period === '2026')).toBe(false);
  });

  it('only a contributor of the agency submits; reviewer, approver and publisher are distinct roles', async () => {
    const body = { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period: '2026', title: 'Generation 2026 (test)', sourceStatement: 'Utility monthly returns (test)', synthetic: true,
      csv: `${G}\nGD-MAIN,2026,generation_mwh,diesel,100,reported,\nGD-MAIN,2026,generation_mwh,solar_utility,20,measured,` };
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.viewer, body })).status).toBe(403);
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { ...body, agencyId: 'tag_gd_ministry' } })).status).toBe(403);
    const s = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body });
    expect(s.status).toBe(201);
    expect(s.json).toMatchObject({ state: 'validated', version: 1 });
    const dec = (as: string, action: string, note?: string) => h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as, body: { action, note } });
    expect((await dec(T.contrib, 'review')).status).toBe(403);
    expect((await dec(T.publish, 'approve')).status).toBe(409); // must be reviewed first
    expect((await dec(T.review, 'approve')).status).toBe(403);
    expect((await dec(T.review, 'review')).json.state).toBe('reviewed');
    expect((await dec(T.publish, 'approve')).json.state).toBe('approved');
    expect((await dec(T.publish, 'publish')).json.state).toBe('published');
    const d = (await h.req('GET', `/v1/transition/submissions/${s.json.id}`, { as: T.viewer })).json;
    expect(d.history.map((x: any) => x.to)).toEqual(['submitted', 'validated', 'reviewed', 'approved', 'published']);
  });

  it('a revision supersedes the earlier release, which stays readable; published data cannot be altered', async () => {
    const dec = (as: string, action: string) => h.req('POST', '/v1/transition/submissions/tds_gd_gen_2025_v2/decision', { as, body: { action } });
    await dec(T.review, 'review'); await dec(T.publish, 'approve');
    expect((await dec(T.publish, 'publish')).json.state).toBe('published');
    const old = (await h.req('GET', '/v1/transition/submissions/tds_gd_gen_2025', { as: T.viewer })).json;
    expect(old.state).toBe('superseded');
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
    expect(ind(r, 're_generation_share').numerator).toBe(19410); // revised distributed solar
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_observations SET value=1 WHERE dataset_id='tds_gd_gen_2025_v2'`))).rejects.toThrow(/immutable/);
    // A reproducible release manifest was written with the publication, and verifies against its hash.
    const rel = await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025_v2', { as: T.viewer });
    expect(rel.status).toBe(200);
    expect(rel.json.verified).toBe(true);
    expect(rel.json.manifest).toMatchObject({ schema: 'tropos.transition.release/2', period: '2025', dataset: { id: 'tds_gd_gen_2025_v2', version: 2, supersedes: 'tds_gd_gen_2025' },
      publication: { publishedThroughTropos: true, officialStatistics: false } });
    expect(rel.json.manifest.methods.find((m: any) => m.indicator === 're_generation_share')).toMatchObject({ version: '2.0', status: 'draft' });
    expect(rel.json.manifest.factors[0]).toMatchObject({ id: 'diesel_ipcc2006_v1', status: 'unverified' });
    expect(rel.json.manifest.outputs.find((x: any) => x.indicator === 're_generation_share')).toMatchObject({ value: ind(r, 're_generation_share').value, coverage: 'complete' });
    expect(rel.json.manifest.inputs.map((x: any) => x.id)).toEqual(expect.arrayContaining(['tds_gd_gen_2025_v2', 'tds_gd_cap_2025', 'tds_gd_ev_2025']));
    expect(rel.json.manifest.dataset.rowsSha256).toMatch(/^[0-9a-f]{64}$/);
    // Cross-jurisdiction and commercial users cannot read it; the manifest itself cannot be changed.
    expect((await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025_v2', { as: T.xa })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/releases/tds_gd_gen_2025_v2', { as: U.operator })).status).toBe(404);
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_releases SET manifest_sha256=repeat('0',64)`))).rejects.toThrow(/immutable/);
    await expect(h.deps.db.sys((q) => q.query(`DELETE FROM transition_releases`))).rejects.toThrow(/immutable/);
    // The report card names the release behind each dataset.
    const rep = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025', { as: T.viewer });
    expect(rep.json.datasets.find((d: any) => d.id === 'tds_gd_gen_2025_v2').release.manifestSha256).toBe(rel.json.sha256);
    await expect(h.deps.db.sys((q) => q.query(`UPDATE transition_datasets SET state='validated' WHERE id='tds_gd_gen_2025_v2'`))).rejects.toThrow(/immutable/);
  });

  it('separation of duties: a user holding every role still cannot decide on their own submission', async () => {
    const s = await h.req('POST', '/v1/transition/submissions', { as: T.xa, body: { jurisdiction: 'XA', agencyId: 'tag_xa_ministry', kind: 'ev', period: '2025', title: 'EVs 2025 (test)',
      sourceStatement: 'Licensing authority extract (test)', synthetic: true, csv: `${G}\nXA-MAIN,2025,ev_stock,ev_bev,10,reported,` } });
    expect(s.status).toBe(201);
    const r = await h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as: T.xa, body: { action: 'review' } });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/separation of duties/);
  });
});

describe('reporting periods', () => {
  const M = 'system_id,period,metric,technology,value,data_status,note,coverage';
  it('a monthly dataset is accepted; annual rows cannot be mixed into it; an incomplete year stays unavailable', async () => {
    const body = (period: string, rowPeriod: string) => ({ jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'generation', period, title: `Generation ${period} (test)`, sourceStatement: 'Utility monthly returns (test)', synthetic: true,
      csv: `${M}\nGD-MAIN,${rowPeriod},generation_mwh,diesel,16000,reported,,` });
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: body('2027-01', '2027') })).status).toBe(422);
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: body('2027-13', '2027-13') })).status).toBe(400);
    const s = await h.req('POST', '/v1/transition/submissions', { as: T.contrib, body: body('2027-01', '2027-01') });
    expect(s.status).toBe(201);
    for (const a of [[T.review, 'review'], [T.publish, 'approve'], [T.publish, 'publish']]) await h.req('POST', `/v1/transition/submissions/${s.json.id}/decision`, { as: a[0], body: { action: a[1] } });
    const d = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2027', { as: T.viewer });
    expect(d.status).toBe(200);
    expect(ind(d, 're_generation_share').value).toBeNull();
    expect(d.json.periodNotes.join(' ')).toMatch(/1\/12 months/);
    expect(d.json.periods.monthly).toContain('2027-01');
    const m = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2027-01', { as: T.viewer });
    expect(m.json.granularity).toBe('monthly');
    expect(ind(m, 're_generation_share').reason).toMatch(/not declared/);
  });
});

describe('regional intelligence', () => {
  it('includes only published data of countries that opted in', async () => {
    const r = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(r.status).toBe(200);
    const by = (c: string) => r.json.jurisdictions.find((j: any) => j.jurisdiction === c);
    expect(by('GD').included).toBe(true);
    expect(by('XA').included).toBe(true);
    expect(by('XB')).toMatchObject({ included: false });
    expect(by('XB').reason).toMatch(/not opted in/);
    expect(JSON.stringify(r.json)).not.toMatch(/tds_|usr_|@example/);
    expect((await h.req('GET', '/v1/transition/regional?period=2025', { as: U.energyMgr })).status).toBe(403);
  });

  it('a country\'s publisher decides its own sharing; others cannot', async () => {
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.viewer, body: { optIn: false, reason: 'test' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.xa, body: { optIn: false, reason: 'test' } })).status).toBe(404);
    expect((await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: false, reason: 'pause regional sharing' } })).status).toBe(200);
    const r = await h.req('GET', '/v1/transition/regional?period=2025', { as: T.regional });
    expect(r.json.jurisdictions.find((j: any) => j.jurisdiction === 'GD').included).toBe(false);
    await h.req('POST', '/v1/transition/jurisdictions/GD/sharing', { as: T.publish, body: { optIn: true, reason: 'resume' } });
  });
});

describe('reports and exports', () => {
  it('annual report card cites datasets, approvals and methods; CSV is formula-safe and states it is not official', async () => {
    const r = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025', { as: T.viewer });
    expect(r.json.datasets.every((d: any) => d.approvals.some((a: any) => a.step === 'published'))).toBe(true);
    // Generation share (2.0) excludes imports; the supply share counts them; the 1.0 definition is kept as retired.
    const reg = r.json.methodologyRegister;
    expect(reg.find((m: any) => m.indicator === 're_generation_share' && m.version === '2.0').denominator).toMatch(/Imports are not generation and are excluded/);
    expect(reg.find((m: any) => m.indicator === 're_supply_share').denominator).toMatch(/plus imports/);
    expect(reg.find((m: any) => m.indicator === 're_generation_share' && m.version === '1.0').status).toBe('retired');
    expect(r.json.dataBasis.publication).toEqual({ publishedThroughTropos: true, approvedByInstitution: expect.stringMatching(/not a formal government endorsement/), officialStatistics: false });
    expect(r.json.disclaimer).toMatch(/does not by itself satisfy any UNFCCC/);
    const csv = await h.req('GET', '/v1/transition/jurisdictions/GD/report?period=2025&format=csv', { as: T.viewer });
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    expect(csv.json).toMatch(/not official/); // non-JSON bodies come back as text
  });
});

describe('synthetic data and the capability switch outside demo', () => {
  it('with REPORTS_INCLUDE_SYNTHETIC=off, synthetic datasets are excluded and cannot be submitted or published', async () => {
    const off = await harness({ REPORTS_INCLUDE_SYNTHETIC: 'off' });
    try {
      const r = await off.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T.viewer });
      expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
      expect(r.json.dataBasis.excludedSyntheticDatasets).toBeGreaterThan(0);
      const s = await off.req('POST', '/v1/transition/submissions', { as: T.contrib, body: { jurisdiction: 'GD', agencyId: 'tag_gd_utility', kind: 'ev', period: '2025', title: 'EVs (synthetic)',
        sourceStatement: 'synthetic test data', synthetic: true, csv: `${G}\nGD-MAIN,2025,ev_stock,ev_bev,1,reported,` } });
      expect(s.status).toBe(409);
    } finally { await off.close(); }
  });

  it('transition_mrv is never enabled automatically outside demo and sandbox', async () => {
    const { PROFILE_DEFAULTS } = await import('@tropos/shared');
    for (const p of ['beta_staging', 'energy_production', 'operations_production', 'full_production'] as const) expect(PROFILE_DEFAULTS[p].transition_mrv, p).toBe('off');
  });

  it('the transition_mrv capability gates every route', async () => {
    const off = await harness({ CAP_TRANSITION_MRV: 'off' });
    try {
      expect((await off.req('GET', '/v1/transition/me', { as: T.viewer })).status).toBe(503);
      expect((await off.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.viewer })).status).toBe(503);
    } finally { await off.close(); }
  });
});

describe('Phase 6.2 §4: monthly and annual analytics', () => {
  // Own database: earlier tests in this file publish a 2026 annual dataset and the 2025 revision.
  let h: Awaited<ReturnType<typeof harness>>;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });
  const series = (qs: string) => h.req('GET', `/v1/transition/jurisdictions/GD/series?${qs}`, { as: T.viewer });
  const pt = (r: any, p: string) => r.json.points.find((x: any) => x.period === p);
  it('monthly points: gaps for months without data, never zero; an incomplete month is unavailable nationally but not for a complete system', async () => {
    const r = await series('granularity=monthly&from=2024-11&to=2026-10');
    expect(r.status).toBe(200);
    expect(r.json.points).toHaveLength(24);
    expect(pt(r, '2024-11')).toMatchObject({ hasData: false, reason: expect.stringMatching(/no published dataset/) });
    expect(pt(r, '2024-11').indicators.re_generation_share).toBeNull();
    expect(pt(r, '2026-10').indicators.re_generation_share).toMatchObject({ value: null, coverage: 'unavailable' });
    expect(pt(r, '2026-09').indicators.re_generation_share.status).toBe('calculated');
    const main = await series('granularity=monthly&from=2026-10&to=2026-10&systems=GD-MAIN');
    expect(pt(main, '2026-10').indicators.re_generation_share.status).toBe('calculated');
  });

  it('twelve 2025 months add up to the published annual flow; stocks are levels at quarter ends, never carried forward or summed', async () => {
    const r = await series('granularity=monthly&from=2025-01&to=2025-12');
    const sum = r.json.points.reduce((a: number, p: any) => a + p.indicators.electricity_supplied.value, 0);
    const annual = await series('granularity=annual&from=2025&to=2025');
    expect(Math.round(sum)).toBe(Math.round(pt(annual, '2025').indicators.electricity_supplied.value));
    expect(pt(annual, '2025').basis).toBe('annual_dataset');
    const q = await series('granularity=monthly&from=2026-03&to=2026-04');
    expect(pt(q, '2026-03').indicators.re_capacity_share.status).toBe('calculated');
    expect(pt(q, '2026-04').indicators.re_capacity_share.value).toBeNull();          // no level reported in April: a gap
    const q3 = await series('granularity=monthly&from=2026-09&to=2026-09');
    expect(pt(q3, '2026-09').indicators.storage_capacity).toMatchObject({ value: 4.5, secondary: { value: 9 } }); // 4 + 0.5 MW, a level, not a sum
  });

  it('a part year is year-to-date through the last complete month, compared with the same months of the previous year', async () => {
    const r = await series('granularity=annual');
    const y26 = pt(r, '2026');
    expect(y26).toMatchObject({ basis: 'year_to_date', through: '2026-09' });
    expect(y26.notes.join(' ')).toMatch(/stops at 2026-09: 2026-10 is incomplete/);
    expect(y26.indicators.re_generation_share.status).toBe('calculated');
    expect(y26.ytdComparison.period).toBe('2025 January–09');
    expect(y26.ytdComparison.indicators.re_generation_share.status).toBe('calculated');
    expect(y26.ytdComparison.indicators.re_generation_share.value).toBeLessThan(y26.indicators.re_generation_share.value);
    // The dashboard defaults to the latest COMPLETE year and never plots a part year as a year.
    const d = await h.req('GET', '/v1/transition/jurisdictions/GD/dashboard', { as: T.viewer });
    expect(d.json.period).toBe('2025');
    expect(d.json.trend.find((t: any) => t.period === '2026')).toMatchObject({ basis: 'year_to_date', reGenerationShare: null });
  });

  it('year-on-year values and per-system breakdown; unknown systems refused; other countries cannot read the series', async () => {
    const r = await series('granularity=monthly&from=2026-03&to=2026-03&bySystem=1');
    const p = pt(r, '2026-03');
    expect(p.previousYear.period).toBe('2025-03');
    expect(p.previousYear.reGenerationShare).not.toBeNull();
    expect(Object.keys(p.bySystem)).toEqual(['GD-CARRIACOU', 'GD-MAIN', 'GD-PM']);
    expect((await series('systems=XA-MAIN')).status).toBe(400);
    expect((await h.req('GET', '/v1/transition/jurisdictions/GD/series', { as: T.xa })).status).toBe(404);
  });
});
