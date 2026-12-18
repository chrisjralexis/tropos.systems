// Phase 6.5: REAP's first owned solar PV facility, as described by REAP for the Tropos Energy pilot.
//
// This is a PROJECT SPECIFICATION, not telemetry and not a commissioning record. The facility is planned: it is not
// represented anywhere in Tropos as commissioned, operational or connected. Every item marked `toConfirm` must be
// confirmed by REAP from the as-built documents before the pilot (docs/74-energy-pilot-acceptance.md §1).
// The fixture record `esite_reap_200kwac` (fixtures/ecosystem.ts) must agree with this specification
// (services/core-api/test/energy-pilot.test.ts).

export const REAP_CONFERENCE_PILOT = {
  siteId: 'esite_reap_200kwac',
  name: 'REAP Conference 200 kWac solar facility',
  location: { place: 'Conference', parish: 'St. Andrew', country: 'Grenada', coordinatesPrecision: 'approximate (parish) until surveyed' },
  capacity: { acKw: 200, dcKwp: 223.2 },
  inverters: { count: 4, manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedAcKwEach: 50 },
  dataLogger: { manufacturer: 'Huawei', model: 'SmartLogger3000A', toConfirm: 'exact variant' },
  grid: { nominalVoltage: '400/230 V', phases: 3, frequencyHz: 50 },
  timezone: 'America/Grenada',
  currency: 'XCD',
  status: {
    lifecycle: 'planned',
    commissioned: false,
    telemetryConnected: false,
    integration: 'none: CSV import first; a read-only Huawei FusionSolar connection only after commissioning and an authorised integration test (docs/56)',
  },
  toConfirm: [
    'serial numbers of the four inverters and the data logger (fixture serials are placeholders)',
    'revenue / export meter make, model and CT ratio',
    'module make, model and string layout (DC 223.2 kWp)',
    'surveyed coordinates and the grid connection agreement',
    'commissioning date and the FusionSolar plant code (only after commissioning)',
  ],
} as const;

/** DC/AC ratio (inverter loading). 223.2 / 200 = 1.116. */
export const dcAcRatio = (p: { acKw: number; dcKwp: number }) => Math.round((p.dcKwp / p.acKw) * 1000) / 1000;
