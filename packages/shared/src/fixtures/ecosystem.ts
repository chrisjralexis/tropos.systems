// Synthetic ecosystem fixtures for development and beta sandboxes.
// ALL people, emails, plates, organisations other than REAP/GoG/Green Power
// network labels, and all readings are FICTIONAL. Emails use the reserved
// example.invalid domain. Never replace these with real customer data.

import type { Role } from '../rbac';

export interface TenantFixture {
  id: string;
  slug: string;
  name: string;
  kind: 'cpo' | 'fleet' | 'government' | 'site_host' | 'energy_client' | 'platform' | 'consumer';
  territory: string;
  products: ('driver' | 'operations' | 'energy')[];
  plan: string;
}

export const TENANTS: readonly TenantFixture[] = [
  { id: 'ten_reap', slug: 'reap', name: 'REAP Ltd. (REAP Charge & REAP Energy)', kind: 'cpo', territory: 'GD', products: ['operations', 'energy'], plan: 'internal' },
  { id: 'ten_green', slug: 'green-power', name: 'Green Power (sample CPO)', kind: 'cpo', territory: 'GD', products: ['operations'], plan: 'cpo_per_charger' },
  { id: 'ten_gog', slug: 'gog', name: 'Government of Grenada — Fleet (sample)', kind: 'government', territory: 'GD', products: ['operations'], plan: 'fleet_per_vehicle' },
  { id: 'ten_coral', slug: 'coral-cove', name: 'Coral Cove Resort (fictional)', kind: 'site_host', territory: 'GD', products: ['operations', 'energy'], plan: 'energy_per_site' },
  { id: 'ten_harbour', slug: 'harbour-foods', name: 'Harbour Foods Ltd. (fictional C&I)', kind: 'energy_client', territory: 'GD', products: ['energy'], plan: 'energy_per_site' },
  { id: 'ten_mot', slug: 'ministry', name: 'Ministry (aggregate reporting, sample)', kind: 'government', territory: 'GD', products: ['operations'], plan: 'gov_reporting' },
  { id: 'ten_public', slug: 'public', name: 'Tropos Driver public accounts', kind: 'consumer', territory: 'GD', products: ['driver'], plan: 'consumer' },
  { id: 'ten_platform', slug: 'tropos', name: 'Tropos platform administration', kind: 'platform', territory: 'GD', products: ['driver', 'operations', 'energy'], plan: 'internal' },
];

export interface UserFixture {
  id: string;
  email: string;
  displayName: string;
  memberships: { tenantId: string; role: Role; siteIds?: string[] }[];
}

