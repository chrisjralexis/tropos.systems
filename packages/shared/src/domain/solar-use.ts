// Where the solar energy of a facility went, and what the meters can prove about it (docs/53 §2a). Methodology tropos.energy.v2.
//
// "Generation minus export" is the solar energy used on site only while nothing else can export. A battery can: energy that the grid put into it at
// night leaves the site in the evening and looks like solar export. Before Stage 1 of the assurance programme such a day was reported with 66.7 %
// self-consumption where every kWh of the sun was used on site. In the same way a single missing export reading at midday can hide a whole day.
//
// This file is the one policy for all consumers: the site page and the portfolio add the sums up in SQL (services/core-api/src/services/
// solar-use-sql.ts), the indicators, the reports and the Copilot here (solarSums). Both hand them to solarUse(), which decides what can be shown.
// A test compares the two sums over random readings. Nothing is filled, simulated or assumed: where the meters cannot tell, there is no figure,
// and the reader is told which reading is missing. The thresholds are policy, not a standard; they await the review of a qualified engineer.
import { DAYLIGHT_INTERVALS, MIN_COVERAGE, type Expected } from './coverage';

/** Limits of the policy. Shares are of the energy concerned, 0 to 1; amounts are kWh. Reasoned in docs/53 §2a, where the engineer finds each with its cases. */
export const SOLAR_POLICY = {
  /** At least this share of the energy must have the readings that the figure needs. The same 95 % as everywhere else. */ supported: MIN_COVERAGE,
  /** Fewer generation readings in daylight than that: the percentage is shown as partial down to this share, the money above that one (it can only be too low). */ partialShare: 0.9, partialMoney: 0.5,
  /** Energy into the site and out of it, added up over a day: the running difference may not wander further. Rounding and clocks that differ cancel out in
   *  it, a flow that nobody metered does not. A test of single quarter hours failed most healthy days with 0.1 kWh steps. */ dayKwh: 1.5, dayShare: 0.03,
  /** The same over the period, and for export above everything that could have been exported. */ periodShare: 0.02, exportKwh: 1, exportShare: 0.05,
  /** Solar energy whose path is not known may be neglected up to this share. */ material: 0.01,
} as const;
const EPS = 1e-9;

/** One quarter hour, kWh. null: no usable reading (missing, suspect, negative). `day`: the local day; `night`: outside 06:00 to 18:00 at the facility. */
export interface Quarter { day: string; night: boolean; gen: number | null; cons: number | null; imp: number | null; exp: number | null; bch: number | null; bdis: number | null }

/** The sums of a period from which every figure of solar use is decided. The names are those of the columns in SQL. */
export const SOLAR_SUMS = [
  /* Usable readings of each channel, generation readings between 06:00 and 18:00, and the days that have one. */ 'n_gen', 'n_cons', 'n_imp', 'n_exp', 'n_bch', 'n_bdis', 'n_day', 'd_gen',
  /* Energy; `dark`: what must at least have been generated in daylight quarter hours without a generation reading, by the other meters. */ 'gen', 'cons', 'exp', 'bdis', 'dark',
  /* Consistency: energy through the site and what is left over; the part of it in days that contradict themselves; the same for export above its sources.
     Days that contradict themselves (`d_out`) are in no sum below. */ 'through', 'net', 'failed', 'x_all', 'x_net', 'x_failed', 'd_out',
  /* Generation in quarter hours with every reading that is needed, and what became of it. */ 'pairs', 'g_pair', 'direct', 'credited', 'stored', 'split',
  /* The same for consumption: `l_solar` is what the generation of these quarter hours supplied directly. */ 'l_pair', 'l_solar', 'l_vague', 'l_stored', 'l_battery',
  /* The bill of the whole installation: import that was avoided, export, and the energy that a missing meter reading could hide. */ 'b_avoided', 'b_exported', 'b_imp', 'b_imp_known', 'b_exp', 'b_exp_known',
] as const;
export type SolarSums = Record<(typeof SOLAR_SUMS)[number], number>;
const none = (): SolarSums => Object.fromEntries(SOLAR_SUMS.map((k) => [k, 0])) as SolarSums;
/** Sums that a day which contradicts itself does not enter. */
const JUDGED = ['pairs', 'g_pair', 'direct', 'credited', 'stored', 'split', 'l_pair', 'l_solar', 'l_vague', 'l_stored', 'l_battery', 'b_avoided', 'b_exported', 'b_imp_known', 'b_exp_known'] as const;

