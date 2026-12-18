// Public-data ingestion (Phase 6.7). Reads a snapshot bundle (scripts/public-data/fetch-worldbank.mts) and records
// it in the public_* tables (migration 0037).
//
// Guarantees:
// - Idempotent: re-ingesting the same bundle inserts nothing; the unique key is (source, indicator, territory,
//   boundary, period, dataset version).
// - History kept: a later dataset version with a different value adds a row and marks the previous one superseded.
//   The same value in a later version is "unchanged": the row (first publishing version) is kept and the later
//   version is recorded as a confirmation (0039). A version older than the newest confirmation never supersedes,
//   and a different value for an already-recorded version is a reported conflict, never applied.
// - Integrity: the bundle passes validateWbSnapshot (per-response SHA-256, host, path, query, timestamps) or is
//   refused whole; optionally the file SHA-256 must match an expected value.
// - Concurrency: an advisory lock per source serialises imports; migration 0038's deferred constraint guarantees
//   one current row per key at commit.
// - Untrusted input: the bundle and every response are validated; rejected records are counted and reported, and a
//   request for an indicator or host not in the register is refused.
// - Licence first: an indicator is stored only if the licence policy allows storage; display, API, export and
//   derived figures each have their own flag from the same policy. The evidence and the original provider (for
//   example the IEA) are recorded with the indicator.
// - Missing stays missing: a year the World Bank publishes without a value is stored as value NULL, provenance
//   'unavailable'.
// This module runs only from the CLI or seed (privileged path); requests never reach it.
import { createHash } from 'node:crypto';
import { allowedUse, parseWbIndicator, PUBLIC_SOURCES, sourceById, territoryByIso2, validateWbSnapshot, wbIndicatorTerms, wbMetadata, WB_INDICATORS, type DataUse, type WbMetadata } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { emptyCounts, recordObservation } from './public-records';

export interface SnapshotRequest { url: string; status: number; retrievedAt: string; sha256: string | null; body: string | null; error?: string }
export interface SnapshotBundle { kind: 'tropos.public-data.snapshot'; sourceId: string; createdAt: string; requests: SnapshotRequest[] }

export interface IngestResult { runId: number; status: 'succeeded' | 'partial' | 'failed' | 'refused'; seen: number; inserted: number; unchanged: number; revised: number; rejected: number; older: number; conflicts: number; report: IngestReport }
export interface IngestReport {
  errors: string[];
  indicators: Record<string, { licence: string; evidence: string; customerVisible: boolean; exportable: boolean; api: boolean; derive: boolean }>;
  coverage: Record<string, Record<string, { years: number; withValue: number; first: string | null; last: string | null }>>; // territory → indicator
}

/** Copy the code register into the database (sources and the World Bank indicators). Licence evidence already
 *  recorded for an indicator is kept; the source row always follows the code. */
export async function syncRegister(q: Queryable) {
  for (const s of PUBLIC_SOURCES) {
    await q.query(
      `INSERT INTO public_data_sources (id, publisher, dataset_name, original_url, access_url, licence_name, licence_url, licence_status,
         commercial_reuse, redistribution, storage_caching, derivatives, attribution, third_party_restrictions, geographic_coverage,
         temporal_coverage, update_frequency, last_licence_review, verification, quality_limitations, reviewer, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21, now())
       ON CONFLICT (id) DO UPDATE SET publisher=EXCLUDED.publisher, dataset_name=EXCLUDED.dataset_name, original_url=EXCLUDED.original_url,
         access_url=EXCLUDED.access_url, licence_name=EXCLUDED.licence_name, licence_url=EXCLUDED.licence_url, licence_status=EXCLUDED.licence_status,
         commercial_reuse=EXCLUDED.commercial_reuse, redistribution=EXCLUDED.redistribution, storage_caching=EXCLUDED.storage_caching,
         derivatives=EXCLUDED.derivatives, attribution=EXCLUDED.attribution, third_party_restrictions=EXCLUDED.third_party_restrictions,
         geographic_coverage=EXCLUDED.geographic_coverage, temporal_coverage=EXCLUDED.temporal_coverage, update_frequency=EXCLUDED.update_frequency,
         last_licence_review=EXCLUDED.last_licence_review, verification=EXCLUDED.verification, quality_limitations=EXCLUDED.quality_limitations,
         reviewer=EXCLUDED.reviewer, updated_at=now()`,
      [s.id, s.publisher, s.datasetName, s.originalUrl, s.accessUrl, s.licenceName, s.licenceUrl, s.status, s.commercialReuse, s.redistribution,
        s.storageCaching, s.derivatives, s.attribution, s.thirdPartyRestrictions, s.geographicCoverage, s.temporalCoverage, s.updateFrequency,
        s.lastLicenceReview, s.verification, s.qualityLimitations, s.reviewer]);
  }
  const wb = sourceById('worldbank.wdi')!;
  for (const i of WB_INDICATORS) {
    await q.query(
      `INSERT INTO public_indicators (source_id, code, name, unit, decimals, licence_status, licence_name, licence_url, licence_evidence)
       VALUES ('worldbank.wdi', $1, $2, $3, $4, $5, $6, $7, 'source-level licence (no indicator metadata reviewed yet)')
       ON CONFLICT (source_id, code) DO UPDATE SET name=EXCLUDED.name, unit=EXCLUDED.unit, decimals=EXCLUDED.decimals`,
      [i.code, i.name, i.unit, i.decimals, wb.status, wb.licenceName, wb.licenceUrl]);
  }
}

