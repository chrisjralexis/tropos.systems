// Open Charge Map adapter (Phase 6.7.3): read-only discovery of publicly reported charging locations.
//
// VERIFICATION STATUS (6 December 2026). openchargemap.org and api.openchargemap.io were refused by the development
// environment's egress proxy, so https://openchargemap.org/develop/api and /about/terms could not be read. The request
// parameters and response field names below are the engineering team's understanding of the public v3 POI API,
// marked unverified; tests use SYNTHETIC fixtures in that assumed shape. No API key exists (none was created).
//
// Licensing is PER RECORD. Open Charge Map aggregates data from several providers, each with its own licence. A record
// may be shown to customers only if its data provider's licence is on ALLOWED_PROVIDER_LICENCES, which is EMPTY until
// someone verifies the providers' terms (fail closed). The `opendata=true` request filter narrows results but is not
// treated as proof of a record's licence.
//
// What this data is: community- and provider-reported listings. A "status" is what was last reported, not live
// availability. A listing is never a Tropos-managed asset: it cannot be started, paid for, reserved or controlled.
//
// Personal data minimisation: contact telephone and e-mail, user comments, photographs and submitter identities are
// dropped by the parser and never stored.

export const OCM_HOST = 'api.openchargemap.io';

/** Provider licences verified as allowing commercial display (with attribution). Empty until reviewed. */
export const ALLOWED_PROVIDER_LICENCES: string[] = [];

export const OCM_SNAPSHOT_RULES = {
  sourceId: 'openchargemap', hosts: [OCM_HOST], paths: [/^\/v3\/poi\/?$/],
  query: ['output', 'countrycode', 'maxresults', 'compact', 'verbose', 'opendata', 'includecomments'], maxRequests: 50, maxBodyBytes: 5_000_000,
};

/**
 * Request for one country, built from registered values only. The API key is NOT part of the URL: it is sent as a
 * request header by the fetcher (OCM_API_KEY, server-side only), so it never appears in logged URLs or snapshots.
 */
export function buildOcmUrl(o: { countryCode: string; maxResults?: number }): string {
  if (!/^[A-Z]{2}$/.test(o.countryCode)) throw new Error('country code must be ISO 3166-1 alpha-2');
  const max = o.maxResults ?? 500;
  if (!Number.isInteger(max) || max < 1 || max > 5000) throw new Error('maxResults must be 1–5000');
  const q = new URLSearchParams({ output: 'json', countrycode: o.countryCode, maxresults: String(max), compact: 'true', verbose: 'false', opendata: 'true', includecomments: 'false' });
  return `https://${OCM_HOST}/v3/poi/?${q}`;
}

