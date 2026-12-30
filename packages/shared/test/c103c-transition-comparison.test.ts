// C.10.3C: the figures a regional comparison may put side by side, their differences and the synthetic countries.
import { describe, expect, it } from 'vitest';
import { COMPARISON_MEASURES, comparisonMeasure, comparisonValues, defaultComparisonPeriod, measureDifference, measureText, periodEnded } from '../src/domain/transition-comparison';
import { computeIndicators, generationMix, validateSubmission, type Observation } from '../src/domain/transition';
import { TRANSITION_DATASETS, TRANSITION_GUEST, TRANSITION_JURISDICTIONS, TRANSITION_SYSTEMS, TRANSITION_USERS } from '../src/fixtures/transition';

const valuesFor = (code: string, period: string) => {
  const systems = TRANSITION_SYSTEMS.filter((x) => x.jurisdiction === code).map((x) => x.id as string);
  const obs = TRANSITION_DATASETS.filter((d) => d.jurisdiction === code && d.period === period && d.state === 'published' && ['generation', 'capacity', 'ev'].includes(d.kind)).flatMap((d) => {
    const v = validateSubmission(d.kind, d.csv, { systems, period: d.period, synthetic: true });
    return (v.parsed as { rows: Observation[] }).rows;
  });
  return comparisonValues(computeIndicators(obs, systems, { allSystems: systems }), generationMix(obs, systems, systems));
};

describe('comparison measures', () => {
  it('every measure states a unit, its kind and a definition; none divides by population or GDP', () => {
    expect(new Set(COMPARISON_MEASURES.map((m) => m.key)).size).toBe(COMPARISON_MEASURES.length);
    for (const m of COMPARISON_MEASURES) {
      expect(m.definition.length).toBeGreaterThan(40);
      expect(m.kind === 'share').toBe(m.unit === '%');
      expect(`${m.name} ${m.definition}`).not.toMatch(/per capita|per person|population|GDP|rank/i);
    }
    // Capacity and generation are never the same measure or unit.
    expect(comparisonMeasure('re_capacity')!.unit).toBe('MW AC');
    expect(comparisonMeasure('re_generation')!.unit).toBe('MWh');
  });

  it('no data at all: every measure is unknown with a reason, none is zero', () => {
    for (const v of Object.values(comparisonValues(computeIndicators([], ['A-MAIN']), []))) {
      expect(v.value).toBeNull();
      expect(v.reason).toBeTruthy();
    }
  });

  it('the four synthetic countries: a value or a reason for every measure', () => {
    for (const code of ['GD', 'BB', 'LC', 'JM']) {
      const v = valuesFor(code, '2025');
      expect(Object.keys(v)).toEqual(COMPARISON_MEASURES.map((m) => m.key));
      for (const [k, x] of Object.entries(v)) expect(x.value != null || !!x.reason, `${code} ${k}`).toBe(true);
    }
    // Jamaica burns a fuel without a registered factor: CO₂ and its intensity are unknown, not "0" and not a lower bound.
    const jm = valuesFor('JM', '2025');
    expect(jm.power_sector_co2).toMatchObject({ value: null });
    expect(jm.emissions_intensity).toMatchObject({ value: null, reason: jm.power_sector_co2!.reason });
    // Saint Lucia's vehicle data is not published.
    expect(valuesFor('LC', '2025').ev_stock).toMatchObject({ value: null });
  });

  it('intensity and fuel rate follow from their inputs and name the methods they rest on', () => {
    const v = valuesFor('BB', '2025');
    expect(v.emissions_intensity!.value).toBeCloseTo((v.power_sector_co2!.value! * 1000) / (v.re_generation!.value! / (v.re_generation_share!.value! / 100)), -1);
    expect(v.emissions_intensity!.method).toMatch(/^power_sector_co2@\S+ ÷ re_generation_share@\S+ denominator$/);
    expect(v.diesel_fuel_rate!.value).toBeGreaterThan(200);
    expect(v.diesel_fuel_rate!.value).toBeLessThan(330);
  });
});

