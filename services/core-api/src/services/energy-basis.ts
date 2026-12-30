// Which readings count, and where each channel of a reading came from: the one place for both (C.11A).
//
// A row of energy_intervals holds seven channels. Its source, quality and provider are those of the row; a channel that came from somewhere
// else has its own entry in channel_provenance (migration 0024). Every figure asks here for the provenance and the quality of its OWN channel.
// Before C.11A the page judged the row, the chart judged nothing and the report added up everything: one facility had three figures.
//
//   usable     the channel has a value, and it is neither missing nor suspect
//   in service from the first to the last day of operation, on the facility's own calendar. What was read before or after is kept and
//              exported, and is in no figure
import { DAYLIGHT_HOURS, intervalRank, type IntervalQuality, type IntervalSource } from '@tropos/shared';

type Row = Record<string, unknown>;
export const CHANNELS = [['generation', 'generation_kwh'], ['consumption', 'consumption_kwh'], ['grid_import', 'grid_import_kwh'], ['grid_export', 'grid_export_kwh'],
  ['battery_charge', 'battery_charge_kwh'], ['battery_discharge', 'battery_discharge_kwh'], ['poa_irradiation', 'poa_irradiation_kwh_m2']] as const;
export type Channel = (typeof CHANNELS)[number][0];
export interface Mark { source: IntervalSource; quality: IntervalQuality; provider: string }

const entryOf = (col: string) => CHANNELS.find(([, c]) => c === col)![0];
/** SQL: the quality and the source of one channel. `a`: alias of energy_intervals, with its point. */
export const qualityOf = (col: string, a = '') => `coalesce(${a}channel_provenance->'${entryOf(col)}'->>'quality', ${a}quality)`;
export const originOf = (col: string, a = '') => `coalesce(${a}channel_provenance->'${entryOf(col)}'->>'source', ${a}source)`;
export const countable = (col: string, a = '') => `${qualityOf(col, a)} NOT IN ('missing','suspect')`;
/** SQL: the value of a channel, or NULL when it does not count. */
export const usable = (col: string, a = '') => `CASE WHEN ${countable(col, a)} THEN ${a}${col} END`;
/** SQL: a reading with every channel that it holds. False for a gap, and when one of its channels is doubtful. */
export const WHOLE = `CASE WHEN channel_provenance = '{}'::jsonb THEN quality NOT IN ('missing','suspect') ELSE (${CHANNELS.map(([, c]) => `(${c} IS NOT NULL AND ${countable(c)})`).join(' OR ')}) AND NOT (${CHANNELS.map(([k, c]) => `(${qualityOf(c)} = 'suspect' AND (${c} IS NOT NULL OR channel_provenance ? '${k}' OR quality = 'suspect'))`).join(' OR ')}) END`;
/** SQL: a reading with at least one channel that counts. */
export const RECEIVED = `CASE WHEN channel_provenance = '{}'::jsonb THEN quality NOT IN ('missing','suspect') ELSE (${CHANNELS.map(([, c]) => `(${c} IS NOT NULL AND ${countable(c)})`).join(' OR ')}) END`;
/** SQL: a quarter hour that arrived, and in which a meter of this facility is silent although there was something to read (stage 1, F04): the export
 *  while the sun or the battery gave energy, the import while energy was used, the generation by day, the consumption at any time. `has`: the
 *  channels that this facility reports in the period; one that it does not have is not a gap. `hour`: the hour at the facility, as SQL. */
export function silentMeter(has: Partial<Record<Channel, number | null>>, hour: string): string {
  const u = (k: Channel) => usable(CHANNELS.find(([c]) => c === k)![1]), gone = (k: Channel, when = 'true') => (has[k] ? [`(${u(k)} IS NULL AND ${when})`] : []);
  const list = [...gone('generation', `${hour} BETWEEN ${DAYLIGHT_HOURS.from} AND ${DAYLIGHT_HOURS.to - 1}`), ...gone('consumption'), ...gone('grid_export', `(${u('generation')} > 0 OR ${u('battery_discharge')} > 0)`), ...gone('grid_import', `(${u('consumption')} > 0 OR ${u('battery_charge')} > 0)`)];
  return list.length ? `(${list.join(' OR ')})` : 'false';
}
/** The channels of which a period has usable readings, from the evidence of its summary. */
export const channelsOf = (e: { readings: { generation: number; consumption: number; gridImport: number; gridExport: number } } | null | undefined): Partial<Record<Channel, number>> => (e ? { generation: e.readings.generation, consumption: e.readings.consumption, grid_import: e.readings.gridImport, grid_export: e.readings.gridExport } : {});
/** SQL: read while the facility was in service. `i`: alias of energy_intervals, `e`: of energy_sites. */
export const inService = (i: string, e: string) => `${e}.commissioned_on IS NOT NULL AND (${i}.interval_start AT TIME ZONE ${e}.timezone)::date BETWEEN ${e}.commissioned_on AND coalesce(${e}.closed_on, 'infinity'::date)`;

