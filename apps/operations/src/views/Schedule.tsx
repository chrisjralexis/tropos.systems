// View: Schedule — fleet overnight charging plan (C.9.6.1 package C, rebuilt on Design System 2.0).
//
// Advisory only: it shows which vehicles can reach their required charge before departure; Tropos sends nothing to any
// charger. The timeline is a chart with a required table alternative (vehicle, charger, window, departure, status) so
// the plan can be read without seeing bar positions. Saved plans are versioned proposals a person accepts or rejects.
import { useState } from 'react';
import { Badge, Button, Card, ChartFrame, DataTable, EmptyState, Notice, type Tone } from '@tropos/ui-web';
import { FleetPlanDetail } from '../FleetPlanDetail';
import type { V } from '../types';

type Row = { vehicle: string; charger: string; left: string; width: string; deadline: string; color: string; textColor: string; label: string; window?: string; departure?: string; status?: string };
type Plan = { id: string; title: string; version: string; status: string; meta: string; canDecide?: boolean; canRevise?: boolean; accept?: () => void; reject?: () => void; revise?: () => void };
const PLAN_TONE: Record<string, Tone> = { PROPOSED: 'pending', ACCEPTED: 'ok', REJECTED: 'danger' };
const STATUS_TONE: Record<string, Tone> = { 'OFF-PEAK': 'ok', READY: 'ok', 'PEAK REQUIRED': 'warn', 'WILL MISS': 'danger', 'PLAN ON STALE DATA': 'warn', 'NO DATA': 'neutral' };

