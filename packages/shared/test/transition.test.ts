import { describe, expect, it } from 'vitest';
import { computeIndicators, deriveAnnual, methodFor, ndcProgress, TRANSITION_METHODS, validateSubmission, type Observation } from '../src/domain/transition';

type Opt = Partial<Pick<Observation, 'dataStatus' | 'coverage' | 'period'>>;
const o = (systemId: string | null, metric: string, technology: string, value: number | null, x: Opt = {}): Observation =>
  ({ systemId, period: '2025', metric, technology, value, dataStatus: value == null && x.coverage !== 'not_applicable' ? 'unavailable' : 'reported', ...x });
const NA = (s: string, metric: string, techs: string[]) => techs.map((t) => o(s, metric, t, null, { coverage: 'not_applicable', dataStatus: 'reported' }));
const OTHER = ['wind', 'geothermal', 'hydro', 'other_renewable', 'hfo', 'other_fossil'];
/** A fully declared system: diesel + three solar segments; other technologies declared not applicable; isolated. */
const sys = (s: string, g: { diesel: number; su: number; sd: number; sci: number }, extra: Observation[] = []) => [
  o(s, 'generation_mwh', 'diesel', g.diesel), o(s, 'generation_mwh', 'solar_utility', g.su), o(s, 'generation_mwh', 'solar_distributed', g.sd), o(s, 'generation_mwh', 'solar_ci', g.sci),
  ...NA(s, 'generation_mwh', OTHER), ...NA(s, 'imports_mwh', ['all']), ...NA(s, 'exports_mwh', ['all']), o(s, 'diesel_litres', 'diesel', g.diesel * 250),
  o(s, 'capacity_mw_ac', 'diesel', 50), o(s, 'capacity_mw_ac', 'solar_utility', 10), o(s, 'capacity_mw_ac', 'solar_distributed', 15), o(s, 'capacity_mw_ac', 'solar_ci', 0), ...NA(s, 'capacity_mw_ac', OTHER),
  o(s, 'storage_mw', 'battery', 2), o(s, 'storage_mwh', 'battery', 4), ...extra];
const without = (rows: Observation[], f: (x: Observation) => boolean) => rows.filter((x) => !f(x));
const ind = (list: ReturnType<typeof computeIndicators>, k: string) => list.find((x) => x.indicator === k)!;
const MAIN = sys('GD-MAIN', { diesel: 900, su: 60, sd: 30, sci: 10 });
const CAR = sys('GD-CARRIACOU', { diesel: 90, su: 5, sd: 4, sci: 1 });

describe('Transition indicators: definitions', () => {
  it('generation share = renewable / generation; battery discharge excluded; supply share adds imports', () => {
    const r = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'battery', 30)], ['GD-MAIN']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: 10, numerator: 100, denominator: 1000, status: 'calculated', method: 're_generation_share@2.0' });
    expect(ind(r, 're_generation_share').coverage.level).toBe('complete');
    expect(ind(r, 'fossil_generation_share').value).toBe(90);
    const withImports = [...without(MAIN, (x) => x.metric === 'imports_mwh'), o('GD-MAIN', 'imports_mwh', 'all', 250)];
    const s = computeIndicators(withImports, ['GD-MAIN']);
    expect(ind(s, 're_generation_share').value).toBe(10);                       // imports never in the generation share
    expect(ind(s, 're_supply_share')).toMatchObject({ value: 8, numerator: 100, denominator: 1250 });
    expect(ind(s, 'electricity_supplied').value).toBe(1250);
  });

  it('capacity share is a separate indicator; confirmed zero and not applicable are distinguished', () => {
    const r = computeIndicators(MAIN, ['GD-MAIN']);
    expect(ind(r, 're_capacity_share')).toMatchObject({ value: 33.3, numerator: 25, denominator: 75 });
    const cov = ind(r, 're_capacity_share').coverage.systems[0]!;
    expect(cov.confirmedZero).toEqual(['solar_ci']);
    expect(cov.notApplicable).toEqual(OTHER);
  });

  it('register: every current indicator has numerator, unit, boundary, technologies and coverage; retired versions kept; none approved', () => {
    for (const m of TRANSITION_METHODS) {
      expect(m.numerator && m.unit && m.boundary && m.coverage, `${m.indicator}@${m.version}`).toBeTruthy();
      expect(m.status).not.toBe('approved');
      expect(m.approvedBy).toBeNull();
    }
    expect(methodFor('re_generation_share')!.version).toBe('2.0');
    expect(methodFor('re_generation_share', '1.0')!.status).toBe('retired');
    expect(methodFor('power_sector_co2', '1.0')!.supersededBy).toMatch(/diesel_generation_co2/);
  });
});

