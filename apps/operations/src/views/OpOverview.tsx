// View: OpOverview — charge-point operator's first screen (C.9.6.1 package C, rebuilt on Design System 2.0).
//
// It answers, in order: what needs attention now (faults, offline chargers, disputes — each with a way to act), how the
// network is doing (KPIs with their source), and how revenue is trending. The revenue chart has a labelled, zero-based
// value axis and the real dates of the period; when there is no series it says so instead of showing invented labels
// (the C.9.6 view fell back to "30 Aug"–"12 Sep"). One currency per chart; other currencies are counted, never added.
import { Card, ChartFrame, DataTable, Notice, fmtNumber } from '@tropos/ui-web';
import type { V } from '../types';
import { Attention, type Alert } from './Attention';
import { DayBars, dayLabel, dayName, type DaySeries } from './DayBars';
import { Kpis, type Kpi } from './Kpis';

export function OpOverview({ v }: { v: V }) {
  const kpis = (v.opKpis ?? []) as Kpi[];
  const rev = (v.revSeries ?? null) as DaySeries | null;
  const total = rev ? rev.values.reduce((a, x) => a + x, 0) : null;
  const period = rev?.keys.length ? `${dayLabel(rev.keys[0]!)} – ${dayLabel(rev.keys.at(-1)!, true)}` : 'Last 14 days';

  return (
    <div className="tp-root tp-stack">
      <Attention v={v} items={(v.opAlerts ?? []) as Alert[]} empty="No faulted or silent chargers and no open disputes in the data Tropos holds." />

      <Kpis items={kpis} label="Network today" />

      {rev && rev.keys.length ? (
        <ChartFrame title="Revenue per day" unit={`${rev.currency}, gross incl. VAT`} period={period} source={rev.sample ? 'simulated' : 'calculated'}
          missing={[rev.otherCurrency ? `${rev.otherCurrency} session(s) billed in another currency are not included` : '', rev.partial ?? '', rev.sample ? 'Design sample, not your data' : ''].filter(Boolean).join(' · ') || undefined}
          table={<DataTable caption={`Revenue per day, ${rev.currency}`} rows={rev.keys.map((k, i) => ({ k, value: rev.values[i]! }))} rowKey={(r) => r.k}
            columns={[{ id: 'd', header: 'Day', cell: (r) => dayName(r.k) }, { id: 'v', header: `Revenue (${rev.currency})`, numeric: true, cell: (r) => fmtNumber(r.value, 2) }]} />}>
          {total ? <DayBars s={rev} what="Revenue" /> : <Notice tone="info" title="No revenue in this period.">No completed, priced sessions in {rev.currency} ended in the last {rev.keys.length} days. This is zero recorded revenue, not missing data.</Notice>}
          {total ? <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--tp-color-text-muted)' }}>Total {rev.currency} {fmtNumber(total, 2)} · latest day highlighted</p> : null}
        </ChartFrame>
      ) : (
        <Card title="Revenue per day"><Notice tone="warn" title="Revenue could not be shown.">The session data for this period is not available, so no chart is drawn. This is not zero revenue.</Notice></Card>
      )}
    </div>
  );
}
