// Versioned emission factors. Every avoided-emissions figure must cite the
// factor version it used. Values here are development defaults and are
// flagged for verification — do not publish to government reporting until
// REAP/ministry approve the methodology.

export interface EmissionFactor {
  id: string;
  territory: string;
  /** kg CO2 per kWh of grid electricity displaced. */
  gridKgCo2PerKwh: number;
  method: string;
  source: string;
  vintage: string;
  status: 'verify' | 'approved';
}

export const EMISSION_FACTORS: readonly EmissionFactor[] = [
  {
    id: 'gd-grid-cm-2014',
    territory: 'GD',
    gridKgCo2PerKwh: 0.634,
    method: 'CDM combined margin (Tool to calculate the emission factor for an electricity system v05.0.0)',
    source: 'UNFCCC CDM standardized baseline PSB0023, Grenada main grid',
    vintage: '2010–2012 data; validity lapsed; update ASB0031 submitted 2022',
    status: 'verify',
  },
];

/** Tailpipe factor for the ICE vehicle an EV replaces (kg CO2 per litre petrol). IPCC 2006 default ≈ 2.31. */
export const PETROL_KG_CO2_PER_LITRE = 2.31;

/** By its identifier, always: a default would give the factor of Grenada to a territory that has none (stage 5). */
export function emissionFactor(id: string): EmissionFactor {
  const f = EMISSION_FACTORS.find((x) => x.id === id);
  if (!f) throw new Error(`unknown emission factor ${id}`);
  return f;
}

/**
 * Transport: avoided kg CO2 = ICE emissions for the same km − grid emissions
 * for the kWh charged. Estimated value; methodology tropos.emissions.transport.v1.
 */
export function avoidedTransportKg(kwh: number, kmPerKwh: number, iceLitresPer100km: number, factor: EmissionFactor): number {
  const km = kwh * kmPerKwh;
  const ice = (km * iceLitresPer100km) / 100 * PETROL_KG_CO2_PER_LITRE;
  const grid = kwh * factor.gridKgCo2PerKwh;
  return Math.max(0, ice - grid);
}

/** Solar: avoided kg CO2 = generated kWh × grid factor. methodology tropos.emissions.solar.v1. */
export function avoidedSolarKg(generationKwh: number, factor: EmissionFactor): number {
  return Math.max(0, generationKwh) * factor.gridKgCo2PerKwh;
}