describe('Transition indicators: the ten mandatory coverage scenarios', () => {
  it('1. solar present but fossil generation missing → unavailable, never 100 % renewable', () => {
    const r = computeIndicators(without(MAIN, (x) => x.metric === 'generation_mwh' && x.technology === 'diesel'), ['GD-MAIN']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 're_generation_share').reason).toMatch(/diesel \(not declared\)/);
    expect(ind(r, 're_generation_share').coverage.level).toBe('unavailable');
  });

  it('2. diesel present but distributed PV coverage unknown or partial → no share', () => {
    const unknown = computeIndicators(without(MAIN, (x) => x.technology === 'solar_distributed' && x.metric === 'generation_mwh'), ['GD-MAIN']);
    expect(ind(unknown, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(unknown, 're_generation_share').reason).toMatch(/solar_distributed \(not declared\)/);
    const partial = computeIndicators(MAIN.map((x) => (x.technology === 'solar_distributed' && x.metric === 'generation_mwh' ? { ...x, coverage: 'partial' as const } : x)), ['GD-MAIN']);
    expect(ind(partial, 're_generation_share')).toMatchObject({ value: null, status: 'partial' });
    expect(ind(partial, 're_generation_share').reason).toMatch(/partial coverage.*solar_distributed/);
    expect(ind(partial, 're_generation_share').coverage.level).toBe('partial');
  });

  it('3. one island grid missing → the national figure is unavailable; that grid alone still computes', () => {
    const r = computeIndicators(MAIN, ['GD-MAIN', 'GD-CARRIACOU']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 're_generation_share').reason).toMatch(/GD-CARRIACOU/);
    expect(ind(computeIndicators([...MAIN, ...CAR], ['GD-MAIN', 'GD-CARRIACOU']), 're_generation_share').value).toBe(10);
  });

  it('4. imports unavailable are not a confirmed zero', () => {
    const rows = [...without(MAIN, (x) => x.metric === 'imports_mwh'), o('GD-MAIN', 'imports_mwh', 'all', null)];
    const r = computeIndicators(rows, ['GD-MAIN']);
    expect(ind(r, 're_supply_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 're_supply_share').reason).toMatch(/never treated as zero/);
    expect(ind(r, 'electricity_supplied').value).toBeNull();
    expect(ind(r, 're_generation_share').value).toBe(10);                       // generation share does not need imports
    const zero = computeIndicators([...without(MAIN, (x) => x.metric === 'imports_mwh'), o('GD-MAIN', 'imports_mwh', 'all', 0)], ['GD-MAIN']);
    expect(ind(zero, 're_supply_share').value).toBe(10);
  });

  it('5. an aggregate total beside technology rows is a check, never added; disagreement is flagged', () => {
    const agree = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'all', 1000)], ['GD-MAIN']);
    expect(ind(agree, 're_generation_share')).toMatchObject({ value: 10, denominator: 1000 });
    const short = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'all', 1200)], ['GD-MAIN']);
    expect(ind(short, 're_generation_share').status).toBe('partial');
    const over = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'all', 800)], ['GD-MAIN']);
    expect(ind(over, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(over, 're_generation_share').reason).toMatch(/exceeds its reported total/);
  });

  it('6. duplicate reporting (utility and developer both report the same plant) is never summed', () => {
    const r = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'solar_utility', 60)], ['GD-MAIN']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 're_generation_share').reason).toMatch(/duplicate reporting for GD-MAIN: solar_utility/);
  });

  it('7. battery discharge is never primary generation', () => {
    const r = computeIndicators([...MAIN, o('GD-MAIN', 'generation_mwh', 'battery', 400)], ['GD-MAIN']);
    expect(ind(r, 're_generation_share')).toMatchObject({ value: 10, denominator: 1000 });
    expect(ind(r, 're_generation_share').notes.join(' ')).toMatch(/Battery discharge reported and excluded/);
  });

  it('8. storage missing for one selected system → total storage unavailable (not the other system alone)', () => {
    const rows = [...MAIN, ...without(CAR, (x) => x.metric === 'storage_mw' || x.metric === 'storage_mwh')];
    const r = computeIndicators(rows, ['GD-MAIN', 'GD-CARRIACOU']);
    expect(ind(r, 'storage_capacity')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r, 'storage_capacity').reason).toMatch(/GD-CARRIACOU/);
    const declaredNone = [...rows, ...NA('GD-CARRIACOU', 'storage_mw', ['battery']), ...NA('GD-CARRIACOU', 'storage_mwh', ['battery'])];
    expect(ind(computeIndicators(declaredNone, ['GD-MAIN', 'GD-CARRIACOU']), 'storage_capacity')).toMatchObject({ value: 2, secondary: { value: 4 } });
  });

  it('9. diesel-only emissions are never presented as complete power-sector emissions', () => {
    const r = computeIndicators(MAIN, ['GD-MAIN']);
    expect(ind(r, 'diesel_generation_co2')).toMatchObject({ value: 603, status: 'calculated', factor: { id: 'diesel_ipcc2006_v1', status: 'unverified' } });
    expect(ind(r, 'power_sector_co2')).toMatchObject({ value: 603, status: 'calculated' }); // other fossil declared N/A
    const hfo = MAIN.map((x) => (x.technology === 'hfo' && x.metric === 'generation_mwh' ? o('GD-MAIN', 'generation_mwh', 'hfo', 200) : x));
    const r2 = computeIndicators(hfo, ['GD-MAIN']);
    expect(ind(r2, 'diesel_generation_co2').value).toBe(603);
    expect(ind(r2, 'power_sector_co2')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(r2, 'power_sector_co2').reason).toMatch(/hfo generation reported without fuel data.*not the power sector/);
    const undeclared = computeIndicators(without(MAIN, (x) => x.technology === 'hfo'), ['GD-MAIN']);
    expect(ind(undeclared, 'power_sector_co2').value).toBeNull();
  });

  it('10. a national EV total and island rows are never added together', () => {
    const ev = [o(null, 'ev_stock', 'ev_bev', 300), o(null, 'ev_stock', 'ev_phev', 50), o('GD-MAIN', 'ev_stock', 'ev_bev', 280), o('GD-CARRIACOU', 'ev_stock', 'ev_bev', 20)];
    const all = ['GD-MAIN', 'GD-CARRIACOU'];
    const nat = ind(computeIndicators(ev, all, { allSystems: all }), 'ev_stock');
    expect(nat.value).toBe(350);
    expect(nat.notes.join(' ')).toMatch(/not added to the national registry total/);
    expect(ind(computeIndicators(ev, ['GD-CARRIACOU'], { allSystems: all }), 'ev_stock').value).toBe(20);
    const nationalOnly = ev.filter((x) => x.systemId == null);
    expect(ind(computeIndicators(nationalOnly, ['GD-CARRIACOU'], { allSystems: all }), 'ev_stock')).toMatchObject({ value: null, status: 'unavailable' });
    expect(ind(computeIndicators([...ev, o(null, 'ev_stock', 'ev_bev', 300)], all, { allSystems: all }), 'ev_stock').reason).toMatch(/duplicate/);
  });

  it('verified and estimated inputs are reported in the coverage structure', () => {
    const v = computeIndicators(MAIN.map((x) => ({ ...x, dataStatus: x.value == null ? x.dataStatus : 'verified' as const })), ['GD-MAIN']);
    expect(ind(v, 're_generation_share').coverage).toMatchObject({ verified: true, estimated: false });
    const e = computeIndicators(MAIN.map((x) => (x.technology === 'solar_distributed' ? { ...x, dataStatus: 'estimated' as const } : x)), ['GD-MAIN']);
    expect(ind(e, 're_generation_share')).toMatchObject({ inputStatus: 'estimated', coverage: { verified: false, estimated: true } });
  });
});

