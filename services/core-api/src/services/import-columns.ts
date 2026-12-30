// What the columns of an energy file say about its readings, before a single one is stored: in which unit they are, and whether they are
// readings at all (stage 1, F01 and F02 of the audit of C.11I). modules/energy-import.ts reads the values; the rules of the words are here.
//
// Units.  A file holds kWh (irradiation: kWh/m²). Anything else is refused with what to do, and nothing is converted: a conversion would be right only
//         as long as the heading, the unit column and the values agree, and that is what is in doubt. No unit is ever guessed from the size of a value.
// Marks.  A reading that its file calls a forecast, a plan or a simulation is refused, however that is written: a word, or yes in a column "forecast".
//         Estimated and calculated keep that mark; doubtful values are not taken over. What could mean either is asked about, not skipped.
// Before stage 1 a column "unit: MWh" and a column "forecast: yes" were listed as ignored, and an approved report said 0 kWh, or 96 kWh of a forecast.

export type Label = 'simulated' | 'suspect' | 'missing' | 'estimated' | 'calculated' | 'good';
export const ENERGY_CHANNELS = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'] as const;
export type EnergyChannel = (typeof ENERGY_CHANNELS)[number];
export type FileChannel = EnergyChannel | 'poa_irradiation';
const NAMES: [string, FileChannel][] = [['poa_irradiation', 'poa_irradiation'], ['poa', 'poa_irradiation'], ...ENERGY_CHANNELS.map((c) => [c, c] as [string, FileChannel])];

/** A heading or a cell as it is compared: small letters, words joined with one underscore. */
const plain = (s: string) => s.replace(/\uFEFF/g, '').replace(/([a-z])([A-Z][a-z]{2,})/g, '$1_$2').trim().toLowerCase().replace(/[\s_-]+/g, '_').replace(/^_|_$/g, '');

// ── units ──
const tight = (s: string) => plain(s).replace(/²|\^2/g, '2').replace(/[_.·*()[\]]/g, '');
const isKwh = (s: string) => /^(kwh|kwhs|kwhrs?|kilowatthours?)(ac|dc)?$/.test(tight(s));
const isKwhPerM2 = (s: string) => /^(kwh|kilowatthours?)(\/|per)?(m2|sqm|squaremet(re|er))$/.test(tight(s));
const POWER = new Set(['w', 'kw', 'mw', 'gw', 'wp', 'kwp', 'mwp', 'va', 'kva', 'mva', 'var', 'kvar', 'watt', 'watts', 'kilowatt', 'kilowatts', 'megawatt', 'megawatts']);
const ENERGY = new Set(['wh', 'mwh', 'gwh', 'twh', 'j', 'kj', 'mj', 'gj', 'tj', 'btu', 'mbtu', 'mmbtu', 'therm', 'therms', 'cal', 'kcal', 'vah', 'kvah', 'kvarh', 'watthour', 'watthours', 'megawatthour', 'megawatthours', 'gigawatthour', 'gigawatthours', 'joule', 'joules', 'kilojoules', 'megajoules', 'gigajoules']);
const OTHER = new Set(['a', 'ka', 'amp', 'amps', 'v', 'kv', 'volt', 'volts', 'hz', '%', 'percent', 'kwh/kwp']);
/** `irradiation`: energy on a square metre. It is the unit of poa_irradiation and of no other channel (stage 5: generation in kWh/m² was stored as kWh). */
type UnitKind = 'kwh' | 'irradiation' | 'power' | 'energy' | 'other';
/** The unit that a text names, or null when it is no unit. */
export function unitOf(text: string): UnitKind | null {
  const t = tight(text); if (!t) return null;
  if (isKwh(text)) return 'kwh';
  if (isKwhPerM2(text)) return 'irradiation';
  if (POWER.has(t) || /^(k|m)?w(\/|per)?m2$/.test(t)) return 'power';
  if (ENERGY.has(t) || /^(wh|mwh|mj|kj|j)(\/|per)?(m2|cm2|sqm)$/.test(t)) return 'energy';
  if (OTHER.has(t)) return 'other';
  return /^[a-z]*wh(\/|per|$)/.test(t) || /^(k|m|g)?(watt|joule)/.test(t) ? 'other' : null; // "kWh/15min": a unit, but not one that Tropos reads
}
const instead = (kind: UnitKind, channel: FileChannel | null) => (channel === 'poa_irradiation' ? 'convert the values first (kWh/m² for each interval), or take the column out'
  : kind === 'irradiation' ? 'this is the energy of the sun on a square metre, not the energy of the facility. Export the energy of each interval in kWh'
  : kind === 'power' ? 'this is power, not energy. Export the energy of each interval in kWh; Tropos does not turn power into energy' : 'convert the values first and write kWh, or export the file in kWh');

