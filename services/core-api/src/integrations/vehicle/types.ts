// Vehicle telematics contract — consent-based and READ-ONLY. Candidate sources: OEM aggregators
// (e.g. Smartcar, Enode), OEM connected-car APIs, fleet telematics (OBD-II dongles such as Geotab or
// Teltonika). No source is contracted; the simulator is the only implementation.
//
// Rules:
//  • A reading is stored only under an active consent, and only the channels that consent covers.
//  • Every channel is nullable. "Not reported" is null — never a default, an estimate or a carry-over.
//  • Each reading carries the vehicle's own observation time; future or very old timestamps are refused.
//  • Location is optional, needs its own scope and is coarsened (≈ 1 km) before storage.
//  • No command (lock, climate, charge start/stop) exists in this interface.

export type TelematicsScope = 'soc' | 'range' | 'charge_state' | 'location' | 'odometer' | 'trips';

export interface TelematicsReading {
  vehicleRef: string;           // provider's vehicle id (never the VIN in logs)
  observedAt: string;           // ISO time the VEHICLE reported, not when we fetched it
  socPct: number | null;
  rangeKm: number | null;
  charging: boolean | null;
  pluggedIn: boolean | null;
  odometerKm: number | null;
  available: boolean | null;    // reachable / not in use, as the source defines it
  location: { lat: number; lng: number } | null;
}

export interface TelematicsProvider {
  key: string;
  simulated: boolean;
  /** Channels this source can supply for a given make/model (eligibility, not a promise). */
  capabilities(make: string, model: string, year: number | null): Promise<TelematicsScope[]>;
  /** Latest readings for vehicles the subject has authorised at the provider. */
  latest(vehicleRefs: string[], token: string): Promise<TelematicsReading[]>;
}

export interface StoredTelemetry {
  observed_at: string; soc_pct: number | null; range_km: number | null; charging: boolean | null; plugged_in: boolean | null;
  odometer_km: number | null; available: boolean | null; lat: number | null; lng: number | null;
}

const MAX_AGE_MS = 7 * 86_400_000;
const FUTURE_SKEW_MS = 5 * 60_000;
const inRange = (v: number | null, lo: number, hi: number) => (v == null || !Number.isFinite(v) || v < lo || v > hi ? null : v);

/** Reduce a provider reading to what the consent allows. Returns null when the reading is unusable. */
export function toStoredTelemetry(r: TelematicsReading, scopes: readonly TelematicsScope[], now: Date): StoredTelemetry | null {
  const t = Date.parse(r.observedAt);
  if (!Number.isFinite(t) || t > now.getTime() + FUTURE_SKEW_MS || t < now.getTime() - MAX_AGE_MS) return null;
  const has = (s: TelematicsScope) => scopes.includes(s);
  const coarse = (x: number) => Math.round(x * 100) / 100; // ≈ 1.1 km
  return {
    observed_at: new Date(t).toISOString(),
    soc_pct: has('soc') ? inRange(r.socPct, 0, 100) : null,
    range_km: has('range') ? inRange(r.rangeKm, 0, 2000) : null,
    charging: has('charge_state') ? r.charging : null,
    plugged_in: has('charge_state') ? r.pluggedIn : null,
    odometer_km: has('odometer') ? inRange(r.odometerKm, 0, 2_000_000) : null,
    available: has('charge_state') || has('location') ? r.available : null,
    lat: has('location') && r.location ? coarse(r.location.lat) : null,
    lng: has('location') && r.location ? coarse(r.location.lng) : null,
  };
}

export type EligibilityOutcome = 'eligible_oem' | 'eligible_obd' | 'manual_only' | 'needs_vin_check';
export interface EligibilityInput {
  make: string; model: string; year: number | null;
  /** Market the vehicle was built for (from the VIN / documents). Many Grenada imports are grey imports. */
  sourceMarket: 'us' | 'eu' | 'uk' | 'jp' | 'cn' | 'caribbean_dealer' | 'unknown';
  oemAppWorksInGrenada: boolean | null;
  hasObdPort: boolean | null;
  fleet: boolean;
}

/** Step 2 of the eligibility procedure (docs/23-telematics.md): a first triage before any VIN test. */
export function assessEligibility(v: EligibilityInput): { outcome: EligibilityOutcome; reasons: string[] } {
  const reasons: string[] = [];
  if (v.oemAppWorksInGrenada === true && v.sourceMarket !== 'unknown') {
    reasons.push('Owner confirms the manufacturer app works in Grenada; verify with a VIN test through the aggregator.');
    return { outcome: 'eligible_oem', reasons };
  }
  if (v.fleet && v.hasObdPort) {
    reasons.push('Fleet vehicle with an OBD-II port: a fleet telematics dongle can report charge state and odometer; SoC support varies by model.');
    return { outcome: 'eligible_obd', reasons };
  }
  if (v.sourceMarket === 'unknown' || v.oemAppWorksInGrenada == null) {
    reasons.push('Build market or connected-service availability unknown: check the VIN before promising live data.');
    return { outcome: 'needs_vin_check', reasons };
  }
  reasons.push('Connected services are region-locked or unavailable for this vehicle; it is added manually and never shows live battery data.');
  return { outcome: 'manual_only', reasons };
}
