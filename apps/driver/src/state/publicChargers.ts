// Third-party public charging listings for Driver (Phase 6.7.3). Pure helpers, tested in test/public-chargers.test.ts.
// These are NOT Tropos chargers: they come from a public directory (Open Charge Map) through Core, cannot be started,
// paid for, reserved or controlled from Tropos, and their status is what was last reported, not live availability.

export interface PublicChargerItem {
  id: string;
  kind: 'public_third_party';
  controllable: false; bookable: false; payable: false;
  name: string | null; town: string | null; latitude: number; longitude: number;
  connectors: { type: string | null; family: string; powerKw: number | null; quantity: number | null }[];
  access: { publicAccess?: boolean | null; membershipRequired?: boolean | null; payAtLocation?: boolean | null; label?: string | null };
  operator: string | null;
  dataProvider: { title: string | null; licence: string | null; url: string | null };
  reportedStatus: 'reported_operational' | 'reported_not_operational' | 'unknown';
  lastVerified: string | null;
  freshness: 'fresh' | 'stale' | 'unknown';
}
export interface PublicChargersResponse { items: PublicChargerItem[]; withheld: number; attribution: string; note: string; source: { licenceStatus: string } }

export const CONNECTOR_FILTERS = ['All', 'Type 2', 'CCS', 'CHAdeMO', 'Type 1'] as const;

/** Text for one listing. Unknown values say so; nothing is presented as live or as bookable. */
export function publicChargerLabels(x: PublicChargerItem) {
  const kws = x.connectors.map((c) => c.powerKw).filter((k): k is number => k != null);
  const types = [...new Set(x.connectors.map((c) => c.family))];
  return {
    title: x.name ?? 'Unnamed listing',
    place: x.town ?? 'Location name not reported',
    connectors: types.length ? `${types.join(' / ')}${kws.length ? ` · up to ${Math.max(...kws)} kW` : ' · power not reported'}` : 'Connectors not reported',
    status: x.reportedStatus === 'reported_operational' ? 'Reported working (not live)' : x.reportedStatus === 'reported_not_operational' ? 'Reported not working (not live)' : 'Status unknown',
    freshness: x.freshness === 'stale' ? 'STALE · not verified for over a year' : x.freshness === 'unknown' ? 'NEVER VERIFIED' : `Verified ${x.lastVerified?.slice(0, 10) ?? '—'}`,
    access: x.access.membershipRequired ? 'Membership required' : x.access.publicAccess === false ? 'Restricted access' : x.access.publicAccess ? 'Public access (reported)' : 'Access not reported',
    provider: `${x.operator ? `${x.operator} · ` : ''}listed by ${x.dataProvider.title ?? 'unknown provider'}${x.dataProvider.licence ? ` (${x.dataProvider.licence})` : ''}`,
  };
}

export const publicChargersPath = (territory: string, connector: string) =>
  `/v1/public-data/charging-sites?territory=${encodeURIComponent(territory)}${connector && connector !== 'All' ? `&connector=${encodeURIComponent(connector)}` : ''}`;
