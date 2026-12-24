// The invented portfolio of the public demonstration (C.11D, docs/115). Nothing here is a real facility, company, person, place or product:
// the local demonstration names real manufacturers beside invented faults and one planned project of REAP, and neither belongs on the internet.
// The coordinates are one round point for all, because they mean nothing.
import type { EnergySiteFixture } from '@tropos/shared';

export const TENANT = { id: 'ten_demo_spice', slug: 'demo-spice', name: 'Spice Harbour Group (fictional)' };
/** The day the demonstration shows. It never moves: figures, charts, reports and dates belong together. */
export const NOW = '2026-12-16T15:00:00Z'; // 11:00 in Grenada
export const DAYS = 400;
const site = (x: Omit<EnergySiteFixture, 'tenantId' | 'portfolio' | 'lat' | 'lng' | 'locationPrecision'>): EnergySiteFixture => ({ ...x, tenantId: TENANT.id, portfolio: 'Spice Harbour', lat: 12, lng: -61.5, locationPrecision: 'approximate' });
const pv = (id: string, kwp: number) => ({ id: `edev_${id}_pv`, kind: 'pv_array' as const, manufacturer: 'Example Solar', model: `ES-550, ${Math.round(kwp / 0.55)} modules`, dcKwp: kwp, adapter: 'none', serial: `DEMO-PV-${id.toUpperCase()}` });
const inv = (id: string, n: number, kw: number) => ({ id: `edev_${id}_inv${n}`, kind: 'inverter' as const, manufacturer: 'Sample Power', model: `SP-${kw}K`, ratedKw: kw, adapter: 'modbus.sunspec', serial: `DEMO-INV-${id.toUpperCase()}-${n}`, warrantyUntil: '2031-06-30' });
const meter = (id: string) => ({ id: `edev_${id}_meter`, kind: 'meter' as const, manufacturer: 'Sample Power', model: 'Interface meter', adapter: 'modbus.sunspec', serial: `DEMO-MTR-${id.toUpperCase()}` });
const irr = (id: string) => ({ id: `edev_${id}_irr`, kind: 'irradiance_sensor' as const, manufacturer: 'Sample Power', model: 'Irradiance sensor', adapter: 'modbus.sunspec', serial: `DEMO-IRR-${id.toUpperCase()}` });

export const SITES: EnergySiteFixture[] = [
  site({ id: 'esite_nutmeg_bay', name: 'Nutmeg Bay Hotel, roof and battery', segment: 'commercial', parish: 'North coast', dcKwp: 180, acKw: 160, commissionedOn: '2024-03-14', refYieldPerDay: 4.6,
    devices: [pv('nutmeg', 180), inv('nutmeg', 1, 80), inv('nutmeg', 2, 80), { id: 'edev_nutmeg_bess', kind: 'battery', manufacturer: 'Sample Power', model: 'Store 200', capacityKwh: 200, ratedKw: 90, adapter: 'modbus.sunspec', serial: 'DEMO-BAT-NUTMEG' }, meter('nutmeg'), irr('nutmeg')] }),
  site({ id: 'esite_old_mill', name: 'Old Mill Cold Store', segment: 'industrial', parish: 'West coast', dcKwp: 250, acKw: 220, commissionedOn: '2023-08-02', refYieldPerDay: 4.5,
    devices: [pv('oldmill', 250), inv('oldmill', 1, 110), inv('oldmill', 2, 110), meter('oldmill'), irr('oldmill')] }),
  site({ id: 'esite_cinnamon_hill', name: 'Cinnamon Hill Market', segment: 'commercial', parish: 'East valley', dcKwp: 120, acKw: 100, commissionedOn: '2024-10-01', refYieldPerDay: 4.5,
    devices: [pv('cinnamon', 120), inv('cinnamon', 1, 50), inv('cinnamon', 2, 50), meter('cinnamon'), irr('cinnamon')] }),
  site({ id: 'esite_fort_view', name: 'Fort View Offices', segment: 'commercial', parish: 'Town', dcKwp: 36, acKw: 30, commissionedOn: '2025-02-10', refYieldPerDay: 4.4,
    devices: [pv('fortview', 36), inv('fortview', 1, 30), meter('fortview')] }),
  site({ id: 'esite_breadfruit_ridge', name: 'Breadfruit Ridge, solar field (planned)', segment: 'utility', parish: 'South', dcKwp: 600, acKw: 500, commissionedOn: null, refYieldPerDay: 4.7, lifecycle: 'planned', devices: [] }),
];
/** Invented tariffs, in cents for each kWh: what a kWh from the grid costs, and what is paid for one that is delivered to it. */
export const TARIFFS = { importTariffMinorPerKwh: 95, exportCreditMinorPerKwh: 40 };
/** What went wrong, and when. The readings are changed first; every figure, indicator and report is then calculated by Tropos from them. */
export const EVENTS = {
  repaired: { site: 'esite_old_mill', device: 'edev_oldmill_inv2', from: '2026-11-10T13:00:00Z', to: '2026-11-19T18:00:00Z', keeps: 0.5 }, // half of the plant stands still
  open: { site: 'esite_cinnamon_hill', device: 'edev_cinnamon_inv2', from: '2026-11-28T12:00:00Z', to: null, keeps: 0.62 },
  silent: { site: 'esite_fort_view', from: '2026-12-09T13:00:00Z', to: '2026-12-11T22:00:00Z' }, // no readings: unknown, not zero
} as const;
