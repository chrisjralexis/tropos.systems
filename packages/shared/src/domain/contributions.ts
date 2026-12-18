// Cross-product reporting (Phase C.5.5): commercial Tropos data (Operations, Energy) offered to a jurisdiction's
// institutions as AGGREGATE contributions. Contract: docs/75-cross-product-reporting.md.
//
// What a contribution is: an aggregate over the organisations that opted in for that indicator and jurisdiction, with
// small-count and secondary suppression, a coverage statement and provenance. What it is not: a national statistic, an
// MRV observation, or an estimate of national totals. It never enters Transition indicators (EV stock, generation shares)
// and Tropos never publishes it; the institution's own reviewer and approver decide whether to accept it as an input.

/** At least this many records (sessions, or sites for generation) in a published cell. */
export const CONTRIBUTION_MIN_RECORDS = 5;
/** At least this many organisations in a published cell. C.6.0 raised it from 2: with two, each organisation can subtract
 *  its own figure and learn the other's. DEMONSTRATION DEFAULT, not an approved statistical policy (DEC-C5-01). */
export const CONTRIBUTION_MIN_ORGANISATIONS = 3;
/** Dominance: no organisation may account for more than this share of a published cell. Demonstration default. */
export const CONTRIBUTION_MAX_SHARE = 0.75;
export const CONTRIBUTION_METHOD_VERSION = 'tropos.contrib.v2';

export interface ContributionIndicator {
  id: string;
  product: 'operations' | 'energy';
  name: string;
  definition: string;
  unit: string;
  /** What a record is for suppression purposes. */
  record: 'session' | 'site';
  scope: string;
  notFor: string;
}

export const CONTRIBUTION_INDICATORS: readonly ContributionIndicator[] = [
  {
    id: 'ops.charging_energy_mwh', product: 'operations', name: 'Energy delivered by Tropos-connected public chargers',
    definition: 'Sum of metered energy (stop minus start register) of completed charging sessions that ended in the period, at PUBLIC sites in the jurisdiction operated by consenting organisations. Restricted (private fleet, workplace) sites are excluded.',
    unit: 'MWh', record: 'session',
    scope: 'Public Tropos-connected chargers of consenting operators only. Not a census of chargers, not national charging demand, not grid data; private and restricted charging is not included.',
    notFor: 'Estimating national EV numbers, EV penetration or national transport electricity use.',
  },
  {
    id: 'ops.charging_sessions', product: 'operations', name: 'Completed charging sessions at Tropos-connected public chargers',
    definition: 'Count of completed charging sessions that ended in the period, at PUBLIC sites in the jurisdiction operated by consenting organisations. Restricted (private fleet, workplace) sites are excluded.',
    unit: 'sessions', record: 'session',
    scope: 'Public Tropos-connected chargers of consenting operators only; private and restricted charging is not included.',
    notFor: 'Estimating the number of electric vehicles or drivers.',
  },
  {
    id: 'energy.monitored_generation_mwh', product: 'energy', name: 'Generation of Tropos-monitored installations',
    definition: 'Sum of reported generation intervals (quality good or estimated; missing and suspect intervals excluded and counted) of energy sites in the jurisdiction belonging to consenting organisations.',
    unit: 'MWh', record: 'site',
    scope: 'Installations monitored by Tropos Energy for consenting clients only. Not national generation and not utility data.',
    notFor: 'Renewable share of national generation, or installed capacity of the jurisdiction.',
  },
];
export type ContributionIndicatorId = (typeof CONTRIBUTION_INDICATORS)[number]['id'];
export const contributionIndicator = (id: string) => CONTRIBUTION_INDICATORS.find((i) => i.id === id) ?? null;

export type ContributionState = 'submitted' | 'reviewed' | 'returned' | 'accepted' | 'withdrawn';
/** Review rules, as for Transition datasets: a reviewer reviews or returns, a publisher accepts or returns; neither acts on
 *  their own preparation, and the person who accepts is not the reviewer. "Accepted" means accepted as an input to the
 *  institution's own work, never published by Tropos. */
export const CONTRIBUTION_RULES = {
  review: { role: ['reviewer'], from: ['submitted'], to: 'reviewed' },
  return: { role: ['reviewer', 'publisher'], from: ['submitted', 'reviewed'], to: 'returned' },
  accept: { role: ['publisher'], from: ['reviewed'], to: 'accepted' },
} as const;