/** Adds up a period. The quarter hours come in the order of time. `battery`: there is one, by the equipment register or by its own readings. Without one
 *  its flows are zero, not unknown. */
export function solarSums(quarters: Iterable<Quarter>, battery: boolean): SolarSums {
  const P = SOLAR_POLICY, s = none(), valid = (x: number | null) => (x != null && x >= 0 ? x : null); // a negative reading is a fault, not a zero and not a credit
  let day = '', d = none(), run = 0, low = 0, high = 0, over = 0, floor = 0, rise = 0;
  const close = () => {
    const contradicts = high - low > Math.max(P.dayKwh, P.dayShare * d.through) + EPS, above = rise > Math.max(P.exportKwh, P.exportShare * d.gen) + EPS;
    if (contradicts) d.failed = d.through; if (above) d.x_failed = d.x_all;
    if (d.n_day) d.d_gen = 1;
    if (contradicts || above) { d.d_out = 1; for (const k of JUDGED) d[k] = 0; }
    for (const k of SOLAR_SUMS) s[k] += d[k];
    d = none(); run = low = high = over = floor = rise = 0;
  };
  for (const q of quarters) {
    if (q.day !== day) { if (day) close(); day = q.day; }
    const G = valid(q.gen), l = valid(q.cons), i = valid(q.imp), E = valid(q.exp), C = valid(q.bch), D = valid(q.bdis);
    if (G != null) { d.n_gen++; d.gen += G; if (!q.night) d.n_day++; }
    if (l != null) { d.n_cons++; d.cons += l; } if (i != null) d.n_imp++; if (E != null) { d.n_exp++; d.exp += E; } if (C != null) d.n_bch++; if (D != null) { d.n_bdis++; d.bdis += D; }
    // What cannot be anything else than zero: generation at night, and export when neither the sun nor a battery gives anything. No other meter is used for it.
    const g = G ?? (q.night ? 0 : null), c = battery ? C : 0, b = battery ? D : 0, e = E ?? (g === 0 && b === 0 ? 0 : null);
    // Not a reading in place of the missing one: it only tells how much a gap may hide, and is in no figure.
    if (G == null && !q.night && l != null && i != null) d.dark += Math.max(0, l + (E ?? 0) + (c ?? 0) - i - (b ?? 0));
    if (g != null && l != null && i != null && e != null && c != null && b != null) {
      const left = g + i + b - (l + e + c);
      d.through += Math.max(g + i + b, l + e + c); d.net += left; run += left; low = Math.min(low, run); high = Math.max(high, run);
    }
    if (g != null && e != null && b != null) { d.x_all += g + e; d.x_net += e - g - b; over += e - g - b; floor = Math.min(floor, over); rise = Math.max(rise, over - floor); }
    const sees = g != null && e != null && c != null && b != null, busy = (c ?? 0) > 0 || (b ?? 0) > 0; // every way that solar energy can take is metered; the battery is at work
    // While the battery works, what is missing between generation and the rest came from it or from the grid. Otherwise it is the noise of two meters, and cancels out.
    const direct = sees ? (busy ? Math.max(0, g - e - c) : g - e - c) : 0, mixed = sees && b > 0 && e > 0 ? Math.min(g, e, b) : 0;
    if (sees && (g > 0 || !battery)) { d.pairs++; d.g_pair += g; d.direct += direct; d.credited += b > 0 ? Math.min(e, g) : e; d.stored += Math.min(g, c); d.split += mixed; }
    if (l != null && (battery ? g === 0 || sees : i != null)) {
      d.l_pair += l;
      if (!battery) d.l_solar += l - i!;
      else {
        if (g! > 0) { d.l_solar += direct; d.l_stored += Math.min(g!, c!); d.l_vague += mixed + (i === 0 ? 0 : i == null ? Math.min(g!, c!) : Math.min(g!, c!, i)); }
        d.l_battery += b == null ? l : b > 0 ? Math.min(l, Math.max(0, b - Math.max(0, (e ?? 0) - g!))) : 0;
      }
    }
    if (l != null && i != null && e != null) { d.b_avoided += l - i; d.b_exported += e; }
    const hideImp = (l ?? 0) + (c ?? 0), hideExp = (g ?? 0) + (b ?? 0);
    d.b_imp += hideImp; if (i != null) d.b_imp_known += hideImp; d.b_exp += hideExp; if (e != null) d.b_exp_known += hideExp;
  }
  if (day) close();
  return s;
}

