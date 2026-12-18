// Every figure Tropos shows must say where it came from and how old it is.
// This is the core rule behind "never imply live battery data we don't have".

export type ValueSource =
  /** Read directly from a meter/device/vehicle by an integrated adapter. */
  | 'measured'
  /** Supplied by a third party or a person (OEM cloud, site owner, manual entry). */
  | 'reported'
  /** Derived deterministically from measured/reported inputs (methodology versioned). */
  | 'calculated'
  /** Model or assumption based (e.g. road-distance factor, expected yield). */
  | 'estimated';

export type Freshness = 'live' | 'stale' | 'unavailable';

export type Quality = 'good' | 'suspect' | 'missing' | 'simulated';

export interface DataPoint<T> {
  /** null when the value is unavailable — UI must render "—"/"Unknown", never a default. */
  value: T | null;
  unit?: string;
  source: ValueSource;
  quality: Quality;
  /** When the value was true in the world (device clock). */
  observedAt: string | null;
  /** When Tropos received it. */
  receivedAt: string | null;
  /** Adapter or provider identifier, e.g. "sim.ocpp16", "vendor.victron-vrm". */
  provider: string;
  /** Methodology version for calculated/estimated values. */
  methodology?: string;
}

/** Default staleness windows by stream (seconds). */
export const STALE_AFTER_S = {
  chargerStatus: 15 * 60, // OCPP heartbeat default is often 5–15 min
  meterValue: 5 * 60,
  vehicleSoc: 30 * 60,
  inverterPower: 15 * 60,
  dailyEnergy: 36 * 3600,
} as const;

export function freshness(observedAt: string | null, staleAfterS: number, now: Date = new Date()): Freshness {
  if (!observedAt) return 'unavailable';
  const age = (now.getTime() - Date.parse(observedAt)) / 1000;
  if (!Number.isFinite(age)) return 'unavailable';
  return age <= staleAfterS ? 'live' : 'stale';
}

export function unavailable<T>(provider: string, source: ValueSource = 'reported'): DataPoint<T> {
  return { value: null, source, quality: 'missing', observedAt: null, receivedAt: null, provider };
}
