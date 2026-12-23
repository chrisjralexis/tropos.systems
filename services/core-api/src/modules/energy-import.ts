// Energy data onboarding without a manufacturer API: validated CSV import, and interval export with provenance.
//
// Import rules (docs/53-energy-data.md):
// • Columns: timestamp + any of generation/consumption/grid_import/grid_export/battery_charge/battery_discharge (kWh)
//   and poa_irradiation (kWh/m²). Interval energy, or cumulative registers (mode=cumulative) differenced per row.
// • Timestamps: ISO 8601 with an offset, or local time interpreted in the site's IANA time zone. Each row must
//   start on the interval boundary. Duplicate timestamps in a file are rejected; out-of-order rows are fine.
// • Empty cells are missing (NULL), never zero. Negative interval values are rejected. A cumulative register
//   that goes down is a meter reset/replacement: that interval is recorded as missing, not as a negative value.
// • 15-minute rows are stored as "reported" (customer/portal export). Hourly rows are split into four quarters
//   and stored as "calculated" — never presented as measured 15-minute data.
// • Existing intervals from a live connector ("measured") are never overwritten; earlier imports may be
//   corrected (counted and audited). A dry run returns the validation report without writing.
// • C.10.8, before the first pilot: what cannot be true is refused with the line and the reason, never repaired by a guess: a comma as
//   decimal sign ("1,5" used to be stored as 15), a day or an hour that does not exist, a time in the future, a value that the panels
//   cannot produce (Wh written as kWh). What is true but does not count, or is lost, is said as a warning before anything is written.
import type { Hono } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Deps, Env } from './common';
import { audit, iso, num, queryParams, requireAuth, localStart } from './common';
import { hasPerm, siteAllowed, ctxFor } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { CsvParseError, readCsvTable, zoneOffsetMinutes, DEFAULT_TIMEZONE, localPeriod } from '@tropos/shared';

type Row = Record<string, unknown>;
const METRICS = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'] as const;
type Metric = (typeof METRICS)[number];
export const MAX_IMPORT_ROWS = 100_000;

export interface ParsedInterval { start: number; values: Partial<Record<Metric, number | null>>; poa: number | null; source: 'reported' | 'calculated' | 'estimated'; quality: 'good' | 'missing' }
export interface ImportReport { rows: number; intervals: number; firstInterval: string | null; lastInterval: string | null; errors: { line: number; message: string }[]; resets: number; missingCells: number; hourly: boolean;
  /** All problems found; `errors` lists the first 200. */ errorCount: number;
  /** Nothing is wrong with the file, but a person should know this before importing it. */ warnings: { code: 'short_rows' | 'register_gaps' | 'before_service' | 'not_in_service'; message: string }[];
  /** Local days with at least one interval, and those with all expected intervals. */ days: { covered: number; complete: number }; /** First and last interval on the facility's own clock. */ firstLocal: string | null; lastLocal: string | null; timezone: string;
  /** Energy channels found in the header (only these are written). */ columns: string[]; /** Header columns that were not recognised and are ignored. */ ignoredColumns: string[] }

