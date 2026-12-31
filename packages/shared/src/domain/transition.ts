// Tropos Transition — energy-transition indicators, methodology register and submission validation (Phase 6 WS8).
// Pure functions: the API computes indicators only from data it holds, with explicit numerator, denominator,
// period and electricity-system boundary. A missing input makes an indicator UNAVAILABLE — never a fabricated or
// zero-filled national figure. Renewable GENERATION share and renewable CAPACITY share are separate indicators.

import { CsvParseError, decimal, readCsvTable } from '../csv';

export const DATA_STATUSES = ['measured', 'reported', 'verified', 'estimated', 'projected', 'simulated', 'unavailable'] as const;
export type DataStatus = (typeof DATA_STATUSES)[number];
/** Weakest-first order used to label a computed value by its weakest input. */
const WEAKEST: DataStatus[] = ['simulated', 'projected', 'estimated', 'reported', 'measured', 'verified'];

export const RENEWABLE_TECH = ['solar_utility', 'solar_distributed', 'solar_ci', 'wind', 'geothermal', 'hydro', 'other_renewable'] as const;
export const FOSSIL_TECH = ['diesel', 'hfo', 'other_fossil'] as const;
export const GENERATION_TECH = [...RENEWABLE_TECH, ...FOSSIL_TECH] as const;
/** C.9.5: human labels for the canonical technology identifiers. The identifiers stay the stored and exported
 *  values (CSV, API, releases); interfaces show the label and may show the identifier as secondary text. */
export const TECHNOLOGY_LABELS: Record<string, string> = {
  solar_utility: 'Utility-scale solar', solar_distributed: 'Distributed (rooftop) solar', solar_ci: 'Commercial and industrial solar',
  wind: 'Wind', geothermal: 'Geothermal', hydro: 'Hydro', other_renewable: 'Other renewable',
  diesel: 'Diesel', hfo: 'Heavy fuel oil', other_fossil: 'Other fossil fuel', battery: 'Battery storage',
};
/** Label for a technology identifier; an unknown identifier is shown as written, never guessed. */
export const technologyLabel = (id: string): string => TECHNOLOGY_LABELS[id] ?? id;
export const DATASET_KINDS = ['generation', 'capacity', 'projects', 'ndc', 'ev', 'policy'] as const;
/** Project stages (Phase 6.2 §9). 'planned' is kept for records submitted before the stages were refined. */
export const PIPELINE_STAGES = ['proposed', 'feasibility', 'approved', 'procurement', 'under_construction', 'planned'] as const;
export const INSTALLED_STAGES = ['commissioned', 'operational'] as const;
export const PROJECT_STAGES = ['proposed', 'feasibility', 'approved', 'procurement', 'under_construction', 'commissioned', 'operational', 'decommissioned', 'planned'] as const;
/** Policy-workspace record types and the statuses each may DECLARE (declared, not calculated). */
export const POLICY_STATUS: Record<string, readonly string[]> = {
  milestone: ['declared'], action: ['planned', 'in_progress', 'implemented', 'discontinued'], deadline: ['upcoming', 'submitted', 'missed'],
  policy: ['draft', 'adopted', 'superseded', 'withdrawn'], projection: ['scenario'], contribution: ['planned', 'in_progress', 'delivered'],
};
export interface PolicyItem { recordType: string; ref: string; targetCode: string | null; title: string; date: string | null; period: string | null; value: number | null; unit: string | null; status: string;
  responsible: string | null; evidenceRef: string | null; conditionality: string | null; policyVersion: string | null; scenario: string | null; note: string | null }
export type DatasetKind = (typeof DATASET_KINDS)[number];

export const COVERAGES = ['complete', 'partial', 'not_applicable'] as const;
export type CoverageDecl = (typeof COVERAGES)[number];
/** Flow quantities accumulate over a period (summable across months); stock quantities are a level at the end of
 *  the period (never summed across months). */
export const FLOW_METRICS = ['generation_mwh', 'imports_mwh', 'exports_mwh', 'demand_mwh', 'diesel_litres'] as const;
export const STOCK_METRICS = ['capacity_mw_ac', 'capacity_mwp_dc', 'storage_mw', 'storage_mwh', 'ev_stock'] as const;
export const isFlow = (metric: string) => (FLOW_METRICS as readonly string[]).includes(metric);

export interface TransitionFactor { id: string; value: number; unit: string; fuel: string; source: string; status: 'unverified' | 'verified'; applicability: string }
/** Factor register. The diesel factor stays UNVERIFIED until a national authority or an independent reviewer
 *  confirms it for Grenada's fuel specification; every result that uses it carries its id and status. */
export const TRANSITION_FACTORS: readonly TransitionFactor[] = [
  { id: 'diesel_ipcc2006_v1', value: 2.68, unit: 'kg CO₂ per litre', fuel: 'diesel (gas/diesel oil)', source: 'IPCC 2006 Guidelines default for gas/diesel oil, converted to a per-litre value (density assumption not yet confirmed locally)',
    status: 'unverified', applicability: 'Diesel burned for electricity generation; CO₂ only (no CH₄ or N₂O).' },
];
export const DIESEL_FACTOR = TRANSITION_FACTORS[0]!;
export const DIESEL_KG_CO2_PER_LITRE = DIESEL_FACTOR.value;

export interface TransitionMethod {
  indicator: string; version: string; name: string; unit: string;
  quantity: 'flow' | 'stock' | 'ratio_of_flows' | 'ratio_of_stocks';
  numerator: string; denominator: string | null; boundary: string;
  /** Technologies counted (and, for coverage, technologies that must be DECLARED for each system: a value, a
   *  confirmed zero, "unavailable", or "not applicable"). */
  technologies: readonly string[];
  coverage: string; exclusions: string[];
  /** draft: proposed by Tropos, not approved by any authority. approved: only with a recorded authorisation by the
   *  responsible institution (none exists yet). retired: kept so that releases computed with it stay reproducible. */
  status: 'draft' | 'approved' | 'retired';
  approvedBy: null | { institution: string; reference: string; date: string };
  supersededBy?: string; factor?: string;
}

const SYS = 'The selected electricity system(s) of the jurisdiction. Several systems are combined only when every selected system meets the coverage rule.';
/** Methodology register (versioned). Every version stays listed: a published release names the versions it used,
 *  and a retired version is never silently replaced in an issued report. No version is "approved": that needs the
 *  responsible national authority's genuine authorisation, recorded with a reference. */
