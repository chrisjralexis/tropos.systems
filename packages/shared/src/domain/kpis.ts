// Energy performance indicators: methodology registry + pure calculations.
//
// Every indicator Tropos shows has an entry here: unit, formula, calculation period and the
// provenance class of its result. Results never upgrade provenance: anything that depends on an
// estimate is "estimated"; anything that cannot be computed from the available data is null with a
// reason ("unavailable"), never a default.

// 'simulated' (DATA-01, Phase C.2.2C): produced by a simulator or demo seed. Weaker than every real class, so any
// indicator that depends on a simulated input is labelled simulated, never measured.
export type Provenance = 'measured' | 'reported' | 'calculated' | 'estimated' | 'simulated' | 'unavailable';
import { estimatedSavingsMinor, selfConsumption } from './energy';
import { localHour } from './periods';

export interface KpiMethod { id: string; name: string; unit: string; formula: string; period: string; provenance: Exclude<Provenance, 'unavailable'>; requires: string; standard?: string }

export const KPI_METHODS: readonly KpiMethod[] = [
  { id: 'generation', name: 'Generation', unit: 'kWh', formula: 'Σ generation over complete 15-min intervals', period: 'reporting period', provenance: 'measured', requires: 'inverter or meter energy' },
  { id: 'specific_yield', name: 'Specific yield', unit: 'kWh/kWp', formula: 'generation ÷ DC capacity', period: 'reporting period', provenance: 'calculated', requires: 'generation, DC capacity', standard: 'IEC 61724-1 (final yield Yf)' },
  { id: 'performance_ratio', name: 'Performance ratio', unit: '%', formula: 'Yf ÷ (POA irradiation ÷ 1 kW/m²)', period: 'reporting period', provenance: 'calculated', requires: 'MEASURED plane-of-array irradiation for every interval', standard: 'IEC 61724-1' },
  { id: 'expected_generation', name: 'Expected generation', unit: 'kWh', formula: 'DC capacity × reference daily yield × days with data', period: 'reporting period', provenance: 'estimated', requires: 'reference yield (site setting)' },
  { id: 'performance_deviation', name: 'Performance deviation', unit: '%', formula: '(generation − expected) ÷ expected', period: 'reporting period', provenance: 'estimated', requires: 'expected generation' },
  { id: 'generation_losses', name: 'Estimated generation losses', unit: 'kWh', formula: 'max(0, expected − generation)', period: 'reporting period', provenance: 'estimated', requires: 'expected generation' },
  { id: 'plant_availability', name: 'Plant availability (data-based)', unit: '%', formula: 'daylight intervals with generation > 0 ÷ daylight intervals with data (06:00–18:00 local)', period: 'reporting period', provenance: 'calculated', requires: 'interval generation; irradiance-based availability needs a sensor', standard: 'simplified; IEC 61724-1 uses an irradiance threshold' },
  { id: 'inverter_availability', name: 'Inverter availability', unit: '%', formula: '1 − (Σ inverter fault hours in daylight ÷ (inverters × daylight hours)); alarms of one inverter that overlap count once', period: 'reporting period', provenance: 'calculated', requires: 'a source that reports inverter alarms, with raise and clear times' },
  { id: 'grid_import', name: 'Grid import', unit: 'kWh', formula: 'Σ import', period: 'reporting period', provenance: 'measured', requires: 'utility-side meter' },
  { id: 'grid_export', name: 'Grid export', unit: 'kWh', formula: 'Σ export', period: 'reporting period', provenance: 'measured', requires: 'utility-side meter' },
  { id: 'self_consumption', name: 'Self-consumption', unit: '%', formula: '(generation − export) ÷ generation', period: 'reporting period', provenance: 'calculated', requires: 'generation, export' },
  { id: 'peak_demand', name: 'Peak demand (15-min average)', unit: 'kW', formula: 'max over intervals of consumption kWh × 4', period: 'reporting period', provenance: 'calculated', requires: 'interval consumption' },
  { id: 'battery_round_trip', name: 'Battery round-trip efficiency', unit: '%', formula: 'discharge ÷ charge (period long enough that SoC change is negligible)', period: 'reporting period', provenance: 'calculated', requires: 'battery charge and discharge energy' },
  { id: 'battery_cycles', name: 'Battery equivalent full cycles', unit: 'cycles', formula: 'discharge ÷ usable capacity', period: 'reporting period', provenance: 'calculated', requires: 'discharge energy, battery capacity' },
  { id: 'estimated_savings', name: 'Estimated energy savings', unit: 'currency', formula: 'self-consumed kWh × import tariff + export kWh × export credit', period: 'reporting period', provenance: 'estimated', requires: 'site tariffs (configured per site; placeholders until confirmed)' },
  { id: 'avoided_emissions', name: 'Avoided emissions', unit: 'kg CO₂', formula: 'generation × grid emission factor (versioned)', period: 'reporting period', provenance: 'estimated', requires: 'territory emission factor' },
  { id: 'data_completeness', name: 'Data completeness', unit: '%', formula: 'complete intervals ÷ expected intervals (96 per day)', period: 'reporting period', provenance: 'calculated', requires: '—' },
  { id: 'fault_history', name: 'Faults', unit: 'count', formula: 'alarms raised in period by severity; mean time to clear', period: 'reporting period', provenance: 'measured', requires: 'a source that reports alarms; otherwise only what somebody recorded' },
];

