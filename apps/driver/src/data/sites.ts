// Tropos charger registry — derived view for the Driver app.
//
// The raw registry (22 sites, networks, connector data) lives in
// @tropos/shared/fixtures so the Driver, the database seed and the Core API
// share one dataset. This module adds driver-relative derivations only.
//
// PROTOTYPE DATA — see packages/shared/src/fixtures/charging-sites.ts.

import { haversineKm, ROAD_FACTOR } from '@tropos/shared';
import { CHARGING_SITES, NETWORKS } from '@tropos/shared/fixtures';
import type { Connector, ConnectorState, Network, NetworkId, Site, SiteAccess, SiteState, SiteStatus } from '@tropos/shared/fixtures';

export { NETWORKS };
export type { Connector, ConnectorState, Network, NetworkId, Site, SiteAccess, SiteState, SiteStatus };

export interface DerivedSite extends Site {
  avail: number;
  inuse: number;
  bad: number;
  maxKw: number;
  dc: boolean;
  types: string[];
  state: SiteState;
  /** Great-circle km from the driver. */
  crow: number;
  /** Rough road km (crow × 1.42), for sorting only. Never shown as a distance or used for a drive time. */
  km: number;
  pill: string;
}

export const DRIVER = { lat: 12.0208, lng: -61.758, label: "Grand Anse, St. George's" };

/** The app does not read the device location yet: distances are from this reference point, and say so in live mode. */
export function distanceText(km: number, live: boolean): string {
  return live ? `${km.toFixed(1)} km from Grand Anse` : `${km.toFixed(1)} km away`;
}

function derive(s: Site): DerivedSite {
  const live = s.status === 'live';
  const avail = s.connectors.filter((k) => k.state === 'available').length;
  const inuse = s.connectors.filter((k) => k.state === 'inuse').length;
  const bad = s.connectors.filter((k) => k.state === 'faulted' || k.state === 'offline').length;
  const maxKw = Math.max(...s.connectors.map((k) => k.kw));
  const dc = s.connectors.some((k) => k.mode === 'DC');

  const unknown = s.connectors.filter((k) => k.state === 'unknown').length;

  let state: SiteState = 'available';
  if (!live) state = 'planned';
  else if (unknown > 0 && avail === 0) state = 'unknown';
  else if (bad === s.connectors.length) state = 'offline';
  else if (avail === 0) state = 'busy';

  const crow = haversineKm(DRIVER, s);

  return {
    ...s,
    avail,
    inuse,
    bad,
    maxKw,
    dc,
    types: s.connectors.map((k) => k.type).filter((t, i, a) => a.indexOf(t) === i),
    state,
    crow,
    km: crow * ROAD_FACTOR,
    pill: !live ? 'SOON' : state === 'offline' ? 'OFFLINE' : state === 'unknown' ? 'STATUS ?' : state === 'busy' ? 'IN USE' : `${maxKw}kW`,
  };
}

/**
 * The registry the app renders. Starts as the bundled fixture (demo mode) and
 * is replaced by Core API data in live mode (see data/live.ts). ES module live
 * binding: importers always see the current array.
 */
export let ALL_SITES: DerivedSite[] = CHARGING_SITES.map(derive);
let version = 0;
export function replaceSites(sites: Site[]): number {
  if (sites.length) ALL_SITES = sites.map(derive);
  return ++version;
}
export const sitesVersion = () => version;

export function siteById(id: string): DerivedSite {
  return ALL_SITES.find((s) => s.id === id) ?? ALL_SITES[0];
}
