// Where the solar energy of a facility went, and what the meters can prove about it (docs/53 §2a). Methodology tropos.energy.v2.
//
// "Generation minus export" is the solar energy used on site only while nothing else can export. A battery can: energy that the grid put into it at
// night leaves the site in the evening and looks like solar export. Before Stage 1 of the assurance programme such a day was reported with 66.7 %
// self-consumption where every kWh of the sun was used on site. In the same way a single missing export reading at midday can hide a whole day.
//
// There are two routes to the solar energy used on site: generation − export − charge (small meters) and consumption − import − discharge (large
// ones). The figure uses the first, and the second checks it: the meters contradict it (no figure), confirm it, or cannot tell (a figure with a note
// that says how much could be hidden). Nothing is filled, simulated or assumed.
//
// This file is the one policy for all consumers. The quarter hours are added up for each day, in SQL for the site page and the portfolio (services/
// core-api/src/services/solar-use-sql.ts) and here for the indicators, the reports and the Copilot (solarDays; a test compares the two over random
// readings). Everything after that is decided here, in solarUse(). The limits are policy, not a standard; they await the review of a qualified engineer.
import { DAYLIGHT_INTERVALS, MIN_COVERAGE, type Expected } from './coverage';

/** Limits of the policy. Shares are 0 to 1, amounts kWh. Reasoned in docs/53 §2a, where the engineer finds each with its cases. */
export const SOLAR_POLICY = {
  /** At least this share of the energy must have the readings that the figure needs. The same 95 % as everywhere else. */ supported: MIN_COVERAGE,
  /** Fewer generation readings in daylight than that: the percentage is shown as partial down to this share, the money above that one (it can only be too low). */ partialShare: 0.9, partialMoney: 0.5,
  /** Solar energy that the other meters may leave unexplained. More is a contradiction. */ unexplained: 0.05,
  /** The normal error of two energy meters that are compared, as a share of the energy through the larger one; without a night to compare them in, the other. A difference is said from the second one on. */ meters: 0.02, metersBlind: 0.03,
  /** Rounding of a day adds up to this many counting steps of a meter, 0.1 kWh or 0.01 kWh. */ steps: 8, coarseStep: 0.1, fineStep: 0.01,
  /** The consumption of the nights can show the error of the meters when it is at least this share of the consumption in sunlight. */ night: 0.25,
  /** Export above everything that could have been exported: of a day (kWh, share of the generation) and of the period. */ exportKwh: 1, exportShare: 0.05, periodShare: 0.02,
  /** Solar energy whose path is not known, and export without sun or battery, may be neglected up to this share. */ material: 0.01,
  /** kWh that a working plant makes for each kWp on a dull day: decides only whether "nothing was generated" is called confirmed. */ dullDay: 1,
} as const;
const P = SOLAR_POLICY, EPS = 1e-9;

/** One quarter hour, kWh. null: no usable reading (missing, suspect, negative). `day`: the local day; `night`: outside 06:00 to 18:00 at the facility. */
export interface Quarter { day: string; night: boolean; gen: number | null; cons: number | null; imp: number | null; exp: number | null; bch: number | null; bdis: number | null }
/** The local days on which the register has a battery here, `until` not included; null: always, or still. true and false: on all of them, on none. */
export interface BatterySpan { from: string | null; until: string | null }
export type BatteryDays = boolean | readonly BatterySpan[];
export const batteryOn = (b: BatteryDays, day: string): boolean => (typeof b === 'boolean' ? b : b.some((s) => (s.from == null || s.from <= day) && (s.until == null || day < s.until)));

