// Synthetic renewable-energy telemetry — deterministic, physically plausible
// 15-minute intervals for the fixture installations. Stands in for vendor
// adapters (Huawei, SMA, Victron …) until authorised integrations exist.
// Rows are labelled quality='simulated' and provider='sim.<adapter>'.

import type { EnergySiteFixture } from '@tropos/shared/fixtures';

export interface IntervalRow {
  energy_site_id: string;
  tenant_id: string;
  interval_start: string;
  generation_kwh: number | null;
  consumption_kwh: number | null;
  grid_import_kwh: number | null;
  grid_export_kwh: number | null;
  battery_charge_kwh: number | null;
  battery_discharge_kwh: number | null;
  battery_soc_pct: number | null;
  poa_irradiation_kwh_m2: number | null;
  quality: 'simulated' | 'missing';
  provider: string;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s: string) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

const STEP_H = 0.25;
const GRENADA_UTC_OFFSET_H = -4; // AST, no DST

/** Clear-sky POA irradiance shape (kW/m²) by local solar hour, Grenada (~12°N). */
function clearSky(hLocal: number): number {
  const sunrise = 6.0, sunset = 18.25;
  if (hLocal <= sunrise || hLocal >= sunset) return 0;
  return 1.0 * Math.sin((Math.PI * (hLocal - sunrise)) / (sunset - sunrise)) ** 1.25;
}

function loadKw(site: EnergySiteFixture, hLocal: number, weekday: boolean): number {
  switch (site.segment) {
    case 'residential': return 0.35 + (hLocal >= 18 && hLocal < 22 ? 1.6 : 0) + (hLocal >= 6 && hLocal < 8 ? 0.8 : 0);
    case 'industrial': return 150 + (hLocal >= 7 && hLocal < 17 && weekday ? 45 : 0);
    case 'commercial':
      if (site.dcKwp > 100) return 42 + (hLocal >= 9 && hLocal < 19 ? 48 : 0) + (hLocal >= 19 && hLocal < 23 ? 30 : 0);
      return 0.8 + (hLocal >= 8 && hLocal < 17 && weekday ? 4.2 : 0);
    default: return 10;
  }
}

export interface GenerateOptions { days: number; end: Date; /** Inject documented fault scenarios (default true). */ scenarios?: boolean }

/** Known injected scenarios, documented so tests and demos can rely on them. */
export const SYNTHETIC_SCENARIOS = {
  harbourInverterTrip: { siteId: 'esite_harbour_cold', fromDaysAgo: 16, toDaysAgo: 10, lostKwp: 50 },
  residentialCommsGap: { siteId: 'esite_res_morne', daysAgo: 3, fromHour: 9, hours: 6 },
} as const;

export function generateIntervals(site: EnergySiteFixture, opts: GenerateOptions): IntervalRow[] {
  const rows: IntervalRow[] = [];
  const endMs = Math.floor(opts.end.getTime() / 900_000) * 900_000;
  const startMs = endMs - opts.days * 86_400_000;
  const battery = site.devices.find((d) => d.kind === 'battery');
  const hasIrr = site.devices.some((d) => d.kind === 'irradiance_sensor');
  const provider = `sim.${site.devices.find((d) => d.kind === 'inverter')?.adapter ?? 'none'}`;
  let soc = battery ? 0.6 : 0;
  const trueLosses = 0.8; // system efficiency (≈ PR) the synthetic plant actually achieves
  const trip = SYNTHETIC_SCENARIOS.harbourInverterTrip;
  const gap = SYNTHETIC_SCENARIOS.residentialCommsGap;

  let dayRand = 0, curDay = -1;
  for (let t = startMs; t < endMs; t += 900_000) {
    const d = new Date(t);
    const local = new Date(t + GRENADA_UTC_OFFSET_H * 3_600_000);
    const hLocal = local.getUTCHours() + local.getUTCMinutes() / 60 + STEP_H / 2;
    const dayIdx = Math.floor((t + GRENADA_UTC_OFFSET_H * 3_600_000) / 86_400_000);
    if (dayIdx !== curDay) { curDay = dayIdx; dayRand = mulberry32(hash(site.id + dayIdx))(); }
    const rnd = mulberry32(hash(site.id + t));
    const cloud = 0.62 + 0.38 * dayRand; // daily cloudiness
    const flicker = 0.85 + 0.15 * rnd();
    const poaKw = clearSky(hLocal) * cloud * flicker; // kW/m²
    const daysAgo = (endMs - t) / 86_400_000;

    let kwp = site.dcKwp;
    if (opts.scenarios !== false && site.id === trip.siteId && daysAgo <= trip.fromDaysAgo && daysAgo > trip.toDaysAgo) kwp -= trip.lostKwp;

    const gen = poaKw * kwp * trueLosses * STEP_H;
    const weekday = local.getUTCDay() !== 0 && local.getUTCDay() !== 6;
    const load = loadKw(site, hLocal, weekday) * (0.92 + 0.16 * rnd()) * STEP_H;

    let charge = 0, discharge = 0;
    if (battery?.capacityKwh && battery.ratedKw) {
      const cap = battery.capacityKwh, maxStep = battery.ratedKw * STEP_H;
      if (gen > load) { charge = Math.min(gen - load, maxStep, (0.95 - soc) * cap); }
      else if (hLocal >= 17 || hLocal < 6) { discharge = Math.min(load - gen, maxStep, Math.max(0, (soc - 0.15) * cap)); }
      charge = Math.max(0, charge); discharge = Math.max(0, discharge);
      soc += (charge * 0.95 - discharge / 0.95) / cap;
      soc = Math.min(1, Math.max(0, soc));
    }
    const net = gen + discharge - load - charge;
    const inGap = opts.scenarios !== false && site.id === gap.siteId && daysAgo <= gap.daysAgo && daysAgo > gap.daysAgo - 1 && hLocal >= gap.fromHour && hLocal < gap.fromHour + gap.hours;
    const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
    rows.push({
      energy_site_id: site.id,
      tenant_id: site.tenantId,
      interval_start: d.toISOString(),
      generation_kwh: inGap ? null : r4(gen),
      consumption_kwh: inGap ? null : r4(load),
      grid_import_kwh: inGap ? null : r4(Math.max(0, -net)),
      grid_export_kwh: inGap ? null : r4(Math.max(0, net)),
      battery_charge_kwh: battery && !inGap ? r4(charge) : null,
      battery_discharge_kwh: battery && !inGap ? r4(discharge) : null,
      battery_soc_pct: battery && !inGap ? Math.round(soc * 10_000) / 100 : null,
      poa_irradiation_kwh_m2: hasIrr && !inGap ? Math.round(poaKw * STEP_H * 100_000) / 100_000 : null,
      quality: inGap ? 'missing' : 'simulated',
      provider,
    });
  }
  return rows;
}