export const USERS: readonly UserFixture[] = [
  { id: 'usr_driver', email: 'driver.demo@example.invalid', displayName: 'Demo Driver', memberships: [{ tenantId: 'ten_public', role: 'driver' }] },
  { id: 'usr_fleetdriver', email: 'fleet.driver@example.invalid', displayName: 'Fleet Driver (GoG sample)', memberships: [{ tenantId: 'ten_public', role: 'driver' }, { tenantId: 'ten_gog', role: 'fleet_driver' }] },
  { id: 'usr_fleetmgr', email: 'fleet.manager@example.invalid', displayName: 'Fleet Manager (GoG sample)', memberships: [{ tenantId: 'ten_gog', role: 'fleet_manager' }] },
  { id: 'usr_operator', email: 'operator@example.invalid', displayName: 'REAP Charge Operator', memberships: [{ tenantId: 'ten_reap', role: 'charge_operator' }] },
  // Second REAP finance person (Phase 6.2): resolves payment reconciliation cases whose evidence the operator recorded (four eyes).
  { id: 'usr_finance', email: 'finance.controller@example.invalid', displayName: 'REAP Finance Controller (synthetic)', memberships: [{ tenantId: 'ten_reap', role: 'charge_operator' }] },
  { id: 'usr_green_op', email: 'operator.green@example.invalid', displayName: 'Green Power Operator', memberships: [{ tenantId: 'ten_green', role: 'charge_operator' }] },
  { id: 'usr_siteowner', email: 'host@example.invalid', displayName: 'Coral Cove Site Owner', memberships: [{ tenantId: 'ten_coral', role: 'site_owner' }, { tenantId: 'ten_coral', role: 'energy_owner' }, { tenantId: 'ten_coral', role: 'fleet_manager' }] },
  { id: 'usr_orgadmin', email: 'org.admin@example.invalid', displayName: 'GoG Fleet Administrator', memberships: [{ tenantId: 'ten_gog', role: 'org_admin' }] },
  { id: 'usr_shuttle', email: 'shuttle.driver@example.invalid', displayName: 'Coral Cove Shuttle Driver', memberships: [{ tenantId: 'ten_public', role: 'driver' }, { tenantId: 'ten_coral', role: 'fleet_driver' }] },
  ...['A. Charles', 'R. Baptiste', 'T. Andall', 'K. Bain', 'S. Noel'].map((n, i): UserFixture => ({ id: `usr_drv_0${i + 1}`, email: `driver${i + 1}@example.invalid`, displayName: `${n} (synthetic)`, memberships: [{ tenantId: 'ten_public', role: 'driver' }] })),
  { id: 'usr_ministry', email: 'ministry@example.invalid', displayName: 'Ministry Analyst', memberships: [{ tenantId: 'ten_mot', role: 'gov_analyst' }] },
  { id: 'usr_energymgr', email: 'energy.manager@example.invalid', displayName: 'REAP Asset Manager', memberships: [{ tenantId: 'ten_reap', role: 'energy_manager' }, { tenantId: 'ten_coral', role: 'energy_manager' }, { tenantId: 'ten_harbour', role: 'energy_manager' }] },
  // Second REAP engineering person (C.9.6.2): reviews and approves reports another person prepared (two-person rule).
  { id: 'usr_reviewer', email: 'engineering.reviewer@example.invalid', displayName: 'REAP Engineering Reviewer (synthetic)', memberships: [{ tenantId: 'ten_reap', role: 'energy_manager' }, { tenantId: 'ten_coral', role: 'energy_manager' }, { tenantId: 'ten_harbour', role: 'energy_manager' }] },
  { id: 'usr_harbour', email: 'facilities@example.invalid', displayName: 'Harbour Foods Facilities', memberships: [{ tenantId: 'ten_harbour', role: 'energy_owner' }] },
  { id: 'usr_tech', email: 'technician@example.invalid', displayName: 'REAP O&M Technician', memberships: [{ tenantId: 'ten_harbour', role: 'om_technician', siteIds: ['esite_harbour_cold'] }] },
  // Tropos Field (C.9F.1): REAP's field team. Members of REAP only — work at a customer installation needs that
  // customer's approved service delegation (none is seeded; the Experience Centre and tests create one).
  { id: 'usr_field_tech', email: 'field.technician@example.invalid', displayName: 'REAP Field Technician (synthetic)', memberships: [{ tenantId: 'ten_reap', role: 'field_technician' }] },
  { id: 'usr_field_super', email: 'field.supervisor@example.invalid', displayName: 'REAP Field Supervisor (synthetic)', memberships: [{ tenantId: 'ten_reap', role: 'field_supervisor' }] },
  { id: 'usr_service_mgr', email: 'service.manager@example.invalid', displayName: 'REAP Service Manager (synthetic)', memberships: [{ tenantId: 'ten_reap', role: 'service_manager' }] },
  { id: 'usr_admin', email: 'admin@example.invalid', displayName: 'Tropos Platform Admin', memberships: [{ tenantId: 'ten_platform', role: 'platform_admin' }] },
  { id: 'usr_admin2', email: 'admin2@example.invalid', displayName: 'Tropos Platform Admin (second approver)', memberships: [{ tenantId: 'ten_platform', role: 'platform_admin' }] },
];

/** Which tenant operates each Driver network. */
// Demo network → operator tenant. 'other' is the Driver's neutral style for unknown networks (DRV-01); no demo
// site uses it, so it maps to no tenant and is never seeded.
export const NETWORK_TENANT: Record<'reap' | 'green' | 'gog', string> & { other?: never } = { reap: 'ten_reap', green: 'ten_green', gog: 'ten_gog' };