describe('periods: monthly foundation, stock vs flow', () => {
  const months = (m: number) => `2025-${String(m).padStart(2, '0')}`;
  const monthly = (n: number) => Array.from({ length: n }, (_, i) => i + 1).flatMap((m) => [
    o('GD-MAIN', 'generation_mwh', 'diesel', 75, { period: months(m) }), o('GD-MAIN', 'capacity_mw_ac', 'diesel', 40 + m, { period: months(m) }), o('GD-MAIN', 'ev_stock', 'ev_bev', 100 + m, { period: months(m) })]);

  it('flows sum over twelve months; stocks take December and are never summed', () => {
    const d = deriveAnnual(monthly(12), '2025');
    expect(d.rows.find((x) => x.metric === 'generation_mwh')).toMatchObject({ value: 900, period: '2025' });
    expect(d.rows.find((x) => x.metric === 'capacity_mw_ac')!.value).toBe(52);
    expect(d.rows.find((x) => x.metric === 'ev_stock')!.value).toBe(112);
  });

  it('eleven months give no annual flow and no December stock', () => {
    const d = deriveAnnual(monthly(11), '2025');
    expect(d.rows.find((x) => x.metric === 'generation_mwh')).toMatchObject({ value: null, dataStatus: 'unavailable' });
    expect(d.rows.find((x) => x.metric === 'capacity_mw_ac')!.value).toBeNull();
    expect(d.notes[0]).toMatch(/11\/12 months/);
  });

  it('validation: strict periods, one granularity per dataset', () => {
    const H = 'system_id,period,metric,technology,value,data_status,note';
    expect(validateSubmission('generation', `${H}\nGD-MAIN,2025-13,generation_mwh,diesel,1,reported,`, { systems: ['GD-MAIN'], period: '2025-13' }).issues[0]!.message).toMatch(/month from 01 to 12/);
    const mixed = validateSubmission('generation', `${H}\nGD-MAIN,2025-01,generation_mwh,diesel,1,reported,`, { systems: ['GD-MAIN'], period: '2025' });
    expect(mixed.issues[0]!.message).toMatch(/must equal the dataset period 2025 \(annual dataset\)/);
    expect(validateSubmission('generation', `${H}\nGD-MAIN,2025-01,generation_mwh,diesel,1,reported,`, { systems: ['GD-MAIN'], period: '2025-01' }).ok).toBe(true);
  });
});

