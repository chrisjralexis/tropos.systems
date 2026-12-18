// World Bank API v2 response parsing (Phase 6.7). Downloaded data is untrusted input: every field is checked, nothing
// is coerced, and a response that is not exactly the indicator and country asked for is rejected.
//
// Response shape (https://datahelpdesk.worldbank.org/knowledgebase/articles/898581):
//   [ { page, pages, per_page, total, sourceid, sourcename, lastupdated },
//     [ { indicator: {id, value}, country: {id, value}, countryiso3code, date: "2023", value: number|null,
//         unit, obs_status, decimal }, ... ] ]
// An error is a one-element array: [ { message: [ { id, key, value } ] } ].
// `value: null` means the World Bank publishes no value for that year. It is kept as "no value", never 0.

import type { LicenceTerms } from './licence';
import { allowedUse } from './licence';
import { sourceById } from './sources';

export interface WbRow {
  indicator: string;
  territory: string;     // ISO 3166-1 alpha-2, as the API's country.id
  iso3: string;
  period: string;        // YYYY
  value: number | null;  // null = no value published for that year
  obsStatus: string | null;
  decimals: number | null;
}
export interface WbParsed {
  lastUpdated: string | null;   // dataset version (YYYY-MM-DD)
  sourceName: string | null;
  rows: WbRow[];
  errors: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : null);

export function parseWbIndicator(body: unknown, expect: { indicator: string; country: string }): WbParsed {
  const out: WbParsed = { lastUpdated: null, sourceName: null, rows: [], errors: [] };
  if (!Array.isArray(body) || body.length === 0) { out.errors.push('not a World Bank v2 response (expected a JSON array)'); return out; }
  const head = body[0];
  if (isObj(head) && Array.isArray(head.message)) {
    out.errors.push(`World Bank API error: ${head.message.map((m) => (isObj(m) ? `${str(m.key) ?? ''} ${str(m.value) ?? ''}`.trim() : '?')).join('; ')}`);
    return out;
  }
  if (!isObj(head)) { out.errors.push('missing paging header'); return out; }
  const pages = Number(head.pages);
  if (Number.isFinite(pages) && pages > 1) out.errors.push(`response has ${pages} pages; request with a larger per_page (rows beyond page 1 would be missing)`);
  const lu = str(head.lastupdated);
  out.lastUpdated = lu && /^\d{4}-\d{2}-\d{2}$/.test(lu) ? lu : null;
  if (!out.lastUpdated) out.errors.push('missing or invalid "lastupdated" (dataset version)');
  out.sourceName = str(head.sourcename);
  const rows = body[1];
  if (rows === null || rows === undefined) return out; // a valid response with no data at all (total 0)
  if (!Array.isArray(rows)) { out.errors.push('data part is not an array'); return out; }
  rows.forEach((r, i) => {
    const at = `row ${i + 1}`;
    if (!isObj(r) || !isObj(r.indicator) || !isObj(r.country)) { out.errors.push(`${at}: malformed record`); return; }
    const ind = str(r.indicator.id), cty = str(r.country.id), iso3 = str(r.countryiso3code), date = str(r.date);
    if (ind !== expect.indicator) { out.errors.push(`${at}: indicator ${ind} is not the one requested (${expect.indicator})`); return; }
    if (cty !== expect.country) { out.errors.push(`${at}: country ${cty} is not the one requested (${expect.country})`); return; }
    if (!date || !/^\d{4}$/.test(date)) { out.errors.push(`${at}: period "${date}" is not an annual year`); return; }
    let value: number | null = null;
    if (r.value !== null) {
      if (typeof r.value !== 'number' || !Number.isFinite(r.value)) { out.errors.push(`${at}: value is not a number`); return; }
      value = r.value;
    }
    out.rows.push({ indicator: ind, territory: cty, iso3: iso3 ?? '', period: date, value, obsStatus: str(r.obs_status) || null, decimals: typeof r.decimal === 'number' ? r.decimal : null });
  });
  const seen = new Set<string>();
  for (const r of out.rows) { if (seen.has(r.period)) out.errors.push(`duplicate period ${r.period} in one response`); seen.add(r.period); }
  return out;
}

