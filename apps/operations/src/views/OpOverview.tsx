// View: OpOverview — charge-point operator's first screen (C.9.6.1 package C, rebuilt on Design System 2.0).
//
// It answers, in order: what needs attention now (faults, offline chargers, disputes — each with a way to act), how the
// network is doing (KPIs with their source), and how revenue is trending. The revenue chart has a labelled, zero-based
// value axis and the real dates of the period; when there is no series it says so instead of showing invented labels
// (the C.9.6 view fell back to "30 Aug"–"12 Sep"). One currency per chart; other currencies are counted, never added.
import { Badge, Button, Card, ChartFrame, DataTable, EmptyState, MetricCard, MetricGrid, Notice, fmtNumber, type Provenance, type Tone } from '@tropos/ui-web';
import type { V } from '../types';

type Kpi = { label: string; value: string; note?: string; src?: string };
type Alert = { title: string; body: string; dot: string; tag: string };
export type RevSeries = { keys: string[]; values: number[]; otherCurrency: number; currency: string; sample?: boolean };

const SRC: Record<string, Provenance> = { MEASURED: 'measured', REPORTED: 'reported', CALCULATED: 'calculated', ESTIMATED: 'estimated', 'NO DATA': 'none' };
const TAG: Record<string, { tone: Tone; view: string; action: string }> = {
  FAULT: { tone: 'danger', view: 'chargers', action: 'Open chargers' }, OFFLINE: { tone: 'danger', view: 'chargers', action: 'Open chargers' },
  DISPUTE: { tone: 'warn', view: 'disputes', action: 'Open disputes' }, UNKNOWN: { tone: 'warn', view: 'disputes', action: 'Retry in disputes' },
  WATCH: { tone: 'warn', view: 'chargers', action: 'Open chargers' }, BILLING: { tone: 'warn', view: 'sessions', action: 'Open sessions' },
};
const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const day = (k: string, opts: Intl.DateTimeFormatOptions) => new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });

/** A "nice" axis maximum (1, 2, 2.5 or 5 × 10ⁿ) at or above the largest value. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 0;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= max)!;
}

export function RevenueChart({ s }: { s: RevSeries }) {
  const W = 640, H = 180, L = 52, B = 26, T = 10;
  const top = niceMax(Math.max(...s.values));
  const n = s.values.length;
  const per = (W - L) / Math.max(1, n);
  const y = (v: number) => T + (H - T - B) * (1 - (top ? v / top : 0));
  const ticks = top ? [0, top / 2, top] : [0];
  const labelEvery = n > 10 ? 2 : 1;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Revenue per day in ${s.currency}: ${s.keys.map((k, i) => `${day(k, { day: 'numeric', month: 'short' })} ${fmtNumber(s.values[i]!, 2)}`).join(', ')}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="var(--tp-color-border, #D8D5CF)" strokeDasharray={t ? '3 3' : undefined} />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--tp-color-text-muted, #5F6270)" fontFamily="JetBrains Mono, monospace">{fmtNumber(t, t % 1 ? 1 : 0)}</text>
        </g>
      ))}
      {s.values.map((v, i) => {
        const x = L + i * per + per * 0.15, w = per * 0.7;
        return (
          <g key={s.keys[i]}>
            {v > 0 ? <rect x={x} y={y(v)} width={w} height={y(0) - y(v)} rx="2" fill={i === n - 1 ? 'var(--tp-color-brand, #174C4F)' : '#9FBFBB'}><title>{`${day(s.keys[i]!, { weekday: 'short', day: 'numeric', month: 'short' })}: ${s.currency} ${fmtNumber(v, 2)}`}</title></rect> : null}
            {(n - 1 - i) % labelEvery === 0 ? <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="10.5" fill="var(--tp-color-text-muted, #5F6270)" fontFamily="JetBrains Mono, monospace">{day(s.keys[i]!, { day: 'numeric', month: 'short' })}</text> : null}
          </g>
        );
      })}
    </svg>
  );
}

export function OpOverview({ v }: { v: V }) {
  const kpis = (v.opKpis ?? []) as Kpi[];
  const alerts = (v.opAlerts ?? []) as Alert[];
  const rev = (v.revSeries ?? null) as RevSeries | null;
  const go = (id: string) => (v.nav as { id: string; go: () => void }[] | undefined)?.find((n) => n.id === id)?.go;
  const total = rev ? rev.values.reduce((a, x) => a + x, 0) : null;
  const period = rev?.keys.length ? `${day(rev.keys[0]!, { day: 'numeric', month: 'short' })} – ${day(rev.keys.at(-1)!, { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Last 14 days';

  return (
    <div className="tp-root tp-stack">
      <Card title="Needs attention" subtitle={alerts.length ? `${alerts.length} item${alerts.length === 1 ? '' : 's'} · most urgent first` : undefined}>
        {alerts.length ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {alerts.map((a) => {
              const t = TAG[a.tag] ?? { tone: 'neutral' as Tone, view: 'chargers', action: 'Open' };
              const act = go(t.view);
              return (
                <li key={`${a.tag}-${a.title}`} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', padding: '10px 12px', border: '1px solid var(--tp-color-border-subtle, #EFEDE8)', borderRadius: 10 }}>
                  <Badge tone={t.tone} dot>{title(a.tag)}</Badge>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{a.title}</div>
                    <div style={{ color: 'var(--tp-color-text-muted)', fontSize: 13 }}>{a.body}</div>
                  </div>
                  {act ? <Button size="sm" variant="secondary" onClick={act}>{t.action}</Button> : null}
                </li>
              );
            })}
          </ul>
        ) : <EmptyState title="Nothing needs attention">No faulted or silent chargers and no open disputes in the data Tropos holds.</EmptyState>}
      </Card>

      <MetricGrid label="Network today">
        {kpis.map((k) => <MetricCard key={k.label} label={title(k.label)} value={k.value === '—' ? null : k.value} source={k.src ? SRC[k.src] : undefined} note={k.note} />)}
      </MetricGrid>

      {rev && rev.keys.length ? (
        <ChartFrame title="Revenue per day" unit={`${rev.currency}, gross incl. VAT`} period={period} source={rev.sample ? 'simulated' : 'calculated'}
          missing={[rev.otherCurrency ? `${rev.otherCurrency} session(s) billed in another currency are not included` : '', rev.sample ? 'Design sample, not your data' : ''].filter(Boolean).join(' · ') || undefined}
          table={<DataTable caption={`Revenue per day, ${rev.currency}`} rows={rev.keys.map((k, i) => ({ k, value: rev.values[i]! }))} rowKey={(r) => r.k}
            columns={[{ id: 'd', header: 'Day', cell: (r) => day(r.k, { weekday: 'short', day: 'numeric', month: 'short' }) }, { id: 'v', header: `Revenue (${rev.currency})`, numeric: true, cell: (r) => fmtNumber(r.value, 2) }]} />}>
          {total ? <RevenueChart s={rev} /> : <Notice tone="info" title="No revenue in this period.">No completed, priced sessions in {rev.currency} ended in the last {rev.keys.length} days. This is zero recorded revenue, not missing data.</Notice>}
          {total ? <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--tp-color-text-muted)' }}>Total {rev.currency} {fmtNumber(total, 2)} · latest day highlighted</p> : null}
        </ChartFrame>
      ) : (
        <Card title="Revenue per day"><Notice tone="warn" title="Revenue could not be shown.">The session data for this period is not available, so no chart is drawn. This is not zero revenue.</Notice></Card>
      )}
    </div>
  );
}
