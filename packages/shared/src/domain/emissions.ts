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
  /** What gridKgCo2PerKwh is counted in. */
  unit: string;
  /** The years that the data describes. */
  dataPeriod: { from: number; to: number } | null;
  /** Whether the source still stands behind it. 'lapsed': the source limited its validity, and that time is over. 'not_stated': nobody has recorded it. */
  validity: 'current' | 'lapsed' | 'not_stated';
  /** First and last day of validity, where the source gives them and somebody has recorded them here. null: not recorded, and not "for ever". */
  effectiveFrom: string | null; effectiveTo: string | null;
  /** Who approved it for use in Tropos, when, and where that is written. null: nobody has. `status: 'approved'` without it does not count. */
  approval: { institution: string; reference: string; decidedOn: string } | null;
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
    unit: 'kg CO₂ per kWh of electricity', dataPeriod: { from: 2010, to: 2012 }, validity: 'lapsed',
    effectiveFrom: null, effectiveTo: null, // the days are in the baseline of the UNFCCC and were not copied here
    approval: null,
  },
];

/** Whether a figure made with a factor may be called approved: a recorded approval, and a validity that has not ended. Anything less is an estimate with an unconfirmed factor. */
export function factorStands(f: Pick<EmissionFactor, 'status'> & Partial<EmissionFactor>, today: string = new Date().toISOString().slice(0, 10)): boolean {
  return f.status === 'approved' && !!f.approval && f.validity === 'current' && (!f.effectiveFrom || f.effectiveFrom <= today) && (!f.effectiveTo || today <= f.effectiveTo);
}
/** What a reader has to know about a factor that does not stand, in one sentence. null: it stands, or there is no factor. */
export function factorNote(f: (Pick<EmissionFactor, 'status'> & Partial<EmissionFactor>) | null | undefined, today?: string): string | null {
  if (!f || factorStands(f, today)) return null;
  const ended = f.validity === 'lapsed' || (!!f.effectiveTo && f.effectiveTo < (today ?? new Date().toISOString().slice(0, 10)));
  return `The emission factor ${ended ? 'is past its period of validity and ' : ''}has not been confirmed by the responsible authority: an estimate, and no verified reduction of emissions.`;
}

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
