// C.9.5: compare two versions of an advisory fleet plan, vehicle by vehicle. Pure; no charger is involved: a plan is a
// proposal that people act on. Unknown values stay null and are compared as unknown, never as zero.
export type PlanItem = {
  vehicleId: string; vehicle: string; depot: string | null; departureAt: string | null; requiredSocPct: number | null; socPct: number | null; socFreshness: string | null;
  energyNeededKwh: number | null; chargerKw: number; kwSource: string; windowStart: string | null; windowEnd: string | null; advisoryStatus: string; reason: string; priority: number;
};
export type PlanChange = 'added' | 'removed' | 'changed' | 'unchanged';
export type PlanDiffRow = { vehicleId: string; vehicle: string; change: PlanChange; fields: { field: string; before: string; after: string }[]; before: PlanItem | null; after: PlanItem | null };

const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
const n = (v: number | null, unit: string) => (v == null ? '—' : `${Math.round(v * 10) / 10}${unit}`);
const FIELDS: [string, (i: PlanItem) => string][] = [
  ['Charging window', (i) => (i.windowStart ? `${hm(i.windowStart)}–${hm(i.windowEnd)}` : 'none')],
  ['Departure', (i) => hm(i.departureAt)],
  ['Required charge', (i) => n(i.requiredSocPct, '%')],
  ['Battery at planning', (i) => n(i.socPct, '%')],
  ['Energy needed', (i) => n(i.energyNeededKwh, ' kWh')],
  ['Charger power', (i) => `${n(i.chargerKw, ' kW')} (${i.kwSource})`],
  ['Advisory status', (i) => i.advisoryStatus],
  ['Priority', (i) => String(i.priority)],
];

export function comparePlans(before: PlanItem[], after: PlanItem[]): PlanDiffRow[] {
  const b = new Map(before.map((i) => [i.vehicleId, i]));
  const a = new Map(after.map((i) => [i.vehicleId, i]));
  const ids = [...new Set([...after.map((i) => i.vehicleId), ...before.map((i) => i.vehicleId)])];
  return ids.map((id) => {
    const x = b.get(id) ?? null; const y = a.get(id) ?? null;
    if (!x) return { vehicleId: id, vehicle: y!.vehicle, change: 'added' as const, fields: [], before: null, after: y };
    if (!y) return { vehicleId: id, vehicle: x.vehicle, change: 'removed' as const, fields: [], before: x, after: null };
    const fields = FIELDS.map(([field, f]) => ({ field, before: f(x), after: f(y) })).filter((d) => d.before !== d.after);
    return { vehicleId: id, vehicle: y.vehicle, change: fields.length ? 'changed' as const : 'unchanged' as const, fields, before: x, after: y };
  }).sort((p, q) => ({ added: 0, removed: 1, changed: 2, unchanged: 3 }[p.change] - { added: 0, removed: 1, changed: 2, unchanged: 3 }[q.change]) || p.vehicle.localeCompare(q.vehicle));
}

/** Data quality of a planned vehicle, stated in words (never colour alone). */
export function planItemQuality(i: PlanItem): { tone: 'ok' | 'warn' | 'danger'; label: string } {
  if (i.socPct == null) return { tone: 'danger', label: 'No battery reading' };
  if (i.socFreshness === 'unavailable') return { tone: 'danger', label: 'Battery reading unavailable' };
  if (i.socFreshness === 'stale') return { tone: 'warn', label: 'Battery reading is old' };
  if (i.kwSource.startsWith('assumed')) return { tone: 'warn', label: 'Charger power assumed' };
  return { tone: 'ok', label: 'Current readings' };
}
