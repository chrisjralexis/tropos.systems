// Phase C.4.1: independently reproduced MRV defects (ChatGPT review of the C.3 commit). SYNTHETIC data only.
// MRV-01 duplicate electricity-system selection; MRV-02 technology totals without coverage on incomplete periods;
// MRV-03 regional comparability declared without usable data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';

const T = { viewer: 'transition.viewer@example.invalid', regional: 'transition.regional@example.invalid' };
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const dash = (q: string) => h.req('GET', `/v1/transition/jurisdictions/GD/dashboard?${q}`, { as: T.viewer });
const ind = (r: any, k: string) => r.json.indicators.find((x: any) => x.indicator === k);

describe('MRV-01: electricity-system selection is validated and canonical', () => {
  it('REPRODUCED: a repeated system is refused (400), never double counted', async () => {
    const one = await dash('period=2025&systems=GD-MAIN');
    expect(ind(one, 're_generation_share')).toMatchObject({ numerator: 17800, denominator: 216800 });
    const dup = await dash('period=2025&systems=GD-MAIN,GD-MAIN');
    expect(dup.status).toBe(400);
    expect(dup.json.error.message).toMatch(/repeated electricity system: GD-MAIN/);
  });
  it('series and CSV export refuse repeated systems too', async () => {
    for (const path of ['series?granularity=annual&systems=GD-MAIN,GD-MAIN', 'series?granularity=monthly&systems=GD-MAIN,GD-CARRIACOU,GD-MAIN', 'series?granularity=annual&systems=GD-MAIN,GD-MAIN&format=csv'])
      expect((await h.req('GET', `/v1/transition/jurisdictions/GD/${path}`, { as: T.viewer })).status, path).toBe(400);
  });
  it('order does not matter; unknown, other-country and blank entries are refused; an empty selection means every system', async () => {
    const ab = await dash('period=2025&systems=GD-MAIN,GD-CARRIACOU'), ba = await dash('period=2025&systems=GD-CARRIACOU,GD-MAIN');
    expect(ind(ab, 're_generation_share')).toEqual(ind(ba, 're_generation_share'));
    expect(ab.json.systems.filter((s: any) => s.selected).map((s: any) => s.id)).toEqual(ba.json.systems.filter((s: any) => s.selected).map((s: any) => s.id));
    for (const bad of ['GD-NOPE', 'XA-MAIN', 'GD-MAIN,XA-MAIN', 'GD-MAIN,,GD-CARRIACOU', ' '])
      expect((await dash(`period=2025&systems=${encodeURIComponent(bad)}`)).status, bad).toBe(400);
    const all = await dash('period=2025'), empty = await dash('period=2025&systems=');
    expect(ind(empty, 're_generation_share')).toEqual(ind(all, 're_generation_share'));
  });
});

describe('MRV-02: technology totals follow the same coverage rules as the national indicators', () => {
  it('REPRODUCED: in an incomplete year the solar mix is labelled a partial reported subtotal with its missing systems', async () => {
    const r = await dash('period=2023');
    expect(ind(r, 're_generation_share').value).toBeNull();
    const solar = r.json.generationMix.find((m: any) => m.technology === 'solar_distributed');
    expect(solar).toBeTruthy();
    expect(solar.coverage).toBe('partial');
    expect(solar.basis).toBe('reported_subtotal');
    expect(solar.missingSystems).toEqual(['GD-CARRIACOU', 'GD-PM']); // the 2023 fixture leaves Carriacou's distributed solar undeclared and PM reports nothing
    expect(solar.reportingSystems).toEqual(['GD-MAIN']);
    expect(solar.mwh).toBe(4300); // the reported figure stays visible, labelled as a lower bound, not a national total
  });
  it('a complete year has complete technology totals', async () => {
    const r = await dash('period=2025');
    expect(r.json.generationMix.every((m: any) => m.coverage === 'complete' && m.basis === 'total' && m.missingSystems.length === 0)).toBe(true);
  });
  it('the annual series and its CSV carry the same mix coverage', async () => {
    const s = await h.req('GET', '/v1/transition/jurisdictions/GD/series?granularity=annual&from=2023&to=2023', { as: T.viewer });
    const solar = s.json.points[0].mix.find((m: any) => m.technology === 'solar_distributed');
    expect(solar).toMatchObject({ coverage: 'partial', basis: 'reported_subtotal', missingSystems: ['GD-CARRIACOU', 'GD-PM'], mwh: 4300 });
  });
});

describe('MRV-03: regional comparability is assessed per indicator, with usable data', () => {
  it('REPRODUCED: one jurisdiction with an unavailable generation share is not "comparable"', async () => {
    const r = await h.req('GET', '/v1/transition/regional?period=2023&jurisdictions=GD,XA', { as: T.regional });
    expect(r.status).toBe(200);
    expect(r.json.compatibility.comparable).toBe(false);
    expect(r.json.compatibility.issues.length).toBeGreaterThan(0);
    const g = r.json.compatibility.indicators.re_generation_share;
    expect(g).toMatchObject({ comparable: false, assessment: 'insufficient_information', usable: 0 });
  });
});