/** The provenance of one channel of a row. */
export function markOf(r: Row, channel: Channel): Mark {
  const own = ((r.channel_provenance ?? {}) as Partial<Record<Channel, Partial<Mark>>>)[channel] ?? {};
  return { source: (own.source ?? r.source ?? 'measured') as IntervalSource, quality: (own.quality ?? r.quality ?? 'good') as IntervalQuality, provider: String(own.provider ?? r.provider ?? '') };
}

type Values = Partial<Record<Channel, number | null>>;
/** What an import brings for one interval. A channel that the file does not have is not in `values`; a blank cell is null. */
export interface Incoming { values: Values; marks: Partial<Record<Channel, Mark>>; row: Mark }
export interface Held extends Incoming { values: Record<Channel, number | null> }
export interface Merged extends Held { outcome: 'corrected' | 'unchanged' | 'kept'; /** A stronger reading received or changed a channel. */ filled: boolean }

export const held = (r: Row): Held => ({
  values: Object.fromEntries(CHANNELS.map(([k, c]) => [k, r[c] == null ? null : Number(r[c])])) as Held['values'],
  marks: Object.fromEntries(CHANNELS.map(([k]) => [k, markOf(r, k)])), row: { source: r.source as IntervalSource, quality: r.quality as IntervalQuality, provider: String(r.provider) },
});
const rankOf = (m: Mark) => intervalRank(m.source, m.quality, m.provider);
const equal = (a: Mark, b: Mark) => a.source === b.source && a.quality === b.quality && a.provider === b.provider;

/**
 * What an interval holds after an import. The rule of precedence (intervalRank) decides for EACH channel, against the provenance of that channel:
 * - a weaker or equal value is replaced, also by a blank cell: the file is the newer statement about its own columns;
 * - a stronger value stays, and is counted as kept;
 * - a channel that the file does not have keeps its value and its provenance. Simulated ones go when real readings arrive.
 */
export function mergeInterval(e: Held, u: Incoming): Merged {
  const stronger = rankOf(e.row) > rankOf(u.row), row = stronger ? e.row : u.row; // the row keeps the mark of its strongest part
  const values = {} as Held['values'], marks: Held['marks'] = {}; let refused = false, changed = false;
  for (const [k] of CHANNELS) {
    const old = e.marks[k] ?? e.row, had = e.values[k], given = k in u.values, now = u.marks[k] ?? u.row, next = u.values[k] ?? null;
    let value = had, mark = old;
    if (given && (had == null || rankOf(old) <= rankOf(now))) {
      if (next != null || had != null) { value = next; mark = next == null ? row : now; } else mark = stronger ? old : row;
    } else if (given && next != null) refused = true;
    if (!given && !stronger && rankOf(old) === 0) value = null;
    if (value == null) mark = stronger && k in e.marks && had == null ? old : row;
    if (value !== had || (value != null && !equal(mark, old))) changed = true;
    values[k] = value; marks[k] = mark;
  }
  if (!stronger && !equal(e.row, u.row) && CHANNELS.every(([k]) => values[k] == null)) changed = true; // a gap that is now somebody else's gap
  return { values, marks, row, outcome: !changed && !refused ? 'unchanged' : stronger ? 'kept' : 'corrected', filled: stronger && changed };
}

/** Only what differs from the row: the form in which channel_provenance is stored. */
export const entries = (m: Pick<Merged, 'values' | 'marks' | 'row'>) =>
  Object.fromEntries(CHANNELS.flatMap(([k]) => (m.marks[k] && !equal(m.marks[k]!, m.row) && (m.values[k] != null || m.marks[k]!.quality === 'suspect') ? [[k, m.marks[k]]] : [])));