export interface Heading { /** The heading without its unit, as it is compared. */ name: string; channel: FileChannel | null; /** kWh is written in it. */ unit: UnitKind | null; /** A channel of Tropos in another unit. */ wrong: UnitKind | null }
/** Reads "Generation (kWh)", "generation_kwh", "Grid export [MWh]". Only the names of the channels are channels. */
export function readHeading(title: string): Heading {
  const h = plain(title), bracket = /^(.*?)_?[([]([^)\]]*)[)\]]$/.exec(h), tail = /^(.*)_([a-z]+(?:[_/](?:m2|m²))?)$/.exec(h);
  for (const [head, unit] of [[h, ''], ...(bracket ? [[bracket[1]!, bracket[2]!]] : []), ...(tail ? [[tail[1]!, tail[2]!]] : []), ...(/^(.+)kwh$/.test(h) ? [[h.slice(0, -3), 'kwh']] : [])] as [string, string][]) {
    const named = unit ? unitOf(unit) : null, name = head.replace(/_$/, ''), channel = NAMES.find(([n]) => n === name)?.[1] ?? null, kind = named === 'irradiation' && channel === 'poa_irradiation' ? 'kwh' : named;
    if (unit && !kind) continue;
    if (!unit) { if (channel) return { name, channel, unit: null, wrong: null }; continue; }
    // One letter after an underscore can be a phase ("consumption_a"); in brackets it is a unit.
    if (channel && tight(unit).length === 1 && !bracket && kind === 'other') continue;
    return { name, channel: kind === 'kwh' ? channel : null, unit: kind, wrong: channel && kind !== 'kwh' ? kind : null };
  }
  return { name: h, channel: null, unit: null, wrong: null };
}

const UNIT_WORDS = new Set(['unit', 'units', 'uom', 'einheit', 'einheiten', 'unidad', 'unite', 'unité']);
/** Short names of a channel, only where a unit or a mark is about it: "export_unit". */
const SHORT: Record<string, FileChannel> = { export: 'grid_export', import: 'grid_import', charge: 'battery_charge', discharge: 'battery_discharge', production: 'generation', pv: 'generation', solar: 'generation', load: 'consumption', demand: 'consumption', irradiation: 'poa_irradiation' };
const UNIT_FILLER = new Set(['of', 'engineering', 'eng', 'measure', 'measurement', 'energy', 'reading', 'readings', 'value', 'values', 'data', 'the', 'for', 'kwh']);
/** "unit", "Unit of measure", "generation_unit": what it governs. null: no unit column. "Rated power unit" and "unit price" are about something else. */
function unitColumn(title: string): { channel: FileChannel | null } | null {
  const h = plain(title).replace(/[()[\]:.]/g, ''), words = h.split('_');
  if (!words.some((w) => UNIT_WORDS.has(w))) return null;
  const rest = words.filter((w) => !UNIT_WORDS.has(w)).join('_'), about = rest.replace(/^(of|for)_/, ''), channel = NAMES.find(([n]) => n === about)?.[1] ?? SHORT[about] ?? null;
  return channel ? { channel } : !rest || rest.split('_').every((w) => UNIT_FILLER.has(w)) ? { channel: null } : null;
}

