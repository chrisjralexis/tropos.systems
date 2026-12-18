// NASA POWER adapter (Phase 6.7.3): solar resource and meteorology at registered points, for Tropos Energy.
//
// VERIFICATION STATUS (6 December 2026). power.larc.nasa.gov was refused by the development environment's egress
// proxy, so the official documentation could not be read. The endpoint shape, parameter names, units and fill value
// below are the engineering team's understanding of the public POWER API, NOT yet checked against
// https://power.larc.nasa.gov/docs/services/ . Each assumption is marked `verifiedAgainstDocs: false` and the
// parser refuses any response whose units differ from the expected ones, so a wrong assumption fails loudly instead
// of storing mislabelled numbers. Tests use SYNTHETIC fixtures in this assumed shape.
//
// What the data is: modelled, satellite- and reanalysis-derived values for ONE model grid cell around a point. It is
// not a measurement at a site and not a country-wide figure: a point in St George's says nothing about Carriacou.
// Values are stored with boundary 'point', provenance 'modelled' and the point's coordinates (migration 0040).

import type { ParsedRecord } from './contracts';

export const POWER_HOST = 'power.larc.nasa.gov';

export interface PowerParameter {
  code: string;
  name: string;
  /** Unit shown in Tropos. */
  unit: string;
  /** Unit string expected in the API response's `parameters[code].units`; any other value rejects the response. */
  apiUnit: string;
  decimals: number;
  /** Physically plausible range; a value outside it is rejected, not clipped. */
  range: [number, number];
  verifiedAgainstDocs: boolean;
}

export const POWER_PARAMETERS: PowerParameter[] = [
  { code: 'ALLSKY_SFC_SW_DWN', name: 'All-sky surface shortwave downward irradiance (global horizontal)', unit: 'kWh/m²/day', apiUnit: 'kW-hr/m^2/day', decimals: 2, range: [0, 12], verifiedAgainstDocs: false },
  { code: 'CLRSKY_SFC_SW_DWN', name: 'Clear-sky surface shortwave downward irradiance', unit: 'kWh/m²/day', apiUnit: 'kW-hr/m^2/day', decimals: 2, range: [0, 12], verifiedAgainstDocs: false },
  { code: 'T2M', name: 'Air temperature at 2 m', unit: '°C', apiUnit: 'C', decimals: 1, range: [-90, 60], verifiedAgainstDocs: false },
  { code: 'WS10M', name: 'Wind speed at 10 m', unit: 'm/s', apiUnit: 'm/s', decimals: 1, range: [0, 75], verifiedAgainstDocs: false },
];
export const powerParameter = (code: string) => POWER_PARAMETERS.find((p) => p.code === code) ?? null;

export interface PowerPoint {
  id: string;
  territory: string;
  name: string;
  latitude: number;
  longitude: number;
  /** Why this point, and what it does not represent. */
  note: string;
}

/**
 * Representative points. Coordinates are checked against the territory's bounding box (TERRITORY_BOUNDS) by test;
 * they still need checking against an official gazetteer before a customer report cites them.
 */
export const POWER_POINTS: PowerPoint[] = [
  { id: 'gd-st-georges', territory: 'GD', name: "St George's, Grenada (south-west)", latitude: 12.05, longitude: -61.75, note: 'One model grid cell around the capital. Not representative of the island interior (higher, cloudier) or of Carriacou.' },
  { id: 'gd-grenville', territory: 'GD', name: 'Grenville, Grenada (east coast)', latitude: 12.12, longitude: -61.62, note: 'Windward east coast; may share a grid cell with St George\'s at POWER resolution.' },
  { id: 'gd-carriacou', territory: 'GD', name: 'Hillsborough, Carriacou', latitude: 12.48, longitude: -61.45, note: 'Carriacou. Separate from mainland Grenada.' },
];
export const powerPoint = (id: string) => POWER_POINTS.find((p) => p.id === id) ?? null;

/** Approximate bounding boxes [south, west, north, east] used to validate registered coordinates. */
export const TERRITORY_BOUNDS: Record<string, [number, number, number, number]> = {
  GD: [11.95, -61.85, 12.6, -61.35], // mainland Grenada, Carriacou and Petite Martinique
};