export interface KpiValue { id: string; value: number | null; unit: string; provenance: Provenance; note?: string }

export interface PerformanceInput {
  dcKwp: number; refYieldPerDay: number;
  /** Days in which readings are expected: those of the period, or of `service` when only part of the period counts. */
  days: number;
  /** The part of the period in which the facility was in service (serviceWindow). Coverage and availability are judged on it alone. */
  service?: { from: number; to: number };
  /** IANA time zone of the site (daylight hours, local days). Never a fixed offset. */
  timeZone: string;
  /** Each channel is independent: null = not provided for that interval (never treated as zero).
   *  `missing` excludes the whole interval (explicit gap or suspect data). `source` is the row's provenance. */
  intervals: { t: number; gen: number | null; cons: number | null; imp: number | null; exp: number | null; bch: number | null; bdis: number | null; poa: number | null; missing: boolean; source?: 'measured' | 'reported' | 'calculated' | 'estimated' | 'simulated';
    /** Where one channel came from, when that is not `source` (C.11A): generation is not "calculated" because consumption beside it was. */ sources?: Partial<Record<'gen' | 'cons' | 'imp' | 'exp' | 'bch' | 'bdis' | 'poa', 'measured' | 'reported' | 'calculated' | 'estimated' | 'simulated'>> }[];
  /** Inverters in service, weighted by time: one that was replaced half-way and its successor count as one. */
  inverterCount: number; batteryUsableKwh: number | null;
  /** Major and critical alarms of inverters. `inverter` tells two alarms for one stop from two inverters that stopped (C.11I). */
  inverterFaults: { inverter: string; raisedAt: number; clearedAt: number | null }[];
  alarms: { severity: string; raisedAt: number; clearedAt: number | null }[];
  /** Something reports the faults of the equipment to Tropos for this facility. Without it, no alarm means that nobody looked:
   *  availability is not known, and the absence of alarms is no count of zero (C.11I). */
  faultsWatched: boolean;
  /** Where the alarms came from. 'simulated' for a synthetic demo site (DATA-01): fault counts and availability
   *  derived from simulated alarms are labelled simulated, not measured. Default 'measured'. */
  alarmSource?: 'measured' | 'simulated';
  tariffs: { importMinorPerKwh: number | null; exportMinorPerKwh: number | null; confirmed: boolean };
  emissionFactorKgPerKwh: number | null;
  periodEnd: number;
}

const pct = (x: number | null) => (x == null ? null : Math.round(x * 10_000) / 100);
const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10);
const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Coverage below which a total is shown with a note, and a ratio between two channels is withheld. */
export const MIN_COVERAGE = 0.95;
/** The daylight of the indicators: 06:00–18:00 on the facility's own clock, and its number of 15-minute intervals. */
export const DAYLIGHT_HOURS = { from: 6, to: 18 } as const, DAYLIGHT_INTERVALS = 48;
/** C.10.9: only the nights are missing: (nearly) every reading of the day came and (nearly) none of the night. Many portals export it so. The
 *  completeness stays what it is; this says why, so that nobody looks for a broken connection. Shares from 0 to 1. */
export const onlyNightsMissing = (all: number | null | undefined, daylight: number | null | undefined): boolean =>
  all != null && daylight != null && daylight >= MIN_COVERAGE && all < MIN_COVERAGE && 2 * all - daylight <= 1 - MIN_COVERAGE;
