// C.11E: the reference calculation of ADR-0012. Every expected value is worked out by hand in the text. Invented sites.
/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs'; // only for the last test
import path from 'node:path';
import { accept, croppingIntensity, METHOD, percent, type Observation, type Programme } from './reference/cropping-intensity';

const P: Programme = { id: 'prg_spice', period: '2026', sites: ['A', 'B'] };
const ob = (siteId: string, grossCroppedArea: number | null, netCommandArea: number | null, more: Partial<Observation> = {}): Observation =>
  ({ id: `obs_${siteId}_1`, siteId, commandAreaId: `land_${siteId}`, period: '2026', methodVersion: METHOD.version, unit: 'ha', grossCroppedArea, netCommandArea, revision: 1, source: 'simulated', evidence: null, ...more });
const A = ob('A', 2, 1), B = ob('B', 9, 9), codes = (o: Observation[], p = P) => croppingIntensity(p, o).problems.map((x) => `${x.siteId}:${x.code}`);
const one = (o: Observation) => croppingIntensity({ ...P, sites: [o.siteId] }, [o]);

describe('the programme value', () => {
  it('is the sum of the areas, not the mean of the sites: 11 ÷ 10 = 110 %, not 150 %', () => {
    expect(one(A).value).toBe(200); expect(one(B).value).toBe(100);
    const r = croppingIntensity(P, [A, B]);
    expect(r).toMatchObject({ value: 110, partial: null, grossM2: 110_000, netM2: 100_000, coverage: { sites: 2, of: 2 }, problems: [] });
    const mean = (one(A).value! + one(B).value!) / 2; expect(mean).toBe(150); expect(r.value).not.toBe(mean);
  });
  it('gives large sites their weight: 1 of 1 ha and 0 of 99 ha is 1 %, although the mean is 50 %', () => expect(croppingIntensity(P, [ob('A', 1, 1), ob('B', 0, 99)]).value).toBe(1));
  it('may exceed 100 %: three crops on 4 ha are 300 %', () => expect(one(ob('A', 12, 4)).value).toBe(300));
  it('does not depend on the order of the observations', () => expect(croppingIntensity(P, [B, A])).toEqual(croppingIntensity(P, [A, B])));
});

describe('zero, nothing and not known are three things', () => {
  it('gross area zero is a fallow year: 0 %', () => expect(one(ob('A', 0, 5))).toMatchObject({ value: 0, problems: [] }));
  it('an unknown area gives no value and is not taken as zero; the known part is named as a part', () => {
    const r = croppingIntensity(P, [ob('A', null, 1), B]); expect(r).toMatchObject({ value: null, partial: { value: 100, sites: 1 }, coverage: { sites: 1, of: 2 } }); expect(r.problems[0]!.code).toBe('missing_gross');
    expect(codes([ob('A', 2, null), B])).toEqual(['A:missing_net']); expect(croppingIntensity(P, [ob('A', 2, null), B]).value).toBeNull();
  });
  it('a site that sent nothing withholds the programme value', () => expect(croppingIntensity(P, [A])).toMatchObject({ value: null, partial: { value: 200, sites: 1 }, coverage: { sites: 1, of: 2 } }));
  it('nothing at all is no value, and a programme without sites has none', () => { expect(croppingIntensity(P, [])).toMatchObject({ value: null, partial: null }); expect(croppingIntensity({ ...P, sites: [] }, [])).toMatchObject({ value: null, partial: null }); });
  it('net area zero cannot be divided by, also when gross is zero', () => { for (const g of [0, 3]) expect(croppingIntensity(P, [ob('A', g, 0), B])).toMatchObject({ value: null, partial: null }); expect(codes([ob('A', 0, 0), B])).toEqual(['A:zero_net']); });
});

describe('what does not fit together gives nothing', () => {
  it.each([['negative', -1, 1], ['not a number', Number.NaN, 1], ['infinite', 1, Infinity], ['finer than a square metre', 1.00001, 1], ['negative command area', 1, -4]])('%s', (_n, g, n) => expect(croppingIntensity(P, [ob('A', g, n), B])).toMatchObject({ value: null, partial: null, problems: [{ code: 'invalid_area', siteId: 'A' }] }));
  it.each([['another period', { period: '2025' }, 'period'], ['a season instead of the year', { period: '2026-S1' }, 'period'], ['another version of the method', { methodVersion: '0.2' }, 'method'], ['acres', { unit: 'acre' }, 'unit']] as [string, Partial<Observation>, string][])('%s', (_n, more, code) => {
    expect(croppingIntensity(P, [ob('A', 2, 1, more), B])).toMatchObject({ value: null, partial: null, problems: [{ code, siteId: 'A' }] });
  });
  it('land that two sites share is not counted twice: 9 ha, not 18', () => { const r = croppingIntensity(P, [B, ob('A', 9, 9, { commandAreaId: 'land_B' })]); expect(r.value).toBeNull(); expect(r.partial).toBeNull(); expect(r.problems.map((x) => x.code)).toEqual(['shared_land']); });
  it('a site of another programme is named, not added', () => expect(codes([A, B, ob('C', 5, 5)])).toEqual(['C:unknown_site']));
});

