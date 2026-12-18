// Phase C.4.2 methodology verification matrix: hand-calculated SYNTHETIC examples for the shared Transition
// calculators. Every expected number is worked out in the comment beside it; docs/transition/methodology-verification-matrix.md
// cross-references each case (M1..M20). Two systems: A (grid with imports) and B (isolated island).
import { describe, expect, it } from 'vitest';
import { computeIndicators, deriveAnnual, derivePeriod, generationMix, GENERATION_TECH, ndcProgress, type Observation } from '../src/domain/transition';

type R = Partial<Observation> & { metric: string; technology: string; value: number | null };
const o = (systemId: string | null, r: R, period = '2025'): Observation => ({ systemId, period, dataStatus: 'reported', ...r });
/** Generation rows: given technologies get values; every other technology is declared "not applicable". */
const gen = (sys: string, v: Record<string, number | null>, extra: Partial<Observation> = {}, period = '2025') =>
  (GENERATION_TECH as readonly string[]).map((t) => t in v ? o(sys, { metric: 'generation_mwh', technology: t, value: v[t]!, ...extra }, period) : o(sys, { metric: 'generation_mwh', technology: t, value: null, coverage: 'not_applicable' }, period));
const cap = (sys: string, v: Record<string, number>) =>
  (GENERATION_TECH as readonly string[]).map((t) => t in v ? o(sys, { metric: 'capacity_mw_ac', technology: t, value: v[t]! }) : o(sys, { metric: 'capacity_mw_ac', technology: t, value: null, coverage: 'not_applicable' }));
const flows = (sys: string, imp: number | 'na', exp: number | 'na') => [
  imp === 'na' ? o(sys, { metric: 'imports_mwh', technology: 'all', value: null, coverage: 'not_applicable' }) : o(sys, { metric: 'imports_mwh', technology: 'all', value: imp }),
  exp === 'na' ? o(sys, { metric: 'exports_mwh', technology: 'all', value: null, coverage: 'not_applicable' }) : o(sys, { metric: 'exports_mwh', technology: 'all', value: exp })];
const BASE: Observation[] = [
  ...gen('A', { solar_utility: 100, solar_distributed: 20, diesel: 300 }), ...gen('B', { wind: 30, diesel: 50 }),
  o('A', { metric: 'generation_mwh', technology: 'battery', value: 40 }), // battery discharge: storage, not generation
  ...flows('A', 100, 20), ...flows('B', 'na', 'na'),
  ...cap('A', { solar_utility: 10, diesel: 30 }), ...cap('B', { wind: 5, diesel: 5 }),
  o('A', { metric: 'capacity_mwp_dc', technology: 'solar_utility', value: 12 }), // DC nameplate: never in the AC share
  o('A', { metric: 'storage_mw', technology: 'battery', value: 2 }), o('B', { metric: 'storage_mw', technology: 'battery', value: 0 }),
  o('A', { metric: 'storage_mwh', technology: 'battery', value: 4 }), o('B', { metric: 'storage_mwh', technology: 'battery', value: 0 }),
  o('A', { metric: 'diesel_litres', technology: 'diesel', value: 1000 }), o('B', { metric: 'diesel_litres', technology: 'diesel', value: 500 }),
  o(null, { metric: 'ev_stock', technology: 'ev_bev', value: 120 }), o('A', { metric: 'ev_stock', technology: 'ev_bev', value: 100 }), o('B', { metric: 'ev_stock', technology: 'ev_bev', value: 15 }),
];
const AB = ['A', 'B'];
const get = (obs: Observation[], k: string, sys = AB) => computeIndicators(obs, sys, { allSystems: AB }).find((i) => i.indicator === k)!;