const ORDER = ['measured', 'reported', 'calculated', 'estimated', 'simulated'] as const;
/** For the reader of a report or a page, wherever onlyNightsMissing() holds. */
export const NIGHTS_MISSING = 'the readings between 06:00 and 18:00 are complete; the source has none at night, so consumption and grid energy at night are not in the figures';
type Iv = PerformanceInput['intervals'][number];
type Ch = 'gen' | 'cons' | 'imp' | 'exp' | 'bch' | 'bdis' | 'poa';

/** Weakest provenance among the channels that contributed (a total is only as good as its worst input). */
function weakest(rows: Iv[], channels: Ch[], floor: Exclude<Provenance, 'unavailable'> = 'measured'): Exclude<Provenance, 'unavailable'> {
  let w = ORDER.indexOf(floor);
  for (const r of rows) for (const c of channels) if (r[c] != null) w = Math.max(w, ORDER.indexOf(r.sources?.[c] ?? r.source ?? 'measured'));
  return ORDER[w]!;
}

/** Fault hours in daylight, for each inverter: several alarms for one stop are one stop. A communication alarm, an insulation alarm and a grid
 *  alarm of the same two hours used to take six hours from the availability (C.11I). */
function faultHours(i: PerformanceInput, start: number, end: number): number {
  const spans = new Map<string, [number, number][]>(); let hours = 0;
  for (const f of i.inverterFaults) {
    const a = Math.max(f.raisedAt, start), b = Math.min(f.clearedAt ?? end, end);
    if (a < b) spans.set(f.inverter, [...(spans.get(f.inverter) ?? []), [a, b]]);
  }
  for (const list of spans.values()) {
    let until = start;
    for (const [from, b] of list.sort((x, y) => x[0] - y[0])) {
      const a = Math.max(from, until);
      for (let t = Math.floor(a / 3_600_000) * 3_600_000; t < b; t += 3_600_000) { const h = localHour(t, i.timeZone); if (h >= DAYLIGHT_HOURS.from && h < DAYLIGHT_HOURS.to) hours += Math.max(0, Math.min(b, t + 3_600_000) - Math.max(a, t)) / 3_600_000; }
      until = Math.max(until, b);
    }
  }
  return hours;
}
/** Why there is no availability, and no "0 faults", where nothing would have told Tropos of a fault. */
export const FAULTS_NOT_WATCHED = 'nothing reports the faults of the equipment to Tropos for this facility';