describe('imports and corrections', () => {
  it('the same import again changes nothing, also under another id', () => expect(croppingIntensity(P, [A, B, A, { ...B, id: 'obs_B_again' }])).toEqual(croppingIntensity(P, [A, B])));
  it('two different figures under one revision are a conflict: nobody decides by the order of arrival', () => { for (const o of [[A, ob('A', 3, 1), B], [ob('A', 3, 1), A, B]]) { expect(codes(o)).toEqual(['A:conflict']); expect(croppingIntensity(P, o).value).toBeNull(); } });
  it('a correction is a higher revision and settles the conflict: 3 + 9 = 12 of 10 ha is 120 %', () => {
    const c = ob('A', 3, 1, { id: 'obs_A_2', revision: 2, reason: 'second season was missing' });
    expect(croppingIntensity(P, [A, B, c])).toMatchObject({ value: 120, problems: [], inputs: [{ id: 'obs_A_2', revision: 2 }, { id: 'obs_B_1', revision: 1 }] });
    expect(croppingIntensity(P, [A, ob('A', 7, 1), c, B]).value).toBe(120); expect(croppingIntensity(P, [c, B, A]).value).toBe(120);
  });
  it('what was accepted stays as it was, with its inputs and its method, when it is calculated again', () => {
    const first = accept([], { result: croppingIntensity(P, [A, B]), calculatedBy: 'analyst', acceptedBy: 'verifier', reason: '' }), before = JSON.stringify(first);
    const again = accept(first, { result: croppingIntensity(P, [ob('A', 3, 1, { revision: 2 }), B]), calculatedBy: 'analyst', acceptedBy: 'verifier', reason: 'second season was missing' });
    expect(again.map((x) => x.result.value)).toEqual([110, 120]); expect(JSON.stringify([again[0]])).toBe(before); expect(first).toHaveLength(1);
    expect(() => { (again[0] as { reason: string }).reason = 'changed'; }).toThrow(); expect(() => { (again[0]!.result as { value: number }).value = 1; }).toThrow();
    expect(() => accept(first, { ...again[1]!, reason: ' ' })).toThrow(/reason/); expect(() => accept(first, { ...again[1]!, acceptedBy: 'analyst' })).toThrow(/does not accept/); expect(() => accept(first, { ...again[1]!, result: croppingIntensity(P, [A]) })).toThrow(/without a value/);
  });
});

describe('the same result everywhere', () => {
  it('rounds once, at the end, half away from zero: 1 ÷ 3 = 33.3; 2 ÷ 3 = 66.7; 1.0005 = 100.1', () => { expect(percent(1, 3)).toBe(33.3); expect(percent(2, 3)).toBe(66.7); expect(percent(10005, 10000)).toBe(100.1); expect(percent(10004, 10000)).toBe(100); });
  it('adds decimals without an error of the computer: 0.1 + 0.2 ha of 0.3 ha is 100 %', () => expect(croppingIntensity(P, [ob('A', 0.1, 0.1), ob('B', 0.2, 0.2)])).toMatchObject({ value: 100, grossM2: 3000 }));
  it('is in no application, API or build', () => {
    const root = path.resolve(import.meta.dirname, '../../..'), hits: string[] = [];
    const walk = (d: string) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!/^(node_modules|dist.*|build)$/.test(e.name)) walk(f); } else if (/\.(ts|tsx|mjs|js|sql)$/.test(e.name) && /cropping[-_]?intensity/i.test(readFileSync(f, 'utf8'))) hits.push(path.relative(root, f)); } };
    for (const d of ['apps', 'services', 'packages/shared/src', 'packages/api-client/src', 'database', 'tools']) if (existsSync(path.join(root, d))) walk(path.join(root, d));
    expect(hits).toEqual([]);
  });
});