export const TRANSITION_METHODS: readonly TransitionMethod[] = [
  { indicator: 're_generation_share', version: '2.0', name: 'Renewable electricity generation share', unit: '%', quantity: 'ratio_of_flows',
    numerator: 'Net renewable electricity generation in the period: utility/IPP solar, commercial and distributed solar, wind, geothermal, hydro, other renewable (MWh)',
    denominator: 'Total net electricity GENERATION in the period within the boundary: renewable + fossil (MWh). Imports are not generation and are excluded (see re_supply_share).',
    boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'Every generation technology must be declared for every selected system (a value, a confirmed zero, or "not applicable"). An undeclared or unavailable technology makes the share unavailable; partial coverage of any technology gives no share.',
    exclusions: ['Battery discharge (storage shifts energy; it is not generation)', 'Imports (they are supply, not generation)', 'Exports are not subtracted', 'Distributed solar is counted once, as generation, never also as exports to the grid', 'An "all technologies" total is used only to check per-technology rows, never added to them', 'Duplicate rows for the same system and technology (for example by a utility and a developer) are not summed'],
    status: 'draft', approvedBy: null },
  { indicator: 're_supply_share', version: '1.0', name: 'Renewable share of electricity supply', unit: '%', quantity: 'ratio_of_flows',
    numerator: 'Net domestic renewable generation (MWh). The renewable content of imports is unknown and is not counted as renewable.',
    denominator: 'Gross electricity supply: total net generation plus imports (MWh). Exports are reported separately and not subtracted.',
    boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'As re_generation_share, and imports must be declared for each selected system: a value, a confirmed zero, or "not applicable" for an isolated system. Unavailable imports are never treated as zero.',
    exclusions: ['Battery discharge'], status: 'draft', approvedBy: null },
  { indicator: 'fossil_generation_share', version: '2.0', name: 'Fossil-fuel share of electricity generation', unit: '%', quantity: 'ratio_of_flows',
    numerator: 'Fossil-fuel generation: diesel, HFO, other fossil (MWh)', denominator: 'Same denominator as re_generation_share 2.0 (generation only)', boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'As re_generation_share.', exclusions: ['Battery discharge', 'Imports'], status: 'draft', approvedBy: null },
  { indicator: 'electricity_supplied', version: '1.0', name: 'Electricity supplied (generation + imports − exports)', unit: 'MWh', quantity: 'flow',
    numerator: 'Total net generation plus imports minus exports. This is electricity SUPPLIED to the system, not measured customer demand (which also excludes network losses).', denominator: null, boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'Generation coverage as re_generation_share; imports and exports declared for every selected system.', exclusions: ['Battery discharge', 'Network losses are not estimated'], status: 'draft', approvedBy: null },
  { indicator: 're_capacity_share', version: '1.0', name: 'Renewable installed capacity share', unit: '%', quantity: 'ratio_of_stocks',
    numerator: 'Operational renewable capacity at the end of the period (MW AC)', denominator: 'Total operational generating capacity at the end of the period (MW AC)', boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'Every generation technology declared for every selected system (capacity, confirmed zero, or not applicable). A stock: the end-of-period level, never a sum of months.',
    exclusions: ['Pipeline capacity (planned, under construction)', 'DC nameplate (MWp)', 'Battery storage power'], status: 'draft', approvedBy: null },
  { indicator: 'storage_capacity', version: '1.0', name: 'Battery storage capacity', unit: 'MW / MWh', quantity: 'stock',
    numerator: 'Operational battery storage power (MW) and energy (MWh), reported separately', denominator: null, boundary: SYS, technologies: ['battery'],
    coverage: 'Storage power declared for every selected system (a value, a confirmed zero, or not applicable). One system missing makes the total unavailable.', exclusions: ['Planned storage', 'Battery throughput (charging or discharging energy)'], status: 'draft', approvedBy: null },
  { indicator: 'diesel_generation_co2', version: '1.0', name: 'CO₂ from diesel burned for electricity (estimate)', unit: 't CO₂', quantity: 'flow',
    numerator: 'Diesel consumed for generation (litres) × emission factor diesel_ipcc2006_v1 (unverified)', denominator: null,
    boundary: 'Diesel generation in the selected systems only. NOT total power-sector emissions and NOT an economy-wide inventory.', technologies: ['diesel'],
    coverage: 'Fuel consumption for every selected system where diesel generation is not declared "not applicable".', exclusions: ['Other fuels', 'Non-CO₂ gases'], status: 'draft', approvedBy: null, factor: 'diesel_ipcc2006_v1' },
  { indicator: 'power_sector_co2', version: '2.0', name: 'Power-sector CO₂ from fuel combustion (estimate)', unit: 't CO₂', quantity: 'flow',
    numerator: 'Fuel consumed for generation × fuel-specific factor, for EVERY fossil technology generating in the period', denominator: null,
    boundary: 'Electricity generation in the selected systems. Not an economy-wide inventory.', technologies: FOSSIL_TECH,
    coverage: 'Complete only when every fossil technology with non-zero generation has fuel data and a factor. Diesel-only data never stands in for the whole power sector (HFO or other fossil generation makes it unavailable).',
    exclusions: ['Non-CO₂ gases'], status: 'draft', approvedBy: null, factor: 'diesel_ipcc2006_v1' },
  { indicator: 'ev_stock', version: '2.0', name: 'Electric vehicles in use (end of period)', unit: 'vehicles', quantity: 'stock',
    numerator: 'Battery-electric plus plug-in hybrid vehicles registered at the end of the period, from the licensing authority', denominator: null,
    boundary: 'The jurisdiction (a national registry total) or the selected systems (island-level rows). A national total and island rows are never added together.', technologies: ['ev_bev', 'ev_phev'],
    coverage: 'All selected: the national total if submitted, otherwise every system. A subset: island-level rows for each selected system.', exclusions: ['Vehicles registered only on Tropos'], status: 'draft', approvedBy: null },
  // ── retired versions, kept for reproducibility of releases issued with them ──
  { indicator: 're_generation_share', version: '1.0', name: 'Renewable electricity generation share (retired definition)', unit: '%', quantity: 'ratio_of_flows',
    numerator: 'Net renewable electricity generation (MWh)', denominator: 'Total net generation PLUS imports (MWh) — a supply share mislabelled as a generation share', boundary: SYS, technologies: GENERATION_TECH,
    coverage: 'At least one generation row per system (insufficient: an undeclared fossil source looked complete).', exclusions: ['Battery discharge'], status: 'retired', approvedBy: null, supersededBy: 're_generation_share@2.0 and re_supply_share@1.0' },
  { indicator: 'fossil_generation_share', version: '1.0', name: 'Fossil-fuel dependency (retired definition)', unit: '%', quantity: 'ratio_of_flows', numerator: 'Fossil generation', denominator: 'Generation plus imports',
    boundary: SYS, technologies: GENERATION_TECH, coverage: 'As re_generation_share 1.0', exclusions: [], status: 'retired', approvedBy: null, supersededBy: 'fossil_generation_share@2.0' },
  { indicator: 'electricity_demand', version: '1.0', name: 'Electricity demand (retired name)', unit: 'MWh', quantity: 'flow', numerator: 'Generation plus imports', denominator: null,
    boundary: SYS, technologies: GENERATION_TECH, coverage: 'As re_generation_share 1.0', exclusions: [], status: 'retired', approvedBy: null, supersededBy: 'electricity_supplied@1.0 (supply is not measured demand)' },
  { indicator: 'power_sector_co2', version: '1.0', name: 'Power-sector CO₂ from diesel (retired: diesel-only presented as power sector)', unit: 't CO₂', quantity: 'flow', numerator: 'Diesel litres × 2.68', denominator: null,
    boundary: 'Electricity generation', technologies: ['diesel'], coverage: 'Diesel only', exclusions: [], status: 'retired', approvedBy: null, supersededBy: 'diesel_generation_co2@1.0 and power_sector_co2@2.0' },
  { indicator: 'ev_stock', version: '1.0', name: 'Electric vehicles in use (retired)', unit: 'vehicles', quantity: 'stock', numerator: 'Sum of all EV rows', denominator: null, boundary: 'Jurisdiction',
    technologies: ['ev_bev', 'ev_phev'], coverage: 'Any row', exclusions: [], status: 'retired', approvedBy: null, supersededBy: 'ev_stock@2.0 (no national + island double counting)' },
];
/** The CURRENT (non-retired) version of an indicator; `version` picks a specific one. */
export const methodFor = (indicator: string, version?: string) =>
  TRANSITION_METHODS.find((m) => m.indicator === indicator && (version ? m.version === version : m.status !== 'retired'));
export const CURRENT_METHODS = TRANSITION_METHODS.filter((m) => m.status !== 'retired');
/** Identifier of the current register, recorded in every release manifest. */
export const METHOD_REGISTER_VERSION = '2026.12-6.1';

export interface Observation {
  /** null = a jurisdiction-wide (national) figure, allowed only for ev_stock. */
  systemId: string | null; period: string; metric: string; technology: string; value: number | null; dataStatus: DataStatus;
  coverage?: CoverageDecl;
  /** Stated measurement uncertainty (Phase 6.2): explicit bounds, or ± percent. */
  lower?: number | null; upper?: number | null; uncertaintyPct?: number | null;
  confidence?: 'high' | 'medium' | 'low' | null;
  estimationMethod?: string | null; sourceReliability?: string | null; verification?: string | null; missingReason?: string | null; coveragePct?: number | null;
  /** The contributor's remark on the row, for the people who review it. No calculation reads it. */ note?: string | null;
}
export interface SystemCoverage { systemId: string; level: 'complete' | 'partial' | 'missing'; missing: string[]; partial: string[]; notApplicable: string[]; confirmedZero: string[] }
/** How completely the inputs of one indicator are covered. */
export interface Coverage {
  level: 'complete' | 'partial' | 'unavailable';
  systems: SystemCoverage[];
  /** Every contributing value is independently verified. */
  verified: boolean;
  /** At least one contributing value is estimated, projected or simulated. */
  estimated: boolean;
  issues: string[];
}
export interface IndicatorValue {
  indicator: string; name: string; unit: string; method: string;
  value: number | null;
  /** partial: some input covers only part of its category. Totals are then shown as a lower bound; shares are not calculated. */
  status: 'calculated' | 'partial' | 'unavailable';
  inputStatus: DataStatus | null; numerator: number | null; denominator: number | null;
  reason: string | null; notes: string[]; coverage: Coverage;
  /** For storage: energy in MWh beside power in MW. */
  secondary?: { value: number | null; unit: string };
  factor?: { id: string; value: number; unit: string; status: TransitionFactor['status'] };
  uncertainty?: { lower: number | null; upper: number | null; quantified: boolean; method: string; note: string; confidence: 'high' | 'medium' | 'low' | null };
}

export type Bound = [number, number];
export const UNCERTAINTY_METHOD = 'Worst-case interval arithmetic over the bounds stated by submitters (lower/upper, or ± stated %). Sums add bounds; shares take the extreme combinations (lowest numerator with highest other terms, and the reverse). No independence between errors is assumed, so intervals are conservative; a confirmed zero is exact; any contributing value without a stated uncertainty makes the interval "not quantified".';
/** Stated bounds of one observation: explicit bounds, else ± stated %, else an exact confirmed zero; otherwise unknown. */
export function boundOf(o: Observation): Bound | null {
  if (o.value == null) return null;
  if (o.lower != null && o.upper != null) return [o.lower, o.upper];
  if (o.uncertaintyPct != null) return [o.value * (1 - o.uncertaintyPct / 100), o.value * (1 + o.uncertaintyPct / 100)];
  if (o.value === 0) return [0, 0];
  return null;
}
function sumB(rows: Observation[]): Bound | null {
  let lo = 0, hi = 0;
  for (const o of rows) { const b = boundOf(o); if (!b) return null; lo += b[0]; hi += b[1]; }
  return [lo, hi];
}
const addB = (a: Bound | null, b: Bound | null): Bound | null => (a && b ? [a[0] + b[0], a[1] + b[1]] : null);

function weakest(list: DataStatus[]): DataStatus | null {
  return WEAKEST.find((s) => list.includes(s)) ?? null;
}
const r1 = (x: number) => Math.round(x * 10) / 10;
const sum = (xs: Observation[]) => xs.reduce((a, o) => a + (o.value ?? 0), 0);
const declOf = (o: Observation): CoverageDecl => o.coverage ?? 'complete';

/** Declared coverage of one metric over a set of technologies for one system. */
function declared(obs: Observation[], systemId: string, metric: string, techs: readonly string[]) {
  const rows = obs.filter((o) => o.systemId === systemId && o.metric === metric && techs.includes(o.technology));
  const sc: SystemCoverage = { systemId, level: 'complete', missing: [], partial: [], notApplicable: [], confirmedZero: [] };
  const dup = techs.filter((t) => rows.filter((o) => o.technology === t).length > 1);
  for (const t of techs) {
    const r = rows.find((o) => o.technology === t);
    if (!r) { sc.missing.push(`${t} (not declared)`); continue; }
    if (declOf(r) === 'not_applicable') { sc.notApplicable.push(t); continue; }
    if (r.value == null) { sc.missing.push(`${t} (unavailable)`); continue; }
    if (r.value === 0) sc.confirmedZero.push(t);
    if (declOf(r) === 'partial') sc.partial.push(t);
  }
  // A system that reported nothing at all is said so plainly, not as a list of every undeclared technology.
  if (!rows.length) sc.missing = [`no ${metric} data reported`];
  sc.level = sc.missing.length || dup.length ? 'missing' : sc.partial.length ? 'partial' : 'complete';
  return { sc, rows: rows.filter((o) => declOf(o) !== 'not_applicable' && o.value != null), duplicates: dup };
}

