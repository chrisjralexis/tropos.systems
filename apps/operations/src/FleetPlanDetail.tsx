// C.9.5: an advisory fleet plan in detail: its vehicles with data quality, its version history, and a comparison with
// the previous version. A plan is a proposal people act on; Tropos never starts, schedules or limits a charger, and
// actual charging can differ from the plan. Built with the Design System 2.0 web components.
import { useEffect, useState } from 'react';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Notice, Segmented, Skeleton, type Column, type Tone } from '@tropos/ui-web';
import { comparePlans, planItemQuality, type PlanDiffRow, type PlanItem } from './model/plan-compare';

type Person = { id: string; name: string | null } | null;
type Plan = { id: string; version: number; previousPlanId: string | null; title: string; status: string; note: string | null; methodology: string; peakWindowLocal: string;
  generatedAt: string | null; createdBy: Person; createdAt: string | null; decidedBy: Person; decidedAt: string | null; decisionNote: string | null; items?: PlanItem[]; history?: Plan[] };

export const PLAN_STATUS: Record<string, { tone: Tone; label: string; help: string }> = {
  proposed: { tone: 'brand', label: 'Proposed', help: 'Waiting for a decision. Nothing happens to any charger.' },
  accepted: { tone: 'ok', label: 'Accepted', help: 'A person accepted this plan as guidance. Drivers or depot staff start charging; Tropos does not.' },
  superseded: { tone: 'neutral', label: 'Superseded', help: 'Replaced by a later version; kept for the record.' },
  rejected: { tone: 'danger', label: 'Rejected', help: 'Not used; kept for the record.' },
};
const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v)}%`);
const kwh = (v: number | null) => (v == null ? '—' : `${(Math.round(v * 10) / 10).toLocaleString('en-GB')} kWh`);
const ADVISORY_TONE: Record<string, Tone> = { 'OFF-PEAK': 'ok', 'PEAK REQUIRED': 'warn', 'PLAN ON STALE DATA': 'warn', 'WILL MISS': 'danger' };

export function FleetPlanDetail({ planId, request, onClose }: { planId: string; request: <T>(path: string) => Promise<T>; onClose: () => void }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [prev, setPrev] = useState<Plan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<'vehicles' | 'compare' | 'history'>('vehicles');
  const [id, setId] = useState(planId);
  const load = () => {
    setPlan(null); setPrev(null); setErr(null);
    request<Plan>(`/v1/fleet/plans/${encodeURIComponent(id)}`).then(async (p) => {
      setPlan(p);
      if (p.previousPlanId) setPrev(await request<Plan>(`/v1/fleet/plans/${encodeURIComponent(p.previousPlanId)}`).catch(() => null));
    }).catch((e: unknown) => setErr(e instanceof Error ? e.message : 'The plan could not be loaded.'));
  };
  useEffect(() => { setId(planId); }, [planId]);
  useEffect(load, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <Card title="Advisory plan"><ErrorState detail={err} onRetry={load} /></Card>;
  if (!plan) return <Card title="Advisory plan"><div className="tp-stack" style={{ gap: 8 }}><Skeleton height={20} width="40%" /><Skeleton /><Skeleton width="70%" /></div></Card>;

  const st = PLAN_STATUS[plan.status] ?? { tone: 'neutral' as Tone, label: plan.status, help: '' };
  const items = plan.items ?? [];
  const diff = prev ? comparePlans(prev.items ?? [], items) : [];
  const changed = diff.filter((d) => d.change !== 'unchanged').length;

  const vehicleCols: Column<PlanItem>[] = [
    { id: 'vehicle', header: 'Vehicle', cell: (i) => <><div style={{ fontWeight: 600 }}>{i.vehicle}</div><div className="tp-mono" style={{ fontSize: 11, color: 'var(--tp-color-text-muted)' }}>{i.depot ?? 'depot not recorded'}</div></>, sort: (i) => i.vehicle },
    { id: 'departure', header: 'Departure', cell: (i) => hm(i.departureAt), sort: (i) => i.departureAt },
    { id: 'required', header: 'Required', cell: (i) => pct(i.requiredSocPct), numeric: true, sort: (i) => i.requiredSocPct },
    { id: 'battery', header: 'Battery', cell: (i) => pct(i.socPct), numeric: true, sort: (i) => i.socPct },
    { id: 'quality', header: 'Data quality', cell: (i) => { const q = planItemQuality(i); return <Badge tone={q.tone}>{q.label}</Badge>; } },
    { id: 'energy', header: 'Energy needed', cell: (i) => kwh(i.energyNeededKwh), numeric: true, sort: (i) => i.energyNeededKwh },
    { id: 'window', header: 'Planned window', cell: (i) => (i.windowStart ? `${hm(i.windowStart)}–${hm(i.windowEnd)}` : 'none'), sort: (i) => i.windowStart },
    { id: 'status', header: 'Assessment', cell: (i) => <span title={i.reason}><Badge tone={ADVISORY_TONE[i.advisoryStatus] ?? 'neutral'}>{i.advisoryStatus}</Badge></span> },
    { id: 'priority', header: 'Priority', cell: (i) => i.priority, numeric: true, sort: (i) => i.priority },
  ];
  const diffCols: Column<PlanDiffRow>[] = [
    { id: 'vehicle', header: 'Vehicle', cell: (d) => d.vehicle },
    { id: 'change', header: 'Change', cell: (d) => <Badge tone={d.change === 'added' ? 'info' : d.change === 'removed' ? 'danger' : d.change === 'changed' ? 'warn' : 'neutral'}>{d.change}</Badge> },
    { id: 'what', header: `v${prev?.version ?? '—'} → v${plan.version}`, cell: (d) => (d.fields.length
      ? <ul style={{ margin: 0, paddingLeft: 16 }}>{d.fields.map((f) => <li key={f.field}>{f.field}: <span className="tp-mono">{f.before}</span> → <span className="tp-mono">{f.after}</span></li>)}</ul>
      : d.change === 'added' ? 'In this version only' : d.change === 'removed' ? 'Not in this version (departure removed, or the vehicle left the fleet)' : 'No difference') },
  ];
  const history = [plan, ...(plan.history ?? [])].filter((h, i, a) => a.findIndex((x) => x.id === h.id) === i).sort((a, b) => b.version - a.version);

  return (
    <div className="tp-root">
      <Card title={`${plan.title} · v${plan.version}`} subtitle={`Saved ${when(plan.createdAt)} by ${plan.createdBy?.name ?? 'unknown'}${plan.decidedBy ? ` · ${st.label.toLowerCase()} ${when(plan.decidedAt)} by ${plan.decidedBy.name ?? 'unknown'}` : ''}`}
        actions={<><Badge tone={st.tone} title={st.help}>{st.label}</Badge><Button size="sm" onClick={onClose}>Close</Button></>}>
        <div className="tp-stack">
          <Notice tone="info" title="Advisory plan, not charging.">{st.help} The plan shows whether each vehicle can reach its required charge before departure with the chargers and readings listed; actual charging can differ. Peak window {plan.peakWindowLocal} (local time).</Notice>
          {plan.decisionNote ? <p style={{ margin: 0 }}>Decision note: “{plan.decisionNote}”</p> : null}
          <Segmented label="Plan view" value={view} onChange={setView} options={[{ id: 'vehicles', label: `Vehicles (${items.length})` }, { id: 'compare', label: prev ? `Compare with v${prev.version} (${changed} changed)` : 'Compare' }, { id: 'history', label: `History (${history.length})` }]} />
          {view === 'vehicles' ? <DataTable rows={items} columns={vehicleCols} rowKey={(i) => i.vehicleId} caption="Vehicles in this plan, by priority" empty={<EmptyState title="No vehicles in this plan" />} />
            : view === 'compare' ? (prev ? <DataTable rows={diff} columns={diffCols} rowKey={(d) => d.vehicleId} caption={`What changed from version ${prev.version} to version ${plan.version}`} />
              : <EmptyState title="This is the first version">Revise the plan to create a version you can compare with this one.</EmptyState>)
            : <DataTable rows={history} rowKey={(h) => h.id} caption="Every version is kept; only one version is current." onRowClick={(h) => { setId(h.id); setView('vehicles'); }} selected={plan.id}
              columns={[{ id: 'v', header: 'Version', cell: (h) => `v${h.version}` }, { id: 's', header: 'Status', cell: (h) => <Badge tone={(PLAN_STATUS[h.status] ?? st).tone}>{(PLAN_STATUS[h.status] ?? { label: h.status }).label}</Badge> },
                { id: 'by', header: 'Saved', cell: (h) => `${when(h.createdAt)} · ${h.createdBy?.name ?? 'unknown'}` }, { id: 'd', header: 'Decision', cell: (h) => (h.decidedBy ? `${when(h.decidedAt)} · ${h.decidedBy.name ?? 'unknown'}` : '—') }]} />}
          <p style={{ margin: 0, fontSize: 12, color: 'var(--tp-color-text-muted)' }}>Method: {plan.methodology}</p>
        </div>
      </Card>
    </div>
  );
}