/** The sums of a day from which every figure of solar use is decided. The names are those of the columns in SQL. */
export const SOLAR_SUMS = [
  /* Quarter hours received; usable readings of each channel; generation readings between 06:00 and 18:00; quarter hours with a reading finer than 0.1 kWh. */ 'n', 'n_gen', 'n_cons', 'n_imp', 'n_exp', 'n_bch', 'n_bdis', 'n_day', 'fine',
  /* Energy; `unseen`: what must at least have been generated where generation was not read, by the other meters. */ 'gen', 'cons', 'unseen',
  /* Export beside its sources: both together, export above them, the most by which it ran ahead within the day, and export with neither sun nor battery. */ 'x_all', 'x_net', 'x_rise', 'x_dark',
  /* The comparison. In sunlight (06:00 to 18:00, or while something is generated: a dead meter reads 0 at noon): quarter hours with every reading, and with every one that the figure needs; the
     generation, what is left over of all flows, and the energy through the large meters. At night and at rest: the consumption, and import less consumption. */ 'chk_n', 'pair_n', 'chk_g', 'chk_r', 'chk_w', 'night_l', 'night_m',
  /* Generation in quarter hours with every reading that is needed, and what became of it. */ 'pairs', 'g_pair', 'direct', 'credited', 'stored', 'split',
  /* The same for consumption: `l_solar` is what the generation of these quarter hours supplied directly. */ 'l_pair', 'l_solar', 'l_vague', 'l_stored', 'l_battery',
  /* The bill of the whole installation: quarter hours that can be billed, import avoided, export; the energy that sun and battery moved, the part of it that can be billed, and the quarter hours in which that is not known. */ 'n_bill', 'b_avoided', 'b_exported', 'b_moved', 'b_read', 'b_open',
  /* What a missing import or export reading could hide at most. */ 'b_imp', 'b_imp_known', 'b_exp', 'b_exp_known',
  /* The battery: into it and out of it, what missing readings could hide by the other meters, how many could hide anything, and the largest quarter hours. */ 'ch', 'dis', 'hide_c', 'hide_d', 'open_c', 'open_d', 'max_c', 'max_d', 'max_i',
] as const;
type Sum = (typeof SOLAR_SUMS)[number];
export type SolarSums = Record<Sum, number>;
/** `battery`: there is one on this day, by the equipment register or by its own readings. */
export type SolarDay = SolarSums & { day: string; battery: boolean };
const none = (): SolarSums => Object.fromEntries(SOLAR_SUMS.map((k) => [k, 0])) as SolarSums;
const LARGEST = new Set<Sum>(['max_c', 'max_d', 'max_i']);
const total = (days: readonly SolarSums[]): SolarSums => { const s = none(); for (const d of days) for (const k of SOLAR_SUMS) s[k] = LARGEST.has(k) ? Math.max(s[k], d[k]) : s[k] + d[k]; return s; };