/**
 * The licence an indicator's own metadata states (World Bank API: /v2/sources/2/series/{code}/metadata).
 * Returns null when the metadata names no licence, which keeps the indicator AMBER.
 */
export function wbLicenceFromMetadata(body: unknown, code: string): { type: string; url: string | null } | null {
  const sources = isObj(body) && Array.isArray(body.source) ? body.source : Array.isArray(body) && isObj(body[0]) && Array.isArray((body[0] as any).source) ? (body[0] as any).source : null;
  if (!sources) return null;
  for (const s of sources) {
    for (const c of (isObj(s) && Array.isArray(s.concept) ? s.concept : [])) {
      for (const v of (isObj(c) && Array.isArray(c.variable) ? c.variable : [])) {
        if (!isObj(v) || str(v.id) !== code || !Array.isArray(v.metatype)) continue;
        const get = (re: RegExp) => { const m = (v.metatype as unknown[]).find((x) => isObj(x) && re.test(str(x.id) ?? '')); return isObj(m) ? str(m.value) : null; };
        const type = get(/^licen[cs]e[_ ]?type$/i);
        if (type) return { type: type.trim(), url: get(/^licen[cs]e[_ ]?url$/i) };
      }
    }
  }
  return null;
}

/** Only an explicit Creative Commons Attribution 4.0 statement makes an indicator GREEN. */
export const isCcBy4 = (licenceType: string | null | undefined) => !!licenceType && /^cc[\s-]?by[\s-]?4\.0$/i.test(licenceType.replace(/\s+/g, ' ').replace('BY-4.0', 'BY 4.0').trim());

/** The parts of an indicator's World Bank metadata that Tropos keeps and shows (attribution, definition, limits). */
export interface WbMetadata {
  licenceType: string | null; licenceUrl: string | null;
  /** The original data provider(s) named by the World Bank ("Source" field), for example the IEA. */
  provider: string | null;
  name: string | null; definition: string | null; methodology: string | null; limitations: string | null; unit: string | null; periodicity: string | null;
}

export function wbMetadata(body: unknown, code: string): WbMetadata | null {
  const sources = isObj(body) && Array.isArray(body.source) ? body.source : Array.isArray(body) && isObj(body[0]) && Array.isArray((body[0] as any).source) ? (body[0] as any).source : null;
  if (!sources) return null;
  for (const s of sources) for (const c of (isObj(s) && Array.isArray(s.concept) ? s.concept : [])) for (const v of (isObj(c) && Array.isArray(c.variable) ? c.variable : [])) {
    if (!isObj(v) || str(v.id) !== code || !Array.isArray(v.metatype)) continue;
    const get = (re: RegExp) => { const m = (v.metatype as unknown[]).find((x) => isObj(x) && re.test(str(x.id) ?? '')); const val = isObj(m) ? str(m.value) : null; return val ? val.trim() : null; };
    return {
      licenceType: get(/^licen[cs]e[_ ]?type$/i), licenceUrl: get(/^licen[cs]e[_ ]?url$/i), provider: get(/^source$/i), name: get(/^indicatorname$/i),
      definition: get(/^longdefinition$/i), methodology: get(/^statisticalconceptandmethodology$/i), limitations: get(/^limitationsandexceptions$/i),
      unit: get(/^unitofmeasure$/i), periodicity: get(/^periodicity$/i),
    };
  }
  return null;
}

/** The IEA's own data terms are not covered by a World Bank licence string, so IEA-derived series are held back
 *  from redistribution and derived calculations until confirmed (docs/public-data/permission-requests.md #1). */
export const isIeaDerived = (provider: string | null | undefined) => !!provider && /International Energy Agency|\bIEA\b/.test(provider);

