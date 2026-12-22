// The key figures of every Operations screen (C.10.1), on the shared MetricCard. Before, each screen had its own copy of
// the card: source labels at 8.5 px, labels that ran into the next card, and on the operator overview no label at all on
// simulated figures. A figure Tropos does not hold is "—" and says why; it is never zero.
import { MetricCard, MetricGrid, type Provenance } from '@tropos/ui-web';

export type Kpi = { label: string; value: string; note?: string; src?: string };
export const SOURCE: Record<string, Provenance> = { MEASURED: 'measured', REPORTED: 'reported', CALCULATED: 'calculated', ESTIMATED: 'estimated', SIMULATED: 'simulated', SAMPLE: 'simulated', 'NO DATA': 'none' };

export function Kpis({ items, label }: { items: Kpi[] | undefined; label: string }) {
  return (
    <div className="tp-root"><MetricGrid label={label}>
      {(items ?? []).map((k) => <MetricCard key={k.label} label={k.label} value={k.value === '—' ? null : k.value} source={k.src ? SOURCE[k.src] : undefined} note={k.note} />)}
    </MetricGrid></div>
  );
}