/** Adds up each day. The quarter hours come in the order of time. Without a battery its flows are zero, not unknown. */
export function solarDays(quarters: Iterable<Quarter>, recorded: BatteryDays): SolarDay[] {
  const byDay = new Map<string, Quarter[]>(); for (const q of quarters) { const list = byDay.get(q.day); if (list) list.push(q); else byDay.set(q.day, [q]); }
  const valid = (x: number | null) => (x != null && x >= 0 ? x : null); // a negative reading is a fault, not a zero and not a credit
  return [...byDay].map(([day, list]) => {
    const battery = batteryOn(recorded, day) || list.some((q) => (q.bch ?? 0) > 0 || (q.bdis ?? 0) > 0), d = none(); let over = 0, floor = 0;
    for (const q of list) {
      const G = valid(q.gen), l = valid(q.cons), i = valid(q.imp), E = valid(q.exp), C = valid(q.bch), D = valid(q.bdis);
      d.n++; if (G != null) { d.n_gen++; d.gen += G; if (!q.night) d.n_day++; } if (l != null) { d.n_cons++; d.cons += l; } if (i != null) { d.n_imp++; d.max_i = Math.max(d.max_i, i); } if (E != null) d.n_exp++; if (C != null) d.n_bch++; if (D != null) d.n_bdis++;
      if ([G, l, i, E, C, D].some((x) => x != null && Math.abs(x * 10 - Math.round(x * 10)) > 1e-6)) d.fine++;
      const c = battery ? C : 0, b = battery ? D : 0;
      // What cannot be anything else than zero: generation at night when nothing was exported that the battery did not give, and export when neither the sun nor a battery gives anything.
      const g = G ?? (q.night && (!E || (b != null && E <= b)) ? 0 : null), e = E ?? (g === 0 && b === 0 ? 0 : null);
      // Not a reading in place of the missing one: it only tells how much the gap hides at least, and is in no figure.
      const gap = g != null ? 0 : Math.max(0, E == null ? 0 : E - (b ?? 0), battery && c != null ? c - (i ?? 0) : 0, i != null && b != null ? (l ?? 0) + (E ?? 0) + (c ?? 0) - i - b : 0);
      d.unseen += gap;
      if (g != null && e != null && b != null) { d.x_all += g + e; d.x_net += e - g - b; over += e - g - b; floor = Math.min(floor, over); d.x_rise = Math.max(d.x_rise, over - floor); if (!battery && g === 0) d.x_dark += e; }
      if (g != null && l != null && i != null && e != null && c != null && b != null) {
        if (g > 0 || !q.night) { d.chk_n++; d.chk_g += g; d.chk_r += g + i + b - l - e - c; d.chk_w += l + c; } else if (e === 0 && c === 0 && b === 0) { d.night_l += l; d.night_m += i - l; }
      }
      const sees = g != null && e != null && c != null && b != null; // every way that solar energy can take is metered
      if (sees && (g > 0 || !q.night)) d.pair_n++;
      // While the battery works, what is missing between generation and the rest came from it or from the grid. Otherwise it is the noise of two meters, and cancels out.
      const direct = sees ? (c > 0 || b > 0 ? Math.max(0, g - e - c) : g - e - c) : 0, mixed = sees && b > 0 && e > 0 ? Math.min(g, e, b) : 0;
      if (sees && (g > 0 || !battery)) { d.pairs++; d.g_pair += g; d.direct += direct; d.credited += b > 0 ? Math.min(e, g) : e; d.stored += Math.min(g, c); d.split += mixed; }
      if (l != null && (battery ? g === 0 || sees : i != null)) {
        d.l_pair += l;
        if (!battery) d.l_solar += sees ? direct : l - i!; // the same solar energy as in the other figures
        else {
          if (g! > 0) { d.l_solar += direct; d.l_stored += Math.min(g!, c!); d.l_vague += mixed + (i === 0 ? 0 : i == null ? Math.min(g!, c!) : Math.min(g!, c!, i)); }
          d.l_battery += b == null ? l : b > 0 ? Math.min(l, Math.max(0, b - Math.max(0, (e ?? 0) - g!))) : 0;
        }
      }
      // The bill. What sun and battery gave to the building is what was not bought: generation + discharge − charge − export. Consumption − import is the
      // same, but the small difference of two large readings, and only used where one of the four is missing.
      const billed = sees || (l != null && i != null && e != null && !(q.night && gap > 0)), moved = (g ?? 0) + (c ?? 0) + (b ?? 0) + gap;
      if (billed) { d.n_bill++; d.b_avoided += sees ? g + b - c - e : l! - i!; d.b_exported += e!; d.b_read += moved; } else if (c == null || b == null) d.b_open++;
      d.b_moved += moved;
      const hideImp = (l ?? 0) + (c ?? 0), hideExp = (g ?? 0) + (b ?? 0);
      d.b_imp += hideImp; if (i != null) d.b_imp_known += hideImp; d.b_exp += hideExp; if (e != null) d.b_exp_known += hideExp;
      if (battery) { // a missing reading of the battery weighs the most that it can hide
        if (C != null) { d.ch += C; d.max_c = Math.max(d.max_c, C); } else if (g != null && i != null) d.hide_c += Math.max(0, D == null ? g + i : Math.min(g + i, g + i + D - (l ?? 0) - (E ?? 0))); else d.open_c++;
        if (D != null) { d.dis += D; d.max_d = Math.max(d.max_d, D); } else if (l != null && E != null) d.hide_d += Math.max(0, C == null || g == null || i == null ? l + E : Math.min(l + E, l + E + C - g - i)); else d.open_d++;
      }
    }
    return { day, battery, ...d };
  });
}

/** Why a figure is not shown. The code is for programs, the text for the owner of the facility. */
export type SolarReason = 'no_readings' | 'no_generation' | 'generation_too_small' | 'no_consumption' | 'battery_not_metered' | 'export_not_read' | 'import_not_read' | 'consumption_not_read' | 'generation_gaps' | 'consumption_gaps'
  | 'energy_not_supported' | 'solar_in_battery' | 'solar_and_battery_mixed' | 'readings_contradict' | 'export_above_sources' | 'no_battery' | 'no_charge';
export interface Withheld { reason: SolarReason; text: string }
/** A figure that can be shown. `note` is mandatory beside it: which part of the energy it rests on, and what the meters could not confirm. `partial`: it is
 *  not a figure of the whole period, and is not to be scaled, compared with another period or added to a year without its note. */
export interface Shown<T> { value: T; note?: string; partial?: true }
export type Figure<T> = Shown<T> | Withheld;
export const withheld = <T>(f: Figure<T>): f is Withheld => 'reason' in f;