/**
 * Phase 6.5: do twelve published months make a COMPLETE year of generation? Twelve monthly datasets are not enough
 * on their own: every month must declare every generation technology for every electricity system (a value, a
 * confirmed zero, or "not applicable"). A system or utility that missed a month makes the national year incomplete,
 * even though each month was published. Returns the reasons (month, system, what is missing).
 */
export function twelveMonthCoverage(monthly: Observation[], year: string, systems: readonly string[]): { complete: boolean; reasons: string[] } {
  const reasons: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const period = `${year}-${String(m).padStart(2, '0')}`;
    const rows = monthly.filter((o) => o.period === period && o.metric === 'generation_mwh');
    for (const sys of systems) {
      const d = declared(rows, sys, 'generation_mwh', GENERATION_TECH);
      if (d.sc.level === 'missing') reasons.push(`${period} ${sys}: ${d.sc.missing.join(', ') || 'duplicate rows'}`);
    }
  }
  return { complete: reasons.length === 0, reasons };
}

function coverageOf(systems: SystemCoverage[], used: Observation[], issues: string[]): Coverage {
  const level = issues.length || systems.some((s) => s.level === 'missing') ? 'unavailable' : systems.some((s) => s.level === 'partial') ? 'partial' : 'complete';
  return { level, systems, issues, verified: used.length > 0 && used.every((o) => o.dataStatus === 'verified'), estimated: used.some((o) => ['estimated', 'projected', 'simulated'].includes(o.dataStatus)) };
}
const describeMissing = (systems: SystemCoverage[]) => systems.filter((s) => s.level === 'missing').map((s) => `${s.systemId}: ${s.missing.join(', ') || 'duplicate rows'}`).join('; ');

/** One technology's generation over the selected systems (dashboard, series, CSV). */
export interface MixEntry {
  technology: string; renewable: boolean;
  /** Sum of the values reported by the covered systems; null when none reported a value. */
  mwh: number | null;
  /** complete: every selected system declared it (value, confirmed zero or not applicable). partial: some systems
   *  reported a value and others did not, or a row is itself partial. unavailable: no value at all. */
  coverage: 'complete' | 'partial' | 'unavailable';
  /** total: a complete figure for the selection. reported_subtotal: a LOWER BOUND from the systems that reported. */
  basis: 'total' | 'reported_subtotal' | 'unavailable';
  reportingSystems: string[]; missingSystems: string[]; partialSystems: string[];
  inputStatus: DataStatus | null;
  reported: boolean;
}

/**
 * Generation by technology with the same coverage rules as the national indicators (C.4 MRV-02). Before, a
 * technology total summed whatever rows existed: in a year where one system reported nothing, the solar figure was
 * presented like a national total. Missing systems are now named, the figure is a reported subtotal (lower bound),
 * and a missing value is never treated as zero.
 */
export function generationMix(obs: Observation[], systemsIn: readonly string[], all?: readonly string[]): MixEntry[] {
  const systems = canonicalSystems(systemsIn, all);
  const gen = obs.filter((o) => o.metric === 'generation_mwh' && o.systemId != null && systems.includes(o.systemId));
  return (GENERATION_TECH as readonly string[]).map((t) => {
    const reporting: string[] = [], missing: string[] = [], partial: string[] = [];
    let total = 0, any = false, applicable = false;
    const used: Observation[] = [];
    for (const sid of systems) {
      const rows = gen.filter((o) => o.systemId === sid && o.technology === t);
      if (!gen.some((o) => o.systemId === sid)) { missing.push(sid); continue; } // the system reported no generation
      if (rows.length !== 1) { missing.push(sid); if (rows.length) applicable = true; continue; } // undeclared or duplicated
      const r = rows[0]!;
      if (declOf(r) === 'not_applicable') continue; // confirmed none for this system
      applicable = true;
      if (r.value == null) { missing.push(sid); continue; }
      total += r.value; any = true; reporting.push(sid); used.push(r);
      if (declOf(r) === 'partial') partial.push(sid);
    }
    const coverage = !any ? 'unavailable' : missing.length || partial.length ? 'partial' : 'complete';
    return {
      technology: t, renewable: (RENEWABLE_TECH as readonly string[]).includes(t),
      mwh: any ? Math.round(total) : null, coverage,
      basis: coverage === 'complete' ? 'total' : any ? 'reported_subtotal' : 'unavailable',
      reportingSystems: reporting, missingSystems: missing, partialSystems: partial,
      inputStatus: used.length ? weakest(used.map((o) => o.dataStatus).filter((x) => x !== 'unavailable')) : null,
      reported: applicable,
    } satisfies MixEntry;
  }).filter((m) => m.reported);
}

/**
 * Compute the indicators for ONE period over the given systems, using explicit coverage rules: a technology must be
 * declared for every selected system (a value, a confirmed zero, or "not applicable"); unavailable or undeclared
 * inputs make an indicator unavailable; partial inputs give a lower-bound total and no share. Rows for one period
 * only (callers derive annual figures from months with deriveAnnual()).
 */
/**
 * Electricity-system selection at the API boundary (C.4 MRV-01). A selection is a set: a repeated system would be
 * counted twice by every sum below (it was: GD-MAIN,GD-MAIN doubled both numerator and denominator). So repeats,
 * unknown or other-country systems and blank entries are refused, and the result is in the jurisdiction's own order,
 * so the same set always gives byte-identical output. An absent or empty parameter means every system.
 */
export function parseSystemSelection(raw: string | null | undefined, all: readonly string[]): { ok: true; systems: string[] } | { ok: false; error: string } {
  if (raw == null || raw === '') return { ok: true, systems: [...all] };
  const parts = raw.split(',').map((x) => x.trim());
  if (parts.some((x) => x === '')) return { ok: false, error: 'empty electricity system in the selection' };
  const seen = new Set<string>();
  for (const x of parts) {
    if (seen.has(x)) return { ok: false, error: `repeated electricity system: ${x}` };
    seen.add(x);
  }
  const unknown = parts.filter((x) => !all.includes(x));
  if (unknown.length) return { ok: false, error: `unknown electricity system for this jurisdiction: ${unknown.join(', ')}` };
  return { ok: true, systems: all.filter((x) => seen.has(x)) };
}

/** Defensive canonical form for the calculators: unique, in the jurisdiction's order when known, else sorted. */
export function canonicalSystems(systems: readonly string[], all?: readonly string[]): string[] {
  const set = new Set(systems);
  return all ? [...all.filter((x) => set.has(x)), ...[...set].filter((x) => !all.includes(x)).sort()] : [...set].sort();
}