/** The offset of a zone, asked once for each day: a file has up to 100,000 rows, and only on two days of a year the answer changes within the day. */
const offsets = new Map<string, number | null>();
function offsetAt(zone: string, t: number): number {
  const day = Math.floor(t / 86_400_000), key = `${zone} ${day}`; let o = offsets.get(key);
  if (o === undefined) {
    const a = zoneOffsetMinutes(zone, new Date(day * 86_400_000)), b = zoneOffsetMinutes(zone, new Date((day + 1) * 86_400_000));
    if (offsets.size > 20_000) offsets.clear();
    offsets.set(key, o = a === b ? a : null);
  }
  return o ?? zoneOffsetMinutes(zone, new Date(t));
}
const wall = (t: number, zone: string) => t + offsetAt(zone, t) * 60_000; // the clock on the wall, as if it were UTC
export function parseTimestamp(s: string, zone: string): number | null { const r = readTimestamp(s, zone); return typeof r === 'number' ? r : null; }
/** The instant, or what is wrong with it. */
function readTimestamp(s: string, zone: string): number | string {
  const v = s.trim(), m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|z|[+-]\d{2}:?\d{2})?$/);
  if (!m) return `unreadable timestamp "${v.slice(0, 40)}": write 2026-11-01 08:00 (year, month, day), or 2026-11-01T08:00:00-04:00`;
  const naive = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0)), back = new Date(naive).toISOString();
  if (back.slice(0, 19) !== `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] ?? '00'}`) return `"${v}" does not exist: no such day or hour`;
  if (m[7] && /[1-9]/.test(m[7])) return `"${v}" has a fraction of a second: an interval starts on the full minute`;
  const z = m[8];
  if (z) {
    if (/z/i.test(z)) return naive;
    const minutes = +z.slice(1, 3) * 60 + +z.slice(-2);
    if (+z.slice(-2) > 59 || minutes > 14 * 60) return `"${v}": there is no time zone with the offset ${z}`; // the clocks of the world go from -12:00 to +14:00
    return naive - (z[0] === '-' ? -1 : 1) * minutes * 60_000;
  }
  // Local wall time in the site's zone → UTC. The second pass settles the hours around a change of the clocks (as localMidnightUtc does).
  let t = naive - offsetAt(zone, naive) * 60_000; t = naive - offsetAt(zone, t) * 60_000;
  if (wall(t, zone) !== naive) return `"${v}" does not exist in ${zone}: the clocks were set forward`;
  // Check both neighbouring offsets, including zones whose clocks change by half an hour.
  for (const o of [offsetAt(zone, t - 86_400_000), offsetAt(zone, t + 86_400_000)]) {
    const alternate = naive - o * 60_000;
    if (alternate !== t && wall(alternate, zone) === naive) return `"${v}" is ambiguous in ${zone}. The clocks were set back in this hour: write its times with their offset`;
  }
  return t;
}

/** A number, or null, or 'comma' when a comma in it can be read in two ways. "1,5" is one and a half for half of the world. */
export function parseNumber(cell: string): number | null | 'comma' {
  const v = cell.trim();
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v)) return Number(v);
  if (/^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(v) || /^[+-]?\d{1,3}(,\d{3}){2,}$/.test(v)) return Number(v.replace(/,/g, '')); // 1,234.5 and 1,234,567: only one reading
  return v.includes(',') ? 'comma' : null;
}

export interface ImportOptions { zone: string; intervalMinutes: 15 | 60; mode: 'interval' | 'cumulative'; /** Nothing later than this. */ now?: number;
  /** Installed DC power: a yardstick for a wrong unit. */ dcKwp?: number | null; /** First day of service (YYYY-MM-DD); null: not in service; undefined: not looked at. */ inServiceOn?: string | null }