/**
 * Licence terms for one World Bank indicator, from its own metadata:
 * - no CC BY 4.0 statement → the source's terms (AMBER: stored for review only);
 * - CC BY 4.0, provider not the IEA → GREEN for display, API, export and derived figures, with attribution;
 * - CC BY 4.0, IEA-derived → GREEN for display with dual attribution only (redistribution and derivatives pending).
 * Publication in the public repository is not cleared for any World Bank series until the dataset terms and the
 * metadata redistribution conditions are reviewed (Phase 6.7 brief §2B).
 */
export function wbIndicatorTerms(meta: Pick<WbMetadata, 'licenceType' | 'licenceUrl' | 'provider'> | null): { terms: LicenceTerms; evidence: string } {
  const src = sourceById('worldbank.wdi')!;
  if (!meta || !isCcBy4(meta.licenceType)) {
    return { terms: src, evidence: meta?.licenceType ? `indicator metadata states "${meta.licenceType}" (not CC BY 4.0): kept ${src.status.toUpperCase()}` : `no licence in the indicator metadata: kept ${src.status.toUpperCase()}` };
  }
  const iea = isIeaDerived(meta.provider);
  // IEA-derived series: the World Bank's CC BY 4.0 statement does not settle the IEA's own terms for commercial use
  // of its energy statistics, so every customer-facing use fails closed until the IEA (or the World Bank, for its
  // WDI copy) confirms it. The values are stored for internal licence review only; screens show the indicator as a
  // reference (name, provider, link) without values.
  const ieaUnknown = { commercialReuse: 'unknown', commercialDisplay: 'unknown', derivatives: 'unknown', redistribution: 'unknown', exportDownload: 'unknown' } as const;
  return {
    terms: {
      ...src, status: 'green', licenceName: 'CC BY 4.0', licenceUrl: meta.licenceUrl ?? src.licenceUrl,
      commercialReuse: 'conditional', storageCaching: 'permitted', commercialDisplay: 'conditional', derivatives: 'conditional',
      redistribution: 'conditional', exportDownload: 'conditional', publicRepository: 'unknown',
      // Unknown is AMBER: the status says so too, not just the per-use permissions.
      ...(iea ? { ...ieaUnknown, status: 'amber' as const } : {}),
      thirdPartyRestrictions: iea ? 'Underlying data from the International Energy Agency; IEA terms for commercial display, redistribution and derived works not yet confirmed.' : src.thirdPartyRestrictions,
    },
    evidence: `indicator metadata states License_Type "${meta.licenceType}"${meta.licenceUrl ? ` (${meta.licenceUrl})` : ''}${iea ? '; provider IEA: stored for internal licence review only (reference-only in screens) until IEA terms are confirmed' : ''}`,
  };
}

export interface SnapshotCheck { fatal: string[]; errors: string[]; indicators: string[]; countries: string[]; datasetVersions: string[] }

/**
 * Integrity check of a World Bank snapshot bundle, shared by ingestion and the commit guard. `sha256` hashes a
 * string (passed in so this file stays free of Node-only modules).
 * Fatal (the whole bundle is refused): wrong kind or source, a response whose body does not match its recorded
 * SHA-256 (tampering), a request to another host or path, a duplicated request, an invalid timestamp.
 * Errors (that response is skipped): non-200 status, unexpected query parameters, a missing metadata response.
 */