export function computeIndicators(obs: Observation[], systemsIn: string[], opts: { allSystems?: string[] } = {}): IndicatorValue[] {
  // Every sum below iterates over `systems`; a repeated entry would double count (MRV-01), so it is a set here too.
  const systems = canonicalSystems(systemsIn, opts.allSystems);
  const out: IndicatorValue[] = [];
  const base = (indicator: string) => { const m = methodFor(indicator)!; return { indicator, name: m.name, unit: m.unit, method: `${m.indicator}@${m.version}` }; };
  const unavailable = (indicator: string, reason: string, coverage: Coverage, notes: string[] = []): IndicatorValue =>
    ({ ...base(indicator), value: null, status: coverage.level === 'partial' ? 'partial' : 'unavailable', inputStatus: null, numerator: null, denominator: null, reason, notes, coverage });
  const inSys = obs.filter((o) => o.systemId != null && systems.includes(o.systemId));
  const st = (rows: Observation[]) => weakest(rows.map((o) => o.dataStatus).filter((s) => s !== 'unavailable'));

  // ── generation family ──
  const genIssues: string[] = []; const genNotes: string[] = [];
  const gen = systems.map((s) => declared(inSys, s, 'generation_mwh', GENERATION_TECH));
  for (const g of gen) if (g.duplicates.length) genIssues.push(`duplicate reporting for ${g.sc.systemId}: ${g.duplicates.join(', ')} (for example by a utility and a developer); not summed`);
  if (inSys.some((o) => o.metric === 'generation_mwh' && o.technology === 'battery')) genNotes.push('Battery discharge reported and excluded (storage is not generation).');
  for (const g of gen) {
    const agg = inSys.filter((o) => o.systemId === g.sc.systemId && o.metric === 'generation_mwh' && o.technology === 'all' && o.value != null);
    if (agg.length > 1) genIssues.push(`more than one "all technologies" total for ${g.sc.systemId}`);
    else if (agg.length === 1 && g.sc.level !== 'missing') {
      const tot = agg[0]!.value!, parts = sum(g.rows);
      if (parts > tot * 1.01) genIssues.push(`per-technology generation for ${g.sc.systemId} (${r1(parts)} MWh) exceeds its reported total (${r1(tot)} MWh)`);
      else if (parts < tot * 0.99) { g.sc.level = 'partial'; g.sc.partial.push(`per-technology rows cover ${r1(parts)} of ${r1(tot)} MWh reported in total`); }
      else genNotes.push(`The "all technologies" total for ${g.sc.systemId} agrees with the per-technology rows (used only as a check).`);
    }
  }
  const genRows = gen.flatMap((g) => g.rows);
  const genCov = coverageOf(gen.map((g) => g.sc), genRows, genIssues);
  const re = sum(genRows.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology)));
  const fossil = sum(genRows.filter((o) => (FOSSIL_TECH as readonly string[]).includes(o.technology)));
  const genReason = genIssues[0] ?? (genCov.level === 'unavailable' ? `generation coverage incomplete — ${describeMissing(genCov.systems)}` : null);
  const partialReason = (c: Coverage) => `partial coverage (${c.systems.filter((s) => s.partial.length).map((s) => `${s.systemId}: ${s.partial.join(', ')}`).join('; ')}); a share is not calculated from partial data`;
  for (const [i, num] of [['re_generation_share', re], ['fossil_generation_share', fossil]] as const) {
    if (genReason) out.push(unavailable(i, genReason, genCov, genNotes));
    else if (genCov.level === 'partial') out.push(unavailable(i, partialReason(genCov), genCov, genNotes));
    else if (re + fossil <= 0) out.push(unavailable(i, 'total generation is zero', genCov, genNotes));
    else out.push({ ...base(i), value: r1((num / (re + fossil)) * 100), status: 'calculated', inputStatus: st(genRows), numerator: r1(num), denominator: r1(re + fossil), reason: null, notes: [...genNotes, 'Generation only: imports are excluded (see the renewable share of supply).'], coverage: genCov });
  }
  // Imports and exports, declared per system (not_applicable for an isolated system).
  // One row per system with technology "all"; an isolated system declares them "not applicable".
  const flow = (metric: string) => systems.map((s) => declared(inSys, s, metric, ['all']));
  const imp = flow('imports_mwh'), exp = flow('exports_mwh');
  const impCov = coverageOf([...genCov.systems, ...imp.map((x) => ({ ...x.sc, missing: x.sc.missing.map((m) => `imports ${m}`) }))], [...genRows, ...imp.flatMap((x) => x.rows)], genIssues);
  const impSum = sum(imp.flatMap((x) => x.rows));
  if (genReason || impCov.level === 'unavailable') out.push(unavailable('re_supply_share', genReason ?? `imports not declared or unavailable — ${describeMissing(impCov.systems)} (unavailable imports are never treated as zero)`, impCov, genNotes));
  else if (impCov.level === 'partial') out.push(unavailable('re_supply_share', partialReason(impCov), impCov, genNotes));
  else if (re + fossil + impSum <= 0) out.push(unavailable('re_supply_share', 'total supply is zero', impCov));
  else out.push({ ...base('re_supply_share'), value: r1((re / (re + fossil + impSum)) * 100), status: 'calculated', inputStatus: st([...genRows, ...imp.flatMap((x) => x.rows)]), numerator: r1(re), denominator: r1(re + fossil + impSum), reason: null,
    notes: [...genNotes, impSum > 0 ? `Imports of ${r1(impSum)} MWh counted as non-renewable (their renewable content is unknown).` : 'Imports declared as zero or not applicable.'], coverage: impCov });
  const supCov = coverageOf([...impCov.systems, ...exp.map((x) => ({ ...x.sc, missing: x.sc.missing.map((m) => `exports ${m}`) }))], [...genRows, ...imp.flatMap((x) => x.rows), ...exp.flatMap((x) => x.rows)], genIssues);
  const expSum = sum(exp.flatMap((x) => x.rows));
  if (supCov.level === 'unavailable') out.push(unavailable('electricity_supplied', genReason ?? `imports or exports not declared or unavailable — ${describeMissing(supCov.systems)}`, supCov, genNotes));
  else { const v = re + fossil + impSum - expSum; out.push({ ...base('electricity_supplied'), value: r1(v), status: supCov.level === 'partial' ? 'partial' : 'calculated', inputStatus: st([...genRows, ...imp.flatMap((x) => x.rows), ...exp.flatMap((x) => x.rows)]), numerator: r1(v), denominator: null, reason: null,
    notes: [...genNotes, ...(supCov.level !== 'partial' ? [] : exp.some((x) => x.sc.level === 'partial') ? ['Partial coverage: a part of the exports is not reported, so this total can be too high.'] : ['Partial coverage: this total is a lower bound.']), 'Electricity supplied, not measured customer demand.'], coverage: supCov }); }

  // ── capacity share (stock, MW AC) ──
  const cap = systems.map((s) => declared(inSys, s, 'capacity_mw_ac', GENERATION_TECH));
  const capIssues = cap.filter((c) => c.duplicates.length).map((c) => `duplicate capacity rows for ${c.sc.systemId}: ${c.duplicates.join(', ')}`);
  const capRows = cap.flatMap((c) => c.rows), capCov = coverageOf(cap.map((c) => c.sc), capRows, capIssues);
  const reCap = sum(capRows.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology))), allCap = sum(capRows);
  if (capCov.level === 'unavailable') out.push(unavailable('re_capacity_share', capIssues[0] ?? `capacity coverage incomplete — ${describeMissing(capCov.systems)}`, capCov));
  else if (capCov.level === 'partial') out.push(unavailable('re_capacity_share', partialReason(capCov), capCov));
  else if (allCap <= 0) out.push(unavailable('re_capacity_share', 'total capacity is zero', capCov));
  else out.push({ ...base('re_capacity_share'), value: r1((reCap / allCap) * 100), status: 'calculated', inputStatus: st(capRows), numerator: r1(reCap), denominator: r1(allCap), reason: null,
    notes: ['Operational capacity at the end of the period; the project pipeline is reported separately.', 'Not interchangeable with the generation share.'], coverage: capCov });

  // ── storage (stock) ──
  const sMw = systems.map((s) => declared(inSys, s, 'storage_mw', ['battery']));
  const sMwh = systems.map((s) => declared(inSys, s, 'storage_mwh', ['battery']));
  const sCov = coverageOf(sMw.map((x) => x.sc), sMw.flatMap((x) => x.rows), sMw.filter((x) => x.duplicates.length).map((x) => `duplicate storage rows for ${x.sc.systemId}`));
  if (sCov.level === 'unavailable') out.push(unavailable('storage_capacity', `storage not declared for every selected system — ${describeMissing(sCov.systems)}`, sCov));
  else out.push({ ...base('storage_capacity'), value: r1(sum(sMw.flatMap((x) => x.rows))), unit: 'MW', status: sCov.level === 'partial' ? 'partial' : 'calculated', inputStatus: st([...sMw, ...sMwh].flatMap((x) => x.rows)), numerator: null, denominator: null, reason: null,
    notes: ['Storage power and energy are reported separately and are not generation capacity.'], coverage: sCov,
    secondary: { value: sMwh.every((x) => x.sc.level !== 'missing') ? r1(sum(sMwh.flatMap((x) => x.rows))) : null, unit: 'MWh' } });

  // ── emissions (estimates, factor provenance attached) ──
  const factor = { id: DIESEL_FACTOR.id, value: DIESEL_FACTOR.value, unit: DIESEL_FACTOR.unit, status: DIESEL_FACTOR.status };
  const dieselSystems = gen.filter((g) => !g.sc.notApplicable.includes('diesel')).map((g) => g.sc.systemId);
  const fuel = systems.map((s) => dieselSystems.includes(s) ? declared(inSys, s, 'diesel_litres', ['diesel']) : { sc: { systemId: s, level: 'complete' as const, missing: [], partial: [], notApplicable: ['diesel'], confirmedZero: [] }, rows: [], duplicates: [] });
  const fuelCov = coverageOf(fuel.map((f) => ({ ...f.sc, missing: f.sc.missing.map((m) => `diesel fuel ${m}`) })), fuel.flatMap((f) => f.rows), []);
  const litres = sum(fuel.flatMap((f) => f.rows));
  const co2 = r1((litres * DIESEL_FACTOR.value) / 1000);
  const factorNote = `Estimate: litres × ${DIESEL_FACTOR.value} ${DIESEL_FACTOR.unit} (${DIESEL_FACTOR.id}, factor status: ${DIESEL_FACTOR.status}).`;
  if (fuelCov.level === 'unavailable') out.push(unavailable('diesel_generation_co2', `diesel consumption missing — ${describeMissing(fuelCov.systems)}`, fuelCov));
  else out.push({ ...base('diesel_generation_co2'), value: co2, status: fuelCov.level === 'partial' ? 'partial' : 'calculated', inputStatus: 'estimated', numerator: litres, denominator: null, reason: null, coverage: fuelCov, factor,
    notes: [factorNote, 'Diesel generation only: not total power-sector emissions and not an economy-wide inventory.'] });
  const otherFossil = genRows.filter((o) => o.technology !== 'diesel' && (FOSSIL_TECH as readonly string[]).includes(o.technology) && (o.value ?? 0) > 0);
  const psCov = coverageOf([...genCov.systems, ...fuelCov.systems], [...genRows, ...fuel.flatMap((f) => f.rows)], genIssues);
  if (genReason) out.push(unavailable('power_sector_co2', `fossil generation coverage unknown — ${genReason}`, psCov));
  else if (otherFossil.length) out.push(unavailable('power_sector_co2', `${[...new Set(otherFossil.map((o) => o.technology))].join(', ')} generation reported without fuel data or a factor: diesel-only emissions are not the power sector`, psCov));
  else if (psCov.level !== 'complete') out.push(unavailable('power_sector_co2', fuelCov.level === 'unavailable' ? `diesel consumption missing — ${describeMissing(fuelCov.systems)}` : partialReason(psCov), psCov));
  else out.push({ ...base('power_sector_co2'), value: co2, status: 'calculated', inputStatus: 'estimated', numerator: litres, denominator: null, reason: null, coverage: psCov, factor,
    notes: [factorNote, 'Every fossil technology generating in the period is covered (other fossil sources declared zero or not applicable).'] });

  // ── EV stock (national registry vs island rows; never both) ──
  const evAll = obs.filter((o) => o.metric === 'ev_stock');
  const national = evAll.filter((o) => o.systemId == null);
  const everySystem = !opts.allSystems || opts.allSystems.every((s) => systems.includes(s));
  const evNotes: string[] = [];
  const evPer = systems.map((s) => { const rows = evAll.filter((o) => o.systemId === s); const sc: SystemCoverage = { systemId: s, level: rows.length && rows.every((o) => o.value != null) ? 'complete' : 'missing', missing: rows.length ? rows.filter((o) => o.value == null).map((o) => `${o.technology} (unavailable)`) : ['ev_stock (not declared)'], partial: [], notApplicable: [], confirmedZero: rows.filter((o) => o.value === 0).map((o) => o.technology) }; return { sc, rows }; });
  const evDup = [...new Set(evAll.map((o) => `${o.systemId}|${o.technology}`))].filter((k) => evAll.filter((o) => `${o.systemId}|${o.technology}` === k).length > 1);
  if (evDup.length) out.push(unavailable('ev_stock', `duplicate vehicle rows (${evDup.join(', ')}); not summed`, coverageOf([], evAll, ['duplicate'])));
  else if (everySystem && national.length) {
    if (national.some((o) => o.value == null)) out.push(unavailable('ev_stock', 'the national registry total is unavailable', coverageOf([], national, ['national total unavailable'])));
    else {
      const islands = evPer.flatMap((x) => x.rows);
      if (islands.length) evNotes.push(`Island-level rows (${sum(islands)} vehicles) are not added to the national registry total (no double counting).`);
      out.push({ ...base('ev_stock'), value: sum(national), status: 'calculated', inputStatus: st(national), numerator: null, denominator: null, reason: null, notes: ['National registry total.', ...evNotes], coverage: coverageOf([], national, []) });
    }
  } else {
    const c = coverageOf(evPer.map((x) => x.sc), evPer.flatMap((x) => x.rows), []);
    if (c.level === 'unavailable') out.push(unavailable('ev_stock', national.length && !everySystem ? 'only a national registry total exists; it cannot be split by system' : `no vehicle-registry data for ${describeMissing(c.systems)}`, c));
    else out.push({ ...base('ev_stock'), value: sum(evPer.flatMap((x) => x.rows)), status: 'calculated', inputStatus: st(evPer.flatMap((x) => x.rows)), numerator: null, denominator: null, reason: null, notes: ['Sum of island-level registry rows for the selected systems.'], coverage: c });
  }
  // ── stated measurement uncertainty, propagated by worst-case interval arithmetic (Phase 6.2 §6) ──
  const gR = genRows.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology)), gF = genRows.filter((o) => (FOSSIL_TECH as readonly string[]).includes(o.technology));
  const iRows = imp.flatMap((x) => x.rows), eRows = exp.flatMap((x) => x.rows);
  const cR = capRows.filter((o) => (RENEWABLE_TECH as readonly string[]).includes(o.technology)), cF = capRows.filter((o) => (FOSSIL_TECH as readonly string[]).includes(o.technology));
  const ratio = (num: Bound | null, other: Bound | null): Bound | null => (num && other && num[0] + other[1] > 0 && num[1] + other[0] > 0 ? [num[0] / (num[0] + other[1]) * 100, num[1] / (num[1] + other[0]) * 100] : null);
  const evRows = national.length && (!opts.allSystems || opts.allSystems.every((s) => systems.includes(s))) ? national : evPer.flatMap((x) => x.rows);
  const unc: Record<string, Bound | null> = {
    re_generation_share: ratio(sumB(gR), sumB(gF)),
    fossil_generation_share: ratio(sumB(gF), sumB(gR)),
    re_supply_share: ratio(sumB(gR), addB(sumB(gF), sumB(iRows))),
    electricity_supplied: (() => { const a = addB(addB(sumB(gR), sumB(gF)), sumB(iRows)), e = sumB(eRows); return a && e ? [a[0] - e[1], a[1] - e[0]] as Bound : null; })(),
    re_capacity_share: ratio(sumB(cR), sumB(cF)),
    storage_capacity: sumB(sMw.flatMap((x) => x.rows)),
    diesel_generation_co2: (() => { const l = sumB(fuel.flatMap((f) => f.rows)); return l ? [l[0] * DIESEL_FACTOR.value / 1000, l[1] * DIESEL_FACTOR.value / 1000] as Bound : null; })(),
    ev_stock: sumB(evRows),
  };
  unc.power_sector_co2 = unc.diesel_generation_co2 ?? null;
  const confidences = (k: string) => (k.includes('capacity') ? capRows : k === 'storage_capacity' ? sMw.flatMap((x) => x.rows) : k === 'ev_stock' ? evRows : k.includes('co2') ? fuel.flatMap((f) => f.rows) : [...genRows, ...iRows, ...eRows]).filter((o) => o.value !== 0).map((o) => o.confidence ?? null); // a confirmed zero is exact: no confidence needed
  for (const i of out) {
    if (i.value == null) { i.uncertainty = { lower: null, upper: null, quantified: false, method: UNCERTAINTY_METHOD, note: 'No value, so no interval.', confidence: null }; continue; }
    const b = unc[i.indicator] ?? null;
    const cs = confidences(i.indicator);
    const confidence = cs.length && cs.every((c) => c) ? (cs.includes('low') ? 'low' : cs.includes('medium') ? 'medium' : 'high') : null;
    i.uncertainty = b ? { lower: r1(Math.min(b[0], i.value)), upper: r1(Math.max(b[1], i.value)), quantified: true, method: UNCERTAINTY_METHOD,
        note: i.factor ? 'Measurement uncertainty of fuel use only: the emission factor\'s own uncertainty is not quantified (factor unverified).' : 'Interval from the bounds stated by the submitters.', confidence }
      : { lower: null, upper: null, quantified: false, method: UNCERTAINTY_METHOD, note: 'Not quantified: at least one contributing value has no stated uncertainty. No interval is assumed.', confidence };
  }
  return out;
}

