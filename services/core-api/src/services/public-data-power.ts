// NASA POWER snapshot ingestion (Phase 6.7.3). Same guarantees as the World Bank ingestion (public-data.ts):
// per-source advisory lock, whole-bundle integrity check, suspension, licence-first storage, immutable versioned
// rows through recordObservation (newest-confirmed-version rule), missing values kept as null.
//
// Dataset version: POWER does not publish a dataset "last updated" date in the response we rely on, so the version
// is the retrieval date (YYYY-MM-DD) of each response; the POWER API version and averaging window go in
// method_version. Re-retrieving unchanged values on a later date records confirmations, not new rows.
//
// The source is AMBER until its data-use conditions are reviewed on the live referencing page, so today the values
// are stored for internal review only and no screen or API shows them (the indicator flags stay false).
import { createHash } from 'node:crypto';
import { allowedUse, parsePowerResponse, POWER_PARAMETERS, POWER_POINTS, POWER_SNAPSHOT_RULES, sourceById, validateSnapshotBundle, type DataUse, type LicenceTerms, type SnapshotBundle } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { syncRegister, type IngestResult } from './public-data';
import { emptyCounts, recordObservation } from './public-records';

const sha256 = (x: string) => createHash('sha256').update(x).digest('hex');

/** POWER parameters as indicators of the 'nasa.power' source, with the source's current licence flags. */
export async function syncPowerIndicators(q: Queryable, terms?: LicenceTerms) {
  const s = { ...sourceById('nasa.power')!, ...terms };
  const use = (u: DataUse) => allowedUse(s, u).allowed;
  for (const p of POWER_PARAMETERS) {
    await q.query(
      `INSERT INTO public_indicators (source_id, code, name, unit, decimals, licence_status, licence_name, licence_url, licence_evidence, customer_visible, exportable, api_permitted, derivatives_permitted, provider, definition, limitations)
       VALUES ('nasa.power', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'NASA Langley Research Center POWER Project', $13, $14)
       ON CONFLICT (source_id, code) DO UPDATE SET name=EXCLUDED.name, unit=EXCLUDED.unit, decimals=EXCLUDED.decimals, licence_status=EXCLUDED.licence_status,
         licence_name=EXCLUDED.licence_name, licence_url=EXCLUDED.licence_url, licence_evidence=EXCLUDED.licence_evidence, customer_visible=EXCLUDED.customer_visible,
         exportable=EXCLUDED.exportable, api_permitted=EXCLUDED.api_permitted, derivatives_permitted=EXCLUDED.derivatives_permitted, definition=EXCLUDED.definition, limitations=EXCLUDED.limitations`,
      [p.code, p.name, p.unit, p.decimals, s.status, s.licenceName, s.licenceUrl, `source register: ${s.verification}; parameter names and units ${p.verifiedAgainstDocs ? 'checked' : 'NOT yet checked'} against the POWER documentation`,
        use('display'), use('export'), use('api'), use('derive'), p.name, 'Modelled value for one grid cell around a registered point; not measured at a site and not representative of a whole territory.']);
  }
}

export interface PowerIngestOptions {
  mode: 'live' | 'snapshot' | 'fixture';
  sha256?: string;
  expectSha256?: string;
  /** Tests only: licence terms standing in for a completed review, to exercise the storage and display paths.
   *  Production always uses the code register (packages/shared/src/public-data/sources.ts). */
  terms?: LicenceTerms;
}