export interface SolarUse {
  battery: boolean;
  /** Share of the generation of the period that the building used directly, 0 to 1. */ selfConsumption: Figure<number>;
  /** Share of the consumption that the generation of the period supplied, 0 to 1. */ solarShare: Figure<number>;
  /** kWh used on site and exported by the sun: the basis of the savings from solar energy. */ solarEnergy: Figure<{ usedKwh: number; exportedKwh: number }>;
  /** kWh of import avoided and of export of the whole installation, battery included: the basis of the change of the bill. */ wholeSystem: Figure<{ avoidedImportKwh: number; exportedKwh: number }>;
  /** Out of the battery ÷ into it, 0 to 1. The period has to be long enough that what was stored before it does not matter. */ roundTrip: Figure<number>;
  /** What the figures rest on, each with its denominator. */ evidence: SolarEvidence;
}
/** How far the other meters confirm the figures of solar use. Shares of the solar energy, 0 to 1. */
export interface SolarComparison {
  /** Solar energy that could be compared with consumption and import. */ comparedKwh: number;
  /** The part that no other meter confirms: 1 when nothing could be compared. */ notCompared: number;
  /** How much could be wrong without being noticed; null when nothing could be compared. */ unnoticed: number | null;
  /** What the generation meter shows above what the others account for (negative: below); null when nothing could be compared. */ difference: number | null;
  /** Days that contradict themselves and are in no figure. */ daysLeftOut: number;
}
export interface SolarEvidence {
  expectedQuarters: number; expectedDaylight: number;
  readings: { generation: number; consumption: number; gridImport: number; gridExport: number; batteryCharge: number | null; batteryDischarge: number | null };
  daylightGeneration: number; /** Quarter hours with generation in which every other reading was there too. */ pairedQuarters: number;
  generationKwh: number; /** Generation of those quarter hours. */ supportedKwh: number;
  /** The most that a missing reading of the export, or of the import, could hide, and how much of that has one: kWh. */ exportable: { all: number; read: number }; importable: { all: number; read: number };
  comparison: SolarComparison;
}

/** Never "100 %" for 99.96 %: a share that is not complete is not printed as complete. */
export const shareText = (part: number, whole: number): string => { const p = whole > 0 ? Math.min(1, part / whole) * 100 : 0; return `${p >= 100 - 1e-7 ? 100 : Math.floor(p * 10 + 1e-7) / 10} %`; };
/** A share that somebody has to beware of, with one decimal. */
const about = (x: number) => `${Math.round(Math.abs(x) * 1000) / 10} %`;
const atLeast = (part: number, whole: number, share: number) => part >= share * whole - EPS;
const no = (reason: SolarReason, text: string): Withheld => ({ reason, text });
const BEFORE_INVERTER = 'If the generation is read before the inverter, use a reading from behind it';

/** Compares the two routes to the solar energy, in sunlight. A meter that shows 1 % too much does so day and night, so the night is the reference; a
 *  battery that nobody recorded takes at night what it gives by day, and has the opposite sign. */