/**
 * Derive annual observations from monthly ones. Flow quantities are summed only when all twelve months are present
 * for the same system, metric and technology; stock quantities take the December (end-of-year) level and are never
 * summed. Anything less is unavailable for the year.
 */
export function deriveAnnual(monthly: Observation[], year: string): { rows: Observation[]; notes: string[] } {
  const r = derivePeriod(monthly, year, 12);
  return { rows: r.rows, notes: r.complete ? ['Annual figures derived from twelve monthly datasets (flows summed; stocks at December).'] : r.notes };
}

/**
 * Derive figures for January..`throughMonth` of `year` from monthly observations (year-to-date; 12 = full year).
 * Flows are summed only when every month in the range is present for the same system, metric and technology;
 * stocks take the level at `throughMonth` and are never summed. Anything less is unavailable — never interpolated.
 */
export function derivePeriod(monthly: Observation[], year: string, throughMonth: number): { rows: Observation[]; notes: string[]; complete: boolean } {
  const months = Array.from({ length: throughMonth }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const last = months.at(-1)!;
  const inYear = monthly.filter((o) => months.includes(o.period));
  const keys = [...new Set(inYear.map((o) => `${o.systemId ?? ''}|${o.metric}|${o.technology}`))];
  const rows: Observation[] = []; const incomplete: string[] = [];
  for (const k of keys) {
    const [sys, metric, technology] = k.split('|') as [string, string, string];
    const series = inYear.filter((o) => `${o.systemId ?? ''}|${o.metric}|${o.technology}` === k);
    const base = { systemId: sys || null, period: year, metric, technology };
    if (isFlow(metric)) {
      const byMonth = months.map((m) => series.filter((o) => o.period === m));
      if (byMonth.some((x) => x.length !== 1)) { incomplete.push(`${k} (${byMonth.filter((x) => x.length === 1).length}/${throughMonth} months)`); rows.push({ ...base, value: null, dataStatus: 'unavailable', coverage: 'complete' }); continue; }
      const xs = byMonth.map((x) => x[0]!);
      if (xs.every((o) => declOf(o) === 'not_applicable')) { rows.push({ ...base, value: null, dataStatus: 'reported', coverage: 'not_applicable' }); continue; }
      if (xs.some((o) => o.value == null && declOf(o) !== 'not_applicable')) { rows.push({ ...base, value: null, dataStatus: 'unavailable', coverage: 'complete' }); continue; }
      rows.push({ ...base, value: sum(xs), dataStatus: weakest(xs.filter((o) => o.value != null).map((o) => o.dataStatus)) ?? 'reported', coverage: xs.some((o) => declOf(o) === 'partial') ? 'partial' : 'complete' });
    } else {
      const end = series.filter((o) => o.period === last);
      if (end.length !== 1) { incomplete.push(`${k} (no ${last} level)`); rows.push({ ...base, value: null, dataStatus: 'unavailable', coverage: 'complete' }); continue; }
      rows.push({ ...end[0]!, period: year });
    }
  }
  const label = throughMonth === 12 ? 'Annual figures derived from months' : `Year-to-date figures (January–${last})`;
  return { rows, complete: incomplete.length === 0, notes: incomplete.length ? [`${label} are unavailable where months are missing: ${incomplete.slice(0, 6).join(', ')}${incomplete.length > 6 ? '…' : ''}.`] : [`${label}: flows summed over ${throughMonth} month(s); stocks at ${last}.`] };
}

/** Months between two YYYY-MM labels inclusive (max 120). */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = []; let [y, m] = from.split('-').map(Number) as [number, number];
  const [ty, tm] = to.split('-').map(Number) as [number, number];
  while ((y < ty || (y === ty && m <= tm)) && out.length < 120) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}

// ── Submission CSV validation ──
export interface ValidationIssue { line: number; message: string }
export type ParsedRows =
  | { kind: 'observations'; rows: Observation[] }
  | { kind: 'projects'; rows: { systemId: string; name: string; technology: string; segment: string; status: string; acMw: number | null; dcMwp: number | null; storageMw: number | null; storageMwh: number | null; commissionedYear: number | null; dataStatus: DataStatus;
    responsibleOrg: string | null; plannedCommissioning: string | null; milestones: { name: string; period: string; status: string }[] | null }[] }
  | { kind: 'policy'; rows: PolicyItem[] }
  | { kind: 'ndc'; rows: { ndcVersion: string; code: string; scope: string; description: string; conditionality: string; baselineYear: number | null; targetYear: number; indicator: string | null; targetValue: number | null; unit: string | null; responsibleAgency: string | null; implementationStatus: string; evidenceRef: string | null;
    baselineValue: number | null; targetDirection: 'increase' | 'decrease' | 'maintain' | null }[] };