/** Why a figure is not shown. The code is for programs, the text for the owner of the facility. */
export type SolarReason = 'no_readings' | 'no_generation' | 'no_consumption' | 'battery_not_metered' | 'export_not_read' | 'import_not_read' | 'consumption_not_read' | 'generation_gaps' | 'consumption_gaps'
  | 'energy_not_supported' | 'solar_in_battery' | 'solar_and_battery_mixed' | 'readings_contradict' | 'export_above_sources';
export interface Withheld { reason: SolarReason; text: string }
/** A figure that can be shown. `note` is mandatory beside it: which part of the energy it rests on, when that is not all. `partial`: it is not a figure of
 *  the whole period, and is not to be scaled, compared with another period or added to a year without its note. */
export interface Shown<T> { value: T; note?: string; partial?: true }
export type Figure<T> = Shown<T> | Withheld;
export const withheld = <T>(f: Figure<T>): f is Withheld => 'reason' in f;

export interface SolarUse {
  battery: boolean;
  /** Share of the generation of the period that the building used directly, 0 to 1. */ selfConsumption: Figure<number>;
  /** Share of the consumption that the generation of the period supplied, 0 to 1. */ solarShare: Figure<number>;
  /** kWh used on site and exported by the sun: the basis of the savings from solar energy. */ solarEnergy: Figure<{ usedKwh: number; exportedKwh: number }>;
  /** kWh of import avoided and of export of the whole installation, battery included: the basis of the change of the bill. */ wholeSystem: Figure<{ avoidedImportKwh: number; exportedKwh: number }>;
  /** What the figures rest on, each with its denominator. */ evidence: SolarEvidence;
}
export interface SolarEvidence {
  expectedQuarters: number; expectedDaylight: number;
  readings: { generation: number; consumption: number; gridImport: number; gridExport: number; batteryCharge: number | null; batteryDischarge: number | null };
  daylightGeneration: number; /** Quarter hours with generation in which every other reading was there too. */ pairedQuarters: number;
  generationKwh: number; /** Generation of those quarter hours. */ supportedKwh: number;
  /** The most that a missing reading of the export, or of the import, could hide, and how much of that has one: kWh. */ exportable: { all: number; read: number }; importable: { all: number; read: number };
}

/** Never "100 %" for 99.96 %: a share that is not complete is not printed as complete. */
export const shareText = (part: number, whole: number): string => { const p = whole > 0 ? Math.min(1, part / whole) * 100 : 0; return `${p >= 100 - 1e-7 ? 100 : Math.floor(p * 10 + 1e-7) / 10} %`; };
const atLeast = (part: number, whole: number, share: number) => part >= share * whole - EPS;