// ── marks ──
const WORDS: Record<Label, string[]> = {
  simulated: ['simulated', 'simulation', 'synthetic', 'demo', 'test', 'dummy', 'fictional', 'forecast', 'forecasts', 'forecasted', 'forecasting', 'predicted', 'prediction', 'predictions', 'projected', 'projection', 'budget', 'budgeted', 'planned', 'plan', 'expected', 'target', 'scheduled', 'day ahead', 'p50', 'p90',
    'prognose', 'prognosewert', 'vorhersage', 'simuliert', 'geplant', 'planwert', 'sollwert', 'pronóstico', 'pronostico', 'previsión', 'prevision', 'previsto', 'simulado', 'simulada', 'prévision', 'prévisions', 'simulé', 'simulée',
    'tmy', 'typical meteorological year', 'pvsyst', 'pvgis', 'helioscope', 'ai model', 'ml model'],
  suspect: ['suspect', 'suspicious', 'doubtful', 'questionable', 'bad', 'invalid', 'error', 'erroneous', 'faulty', 'uncertain', 'unreliable', 'rejected', 'not good', 'not valid', 'out of range', 'unverified', 'provisional', 'preliminary'],
  missing: ['missing', 'no data', 'nodata', 'not available', 'gap', 'offline', 'no communication'],
  estimated: ['estimated', 'estimate', 'estimation', 'est', 'interpolated', 'interpolation', 'extrapolated', 'extrapolation', 'modelled', 'modeled', 'substituted', 'substitute', 'filled', 'gap filled', 'imputed', 'assumed', 'approximate', 'approximated', 'geschätzt', 'ersatzwert', 'estimado', 'estimada', 'estimé', 'estimée'],
  calculated: ['calculated', 'computed', 'derived', 'aggregated'],
  good: ['good', 'ok', 'valid', 'validated', 'verified', 'normal', 'measured', 'measurement', 'metered', 'meter', 'actual', 'actuals', 'real', 'reported', 'raw', 'reading'],
};
const LABELS = new Map<string, Label>((Object.entries(WORDS) as [Label, string[]][]).flatMap(([label, words]) => words.map((w) => [w, label])));
/** "Budget 2026" is said of the same thing as "budget". */
const spoken = (cell: string) => { const s = plain(cell).replace(/_/g, ' ').replace(/[().,;:!?"']/g, '').trim(); return s.replace(/\b\d+\b/g, '').replace(/\s+/g, ' ').trim() || s; };
export const labelOf = (cell: string): Label | null => LABELS.get(spoken(cell)) ?? null;
/** Words that mean this wherever they stand in a sentence ("Estimated by the portal"). With a "no" or "not" in it, a sentence is not judged. */
const STRONG: [RegExp, Label][] = [[/\b(simulat\w*|synthetic|forecast\w*|predict\w*)\b/, 'simulated'], [/\b(estimat\w*|interpolat\w*|extrapolat\w*|gap filled)\b/, 'estimated']];
const NEGATED = /\b(no|not|non|never|without|un\w+)\b/;
/** "Estimated by the portal" speaks of the reading, "Estimated repair cost" of something else. */
const OF_THE_READING = /^((the )?(value|values|reading|readings|data)( is| was| are| were)? )?(estimat\w*|interpolat\w*|extrapolat\w*|gap filled)( (value|values|reading|readings|data|meter|generation|consumption|import|export|energy|kwh|production|by|from|due|because|using|with|for|after|since|during)\b.*)?$|\b(reading|readings|value|values|data)\b.*\b(estimat\w*|interpolat\w*|extrapolat\w*)\b/;
const phrase = (cell: string): Label | 'unclear' | null => { const s = spoken(cell), hit = STRONG.find(([re]) => re.test(s)); return !hit || (hit[1] === 'estimated' && !OF_THE_READING.test(s.replace(NEGATED, '').trim())) ? null : NEGATED.test(s) ? 'unclear' : hit[1]; };
/** A sentence that holds the word "forecast" may say that this is one, or that the day was better than one. The person who has the file knows. */
const sentence = (cell: string) => spoken(cell).split(' ').length > 2;
/** Said of equipment as often as of a reading ("Inverter status: error"): they count only in a column that is about the reading. */
const EQUIPMENT = new Set(['bad', 'error', 'erroneous', 'faulty', 'out of range', 'uncertain', 'filled', 'est', 'unverified', 'plan', 'scheduled']);
/** Said of a plan or of a trial. In a column that is not about the reading they are asked about: they may be the only sign that this is no reading. */
const PLAN = new Set(['planned', 'expected', 'target', 'budget', 'budgeted', 'test', 'projected']);

const YES = /^(yes|y|true|t|1(?:\.0+)?|x|on|ja|oui|si|sí|wahr|vrai|✓|✔|☑|√)$/i, NO = /^(no|n|false|f|0(?:\.0+)?|off|nein|non|falsch|faux|✗|✘|☐|-)$/i;
const FILLER = new Set(['is', 'flag', 'flags', 'data', 'reading', 'readings', 'value', 'values', 'pv', 'solar', 'energy', 'power', 'the', 'row', 'record', 'interval', 'marker', 'indicator', 'or', 'yes', 'no', 'y', 'n', 'actual', 'actuals', 'code', 'status', 'type']);
const QUALITY = /^((data|reading|value|record|interval)_)?(quality|validity)(_(flag|code|status))?$/;
const KIND = /^((data|reading|read|value|record|interval|measurement)_)?(source|origin|provenance|status|state|type|kind|scenario|version|basis|category|class|series|case)(_(flag|code|status))?$/;

/** Columns about something else than the reading: who, what and where, the weather, the price, an event. "Customer: Target" and "Outage type: planned" say
 *  nothing about it. That the whole file is a simulation can still stand there ("Device: Simulator"). */
const OTHER_THING = /(^|_)(device|equipment|inverter|asset|customer|client|tenant|owner|building|house|apartment|site|facility|plant|location|address|city|parish|market|maintenance|service|outage|event|weather|price|tariff|contract|supplier|operator|installer|name|model|serial|colour|color)(_|$)/;
const WEATHER = /(^|_)(weather|wetter|clima|meteo|rain|cloud|wind|temperature)(_|$)/;

/** A number by which the values of the file still have to be multiplied. */
const SCALE = /^(multiplier|scale|scaling|factor|(scale|scaling|meter|conversion|pulse|ct|vt|pt)_(factor|ratio|constant|multiplier))$/;

type Column = { i: number; title: string; channel: FileChannel | null; how: 'quality' | 'kind' | 'flag' | 'telling'; /** What yes means in a flag. */ says: Label; /** "Valid": it is the no that says something. */ inverted?: true };
export interface ColumnRules {
  /** What is wrong with the file as a whole, with the line it is about. */ problems: { line: number; message: string }[];
  /** Columns that were understood; the others are listed as ignored. */ understood: Set<number>;
  /** What the columns say about one row: for all of it, and for one channel. Or why it cannot be taken. */
  read(cells: string[]): { problem: string; once: string } | { row: Set<Label>; channels: Map<FileChannel, Set<Label>> };
}

const quote = (s: string) => `"${s.trim().slice(0, 30)}"`;
/** `others`: the columns that are neither the time nor a channel, nor read by the strict rules of an export of Tropos. */
export function readColumns(titles: string[], headings: Heading[], headerLine: number, rows: { cells: string[]; line: number }[], others: number[]): ColumnRules {
  const problems: ColumnRules['problems'] = [], understood = new Set<number>(), columns: Column[] = [];
  const cell = (r: { cells: string[] }, i: number) => (r.cells[i] ?? '').trim();
  // The same channel once more in another unit, beside a heading that says kWh, is an extra column and is listed as ignored. Beside one without a unit it is a contradiction.
  headings.forEach((h, i) => { const channel = NAMES.find(([n]) => n === h.name)?.[1] ?? null;
    // Power is another quantity than energy, and nobody takes one for the other: beside a channel in kWh it is listed as ignored, like every other column (stage 1).
    if (h.wrong === 'power' && headings.some((x) => x.channel && x.unit === 'kwh')) return;
    if (h.wrong && !headings.some((x) => x.channel === channel && x.unit === 'kwh')) problems.push({ line: headerLine, message: `${quote(titles[i]!)} is not in kWh: ${instead(h.wrong, channel)}` }); });
  // A line of units below the headings is no reading.
  const first = rows[0];
  if (first && first.cells.filter((x) => x.trim()).length > 1 && first.cells.every((x, i) => !x.trim() || unitOf(x) != null || !headings[i]?.channel && !/\d/.test(x)) && headings.some((h, i) => h.channel && unitOf(cell(first, i)) != null)) {
    const at = headings.findIndex((h, i) => h.channel && unitOf(cell(first, i)) != null);
    problems.push({ line: first.line, message: `this line holds units (${quote(cell(first, at))}), not a reading. Write the unit in the heading, for example "Generation (kWh)", and take this line out${unitOf(cell(first, at)) === 'kwh' || headings[at]!.channel === 'poa_irradiation' && unitOf(cell(first, at)) === 'irradiation' ? '' : `; ${instead(unitOf(cell(first, at))!, headings[at]!.channel)}`}` });
    return { problems, understood, read: () => ({ row: new Set(), channels: new Map() }) };
  }
  for (const i of others) {
    const title = titles[i]!, h = headings[i]!; if (!title.trim() && rows.every((r) => !cell(r, i))) continue;
    // ── a unit
    const unit = unitColumn(title), named = unit != null, about = /unit|uom|einheit|unidad/.test(plain(title)) && !named;
    // "Global radiation unit" beside "Global radiation": the unit of a column that is not imported.
    if (about) { const of = plain(title).split('_').filter((w) => !UNIT_WORDS.has(w)).join('_'); if (of && headings.some((x, k) => k !== i && !x.channel && x.name === of)) continue; }
    const seen = new Map<string, { kind: UnitKind | null; line: number; text: string }>();
    for (const r of rows) { const t = cell(r, i); if (t && !seen.has(plain(t))) seen.set(plain(t), { kind: unitOf(t), line: r.line, text: t }); if (seen.size > 50) break; }
    const said = [...seen.values()], units = said.filter((x) => x.kind && (named || (tight(x.text).length > 1 && x.kind !== 'other' && (!about || x.kind === 'energy')))), scaled = SCALE.test(h.name) ? said.find((x) => Number(x.text) !== 1) : undefined;
    if (scaled) { problems.push({ line: scaled.line, message: `${quote(title)} says ${quote(scaled.text)}. If the values of this file still have to be multiplied by it, multiply them first and write the energy in kWh; if they already are, or if it is about something else, take the column out` }); understood.add(i); continue; }
    if (named || units.length) {
      if (named && unit.channel && !headings.some((x) => x.channel === unit.channel)) continue; // about a channel that is not in the file
      for (const x of said) {
        const about = unit?.channel ? [unit.channel] : headings.flatMap((h) => h.channel ?? []);
        if (x.kind === 'kwh' || (x.kind === 'irradiation' && about.length > 0 && about.every((c) => c === 'poa_irradiation'))) continue;
        if (x.kind) problems.push({ line: x.line, message: `${quote(title)} says ${quote(x.text)}, not kWh: ${instead(x.kind, unit?.channel ?? null)}` });
        // "Unit: Chiller 2" beside headings that say kWh is a part of the building. What could be a unit in another spelling is asked about.
        else if (named && !unit.channel && !/w|joule|cal|btu|therm|°|\//i.test(x.text) && headings.every((h) => !h.channel || h.unit === 'kwh')) continue;
        else if (named) problems.push({ line: x.line, message: `${quote(title)} says ${quote(x.text)}, which Tropos does not know as a unit of energy. Write kWh if the readings are in kWh; if the column is about something else, give it another heading or take it out` });
      }
      understood.add(i); if (named || about || said.every((x) => x.kind)) continue;
    }
    // ── a mark: for the whole row, or for the channel that the heading names
    const bare = h.name.replace(/[?()[\]:.]/g, ''), own = NAMES.find(([n]) => bare.startsWith(`${n}_`)), rest = own ? bare.slice(own[0].length + 1) : bare, channel = own?.[1] ?? null;
    const words = rest.replace(/[/|+&]/g, '_').split('_').filter(Boolean), marks = words.map((w) => labelOf(w)), strong = marks.find((m) => m && m !== 'good') ?? null;
    if (WEATHER.test(rest)) continue;
    const other = OTHER_THING.test(rest) && !KIND.test(rest);
    const yesOrNo = said.length > 0 && said.every((x) => YES.test(x.text) || NO.test(x.text));
    const flagged = strong != null && words.every((w, k) => (marks[k] && marks[k] !== 'good') || FILLER.has(w)) && (yesOrNo || !EQUIPMENT.has(words.join(' ')));
    if (yesOrNo && /^((is|data|reading|value)_)*(valid|validated|verified|good|ok)(_(data|reading|value|flag))*$/.test(rest)) columns.push({ i, title, channel, how: 'flag', says: 'suspect', inverted: true });
    else if (QUALITY.test(rest)) columns.push({ i, title, channel, how: 'quality', says: 'suspect' });
    else if (flagged) {
      // "Expected (kWh)" or a column of other numbers is a second series beside the readings: listed as ignored, and never mistaken for them.
      if (h.unit != null || (said.length && said.every((x) => /^[+-]?[\d.,]+$/.test(x.text)) && said.some((x) => ![0, 1].includes(Number(x.text))))) continue;
      columns.push({ i, title, channel, how: 'flag', says: strong });
    } else if (KIND.test(rest) || KIND.test(rest.replace(/^actual_or_|^a\/f_/, ''))) {
      // Letters are asked about when they can be the marks of a meter (A actual, E estimated); P and O are peak and off-peak, S is a class of customer.
      const letters = said.filter((x) => /^[a-z]$/i.test(x.text)).map((x) => x.text.toLowerCase()), code = !/category|class/.test(rest) && letters.some((x) => 'efsp'.includes(x)) && letters.every((x) => 'aefmnprsv'.includes(x));
      if (said.some((x) => (labelOf(x.text) && !EQUIPMENT.has(spoken(x.text))) || phrase(x.text)) || code) columns.push({ i, title, channel, how: 'kind', says: 'suspect' });
    } else if (other && !said.some((x) => STRONG[0]![0].test(spoken(x.text)))) continue;
    else if (said.some((x) => { const l = labelOf(x.text); return (l && l !== 'good' && l !== 'missing' && !EQUIPMENT.has(spoken(x.text))) || (phrase(x.text) && phrase(x.text) !== 'unclear'); }) || (rows.length > 50 && seen.size > 50)) columns.push({ i, title, channel: null, how: 'telling', says: 'suspect' });
  }
  for (const c of columns) if (c.how !== 'telling' || rows.some((r) => phrase(cell(r, c.i)) || labelOf(cell(r, c.i)))) understood.add(c.i);
  // F alone in a column "forecast" may be "false" or "forecast". With T beside it, it is false; with A beside it, forecast.
  const letters = new Map(columns.map((c) => [c.i, new Set(rows.map((r) => cell(r, c.i).toLowerCase()).filter((x) => /^[a-z]$/.test(x)))]));
  const yesNo = new Set(columns.filter((c) => rows.some((r) => { const t = cell(r, c.i); return t.length > 1 && (YES.test(t) || NO.test(t)); })).map((c) => c.i));
  const planned = (c: Column, t: string) => `${quote(c.title)} says ${quote(t)}. If it means that these readings are planned, expected, simulated or a test, they cannot be imported as real ones. If the column is about something else, take it out`;
  const ask = (c: Column, t: string) => /plan|budget|target|expected|forecast|simulat|test|demo|projected|scheduled|ahead/.test(`${plain(c.title)} ${plain(t)}`) ? planned(c, t) : `${quote(c.title)} says ${quote(t)}, which Tropos does not know. If it means that the readings are estimated or doubtful, write "estimated" or "suspect" instead; a forecast or a plan cannot be imported. If it says nothing about how good they are, take the column out`;
  const judge = (c: Column, t: string): Label | null | 'ask' => {
    if (!t) return null;
    const l = labelOf(t), p = phrase(t), at = letters.get(c.i)!;
    if (c.how === 'flag') {
      if (/^f$/i.test(t)) return at.has('t') || yesNo.has(c.i) ? null : at.has('a') ? 'simulated' : 'ask';
      if (/^a$/i.test(t) && at.has('f')) return 'good';
      if (YES.test(t)) return c.inverted ? null : c.says === 'simulated' && !/forecast|predict|simulat|synthetic|prognos|pron[oó]stic|pr[eé]visi|vorhersage/.test(plain(c.title)) ? 'ask' : c.says; if (NO.test(t)) return c.inverted ? c.says : null;
      return l ?? (p === 'unclear' || p == null ? 'ask' : p);
    }
    if (c.how === 'quality') return l ?? (p && p !== 'unclear' ? p : 'ask');
    if (c.how === 'kind') return /^[efsp]$/i.test(t) ? 'ask' : EQUIPMENT.has(spoken(t)) ? null : l === 'missing' ? null : l ?? (p === 'unclear' ? 'ask' : p);
    if (PLAN.has(spoken(t)) || (sentence(t) && p === 'simulated')) return 'ask';
    return EQUIPMENT.has(spoken(t)) || l === 'good' || l === 'missing' ? null : l ?? (p === 'unclear' ? null : p);
  };
  return { problems, understood, read(cells) {
    const row = new Set<Label>(), channels = new Map<FileChannel, Set<Label>>();
    for (const c of columns) {
      const t = (cells[c.i] ?? '').trim(), v = judge(c, t);
      if (v === 'ask') return { problem: ask(c, t), once: `${c.i} ${t}` };
      if (v === 'simulated') return { problem: `${quote(c.title)} says ${quote(t)}: this reading is simulated or planned; it cannot be imported as a real one. Export the readings that were taken, without the forecast`, once: '' };
      if (v) (c.channel ? channels.get(c.channel) ?? channels.set(c.channel, new Set()).get(c.channel)! : row).add(v);
    }
    return { row, channels };
  } };
}