export const withinTerritory = (territory: string, lat: number, lon: number) => {
  const b = TERRITORY_BOUNDS[territory];
  return !!b && lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3];
};

/**
 * Build a POWER point request from registered values only (no user-supplied URL, host or parameter). Climatology
 * needs no years; monthly needs a start and end year.
 */
export function buildPowerUrl(o: { temporal: 'climatology' | 'monthly'; pointId: string; parameters: string[]; start?: number; end?: number }): string {
  const p = powerPoint(o.pointId);
  if (!p) throw new Error(`unknown POWER point ${o.pointId}`);
  if (!o.parameters.length || o.parameters.some((c) => !powerParameter(c))) throw new Error('unknown POWER parameter');
  const q = new URLSearchParams({ parameters: o.parameters.join(','), community: 'RE', longitude: String(p.longitude), latitude: String(p.latitude), format: 'JSON' });
  if (o.temporal === 'monthly') {
    if (!Number.isInteger(o.start) || !Number.isInteger(o.end) || o.start! < 1981 || o.end! < o.start! || o.end! - o.start! > 40) throw new Error('monthly requests need start/end years (1981 or later, at most 40 years)');
    q.set('start', String(o.start)); q.set('end', String(o.end));
  }
  return `https://${POWER_HOST}/api/temporal/${o.temporal}/point?${q}`;
}

