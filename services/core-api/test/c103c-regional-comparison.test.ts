// C.10.3C: the four-country comparison. What is shared stays exactly what each country published and chose to share.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const T = { four: 'transition.fourcountries@example.invalid', regional: 'transition.regional@example.invalid', gd: 'transition.viewer@example.invalid', bbPublish: 'transition.barbados@example.invalid',
  bbReview: 'transition.barbados-reviewer@example.invalid', bbData: 'transition.barbados-data@example.invalid', lcReview: 'transition.saintlucia-reviewer@example.invalid', jm: 'transition.jamaica@example.invalid', publish: 'transition.publisher@example.invalid' };
const FOUR = 'GD,BB,LC,JM';
const regional = (as: string, q = `?period=2025&jurisdictions=${FOUR}`) => h.req('GET', `/v1/transition/regional${q}`, { as });
const of = (r: any, code: string) => r.json.jurisdictions.find((j: any) => j.jurisdiction === code);

describe('four-country comparison', () => {
  it('returns the countries asked for with a value or a reason for every measure, and what each published', async () => {
    const r = await regional(T.four);
    expect(r.status).toBe(200);
    expect(r.json.jurisdictions.map((j: any) => j.jurisdiction).sort()).toEqual(['BB', 'GD', 'JM', 'LC']);
    for (const j of r.json.jurisdictions) {
      expect(j).toMatchObject({ included: true, synthetic: true });
      expect(Object.keys(j.measures)).toEqual(r.json.measures.map((m: any) => m.key));
      for (const [k, v] of Object.entries<any>(j.measures)) expect(v.value != null || !!v.reason, `${j.jurisdiction} ${k}`).toBe(true);
    }
    expect(of(r, 'BB').measures.re_generation_share).toMatchObject({ value: 20.8, unit: '%', method: 're_generation_share@2.0' });
    expect(of(r, 'BB').measures.re_capacity_share).toMatchObject({ verified: true, inputStatus: 'verified' });
    expect(of(r, 'JM').measures.power_sector_co2).toMatchObject({ value: null, reason: expect.stringMatching(/hfo|factor/i) });
    expect(of(r, 'LC').reporting).toEqual([
      { kind: 'generation', published: true, datasets: 1, version: 1, publishedAt: expect.any(String) },
      { kind: 'capacity', published: true, datasets: 1, version: 1, publishedAt: expect.any(String) },
      { kind: 'ev', published: false, datasets: 0, version: null, publishedAt: null }]);
    // Comparability is judged for each measure over exactly these countries.
    expect(r.json.comparability.re_generation_share).toMatchObject({ usable: 4, comparable: true });
    expect(r.json.comparability.power_sector_co2).toMatchObject({ usable: 3, assessment: 'comparable_with_caveats', caveats: expect.arrayContaining([expect.stringMatching(/JM/)]) });
    expect(r.json.dataBasis.synthetic ?? JSON.stringify(r.json.dataBasis)).toBeTruthy();
  });

  it('two countries: only those two are read and judged; one with data is not enough to compare', async () => {
    const r = await regional(T.four, '?period=2025&jurisdictions=BB,LC');
    expect(r.json.jurisdictions.map((j: any) => j.jurisdiction)).toEqual(['BB', 'LC']);
    expect(r.json.comparability.ev_stock).toMatchObject({ usable: 1, assessment: 'insufficient_information', comparable: false });
    // Jamaica starts in 2024: in 2023 it is listed with the reason, not as zero.
    const y = await regional(T.four, '?period=2023&jurisdictions=BB,JM');
    expect(of(y, 'JM')).toEqual({ jurisdiction: 'JM', name: 'Jamaica', included: false, reason: 'No published data for 2023.' });
  });

  // C.10.6: every choice of two, three and four of the four countries (6 + 4 + 1). What a country published does not depend on who stands
  // beside it, and what can be compared is judged for exactly the countries chosen.
  it('all eleven choices of two, three and four countries', async () => {
    const codes = ['BB', 'GD', 'JM', 'LC'], choices = [...Array(16).keys()].map((n) => codes.filter((_, i) => n & (1 << i))).filter((c) => c.length >= 2);
    expect(choices).toHaveLength(11);
    const four = (await regional(T.four)).json;
    for (const chosen of choices) {
      const r = await regional(T.four, `?period=2025&jurisdictions=${chosen.join(',')}`), what = chosen.join('+');
      expect(r.status, what).toBe(200);
      expect(r.json.jurisdictions.map((j: any) => j.jurisdiction).sort(), what).toEqual(chosen);
      for (const j of r.json.jurisdictions) expect(j, `${j.jurisdiction} in ${what}`).toEqual(of({ json: four }, j.jurisdiction));
      for (const [key, c] of Object.entries<any>(r.json.comparability)) {
        const usable = r.json.jurisdictions.filter((j: any) => j.measures[key].value != null).length;
        expect(c.usable, `${key} in ${what}`).toBe(usable);
        if (usable < 2) expect(c, `${key} in ${what}`).toMatchObject({ comparable: false, assessment: 'insufficient_information' });
        // A caveat is about a country that is on the page.
        for (const other of codes.filter((x) => !chosen.includes(x))) expect(JSON.stringify(c.caveats ?? []), `${key} in ${what}`).not.toMatch(new RegExp(`\\b${other}\\b`));
      }
    }
  });

  it('without a period it opens with the latest year two countries share, and lists the periods to choose from', async () => {
    const r = await regional(T.four, '');
    expect(r.status).toBe(200);
    expect(r.json.period).toBe('2025');
    expect(r.json.availablePeriods).toEqual(expect.arrayContaining([
      { period: '2023', granularity: 'annual', countries: ['BB', 'GD', 'LC'] }, { period: '2025', granularity: 'annual', countries: ['BB', 'GD', 'JM', 'LC', 'XA'] }, { period: '2025-06', granularity: 'monthly', countries: ['GD'] }]));
    expect((await regional(T.four, '?period=20x5')).status).toBe(400);
    expect((await regional(T.four, '?period=2025&jurisdictions=GD,ZZ')).status).toBe(400);
    expect((await regional(T.four, '?period=2025&jurisdictions=GD,x')).status).toBe(400);
  });

  it('a submission that is not published never reaches the comparison', async () => {
    // Barbados: a revised 2025 generation file (140,000 MWh solar) and Saint Lucia: a vehicle file, both awaiting review.
    for (const as of [T.four, T.regional, T.gd]) {
      const r = await regional(as);
      expect(of(r, 'BB').measures.re_generation.value).toBe(200000);
      expect(of(r, 'LC').measures.ev_stock).toMatchObject({ value: null, coverage: 'unavailable' });
      expect(JSON.stringify(r.json)).not.toMatch(/tds_|usr_|tag_|@example|awaiting|validated|266000/);
    }
    expect((await regional(T.bbData)).json.jurisdictions.find((j: any) => j.jurisdiction === 'BB').measures.re_generation.value).toBe(200000);
  });

  it('a country that does not share is shown as such, whoever asks and even when asked for by name', async () => {
    const xb = await regional(T.regional, '?period=2025&jurisdictions=GD,XB');
    expect(of(xb, 'XB')).toEqual({ jurisdiction: 'XB', name: expect.any(String), included: false, reason: expect.stringMatching(/not opted in/) });
    expect(xb.json.countries.find((c: any) => c.code === 'XB')).toMatchObject({ shared: false, dashboardAccess: false });
    // Barbados withdraws: it leaves at once, for members of Barbados as well, and comes back when it opts in again.
    expect((await h.req('POST', '/v1/transition/jurisdictions/BB/sharing', { as: T.publish, body: { optIn: false, reason: 'not mine to decide' } })).status).toBe(404);
    expect((await h.req('POST', '/v1/transition/jurisdictions/BB/sharing', { as: T.four, body: { optIn: false, reason: 'a viewer cannot decide' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/transition/jurisdictions/BB/sharing', { as: T.bbPublish, body: { optIn: false, reason: 'pause regional sharing' } })).status).toBe(200);
    for (const as of [T.four, T.bbPublish]) {
      const r = await regional(as);
      expect(of(r, 'BB')).toMatchObject({ included: false });
      expect(of(r, 'BB').measures).toBeUndefined();
      expect(r.json.comparability.re_generation_share.jurisdictions).not.toContain('BB');
      expect((await regional(as, '?period=2024&jurisdictions=BB,GD')).json.jurisdictions.find((j: any) => j.jurisdiction === 'BB').included).toBe(false);
    }
    expect((await h.req('POST', '/v1/transition/jurisdictions/BB/sharing', { as: T.bbPublish, body: { optIn: true, reason: 'resume' } })).status).toBe(200);
    expect(of(await regional(T.four), 'BB').included).toBe(true);
  });

  it('targets, projects and policies are not part of regional sharing', async () => {
    const r = await regional(T.regional);
    expect(JSON.stringify(r.json)).not.toMatch(/Illustrative example|solar farm|target_value|conditionality/i);
  });

  it('comparing countries gives no access to their dashboards: that follows membership', async () => {
    const regionalView = await regional(T.regional), gdView = await regional(T.gd), four = await regional(T.four);
    const access = (r: any) => r.json.countries.filter((c: any) => c.dashboardAccess).map((c: any) => c.code).sort();
    expect(access(regionalView)).toEqual([]);
    expect(access(gdView)).toEqual(['GD']);
    expect(access(four)).toEqual(['BB', 'GD', 'JM', 'LC']);
    for (const code of ['BB', 'LC', 'JM']) {
      expect((await h.req('GET', `/v1/transition/jurisdictions/${code}/dashboard?period=2025`, { as: T.gd })).status, code).toBe(404);
      expect((await h.req('GET', `/v1/transition/jurisdictions/${code}/dashboard?period=2025`, { as: T.four })).status, code).toBe(200);
      expect((await h.req('GET', `/v1/transition/jurisdictions/${code}/ndc`, { as: T.gd })).status, code).toBe(404);
    }
    for (const as of [U.energyMgr, U.operator, U.driver]) expect((await regional(as)).status, as).toBe(403);
    expect((await h.req('GET', '/v1/transition/regional')).status).toBe(401);
  });

  it('the four-country viewer reads published data only: no submission, review, publication or draft', async () => {
    // Submissions are a list for contributors, reviewers and publishers; a viewer is refused, also for a single one.
    for (const id of ['tds_bb_gen_2025_v2', 'tds_lc_ev_2025']) {
      expect([403, 404]).toContain((await h.req('GET', `/v1/transition/submissions/${id}`, { as: T.four })).status);
      for (const action of ['review', 'approve', 'publish', 'return']) expect([403, 404], action).toContain((await h.req('POST', `/v1/transition/submissions/${id}/decision`, { as: T.four, body: { action, note: 'not allowed' } })).status);
    }
    expect((await h.req('POST', '/v1/transition/submissions', { as: T.four, body: { jurisdiction: 'BB', agencyId: 'tag_bb_ministry', kind: 'ev', title: 'Vehicles', period: '2026', sourceStatement: 'invented test file', csv: 'system_id,period,metric', synthetic: true } })).status).toBe(403);
    // Another country's reviewer cannot open it either; Barbados's own reviewer can.
    expect((await h.req('GET', '/v1/transition/submissions/tds_bb_gen_2025_v2', { as: T.lcReview })).status).toBe(404);
    expect((await h.req('GET', '/v1/transition/submissions/tds_bb_gen_2025_v2', { as: T.bbReview })).status).toBe(200);
  });

  it('viewing a comparison is recorded with the countries asked for', async () => {
    await regional(T.regional, '?period=2025&jurisdictions=GD,JM');
    const a = await h.deps.db.sys(async (q: any) => (await q.query("SELECT detail FROM audit_events WHERE action='transition.regional.viewed' ORDER BY id DESC LIMIT 5")).rows);
    expect(a.map((x: any) => JSON.stringify(x.detail))).toEqual(expect.arrayContaining([expect.stringMatching(/"jurisdictions":\s*\["GD",\s*"JM"\]/)]));
  });
});

describe('a malformed address is refused, not an internal error', () => {
  it('period, country, scope and identifiers', async () => {
    const as = T.four;
    for (const path of ['/v1/transition/regional?period=20x5', '/v1/transition/jurisdictions/GD/dashboard?period=2025-13', '/v1/transition/jurisdictions/grenada/dashboard', '/v1/transition/jurisdictions/GD/report?period=last',
      '/v1/transition/jurisdictions/GD/methods?period=x', '/v1/transition/jurisdictions/GD/series?granularity=weekly',
      '/v1/transition/jurisdictions/GD/series?from=2025', '/v1/transition/jurisdictions/GD/series?to=yesterday', '/v1/transition/jurisdictions/GD/series?granularity=annual&from=2025-01', '/v1/transition/jurisdictions/GD/fiscal-years?metric=%20', '/v1/transition/jurisdictions/GD/templates/everything', '/v1/transition/submissions?jurisdiction=gd']) {
      const r = await h.req('GET', path, { as });
      expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBe(400);
      expect(r.json.error.code).toBe('bad_request');
    }
    expect((await h.req('GET', '/v1/recon-cases', { as: U.admin })).status).not.toBe(500);
  });
  it('the range of monthly and annual figures: what can be chosen is returned, and a country without months has none', async () => {
    const gd = await h.req('GET', '/v1/transition/jurisdictions/GD/series?from=2025-03&to=2025-05', { as: T.four });
    expect(gd.json.points.map((p: any) => p.period)).toEqual(['2025-03', '2025-04', '2025-05']);
    expect(gd.json.availableYears).toEqual(expect.arrayContaining(['2024', '2025']));
    const bb = await h.req('GET', '/v1/transition/jurisdictions/BB/series', { as: T.four });
    expect(bb.json).toMatchObject({ availableMonths: [], availableYears: ['2023', '2024', '2025'], points: [], from: null, to: null });
  });
});
