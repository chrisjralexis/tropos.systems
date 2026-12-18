// Open Charge Map snapshot ingestion (Phase 6.7.3). Read-only public charging listings into public_charging_sites
// (migration 0041), never into Tropos-managed infrastructure. Same guarantees as the other public sources: per-source
// advisory lock, whole-bundle integrity check, suspension, licence-first storage (the source must allow storage;
// each record's display depends on its data provider's licence), immutable versioned rows with the
// newest-confirmed-version rule (decideVersion on a content fingerprint).
//
// Today the source is AMBER with storage unknown and no provider licence is verified, so real data is refused; tests
// pass stand-in terms to exercise the paths. The API key, when one exists, is used only by the fetcher (header,
// server-side); it is never in a bundle, a URL, a log line or the database.
import { createHash } from 'node:crypto';
import {
  allowedUse, ALLOWED_PROVIDER_LICENCES, decideVersion, OCM_SNAPSHOT_RULES, ocmContent, ocmRecordDisplayable, parseOcmPois, sourceById, TERRITORY_BOUNDS,
  territoryByIso2, validateSnapshotBundle, type LicenceTerms, type SnapshotBundle,
} from '@tropos/shared';
import type { Queryable } from '../db/db';
import { syncRegister, type IngestResult } from './public-data';
import { emptyCounts } from './public-records';

const sha256 = (x: string) => createHash('sha256').update(x).digest('hex');

export interface OcmIngestOptions {
  mode: 'live' | 'snapshot' | 'fixture';
  sha256?: string;
  expectSha256?: string;
  /** Tests only: stand-ins for a completed licence review. Production uses the code register and the verified list. */
  terms?: LicenceTerms;
  allowedLicences?: string[];
}