describe('submission validation', () => {
  const ctx = { systems: ['GD-MAIN', 'GD-CARRIACOU'], period: '2025' };
  const H = 'system_id,period,metric,technology,value,data_status,note,coverage';
  it('accepts a clean generation file, with not-applicable declarations and the Phase 6 seven-column header', () => {
    expect(validateSubmission('generation', `${H}\nGD-MAIN,2025,generation_mwh,diesel,900,reported,,\nGD-MAIN,2025,generation_mwh,wind,,reported,,not_applicable\nGD-MAIN,2025,imports_mwh,all,,reported,,not_applicable`, ctx)).toMatchObject({ ok: true, rowCount: 3 });
    expect(validateSubmission('generation', `system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2025,generation_mwh,diesel,900,reported,`, ctx).ok).toBe(true);
  });
  it('rejects unknown systems, wrong periods, zero-filled gaps, duplicates, battery as generation capacity and valued N/A rows', () => {
    const v = validateSubmission('capacity', `${H}
GD-XX,2025,capacity_mw_ac,diesel,50,reported,,
GD-MAIN,2024,capacity_mw_ac,diesel,50,reported,,
GD-MAIN,2025,capacity_mw_ac,wind,,reported,,
GD-MAIN,2025,capacity_mw_ac,solar_utility,10,reported,,
GD-MAIN,2025,capacity_mw_ac,solar_utility,10,reported,,
GD-MAIN,2025,capacity_mw_ac,battery,5,reported,,
GD-MAIN,2025,capacity_mw_ac,hydro,0,reported,,not_applicable`, ctx);
    expect(v.ok).toBe(false);
    const msgs = v.issues.map((i) => `${i.line}:${i.message}`).join('\n');
    expect(msgs).toMatch(/2:unknown electricity system GD-XX/);
    expect(msgs).toMatch(/3:period 2024 must equal the dataset period/);
    expect(msgs).toMatch(/4:an empty value must have data_status unavailable/);
    expect(msgs).toMatch(/6:duplicate row/);
    expect(msgs).toMatch(/7:battery capacity is reported as storage/);
    expect(msgs).toMatch(/8:a "not applicable" declaration has an empty value/);
  });
  it('a national row is allowed only for the vehicle registry', () => {
    expect(validateSubmission('ev', `${H}\n,2025,ev_stock,ev_bev,300,reported,,`, ctx).ok).toBe(true);
    expect(validateSubmission('generation', `${H}\n,2025,generation_mwh,diesel,1,reported,,`, ctx).issues[0]!.message).toMatch(/only ev_stock may be national/);
    expect(validateSubmission('ev', `${H}\nGD-MAIN,2025,ev_stock,ev_bev,3.5,reported,,`, ctx).issues[0]!.message).toMatch(/whole number/);
  });
  it('a dataset marked real cannot contain simulated rows', () => {
    const v = validateSubmission('ev', `${H}\nGD-MAIN,2025,ev_stock,ev_bev,3,simulated,,`, { ...ctx, synthetic: false });
    expect(v.issues[0]!.message).toMatch(/not marked synthetic cannot contain simulated/);
    expect(validateSubmission('ev', `${H}\nGD-MAIN,2025,ev_stock,ev_bev,3,simulated,,`, { ...ctx, synthetic: true }).ok).toBe(true);
  });
  it('keeps the pipeline apart: commissioned_year only for operational projects; batteries need power and energy', () => {
    const P = 'system_id,name,technology,segment,status,ac_mw,dc_mwp,storage_mw,storage_mwh,commissioned_year,data_status';
    const v = validateSubmission('projects', `${P}\nGD-MAIN,Planned PV,solar_utility,utility_scale,planned,5,6,,,2024,reported\nGD-MAIN,BESS,battery,utility_scale,operational,,,3,,2023,reported`, ctx);
    expect(v.issues.map((i) => i.message).join(' ')).toMatch(/needs both storage_mw and storage_mwh/);
  });
});