export function parseEnergyCsv(text: string, opts: ImportOptions): { intervals: ParsedInterval[]; report: ImportReport } {
  const report: ImportReport = { rows: 0, intervals: 0, firstInterval: null, lastInterval: null, errors: [], resets: 0, missingCells: 0, hourly: opts.intervalMinutes === 60, columns: [], ignoredColumns: [], errorCount: 0, warnings: [], days: { covered: 0, complete: 0 }, firstLocal: null, lastLocal: null, timezone: opts.zone };
  const err = (line: number, message: string) => { report.errorCount++; if (report.errors.length < 200) report.errors.push({ line, message }); };
  let table: ReturnType<typeof readCsvTable>;
  try { table = readCsvTable(text); } catch (e) {
    if (!(e instanceof CsvParseError)) throw e;
    err(e.line, e.message); return { intervals: [], report };
  }
  const { header: titles, headerLine, rows } = table;
  report.rows = rows.length;
  if (!titles.length) { err(1, 'empty file'); return { intervals: [], report }; }
  const header = titles.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_').replace(/_?[([]?kwh(\/m2|_m2)?[)\]]?$/, ''));
  const timestamps = header.map((h, i) => ['timestamp', 'interval_start', 'interval_start_utc', 'time', 'datetime'].includes(h) ? i : -1).filter((i) => i >= 0);
  const tsCol = timestamps[0] ?? -1;
  if (timestamps.length > 1) err(headerLine, 'two timestamp columns; keep one');
  if (header.filter((h) => h === 'poa' || h === 'poa_irradiation').length > 1) err(headerLine, 'two irradiation columns; keep one');
  // Tropos's own export (GET …/intervals.csv). What it calls simulated, doubtful, estimated or calculated must not come back as a reading of a portal.
  const own = header[tsCol] === 'interval_start_utc', zone = own ? 'UTC' : opts.zone;
  const [qualityCol, sourceCol, channelsCol] = ['quality', 'source', 'channel_provenance'].map((k) => {
    if (own && header.filter((h) => h === k).length > 1) err(headerLine, `two ${k} columns; keep one`);
    return own ? header.indexOf(k) : -1;
  }) as [number, number, number];
  if (tsCol < 0) err(headerLine, titles.length === 1 && titles[0]!.includes(';') ? 'the columns are separated by semicolons; save the file with commas' : 'missing timestamp column (timestamp | interval_start)');
  const cols = METRICS.map((m) => [m, header.indexOf(m)] as const).filter(([, i]) => i >= 0);
  const poaCol = header.findIndex((h) => h === 'poa_irradiation' || h === 'poa');
  report.columns = [...cols.map(([m]) => m as string), ...(poaCol >= 0 ? ['poa_irradiation'] : [])];
  report.ignoredColumns = titles.filter((_, i) => i !== tsCol && i !== poaCol && !cols.some(([, c]) => c === i)).map((h) => h.trim()).filter(Boolean).slice(0, 20);
  for (const [m, i] of cols) if (header.indexOf(m, i + 1) >= 0) err(headerLine, `two columns for ${m}: "${titles[i]!.trim()}" and "${titles[header.indexOf(m, i + 1)]!.trim()}"; keep one`);
  const otherUnit = titles.filter((h) => METRICS.some((m) => h.trim().toLowerCase().replace(/\s+/g, '_').startsWith(m)) && /[_\s([](wh|mwh|gwh|w|kw|mw)[)\]]?$/i.test(h.trim()));
  if (!cols.length && tsCol >= 0) err(headerLine, `no energy columns; expected any of ${METRICS.join(', ')} (kWh)${otherUnit.length ? `. "${otherUnit[0]!.trim()}" is not in kWh: convert the values first` : ''}`);
  if (report.errors.length) return { intervals: [], report };
  if (rows.length > MAX_IMPORT_ROWS) { err(headerLine, `more than ${MAX_IMPORT_ROWS} rows; split the file`); return { intervals: [], report }; }
  const step = opts.intervalMinutes * 60_000;
  const parsed: { line: number; t: number; vals: Partial<Record<Metric, number | null>>; poa: number | null; source: ParsedInterval['source'] }[] = [];
  const seen = new Map<number, number>();
  const generationLimit = opts.dcKwp ? 2 * opts.dcKwp * (opts.intervalMinutes / 60) : Infinity; // twice the installed power: more is not weather
  const tooMuch = (v: number | null | undefined) => (v != null && v > generationLimit ? `generation: ${v} kWh in ${opts.intervalMinutes} minutes is more than twice what ${opts.dcKwp} kWp can produce. Are the values in Wh, or is the facility's capacity wrong?` : null);
  const lastUsed = Math.max(poaCol, ...cols.map(([, i]) => i)); let short = 0;
  rows.forEach(({ cells: r, line, problem }) => {
    if (problem) return err(line, problem);
    if (r.length <= lastUsed) short++;
    // The row's own provenance, and that of a channel which came from somewhere else (migration 0024): consumption=measured/good/csv_import.
    const quality = qualityCol >= 0 ? (r[qualityCol] ?? '').trim() : 'good', source = sourceCol >= 0 ? (r[sourceCol] ?? '').trim() : 'reported', channels = new Map<string, [string, string]>();
    for (const entry of channelsCol >= 0 ? (r[channelsCol] ?? '').trim().split(/\s+/).filter(Boolean) : []) {
      const c = entry.match(/^([a-z_]+)=([a-z]+)\/([a-z]+)\/[A-Za-z0-9._-]*$/);
      if (!c) return err(line, `unknown channel_provenance "${entry.slice(0, 40)}" in an export of Tropos`);
      channels.set(c[1]!, [c[2]!, c[3]!]);
    }
    const all = [[source, quality] as const, ...channels.values()];
    if (all.some(([, x]) => x === 'simulated')) return err(line, 'this reading is simulated; it cannot be imported as a real one');
    const strange = all.find(([, x]) => !['good', 'missing', 'suspect'].includes(x)); if (strange) return err(line, `unknown quality "${strange[1].slice(0, 20)}" in an export of Tropos`);
    const odd = all.find(([x]) => !['measured', 'reported', 'calculated', 'estimated'].includes(x)); if (odd) return err(line, `unknown source "${odd[0].slice(0, 20)}" in an export of Tropos`);
    const doubtful = (channel: string) => (channels.get(channel)?.[1] ?? quality) !== 'good', used = new Set<string>();
    const t = readTimestamp(r[tsCol!] ?? '', zone);
    if (typeof t === 'string') return err(line, t);
    if (t % step !== 0) return err(line, `timestamp is not on a ${opts.intervalMinutes}-minute boundary`);
    if (opts.now != null && t > opts.now) return err(line, `${(r[tsCol!] ?? '').trim()} is in the future`);
    if (seen.has(t)) return err(line, `duplicate timestamp in file: the same time as line ${seen.get(t)}${wall(t, opts.zone) === wall(t + 3_600_000, opts.zone) || wall(t, opts.zone) === wall(t - 3_600_000, opts.zone) ? '. The clocks were set back in this hour: write its times with their offset, e.g. 2026-11-01T01:00:00-05:00' : ''}`);
    seen.set(t, line);
    const vals: Partial<Record<Metric, number | null>> = {};
    for (const [m, ci] of cols) {
      const cell = doubtful(m) ? '' : (r[ci] ?? '').trim(); // marked as doubtful in Tropos: not good because it has travelled
      if (cell === '') { vals[m] = null; report.missingCells++; continue; }
      const v = parseNumber(cell);
      if (v === 'comma') return err(line, `${m}: "${cell.slice(0, 30)}" can be read in two ways. Use a point for decimals and no separator for thousands`);
      if (v == null || !Number.isFinite(v)) return err(line, `${m}: not a number "${cell.slice(0, 30)}"`);
      if (opts.mode === 'interval' && v < 0) return err(line, `${m}: negative energy (use separate import and export columns)`);
      const wrong = m === 'generation' && opts.mode === 'interval' ? tooMuch(v) : null; if (wrong) return err(line, wrong);
      vals[m] = v; used.add(channels.get(m)?.[0] ?? source);
    }
    const pc = poaCol >= 0 && !doubtful('poa_irradiation') ? (r[poaCol] ?? '').trim() : '';
    const poa = pc === '' ? null : parseNumber(pc);
    if (poa === 'comma' || (pc !== '' && (poa == null || !Number.isFinite(poa) || poa < 0))) return err(line, `poa_irradiation: invalid "${pc.slice(0, 30)}"`);
    parsed.push({ line, t, vals, poa, source: used.has('estimated') ? 'estimated' : used.has('calculated') ? 'calculated' : 'reported' }); // the weakest of what the row holds
  });
  if (report.errors.length) return { intervals: [], report };
  parsed.sort((a, b) => a.t - b.t);
  if (short) report.warnings.push({ code: 'short_rows', message: `${short === 1 ? 'One row ends' : `${short} rows end`} before the last column, as spreadsheets write empty cells. What is not there counts as missing.` });
  // Cumulative registers → interval energy (difference to the previous row); a decrease is a reset → missing.
  let series = parsed;
  if (opts.mode === 'cumulative') {
    series = []; const gaps: { kwh: number | null }[] = [];
    for (let i = 1; i < parsed.length; i++) {
      const a = parsed[i - 1]!, b = parsed[i]!;
      // A gap: how much is known, but not when. No interval can be derived, and what is lost is said.
      if (b.t - a.t !== step) { const ga = a.vals.generation, gb = b.vals.generation; gaps.push({ kwh: ga != null && gb != null && gb >= ga ? gb - ga : null }); continue; }
      const vals: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) {
        const va = a.vals[m], vb = b.vals[m];
        if (va == null || vb == null) vals[m] = null;
        else if (vb < va) { vals[m] = null; report.resets++; } else vals[m] = Math.round((vb - va) * 10_000) / 10_000;
      }
      const wrong = tooMuch(vals.generation); if (wrong) { err(b.line, wrong); continue; }
      series.push({ line: b.line, t: a.t, vals, poa: a.poa, source: a.source === b.source ? a.source : 'calculated' });
    }
    if (report.errors.length) return { intervals: [], report };
    const known = gaps.filter((g) => g.kwh != null).reduce((x, g) => x + g.kwh!, 0);
    if (gaps.length) report.warnings.push({ code: 'register_gaps', message: `${gaps.length === 1 ? 'One gap' : `${gaps.length} gaps`} between register readings${known > 0 ? `: ${Math.round(known * 10) / 10} kWh were generated in ${gaps.length === 1 ? 'it' : 'them'}, but not known when` : ''}. These intervals stay missing and no day total contains them.` });
  }
  const intervals: ParsedInterval[] = [];
  for (const s of series) {
    const allMissing = cols.every(([m]) => s.vals[m] == null);
    const split = opts.intervalMinutes === 60 ? 4 : 1;
    for (let k = 0; k < split; k++) {
      const values: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) values[m] = s.vals[m] == null ? null : Math.round((s.vals[m]! / split) * 10_000) / 10_000;
      const poa = s.poa == null ? null : Math.round((s.poa / split) * 100_000) / 100_000;
      // NUMERIC(12,4) and NUMERIC(8,5), respectively (migration 0004).
      const excessive = cols.find(([m]) => values[m] != null && (!Number.isFinite(values[m]) || Math.abs(values[m]!) >= 100_000_000));
      if (excessive || (poa != null && (!Number.isFinite(poa) || poa >= 1000))) {
        err(s.line, `${excessive?.[0] ?? 'poa_irradiation'}: value exceeds storage range; check units`);
        break;
      }
      intervals.push({ start: s.t + k * 15 * 60_000, values, poa, source: split > 1 && s.source === 'reported' ? 'calculated' : s.source, quality: allMissing ? 'missing' : 'good' });
    }
  }
  if (report.errors.length) return { intervals: [], report };
  report.intervals = intervals.length;
  report.firstInterval = intervals.length ? new Date(intervals[0]!.start).toISOString() : null;
  report.lastInterval = intervals.length ? new Date(intervals.at(-1)!.start).toISOString() : null;
  const local = (t: number) => new Date(wall(t, opts.zone)).toISOString().slice(0, 16).replace('T', ' ');
  if (intervals.length) { report.firstLocal = local(intervals[0]!.start); report.lastLocal = local(intervals.at(-1)!.start); }
  const perDay = new Map<string, number>(); for (const x of intervals) { const d = local(x.start).slice(0, 10); perDay.set(d, (perDay.get(d) ?? 0) + (x.quality === 'missing' ? 0 : 1)); }
  report.days = { covered: perDay.size, complete: [...perDay.entries()].filter(([d, n]) => {
    const period = localPeriod(d, opts.zone);
    return period != null && n === (Date.parse(period.to) - Date.parse(period.from)) / 900_000;
  }).length };
  if (opts.inServiceOn === null && intervals.length) report.warnings.push({ code: 'not_in_service', message: 'This facility has no date of service, so it counts as planned. The readings are kept, but no figure and no report contains them until the date is recorded (Setup & commissioning).' });
  else if (opts.inServiceOn) { const early = [...perDay.keys()].filter((d) => d < opts.inServiceOn!).length; if (early) report.warnings.push({ code: 'before_service', message: `${early === 1 ? 'One day is' : `${early} days are`} before the date of service (${opts.inServiceOn}). ${early === 1 ? 'Its' : 'Their'} readings are kept, but no figure contains them. Is the date right?` }); }
  return { intervals, report };
}