export interface ChargingConnector { type: string | null; powerKw: number | null; current: string | null; quantity: number | null }
export interface PublicChargingSite {
  sourceRecordId: string;
  name: string | null;
  town: string | null;
  territory: string;
  latitude: number;
  longitude: number;
  connectors: ChargingConnector[];
  access: { publicAccess: boolean | null; membershipRequired: boolean | null; payAtLocation: boolean | null; label: string | null };
  operator: string | null;
  dataProvider: { id: string | null; title: string | null; licence: string | null; url: string | null };
  reportedOperational: boolean | null;
  numberOfPoints: number | null;
  dateLastVerified: string | null;
  dateLastStatusUpdate: string | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const s = (v: unknown, max = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const b = (v: unknown) => (typeof v === 'boolean' ? v : null);
const d = (v: unknown) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);

/**
 * Parse a POI list for one country. Each record is checked on its own; a bad record is reported and skipped:
 * missing id, coordinates outside the valid range or far from the requested country's bounds, a country other than
 * the one requested, implausible connector power (0 < kW ≤ 1000, otherwise null). Contact details, comments,
 * photographs and submitter fields are never read.
 */
export function parseOcmPois(body: unknown, expect: { countryCode: string; bounds?: [number, number, number, number] }): { sites: PublicChargingSite[]; errors: string[] } {
  const out = { sites: [] as PublicChargingSite[], errors: [] as string[] };
  if (!Array.isArray(body)) { out.errors.push('response is not a POI list'); return out; }
  body.forEach((p, i) => {
    const at = `record ${i + 1}`;
    if (!isObj(p)) { out.errors.push(`${at}: not an object`); return; }
    const id = n(p.ID) ?? (typeof p.ID === 'string' && /^\d+$/.test(p.ID) ? Number(p.ID) : null);
    if (id === null) { out.errors.push(`${at}: no ID`); return; }
    const a = isObj(p.AddressInfo) ? p.AddressInfo : {};
    const lat = n(a.Latitude), lon = n(a.Longitude);
    if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) { out.errors.push(`OCM-${id}: invalid coordinates`); return; }
    const country = isObj(a.Country) ? s(a.Country.ISOCode, 2) : null;
    if (country && country.toUpperCase() !== expect.countryCode) { out.errors.push(`OCM-${id}: country ${country} is not ${expect.countryCode}`); return; }
    if (expect.bounds) {
      const [south, west, north, east] = expect.bounds;
      if (lat < south || lat > north || lon < west || lon > east) { out.errors.push(`OCM-${id}: coordinates outside ${expect.countryCode}`); return; }
    }
    const usage = isObj(p.UsageType) ? p.UsageType : {};
    const provider = isObj(p.DataProvider) ? p.DataProvider : {};
    const op = isObj(p.OperatorInfo) ? p.OperatorInfo : {};
    const status = isObj(p.StatusType) ? p.StatusType : {};
    const conns = Array.isArray(p.Connections) ? p.Connections : [];
    out.sites.push({
      sourceRecordId: `OCM-${id}`,
      name: s(a.Title), town: s(a.Town, 120), territory: expect.countryCode, latitude: lat, longitude: lon,
      connectors: conns.filter(isObj).slice(0, 50).map((c) => {
        const kw = n(c.PowerKW);
        return { type: isObj(c.ConnectionType) ? s(c.ConnectionType.Title, 80) : null, powerKw: kw !== null && kw > 0 && kw <= 1000 ? kw : null,
          current: isObj(c.CurrentType) ? s(c.CurrentType.Title, 40) : null, quantity: n(c.Quantity) };
      }),
      access: { publicAccess: b(usage.IsPublicAccess), membershipRequired: b(usage.IsMembershipRequired), payAtLocation: b(usage.IsPayAtLocation), label: s(usage.Title, 80) },
      operator: s(op.Title, 120),
      dataProvider: { id: n(provider.ID) === null ? null : String(provider.ID), title: s(provider.Title, 120), licence: s(provider.License, 200), url: s(provider.WebsiteURL, 300) },
      reportedOperational: b(status.IsOperational),
      numberOfPoints: n(p.NumberOfPoints),
      dateLastVerified: d(p.DateLastVerified), dateLastStatusUpdate: d(p.DateLastStatusUpdate),
    });
  });
  return out;
}

/** Whether a record's provider licence allows customer display (exact match against the verified list). */
export const ocmRecordDisplayable = (site: Pick<PublicChargingSite, 'dataProvider'>, allowed: string[] = ALLOWED_PROVIDER_LICENCES) =>
  !!site.dataProvider.licence && allowed.includes(site.dataProvider.licence);

/** Stable content fingerprint (field order fixed), used as the record's "value" for version decisions. */
export const ocmContent = (x: PublicChargingSite) => JSON.stringify([x.name, x.town, x.latitude, x.longitude, x.connectors, x.access, x.operator, x.dataProvider, x.reportedOperational, x.numberOfPoints, x.dateLastVerified, x.dateLastStatusUpdate]);

/** Connector families for filtering; anything unrecognised stays "Other" (never guessed). */
export function connectorFamily(type: string | null): 'Type 2' | 'CCS' | 'CHAdeMO' | 'Type 1' | 'Tesla' | 'Domestic' | 'Other' {
  const t = (type ?? '').toLowerCase();
  if (/ccs|combo/.test(t)) return 'CCS';
  if (/chademo/.test(t)) return 'CHAdeMO';
  if (/tesla|nacs/.test(t)) return 'Tesla';
  if (/type 2|mennekes|iec 62196-2/.test(t)) return 'Type 2';
  if (/type 1|j1772/.test(t)) return 'Type 1';
  if (/domestic|schuko|bs1363|nema/.test(t)) return 'Domestic';
  return 'Other';
}

export const OCM_ATTRIBUTION = 'Charging location data: Open Charge Map (openchargemap.org) and its contributing data providers, each under its own licence. Listings are reported by third parties and may be out of date; status is not live availability.';