describe('NDC targets', () => {
  const N = 'ndc_version,code,scope,description,conditionality,baseline_year,target_year,indicator,target_value,unit,responsible_agency,implementation_status,evidence_ref,baseline_value,target_direction';
  const ctx = { systems: ['GD-MAIN'], period: '2025' };
  const check = (row: string) => validateSubmission('ndc', `${N}\n${row}`, ctx).issues.map((i) => i.message).join(' | ');
  it('accepts a comparable target', () => {
    expect(check('NDC 2.0,E-1,electricity,RE share,conditional,2010,2030,re_generation_share,50,%,Ministry,in_progress,ref,2,increase')).toBe('');
  });
  it('rejects incompatible units, invalid percentages, fractional years, duplicates and economy-wide links', () => {
    expect(check('NDC 2.0,E-1,electricity,RE share,conditional,2010,2030,re_generation_share,50,MW,Ministry,in_progress,,,increase')).toMatch(/not comparable with re_generation_share, measured in %/);
    expect(check('NDC 2.0,E-1,electricity,RE share,conditional,2010,2030,re_generation_share,150,%,Ministry,in_progress,,,increase')).toMatch(/cannot exceed 100/);
    expect(check('NDC 2.0,E-1,electricity,RE share,conditional,2010.5,2030,re_generation_share,50,%,Ministry,in_progress,,,increase')).toMatch(/whole year/);
    expect(check('NDC 2.0,E-1,electricity,RE share,conditional,2010,2030,re_generation_share,50,%,Ministry,in_progress,,,')).toMatch(/needs target_direction/);
    expect(check('NDC 2.0,T-1,electricity,EVs,conditional,2020,2030,ev_stock,2000,vehicles,Transport,in_progress,,,increase')).toMatch(/transport target/);
    expect(check('NDC (synthetic),T1,economy_wide,Economy-wide reduction,conditional,2010,2030,re_generation_share,40,%,Ministry,in_progress,,,decrease')).toMatch(/economy-wide target cannot be linked/);
    const dup = validateSubmission('ndc', `${N}\nNDC 2.0,E-1,electricity,a,conditional,,2030,,,,,unknown,,,\nNDC 2.0,E-1,electricity,b,conditional,,2030,,,,,unknown,,,`, ctx);
    expect(dup.issues[0]!.message).toMatch(/duplicate target code E-1/);
  });
  it('progress uses the observed baseline when available, otherwise the declared one, and never claims achievement', () => {
    const t = { baselineYear: 2010, baselineValue: 2, targetValue: 50, targetDirection: 'increase' };
    expect(ndcProgress(t, { value: 8.4, period: '2025' }, null)).toMatchObject({ baseline: { value: 2, source: 'declared_in_ndc' }, gap: 41.6, progressPct: 13.3 });
    expect(ndcProgress(t, { value: 8.4, period: '2025' }, { value: 4, period: '2010' })).toMatchObject({ baseline: { value: 4, source: 'observed' }, progressPct: 9.6 });
    expect(ndcProgress(t, null, null)).toMatchObject({ gap: null, progressPct: null });
  });
});

