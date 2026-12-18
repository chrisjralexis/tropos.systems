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
import type { Hono } from 'hono';
import { z } from 'zod';
import { createHash } from 'node:crypto';
import type { Deps, Env } from './common';
import { audit, iso, num, queryParams, requireAuth, localStart } from './common';
import { hasPerm, siteAllowed, ctxFor } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { zoneOffsetMinutes, DEFAULT_TIMEZONE } from '@tropos/shared';

type Row = Record<string, unknown>;
const METRICS = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'] as const;
type Metric = (typeof METRICS)[number];
const COLUMN: Record<Metric, string> = { generation: 'generation_kwh', consumption: 'consumption_kwh', grid_import: 'grid_import_kwh', grid_export: 'grid_export_kwh', battery_charge: 'battery_charge_kwh', battery_discharge: 'battery_discharge_kwh' };
export const MAX_IMPORT_ROWS = 100_000;

export interface ParsedInterval { start: number; values: Partial<Record<Metric, number | null>>; poa: number | null; source: 'reported' | 'calculated'; quality: 'good' | 'missing' }
export interface ImportReport { rows: number; intervals: number; firstInterval: string | null; lastInterval: string | null; errors: { line: number; message: string }[]; resets: number; missingCells: number; hourly: boolean;
  /** Energy channels found in the header (only these are written). */ columns: string[]; /** Header columns that were not recognised and are ignored. */ ignoredColumns: string[] }

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let f = ''; let q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; } else f += ch;
  }
  if (f.length || row.length) { row.push(f); out.push(row); }
  return out.filter((r) => r.some((x) => x.trim() !== ''));
}

export function parseTimestamp(s: string, zone: string): number | null {
  const v = s.trim();
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(v)) { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const naive = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0));
  return naive - zoneOffsetMinutes(zone, new Date(naive)) * 60_000; // local wall time in the site's zone → UTC
}