function compare(days: readonly SolarDay[], battery: boolean, kwp: number | null): { out: Set<SolarDay>; wrong: Withheld | null; comparison: SolarComparison; notes: string[] } {
  const T = total(days), step = T.fine > 0 ? P.fineStep : P.coarseStep, F = P.steps * step, out = new Set<SolarDay>();
  const blind = (notes: string[]) => ({ out, wrong: null, notes, comparison: { comparedKwh: 0, notCompared: 1, unnoticed: null, difference: null, daysLeftOut: out.size } });
  const refuse = (reason: 'export_above_sources' | 'readings_contradict', text: string) => ({ ...blind([]), wrong: no(reason, text) });
  for (const d of days) if (d.x_rise > Math.max(P.exportKwh, P.exportShare * d.gen) + EPS) out.add(d);
  if (total([...out]).x_all > (1 - P.supported) * T.x_all + EPS || T.x_net > Math.max(P.exportKwh, P.periodShare * T.gen) + EPS)
    return refuse('export_above_sources', `more was exported than ${battery ? 'generated and discharged' : 'generated'}: a battery that is not recorded here, or a meter to check`);
  if (T.x_dark > P.material * T.gen + EPS) return refuse('export_above_sources', `energy was exported while nothing was generated (${shareText(T.x_dark, T.gen)} of the solar energy): a battery that is not recorded here, or a meter to check`);
  const leftOut = () => (out.size ? [`${out.size === 1 ? 'one day is' : `${out.size} days are`} left out because the readings contradict each other`] : []);
  const lit = days.filter((d) => d.chk_n > 0);
  if (!lit.length) {
    const missing = [!T.n_cons && 'consumption', !T.n_imp && 'grid import'].filter(Boolean).join(' and ') || 'consumption and grid import';
    return blind([...leftOut(), `not checked: ${missing} ${missing.includes(' and ') ? 'were' : 'was'} not read${missing.includes(' and ') || !T.n_cons || !T.n_imp ? '' : ' together with the generation'}, so nothing confirms this figure. A battery or a generator that is not recorded here, or an export meter that counts too little, would not be noticed`]);
  }
  // A night that is itself far out is a fault and no reference: it must not judge the other days.
  const nights = total(days.filter((d) => Math.abs(d.night_m) <= 2 * Math.max(P.metersBlind * d.night_l, F) + EPS)), known = nights.night_l > 0 && nights.night_l >= Math.max(P.night * T.chk_w, (F * lit.length) / P.meters), v = known ? P.meters : P.metersBlind;
  const rho = known ? Math.max(-P.metersBlind, Math.min(P.metersBlind, nights.night_m / nights.night_l)) : 0;
  const core = (s: SolarSums, n: number) => Math.max(P.unexplained * s.chk_g, v * s.chk_w, F * n), limit = (s: SolarSums, n: number) => (1 + 1 / n) * core(s, n), left = (s: SolarSums) => s.chk_r - rho * s.chk_w; // one day proves less than a month
  const contradict = (d: number, where: string) => refuse('readings_contradict', `the readings contradict each other${where}: ${d > 0 ? 'more was generated than the other meters account for' : 'the other meters account for more than was generated'}. A flow that is not metered, or a meter to check${d > 0 ? `. ${BEFORE_INVERTER}` : ''}`);
  const bad = lit.filter((d) => Math.abs(left(d)) > limit(d, 1) + EPS), best = Math.max(...days.map((d) => d.chk_g));
  // A day weighs the solar energy that it holds by either route, but not more than the best day. A day whose meter was dead does not weigh nothing.
  const weight = (d: SolarDay) => (best === 0 ? 1 : bad.includes(d) ? Math.max(d.chk_g, Math.min(d.chk_g - left(d), best)) : d.chk_g), sum = (list: SolarDay[]) => list.reduce((x, d) => x + weight(d), 0);
  for (const d of bad) out.add(d);
  if (sum(bad) > (1 - P.supported) * sum(lit) + EPS) return contradict(left(total(bad)), ` on ${bad.length === 1 ? 'one' : bad.length} of ${lit.length === 1 ? 'one day' : `${lit.length} days`}`);
  const kept = lit.filter((d) => !out.has(d)), t = total(kept), n = kept.length, g = t.chk_g, diff = left(t);
  if (!n || Math.abs(diff) > limit(t, n) + EPS) return contradict(diff, '');
  // In energy and in quarter hours: the days of a dead meter have no energy.
  const all = total(days.filter((d) => !out.has(d))), notCompared = Math.max(0, 1 - Math.min(all.g_pair > 0 ? g / all.g_pair : 1, all.pair_n > 0 ? t.chk_n / all.pair_n : 1)), notes = leftOut(), partly = !atLeast(1 - notCompared, 1, P.supported) && `${about(notCompared)} of the solar energy could not be compared with consumption and grid import`;
  if (!(T.gen > 0)) { // confirmed only if a working plant would have been noticed
    const hidden = !kwp || limit(t, n) >= P.dullDay * kwp * n; if (hidden) notes.push('not checked: beside so large a consumption the other meters would not show whether the generation meter reads zero by mistake'); else if (partly) notes.push(partly);
    return { out, wrong: null, notes, comparison: { comparedKwh: 0, notCompared: hidden ? 1 : notCompared, unnoticed: null, difference: null, daysLeftOut: out.size } };
  }
  const unnoticed = g > 0 ? limit(t, n) / g : null, difference = g > 0 ? diff / g : null;
  if (unnoticed == null || unnoticed >= 1) notes.push('not checked: the other meters are too coarse, or carry too much other energy, to confirm so little solar energy');
  else {
    if (partly) notes.push(partly);
    if (core(t, n) > P.unexplained * g + EPS) notes.push(`the other meters confirm it only roughly: ${about(unnoticed)} of the solar energy could be missing without being noticed`);
  }
  if (difference != null && Math.abs(difference) > P.metersBlind + EPS) notes.push(difference > 0 ? `the generation meter shows ${about(difference)} more than the other meters account for, so this figure may be too high. ${BEFORE_INVERTER}` : `the other meters account for ${about(difference)} more than was generated: a source that is not recorded here, or a meter to check`);
  return { out, wrong: null, notes, comparison: { comparedKwh: g, notCompared: unnoticed == null || unnoticed >= 1 ? 1 : notCompared, unnoticed, difference, daysLeftOut: out.size } };
}
const following = (day: string) => new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

/** Decides what the days of a period can prove. `expected`: the readings of the days in service so far (coverage.ts), `first` the first of these days: a
 *  day of which nothing arrived is not in `days`. `kwp`: what is installed, to tell a dull period from a dead meter. */