const METRICS_FOR: Record<Exclude<DatasetKind, 'projects' | 'ndc' | 'policy'>, string[]> = {
  generation: ['generation_mwh', 'imports_mwh', 'exports_mwh', 'demand_mwh', 'diesel_litres'],
  capacity: ['capacity_mw_ac', 'capacity_mwp_dc', 'storage_mw', 'storage_mwh'],
  ev: ['ev_stock'],
};
export const CSV_HEADERS: Record<DatasetKind, string[]> = {
  generation: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note', 'coverage', 'lower', 'upper', 'uncertainty_pct', 'confidence', 'estimation_method', 'source_reliability', 'verification', 'missing_reason', 'coverage_pct'],
  capacity: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note', 'coverage', 'lower', 'upper', 'uncertainty_pct', 'confidence', 'estimation_method', 'source_reliability', 'verification', 'missing_reason', 'coverage_pct'],
  ev: ['system_id', 'period', 'metric', 'technology', 'value', 'data_status', 'note', 'coverage', 'lower', 'upper', 'uncertainty_pct', 'confidence', 'estimation_method', 'source_reliability', 'verification', 'missing_reason', 'coverage_pct'],
  projects: ['system_id', 'name', 'technology', 'segment', 'status', 'ac_mw', 'dc_mwp', 'storage_mw', 'storage_mwh', 'commissioned_year', 'data_status', 'responsible_org', 'planned_commissioning', 'milestones'],
  policy: ['record_type', 'ref', 'target_code', 'title', 'date', 'period', 'value', 'unit', 'status', 'responsible', 'evidence_ref', 'conditionality', 'policy_version', 'scenario', 'note'],
  ndc: ['ndc_version', 'code', 'scope', 'description', 'conditionality', 'baseline_year', 'target_year', 'indicator', 'target_value', 'unit', 'responsible_agency', 'implementation_status', 'evidence_ref', 'baseline_value', 'target_direction'],
};
/** Trailing columns that older files may omit (backwards compatible with Phase 6 templates). */
const OPTIONAL_TRAILING: Record<DatasetKind, number> = { generation: 10, capacity: 10, ev: 10, projects: 3, ndc: 2, policy: 0 };
export const SOURCE_RELIABILITY = ['metered', 'billing', 'survey', 'model', 'expert_judgement', 'unknown'] as const;
export const VERIFICATION = ['unverified', 'self_checked', 'third_party_verified'] as const;
export const PERIOD_RE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
export const granularityOf = (period: string): 'annual' | 'monthly' => (period.length === 4 ? 'annual' : 'monthly');
const TECH = [...GENERATION_TECH, 'battery', 'all', 'ev_bev', 'ev_phev'];

const numOrNull = (s: string | undefined): number | null | 'bad' => { const t = (s ?? '').trim(); if (t === '') return null; const n = decimal(t); return n != null && n >= 0 ? n : 'bad'; };

