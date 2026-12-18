// Live mode: connect the Driver to the Tropos Core API.
//
// Enabled only when EXPO_PUBLIC_TROPOS_API_URL is set at build/start time.
// Otherwise the app runs in DEMO mode on bundled fixtures exactly as the
// original design prototype does. In live mode the API is still a SANDBOX
// (simulated chargers and payments) until real integrations are authorised.

import { createTroposClient, TroposApiError, type SessionView } from '@tropos/api-client';
import { fromMinor, isCompatible, type SiteDto } from '@tropos/shared';
import { networkIdOf } from '@tropos/shared/fixtures';
import type { Connector, Site } from './sites';

import { API_URL, IS_LIVE } from './config';
export { API_URL, IS_LIVE };

// Tokens live in the session holder (secure storage on device; see auth.ts, which registers itself
// here so this module stays free of React Native imports and unit-testable).
const tokens: { access: () => Promise<string | null>; refresh: () => Promise<boolean> } = { access: async () => null, refresh: async () => false };
export function setTokenProvider(p: typeof tokens) { tokens.access = p.access; tokens.refresh = p.refresh; }

/**
 * Phase 6.5: session expiry. The API answered 401 and the refresh token could not renew the session, so the session
 * has ended. Listeners (useLiveDriver) clear every account datum (wallet, sessions, vehicles, the offline site copy)
 * and return to sign-in; before this, the old account's data stayed on screen with only an error message.
 */
const expiryListeners = new Set<() => void>();
export function onSessionExpired(cb: () => void): () => void { expiryListeners.add(cb); return () => { expiryListeners.delete(cb); }; }
export async function refreshOrExpire(refresh: () => Promise<boolean>): Promise<boolean> {
  // A refresh that THROWS (network or timeout) is not an expiry: the session is kept and the request fails as
  // "cannot reach Tropos" (offline mode). Only an explicit rejection (false) ends the session.
  let ok: boolean;
  try { ok = await refresh(); } catch { return false; }
  if (!ok) for (const cb of [...expiryListeners]) cb();
  return ok;
}
export const api = createTroposClient({ baseUrl: API_URL ?? 'http://invalid.local', getToken: () => tokens.access(), onUnauthorized: () => refreshOrExpire(tokens.refresh), timeoutMs: 8_000 });

const PHOTO = (name: string) => name.split('·').pop()!.trim().toUpperCase();

/** Map an API site to the Driver's registry shape. Unknown status is never shown as available. */
export function siteFromDto(d: SiteDto): Site {
  const connectors: Connector[] = d.chargers.flatMap((c) => c.connectors.map((k) => ({
    type: k.standard,
    kw: k.powerKw,
    mode: k.mode,
    // Planned site or uncommissioned charger: never startable. A stale heartbeat is unknown, never "available".
    state: d.lifecycle === 'planned' || c.lifecycle === 'planned' ? 'planned' : k.freshness === 'stale' && k.status === 'available' ? 'unknown' : k.status,
    note: k.note ?? (k.freshness === 'stale' ? 'Charger has not reported recently. Status unknown.' : undefined),
    chargerId: c.id, connectorNo: k.connectorNo, ocppId: c.ocppId,
  })));
  return {
    // Unknown operator networks get the neutral style instead of crashing every screen that colours by network.
    id: d.id, network: networkIdOf(d.network), name: d.name, address: d.address, parish: d.parish, lat: d.lat, lng: d.lng,
    access: d.access, status: d.lifecycle === 'live' ? 'live' : 'planned', hours: d.hours,
    price: d.priceDisplay ? fromMinor(d.priceDisplay) : null, idle: d.idleFeeDisplay ? fromMinor(d.idleFeeDisplay) : 0,
    photo: PHOTO(d.name), why: d.why ?? undefined, accessNote: d.accessNote ?? undefined, amenities: d.amenities, connectors,
    tariff: d.tariff ?? null, currency: d.tariff?.currency ?? d.priceDisplay?.currency ?? null, territory: d.territory ?? null, timeZone: d.timeZone ?? null,
  };
}

export async function fetchSites(): Promise<Site[]> {
  const r = await api.sites();
  return r.data.map(siteFromDto);
}

/** Pick the first available connector the vehicle can use: the physical charger and that charger's own
 *  connector number. (A flat site-wide index is wrong as soon as a site has more than one charger.) */
export function pickConnector(site: Site, inlet: string | null): { chargerId: string; connectorNo: number } | null {
  const k = site.connectors.find((c) => c.state === 'available' && c.chargerId && c.connectorNo != null && (inlet == null || isCompatible(inlet, c.type)));
  return k ? { chargerId: k.chargerId!, connectorNo: k.connectorNo! } : null;
}

export type LiveSession = SessionView;
export { TroposApiError };

export function describeError(e: unknown): string {
  if (e instanceof TroposApiError) {
    if (e.code === 'network' || e.code === 'timeout') return 'Tropos is unreachable. Check your connection and try again.';
    return e.correlationId ? `${e.message} (ref ${e.correlationId.slice(0, 8)})` : e.message;
  }
  return 'Something went wrong.';
}