/** Decides what the sums of a period can prove. `expected`: the readings of the days in service so far (coverage.ts). */
export function solarUse(s: SolarSums, o: { battery: boolean; expected: Expected }): SolarUse {
  const P = SOLAR_POLICY, { quarters: expected, daylight } = o.expected, need = `${P.supported * 100} %`;
  const no = (reason: SolarReason, text: string): Withheld => ({ reason, text });
  const evidence: SolarEvidence = { expectedQuarters: expected, expectedDaylight: daylight, daylightGeneration: s.n_day, pairedQuarters: s.pairs, generationKwh: s.gen, supportedKwh: s.g_pair, exportable: { all: s.b_exp, read: s.b_exp_known }, importable: { all: s.b_imp, read: s.b_imp_known },
    readings: { generation: s.n_gen, consumption: s.n_cons, gridImport: s.n_imp, gridExport: s.n_exp, batteryCharge: o.battery ? s.n_bch : null, batteryDischarge: o.battery ? s.n_bdis : null } };

  const wrong = ((): Withheld | null => {
    if (!s.n_gen && !s.n_cons && !s.n_imp && !s.n_exp) return no('no_readings', 'no usable readings in the period');
    const most = 1 - P.supported, sources = o.battery ? 'generated and discharged' : 'generated';
    if (s.x_failed > most * s.x_all + EPS || s.x_net > Math.max(P.exportKwh, P.periodShare * s.gen) + EPS) return no('export_above_sources', `more was exported than ${sources}: a battery that is not recorded here, or a meter to check`);
    if (s.failed > most * s.through + EPS || Math.abs(s.net) > Math.max(P.dayKwh, P.periodShare * s.through) + EPS)
      return no('readings_contradict', `the readings contradict each other: the energy into the site and out of it do not agree${s.failed > most * s.through + EPS ? ` on ${s.d_out === 1 ? 'a day' : `${s.d_out} days`} with ${shareText(s.failed, s.through)} of the energy` : ''}. A flow that is not metered, or a meter to check`);
    return null;
  })();
  const unmetered = o.battery && (!s.n_bch || !s.n_bdis) ? no('battery_not_metered', 'a battery is recorded here, but its charge and discharge were not read. How much solar energy it took, and what it exported, is not known') : null;
  const beside = o.battery ? 'grid export and the battery were' : 'grid export was', leftOut = s.d_out ? `${s.d_out === 1 ? 'one day is' : `${s.d_out} days are`} left out because the readings contradict each other` : '';
  const notes = (...xs: (string | false | undefined)[]) => xs.filter(Boolean).join('; ') || undefined;
  const shown = <T>(value: T, note?: string, partial = false): Shown<T> => ({ value, ...(note ? { note } : {}), ...(partial ? { partial: true as const } : {}) });

  // Generation that was not read: whole days when whole days are missing, otherwise quarter hours of daylight.
  const seen = Math.min(daylight ? s.n_day / daylight : 1, s.gen + s.dark > 0 ? s.gen / (s.gen + s.dark) : 1), unseenDays = daylight / DAYLIGHT_INTERVALS - s.d_gen, partial = seen < P.supported - EPS;
  const gaps = daylight % DAYLIGHT_INTERVALS === 0 && daylight - s.n_day === unseenDays * DAYLIGHT_INTERVALS ? `${s.d_gen} of ${daylight / DAYLIGHT_INTERVALS} days` : `${s.n_day.toLocaleString('en-GB')} of the ${daylight.toLocaleString('en-GB')} quarter hours between 06:00 and 18:00`;
  const covers = s.n_day < daylight ? `covers ${gaps}; what is missing is not in this figure` : undefined;
  const missing = (needs: string) => no('generation_gaps', `generation was read on ${gaps} (needs ${s.gen > 0 ? needs : 'all of them where nothing was generated'}). ${s.dark > 1 ? `By the other meters, at least ${Math.round(s.dark)} kWh were generated in the rest. ` : ''}What is missing is not counted as zero`.replace(/^(generation was read) on(?= [\d,]+ of the )/, '$1 in'));

  /** "Nothing was generated" is only true when all of the day was read. */ const idle = !(s.gen > 0) && s.n_day < daylight;

  // Solar energy used on site, as a share and in kWh.
  const solar = ((): Withheld | null => {
    if (wrong) return wrong;
    if (unmetered) return unmetered;
    if (!s.n_gen) return no('no_readings', 'no generation data in the period');
    if (s.gen > 0 && !s.n_exp) return no('export_not_read', 'needs grid export for the same intervals as generation: none was read, so it is not known how much solar energy stayed on site');
    if (s.gen > 0 && !atLeast(s.g_pair, s.gen, P.supported)) return no('energy_not_supported', `needs grid export for the same intervals as generation: ${beside} read${s.d_out ? ' without a contradiction' : ''} for ${shareText(s.g_pair, s.gen)} of the solar energy (needs ${need}). A missing reading is not counted as zero`);
    if (s.stored > P.material * s.g_pair + EPS) return no('solar_in_battery', `solar energy also charged the battery, and it is not known where it went from there. At least ${shareText(Math.max(0, s.direct), s.g_pair)} of the solar energy was used directly`);
    if (s.split > P.material * s.g_pair + EPS) return no('solar_and_battery_mixed', 'solar energy and the battery were exported in the same quarter hours, and the meter cannot tell one from the other');
    return null;
  })();
  const direct = Math.max(0, s.direct), unread = s.gen > 0 && s.g_pair < s.gen - EPS && !s.d_out && `covers ${shareText(s.g_pair, s.gen)} of the solar energy; the rest has no reading of ${o.battery ? 'the export or the battery' : 'the export'}`;
  const solarNote = notes(covers, unread, leftOut);

  // Share of the consumption that the sun supplied.
  const load = ((): Figure<number> => {
    if (wrong) return wrong;
    if (unmetered) return unmetered;
    if (!s.n_cons) return no('consumption_not_read', 'no consumption data');
    if (!o.battery && !s.n_imp) return no('import_not_read', 'no grid import data');
    if (!atLeast(s.n_cons, expected, P.supported)) return no('consumption_gaps', `consumption was read in ${shareText(s.n_cons, expected)} of the quarter hours of the period (needs ${need}). What is missing is not counted as zero`);
    if (!(s.cons > 0)) return no('no_consumption', 'nothing was consumed');
    if (!atLeast(s.l_pair, s.cons, P.supported)) return no('energy_not_supported', `${o.battery ? 'the solar energy and the battery were' : 'grid import was'} read for ${shareText(s.l_pair, s.cons)} of the consumption (needs ${need}). A missing reading is not counted as zero`);
    if (o.battery && s.l_vague > P.material * s.l_pair + EPS) return no('solar_and_battery_mixed', 'solar energy, the grid and the battery were active in the same quarter hours in a way that the meters cannot tell apart');
    if (o.battery && s.l_battery > P.material * s.l_pair + EPS && s.l_stored > P.material * s.l_pair + EPS) return no('solar_in_battery', `solar energy also charged the battery, and it is not known how much of what the battery gave was solar. At least ${shareText(Math.max(0, s.l_solar), s.l_pair)} of the consumption was supplied directly by the sun`);
    return shown(Math.min(1, Math.max(0, s.l_solar / s.l_pair)), notes(s.l_pair < s.cons - EPS && !s.d_out && `covers ${shareText(s.l_pair, s.cons)} of the consumption`, leftOut,
      o.battery && s.l_battery > P.material * s.l_pair + EPS && 'what the battery gave is not counted as solar: it came from the grid, or from before the period'));
  })();

  // The bill of the whole installation. It needs no answer to the question where the energy in the battery came from.
  const bill = ((): SolarUse['wholeSystem'] => {
    if (wrong) return wrong;
    if (!s.n_cons) return no('consumption_not_read', 'no consumption data');
    if (!s.n_imp) return no('import_not_read', 'no grid import data');
    if (!s.n_exp && s.b_exp > 0) return no('export_not_read', 'no grid export data');
    if (!atLeast(s.n_cons, expected, P.supported)) return no('consumption_gaps', `consumption was read in ${shareText(s.n_cons, expected)} of the quarter hours of the period (needs ${need}). What is missing is not counted as zero`);
    for (const [known, all, name] of [[s.b_imp_known, s.b_imp, 'import'], [s.b_exp_known, s.b_exp, 'export']] as const)
      if (!atLeast(known, all, P.supported)) return no('energy_not_supported', `grid ${name} was not read in quarter hours that hold ${shareText(all - known, all)} of the energy that could have been ${name}ed. A missing reading is not counted as zero`);
    const least = Math.min(s.b_imp > 0 ? s.b_imp_known / s.b_imp : 1, s.b_exp > 0 ? s.b_exp_known / s.b_exp : 1, expected ? s.n_cons / expected : 1);
    return shown({ avoidedImportKwh: s.b_avoided, exportedKwh: s.b_exported }, notes(least < 1 - EPS && !s.d_out && `covers ${shareText(least, 1)} of the period; missing intervals are not counted as zero`, leftOut, !!unmetered && 'the readings could not be compared with those of the battery'));
  })();

  return { battery: o.battery, evidence, solarShare: load, wholeSystem: bill,
    selfConsumption: solar ?? (idle ? missing('') : !(s.gen > 0) ? no('no_generation', 'nothing was generated, so there is no share of it') : seen < P.partialShare - EPS ? missing(`${P.partialShare * 100} %`) : shown(Math.min(1, direct / s.g_pair), solarNote, partial)),
    solarEnergy: solar ?? (idle || seen <= P.partialMoney + EPS ? missing(`more than ${P.partialMoney * 100} %`) : shown({ usedKwh: direct, exportedKwh: s.credited }, solarNote, partial)) };
}

/** The money of either basis: kWh × import tariff + exported kWh × export credit, in minor units. It can be negative for the whole installation. */
export const energyValueMinor = (usedKwh: number, exportedKwh: number, importMinorPerKwh: number, exportMinorPerKwh: number): number => Math.round(usedKwh * importMinorPerKwh + exportedKwh * exportMinorPerKwh);
