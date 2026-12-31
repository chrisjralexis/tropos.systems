// Fleet overview view model (C.10.1): one status per vehicle and the list of vehicles that need a person.
//
// A vehicle that is charging but, by Core's calculation, cannot reach its required charge before departure needs a person.
// It is counted under ACTION REQUIRED, not CHARGING; before, the board could show "0 action required" while the list next
// to it said a vehicle would miss its departure.
export type FleetVehicle = { plate: string; readiness: string; reason: string; charging?: unknown; assignment?: { driverActive?: boolean } | null };
export type Bucket = 'ACTION REQUIRED' | 'READY' | 'CHARGING' | 'WAITING' | 'NO CURRENT DATA';
export const BUCKETS: Bucket[] = ['ACTION REQUIRED', 'READY', 'CHARGING', 'WAITING', 'NO CURRENT DATA'];

export function bucketOf(v: FleetVehicle): Bucket {
  if (v.readiness === 'ACTION REQUIRED') return 'ACTION REQUIRED';
  // Without a current reading readiness is unknown, whether or not the vehicle is plugged in.
  if (v.readiness === 'NO DATA' || v.readiness === 'DATA STALE') return v.charging ? 'CHARGING' : 'NO CURRENT DATA';
  if (v.readiness === 'READY') return 'READY';
  return v.charging ? 'CHARGING' : 'WAITING';
}

const NOTE: Record<Bucket, string> = {
  'ACTION REQUIRED': 'Will miss a departure, or needs another driver', READY: 'At or above the charge needed', CHARGING: 'Session in progress',
  WAITING: 'Below the charge needed, or no departure set', 'NO CURRENT DATA': 'No reading, or an old one',
};
/** Every vehicle in exactly one status; the counts add up to the fleet. */
export const statusBoard = (vs: FleetVehicle[]) => BUCKETS.map((label) => ({ label, count: vs.filter((v) => bucketOf(v) === label).length, note: NOTE[label] }));

/** All vehicles that need a person, missed departures first. The view shows how many there are; it never cuts the list silently. */
export function fleetAttention(vs: FleetVehicle[]) {
  const rank = (v: FleetVehicle) => (v.readiness === 'ACTION REQUIRED' ? 0 : 1);
  return vs.filter((v) => v.readiness === 'ACTION REQUIRED' || v.readiness === 'DATA STALE').sort((a, b) => rank(a) - rank(b))
    .map((v) => (v.readiness === 'ACTION REQUIRED'
      ? { title: v.assignment?.driverActive === false ? `${v.plate} needs another driver` : `${v.plate} will miss its departure`, body: v.reason, dot: '#C13B2E', tag: 'ACTION' }
      : { title: `${v.plate} has not reported recently`, body: v.reason, dot: '#B4700A', tag: 'STALE' }));
}

/** "12 vehicles across 2 depots · next departures 06:30–07:00". Departures already past are not "next". */
export function fleetSummary(vs: { depot?: string | null; assignment?: { departureAt?: string | null } | null }[], hm: (iso: string) => string, now = Date.now()) {
  const depots = new Set(vs.map((v) => v.depot).filter(Boolean)).size;
  const next = vs.map((v) => v.assignment?.departureAt).filter((x): x is string => !!x && Date.parse(x) > now).sort();
  const a = next.length ? hm(next[0]!) : '', b = next.length ? hm(next[next.length - 1]!) : '';
  return `${vs.length} vehicle${vs.length === 1 ? '' : 's'} across ${depots} depot${depots === 1 ? '' : 's'} · ${!next.length ? 'no departure ahead' : a === b ? `next departure ${a}` : `next departures ${a}–${b}`}`;
}