export function parseEnergyCsv(text: string, opts: { zone: string; intervalMinutes: 15 | 60; mode: 'interval' | 'cumulative' }): { intervals: ParsedInterval[]; report: ImportReport } {
  const rows = parseCsv(text);
  const report: ImportReport = { rows: Math.max(0, rows.length - 1), intervals: 0, firstInterval: null, lastInterval: null, errors: [], resets: 0, missingCells: 0, hourly: opts.intervalMinutes === 60, columns: [], ignoredColumns: [] };
  const err = (line: number, message: string) => { if (report.errors.length < 200) report.errors.push({ line, message }); };
  if (!rows.length) { err(1, 'empty file'); return { intervals: [], report }; }
  const header = rows[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, '_').replace(/_kwh(_m2)?$|\(kwh\)$/, ''));
  const tsCol = header.findIndex((h) => ['timestamp', 'interval_start', 'time', 'datetime'].includes(h));
  if (tsCol < 0) err(1, 'missing timestamp column (timestamp | interval_start)');
  const cols = METRICS.map((m) => [m, header.indexOf(m)] as const).filter(([, i]) => i >= 0);
  const poaCol = header.findIndex((h) => h === 'poa_irradiation' || h === 'poa');
  report.columns = [...cols.map(([m]) => m as string), ...(poaCol >= 0 ? ['poa_irradiation'] : [])];
  report.ignoredColumns = rows[0]!.filter((_, i) => i !== tsCol && i !== poaCol && !cols.some(([, c]) => c === i)).map((h) => h.trim()).filter(Boolean).slice(0, 20);
  if (!cols.length) err(1, `no energy columns; expected any of ${METRICS.join(', ')} (kWh)`);
  if (report.errors.length) return { intervals: [], report };
  if (rows.length - 1 > MAX_IMPORT_ROWS) { err(1, `more than ${MAX_IMPORT_ROWS} rows; split the file`); return { intervals: [], report }; }
  const step = opts.intervalMinutes * 60_000;
  const parsed: { line: number; t: number; vals: Partial<Record<Metric, number | null>>; poa: number | null }[] = [];
  const seen = new Set<number>();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const t = parseTimestamp(r[tsCol!] ?? '', opts.zone);
    if (t == null) return err(line, `unreadable timestamp "${r[tsCol!] ?? ''}"`);
    if (t % step !== 0) return err(line, `timestamp is not on a ${opts.intervalMinutes}-minute boundary`);
    if (seen.has(t)) return err(line, 'duplicate timestamp in file');
    seen.add(t);
    const vals: Partial<Record<Metric, number | null>> = {};
    for (const [m, ci] of cols) {
      const cell = (r[ci] ?? '').trim();
      if (cell === '') { vals[m] = null; report.missingCells++; continue; }
      const v = Number(cell.replace(/,/g, ''));
      if (!Number.isFinite(v)) return err(line, `${m}: not a number "${cell}"`);
      if (opts.mode === 'interval' && v < 0) return err(line, `${m}: negative energy (use separate import and export columns)`);
      vals[m] = v;
    }
    const pc = poaCol >= 0 ? (r[poaCol] ?? '').trim() : '';
    const poa = pc === '' ? null : Number(pc);
    if (poa != null && (!Number.isFinite(poa) || poa < 0)) return err(line, 'poa_irradiation: invalid');
    parsed.push({ line, t, vals, poa });
  });
  if (report.errors.length) return { intervals: [], report };
  parsed.sort((a, b) => a.t - b.t);
  // Cumulative registers → interval energy (difference to the previous row); a decrease is a reset → missing.
  let series = parsed;
  if (opts.mode === 'cumulative') {
    series = [];
    for (let i = 1; i < parsed.length; i++) {
      const a = parsed[i - 1]!, b = parsed[i]!;
      if (b.t - a.t !== step) continue; // gap: no interval can be derived
      const vals: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) {
        const va = a.vals[m], vb = b.vals[m];
        if (va == null || vb == null) vals[m] = null;
        else if (vb < va) { vals[m] = null; report.resets++; } else vals[m] = Math.round((vb - va) * 10_000) / 10_000;
      }
      series.push({ line: b.line, t: a.t, vals, poa: a.poa });
    }
  }
  const intervals: ParsedInterval[] = [];
  for (const s of series) {
    const allMissing = cols.every(([m]) => s.vals[m] == null);
    const split = opts.intervalMinutes === 60 ? 4 : 1;
    for (let k = 0; k < split; k++) {
      const values: Partial<Record<Metric, number | null>> = {};
      for (const [m] of cols) values[m] = s.vals[m] == null ? null : Math.round((s.vals[m]! / split) * 10_000) / 10_000;
      intervals.push({ start: s.t + k * 15 * 60_000, values, poa: s.poa == null ? null : s.poa / split, source: split > 1 ? 'calculated' : 'reported', quality: allMissing ? 'missing' : 'good' });
    }
  }
  report.intervals = intervals.length;
  report.firstInterval = intervals.length ? new Date(intervals[0]!.start).toISOString() : null;
  report.lastInterval = intervals.length ? new Date(intervals.at(-1)!.start).toISOString() : null;
  return { intervals, report };
}

const ImportQ = z.object({ interval: z.enum(['15', '60']).default('15'), mode: z.enum(['interval', 'cumulative']).default('interval'), dryRun: z.enum(['0', '1', 'true', 'false']).default('0'),
  /** Token from the dry run. When given, the import is refused unless the same file and settings were checked for this site. */ confirm: z.string().regex(/^[a-f0-9]{64}$/).optional() });
/** Binds a validation to the exact bytes, interval, mode and site. */
export const validationToken = (text: string, interval: string, mode: string, siteId: string) => createHash('sha256').update(`${siteId}\n${interval}\n${mode}\n`).update(text).digest('hex');
const ExportQ = z.object({ from: z.iso.date(), to: z.iso.date() });

