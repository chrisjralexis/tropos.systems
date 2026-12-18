// Source-independent contracts for public data (Phase 6.7.3). World Bank, NASA POWER and Open Charge Map adapters
// all produce the same shapes, so storage, version integrity, licensing and quality reporting are written once.
//
// Separation of concerns:
//   adapters (worldbank.ts, nasa-power.ts, open-charge-map.ts)  build requests, parse and validate one source's responses
//   contracts (this file)                                        shared types, version decision, snapshot checks, staleness, health
//   licence.ts                                                   what each use needs (fail closed)
//   Core services/public-data*.ts                                storage, ingestion runs, the advisory lock
//   Core modules/public-data.ts                                  API: which flags each route requires
// This file has no Node or browser-only imports.

export type PublicProvenance =
  | 'publicly_reported' | 'officially_submitted' | 'independently_verified' | 'modelled' | 'estimated'
  | 'forecast' | 'simulated' | 'user_supplied' | 'unavailable';
export type Boundary = 'national' | 'subnational' | 'regional' | 'point';
export type Temporal = 'annual' | 'monthly' | 'climatology';

/** What kind of evidence a value is, for screens and reports. Never upgraded by Tropos. */
export type QualityClass =
  | 'official_statistic'   // published by a statistical body (World Bank WDI)
  | 'modelled_resource'    // satellite or reanalysis model output (NASA POWER): not a measurement at a site
  | 'community_reported'   // crowd-sourced listings (Open Charge Map): may be outdated or wrong
  | 'synthetic_fixture';   // invented test data; never shown as real

/** One parsed value from any source, before storage. A missing value is `null` with provenance 'unavailable'. */
export interface ParsedRecord {
  indicator: string;
  territory: string;
  boundary: Boundary;
  /** '' for national figures; the registered point id for point data. */
  pointId: string;
  temporal: Temporal;
  period: string;
  value: number | null;
  unit: string;
  provenance: PublicProvenance;
  latitude: number | null;
  longitude: number | null;
  flags: string[];
}

/** A record's known history: rows that published a value (current or superseded) and later versions that
 *  re-confirmed one (`public_observation_confirmations`). `value` is the stored text form (NUMERIC::text). */
export interface VersionHistoryRow { id: number; value: string | null; version: string; current: boolean }

export type VersionDecision =
  | { kind: 'conflict'; recorded: string | null }    // this version already says something else: report, do not apply
  | { kind: 'older' }                                // older than the newest confirmation of the current value: ignore
  | { kind: 'unchanged'; confirm: number | null }    // same value; confirm = observation id to record a newer confirmation for
  | { kind: 'insert' }                               // first value for this record
  | { kind: 'revise'; supersede: number };           // newer version, different value: new row supersedes the current one

/**
 * Decide what an incoming (version, value) does to a record, from its history. Dataset versions must sort in time
 * order as text (ISO dates). Phase 6.7.3 finding A: compare with the NEWEST version that published or confirmed the
 * current value, not the first one, or a late older snapshot can replace a value a newer one confirmed.
 */
export function decideVersion(history: VersionHistoryRow[], version: string, value: number | string | null, same?: (stored: string | null) => boolean): VersionDecision {
  // Numbers compare numerically (NUMERIC text "5.10" equals 5.1); strings (for example a record's content hash)
  // compare exactly. `same` overrides both.
  const eq = same ?? ((v: string | null) => (v === null ? value === null : value !== null && (typeof value === 'number' ? Number(v) === value : v === value)));
  const atVersion = history.filter((h) => h.version === version);
  if (atVersion.length && !atVersion.some((h) => eq(h.value))) return { kind: 'conflict', recorded: atVersion[0]!.value };
  const current = history.filter((h) => h.current);
  const cur = current[0];
  if (!cur) return atVersion.length ? { kind: 'older' } : { kind: 'insert' };
  const confirmed = current.map((h) => h.version).sort().pop()!;
  if (version < confirmed) return { kind: 'older' };
  if (eq(cur.value)) return { kind: 'unchanged', confirm: version > confirmed ? cur.id : null };
  return { kind: 'revise', supersede: cur.id };
}

/** A retrieval snapshot from any source: every request with its status, time and body checksum. */
export interface SnapshotRequest { url: string; status: number; retrievedAt: string; sha256: string | null; body: string | null; error?: string }
export interface SnapshotBundle { kind: 'tropos.public-data.snapshot'; sourceId: string; createdAt: string; requests: SnapshotRequest[] }