describe('C.4.2 methodology verification matrix (hand-calculated)', () => {
  it('M1/M4/M9/M10: generation shares. RE = 100+20+30 = 150; fossil = 300+50 = 350; total 500 → 30.0 % / 70.0 %; battery 40 and imports excluded; distributed solar counted once', () => {
    expect(get(BASE, 're_generation_share')).toMatchObject({ value: 30, numerator: 150, denominator: 500, status: 'calculated' });
    expect(get(BASE, 'fossil_generation_share')).toMatchObject({ value: 70, numerator: 350, denominator: 500 });
  });
  it('M3: supply share = 150 / (500 + imports 100) = 25.0 %; exports not subtracted from the denominator', () => {
    expect(get(BASE, 're_supply_share')).toMatchObject({ value: 25, numerator: 150, denominator: 600 });
  });
  it('M5/M8: electricity supplied = 500 + 100 − 20 = 580 MWh (supply, not demand; losses not estimated)', () => {
    const s = get(BASE, 'electricity_supplied');
    expect(s).toMatchObject({ value: 580, status: 'calculated' });
    expect(s.notes.join(' ')).toMatch(/not measured customer demand/);
  });
  it('M3b: unavailable imports are never zero: the supply share and supply become unavailable', () => {
    const obs = BASE.map((x) => (x.systemId === 'A' && x.metric === 'imports_mwh' ? { ...x, value: null } : x));
    expect(get(obs, 're_supply_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(get(obs, 'electricity_supplied').value).toBeNull();
    expect(get(obs, 're_generation_share').value).toBe(30); // generation share does not depend on imports
  });
  it('M2/M6/M12: capacity share (MW AC, operational) = (10+5) / (10+30+5+5) = 30.0 %; the 12 MWp DC row is ignored', () => {
    expect(get(BASE, 're_capacity_share')).toMatchObject({ value: 30, numerator: 15, denominator: 50 });
  });
  it('M7: storage power 2 + 0 = 2 MW and energy 4 + 0 = 4 MWh are reported separately, not as generation capacity', () => {
    expect(get(BASE, 'storage_capacity')).toMatchObject({ value: 2, unit: 'MW', secondary: { value: 4, unit: 'MWh' } });
  });
  it('M11: boundary. B alone: 30 / (30+50) = 37.5 %; A alone: 120 / 420 = 28.6 %; neither is the national 30.0 %', () => {
    expect(get(BASE, 're_generation_share', ['B']).value).toBe(37.5);
    expect(get(BASE, 're_generation_share', ['A']).value).toBe(28.6);
  });
  it('M13: diesel CO₂ = (1000 + 500) L × 2.68 kg/L = 4,020 kg = 4.0 t, factor unverified; HFO generation makes the power-sector figure unavailable', () => {
    const d = get(BASE, 'diesel_generation_co2');
    expect(d).toMatchObject({ value: 4, numerator: 1500, inputStatus: 'estimated', factor: { id: 'diesel_ipcc2006_v1', status: 'unverified' } });
    expect(get(BASE, 'power_sector_co2').value).toBe(4); // diesel is the only fossil technology generating
    const withHfo = BASE.map((x) => (x.systemId === 'A' && x.metric === 'generation_mwh' && x.technology === 'hfo' ? { ...x, value: 10, coverage: undefined } : x));
    expect(get(withHfo, 'power_sector_co2')).toMatchObject({ value: null, status: 'unavailable', reason: expect.stringMatching(/hfo generation reported without fuel data/) });
    expect(get(withHfo, 'diesel_generation_co2').value).toBe(4);
  });
  it('M14: EV stock. All systems: the national registry 120 (islands 100 + 15 are NOT added); A alone: 100', () => {
    expect(get(BASE, 'ev_stock').value).toBe(120);
    expect(get(BASE, 'ev_stock', ['A']).value).toBe(100);
  });
  it('M15/M16/M17: monthly derivation. Twelve months of 10 MWh solar → 120 MWh; December stock level, never summed; eleven months → unavailable', () => {
    const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`);
    const monthly = months.flatMap((m, i) => [o('B', { metric: 'generation_mwh', technology: 'wind', value: 10 }, m), o('B', { metric: 'capacity_mw_ac', technology: 'wind', value: i < 11 ? 4 : 5 }, m)]);
    const y = deriveAnnual(monthly, '2025');
    expect(y.rows.find((r) => r.metric === 'generation_mwh')!.value).toBe(120);
    expect(y.rows.find((r) => r.metric === 'capacity_mw_ac')!.value).toBe(5); // December level, not 4×11+5
    const eleven = deriveAnnual(monthly.filter((r) => r.period !== '2025-07'), '2025');
    expect(eleven.rows.find((r) => r.metric === 'generation_mwh')?.value ?? null).toBeNull();
    const ytd = derivePeriod(monthly, '2025', 3);
    expect(ytd.rows.find((r) => r.metric === 'generation_mwh')!.value).toBe(30); // Jan–Mar only
  });
  it('M17b: a system missing from the period makes national shares unavailable, and the mix a labelled subtotal', () => {
    const noB = BASE.filter((x) => !(x.systemId === 'B' && x.metric === 'generation_mwh'));
    expect(get(noB, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    const solar = generationMix(noB, AB).find((m) => m.technology === 'solar_utility')!;
    expect(solar).toMatchObject({ mwh: 100, coverage: 'partial', basis: 'reported_subtotal', missingSystems: ['B'] });
    const zero = generationMix(BASE, AB).find((m) => m.technology === 'wind')!;
    expect(zero).toMatchObject({ mwh: 30, coverage: 'complete', basis: 'total' }); // A declared wind "not applicable": confirmed none
  });
  it('M18: uncertainty by interval arithmetic. RE [135,165] (±10 %), fossil [332.5,367.5] (±5 %) → share [26.9, 33.2] %', () => {
    const b = (v: number, pct: number) => ({ lower: v * (1 - pct), upper: v * (1 + pct) });
    const rows: Observation[] = [
      ...gen('A', { solar_utility: 120, diesel: 300 }).map((x) => x.value == null ? x : { ...x, ...(x.technology === 'diesel' ? b(300, 0.05) : b(120, 0.1)) }),
      ...gen('B', { wind: 30, diesel: 50 }).map((x) => x.value == null ? x : { ...x, ...(x.technology === 'diesel' ? b(50, 0.05) : b(30, 0.1)) }),
    ];
    const g = computeIndicators(rows, AB, { allSystems: AB }).find((i) => i.indicator === 're_generation_share')!;
    // lower = 135 / (135 + 367.5) = 26.87 %; upper = 165 / (165 + 332.5) = 33.17 %
    expect(g.value).toBe(30);
    expect(g.uncertainty).toMatchObject({ lower: 26.9, upper: 33.2, quantified: true });
    const noBounds = computeIndicators(BASE, AB, { allSystems: AB }).find((i) => i.indicator === 're_generation_share')!;
    expect(noBounds.uncertainty).toMatchObject({ quantified: false, lower: null, upper: null }); // never assumed
  });
  it('M20: NDC progress. Target 50 %, declared baseline 2 %, latest 8.4 % → gap 41.6, progress (8.4−2)/(50−2) = 13.3 %; an observed baseline wins', () => {
    const t = { baselineYear: 2010, baselineValue: 2, targetValue: 50, targetDirection: 'increase' };
    expect(ndcProgress(t, { value: 8.4, period: '2025' }, null)).toMatchObject({ gap: 41.6, progressPct: 13.3, baseline: { source: 'declared_in_ndc', compatibility: 'definition_unconfirmed' } });
    expect(ndcProgress(t, { value: 8.4, period: '2025' }, { value: 4, period: '2010' })).toMatchObject({ progressPct: 9.6, baseline: { source: 'observed' } }); // (8.4−4)/(50−4)
    expect(ndcProgress({ ...t, targetDirection: 'maintain' }, { value: 8.4, period: '2025' }, null).progressPct).toBeNull();
  });
});