/** Parse and validate a submission. `period` is the dataset's period label (YYYY or YYYY-MM); rows must fall in it. */
export function validateSubmission(kind: DatasetKind, csv: string, ctx: { systems: string[]; period: string; synthetic?: boolean; targets?: { code: string; unit: string | null }[] }): { ok: boolean; issues: ValidationIssue[]; parsed: ParsedRows | null; rowCount: number; /** Rows without a data_status. */ blankStatus: number } {
  const issues: ValidationIssue[] = [];
  const want = CSV_HEADERS[kind], required = want.length - OPTIONAL_TRAILING[kind];
  let table: ReturnType<typeof readCsvTable>;
  try { table = readCsvTable(csv, { needed: required, names: true }); } catch (e) {
    if (!(e instanceof CsvParseError)) throw e;
    return { ok: false, issues: [{ line: e.line, message: e.message }], parsed: null, rowCount: 0, blankStatus: 0 };
  }
  if (!table.rows.length) return { ok: false, issues: [{ line: 1, message: 'the file needs a header row and at least one data row' }], parsed: null, rowCount: 0, blankStatus: 0 };
  const header = table.header.map((h) => h.trim().toLowerCase());
  if (header.length < required || want.slice(0, Math.max(required, Math.min(header.length, want.length))).some((h, i) => header[i] !== h))
    return { ok: false, issues: [{ line: 1, message: `header must be: ${want.join(',')} (the last ${OPTIONAL_TRAILING[kind] || 'no'} column(s) optional)` }], parsed: null, rowCount: 0, blankStatus: 0 };
  if (!PERIOD_RE.test(ctx.period)) return { ok: false, issues: [{ line: 1, message: `period ${ctx.period} must be YYYY or YYYY-MM with a month from 01 to 12` }], parsed: null, rowCount: 0, blankStatus: 0 };
  // A row that cannot be read is said once, with its line; the checks below look at the others.
  for (const x of table.rows) if (x.problem) issues.push({ line: x.line, message: x.problem });
  const body = table.rows.filter((x) => !x.problem).map(({ line, cells }) => ({ line, get: (k: string) => (cells[want.indexOf(k)] ?? '').trim() }));
  const blankStatus = header.includes('data_status') ? body.filter((x) => x.get('data_status') === '').length : 0;
  if (table.rows.length > 5000) issues.push({ line: 1, message: 'at most 5,000 rows per submission' });
  const status = (l: number, v: string): DataStatus | null => {
    if (!(DATA_STATUSES as readonly string[]).includes(v)) { issues.push({ line: l, message: `data_status must be one of ${DATA_STATUSES.join(', ')}` }); return null; }
    // Provenance must be consistent: a dataset declared real cannot carry simulated rows (the database refuses it too).
    if (v === 'simulated' && ctx.synthetic === false) issues.push({ line: l, message: 'a dataset that is not marked synthetic cannot contain simulated rows' });
    return v as DataStatus;
  };

  if (kind === 'generation' || kind === 'capacity' || kind === 'ev') {
    const rows: Observation[] = [];
    const seen = new Set<string>();
    for (const r of body) {
      const sys = r.get('system_id'), period = r.get('period'), metric = r.get('metric'), tech = r.get('technology');
      const cov = (r.get('coverage') || 'complete') as CoverageDecl;
      // A national (jurisdiction-wide) row has an empty system_id: allowed only for the vehicle registry.
      if (!(sys === '' && metric === 'ev_stock') && !ctx.systems.includes(sys)) issues.push({ line: r.line, message: `unknown electricity system ${sys || '(empty)'} for this jurisdiction${metric === 'ev_stock' ? '' : ' (only ev_stock may be national, with an empty system_id)'}` });
      // Exactly the dataset's period: monthly rows go in a monthly dataset, so annual and monthly data never mix.
      if (period !== ctx.period) issues.push({ line: r.line, message: `period ${period || '(empty)'} must equal the dataset period ${ctx.period} (${granularityOf(ctx.period)} dataset)` });
      if (!METRICS_FOR[kind].includes(metric)) issues.push({ line: r.line, message: `metric ${metric || '(empty)'} is not allowed in a ${kind} dataset (${METRICS_FOR[kind].join(', ')})` });
      if (!TECH.includes(tech)) issues.push({ line: r.line, message: `unknown technology ${tech || '(empty)'}` });
      if (!(COVERAGES as readonly string[]).includes(cov)) issues.push({ line: r.line, message: `coverage must be one of ${COVERAGES.join(', ')} (or empty for complete)` });
      if (metric === 'storage_mw' || metric === 'storage_mwh') { if (tech !== 'battery') issues.push({ line: r.line, message: 'storage rows use technology battery' }); }
      else if (kind === 'capacity' && tech === 'battery') issues.push({ line: r.line, message: 'battery capacity is reported as storage_mw / storage_mwh, not generation capacity' });
      if ((metric === 'imports_mwh' || metric === 'exports_mwh') && tech !== 'all') issues.push({ line: r.line, message: `${metric} rows use technology all (one per system)` });
      if (metric === 'diesel_litres' && tech !== 'diesel') issues.push({ line: r.line, message: 'diesel_litres rows use technology diesel' });
      if (metric === 'ev_stock' && !['ev_bev', 'ev_phev'].includes(tech)) issues.push({ line: r.line, message: 'ev_stock rows use technology ev_bev or ev_phev' });
      const v = numOrNull(r.get('value'));
      const st = status(r.line, r.get('data_status'));
      if (v === 'bad') issues.push({ line: r.line, message: 'value must be a non-negative number or empty (unavailable)' });
      if (cov === 'not_applicable') { if (v !== null) issues.push({ line: r.line, message: 'a "not applicable" declaration has an empty value (0 is a confirmed zero, not absence)' }); }
      else {
        if (v === null && st && st !== 'unavailable') issues.push({ line: r.line, message: 'an empty value must have data_status unavailable (missing is never zero)' });
        if (v !== null && v !== 'bad' && st === 'unavailable') issues.push({ line: r.line, message: 'data_status unavailable needs an empty value' });
      }
      if (metric === 'ev_stock' && typeof v === 'number' && !Number.isInteger(v)) issues.push({ line: r.line, message: 'a vehicle count is a whole number' });
      const key = `${sys}|${period}|${metric}|${tech}`;
      if (seen.has(key)) issues.push({ line: r.line, message: `duplicate row for ${sys || 'national'} ${period} ${metric} ${tech}` }); seen.add(key);
      // Stated uncertainty and data-quality fields (all optional; never generated by Tropos).
      const lo = numOrNull(r.get('lower')), hi = numOrNull(r.get('upper')), pct = numOrNull(r.get('uncertainty_pct')), cpct = numOrNull(r.get('coverage_pct'));
      const conf = r.get('confidence'), rel = r.get('source_reliability'), ver = r.get('verification'), why = r.get('missing_reason');
      if ([lo, hi, pct, cpct].includes('bad')) issues.push({ line: r.line, message: 'lower, upper, uncertainty_pct and coverage_pct must be non-negative numbers or empty' });
      if ((lo === null) !== (hi === null)) issues.push({ line: r.line, message: 'give both lower and upper bounds, or neither' });
      if (typeof lo === 'number' && typeof hi === 'number' && (typeof v !== 'number' || lo > v || v > hi)) issues.push({ line: r.line, message: 'bounds need a value with lower ≤ value ≤ upper' });
      if (typeof pct === 'number' && (typeof v !== 'number' || pct > 100)) issues.push({ line: r.line, message: 'uncertainty_pct needs a value and must be at most 100' });
      if (typeof pct === 'number' && typeof lo === 'number') issues.push({ line: r.line, message: 'give bounds or uncertainty_pct, not both' });
      if (conf && !['high', 'medium', 'low'].includes(conf)) issues.push({ line: r.line, message: 'confidence must be high, medium or low' });
      if (rel && !(SOURCE_RELIABILITY as readonly string[]).includes(rel)) issues.push({ line: r.line, message: `source_reliability must be one of ${SOURCE_RELIABILITY.join(', ')}` });
      if (ver && !(VERIFICATION as readonly string[]).includes(ver)) issues.push({ line: r.line, message: `verification must be one of ${VERIFICATION.join(', ')}` });
      if (why && (v !== null || cov === 'not_applicable')) issues.push({ line: r.line, message: 'missing_reason is for an unavailable value only' });
      if (typeof cpct === 'number' && (cov !== 'partial' || cpct <= 0 || cpct >= 100)) issues.push({ line: r.line, message: 'coverage_pct is for a partial row only, between 0 and 100 (exclusive)' });
      if (r.get('estimation_method').length > 300) issues.push({ line: r.line, message: 'estimation_method is at most 300 characters' });
      if (st && v !== 'bad') rows.push({ systemId: sys || null, period, metric, technology: tech, value: v, dataStatus: st, coverage: cov,
        lower: typeof lo === 'number' ? lo : null, upper: typeof hi === 'number' ? hi : null, uncertaintyPct: typeof pct === 'number' ? pct : null,
        confidence: (conf || null) as Observation['confidence'], estimationMethod: r.get('estimation_method') || null, sourceReliability: rel || null, verification: ver || null,
        missingReason: why || null, coveragePct: typeof cpct === 'number' ? cpct : null, note: r.get('note') || null });
    }
    return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'observations', rows }, rowCount: table.rows.length, blankStatus };
  }
  if (kind === 'projects') {
    const rows: Extract<ParsedRows, { kind: 'projects' }>['rows'] = [];
    for (const r of body) {
      const sys = r.get('system_id'), seg = r.get('segment'), stt = r.get('status'), tech = r.get('technology');
      if (!ctx.systems.includes(sys)) issues.push({ line: r.line, message: `unknown electricity system ${sys || '(empty)'}` });
      if (!r.get('name')) issues.push({ line: r.line, message: 'name is required' });
      if (!['residential_distributed', 'commercial_industrial', 'utility_scale'].includes(seg)) issues.push({ line: r.line, message: 'segment must be residential_distributed, commercial_industrial or utility_scale' });
      if (!(PROJECT_STAGES as readonly string[]).includes(stt) || stt === 'planned') issues.push({ line: r.line, message: `status must be one of ${PROJECT_STAGES.filter((x) => x !== 'planned').join(', ')}` });
      if (![...GENERATION_TECH, 'battery'].includes(tech)) issues.push({ line: r.line, message: `unknown technology ${tech || '(empty)'}` });
      const n = { ac: numOrNull(r.get('ac_mw')), dc: numOrNull(r.get('dc_mwp')), sMw: numOrNull(r.get('storage_mw')), sMwh: numOrNull(r.get('storage_mwh')), yr: numOrNull(r.get('commissioned_year')) };
      if (Object.values(n).includes('bad')) issues.push({ line: r.line, message: 'capacities and year must be non-negative numbers or empty' });
      if (tech === 'battery' && (n.sMw == null || n.sMwh == null)) issues.push({ line: r.line, message: 'a battery project needs both storage_mw and storage_mwh' });
      if (tech !== 'battery' && n.ac == null) issues.push({ line: r.line, message: 'a generation project needs ac_mw (AC capacity)' });
      const installed = ['commissioned', 'operational', 'decommissioned'].includes(stt);
      if ((stt === 'operational' || stt === 'commissioned') && n.yr == null) issues.push({ line: r.line, message: 'a commissioned or operational project needs commissioned_year' });
      if (!installed && n.yr != null) issues.push({ line: r.line, message: 'commissioned_year is only for commissioned, operational or decommissioned projects (pipeline is kept separate)' });
      const pc = r.get('planned_commissioning');
      if (pc && (!PERIOD_RE.test(pc) || installed)) issues.push({ line: r.line, message: 'planned_commissioning (YYYY or YYYY-MM) is for pipeline projects only' });
      const ms = r.get('milestones') ? r.get('milestones').split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const [name, period, status] = x.split('@').map((y) => y.trim()); return { name: name ?? '', period: period ?? '', status: status ?? '' }; }) : null;
      if (ms && ms.some((m) => !m.name || !PERIOD_RE.test(m.period) || !['completed', 'scheduled', 'delayed'].includes(m.status))) issues.push({ line: r.line, message: 'milestones are "name@YYYY-MM@completed|scheduled|delayed" separated by ";"' });
      const st = status(r.line, r.get('data_status'));
      if (st && !Object.values(n).includes('bad')) rows.push({ systemId: sys, name: r.get('name'), technology: tech, segment: seg, status: stt, acMw: n.ac as number | null, dcMwp: n.dc as number | null, storageMw: n.sMw as number | null, storageMwh: n.sMwh as number | null, commissionedYear: n.yr as number | null, dataStatus: st,
        responsibleOrg: r.get('responsible_org') || null, plannedCommissioning: pc || null, milestones: ms });
    }
    return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'projects', rows }, rowCount: table.rows.length, blankStatus };
  }
  if (kind === 'policy') {
    const rows: PolicyItem[] = []; const refs = new Set<string>();
    for (const r of body) {
      const t = r.get('record_type'), ref = r.get('ref'), code = r.get('target_code'), per = r.get('period'), date = r.get('date'), val = numOrNull(r.get('value')), unit = r.get('unit'), stt = r.get('status');
      if (!POLICY_STATUS[t]) { issues.push({ line: r.line, message: `record_type must be one of ${Object.keys(POLICY_STATUS).join(', ')}` }); continue; }
      if (!ref) issues.push({ line: r.line, message: 'ref is required' });
      if (refs.has(`${t}|${ref}`)) issues.push({ line: r.line, message: `duplicate ${t} ref ${ref}` }); refs.add(`${t}|${ref}`);
      if (r.get('title').length < 3) issues.push({ line: r.line, message: 'title is required' });
      if (!POLICY_STATUS[t]!.includes(stt)) issues.push({ line: r.line, message: `a ${t} status must be ${POLICY_STATUS[t]!.join(', ')} (declared by the institution, not calculated)` });
      if (val === 'bad') issues.push({ line: r.line, message: 'value must be a non-negative number or empty' });
      if (per && !PERIOD_RE.test(per)) issues.push({ line: r.line, message: 'period must be YYYY or YYYY-MM' });
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) issues.push({ line: r.line, message: 'date must be YYYY-MM-DD' });
      if (['milestone', 'projection', 'contribution'].includes(t) && !code) issues.push({ line: r.line, message: `a ${t} names the NDC target_code it relates to` });
      if (['milestone', 'projection'].includes(t) && (!per || val === null)) issues.push({ line: r.line, message: `a ${t} needs a period and a value` });
      if (t === 'projection' && !r.get('scenario')) issues.push({ line: r.line, message: 'a projection names its scenario (projections are never observations)' });
      if (t === 'deadline' && !date) issues.push({ line: r.line, message: 'a deadline needs a date' });
      if (t === 'policy' && !r.get('policy_version')) issues.push({ line: r.line, message: 'a policy needs policy_version' });
      const cond = r.get('conditionality');
      if (cond && !['conditional', 'unconditional'].includes(cond)) issues.push({ line: r.line, message: 'conditionality must be conditional or unconditional' });
      // Milestones and projections are compared with their target: the unit must be the target's (checked against the
      // published NDC when given). Contributions and actions carry their own units (e.g. MW of a project).
      if (code && ctx.targets && ['milestone', 'projection'].includes(t)) {
        const tg = ctx.targets.find((x) => x.code === code);
        if (!tg) issues.push({ line: r.line, message: `target_code ${code} is not in the published NDC tracker` });
        else if (val !== null && unit !== (tg.unit ?? '')) issues.push({ line: r.line, message: `unit "${unit || '(empty)'}" is not comparable with target ${code} (${tg.unit ?? 'no unit'})` });
        else if (tg.unit === '%' && typeof val === 'number' && val > 100) issues.push({ line: r.line, message: 'a percentage cannot exceed 100' });
      }
      if (code && ctx.targets && !['milestone', 'projection'].includes(t) && !ctx.targets.some((x) => x.code === code)) issues.push({ line: r.line, message: `target_code ${code} is not in the published NDC tracker` });
      rows.push({ recordType: t, ref, targetCode: code || null, title: r.get('title'), date: date || null, period: per || null, value: typeof val === 'number' ? val : null, unit: unit || null, status: stt,
        responsible: r.get('responsible') || null, evidenceRef: r.get('evidence_ref') || null, conditionality: cond || null, policyVersion: r.get('policy_version') || null, scenario: r.get('scenario') || null, note: r.get('note') || null });
    }
    return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'policy', rows }, rowCount: table.rows.length, blankStatus };
  }
  const rows: Extract<ParsedRows, { kind: 'ndc' }>['rows'] = [];
  const codes = new Set<string>();
  const year = (l: number, label: string, v: number | null | 'bad') => { if (typeof v === 'number' && (!Number.isInteger(v) || v < 1990 || v > 2100)) issues.push({ line: l, message: `${label} must be a whole year between 1990 and 2100` }); };
  for (const r of body) {
    const scope = r.get('scope'), cond = r.get('conditionality'), impl = r.get('implementation_status'), ind = r.get('indicator'), unit = r.get('unit'), dir = r.get('target_direction');
    const by = numOrNull(r.get('baseline_year')), ty = numOrNull(r.get('target_year')), tv = numOrNull(r.get('target_value')), bv = numOrNull(r.get('baseline_value'));
    if (!r.get('ndc_version') || !r.get('code') || !r.get('description')) issues.push({ line: r.line, message: 'ndc_version, code and description are required' });
    const codeKey = `${r.get('ndc_version')}|${r.get('code')}`;
    if (r.get('code') && codes.has(codeKey)) issues.push({ line: r.line, message: `duplicate target code ${r.get('code')} for NDC version ${r.get('ndc_version')}` }); codes.add(codeKey);
    if (!['energy_sector', 'electricity', 'transport', 'economy_wide', 'other_sector'].includes(scope)) issues.push({ line: r.line, message: 'scope must be energy_sector, electricity, transport, economy_wide or other_sector' });
    if (!['conditional', 'unconditional'].includes(cond)) issues.push({ line: r.line, message: 'conditionality must be conditional or unconditional' });
    if (!['not_started', 'in_progress', 'achieved', 'off_track', 'unknown'].includes(impl)) issues.push({ line: r.line, message: 'implementation_status must be not_started, in_progress, achieved, off_track or unknown' });
    if (ty === null || ty === 'bad') issues.push({ line: r.line, message: 'target_year is required' });
    if (by === 'bad' || tv === 'bad' || bv === 'bad') issues.push({ line: r.line, message: 'baseline_year, baseline_value and target_value must be non-negative numbers or empty' });
    year(r.line, 'baseline_year', by); year(r.line, 'target_year', ty);
    if (typeof by === 'number' && typeof ty === 'number' && by >= ty) issues.push({ line: r.line, message: 'baseline_year must be before target_year' });
    if (bv !== null && by === null) issues.push({ line: r.line, message: 'a baseline_value needs its baseline_year' });
    if (dir && !['increase', 'decrease', 'maintain'].includes(dir)) issues.push({ line: r.line, message: 'target_direction must be increase, decrease or maintain' });
    if (unit === '%') for (const [k, v] of [['target_value', tv], ['baseline_value', bv]] as const) if (typeof v === 'number' && v > 100) issues.push({ line: r.line, message: `${k} is a percentage and cannot exceed 100` });
    if (ind) {
      const m = methodFor(ind);
      if (!m) issues.push({ line: r.line, message: `indicator ${ind} is not a current indicator in the methodology register` });
      else {
        // The target must be comparable with the indicator it is tracked against.
        if (unit !== m.unit) issues.push({ line: r.line, message: `unit "${unit || '(empty)'}" is not comparable with ${ind}, measured in ${m.unit}` });
        if (!dir) issues.push({ line: r.line, message: 'a target linked to an indicator needs target_direction (increase, decrease or maintain)' });
        if (tv === null) issues.push({ line: r.line, message: 'a target linked to an indicator needs target_value' });
        if (ind === 'ev_stock' && scope !== 'transport') issues.push({ line: r.line, message: 'ev_stock tracks a transport target (scope transport)' });
        if (ind !== 'ev_stock' && !['electricity', 'energy_sector'].includes(scope)) issues.push({ line: r.line, message: `${ind} tracks an electricity or energy-sector target` });
      }
    }
    if (ind && scope === 'economy_wide') issues.push({ line: r.line, message: 'an economy-wide target cannot be linked to an energy indicator (energy progress is not economy-wide progress)' });
    if (typeof ty === 'number' && by !== 'bad' && tv !== 'bad' && bv !== 'bad') rows.push({ ndcVersion: r.get('ndc_version'), code: r.get('code'), scope, description: r.get('description'), conditionality: cond, baselineYear: by, targetYear: ty, indicator: ind || null,
      targetValue: tv, unit: unit || null, responsibleAgency: r.get('responsible_agency') || null, implementationStatus: impl, evidenceRef: r.get('evidence_ref') || null,
      baselineValue: bv, targetDirection: (dir || null) as 'increase' | 'decrease' | 'maintain' | null });
  }
  return { ok: issues.length === 0, issues, parsed: issues.length ? null : { kind: 'ndc', rows }, rowCount: table.rows.length, blankStatus };
}