export function registerEnergyImport(app: Hono<Env>, deps: Deps) {
  const siteFor = async (p: ReturnType<typeof requireAuth>, id: string, perm: 'energy.read' | 'energy.write') => {
    const s = (await deps.db.tx(ctxFor(p, 'energy.read'), (q) => q.query<Row>('SELECT id, tenant_id, timezone, commissioned_on FROM energy_sites WHERE id=$1', [id]))).rows[0];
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
    const { intervals, report } = parseEnergyCsv(text, { zone: String(s.timezone), intervalMinutes: Number(q.interval) as 15 | 60, mode: q.mode });
    const dry = q.dryRun === '1' || q.dryRun === 'true';
    const token = validationToken(text, q.interval, q.mode, s.id as string);
    if (report.errors.length || dry || !intervals.length) return c.json({ dryRun: dry, written: 0, corrected: 0, keptMeasured: 0, report, validationToken: report.errors.length ? null : token, settings: { interval: Number(q.interval), mode: q.mode } }, report.errors.length ? 422 : 200);
    if (q.confirm && q.confirm !== token) throw new ApiError('conflict', 'the file or import settings changed since they were checked; check the file again');
    const sha = createHash('sha256').update(text).digest('hex');
    let written = 0, corrected = 0, keptMeasured = 0, merged = 0;
    const present = new Set(report.columns);
    const now = deps.now().toISOString();
    await deps.db.tx({ tenantIds: [s.tenant_id as string], userId: p.userId }, async (qq) => {
      // One statement per 1,000 intervals. The precedence rule (tropos_interval_rank, docs/53 §1) decides:
      // measured and vendor-reported intervals are never replaced by an import; a channel that is not in the
      // file keeps its value only when the row is itself an earlier import, otherwise it becomes missing.
      for (let i = 0; i < intervals.length; i += 1000) {
        const chunk = intervals.slice(i, i + 1000);
        const col = (m: Metric) => chunk.map((x) => (x.values[m] === undefined ? null : x.values[m]));
        const keep = (m: string, c: string) => present.has(m) ? `excluded.${c}` : `CASE WHEN energy_intervals.provider='csv_import' THEN energy_intervals.${c} END`;
        const r = await qq.query<Row>(`INSERT INTO energy_intervals (tenant_id,energy_site_id,interval_start,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh,battery_charge_kwh,battery_discharge_kwh,poa_irradiation_kwh_m2,source,quality,provider,received_at)
          SELECT $1,$2,u.t,u.g,u.c,u.i,u.e,u.bc,u.bd,u.p,u.src,u.q,'csv_import',$3::timestamptz
          FROM unnest($4::timestamptz[],$5::numeric[],$6::numeric[],$7::numeric[],$8::numeric[],$9::numeric[],$10::numeric[],$11::numeric[],$12::text[],$13::text[]) AS u(t,g,c,i,e,bc,bd,p,src,q)
          ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=${keep('generation', 'generation_kwh')}, consumption_kwh=${keep('consumption', 'consumption_kwh')},
            grid_import_kwh=${keep('grid_import', 'grid_import_kwh')}, grid_export_kwh=${keep('grid_export', 'grid_export_kwh')}, battery_charge_kwh=${keep('battery_charge', 'battery_charge_kwh')},
            battery_discharge_kwh=${keep('battery_discharge', 'battery_discharge_kwh')}, poa_irradiation_kwh_m2=${keep('poa_irradiation', 'poa_irradiation_kwh_m2')},
            source=excluded.source, quality=excluded.quality, provider=excluded.provider, received_at=excluded.received_at, channel_provenance='{}'::jsonb
          WHERE tropos_interval_rank(energy_intervals.source, energy_intervals.quality, energy_intervals.provider) <= tropos_interval_rank(excluded.source, excluded.quality, excluded.provider)
          RETURNING (xmax = 0) AS inserted`,
          [s.tenant_id, s.id, now, chunk.map((x) => new Date(x.start).toISOString()), col('generation'), col('consumption'), col('grid_import'), col('grid_export'), col('battery_charge'), col('battery_discharge'),
            chunk.map((x) => x.poa), chunk.map((x) => x.source), chunk.map((x) => x.quality)]);
        const ins = r.rows.filter((x) => x.inserted === true).length;
        written += ins; corrected += r.rows.length - ins; keptMeasured += chunk.length - r.rows.length;
        // Per-channel merge (migration 0024): where the row outranks the import (e.g. vendor-reported generation),
        // channels the row does NOT hold are filled from the import and labelled with the import's own provenance.
        // A channel the row already holds is never touched.
        if (chunk.length - r.rows.length > 0) {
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
        detail: { sha256: sha, intervals: report.intervals, written, corrected, keptMeasured, merged, resets: report.resets, hourly: report.hourly, first: report.firstInterval, last: report.lastInterval } });
    });
    return c.json({ dryRun: false, written, corrected, keptMeasured, mergedChannels: merged, report, settings: { interval: Number(q.interval), mode: q.mode } });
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