export function validateWbSnapshot(bundle: unknown, sha256: (s: string) => string): SnapshotCheck {
  const out: SnapshotCheck = { fatal: [], errors: [], indicators: [], countries: [], datasetVersions: [] };
  const b = bundle as Record<string, unknown>;
  if (!isObj(b) || b.kind !== 'tropos.public-data.snapshot' || b.sourceId !== 'worldbank.wdi' || !Array.isArray(b.requests)) { out.fatal.push('not a World Bank snapshot bundle'); return out; }
  const created = Date.parse(String(b.createdAt));
  if (!Number.isFinite(created)) out.fatal.push('bundle createdAt is not a timestamp');
  const seen = new Set<string>(); const meta = new Set<string>(); const data = new Set<string>(); const ctry = new Set<string>(); const versions = new Set<string>();
  (b.requests as unknown[]).forEach((r, i) => {
    const at = `request ${i + 1}`;
    if (!isObj(r)) { out.fatal.push(`${at}: not an object`); return; }
    const url = str(r.url) ?? '';
    let u: URL; try { u = new URL(url); } catch { out.fatal.push(`${at}: invalid URL`); return; }
    if (u.protocol !== 'https:' || u.hostname !== 'api.worldbank.org') { out.fatal.push(`${at}: host ${u.hostname} is not the World Bank API`); return; }
    if (seen.has(url)) out.fatal.push(`${at}: duplicated request ${u.pathname}`);
    seen.add(url);
    const ts = Date.parse(String(r.retrievedAt));
    if (!Number.isFinite(ts) || (Number.isFinite(created) && (ts > created + 60_000 || ts < created - 6 * 3600_000))) out.fatal.push(`${at}: retrievedAt missing or outside the bundle's retrieval window`);
    const body = str(r.body);
    if (body !== null && str(r.sha256) !== sha256(body)) out.fatal.push(`${at}: body does not match its recorded SHA-256 (altered after retrieval)`);
    if (r.status !== 200 || body === null) { out.errors.push(`${at}: HTTP ${String(r.status)}, no usable body`); return; }
    if (u.searchParams.get('format') !== 'json') out.errors.push(`${at}: format=json missing`);
    const md = /^\/v2\/sources\/2\/series\/([A-Z0-9.]+)\/metadata$/.exec(u.pathname);
    const dd = /^\/v2\/country\/([A-Z]{2})\/indicator\/([A-Z0-9.]+)$/.exec(u.pathname);
    if (md) { meta.add(md[1]!); return; }
    if (!dd) { out.fatal.push(`${at}: path ${u.pathname} is not a World Bank indicator or metadata request`); return; }
    if (!/^\d{4}:\d{4}$/.test(u.searchParams.get('date') ?? '') || !(Number(u.searchParams.get('per_page')) >= 100)) out.errors.push(`${at}: date range or per_page missing (risk of a truncated series)`);
    data.add(dd[2]!); ctry.add(dd[1]!);
    try { const j = JSON.parse(body); if (Array.isArray(j) && isObj(j[0]) && str(j[0].lastupdated)) versions.add(str(j[0].lastupdated)!); } catch { /* reported by the parser */ }
  });
  for (const code of data) if (!meta.has(code)) out.errors.push(`${code}: no metadata response in the bundle (licence and attribution cannot be confirmed)`);
  out.indicators = [...data].sort(); out.countries = [...ctry].sort(); out.datasetVersions = [...versions].sort();
  return out;
}

/**
 * Why a World Bank snapshot bundle may NOT be committed to the (public) repository; empty = allowed.
 * The bundle must pass the integrity check, and every indicator in it must be cleared for 'commit' by its own
 * metadata (wbIndicatorTerms). Today no World Bank series is cleared for the public repository.
 */
export function wbBundleCommitViolations(bundle: unknown, sourceStatus: 'green' | 'amber' | 'red' | null, sha256: (s: string) => string): string[] {
  const v: string[] = [];
  if (sourceStatus === 'red' || sourceStatus === null) v.push(`source status ${sourceStatus ?? 'unknown'}: no data files may be committed`);
  const chk = validateWbSnapshot(bundle, sha256);
  if (chk.fatal.length) return [...v, ...chk.fatal];
  const reqs = (bundle as { requests: Record<string, unknown>[] }).requests;
  for (const code of chk.indicators) {
    const r = reqs.find((x) => String(x.url).includes(`/series/${code}/metadata?`));
    let meta: WbMetadata | null = null;
    try { meta = r && typeof r.body === 'string' ? wbMetadata(JSON.parse(r.body), code) : null; } catch { meta = null; }
    const use = allowedUse(wbIndicatorTerms(meta).terms, 'commit');
    if (!use.allowed) v.push(`${code}: ${use.reason}`);
  }
  return [...new Set(v)];
}
