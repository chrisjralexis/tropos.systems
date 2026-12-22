// View: FleetOverview — the fleet manager's first screen (C.10.1, B33: rebuilt on Design System 2.0, as OpOverview).
//
// In order: which vehicles need a person before they leave, what state the whole fleet is in, and what charging costs.
// Each fact appears once: the status board used to be repeated by four of the eight figures above it. A status with no
// vehicle is not coloured, so red always means that something is wrong. The cost chart has real dates, a zero-based axis
// and a table; when sessions are missing from it, it says so.
import { Card, ChartFrame, DataTable, Notice, ProvenanceTag, fmtNumber } from '@tropos/ui-web';
import type { V } from '../types';
import { Attention, type Alert } from './Attention';
import { Kpis, SOURCE, type Kpi } from './Kpis';
import { DayBars, dayLabel, dayName, type DaySeries } from './DayBars';
import type { Bucket } from '../model/fleet';

const TONE: Record<Bucket, string> = { 'ACTION REQUIRED': 'danger', READY: 'ok', CHARGING: 'info', WAITING: 'neutral', 'NO CURRENT DATA': 'neutral' };
const ON_BOARD = ['VEHICLES', 'CHARGING NOW', 'READY TO DEPART', 'ACTION REQUIRED'];

export function FleetOverview({ v }: { v: V }) {
  const kpis = (v.fleetKpis ?? []) as Kpi[];
  const board = (v.fleetBoard ?? []) as { label: Bucket; count: number; note: string }[];
  const cost = (v.fleetCost ?? null) as DaySeries | null;
  const total = cost ? cost.values.reduce((a, x) => a + x, 0) : 0;
  const readings = SOURCE[kpis.find((k) => k.label === 'CHARGING NOW')?.src ?? ''];
  const period = cost?.keys.length ? `${dayLabel(cost.keys[0]!)} – ${dayLabel(cost.keys.at(-1)!, true)}` : 'Last 14 days';
  return (
    <div className="tp-root tp-stack">
      <Attention v={v} items={(v.alerts ?? []) as Alert[]} empty="No vehicle is set to miss its departure, and every connected vehicle has reported recently." />

      <Card title="Fleet readiness" subtitle={v.fleetSub ?? undefined}>
        <ul className="ops-board" aria-label="Vehicles by status">
          {board.map((b) => (
            <li key={b.label} className={`ops-board__item ops-board__item--${b.count ? TONE[b.label] : 'none'}`}>
              <span className="ops-board__label">{b.label}</span>
              <span className="ops-board__count">{b.count}</span>
              <span className="ops-board__note">{b.note}</span>
            </li>
          ))}
        </ul>
        <div className="tp-chart__meta"><span>Source: <ProvenanceTag source="calculated" />{readings ? <> from vehicle readings <ProvenanceTag source={readings} /></> : null}</span></div>
      </Card>

      <Kpis items={kpis.filter((k) => !ON_BOARD.includes(k.label))} label="Energy and cost" />

      {cost?.keys.length ? (
        <ChartFrame title="Charging cost per day" unit={`${cost.currency}, incl. VAT`} period={period} source={cost.sample ? 'simulated' : 'calculated'}
          missing={[cost.otherCurrency ? `${cost.otherCurrency} session(s) billed in another currency are not included` : '', cost.partial ?? '', cost.sample ? 'Design sample, not your data' : ''].filter(Boolean).join(' · ') || undefined}
          table={<DataTable caption={`Charging cost per day, ${cost.currency}`} rows={cost.keys.map((k, i) => ({ k, value: cost.values[i]! }))} rowKey={(r) => r.k}
            columns={[{ id: 'd', header: 'Day', cell: (r) => dayName(r.k) }, { id: 'v', header: `Cost (${cost.currency})`, numeric: true, cell: (r) => fmtNumber(r.value, 2) }]} />}>
          {total ? <DayBars s={cost} what="Charging cost" /> : <Notice tone="info" title="No charging cost in this period.">No completed, priced sessions in {cost.currency} ended in the last {cost.keys.length} days. This is zero recorded cost, not missing data.</Notice>}
          {total ? <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--tp-color-text-muted)' }}>Total {cost.currency} {fmtNumber(total, 2)} · latest day highlighted</p> : null}
        </ChartFrame>
      ) : <Card title="Charging cost per day"><Notice tone="warn" title="Cost could not be shown.">The session data for this period is not available, so no chart is drawn. This is not zero cost.</Notice></Card>}
    </div>
  );
}