export interface VehicleFixture {
  id: string;
  tenantId: string;
  ownerUserId: string | null;
  make: string;
  model: string;
  plate: string;
  batteryKwh: number;
  inlet: string;
  kmPerKwh: number;
  /** 'none' = no telematics integration; SoC is never shown as measured. */
  telematics: 'none' | 'sim.oem';
  depot?: string;
  departmentId?: string;
}

export const VEHICLES: readonly VehicleFixture[] = [
  { id: 'veh_kona', tenantId: 'ten_public', ownerUserId: 'usr_driver', make: 'Hyundai', model: 'Kona Electric', plate: 'G 4182', batteryKwh: 64, inlet: 'CCS2', kmPerKwh: 6.1, telematics: 'sim.oem' },
  { id: 'veh_leaf', tenantId: 'ten_public', ownerUserId: 'usr_driver', make: 'Nissan', model: 'Leaf ZE1', plate: 'G 7719', batteryKwh: 40, inlet: 'CHAdeMO+Type2', kmPerKwh: 6.4, telematics: 'none' },
  ...Array.from({ length: 12 }, (_, i): VehicleFixture => ({
    id: `veh_gog_${String(i + 1).padStart(3, '0')}`,
    tenantId: 'ten_gog',
    ownerUserId: null,
    make: i % 3 === 0 ? 'BYD' : i % 3 === 1 ? 'Nissan' : 'MG',
    model: i % 3 === 0 ? 'Atto 3' : i % 3 === 1 ? 'e-NV200' : 'ZS EV',
    plate: `GOV ${String(100 + i * 7)}`,
    batteryKwh: i % 3 === 0 ? 60 : i % 3 === 1 ? 40 : 51,
    inlet: i % 3 === 1 ? 'CHAdeMO+Type2' : 'CCS2',
    kmPerKwh: i % 3 === 1 ? 5.4 : 6.0,
    telematics: i < 8 ? 'sim.oem' : 'none',
    depot: i < 6 ? 'Tanteen Depot' : 'Botanical Gardens Yard',
    departmentId: i % 3 === 0 ? 'dep_gog_health' : i % 3 === 1 ? 'dep_gog_infra' : 'dep_gog_police',
  })),
  // Coral Cove resort shuttles — charge at the solar-powered Grand Anse site (Scenario C)
  { id: 'veh_coral_s1', tenantId: 'ten_coral', ownerUserId: null, make: 'BYD', model: 'T3 shuttle van', plate: 'H 2201', batteryKwh: 50, inlet: 'CCS2', kmPerKwh: 5.2, telematics: 'sim.oem', depot: 'Coral Cove' },
  { id: 'veh_coral_s2', tenantId: 'ten_coral', ownerUserId: null, make: 'BYD', model: 'T3 shuttle van', plate: 'H 2202', batteryKwh: 50, inlet: 'CCS2', kmPerKwh: 5.2, telematics: 'sim.oem', depot: 'Coral Cove' },
];

export const FLEET_ASSIGNMENTS: { vehicleId: string; userId: string; tenantId: string; departureLocal: string; requiredSocPct: number; note?: string }[] = [
  { vehicleId: 'veh_gog_001', userId: 'usr_fleetdriver', tenantId: 'ten_gog', departureLocal: '06:30', requiredSocPct: 80, note: 'Health outreach — St. David' },
  { vehicleId: 'veh_coral_s1', userId: 'usr_shuttle', tenantId: 'ten_coral', departureLocal: '09:00', requiredSocPct: 70, note: 'Airport shuttle loop' },
];

/** Host agreements (fictional): share of NET charging revenue due to the site host. */
export const SITE_AGREEMENTS = [{ siteId: 'reap-grand-anse', operator: 'ten_reap', host: 'ten_coral', shareBps: 1840, ref: 'HA-2026-014 (fictional)', from: '2026-01-01' }];

// ─── Tropos Energy — synthetic renewable installations ────────────────────
export interface EnergyDeviceFixture {
  id: string;
  kind: 'pv_array' | 'inverter' | 'battery' | 'meter' | 'ev_charger' | 'gateway' | 'irradiance_sensor';
  manufacturer: string;
  model: string;
  ratedKw?: number;
  capacityKwh?: number;
  dcKwp?: number;
  /** Adapter key from integrations/vendors.ts */
  adapter: string;
  serial: string;
  warrantyUntil?: string;
}