describe('Phase 6.2: stated uncertainty, propagated conservatively', () => {
  const withB = (rows: Observation[], f: (o: Observation) => Partial<Observation>) => rows.map((o) => (o.value != null && o.value !== 0 ? { ...o, ...f(o) } : o));
  it('worst-case interval for a share: lowest numerator with highest other terms, and the reverse', () => {
    const rows = withB(MAIN, () => ({ uncertaintyPct: 10 }));
    const g = ind(computeIndicators(rows, ['GD-MAIN']), 're_generation_share');
    // renewable 100 ±10 %, fossil 900 ±10 %: lower = 90/(90+990), upper = 110/(110+810)
    expect(g.uncertainty).toMatchObject({ quantified: true, lower: 8.3, upper: 12 });
    expect(g.value).toBe(10);
  });
  it('one contributing value without stated uncertainty makes the interval "not quantified" (never assumed)', () => {
    const rows = withB(MAIN, (o) => (o.technology === 'solar_distributed' ? {} : { lower: o.value! * 0.98, upper: o.value! * 1.02 }));
    expect(ind(computeIndicators(rows, ['GD-MAIN']), 're_generation_share').uncertainty).toMatchObject({ quantified: false, lower: null });
  });
  it('a confirmed zero is exact; totals add bounds; confidence is the weakest stated', () => {
    const rows = withB(MAIN, (o) => ({ uncertaintyPct: 1, confidence: o.technology === 'solar_distributed' ? 'low' : 'high' }));
    const s = ind(computeIndicators(rows, ['GD-MAIN']), 'electricity_supplied');
    expect(s.uncertainty).toMatchObject({ quantified: true, lower: 990, upper: 1010, confidence: 'low' });
  });
  it('CSV: bounds both or neither, around the value; bounds or %, not both; enumerations; missing reason and coverage % only where meaningful', () => {
    const H = 'system_id,period,metric,technology,value,data_status,note,coverage,lower,upper,uncertainty_pct,confidence,estimation_method,source_reliability,verification,missing_reason,coverage_pct';
    const c = { systems: ['GD-MAIN'], period: '2025' };
    const msgs = (row: string) => validateSubmission('generation', `${H}\n${row}`, c).issues.map((i) => i.message).join(' | ');
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,95,105,,high,,metered,self_checked,,')).toBe('');
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,95,,,,,,,,')).toMatch(/both lower and upper/);
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,101,105,,,,,,,')).toMatch(/lower ≤ value ≤ upper/);
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,95,105,5,,,,,,')).toMatch(/not both/);
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,,,,certain,,satellite,maybe,,')).toMatch(/confidence.*source_reliability.*verification/s);
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,,,,,,,,meter broken,')).toMatch(/missing_reason is for an unavailable value/);
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,,unavailable,,,,,,,,,,meter broken,')).toBe('');
    expect(msgs('GD-MAIN,2025,generation_mwh,diesel,100,reported,,,,,,,,,,,60')).toMatch(/coverage_pct is for a partial row/);
    expect(msgs('GD-MAIN,2025,generation_mwh,solar_distributed,100,estimated,,partial,,,,,,,,,60')).toBe('');
  });
});