export async function ingestOcmBundle(q: Queryable, bundle: unknown, opts: OcmIngestOptions): Promise<IngestResult> {
  const src = { ...sourceById('openchargemap')!, ...opts.terms };
  const allowed = opts.allowedLicences ?? ALLOWED_PROVIDER_LICENCES;
  const counts = emptyCounts();
  const report: IngestResult['report'] = { errors: [], indicators: {}, coverage: {} };
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('tropos.public-data:' || $1))`, [src.id]);
  const refuse = async (why: string[]) => {
    report.errors.push(...why);
    const r = await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, finished_at, report) VALUES ($1, $2, $3, 'refused', now(), $4) RETURNING id`, [src.id, opts.mode, opts.sha256 ?? null, JSON.stringify(report)]);
    return { runId: Number(r.rows[0]!.id), status: 'refused' as const, ...counts, report };
  };
  await syncRegister(q);
  if (opts.expectSha256 && opts.sha256 !== opts.expectSha256.toLowerCase()) return refuse([`file SHA-256 ${opts.sha256 ?? 'unknown'} is not the expected ${opts.expectSha256}`]);
  const check = validateSnapshotBundle(bundle, OCM_SNAPSHOT_RULES, sha256);
  if (check.fatal.length) return refuse(check.fatal);
  report.errors.push(...check.errors);
  if ((await q.query<{ suspended: boolean }>(`SELECT suspended FROM public_data_sources WHERE id = $1`, [src.id])).rows[0]?.suspended) return refuse(['source is suspended']);
  const store = allowedUse(src, 'store');
  if (!store.allowed) return refuse([`storage not permitted by the ${src.id} licence (${store.reason})`]);
  // Customer display needs the source's display permission AND the record's provider licence.
  const sourceDisplay = allowedUse(src, 'display').allowed;
  const b = bundle as SnapshotBundle;
  const run = Number((await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, bundle_created_at) VALUES ($1, $2, $3, 'running', $4) RETURNING id`, [src.id, opts.mode, opts.sha256 ?? null, b.createdAt])).rows[0]!.id);
  for (const r of b.requests) {
    if (r.status !== 200 || !r.body) continue;
    const country = new URL(r.url).searchParams.get('countrycode') ?? '';
    if (!territoryByIso2(country)) { report.errors.push(`countrycode ${country}: not a registered territory`); counts.rejected++; continue; }
    let body: unknown;
    try { body = JSON.parse(r.body); } catch { report.errors.push(`${country}: response is not JSON`); counts.rejected++; continue; }
    const p = parseOcmPois(body, { countryCode: country, bounds: TERRITORY_BOUNDS[country] });
    report.errors.push(...p.errors.map((e) => `${country}: ${e}`));
    counts.rejected += p.errors.length;
    const version = r.retrievedAt.slice(0, 10);
    const cov = ((report.coverage[country] ??= {})['charging-sites'] ??= { years: 0, withValue: 0, first: null, last: null });
    for (const site of p.sites) {
      counts.seen++; cov.years++;
      const hash = sha256(ocmContent(site));
      const display = sourceDisplay && ocmRecordDisplayable(site, allowed);
      if (display) cov.withValue++;
      const history = (await q.query<{ id: number; value: string; version: string; current: boolean }>(
        `SELECT id, content_hash || '|' || display_permitted AS value, dataset_version AS version, superseded_by IS NULL AS current FROM public_charging_sites WHERE source_id=$1 AND source_record_id=$2
         UNION ALL
         SELECT s.id, s.content_hash || '|' || s.display_permitted, c.dataset_version, s.superseded_by IS NULL FROM public_charging_site_confirmations c JOIN public_charging_sites s ON s.id = c.listing_id
          WHERE s.source_id=$1 AND s.source_record_id=$2`, [src.id, site.sourceRecordId])).rows.map((x) => ({ ...x, id: Number(x.id) }));
      // The permission is part of the value: a licence change re-records the listing with the new flag.
      const d = decideVersion(history, version, `${hash}|${display}`);
      if (d.kind === 'conflict') { counts.conflicts++; counts.rejected++; report.errors.push(`${site.sourceRecordId}: version ${version} already recorded with different content (conflict, not applied)`); continue; }
      if (d.kind === 'older') { counts.older++; continue; }
      if (d.kind === 'unchanged') {
        if (d.confirm !== null) await q.query(`INSERT INTO public_charging_site_confirmations (listing_id, dataset_version, run_id, retrieved_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [d.confirm, version, run, r.retrievedAt]);
        counts.unchanged++; continue;
      }
      const ins = await q.query<{ id: number }>(
        `INSERT INTO public_charging_sites (source_id, source_record_id, territory, name, town, latitude, longitude, connectors, access, operator, data_provider, provider_licence, provider_url,
           reported_operational, number_of_points, date_last_verified, date_last_status_update, display_permitted, content_hash, dataset_version, retrieved_at, original_ref, run_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING id`,
        [src.id, site.sourceRecordId, site.territory, site.name, site.town, site.latitude, site.longitude, JSON.stringify(site.connectors), JSON.stringify(site.access), site.operator,
          site.dataProvider.title, site.dataProvider.licence, site.dataProvider.url, site.reportedOperational, site.numberOfPoints, site.dateLastVerified, site.dateLastStatusUpdate,
          display, hash, version, r.retrievedAt, r.url, run]);
      if (d.kind === 'revise') { await q.query(`UPDATE public_charging_sites SET superseded_by=$1 WHERE id=$2`, [ins.rows[0]!.id, d.supersede]); counts.revised++; } else counts.inserted++;
    }
  }
  const status = report.errors.length === 0 ? 'succeeded' : counts.seen > 0 ? 'partial' : 'failed';
  await q.query(`UPDATE public_ingestion_runs SET status=$2, finished_at=now(), seen=$3, inserted=$4, unchanged=$5, revised=$6, rejected=$7, report=$8 WHERE id=$1`,
    [run, status, counts.seen, counts.inserted, counts.unchanged + counts.older, counts.revised, counts.rejected, JSON.stringify(report)]);
  if (counts.seen > 0) await q.query(`UPDATE public_data_sources SET last_ingested_at=now() WHERE id=$1`, [src.id]);
  return { runId: run, status, ...counts, report };
}