export function solarUse(days: readonly SolarDay[], o: { battery: BatteryDays; expected: Expected; first?: string; kwp?: number | null }): SolarUse {
  const { quarters: expected, daylight } = o.expected, need = `${P.supported * 100} %`, count = Math.ceil(daylight / DAYLIGHT_INTERVALS), seenDays = new Set(days.map((d) => d.day));
  // Days of which nothing arrived have no sums, but they may have had a battery.
  const silent: boolean[] = []; if (typeof o.battery === 'boolean') for (let n = seenDays.size; n < count; n++) silent.push(o.battery); else if (o.first) for (let n = 0, d = o.first; n < count; n++, d = following(d)) if (!seenDays.has(d)) silent.push(batteryOn(o.battery, d));
  const withIt = days.filter((d) => d.battery), battery = withIt.length > 0 || silent.includes(true), always = battery && withIt.length === days.length && !silent.includes(false);
  const T = total(days), s = T, notes = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join('; ') || undefined;
  const { out, wrong: contradiction, comparison, notes: said } = compare(days, battery, o.kwp ?? null), judged = days.filter((d) => !out.has(d)), t = total(judged);
  // Readings of the last hour are not expected yet (coverage.ts), and they may be there: never more received than expected.
  const evidence: SolarEvidence = { expectedQuarters: Math.max(expected, s.n), expectedDaylight: Math.max(daylight, s.n_day), daylightGeneration: s.n_day, pairedQuarters: t.pairs, generationKwh: s.gen, supportedKwh: t.g_pair, exportable: { all: s.b_exp, read: s.b_exp_known }, importable: { all: s.b_imp, read: s.b_imp_known }, comparison,
    readings: { generation: s.n_gen, consumption: s.n_cons, gridImport: s.n_imp, gridExport: s.n_exp, batteryCharge: battery ? s.n_bch : null, batteryDischarge: battery ? s.n_bdis : null } };
  const wrong = !s.n_gen && !s.n_cons && !s.n_imp && !s.n_exp ? no('no_readings', 'no usable readings in the period') : contradiction;
  const unmetered = battery && (!s.n_bch || !s.n_bdis) ? no('battery_not_metered', 'a battery is recorded here, but its charge and discharge were not read. How much solar energy it took, and what it exported, is not known') : null;
  const shown = <T>(value: T, note?: string, partial = false): Shown<T> => ({ value, ...(note ? { note } : {}), ...(partial ? { partial: true as const } : {}) });
  /** Quarter hours of days with a battery of which nothing arrived: each can hide the largest quarter hour of the battery. */
  const lost = Math.min(Math.max(0, expected - s.n), withIt.reduce((a, d) => a + Math.max(0, 96 - d.n), 0) + 96 * silent.filter(Boolean).length);

  // Generation that was not read: whole days when whole days are missing, otherwise quarter hours of daylight, or the energy that the other meters show.
  const byCount = daylight ? Math.min(1, s.n_day / daylight) : 1, // more than expected is all of it; as 1.06 it made energy that nobody lost (stage 5)
    byEnergy = s.gen + s.unseen > 0 ? s.gen / (s.gen + s.unseen) : 1, readDays = days.filter((d) => d.n_day > 0).length, unseenDays = daylight / DAYLIGHT_INTERVALS - readDays;
  const gaps = daylight % DAYLIGHT_INTERVALS === 0 && daylight - s.n_day === unseenDays * DAYLIGHT_INTERVALS ? `${readDays} of ${daylight / DAYLIGHT_INTERVALS} days` : `${s.n_day.toLocaleString('en-GB')} of the ${daylight.toLocaleString('en-GB')} quarter hours between 06:00 and 18:00`;
  const covers = byEnergy < byCount - EPS ? `covers ${shareText(byEnergy, 1)} of the solar energy: the other meters show at least ${Math.max(1, Math.round(s.unseen)).toLocaleString('en-GB')} kWh more, of which the generation was not read` : s.n_day < daylight ? `covers ${gaps}; what is missing is not in this figure` : undefined;
  const missing = (needs: string) => no('generation_gaps', `generation was read on ${gaps} (needs ${s.gen > 0 ? needs : 'all of them where nothing was generated'}). ${s.unseen > 1 ? `By the other meters, at least ${Math.round(s.unseen)} kWh were generated in the rest. ` : ''}What is missing is not counted as zero`.replace(/^(generation was read) on(?= [\d,]+ of the )/, '$1 in'));
  /** "Nothing was generated" is only true when all of the day was read. */ const idle = !(s.gen > 0) && s.n_day < daylight;
  /** Not more than the counting steps of a meter can make up. */ const tiny = s.gen > 0 && s.gen <= P.steps * (s.fine > 0 ? P.fineStep : P.coarseStep) * days.filter((d) => d.gen > 0).length;

  // Solar energy used on site: of all days, each by its own rule, or of the days without the battery alone.
  const solarOf = (all: readonly SolarDay[], some: readonly SolarDay[], bat: boolean): Withheld | null => {
    const a = total(all), k = total(some), beside = bat ? 'grid export and the battery were' : 'grid export was';
    if (bat && (!a.n_bch || !a.n_bdis)) return unmetered;
    if (!a.n_gen) return no('no_readings', 'no generation data in the period');
    if (a.gen > 0 && !a.n_exp) return no('export_not_read', 'needs grid export for the same intervals as generation: none was read, so it is not known how much solar energy stayed on site');
    if (a.gen > 0 && !atLeast(k.g_pair, a.gen, P.supported)) return no('energy_not_supported', `needs grid export for the same intervals as generation: ${beside} read${out.size ? ' without a contradiction' : ''} for ${shareText(k.g_pair, a.gen)} of the solar energy (needs ${need}). A missing reading is not counted as zero`);
    if (k.stored > P.material * k.g_pair + EPS) return no('solar_in_battery', `solar energy also charged the battery, and it is not known where it went from there. At least ${shareText(Math.max(0, k.direct), k.g_pair)} of the solar energy was used directly`);
    if (k.split > P.material * k.g_pair + EPS) return no('solar_and_battery_mixed', 'solar energy and the battery were exported in the same quarter hours, and the meter cannot tell one from the other');
    return null;
  };
  let solar = wrong ?? solarOf(days, judged, battery), use = t, seen = Math.min(byCount, byEnergy), only: { note: string; instead: Withheld } | undefined;
  if (!wrong && solar && battery && !always && ['battery_not_metered', 'solar_in_battery', 'solar_and_battery_mixed', 'energy_not_supported'].includes(solar.reason)) {
    const before = days.filter((d) => !d.battery), k = judged.filter((d) => !d.battery), read = total(before).gen, whole = s.gen + s.unseen;
    if (read > 0 && !solarOf(before, k, false)) {
      const part = `${before.length} of ${Math.max(count, days.length)} days without the battery, ${shareText(read, whole)} of the solar energy`;
      only = { note: `covers the ${part}; on the others it is not known where the solar energy went`, instead: no(solar.reason, `${solar.text}. The ${part}, are too little for this figure`) };
      seen = Math.min(seen, read / whole); use = total(k); solar = null;
    }
  }
  const partial = seen < P.supported - EPS, used = Math.max(0, use.direct), unread = !only && s.gen > 0 && use.g_pair < s.gen - EPS && !out.size && `covers ${shareText(use.g_pair, s.gen)} of the solar energy; the rest has no reading of ${battery ? 'the export or the battery' : 'the export'}`;
  const comes = battery && !always && !only && `a battery was here on ${withIt.length + silent.filter(Boolean).length} of ${Math.max(count, days.length)} days`, solarNote = notes(only?.note ?? covers, unread, comes, ...said);
  const beyond = (needs: string) => only?.instead ?? missing(needs);

  // Share of the consumption that the sun supplied.
  const load = ((): Figure<number> => {
    if (wrong) return wrong;
    if (unmetered) return unmetered;
    if (!s.n_cons) return no('consumption_not_read', 'no consumption data');
    if (!battery && !s.n_imp) return no('import_not_read', 'no grid import data');
    if (!atLeast(s.n_cons, expected, P.supported)) return no('consumption_gaps', `consumption was read in ${shareText(s.n_cons, expected)} of the quarter hours of the period (needs ${need}). What is missing is not counted as zero`);
    if (!(s.cons > 0)) return no('no_consumption', 'nothing was consumed');
    if (!atLeast(t.l_pair, s.cons, P.supported)) return no('energy_not_supported', `${battery ? 'the solar energy and the battery were' : 'grid import was'} read for ${shareText(t.l_pair, s.cons)} of the consumption (needs ${need}). A missing reading is not counted as zero`);
    if (t.l_vague > P.material * t.l_pair + EPS) return no('solar_and_battery_mixed', 'solar energy, the grid and the battery were active in the same quarter hours in a way that the meters cannot tell apart');
    const given = t.l_battery > P.material * t.l_pair + EPS;
    if (given && t.l_stored > P.material * t.l_pair + EPS) return no('solar_in_battery', `solar energy also charged the battery, and it is not known how much of what the battery gave was solar. At least ${shareText(Math.max(0, t.l_solar), t.l_pair)} of the consumption was supplied directly by the sun`);
    return shown(Math.min(1, Math.max(0, t.l_solar / t.l_pair)), notes(t.l_pair < s.cons - EPS && !out.size && `covers ${shareText(t.l_pair, s.cons)} of the consumption`, given && 'what the battery gave is not counted as solar: it came from the grid, or from before the period', ...said));
  })();

  // The bill of the whole installation. It needs no answer to the question where the energy in the battery came from.
  const bill = ((): SolarUse['wholeSystem'] => {
    if (wrong) return wrong;
    if (!s.n_exp && s.b_moved > 0) return no('export_not_read', 'no grid export data');
    if (!atLeast(t.n_bill, expected, P.supported)) return !s.n_cons ? no('consumption_not_read', 'no consumption data') : !s.n_imp ? no('import_not_read', 'no grid import data')
      : !atLeast(s.n_cons, expected, P.supported) ? no('consumption_gaps', `consumption was read in ${shareText(s.n_cons, expected)} of the quarter hours of the period (needs ${need}). What is missing is not counted as zero`)
      : no('energy_not_supported', `the meters that make up the bill were read together in ${shareText(t.n_bill, expected)} of the quarter hours of the period (needs ${need}). A missing reading is not counted as zero`);
    const peak = s.n_bch || s.n_bdis ? Math.max(s.max_c, s.max_d) : s.max_i, hidden = s.b_moved - t.b_read + (s.b_open + lost) * peak, known = Math.abs(t.b_avoided) + t.b_exported;
    if (hidden > (1 - P.supported) * (known + hidden) + EPS) return no('energy_not_supported', `readings are missing in quarter hours that could hold ${shareText(hidden, known + hidden)} of the energy that makes up the change of the bill. A missing reading is not counted as zero`);
    return shown({ avoidedImportKwh: t.b_avoided, exportedKwh: t.b_exported }, notes(t.n_bill < expected && !out.size && `covers ${shareText(t.n_bill, expected)} of the period; missing intervals are not counted as zero`, !!unmetered && 'the readings could not be compared with those of the battery', ...(unmetered && !s.n_bch ? said.filter((x) => !x.startsWith('not checked')) : said)));
  })();

  const trip = ((): Figure<number> => {
    if (!battery) return no('no_battery', 'no battery data');
    if (!s.n_bch || !s.n_bdis) return no('battery_not_metered', s.n_bch || s.n_bdis ? 'needs both charge and discharge data' : 'no battery data');
    const top = Math.max(s.max_c, s.max_d), inHidden = s.hide_c + (s.open_c + lost) * (s.max_c || top), outHidden = s.hide_d + (s.open_d + lost) * (s.max_d || top), read = (a: number, b: number) => (a + b > 0 ? a / (a + b) : 1), least = Math.min(read(s.ch, inHidden), read(s.dis, outHidden));
    if (least < P.supported - EPS) return no('energy_not_supported', `readings are missing in quarter hours that could hold ${shareText(1 - least, 1)} of the energy into or out of the battery (at most ${Math.round((1 - P.supported) * 100)} % may be missing). A missing reading is not counted as zero`);
    if (!(s.ch > 0)) return no('no_charge', 'the battery was not charged in the period');
    return shown(s.dis / s.ch, least < 1 - EPS ? `covers ${shareText(least, 1)} of the energy that could have passed through the battery; a missing reading is not counted as zero` : undefined);
  })();

  return { battery, evidence, solarShare: load, wholeSystem: bill, roundTrip: trip,
    selfConsumption: solar ? (tiny && solar.reason === 'energy_not_supported' ? tooSmall(s.gen) : solar) : idle ? missing('') : !(s.gen > 0) ? no('no_generation', 'nothing was generated, so there is no share of it') : tiny ? tooSmall(s.gen)
      : seen < P.partialShare - EPS ? beyond(`${P.partialShare * 100} %`) : shown(Math.min(1, used / use.g_pair), solarNote, partial),
    solarEnergy: solar ?? (idle || seen <= P.partialMoney + EPS ? beyond(`more than ${P.partialMoney * 100} %`) : shown({ usedKwh: used, exportedKwh: use.credited }, solarNote, partial)) };
}
const tooSmall = (kwh: number) => no('generation_too_small', `only ${Math.round(kwh * 100) / 100} kWh were generated: not more than the counting steps of a meter can make up`);

/** The money of either basis: kWh × import tariff + exported kWh × export credit, in minor units. It can be negative for the whole installation. */
export const energyValueMinor = (usedKwh: number, exportedKwh: number, importMinorPerKwh: number, exportMinorPerKwh: number): number => Math.round(usedKwh * importMinorPerKwh + exportedKwh * exportMinorPerKwh);