/** All indicators for one site and period. */
export function computePerformance(i: PerformanceInput): KpiValue[] {
  const ok = i.intervals.filter((x) => !x.missing);
  const expectedIntervals = Math.max(1, Math.round(i.days * 96));
  // C.9.0 (KPI-02): a negative energy value is a data fault (ingestion rejects them; this is defence in depth for any other
  // path): it is excluded like a missing value, never subtracted from a total.
  const valid = (x: Iv, c: Ch) => x[c] != null && (x[c] as number) >= 0;
  const ch = (c: Ch) => ok.filter((x) => valid(x, c));
  const val = (rows: Iv[], c: Ch) => total(rows.map((x) => x[c] as number));
  const inService = (rows: Iv[]) => (i.service ? rows.filter((x) => x.t >= i.service!.from && x.t < i.service!.to) : rows);
  const cover = (rows: Iv[]) => inService(rows).length / expectedIntervals;
  const coverNote = (rows: Iv[]) => (rows.length && cover(rows) < MIN_COVERAGE ? `covers ${Math.round(cover(rows) * 100)} % of the period; missing intervals are not counted as zero` : undefined);
  const both = (a: Ch, b: Ch) => ok.filter((x) => valid(x, a) && valid(x, b));

  const G = ch('gen'), C = ch('cons'), I = ch('imp'), E = ch('exp'), BC = ch('bch'), BD = ch('bdis');
  const gen = val(G, 'gen');
  const poaComplete = G.length > 0 && G.every((x) => x.poa != null);
  // C.10.8A: "days with data" is counted in daylight (06:00–18:00 local, as for availability), 48 intervals a day. Counted over 24 hours, a file without
  // rows at night, as many portals write it, was half a day: the expectation was halved, and a plant that gave 60 % of it stood at +20 %.
  // A complete day is one day either way.
  const inDaylight = (rows: Iv[]) => rows.filter((x) => { const h = localHour(x.t, i.timeZone); return h >= DAYLIGHT_HOURS.from && h < DAYLIGHT_HOURS.to; });
  const daylight = inDaylight(G), coveredDays = daylight.length / DAYLIGHT_INTERVALS;
  const expected = i.refYieldPerDay > 0 && coveredDays > 0 ? i.dcKwp * i.refYieldPerDay * coveredDays : null;
  const out: KpiValue[] = [];
  const add = (id: string, value: number | null, provenance: Provenance, note?: string) =>
    out.push({ id, value, unit: KPI_METHODS.find((m) => m.id === id)!.unit, provenance: value == null ? 'unavailable' : provenance, ...(note ? { note } : {}) });

  add('generation', G.length ? r1(gen) : null, weakest(G, ['gen']), G.length ? coverNote(G) : 'no generation data in the period');
  add('specific_yield', G.length && i.dcKwp > 0 ? Math.round((gen / i.dcKwp) * 100) / 100 : null, weakest(G, ['gen'], 'calculated'), coverNote(G));
  const poa = total(G.map((x) => x.poa ?? 0));
  add('performance_ratio', poaComplete && poa > 0 ? pct(gen / i.dcKwp / poa) : null, weakest(G, ['gen', 'poa'], 'calculated'), poaComplete ? undefined : 'needs measured irradiation for every interval — not shown without it');
  add('expected_generation', expected == null ? null : r1(expected), 'estimated', expected == null ? (!G.length ? 'no generation data in the period' : coveredDays > 0 ? 'reference yield not configured' : 'no generation data in daylight hours') : undefined);
  // C.9.0 (KPI-01): a result derived from simulated inputs is simulated, whatever the method (weakest input wins).
  add('performance_deviation', expected ? pct((gen - expected) / expected) : null, weakest(G, ['gen'], 'estimated'));
  add('generation_losses', expected == null ? null : r1(Math.max(0, expected - gen)), weakest(G, ['gen'], 'estimated'));
  const dayData = inService(daylight);
  // Phase 6.5: availability needs telemetry for (nearly) the whole daylight period. Dividing by REPORTED intervals
  // only made half a day of data look like 100 %; alarms alone (no telemetry) made inverters look 100 % available.
  const daylightExpected = Math.max(1, Math.round(i.days * DAYLIGHT_INTERVALS));
  const daylightCovered = dayData.length / daylightExpected >= MIN_COVERAGE;
  const daylightNote = dayData.length ? `needs reporting for at least ${MIN_COVERAGE * 100} % of daylight intervals (has ${Math.round((dayData.length / daylightExpected) * 100)} %)` : 'no telemetry in daylight hours';
  add('plant_availability', daylightCovered ? pct(dayData.filter((x) => (x.gen ?? 0) > 0).length / dayData.length) : null, weakest(dayData, ['gen'], 'calculated'), daylightCovered ? undefined : daylightNote);
  const periodEnd = i.service?.to ?? i.periodEnd, periodStart = i.service?.from ?? i.periodEnd - i.days * 86_400_000;
  const daylightHours = i.days * 12;
  const faultH = faultHours(i, periodStart, periodEnd);
  if (i.inverterCount > 0 && !i.faultsWatched) add('inverter_availability', null, 'calculated', `${FAULTS_NOT_WATCHED}${faultH > 0 ? `; the faults that somebody recorded took ${r1(faultH)} h of daylight` : ''}`);
  else if (i.inverterCount > 0 && !daylightCovered) add('inverter_availability', null, 'calculated', dayData.length ? daylightNote : 'no telemetry: fault alarms alone cannot show availability');
  else if (i.inverterCount > 0) {
    add('inverter_availability', pct(Math.max(0, 1 - faultH / (i.inverterCount * daylightHours))), i.alarmSource === 'simulated' ? 'simulated' : weakest(dayData, ['gen'], 'calculated'));
  } else add('inverter_availability', null, 'calculated', 'no inverters registered');
  // Import and export are independent channels: one being metered says nothing about the other.
  add('grid_import', I.length ? r1(val(I, 'imp')) : null, weakest(I, ['imp']), I.length ? coverNote(I) : 'no grid import data');
  add('grid_export', E.length ? r1(val(E, 'exp')) : null, weakest(E, ['exp']), E.length ? coverNote(E) : 'no grid export data');
  // Ratios use only intervals where both inputs exist, and only when those cover nearly all generation.
  const GE = both('gen', 'exp');
  const pairedOk = G.length > 0 && GE.length / G.length >= MIN_COVERAGE;
  const genP = val(GE, 'gen'), expP = val(GE, 'exp');
  const paired = { generationKwh: genP, gridExportKwh: expP }, share = selfConsumption(paired);
  const tooMuch = pairedOk && expP > 0 && share == null ? 'more was exported than generated: a battery charged from the grid, or a meter to check' : undefined;
  add('self_consumption', pairedOk && share != null ? pct(share) : null, weakest(GE, ['gen', 'exp'], 'calculated'),
    tooMuch ?? (pairedOk ? undefined : G.length ? 'needs grid export for the same intervals as generation' : undefined));
  const peak = C.length ? Math.max(...C.map((x) => (x.cons as number) * 4)) : null;
  const hourlyCons = C.some((x) => (x.sources?.cons ?? x.source) === 'calculated');
  add('peak_demand', peak == null ? null : r1(peak), weakest(C, ['cons'], 'calculated'), !C.length ? 'no consumption data' : hourlyCons ? 'includes hourly data: the true 15-minute peak may be higher' : coverNote(C));
  const B = both('bch', 'bdis');
  const bch = val(B, 'bch'), bdis = val(B, 'bdis');
  add('battery_round_trip', B.length && bch > 0 && i.days >= 7 ? pct(bdis / bch) : null, weakest(B, ['bch', 'bdis'], 'calculated'), !BC.length && !BD.length ? 'no battery data' : !B.length ? 'needs both charge and discharge data' : i.days < 7 ? 'period shorter than 7 days: state-of-charge change distorts the ratio' : undefined);
  add('battery_cycles', BD.length && i.batteryUsableKwh ? Math.round((val(BD, 'bdis') / i.batteryUsableKwh) * 10) / 10 : null, weakest(BD, ['bdis'], 'calculated'), coverNote(BD));
  const savings = pairedOk && i.tariffs.importMinorPerKwh != null && i.tariffs.exportMinorPerKwh != null ? estimatedSavingsMinor(paired, i.tariffs.importMinorPerKwh, i.tariffs.exportMinorPerKwh) : null;
  add('estimated_savings', savings, weakest(GE, ['gen', 'exp'], 'estimated'), !pairedOk ? 'needs generation and grid export for the same intervals' : tooMuch ? tooMuch : i.tariffs.confirmed ? 'minor currency units' : 'minor currency units; site tariffs are placeholders until confirmed');
  add('avoided_emissions', i.emissionFactorKgPerKwh != null && G.length ? Math.round(gen * i.emissionFactorKgPerKwh) : null, weakest(G, ['gen'], 'estimated'));
  const anyData = ok.filter((x) => x.gen != null || x.cons != null || x.imp != null || x.exp != null || x.bch != null || x.bdis != null);
  const byDay = inService(inDaylight(anyData)).length / daylightExpected;
  add('data_completeness', i.days > 0 ? pct(Math.min(1, cover(anyData))) : null, 'calculated', i.days > 0 && onlyNightsMissing(cover(anyData), byDay) ? NIGHTS_MISSING : undefined);
  if (!i.faultsWatched && !i.alarms.length) add('fault_history', null, 'measured', `${FAULTS_NOT_WATCHED}: that none was recorded does not mean that there was none`);
  else add('fault_history', i.alarms.length, i.alarmSource === 'simulated' ? 'simulated' : i.faultsWatched ? 'measured' : 'reported', (() => {
    const cleared = i.alarms.filter((a) => a.clearedAt != null);
    const mttc = cleared.length ? cleared.reduce((s, a) => s + (a.clearedAt! - a.raisedAt), 0) / cleared.length / 3_600_000 : null;
    const by = ['critical', 'major', 'minor', 'info'].map((s) => `${s} ${i.alarms.filter((a) => a.severity === s).length}`).join(', ');
    return `${by}${mttc == null ? '' : `; mean time to clear ${Math.round(mttc * 10) / 10} h`}${i.faultsWatched ? '' : '; only those that somebody recorded'}`;
  })());
  return out;
}
