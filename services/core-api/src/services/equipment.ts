// The equipment that a facility had in a period, not the one it has today (C.10.7). An inverter that failed and was replaced later still failed then:
// counting only the present ones made a past month look better after an exchange. The day of an exchange belongs to the new device.
import { serviceWindow } from '@tropos/shared';

type Row = Record<string, unknown>;
export interface InPeriod { id: string; kind: string; capacityKwh: number; since: number; until: number; /** Part of the period, 0 to 1. */ share: number }
/** Columns that equipmentIn() needs, for `energy_devices d`. A replacement begins on the last day of what it replaced. */
export const EQUIPMENT_SQL = `d.id, d.kind, d.capacity_kwh, d.decommissioned_on::text AS last_day, (SELECT max(o.decommissioned_on)::text FROM energy_devices o WHERE o.replaced_by = d.id) AS replaced_on`;
const dayBefore = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);

export function equipmentIn(devices: Row[], service: { from: Date; to: Date; days: number }, timeZone: string): InPeriod[] {
  return devices.map((d) => {
    const w = serviceWindow(service.from, service.to, timeZone, (d.replaced_on as string | null) ?? null, d.last_day ? dayBefore(d.last_day as string) : null);
    return { id: d.id as string, kind: d.kind as string, capacityKwh: Number(d.capacity_kwh ?? 0), since: w.from.getTime(), until: w.to.getTime(), share: service.days ? w.days / service.days : 0 };
  }).filter((d) => d.share > 0);
}
