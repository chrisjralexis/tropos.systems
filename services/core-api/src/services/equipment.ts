// The equipment that a facility had in a period, not the one it has today (C.10.7). An inverter that failed and was replaced later still failed then:
// counting only the present ones made a past month look better after an exchange. The day of an exchange belongs to the new device. In the same way a
// battery that is installed in November was not there in October, and takes nothing away from what October has proven (stage 1).
import { serviceWindow, type BatterySpan } from '@tropos/shared';

type Row = Record<string, unknown>;
export interface InPeriod { id: string; kind: string; /** null: not recorded, and not 0. */ capacityKwh: number | null; since: number; until: number; /** Part of the period, 0 to 1. */ share: number }
/** Columns that equipmentIn() needs, for `energy_devices d`. A device begins on the day it was installed, a replacement not
 *  before the last day of what it replaced; without a date it was always there. */
export const EQUIPMENT_SQL = `d.id, d.kind, d.capacity_kwh, d.decommissioned_on::text AS last_day, d.installed_on::text AS first_day, (SELECT max(o.decommissioned_on)::text FROM energy_devices o WHERE o.replaced_by = d.id) AS replaced_on`;
/** The day from which a device was there; null: always, as far as anybody recorded. */
const began = (d: Row): string | null => [d.replaced_on, d.first_day].filter((x): x is string => typeof x === 'string').sort().at(-1) ?? null;
/** The local days with a battery in the register. The day on which it was taken out is one without it, like the day of an exchange. */
export const batteryDays = (devices: Row[]): BatterySpan[] => devices.filter((d) => d.kind === 'battery').map((d) => ({ from: began(d), until: (d.last_day as string | null) ?? null }));
const dayBefore = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);

export function equipmentIn(devices: Row[], service: { from: Date; to: Date; days: number }, timeZone: string): InPeriod[] {
  return devices.map((d) => {
    const w = serviceWindow(service.from, service.to, timeZone, began(d), d.last_day ? dayBefore(d.last_day as string) : null);
    return { id: d.id as string, kind: d.kind as string, capacityKwh: d.capacity_kwh == null ? null : Number(d.capacity_kwh), since: w.from.getTime(), until: w.to.getTime(), share: service.days ? w.days / service.days : 0 };
  }).filter((d) => d.share > 0);
}