// Phase 6.5: twelve published months are a complete year only if every system declared generation in every month.
import { twelveMonthCoverage, GENERATION_TECH as GT65, type Observation as Obs65 } from '../src/domain/transition';
describe('twelveMonthCoverage', () => {
  const month = (sys: string, m: number): Obs65[] => GT65.map((t) => ({ systemId: sys, period: `2025-${String(m).padStart(2, '0')}`, metric: 'generation_mwh', technology: t, value: t === 'diesel' ? 100 : 0, dataStatus: 'reported' as const }));
  const all = (sys: string, skip: number[] = []) => Array.from({ length: 12 }, (_, i) => i + 1).filter((m) => !skip.includes(m)).flatMap((m) => month(sys, m));
  it('every system in every month: complete', () => {
    expect(twelveMonthCoverage([...all('A'), ...all('B')], '2025', ['A', 'B'])).toEqual({ complete: true, reasons: [] });
  });
  it('one utility missing one month makes the national year incomplete, and says which', () => {
    const r = twelveMonthCoverage([...all('A'), ...all('B', [7])], '2025', ['A', 'B']);
    expect(r.complete).toBe(false);
    expect(r.reasons).toEqual(['2025-07 B: no generation_mwh data reported']);
  });
  it('a system that never reported is incomplete for every month; an undeclared technology is named', () => {
    expect(twelveMonthCoverage(all('A'), '2025', ['A', 'C']).reasons).toHaveLength(12);
    const gap = all('A').filter((o) => !(o.period === '2025-03' && o.technology === 'wind'));
    expect(twelveMonthCoverage(gap, '2025', ['A']).reasons).toEqual(['2025-03 A: wind (not declared)']);
  });
});

describe('C.10.8A: a national submission loses no row and no digit', () => {
  const read = (...rows: string[]) => validateSubmission('generation', ['system_id,period,metric,technology,value,data_status,note', ...rows].join('\n'), { systems: ['GD-MAIN'], period: '2025', synthetic: true });
  const row = (technology: string, value: string, note = '') => `GD-MAIN,2025,generation_mwh,${technology},${value},simulated,${note}`;
  it('REPRODUCED: a quote in a note that nobody closed swallowed every row after it, and the check said "ok"', () => {
    const r = read(row('solar_distributed', '100', '"meter read late'), row('diesel', '900'), row('wind', '5'));
    expect(r).toMatchObject({ ok: false, parsed: null, issues: [{ line: 2, message: expect.stringMatching(/^unclosed CSV quote/) }] });
  });
  it('a number is what the file says or it is refused', () => {
    for (const value of ['1"2"', '0x10', '"1"2', '1,5']) expect(read(row('diesel', value)), value).toMatchObject({ ok: false, parsed: null, issues: [{ line: 2 }] });
    expect(read(row('diesel', '"900.5"', '"reported, ""late"""')).parsed).toMatchObject({ rows: [{ value: 900.5 }] });
  });
  it('names the line that an editor shows, and counts the rows that say nothing about their status', () => {
    expect(read('', row('sun', '1')).issues).toEqual([{ line: 3, message: 'unknown technology sun' }]);
    expect(read(row('diesel', '1'), 'GD-MAIN,2025,generation_mwh,wind,"","",')).toMatchObject({ rowCount: 2, blankStatus: 1 });
  });
});
