// Public-data licensing controls (Phase 6.7).
//
// Publicly accessible is not the same as openly licensed. Every public source has an explicit licence status, and
// every use of its data is checked here before it happens:
//   GREEN  the intended use has been verified as permitted (often with conditions such as attribution);
//   AMBER  the licence, or our commercial use of it, still needs review. Unknown is always AMBER;
//   RED    the intended use is restricted or needs written permission.
// The same rules run in Core (API responses, exports, ingestion) and in scripts/check-public-data.ts (data files
// committed to the repository), so a source cannot be redistributed by one path while blocked on another.

export type LicenceStatus = 'green' | 'amber' | 'red';
/** What a licence says about one kind of use. `conditional` = permitted with conditions (usually attribution). */
export type LicencePermission = 'permitted' | 'conditional' | 'not_permitted' | 'unknown';

export interface LicenceTerms {
  status: LicenceStatus;
  licenceName: string | null;
  licenceUrl: string | null;
  /** Use inside a commercial product at all. */
  commercialReuse: LicencePermission;
  /** Keep a copy (cache or history) in Tropos Core. */
  storageCaching: LicencePermission;
  /** Show values to signed-in customers in Tropos screens. Displaying means sending the values to the customer's
   *  browser (a JSON payload is a copy on their device), so this is a grant to deliver values to authorised users
   *  for viewing, not merely to "draw" them. */
  commercialDisplay: LicencePermission;
  /** Compute new figures from the values (rankings, ratios, aggregates, modelled estimates). */
  derivatives: LicencePermission;
  /** Return values through a customer-facing API (redistribution to third-party systems). */
  redistribution: LicencePermission;
  /** Put values in a downloadable file or report the customer keeps (CSV, PDF). */
  exportDownload: LicencePermission;
  /** Place raw or derived data files in the PUBLIC source repository: a worldwide republication to anyone, which
   *  commercial redistribution to customers does not imply. Never inferred from another permission. */
  publicRepository: LicencePermission;
  attribution: string | null;
  thirdPartyRestrictions: string | null;
}

/** The uses Tropos makes of public data, from least to most exposed. */
export type DataUse =
  | 'store'     // keep a copy in Tropos Core (cache or history)
  | 'display'   // show inside a signed-in Tropos application (values reach the user's browser)
  | 'derive'    // compute new figures from the values (rankings, ratios, aggregates)
  | 'api'       // return through a customer-facing API
  | 'export'    // include in a downloadable file or report, values as published
  | 'commit';   // keep a raw or derived data file in the source repository (which is public)

/** The permissions EACH use needs, all of them confirmed. No use borrows another's permission: an earlier version
 *  let `commit` fall back to `redistribution` (publicRepository ?? redistribution), which equated sending values
 *  to customers with publishing them worldwide (Phase 6.7.3, finding B). */
export const USE_REQUIRES: Record<DataUse, (keyof LicenceTerms)[]> = {
  store: ['storageCaching'],
  display: ['storageCaching', 'commercialReuse', 'commercialDisplay'],
  derive: ['storageCaching', 'commercialReuse', 'commercialDisplay', 'derivatives'],
  api: ['storageCaching', 'commercialReuse', 'commercialDisplay', 'redistribution'],
  export: ['storageCaching', 'commercialReuse', 'commercialDisplay', 'redistribution', 'exportDownload'],
  commit: ['storageCaching', 'publicRepository'],
};

const LABEL: Partial<Record<keyof LicenceTerms, string>> = {
  storageCaching: 'storage or caching', commercialReuse: 'commercial reuse', commercialDisplay: 'commercial display',
  derivatives: 'derivative works', redistribution: 'API redistribution', exportDownload: 'download or export', publicRepository: 'publication in the public repository',
};

/** Only an explicit grant counts. Anything else (missing, misspelt, 'unknown', 'not_permitted') fails closed. */
const ok = (p: unknown) => p === 'permitted' || p === 'conditional';

/**
 * Whether `use` is allowed for a source or indicator, and why not. Fails closed:
 *   RED    nothing, not even storage;
 *   AMBER  storage for internal licence review only, if storage itself is confirmed;
 *   GREEN  each use needs every permission in USE_REQUIRES confirmed ('permitted' or 'conditional').
 * An unrecognised status is treated as RED.
 */
export function allowedUse(t: LicenceTerms, use: DataUse): { allowed: boolean; reason: string } {
  if (!USE_REQUIRES[use]) return { allowed: false, reason: `unknown use ${String(use)}` };
  if (t.status !== 'green' && t.status !== 'amber') return { allowed: false, reason: 'licence status RED: use restricted or permission required' };
  if (t.status === 'amber') {
    return use === 'store' && ok(t.storageCaching)
      ? { allowed: true, reason: 'AMBER: stored for internal licence review only' }
      : { allowed: false, reason: 'licence status AMBER: needs review before this use' };
  }
  const missing = USE_REQUIRES[use].filter((k) => !ok(t[k]));
  if (missing.length) return { allowed: false, reason: `${missing.map((k) => LABEL[k] ?? k).join(', ')} not confirmed` };
  return { allowed: true, reason: use === 'store' ? 'GREEN: storage permitted' : `GREEN: ${use} permitted with attribution` };
}

/** Text that must accompany any displayed, exported or redistributed value from this source. */
export const attributionLine = (t: LicenceTerms, publisher: string) =>
  t.attribution ?? `Source: ${publisher}${t.licenceName ? ` (${t.licenceName})` : ''}`;