/** Progress of an NDC target against a comparable indicator. Never declares a target achieved. */
export function ndcProgress(t: { baselineYear: number | null; baselineValue: number | null; targetValue: number | null; targetDirection: string | null },
  latest: { value: number | null; period: string } | null, baselineObserved: { value: number | null; period: string } | null) {
  // C.4.2 (matrix M20): an observed baseline is computed with the same method and boundary as the latest value. A
  // baseline taken from the NDC text may use another definition (for example a share including imports, or capacity
  // instead of generation); Tropos cannot check that, so it says so rather than implying like-for-like progress.
  const baseline = baselineObserved?.value != null ? { value: baselineObserved.value, source: 'observed' as const, period: baselineObserved.period, compatibility: 'same_method_and_boundary' as const, note: null }
    : t.baselineValue != null ? { value: t.baselineValue, source: 'declared_in_ndc' as const, period: t.baselineYear == null ? null : String(t.baselineYear), compatibility: 'definition_unconfirmed' as const,
        note: 'Baseline as declared in the NDC. Its definition and boundary have not been confirmed to match this indicator; progress against it is indicative.' } : null;
  if (!latest || latest.value == null || t.targetValue == null) return { baseline, latest, gap: null, progressPct: null };
  const gap = Math.round((t.targetValue - latest.value) * 10) / 10;
  const span = baseline ? t.targetValue - baseline.value : 0;
  const progressPct = baseline && span !== 0 && t.targetDirection !== 'maintain' ? Math.round(((latest.value - baseline.value) / span) * 1000) / 10 : null;
  return { baseline, latest, gap, progressPct };
}

// ── Regional comparability (C.4 MRV-03) ──
export type ComparabilityAssessment = 'comparable' | 'comparable_with_caveats' | 'incomparable' | 'insufficient_information';
export interface RegionalEntry {
  jurisdiction: string;
  synthetic: boolean;
  /** How the period was built: 'annual dataset', 'monthly dataset', or 'N monthly datasets' (derived). */
  periodBasis: string;
  /** For indicators that rest on another kind of file than generation (capacity, vehicles): how that kind was published. */
  basisOf?: Record<string, string>;
  registerVersions: string[];
  indicators: Record<string, { value: number | null; unit: string; coverage: string; method: string; inputStatus: string | null } | undefined>;
}
export interface IndicatorComparability { comparable: boolean; assessment: ComparabilityAssessment; usable: number; jurisdictions: string[]; reasons: string[]; caveats: string[] }

/**
 * Per-indicator comparability across jurisdictions. Before C.4 the regional view was "comparable" whenever no two
 * methodology versions differed, even with ONE country whose value was unavailable. Now:
 *  - only countries with a value on complete coverage are usable; fewer than two is insufficient information, which
 *    is not the same as incomparable;
 *  - among usable countries, a different indicator method version, methodology register, unit or period
 *    construction (annual dataset vs months), or synthetic mixed with submitted data, makes it incomparable;
 *  - differing input provenance (measured vs estimated, etc.) is a caveat, not a refusal.
 * Boundaries are each country's own declared systems and are never adjusted; that is stated, not assessed.
 */
/** `ended`: the period is over. What was published for one that is not over is a part or a projection, and is never compared. */
export function assessComparability(entries: RegionalEntry[], indicators: readonly string[], ended = true): { comparable: boolean; assessment: ComparabilityAssessment; indicators: Record<string, IndicatorComparability>; issues: string[] } {
  const per: Record<string, IndicatorComparability> = {};
  const issues: string[] = [];
  for (const k of indicators) {
    const usable = entries.filter((e) => { const i = e.indicators[k]; return i && i.value != null && i.coverage === 'complete'; });
    const without = entries.filter((e) => !usable.includes(e)).map((e) => e.jurisdiction);
    const reasons: string[] = [], caveats: string[] = [];
    const distinct = (f: (e: RegionalEntry) => string) => new Set(usable.map(f)).size > 1;
    let assessment: ComparabilityAssessment;
    if (usable.length < 2) {
      assessment = 'insufficient_information';
      reasons.push(`${usable.length} of ${entries.length} included countr${entries.length === 1 ? 'y has' : 'ies have'} a usable value; at least two are needed${without.length ? ` (no usable value: ${without.join(', ')})` : ''}.`);
    } else {
      if (!ended) reasons.push('The period has not ended.');
      if (distinct((e) => e.indicators[k]!.method)) reasons.push('Indicator method versions differ.');
      if (distinct((e) => e.indicators[k]!.unit)) reasons.push('Units differ.');
      if (distinct((e) => [...e.registerVersions].sort().join('|'))) reasons.push('Methodology registers differ.');
      if (distinct((e) => (e.basisOf?.[k] ?? e.periodBasis).replace(/^\d+ /, ''))) reasons.push('Periods are built differently (an annual dataset in one country, monthly datasets in another).');
      if (distinct((e) => String(e.synthetic))) reasons.push('Synthetic and submitted data are mixed.');
      if (distinct((e) => e.indicators[k]!.inputStatus ?? 'unknown')) caveats.push('Input provenance differs (for example measured in one country, estimated in another).');
      if (without.length) caveats.push(`Not available for ${without.join(', ')}.`);
      assessment = reasons.length ? 'incomparable' : caveats.length ? 'comparable_with_caveats' : 'comparable';
    }
    per[k] = { comparable: assessment === 'comparable' || assessment === 'comparable_with_caveats', assessment, usable: usable.length, jurisdictions: usable.map((e) => e.jurisdiction), reasons, caveats };
    for (const r of reasons) issues.push(`${k}: ${r}`);
  }
  const all = Object.values(per);
  const assessment: ComparabilityAssessment = !all.length || all.every((x) => x.assessment === 'insufficient_information') ? 'insufficient_information'
    : all.some((x) => x.assessment === 'incomparable') ? 'incomparable'
    : all.some((x) => x.assessment === 'insufficient_information') ? 'insufficient_information'
    : all.some((x) => x.assessment === 'comparable_with_caveats') ? 'comparable_with_caveats' : 'comparable';
  return { comparable: assessment === 'comparable' || assessment === 'comparable_with_caveats', assessment, indicators: per, issues };
}