const ImportQ = z.object({ interval: z.enum(['15', '60']).default('15'), mode: z.enum(['interval', 'cumulative']).default('interval'), dryRun: z.enum(['0', '1', 'true', 'false']).default('0'),
  /** Token from the dry run. When given, the import is refused unless the same file and settings were checked for this site. */ confirm: z.string().regex(/^[a-f0-9]{64}$/).optional() });
/** Binds a validation to the exact bytes, interval, mode and site. */
export const validationToken = (text: string, interval: string, mode: string, siteId: string) => createHash('sha256').update(`${siteId}\n${interval}\n${mode}\n`).update(text).digest('hex');
const ExportQ = z.object({ from: z.iso.date(), to: z.iso.date() });

export function registerEnergyImport(app: Hono<Env>, deps: Deps) {
  const siteFor = async (p: ReturnType<typeof requireAuth>, id: string, perm: 'energy.read' | 'energy.write') => {
    const s = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT id, tenant_id, timezone, dc_kwp, commissioned_on::text AS commissioned_on FROM energy_sites WHERE id=$1', [id]))).rows[0];
    if (!s || !siteAllowed(p, 'energy.read', s.tenant_id as string, s.id as string)) throw notFound('energy site');
    if (perm === 'energy.write' && !(hasPerm(p, 'energy.write', s.tenant_id as string) && siteAllowed(p, 'energy.write', s.tenant_id as string, s.id as string))) throw new ApiError('forbidden', 'energy.write required to import data');
    return s;
  };

  app.post('/v1/energy/sites/:id/import', async (c) => {
    const p = requireAuth(c);
    const s = await siteFor(p, c.req.param('id'), 'energy.write');
    const q = queryParams(c, ImportQ);
    const ct = (c.req.header('content-type') ?? '').split(';')[0]!.trim();
    if (ct !== 'text/csv' && ct !== 'text/plain') throw new ApiError('unprocessable', 'send the file as text/csv');
    const text = await c.req.text();
    const { intervals, report } = parseEnergyCsv(text, { zone: String(s.timezone), intervalMinutes: Number(q.interval) as 15 | 60, mode: q.mode, now: deps.now().getTime(), dcKwp: s.dc_kwp == null ? null : num(s.dc_kwp), inServiceOn: (s.commissioned_on as string | null) ?? null });
    const dry = q.dryRun === '1' || q.dryRun === 'true';
    const token = validationToken(text, q.interval, q.mode, s.id as string);
    if (report.errors.length || dry || !intervals.length) return c.json({ dryRun: dry, written: 0, corrected: 0, unchanged: 0, keptMeasured: 0, report, validationToken: report.errors.length ? null : token, settings: { interval: Number(q.interval), mode: q.mode } }, report.errors.length ? 422 : 200);
    if (q.confirm && q.confirm !== token) throw new ApiError('conflict', 'the file or import settings changed since they were checked; check the file again');
    const sha = createHash('sha256').update(text).digest('hex');
    let written = 0, corrected = 0, unchanged = 0, keptMeasured = 0, merged = 0;
    const present = new Set(report.columns);
    const now = deps.now().toISOString();
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (qq) => {
      // One statement per 1,000 intervals. The precedence rule (tropos_interval_rank, docs/53 §1) decides:
      // measured and vendor-reported intervals are never replaced by an import; a channel that is not in the
      // file keeps its value only when the row is itself an earlier import, otherwise it becomes missing.
      for (let i = 0; i < intervals.length; i += 1000) {
        const chunk = intervals.slice(i, i + 1000);
        const col = (m: Metric) => chunk.map((x) => (x.values[m] === undefined ? null : x.values[m]));
        // What the row will hold: the file's value, or, for a channel that is not in the file, the value of an earlier import.
        const FIELDS: [string, string, string][] = [['generation', 'generation_kwh', 'g'], ['consumption', 'consumption_kwh', 'c'], ['grid_import', 'grid_import_kwh', 'i'], ['grid_export', 'grid_export_kwh', 'e'],
          ['battery_charge', 'battery_charge_kwh', 'bc'], ['battery_discharge', 'battery_discharge_kwh', 'bd'], ['poa_irradiation', 'poa_irradiation_kwh_m2', 'p']];
        const next = (as: (c: string, u: string) => string) => FIELDS.map(([m, c, u]) => (present.has(m) ? as(c, u) : `CASE WHEN e.provider='csv_import' THEN e.${c} END`));
        // C.10.8: an interval that is already there exactly so is left alone. The same file twice, or months that overlap, changes nothing: not the
        // time of arrival, by which a report knows that its readings have changed, and not the count of corrections.
        const differs = (as: (c: string, u: string) => string, a: (c: string, u: string) => string) => `(${FIELDS.map(([, c]) => `e.${c}`).join(', ')}, e.source, e.quality, e.provider, e.channel_provenance) IS DISTINCT FROM (${next(as).join(', ')}, ${a('source', 'src')}, ${a('quality', 'q')}, 'csv_import', '{}'::jsonb)`;
        const fresh = (c: string) => `excluded.${c}`, given = (_: string, u: string) => `u.${u}`;
        const args = [s.tenant_id, s.id, now, chunk.map((x) => new Date(x.start).toISOString()), col('generation'), col('consumption'), col('grid_import'), col('grid_export'), col('battery_charge'), col('battery_discharge'),
          chunk.map((x) => x.poa), chunk.map((x) => x.source), chunk.map((x) => x.quality)];
        const same = Number((await qq.query<Row>(`SELECT count(*) AS n FROM energy_intervals e JOIN unnest($2::timestamptz[],$3::numeric[],$4::numeric[],$5::numeric[],$6::numeric[],$7::numeric[],$8::numeric[],$9::numeric[],$10::text[],$11::text[]) AS u(t,g,c,i,e,bc,bd,p,src,q) ON e.interval_start = u.t
          WHERE e.energy_site_id=$1 AND tropos_interval_rank(e.source, e.quality, e.provider) <= tropos_interval_rank(u.src, u.q, 'csv_import') AND NOT (${differs(given, given)})`, [s.id, ...args.slice(3)])).rows[0]!.n);
        const r = await qq.query<Row>(`INSERT INTO energy_intervals AS e (tenant_id,energy_site_id,interval_start,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh,battery_charge_kwh,battery_discharge_kwh,poa_irradiation_kwh_m2,source,quality,provider,received_at)
          SELECT $1,$2,u.t,u.g,u.c,u.i,u.e,u.bc,u.bd,u.p,u.src,u.q,'csv_import',$3::timestamptz
          FROM unnest($4::timestamptz[],$5::numeric[],$6::numeric[],$7::numeric[],$8::numeric[],$9::numeric[],$10::numeric[],$11::numeric[],$12::text[],$13::text[]) AS u(t,g,c,i,e,bc,bd,p,src,q)
          ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET ${next(fresh).map((v, n) => `${FIELDS[n]![1]}=${v}`).join(', ')},
            source=excluded.source, quality=excluded.quality, provider=excluded.provider, received_at=excluded.received_at, channel_provenance='{}'::jsonb
          WHERE tropos_interval_rank(e.source, e.quality, e.provider) <= tropos_interval_rank(excluded.source, excluded.quality, excluded.provider) AND ${differs(fresh, (c) => `excluded.${c}`)}
          RETURNING (xmax = 0) AS inserted`, args);
        const ins = r.rows.filter((x) => x.inserted === true).length;
        written += ins; corrected += r.rows.length - ins; unchanged += same; keptMeasured += chunk.length - r.rows.length - same;
        // Per-channel merge (migration 0024): where the row outranks the import (e.g. vendor-reported generation),
        // channels the row does NOT hold are filled from the import and labelled with the import's own provenance.
        // A channel the row already holds is never touched.
        if (chunk.length - r.rows.length - same > 0) {
          const CH: [Metric, string, string][] = [['generation', 'generation_kwh', 'g'], ['consumption', 'consumption_kwh', 'c'], ['grid_import', 'grid_import_kwh', 'i'], ['grid_export', 'grid_export_kwh', 'e']];
          const use = CH.filter(([m]) => present.has(m));
          if (use.length) {
            const fill = (c: string, u: string) => `${c} = CASE WHEN e.${c} IS NULL AND u.${u} IS NOT NULL THEN u.${u} ELSE e.${c} END`;
            const prov = (m: string, c: string, u: string) => `CASE WHEN e.${c} IS NULL AND u.${u} IS NOT NULL THEN jsonb_build_object('${m}', jsonb_build_object('source', u.src, 'quality', u.q, 'provider', 'csv_import')) ELSE '{}'::jsonb END`;
            const m2 = await qq.query<Row>(`UPDATE energy_intervals e SET ${use.map(([, c, u]) => fill(c, u)).join(', ')},
                channel_provenance = e.channel_provenance || ${use.map(([m, c, u]) => prov(m, c, u)).join(' || ')}
              FROM unnest($2::timestamptz[],$3::numeric[],$4::numeric[],$5::numeric[],$6::numeric[],$7::text[],$8::text[]) AS u(t,g,c,i,e,src,q)
              WHERE e.energy_site_id=$1 AND e.interval_start=u.t
                AND tropos_interval_rank(e.source, e.quality, e.provider) > tropos_interval_rank(u.src, u.q, 'csv_import')
                AND (${use.map(([, c, u]) => `(e.${c} IS NULL AND u.${u} IS NOT NULL)`).join(' OR ')})
              RETURNING 1`,
              [s.id, chunk.map((x) => new Date(x.start).toISOString()), col('generation'), col('consumption'), col('grid_import'), col('grid_export'), chunk.map((x) => x.source), chunk.map((x) => x.quality)]);
            merged += m2.rows.length;
          }
        }
      }
      await audit(qq, c, { tenantId: s.tenant_id as string, action: 'energy.import.csv', category: 'energy', targetType: 'energy_site', targetId: s.id as string,
        detail: { sha256: sha, intervals: report.intervals, written, corrected, unchanged, keptMeasured, merged, resets: report.resets, hourly: report.hourly, first: report.firstInterval, last: report.lastInterval } });
    });
    return c.json({ dryRun: false, written, corrected, unchanged, keptMeasured, mergedChannels: merged, report, settings: { interval: Number(q.interval), mode: q.mode } });
  });

  // Interval export with provenance: what Tropos holds, exactly as held (missing stays empty, never zero).
  app.get('/v1/energy/sites/:id/intervals.csv', async (c) => {
    const p = requireAuth(c);
    const s = await siteFor(p, c.req.param('id'), 'energy.read');
    const q = queryParams(c, ExportQ);
    const from = localStart(q.from, String(s.timezone ?? DEFAULT_TIMEZONE)), to = localStart(q.to, String(s.timezone ?? DEFAULT_TIMEZONE));
    if (!(from < to) || to.getTime() - from.getTime() > 400 * 86_400_000) throw new ApiError('bad_request', 'invalid period (max 400 days)');
    const rows = (await deps.db.tx(ctxFor(p, 'energy.read'), (qq) => qq.query<Row>(`SELECT * FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3 ORDER BY interval_start`,
      [s.id, from.toISOString(), to.toISOString()]))).rows;
    const n = (v: unknown) => (v == null ? '' : String(num(v)));
    // Per-channel provenance where a channel's source differs from the row's (migration 0024), e.g. consumption=measured/good/csv_import.
    const chan = (r: Row) => Object.entries((r.channel_provenance ?? {}) as Record<string, { source: string; quality: string; provider: string }>)
      .map(([k, v]) => `${k}=${v.source}/${v.quality}/${String(v.provider).replace(/[^a-z0-9._-]/gi, '')}`).join(' ');
    const lines = [['interval_start_utc', 'generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'poa_irradiation_kwh_m2', 'source', 'quality', 'provider', 'channel_provenance'].join(','),
      ...rows.map((r) => [iso(r.interval_start), n(r.generation_kwh), n(r.consumption_kwh), n(r.grid_import_kwh), n(r.grid_export_kwh), n(r.battery_charge_kwh), n(r.battery_discharge_kwh), n(r.poa_irradiation_kwh_m2), r.source, r.quality, String(r.provider).replace(/[^a-z0-9._-]/gi, ''), chan(r)].join(','))];
    await deps.db.sys((qq) => audit(qq, c, { tenantId: s.tenant_id as string, action: 'energy.export.intervals', category: 'data_access', targetType: 'energy_site', targetId: s.id as string, detail: { from: q.from, to: q.to, rows: rows.length } }));
    return c.body('﻿' + lines.join('\r\n') + '\r\n', 200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${s.id}-intervals-${q.from}_${q.to}.csv"` });
  });
}