export interface EnergySiteFixture {
  id: string;
  tenantId: string;
  portfolio: string;
  name: string;
  segment: 'residential' | 'commercial' | 'industrial' | 'utility';
  parish: string;
  lat: number;
  lng: number;
  dcKwp: number;
  /** AC (inverter-limited) capacity, when known. */
  acKw?: number;
  /** null = not commissioned (planned). */
  commissionedOn: string | null;
  /** 'synthetic' (default): fictional demo asset. 'project': a real REAP project record (real configuration, no telemetry). */
  recordKind?: 'synthetic' | 'project';
  /** 'approximate' when the coordinates are not surveyed (e.g. parish level). */
  locationPrecision?: 'surveyed' | 'approximate';
  /** Reference specific yield kWh/kWp/day for expected-generation model (estimated). */
  refYieldPerDay: number;
  /** Charging site id when the facility also hosts EV charging (cross-product link). */
  chargingSiteId?: string;
  /** Planned assets have no telemetry yet. */
  lifecycle?: 'planned' | 'operating';
  devices: EnergyDeviceFixture[];
}

export const ENERGY_SITES: readonly EnergySiteFixture[] = [
  {
    id: 'esite_coral_resort', tenantId: 'ten_coral', portfolio: 'Coral Cove Hospitality', name: 'Coral Cove Resort — rooftop PV + BESS + EV',
    segment: 'commercial', parish: 'St. George', lat: 12.0151, lng: -61.7672, dcKwp: 180, commissionedOn: '2024-03-14', refYieldPerDay: 4.6,
    chargingSiteId: 'reap-grand-anse',
    devices: [
      { id: 'edev_coral_pv', kind: 'pv_array', manufacturer: 'Generic', model: 'Mono PERC 550 W ×328', dcKwp: 180, adapter: 'none', serial: 'SIM-PV-0001' },
      { id: 'edev_coral_inv1', kind: 'inverter', manufacturer: 'SMA', model: 'Sunny Tripower CORE2 110', ratedKw: 110, adapter: 'sma.ennexos', serial: 'SIM-SMA-1101', warrantyUntil: '2034-03-14' },
      { id: 'edev_coral_inv2', kind: 'inverter', manufacturer: 'SMA', model: 'Sunny Tripower 50', ratedKw: 50, adapter: 'sma.ennexos', serial: 'SIM-SMA-0502' },
      { id: 'edev_coral_bess', kind: 'battery', manufacturer: 'Victron', model: 'Quattro + Li 200 kWh', capacityKwh: 200, ratedKw: 90, adapter: 'victron.vrm', serial: 'SIM-VIC-2001' },
      { id: 'edev_coral_meter', kind: 'meter', manufacturer: 'Generic', model: 'Revenue-grade CT meter', adapter: 'modbus.sunspec', serial: 'SIM-MTR-0007' },
      { id: 'edev_coral_irr', kind: 'irradiance_sensor', manufacturer: 'Generic', model: 'POA pyranometer', adapter: 'modbus.sunspec', serial: 'SIM-IRR-0003' },
      { id: 'edev_coral_evse', kind: 'ev_charger', manufacturer: 'Simulated', model: 'REAP Charge Grand Anse (4 connectors)', adapter: 'none', serial: 'SIM-EVSE-GA01' },
    ],
  },
  {
    id: 'esite_harbour_cold', tenantId: 'ten_harbour', portfolio: 'Harbour Foods', name: 'Harbour Foods — cold store PV',
    segment: 'industrial', parish: 'St. George', lat: 12.0465, lng: -61.7499, dcKwp: 250, commissionedOn: '2023-08-02', refYieldPerDay: 4.5,
    devices: [
      { id: 'edev_harbour_pv', kind: 'pv_array', manufacturer: 'Generic', model: 'Bifacial 580 W ×431', dcKwp: 250, adapter: 'none', serial: 'SIM-PV-0002' },
      { id: 'edev_harbour_inv1', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-100KTL', ratedKw: 100, adapter: 'huawei.fusionsolar', serial: 'SIM-HW-1001' },
      { id: 'edev_harbour_inv2', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-100KTL', ratedKw: 100, adapter: 'huawei.fusionsolar', serial: 'SIM-HW-1002' },
      { id: 'edev_harbour_inv3', kind: 'inverter', manufacturer: 'Sungrow', model: 'SG50CX', ratedKw: 50, adapter: 'sungrow.isolarcloud', serial: 'SIM-SG-0503', warrantyUntil: '2027-01-15' },
      { id: 'edev_harbour_meter', kind: 'meter', manufacturer: 'Generic', model: 'Utility interface meter', adapter: 'modbus.sunspec', serial: 'SIM-MTR-0011' },
    ],
  },
  {
    id: 'esite_reap_office', tenantId: 'ten_reap', portfolio: 'REAP own assets', name: 'REAP office — PV + battery',
    segment: 'commercial', parish: 'St. George', lat: 12.0302, lng: -61.7446, dcKwp: 24, commissionedOn: '2022-11-20', refYieldPerDay: 4.4,
    devices: [
      { id: 'edev_reap_inv', kind: 'inverter', manufacturer: 'Fronius', model: 'Symo GEN24 10.0 Plus ×2', ratedKw: 20, adapter: 'fronius.solarweb', serial: 'SIM-FR-2001' },
      { id: 'edev_reap_bess', kind: 'battery', manufacturer: 'BYD', model: 'Battery-Box Premium HVM 16.6', capacityKwh: 16.6, ratedKw: 10, adapter: 'fronius.solarweb', serial: 'SIM-BYD-0166' },
    ],
  },
  {
    id: 'esite_res_morne', tenantId: 'ten_reap', portfolio: 'REAP residential clients', name: 'Residential client — Morne Jaloux (fictional)',
    segment: 'residential', parish: 'St. George', lat: 12.0428, lng: -61.7275, dcKwp: 8.2, commissionedOn: '2025-02-10', refYieldPerDay: 4.3,
    devices: [
      { id: 'edev_res_inv', kind: 'inverter', manufacturer: 'Deye', model: 'SUN-8K-SG04LP3 hybrid', ratedKw: 8, adapter: 'deye.cloud', serial: 'SIM-DY-0801' },
      { id: 'edev_res_bess', kind: 'battery', manufacturer: 'Deye', model: 'SE-G5.1 Pro ×2', capacityKwh: 10.2, ratedKw: 5, adapter: 'deye.cloud', serial: 'SIM-DY-B102' },
    ],
  },
  // REAP's first solar facility at Conference, St Andrew (fixtures/reap-pilot.ts; docs/56 §1; REAP to confirm each item). A real PROJECT
  // record, not a synthetic asset: planned, not commissioned, no telemetry and no connection until commissioning and
  // a verified integration. Coordinates are approximate (St. Andrew parish) until surveyed. Serials are placeholders.
  {
    id: 'esite_reap_200kwac', tenantId: 'ten_reap', portfolio: 'REAP own assets', name: 'REAP Conference 200 kWac solar facility, St Andrew (planned)',
    segment: 'utility', parish: 'St. Andrew', lat: 12.135, lng: -61.655, locationPrecision: 'approximate', dcKwp: 223.2, acKw: 200, commissionedOn: null, refYieldPerDay: 4.5,
    lifecycle: 'planned', recordKind: 'project',
    devices: [
      { id: 'edev_200_inv1', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedKw: 50, adapter: 'none', serial: 'PLANNED-INV-1' },
      { id: 'edev_200_inv2', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedKw: 50, adapter: 'none', serial: 'PLANNED-INV-2' },
      { id: 'edev_200_inv3', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedKw: 50, adapter: 'none', serial: 'PLANNED-INV-3' },
      { id: 'edev_200_inv4', kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedKw: 50, adapter: 'none', serial: 'PLANNED-INV-4' },
      { id: 'edev_200_logger', kind: 'gateway', manufacturer: 'Huawei', model: 'SmartLogger3000A (variant to confirm)', adapter: 'none', serial: 'PLANNED-SLOG-1' },
      { id: 'edev_200_meter', kind: 'meter', manufacturer: 'To be confirmed', model: 'Revenue / export meter (not stated)', adapter: 'none', serial: 'PLANNED-MTR-1' },
    ],
  },
];
