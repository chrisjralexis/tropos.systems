// Tropos Transition as evidence (docs/120 §4.4): which periods are incomplete, and which years can be compared. Grenada of the demonstration has published
// 2023 (one system missing), 2024 and 2025 (complete) and months of 2026; its capacity is complete for 2025 only. The page GET …/quality is asked as well:
// the two may never differ.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DATASET_KINDS, PERIOD_QUESTIONS, type RegionalEntry } from '@tropos/shared';
import { KIND } from '../src/services/period-evidence';
import { comparableYears, type YearOf } from '../src/services/transition-quality';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

const T = (x: string) => `transition.${x}@example.invalid`, GD = 'transition.periods:GD', Q = PERIOD_QUESTIONS;
let b: Bench; beforeAll(async () => { b = await bench3({ AI_PROVIDER: 'mock' }); }); afterAll(async () => { await b.h.close(); });
const page = async (code: string, as: string) => (await b.h.req('GET', `/v1/transition/jurisdictions/${code}/quality`, { as })).json;

describe('which periods or submissions are incomplete', () => {
  it('the counts are those of the quality page, for every role', async () => {
    for (const [code, as] of [['GD', T('viewer')], ['GD', T('publisher')], ['GD', T('contributor')], ['BB', T('barbados')]] as const) {
      const q = await page(code, as), e = await b.said(`transition.periods:${code}`, as), there = q.datasets.filter((d: any) => d.state === 'published').length, late = q.datasets.filter((d: any) => d.overdue).length;
      expect(e.text('value:expected')).toMatch(new RegExp(`^Of ${q.datasets.length} datasets expected up to 20 Nov 2026, ${there} are published, ${late} are past the deadline and not published, and ${q.datasets.length - there - late} are not due yet\\.$`)); expect(late).toBe(q.summary.overdue);
    }
  });
  it('a viewer, and a contributor of one agency, are not told that nobody submitted something: they cannot see it', async () => {
    for (const x of ['viewer', 'contributor']) { const e = await b.said(GD, T(x)); expect(e.text('value:overdue')).toMatch(/^Past the deadline and not published: .* Your role does not show whether another agency has submitted it\.$/); expect(e.unknown.join(' ')).toMatch(/submitted by another agency/); expect((await page('GD', T(x))).datasets.some((d: any) => d.state === 'not submitted')).toBe(false); }
    const p = await b.said(GD, T('publisher')); expect(p.text('value:overdue')).toMatch(/^Past the deadline and not submitted: /); expect(p.unknown.join(' ')).not.toMatch(/another agency/);
  });
  it('every year in which something is missing is named, and every kind of dataset has a name', async () => { const text = (await b.said(GD, T('publisher'))).text('value:overdue')!, late = (await page('GD', T('publisher'))).datasets.filter((d: any) => d.overdue); for (const y of new Set(late.map((d: any) => d.period.slice(0, 4)))) expect(text).toContain(y); expect(text).not.toMatch(/more/); for (const k of DATASET_KINDS) expect(KIND[k], k).toBeTruthy(); });
  it('a submission in review is seen by those who may see it, and counts in no figure', async () => { expect((await b.said(GD, T('viewer'))).text('value:review')).toBeNull(); expect((await b.said(GD, T('reviewer'))).text('value:review')).toMatch(/^1 submission that you can see is in review\. Until published, it counts in no figure\.$/); });
  it('every share of a part is said to be missing, not shown as a figure', async () => { const e = await b.said(GD, T('viewer')); expect(e.text('value:coverage:re_generation_share')).toMatch(/cannot be calculated for Oct 2026 and 2023, because/); expect(e.text('value:coverage:re_capacity_share')).toMatch(/cannot be calculated for 2024 and 2023, because/); expect((await page('GD', T('viewer'))).coverageGaps.filter((g: any) => g.indicator === 're_capacity_share' && !/^\d{4}-/.test(g.period)).map((g: any) => g.period)).toEqual(['2023', '2024']); expect(e.statements.map((x) => x.text).join(' ')).not.toMatch(/\d\s?%|MWh|GWh/); });
});