export const POWER_SNAPSHOT_RULES = {
  sourceId: 'nasa.power', hosts: [POWER_HOST], paths: [/^\/api\/temporal\/(climatology|monthly)\/point$/],
  query: ['parameters', 'community', 'longitude', 'latitude', 'format', 'start', 'end'], maxRequests: 200, maxBodyBytes: 2_000_000,
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export interface PowerParsed { records: ParsedRecord[]; errors: string[]; apiVersion: string | null; window: string | null }

/**
 * Parse one POWER point response (assumed GeoJSON-like shape: geometry.coordinates [lon, lat, elevation],
 * properties.parameter.<CODE>.<key>, header.fill_value, parameters.<CODE>.units). Every check failure is an error
 * and that value (or the whole response) is skipped:
 *  - coordinates must match the requested point (±0.01°) and lie inside the territory;
 *  - units must equal the expected unit for the parameter;
 *  - the fill value (and any non-finite value) becomes null with provenance 'unavailable', never 0;
 *  - a value outside the physical range is rejected, not clipped;
 *  - unknown parameters and keys are ignored and reported.
 */
export function parsePowerResponse(body: unknown, expect: { pointId: string; temporal: 'climatology' | 'monthly' }): PowerParsed {
  const out: PowerParsed = { records: [], errors: [], apiVersion: null, window: null };
  const pt = powerPoint(expect.pointId);
  if (!pt) { out.errors.push(`unknown point ${expect.pointId}`); return out; }
  if (!isObj(body) || !isObj(body.properties) || !isObj(body.properties.parameter) || !isObj(body.geometry) || !Array.isArray(body.geometry.coordinates)) {
    out.errors.push('response is not a POWER point response'); return out;
  }
  const [lon, lat] = body.geometry.coordinates as unknown[];
  if (typeof lat !== 'number' || typeof lon !== 'number' || Math.abs(lat - pt.latitude) > 0.01 || Math.abs(lon - pt.longitude) > 0.01) {
    out.errors.push(`coordinates ${String(lat)},${String(lon)} do not match point ${pt.id} (${pt.latitude},${pt.longitude})`); return out;
  }
  if (!withinTerritory(pt.territory, lat, lon)) { out.errors.push(`point ${pt.id} is outside ${pt.territory}`); return out; }
  const header = isObj(body.header) ? body.header : {};
  const fill = typeof header.fill_value === 'number' ? header.fill_value : null;
  if (fill === null) out.errors.push('header.fill_value missing: values equal to -999 are treated as missing');
  const fillValue = fill ?? -999;
  out.apiVersion = isObj(header.api) && typeof header.api.version === 'string' ? header.api.version : null;
  out.window = header.start != null && header.end != null ? `${String(header.start)}–${String(header.end)}` : null;
  const units = isObj(body.parameters) ? body.parameters : {};
  for (const [code, series] of Object.entries(body.properties.parameter)) {
    const p = powerParameter(code);
    if (!p) { out.errors.push(`${code}: not a registered parameter (ignored)`); continue; }
    const u = isObj(units[code]) ? (units[code] as Record<string, unknown>).units : undefined;
    if (u !== p.apiUnit) { out.errors.push(`${code}: unit "${String(u)}" is not the expected "${p.apiUnit}" (response skipped for this parameter)`); continue; }
    if (!isObj(series)) { out.errors.push(`${code}: values are not an object`); continue; }
    for (const [key, raw] of Object.entries(series)) {
      let period: string | null = null;
      if (expect.temporal === 'climatology') {
        const m = MONTHS.indexOf(key);
        period = m >= 0 ? `CLIM-${String(m + 1).padStart(2, '0')}` : key === 'ANN' ? 'CLIM-ANN' : null;
      } else {
        const mm = /^(\d{4})(0[1-9]|1[0-3])$/.exec(key);
        if (mm && mm[2] === '13') continue; // annual roll-up in a monthly response: not a month
        period = mm ? `${mm[1]}-${mm[2]}` : null;
      }
      if (!period) { out.errors.push(`${code}: unexpected key ${key} (ignored)`); continue; }
      const missing = raw === null || typeof raw !== 'number' || !Number.isFinite(raw) || raw === fillValue;
      if (raw !== null && raw !== fillValue && (typeof raw !== 'number' || !Number.isFinite(raw))) out.errors.push(`${code} ${period}: ${JSON.stringify(raw)} is not a number (stored as missing)`);
      if (!missing && ((raw as number) < p.range[0] || (raw as number) > p.range[1])) { out.errors.push(`${code} ${period}: ${String(raw)} ${p.unit} is outside ${p.range[0]}–${p.range[1]} (rejected)`); continue; }
      out.records.push({
        indicator: code, territory: pt.territory, boundary: 'point', pointId: pt.id, temporal: expect.temporal, period,
        value: missing ? null : (raw as number), unit: p.unit, provenance: missing ? 'unavailable' : 'modelled',
        latitude: pt.latitude, longitude: pt.longitude, flags: missing && raw === fillValue ? ['fill_value'] : [],
      });
    }
  }
  return out;
}

export const POWER_ATTRIBUTION = 'Source: NASA Langley Research Center (LaRC) POWER Project, funded through the NASA Earth Science/Applied Science Program. Modelled values for one grid cell; not measured at the site. (Acknowledgement wording to confirm on the POWER referencing page.)';

/**
 * Preliminary PV energy estimate: capacity (kWp) × equivalent peak sun hours (kWh/m²/day ÷ 1 kW/m²) × performance
 * ratio. Transparent and deliberately simple: no losses beyond the ratio, no shading, temperature, soiling,
 * degradation, clipping or availability model. Not an engineering yield assessment, guarantee or forecast, and never
 * a substitute for measured inverter or meter production.
 */
export function estimatePvYield(o: { kWp: number; peakSunHours: number; performanceRatio: number }): { dailyKwh: number; annualKwh: number; assumptions: string[] } {
  if (!(o.kWp > 0 && o.kWp <= 100_000)) throw new Error('capacity must be between 0 and 100,000 kWp');
  if (!(o.peakSunHours >= 0 && o.peakSunHours <= 12)) throw new Error('peak sun hours must be between 0 and 12 per day');
  if (!(o.performanceRatio >= 0.5 && o.performanceRatio <= 0.95)) throw new Error('performance ratio must be between 0.50 and 0.95');
  const dailyKwh = o.kWp * o.peakSunHours * o.performanceRatio;
  return {
    dailyKwh, annualKwh: dailyKwh * 365,
    assumptions: [
      `Installed capacity ${o.kWp} kWp (DC).`,
      `Equivalent peak sun hours ${o.peakSunHours} h/day (irradiation in kWh/m²/day at 1 kW/m²), on a horizontal plane.`,
      `Performance ratio ${o.performanceRatio} covers all system losses.`,
      'No tilt, orientation, shading, temperature, soiling, degradation, clipping or downtime model.',
    ],
  };
}