export function Schedule({ v }: { v: V }) {
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  const rows = (v.schedule ?? []) as Row[];
  const hours = (v.hours ?? []) as string[];
  const plans = v.fleetPlans as Plan[] | undefined;
  return (
    <div className="tp-root tp-stack">
      <Card title={v.schedTitle ?? 'Charging plan'} subtitle={v.schedSub ?? 'Advisory: which vehicles can reach their required charge before departure'}
        actions={<>
          <Button variant="primary" onClick={v.toggleOptimise}>{v.optLabel}</Button>
          <Button aria-pressed={v.manualPressed} onClick={v.toggleManual}>{v.manLabel}</Button>
        </>}>
        <Notice tone="info">Advisory only. Tropos proposes a plan; it does not start, stop or limit any charger.</Notice>
        {v.manual ? <div style={{ marginTop: 10 }}><Notice tone="warn" title="Manual planning is on.">The automatic proposal is paused and is not recalculated until you hand back. Nothing is sent to any charger; your change is in the audit log. Editing bars by dragging is not in this build.</Notice></div> : null}
      </Card>

      <ChartFrame title="Charging windows" unit="local time" period={hours.length ? `${hours[0]}:00 – ${hours.at(-1)}:59` : 'Tonight'}
        legend={[{ label: 'Off-peak window', color: '#174C4F' }, { label: 'Other window', color: '#2B54D8' }, { label: 'Departure deadline', color: '#C13B2E' }]}
        table={rows.length ? <DataTable caption="Charging plan per vehicle" rows={rows} rowKey={(r) => r.vehicle}
          columns={[
            { id: 'veh', header: 'Vehicle', cell: (r) => r.vehicle, sort: (r) => r.vehicle },
            { id: 'chg', header: 'Charger', cell: (r) => r.charger },
            { id: 'win', header: 'Window', cell: (r) => r.window ?? '—' },
            { id: 'dep', header: 'Departure', cell: (r) => r.departure ?? '—', sort: (r) => r.departure ?? '' },
            { id: 'st', header: 'Plan', cell: (r) => r.status ? <Badge tone={STATUS_TONE[r.status] ?? 'info'}>{r.label}</Badge> : r.label },
          ]} /> : <EmptyState title="No vehicles to plan">Set departures on Vehicle readiness first.</EmptyState>}>
        {rows.length ? (
          <div className="ops-scroll" tabIndex={0} role="region" aria-label="Charging timeline (scrolls sideways)" style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 760 }}>
              <div aria-hidden style={{ display: 'flex', paddingLeft: 150, borderBottom: '1px solid var(--tp-color-border-subtle)', paddingBottom: 7 }}>
                {hours.map((h) => <div key={h} style={{ flex: 1, font: "500 11px 'JetBrains Mono',monospace", color: 'var(--tp-color-text-muted)' }}>{h}</div>)}
              </div>
              {rows.map((r) => {
                const narrow = parseFloat(String(r.width)) < 12;
                return (
                  <div key={r.vehicle} style={{ display: 'flex', alignItems: 'center', minHeight: 44, padding: '6px 0', borderBottom: '1px solid var(--tp-color-border-subtle)' }}>
                    <div style={{ width: 150, flex: 'none', paddingRight: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.vehicle}</div>
                      <div style={{ marginTop: 2, font: "500 11px 'JetBrains Mono',monospace", color: 'var(--tp-color-text-muted)' }}>{r.charger}</div>
                    </div>
                    <div style={{ flex: 1, position: 'relative', height: 26, background: 'var(--tp-color-surface-sunken, #F6F5F2)', borderRadius: 5 }}>
                      <div title={r.label} style={{ position: 'absolute', top: 0, bottom: 0, left: r.left, width: r.width, minWidth: narrow ? 6 : undefined, background: r.color, borderRadius: 5, display: 'flex', alignItems: 'center', padding: narrow ? 0 : '0 8px', overflow: 'hidden' }}>
                        {narrow ? null : <span style={{ font: "600 11px 'JetBrains Mono',monospace", color: r.textColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.label}</span>}
                      </div>
                      {narrow ? <span style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', left: `calc(${r.left} + ${r.width} + 8px)`, font: "600 11px 'JetBrains Mono',monospace", whiteSpace: 'nowrap' }}>{r.label}</span> : null}
                      <div aria-hidden style={{ position: 'absolute', top: -5, bottom: -5, left: r.deadline, width: 2, background: '#C13B2E' }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : <EmptyState title="No vehicles to plan">Set departures on Vehicle readiness first.</EmptyState>}
      </ChartFrame>

      {plans ? (
        <Card title="Saved advisory plans" subtitle={v.fleetPlansNote}>
          {plans.length ? (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
              {plans.map((pl) => (
                <li key={pl.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 10, borderTop: '1px solid var(--tp-color-border-subtle)' }}>
                  <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <strong>{pl.title}</strong><span style={{ font: "500 11px 'JetBrains Mono',monospace", color: 'var(--tp-color-text-muted)' }}>{pl.version}</span>
                      <Badge tone={PLAN_TONE[pl.status] ?? 'neutral'}>{pl.status.charAt(0) + pl.status.slice(1).toLowerCase()}</Badge>
                    </div>
                    <div style={{ marginTop: 3, fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{pl.meta}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {pl.canDecide ? <Button size="sm" variant="primary" onClick={pl.accept}>Accept</Button> : null}
                    {pl.canDecide ? <Button size="sm" onClick={pl.reject}>Reject</Button> : null}
                    {v.planRequest ? <Button size="sm" aria-expanded={openPlan === pl.id} onClick={() => setOpenPlan(openPlan === pl.id ? null : pl.id)}>Open · compare</Button> : null}
                    {pl.canRevise ? <Button size="sm" onClick={pl.revise}>Revise from current schedule</Button> : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No plans saved yet">Use “{v.optLabel}” above to save the current schedule as a proposal.</EmptyState>}
        </Card>
      ) : null}
      {openPlan && v.planRequest ? <FleetPlanDetail planId={openPlan} request={v.planRequest} onClose={() => setOpenPlan(null)} /> : null}

      <Card title="Energy-aware optimisation" actions={<Badge tone="brand">Future</Badge>}
        subtitle="Not in this build. The scheduler is planned to take solar forecast, site load limit, battery state of charge and time-of-use tariffs as constraints; none of these inputs is used today.">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['Solar forecast', 'Site load limit', 'Tariff windows', 'Battery storage'].map((x) => <Badge key={x} tone="neutral">{x} — not used</Badge>)}
        </div>
      </Card>
    </div>
  );
}