export interface SnapshotRules {
  sourceId: string;
  hosts: string[];
  /** Allowed request paths; anything else is fatal. */
  paths: RegExp[];
  /** Allowed query parameter names. Others are an error for that response. */
  query: string[];
  maxRequests: number;
  maxBodyBytes: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Integrity check for a snapshot bundle. Fatal (the bundle is refused whole): wrong kind or source, too many
 * requests, a foreign host or path, a duplicated request, a body that does not match its SHA-256, an invalid time.
 * Errors (that response is skipped): non-200 status, an unexpected query parameter, an oversized body.
 */
export function validateSnapshotBundle(bundle: unknown, rules: SnapshotRules, sha256: (s: string) => string): { fatal: string[]; errors: string[] } {
  const out = { fatal: [] as string[], errors: [] as string[] };
  if (!isObj(bundle) || bundle.kind !== 'tropos.public-data.snapshot' || bundle.sourceId !== rules.sourceId || !Array.isArray(bundle.requests)) {
    out.fatal.push(`not a ${rules.sourceId} snapshot bundle`); return out;
  }
  if (!Number.isFinite(Date.parse(String(bundle.createdAt)))) out.fatal.push('bundle createdAt is not a timestamp');
  if (bundle.requests.length > rules.maxRequests) out.fatal.push(`too many requests (${bundle.requests.length} > ${rules.maxRequests})`);
  const seen = new Set<string>();
  bundle.requests.forEach((r, i) => {
    const at = `request ${i + 1}`;
    if (!isObj(r)) { out.fatal.push(`${at}: not an object`); return; }
    let u: URL; try { u = new URL(String(r.url)); } catch { out.fatal.push(`${at}: invalid URL`); return; }
    if (u.protocol !== 'https:' || !rules.hosts.includes(u.hostname)) { out.fatal.push(`${at}: host ${u.hostname} is not allowed for ${rules.sourceId}`); return; }
    if (!rules.paths.some((p) => p.test(u.pathname))) { out.fatal.push(`${at}: path ${u.pathname} is not allowed`); return; }
    if (seen.has(u.href)) out.fatal.push(`${at}: duplicated request`);
    seen.add(u.href);
    if (!Number.isFinite(Date.parse(String(r.retrievedAt)))) out.fatal.push(`${at}: retrievedAt is not a timestamp`);
    if (typeof r.body === 'string') {
      if (r.sha256 !== sha256(r.body)) out.fatal.push(`${at}: body does not match its recorded SHA-256`);
      if (r.body.length > rules.maxBodyBytes) out.errors.push(`${at}: body larger than ${rules.maxBodyBytes} bytes`);
    }
    const extra = [...u.searchParams.keys()].filter((k) => !rules.query.includes(k));
    if (extra.length) out.errors.push(`${at}: unexpected query parameters ${extra.join(', ')}`);
    if (r.status !== 200) out.errors.push(`${at}: HTTP ${String(r.status)}`);
  });
  return out;
}

/** Freshness of a value from the time it was retrieved (or published). Unknown time = 'unknown', never 'fresh'. */
export function staleness(at: string | null | undefined, now: Date, maxAgeDays: number): 'fresh' | 'stale' | 'unknown' {
  const t = at ? Date.parse(at) : NaN;
  if (!Number.isFinite(t)) return 'unknown';
  return now.getTime() - t > maxAgeDays * 86_400_000 ? 'stale' : 'fresh';
}

export interface RunSummary { status: 'succeeded' | 'partial' | 'failed' | 'refused' | 'running'; finishedAt: string | null }
export type SourceHealthState = 'healthy' | 'degraded' | 'failing' | 'suspended' | 'never_ingested';

/** Health of a source from its recent ingestion runs (newest first) and suspension flag. */
export function sourceHealth(runs: RunSummary[], suspended: boolean): { state: SourceHealthState; lastSuccessAt: string | null; consecutiveFailures: number } {
  const lastSuccess = runs.find((r) => r.status === 'succeeded' || r.status === 'partial');
  let consecutiveFailures = 0;
  for (const r of runs) { if (r.status === 'failed' || r.status === 'refused') consecutiveFailures++; else if (r.status !== 'running') break; }
  const state: SourceHealthState = suspended ? 'suspended' : !runs.length || !lastSuccess && consecutiveFailures === 0 ? 'never_ingested'
    : consecutiveFailures >= 3 || !lastSuccess ? 'failing' : consecutiveFailures > 0 || runs[0]?.status === 'partial' ? 'degraded' : 'healthy';
  return { state, lastSuccessAt: lastSuccess?.finishedAt ?? null, consecutiveFailures };
}

export interface SafeFetchOptions {
  allowedHosts: string[];
  timeoutMs?: number;
  maxBytes?: number;
  /** Retries after the first attempt, for timeouts, network errors, 429 and 5xx only. */
  retries?: number;
  /** Injected for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  headers?: Record<string, string>;
}

/**
 * The only way a public-data adapter contacts a network service. The URL is built by the adapter from registered
 * parameters (never from user input) and checked again here: HTTPS, an allowed host, no redirects (a redirect could
 * leave the allowlist), a timeout per attempt, a response size limit and a bounded number of retries with backoff.
 * Headers (for example an API key) are sent but never part of the URL, so they do not reach request logs.
 */
export async function safeFetch(url: string, o: SafeFetchOptions): Promise<{ status: number; body: string }> {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !o.allowedHosts.includes(u.hostname)) throw new Error(`refused: ${u.hostname} is not an allowed host`);
  if (u.username || u.password) throw new Error('refused: credentials in URL');
  const f = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const retries = Math.min(Math.max(o.retries ?? 2, 0), 5);
  const maxBytes = o.maxBytes ?? 5_000_000;
  let last = 'no attempt';
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt) await sleep(500 * 2 ** (attempt - 1));
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 20_000);
    try {
      const r = await f(u.href, { signal: ctl.signal, redirect: 'manual', headers: o.headers });
      if (r.status >= 300 && r.status < 400) throw Object.assign(new Error(`refused: redirect (HTTP ${r.status})`), { final: true });
      const declared = Number(r.headers.get('content-length') ?? NaN);
      if (Number.isFinite(declared) && declared > maxBytes) throw Object.assign(new Error(`refused: response larger than ${maxBytes} bytes`), { final: true });
      const body = await r.text();
      if (body.length > maxBytes) throw Object.assign(new Error(`refused: response larger than ${maxBytes} bytes`), { final: true });
      if (r.status === 429 || r.status >= 500) { last = `HTTP ${r.status}`; continue; }
      return { status: r.status, body };
    } catch (e) {
      if ((e as { final?: boolean }).final) throw e;
      last = (e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message;
    } finally { clearTimeout(timer); }
  }
  throw new Error(`failed after ${retries + 1} attempts: ${last}`);
}
