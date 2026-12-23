// Distances on the map.
export interface LatLng { lat: number; lng: number }

/** Great-circle distance in km (WGS84 sphere approximation). */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const la1 = a.lat * rad;
  const la2 = b.lat * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Road-distance placeholder applied to crow-flies until a real route is
 * fetched. ESTIMATED value (Grenada's winding roads); calibrate against OSRM.
 */
export const ROAD_FACTOR = 1.42;

/**
 * Canonical administrative areas (Grenada state). Use these exact strings for
 * `parish` so reporting groups correctly ("St. George" is the parish; "St. George's"
 * is the capital town and belongs in addresses).
 */
export const GRENADA_PARISHES = ['St. George', 'St. John', 'St. Mark', 'St. Patrick', 'St. Andrew', 'St. David', 'Carriacou', 'Petite Martinique'] as const;