describe('differences', () => {
  const share = comparisonMeasure('re_generation_share')!, mwh = comparisonMeasure('re_generation')!;
  it('shares differ in percentage points; amounts in their unit; unknown has no difference', () => {
    expect(measureDifference(share, 20.8, 8.4)).toEqual({ value: 12.4, unit: 'percentage points', text: '+12.4 percentage points' });
    expect(measureDifference(share, 5.5, 8.4)!.text).toBe('−2.9 percentage points');
    expect(measureDifference(share, 8.4, 8.4)!.text).toBe('the same');
    expect(measureDifference(mwh, 1000, 2500)!.text).toBe('−1,500 MWh');
    expect(measureDifference(share, null, 8.4)).toBeNull();
    expect(measureDifference(share, 0, null)).toBeNull();
    expect(measureDifference(share, 0, 8.4)!.value).toBe(-8.4); // a reported zero is a value
  });
  it('is taken between the values as shown, so the table adds up', () => {
    expect(measureText(mwh, 1000.4)).toBe('1,000');
    expect(measureDifference(mwh, 1000.4, 999.5)!.text).toBe('the same');
    expect(measureText(share, null)).toBe('—');
    expect(measureText(share, 0)).toBe('0.0');
  });
});

describe('opening period', () => {
  it('is the latest year that at least two countries published generation for', () => {
    const d = (jurisdiction: string, period: string, kind = 'generation') => ({ jurisdiction, period, kind }), day = '2028-01-15';
    expect(defaultComparisonPeriod([d('GD', '2025'), d('BB', '2025'), d('BB', '2026'), d('GD', '2026', 'ev'), d('GD', '2027-01'), d('BB', '2027-01')], day)).toBe('2025');
    expect(defaultComparisonPeriod([d('GD', '2024'), d('GD', '2023')], day)).toBe('2024');
    expect(defaultComparisonPeriod([d('GD', '2025-03', 'ev')], day)).toBe('2025-03');
    expect(defaultComparisonPeriod([], day)).toBeNull();
  });
  it('is never a year that has not ended while another one has', () => {
    const both = ['2025', '2026', '2031'].flatMap((period) => ['GD', 'BB'].map((jurisdiction) => ({ jurisdiction, period, kind: 'generation' })));
    expect(defaultComparisonPeriod(both, '2026-12-31')).toBe('2025');
    expect(defaultComparisonPeriod(both, '2027-01-01')).toBe('2026');
    expect(defaultComparisonPeriod(both.filter((x) => x.period === '2031'), '2026-12-31')).toBe('2031'); // nothing else: shown, and not compared
    expect([periodEnded('2026', '2026-12-31'), periodEnded('2026-11', '2026-12-31'), periodEnded('2026-12', '2026-12-31')]).toEqual([false, true, false]);
  });
});

describe('synthetic countries', () => {
  it('every submission of the four countries passes the same validation a contributor would meet, and says it is synthetic', () => {
    expect(TRANSITION_JURISDICTIONS.slice(0, 4).map((j) => j.name)).toEqual(['Grenada', 'Barbados', 'Saint Lucia', 'Jamaica']);
    for (const d of TRANSITION_DATASETS) {
      const systems = TRANSITION_SYSTEMS.filter((x) => x.jurisdiction === d.jurisdiction).map((x) => x.id as string);
      expect(validateSubmission(d.kind, d.csv, { systems, period: d.period, synthetic: true }).ok, d.id).toBe(true);
      expect(d.title, d.id).toMatch(/synthetic|fictional|illustrative/i);
    }
    for (const j of TRANSITION_JURISDICTIONS) expect(j.hostingNote).toMatch(/^Demo hosting|^Fictional/);
    for (const u of [...TRANSITION_USERS, TRANSITION_GUEST]) expect(u.email).toMatch(/@example\.invalid$/);
  });
  it('the person who submits a dataset never reviews or publishes it', () => {
    for (const code of ['GD', 'BB', 'LC', 'JM']) {
      const of = (role: string) => TRANSITION_USERS.filter((u) => u.jurisdiction === code && (u.roles as readonly string[]).includes(role)).map((u) => u.id as string);
      expect(of('contributor').length && of('reviewer').length && of('publisher').length, code).toBeTruthy();
      expect(of('contributor').filter((id) => of('reviewer').includes(id) || of('publisher').includes(id)), code).toEqual([]);
      for (const d of TRANSITION_DATASETS.filter((x) => x.jurisdiction === code)) expect(of('contributor'), d.id).toContain(d.submittedBy);
    }
  });
});