describe('which years can be compared', () => {
  it('the two complete years, and neither the incomplete one nor the running one', async () => {
    const e = await b.said(GD, T('viewer')); expect(e.text('compare:re_generation_share')).toBe('For the renewable share of generation, 2024 and 2025 can be compared with each other: each is covered completely and made in the same way. 2023 (not covered completely) and 2026 (the year has not ended) cannot be compared: the renewable share of generation is not known on complete coverage.');
    expect(e.text('compare:re_capacity_share')).toMatch(/no two years can be compared\. Only 2025 is covered completely\. 2023 \(.*\), 2024 \(.*\) and 2026 \(the year has not ended\) cannot be compared/);
  });
  it('what the dashboard shows agrees: a year that can be compared has a value there, and one that cannot has none', async () => {
    const trend = (await b.h.req('GET', '/v1/transition/jurisdictions/GD/dashboard?period=2025', { as: T('viewer') })).json.trend; expect(Object.fromEntries(trend.map((x: any) => [x.period, x.reGenerationShare != null]))).toMatchObject({ 2023: false, 2024: true, 2025: true });
  });
  it('years that were built differently, or under another register or method, form groups of their own', () => {
    const y = (year: string, o: Partial<RegionalEntry> & { v?: number | null; m?: string; cov?: string; sys?: string[] } = {}): YearOf => ({ year, ended: true, months: 0, basis: 'annual_dataset', systems: o.sys ?? ['A'], entry: { jurisdiction: year, synthetic: false, periodBasis: 'annual dataset', registerVersions: ['r1'], indicators: { x: { value: o.v === undefined ? 10 : o.v, unit: '%', coverage: o.cov ?? 'complete', method: o.m ?? 'x@1', inputStatus: null } }, ...Object.fromEntries(Object.entries(o).filter(([k]) => ['synthetic', 'periodBasis', 'registerVersions'].includes(k))) } });
    const names = (r: ReturnType<typeof comparableYears>) => ({ groups: r.groups.map((g) => g.map((z) => z.year)), without: r.without.map((z) => z.year), n: r.between.length });
    expect(names(comparableYears([y('2021'), y('2022'), y('2023')], 'x'))).toEqual({ groups: [['2021', '2022', '2023']], without: [], n: 0 });
    expect(names(comparableYears([y('2021'), y('2022', { periodBasis: 'monthly datasets' }), y('2023')], 'x'))).toEqual({ groups: [['2021', '2023'], ['2022']], without: [], n: 1 });
    expect(names(comparableYears([y('2021', { m: 'x@2' }), y('2022', { registerVersions: ['r2'] }), y('2023', { synthetic: true })], 'x'))).toEqual({ groups: [['2021'], ['2022'], ['2023']], without: [], n: 3 });
    expect(names(comparableYears([y('2021', { v: null }), y('2022', { cov: 'partial' }), y('2023')], 'x'))).toEqual({ groups: [['2023']], without: ['2021', '2022'], n: 0 });
    expect(names(comparableYears([y('2021', { v: 0 }), y('2022')], 'x')).groups).toEqual([['2021', '2022']]); // a share of zero is a value
  });
  it('systems that came or went between the years are said, because they change what is counted', async () => {
    await b.sys(`UPDATE transition_systems SET commissioned_on='2025-01-01' WHERE id='GD-PETITE-MARTINIQUE'`); const id = (await b.sys(`SELECT id FROM transition_systems WHERE jurisdiction='GD' AND commissioned_on='2025-01-01'`))[0]?.id;
    if (!id) await b.sys(`UPDATE transition_systems SET commissioned_on='2025-01-01' WHERE id=(SELECT id FROM transition_systems WHERE jurisdiction='GD' ORDER BY id DESC LIMIT 1)`);
    expect((await b.said(GD, T('viewer'))).text('compare:re_generation_share')).toMatch(/The electricity systems in service are not the same in all of these years/); await b.sys(`UPDATE transition_systems SET commissioned_on=NULL WHERE jurisdiction='GD'`);
  });
  it('a revised year is named, and an issued release keeps its figures', async () => {
    const d = (await b.sys(`SELECT id, version FROM transition_datasets WHERE jurisdiction='GD' AND kind='generation' AND period_label='2024' AND state='published'`))[0], e = await b.said(GD, T('viewer')), revised = (await page('GD', T('viewer'))).revisions.filter((x: any) => x.state === 'published'); expect(d).toBeTruthy();
    if (revised.length) expect(e.text('value:revised')).toMatch(/a release that was issued before keeps the figures it had/); else expect(e.text('value:revised')).toBeNull();
  });
});

describe('who may see it', () => {
  it('members of another country, regional staff, business users, administrators: as if it did not exist', async () => {
    const no = (await b.open('transition.periods:ZZ', T('viewer'))).json.error.message;
    for (const as of [T('barbados'), T('regional'), U.operator, U.energyMgr, U.driver, U.admin, U.ministry]) { const r = await b.open(GD, as); expect(r.status, as).toBe(404); expect(r.json.error.message).toBe(no); expect((await b.ask(GD, Q[0], as)).status).toBe(404); }
    expect((await b.open(GD)).status).toBe(401);
  });
  it('contributions of businesses, disclosure and other countries are not touched', async () => { const all = JSON.stringify(await b.said(GD, T('publisher'))); expect(all).not.toMatch(/Barbados|Saint Lucia|Jamaica|contribution of|k-anonym|suppress/i); expect((await b.said(GD, T('viewer'))).text('compare:countries')).toMatch(/only countries that agreed to it are shown/); });
});

describe('asking and exclusion', () => {
  it('both comparisons are always said; the assistant uses the budget of the product only', async () => { await b.budget('transition'); const none = await b.ask(GD, Q[0], T('viewer')); expect(none.json.ai).toEqual({ status: 'not_asked', reason: 'one_answer' }); await b.replaced('GD'); const r = await b.ask(GD, Q[1], T('viewer')); expect(r.json.statements.map(slugOf).filter((x: string) => x.startsWith('compare:'))).toHaveLength(3); const a = await b.ask(GD, Q[0], T('viewer')); expect(a.json.by).toBe('model'); expect((await b.sys(`SELECT DISTINCT product, tenant_id, data_class FROM ai_usage`))).toEqual([{ product: 'transition', tenant_id: null, data_class: 'synthetic' }]); });
  it('where synthetic data does not count, nothing of it is counted, and that is said', async () => {
    const h = await bench3({ REPORTS_INCLUDE_SYNTHETIC: 'off' }); try { const e = await h.said(GD, T('viewer')); expect(e.text('value:expected')).toBe('Nothing has been published for this jurisdiction yet, so there is no period to judge.'); expect(e.text('value:excluded')).toMatch(/^\d+ published datasets are synthetic and are not counted here\.$/); expect(e.text('compare:re_generation_share')).toBe('For the renewable share of generation, no two years can be compared.'); expect(e.evidence[0]).toMatchObject({ validity: 'not_proven', coverage: null }); } finally { await h.h.close(); }
  });
});
