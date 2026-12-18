// C.4.1 unit tests for the shared MRV helpers: system selection (MRV-01) and regional comparability (MRV-03).
import { describe, expect, it } from 'vitest';
import { assessComparability, canonicalSystems, parseSystemSelection, type RegionalEntry } from '../src/domain/transition';

const ALL = ['GD-CARRIACOU', 'GD-MAIN', 'GD-PM'];
describe('parseSystemSelection (MRV-01)', () => {
  it('absent or empty means every system; a set is returned in the jurisdiction order', () => {
    expect(parseSystemSelection(undefined, ALL)).toEqual({ ok: true, systems: ALL });
    expect(parseSystemSelection('', ALL)).toEqual({ ok: true, systems: ALL });
    expect(parseSystemSelection('GD-PM,GD-MAIN', ALL)).toEqual({ ok: true, systems: ['GD-MAIN', 'GD-PM'] });
    expect(parseSystemSelection(' GD-MAIN ', ALL)).toEqual({ ok: true, systems: ['GD-MAIN'] });
  });
  it('repeats, blanks, unknown and other-country systems are refused', () => {
    expect(parseSystemSelection('GD-MAIN,GD-MAIN', ALL)).toEqual({ ok: false, error: 'repeated electricity system: GD-MAIN' });
    expect(parseSystemSelection('GD-MAIN,,GD-PM', ALL)).toMatchObject({ ok: false, error: expect.stringMatching(/empty/) });
    expect(parseSystemSelection(' ', ALL)).toMatchObject({ ok: false });
    expect(parseSystemSelection('GD-MAIN,XA-MAIN', ALL)).toEqual({ ok: false, error: 'unknown electricity system for this jurisdiction: XA-MAIN' });
  });
  it('the calculators de-duplicate defensively', () => {
    expect(canonicalSystems(['GD-MAIN', 'GD-MAIN', 'GD-CARRIACOU'], ALL)).toEqual(['GD-CARRIACOU', 'GD-MAIN']);
    expect(canonicalSystems(['b', 'a', 'b'])).toEqual(['a', 'b']);
  });
});

const ind = (value: number | null, o: Partial<{ unit: string; coverage: string; method: string; inputStatus: string | null }> = {}) =>
  ({ value, unit: '%', coverage: value == null ? 'unavailable' : 'complete', method: 're_generation_share@2.0', inputStatus: 'reported', ...o });
const e = (j: string, v: number | null, o: Partial<RegionalEntry> = {}, io: Parameters<typeof ind>[1] = {}): RegionalEntry =>
  ({ jurisdiction: j, synthetic: true, periodBasis: 'annual dataset', registerVersions: ['tropos-transition-1.0'], indicators: { g: ind(v, io) }, ...o });

describe('assessComparability (MRV-03)', () => {
  it('REPRODUCED case: one country, value unavailable → insufficient information, not comparable', () => {
    const r = assessComparability([e('GD', null)], ['g']);
    expect(r).toMatchObject({ comparable: false, assessment: 'insufficient_information' });
    expect(r.indicators.g).toMatchObject({ usable: 0, assessment: 'insufficient_information' });
  });
  it('one usable value is still insufficient; partial coverage is not usable', () => {
    expect(assessComparability([e('GD', 8.4), e('XA', 12, {}, { coverage: 'partial' })], ['g']).indicators.g).toMatchObject({ usable: 1, assessment: 'insufficient_information' });
  });
  it('two usable values on the same basis are comparable', () => {
    expect(assessComparability([e('GD', 8.4), e('XA', 12)], ['g'])).toMatchObject({ comparable: true, assessment: 'comparable' });
  });
  it('method, unit, register, period construction or synthetic mixing → incomparable (each)', () => {
    const cases: [RegionalEntry, RegExp][] = [
      [e('XA', 12, {}, { method: 're_generation_share@1.0' }), /method versions differ/],
      [e('XA', 12, {}, { unit: 'MWh' }), /Units differ/],
      [e('XA', 12, { registerVersions: ['tropos-transition-0.9'] }), /registers differ/],
      [e('XA', 12, { periodBasis: '12 monthly datasets' }), /built differently/],
      [e('XA', 12, { synthetic: false }), /Synthetic and submitted/],
    ];
    for (const [other, why] of cases) {
      const r = assessComparability([e('GD', 8.4), other], ['g']);
      expect(r.assessment).toBe('incomparable');
      expect(r.issues.join(' ')).toMatch(why);
    }
  });
  it('different input provenance is a caveat, not a refusal; insufficient and incomparable are distinguished', () => {
    expect(assessComparability([e('GD', 8.4), e('XA', 12, {}, { inputStatus: 'estimated' })], ['g'])).toMatchObject({ comparable: true, assessment: 'comparable_with_caveats' });
    const mixed = assessComparability([{ ...e('GD', 8.4), indicators: { g: ind(8.4), h: ind(null) } }, { ...e('XA', 12), indicators: { g: ind(12), h: ind(null) } }], ['g', 'h']);
    expect(mixed.indicators.g!.assessment).toBe('comparable');
    expect(mixed.indicators.h!.assessment).toBe('insufficient_information');
    expect(mixed.comparable).toBe(false);
  });
});