const WB_DATA_URL = /^https:\/\/api\.worldbank\.org\/v2\/country\/([A-Z]{2})\/indicator\/([A-Z0-9.]+)\?/;
const WB_META_URL = /^https:\/\/api\.worldbank\.org\/v2\/sources\/2\/series\/([A-Z0-9.]+)\/metadata\?/;
const sha256 = (x: string) => createHash('sha256').update(x).digest('hex');

export interface IngestOptions {
  mode: 'live' | 'snapshot' | 'fixture';
  /** SHA-256 of the bundle file as read (recorded with the run). */
  sha256?: string;
  /** When given, the bundle is refused unless its file SHA-256 equals this (for example the value published with
   *  the GitHub artifact). */
  expectSha256?: string;
}

export async function ingestWorldBankBundle(q: Queryable, bundle: unknown, opts: IngestOptions): Promise<IngestResult> {
  const report: IngestReport = { errors: [], indicators: {}, coverage: {} };
  const counts = emptyCounts();
  const b = bundle as Partial<SnapshotBundle>;
  const src = sourceById('worldbank.wdi')!;
  // Imports of one source run one at a time (released at commit). Together with the deferred one-current-row
  // constraint (0038), two concurrent imports can neither interleave revisions nor leave two current values.
  await q.query(`SELECT pg_advisory_xact_lock(hashtext('tropos.public-data:' || $1))`, [src.id]);
  const refuse = async (why: string[]) => {
    report.errors.push(...why);
    const r = await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, finished_at, report) VALUES ('worldbank.wdi', $1, $2, 'refused', now(), $3) RETURNING id`, [opts.mode, opts.sha256 ?? null, JSON.stringify(report)]);
    return { runId: Number(r.rows[0]!.id), status: 'refused' as const, ...counts, report };
  };
  await syncRegister(q);
  if (opts.expectSha256 && opts.sha256 !== opts.expectSha256.toLowerCase()) return refuse([`file SHA-256 ${opts.sha256 ?? 'unknown'} is not the expected ${opts.expectSha256}`]);
  // Integrity first: a bundle with any altered response, foreign host or duplicated request is refused whole, so a
  // tampered or inconsistent snapshot can never replace good data.
  const check = validateWbSnapshot(bundle, sha256);
  if (check.fatal.length) return refuse(check.fatal);
  report.errors.push(...check.errors);
  const suspended = (await q.query<{ suspended: boolean }>(`SELECT suspended FROM public_data_sources WHERE id = $1`, [src.id])).rows[0]?.suspended;
  if (suspended) return refuse(['source is suspended']);
  const run = Number((await q.query<{ id: number }>(`INSERT INTO public_ingestion_runs (source_id, mode, snapshot_sha256, status, bundle_created_at) VALUES ('worldbank.wdi', $1, $2, 'running', $3) RETURNING id`, [opts.mode, opts.sha256 ?? null, b.createdAt])).rows[0]!.id);
  const known = new Set(WB_INDICATORS.map((i) => i.code));
  const unitOf = new Map(WB_INDICATORS.map((i) => [i.code, i.unit]));

  // 1) Licence and attribution per indicator, from the metadata responses in the bundle.
  const termsByIndicator = new Map<string, ReturnType<typeof wbIndicatorTerms>>();
  for (const r of b.requests!) {
    const m = WB_META_URL.exec(r?.url ?? '');
    if (!m || !known.has(m[1]!) || r.status !== 200 || !r.body) continue;
    let meta: WbMetadata | null = null;
    try { meta = wbMetadata(JSON.parse(r.body), m[1]!); } catch { report.errors.push(`${m[1]} metadata: not JSON`); }
    const t = wbIndicatorTerms(meta);
    termsByIndicator.set(m[1]!, t);
    const use = (u: DataUse) => allowedUse(t.terms, u).allowed;
    await q.query(
      `UPDATE public_indicators SET licence_status=$3, licence_name=$4, licence_url=$5, licence_evidence=$6, customer_visible=$7, exportable=$8,
         api_permitted=$9, derivatives_permitted=$10, provider=$11, definition=$12, methodology=$13, limitations=$14, metadata_ref=$15, periodicity=$16
       WHERE source_id=$1 AND code=$2`,
      [src.id, m[1], t.terms.status, t.terms.licenceName, t.terms.licenceUrl, `${t.evidence}; run ${run}`, use('display'), use('export'), use('api'), use('derive'),
        meta?.provider ?? null, meta?.definition ?? null, meta?.methodology ?? null, meta?.limitations ?? null, r.url, meta?.periodicity ?? null]);
    report.indicators[m[1]!] = { licence: t.terms.status, evidence: t.evidence, customerVisible: use('display'), exportable: use('export'), api: use('api'), derive: use('derive') };
  }
  // An indicator's licence changes only when this bundle carries its metadata; otherwise the terms recorded by an
  // earlier run stand (rebuilt from the stored licence and provider), so a partial snapshot never erases evidence
  // and never upgrades it either.
  for (const code of known) {
    if (termsByIndicator.has(code)) continue;
    const cur = (await q.query<{ licence_status: string; licence_name: string | null; licence_url: string | null; provider: string | null }>(`SELECT licence_status, licence_name, licence_url, provider FROM public_indicators WHERE source_id=$1 AND code=$2`, [src.id, code])).rows[0];
    termsByIndicator.set(code, wbIndicatorTerms(cur?.licence_name === 'CC BY 4.0' ? { licenceType: 'CC BY 4.0', licenceUrl: cur.licence_url, provider: cur.provider } : null));
  }

  // 2) Observations.
  for (const r of b.requests!) {
    const url = typeof r?.url === 'string' ? r.url : '';
    if (WB_META_URL.test(url)) continue;
    const m = WB_DATA_URL.exec(url);
    if (!m) { report.errors.push(`unexpected request in bundle: ${url.slice(0, 120)}`); counts.rejected++; continue; }
    const [, country, code] = m as unknown as [string, string, string];
    if (!known.has(code) || !territoryByIso2(country)) { report.errors.push(`${code} for ${country}: not in the register`); counts.rejected++; continue; }
    if (r.status !== 200 || !r.body) { report.errors.push(`${code} ${country}: HTTP ${r.status}${r.error ? ` (${r.error})` : ''}`); continue; }
    const terms = termsByIndicator.get(code)!.terms;
    if (!allowedUse(terms, 'store').allowed) { report.errors.push(`${code}: storage not permitted by its licence; not stored`); continue; }
    let body: unknown;
    try { body = JSON.parse(r.body); } catch { report.errors.push(`${code} ${country}: response is not JSON`); counts.rejected++; continue; }
    const p = parseWbIndicator(body, { indicator: code, country });
    for (const e of p.errors) report.errors.push(`${code} ${country}: ${e}`);
    counts.rejected += p.errors.length;
    if (!p.lastUpdated) continue;
    const version = p.lastUpdated;
    const cov = ((report.coverage[country] ??= {})[code] ??= { years: 0, withValue: 0, first: null, last: null });
    for (const row of p.rows) {
      cov.years++;
      if (row.value !== null) { cov.withValue++; cov.first = !cov.first || row.period < cov.first ? row.period : cov.first; cov.last = !cov.last || row.period > cov.last ? row.period : cov.last; }
      // Version decision and storage are shared with every source (public-records.ts, decideVersion).
      await recordObservation(q, {
        indicator: code, territory: country, boundary: 'national', pointId: '', temporal: 'annual', period: row.period, value: row.value,
        unit: unitOf.get(code)!, provenance: 'publicly_reported', latitude: null, longitude: null, flags: row.obsStatus ? [`obs_status:${row.obsStatus}`] : [],
      }, { sourceId: src.id, version, retrievedAt: r.retrievedAt, originalRef: url, methodVersion: `WDI ${version}`, licenceRef: terms.licenceName ?? terms.status, runId: run, valuesInDiagnostics: allowedUse(terms, 'display').allowed }, counts, report.errors);
    }
  }
  (report as IngestReport & { older?: number; conflicts?: number }).older = counts.older;
  (report as IngestReport & { older?: number; conflicts?: number }).conflicts = counts.conflicts;
  const status = report.errors.length === 0 ? 'succeeded' : counts.seen > 0 ? 'partial' : 'failed';
  await q.query(`UPDATE public_ingestion_runs SET status=$2, finished_at=now(), seen=$3, inserted=$4, unchanged=$5, revised=$6, rejected=$7, report=$8 WHERE id=$1`,
    [run, status, counts.seen, counts.inserted, counts.unchanged + counts.older, counts.revised, counts.rejected, JSON.stringify(report)]);
  if (counts.seen > 0) await q.query(`UPDATE public_data_sources SET last_ingested_at=now() WHERE id=$1`, [src.id]);
  return { runId: run, status, ...counts, report };
}