export async function ingestPowerBundle(q: Queryable, bundle: unknown, opts: PowerIngestOptions): Promise<IngestResult> {
  const src = { ...sourceById('nasa.power')!, ...opts.terms };
  const counts = emptyCounts();
  const report: IngestResult['report'] = { errors: [], indicators: {}, coverage: {} };
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('tropos.public-data:' || $1))`, [src.id]);
  const refuse = async (why: string[]) => {
    report.errors.push(...why);
    const r = await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, finished_at, report) VALUES ($1, $2, $3, 'refused', now(), $4) RETURNING id`, [src.id, opts.mode, opts.sha256 ?? null, JSON.stringify(report)]);
    return { runId: Number(r.rows[0]!.id), status: 'refused' as const, ...counts, report };
  };
  await syncRegister(q);
  await syncPowerIndicators(q, opts.terms);
  if (opts.expectSha256 && opts.sha256 !== opts.expectSha256.toLowerCase()) return refuse([`file SHA-256 ${opts.sha256 ?? 'unknown'} is not the expected ${opts.expectSha256}`]);
  const check = validateSnapshotBundle(bundle, POWER_SNAPSHOT_RULES, sha256);
  if (check.fatal.length) return refuse(check.fatal);
  report.errors.push(...check.errors);
  if ((await q.query<{ suspended: boolean }>(`SELECT suspended FROM public_data_sources WHERE id = $1`, [src.id])).rows[0]?.suspended) return refuse(['source is suspended']);
  if (!allowedUse(src, 'store').allowed) return refuse([`storage not permitted by the ${src.id} licence (${allowedUse(src, 'store').reason})`]);
  const b = bundle as SnapshotBundle;
  const run = Number((await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, bundle_created_at) VALUES ($1, $2, $3, 'running', $4) RETURNING id`, [src.id, opts.mode, opts.sha256 ?? null, b.createdAt])).rows[0]!.id);
  for (const r of b.requests) {
    if (r.status !== 200 || !r.body) continue; // reported by the integrity check
    const u = new URL(r.url);
    const temporal = u.pathname.includes('/climatology/') ? 'climatology' as const : 'monthly' as const;
    const lat = Number(u.searchParams.get('latitude')), lon = Number(u.searchParams.get('longitude'));
    // The point is identified from the request's coordinates, which buildPowerUrl took from the registry.
    const point = POWER_POINTS.find((p) => p.latitude === lat && p.longitude === lon);
    if (!point) { report.errors.push(`${r.url.slice(0, 120)}: coordinates are not a registered point`); counts.rejected++; continue; }
    let body: unknown;
    try { body = JSON.parse(r.body); } catch { report.errors.push(`${point.id} ${temporal}: response is not JSON`); counts.rejected++; continue; }
    const p = parsePowerResponse(body, { pointId: point.id, temporal });
    report.errors.push(...p.errors.map((e) => `${point.id} ${temporal}: ${e}`));
    counts.rejected += p.errors.filter((e) => /rejected|skipped|not a POWER|do not match|outside/.test(e)).length;
    const version = r.retrievedAt.slice(0, 10);
    for (const rec of p.records) {
      await recordObservation(q, rec, { sourceId: src.id, version, retrievedAt: r.retrievedAt, originalRef: r.url, methodVersion: `POWER API ${p.apiVersion ?? 'unknown'}${p.window ? `, ${p.window}` : ''}`, licenceRef: src.licenceName ?? src.status, runId: run, valuesInDiagnostics: allowedUse(src, 'display').allowed }, counts, report.errors);
    }
    const cov = ((report.coverage[point.id] ??= {})[temporal] ??= { years: 0, withValue: 0, first: null, last: null });
    cov.years += p.records.length; cov.withValue += p.records.filter((x) => x.value !== null).length;
  }
  const status = report.errors.length === 0 ? 'succeeded' : counts.seen > 0 ? 'partial' : 'failed';
  await q.query(`UPDATE public_ingestion_runs SET status=$2, finished_at=now(), seen=$3, inserted=$4, unchanged=$5, revised=$6, rejected=$7, report=$8 WHERE id=$1`,
    [run, status, counts.seen, counts.inserted, counts.unchanged + counts.older, counts.revised, counts.rejected, JSON.stringify(report)]);
  if (counts.seen > 0) await q.query(`UPDATE public_data_sources SET last_ingested_at=now() WHERE id=$1`, [src.id]);
  return { runId: run, status, ...counts, report };
}
