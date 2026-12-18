// Tropos Field and Tropos Edge shared contracts (ADR-0009, ADR-0010; docs/98 §2). Enforced in the database (0069) and
// the Core API; these constants let apps and the agent use the same vocabulary.

/** Activities a customer can delegate to a service provider for named installations. */
export const DELEGATION_ACTIVITIES = ['service_visit', 'preventive_maintenance', 'corrective_maintenance', 'inspection',
  'commissioning_support', 'measurement', 'uav_inspection', 'energy_audit', 'diagnostic_session'] as const;
export type DelegationActivity = (typeof DELEGATION_ACTIVITIES)[number];

/** A delegation's stored status. "Expired" and "not yet effective" are derived from the period, never stored. */
export type DelegationStatus = 'proposed' | 'active' | 'declined' | 'revoked';
export type DelegationState = DelegationStatus | 'expired' | 'scheduled';

/** The longest delegation period a single approval may cover. */
export const MAX_DELEGATION_DAYS = 3 * 365;

export function delegationState(d: { status: DelegationStatus; effectiveFrom: string; expiresAt: string }, now: Date): DelegationState {
  if (d.status !== 'active') return d.status;
  if (now.getTime() >= Date.parse(d.expiresAt)) return 'expired';
  if (now.getTime() < Date.parse(d.effectiveFrom)) return 'scheduled';
  return 'active';
}

/** Acquisition sources, and the parameters whose source order an organisation can set. */
export const ACQUISITION_SOURCES = ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'] as const;
export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];
export const PRECEDENCE_PARAMETERS = ['generation_energy', 'consumption_energy', 'export_energy', 'import_energy', 'ac_power', 'irradiance', 'module_temperature'] as const;
export type PrecedenceParameter = (typeof PRECEDENCE_PARAMETERS)[number];

/**
 * Default order (first wins) when no organisation or installation setting exists. A revenue meter outranks equipment
 * readings for energy; Edge readings outrank a manufacturer cloud; a manual observation is the last resort and is
 * never treated as continuous telemetry. The highest-ranked source PRESENT for an interval supplies the value; the
 * others stay as separate provenance rows, so generation is never counted twice.
 */
export const DEFAULT_SOURCE_PRECEDENCE: Readonly<Record<PrecedenceParameter, readonly AcquisitionSource[]>> = {
  generation_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  consumption_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  export_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  import_energy: ['revenue_meter', 'edge', 'manufacturer_cloud', 'csv', 'manual'],
  ac_power: ['edge', 'manufacturer_cloud', 'revenue_meter', 'csv', 'manual'],
  irradiance: ['edge', 'manufacturer_cloud', 'csv', 'manual'],
  module_temperature: ['edge', 'manufacturer_cloud', 'csv', 'manual'],
};

/** Non-secret equipment reference printed on QR labels. Resolving one never grants access by itself. */
export const ASSET_REF_PATTERN = /^TA-[0-9A-F]{16}$/;
