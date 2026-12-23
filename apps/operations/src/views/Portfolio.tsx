// View: Portfolio — the sites of one organisation (C.10.6, B33: rebuilt on Design System 2.0, as OpOverview and FleetOverview).
//
// In order: the sites that need a person, the state of all sites, this month, then every site. The table starts with the sites in
// trouble and can be sorted by any column. Before, the sites stood in the order Core sent them, and a site whose
// chargers had been silent for days, or were only planned, was "ONLINE".
import { Badge, Card, DataTable, type Tone } from '@tropos/ui-web';
import type { V } from '../types';
import { SITE_STATES, portfolioAlerts, type PortfolioRow } from '../model/portfolio';
import { Attention } from './Attention';
import { Kpis, type Kpi } from './Kpis';

const TONE: Record<string, Tone> = { ONLINE: 'ok', DEGRADED: 'warn', OFFLINE: 'danger', FAULTED: 'danger', 'NO CURRENT DATA': 'warn', PLANNED: 'neutral', 'NO CHARGERS': 'neutral' };
const BOARD: Record<string, { tone: string; note: string }> = {
  OFFLINE: { tone: 'danger', note: 'no charger can be used' }, FAULTED: { tone: 'danger', note: 'a charger is faulted' }, DEGRADED: { tone: 'warn', note: 'part of the chargers can be used' },
  'NO CURRENT DATA': { tone: 'neutral', note: 'nothing heard recently' }, ONLINE: { tone: 'ok', note: 'every charger in order' }, PLANNED: { tone: 'neutral', note: 'not in service yet' }, 'NO CHARGERS': { tone: 'neutral', note: 'nothing registered' } };
const ORDER = ['OFFLINE', 'FAULTED', ...SITE_STATES.slice(1)] as string[];
const words = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
/** The prototype gives texts ("6 210 kWh"); live rows bring their numbers. */
const figure = (text: string, value?: number | null) => (value !== undefined ? value : /^\d/.test(text) ? parseFloat(text.replace(/[\s,]/g, '')) : null);

export function Portfolio({ v }: { v: V }) {
  const rows = (v.portfolio ?? []) as PortfolioRow[];
  const states = ORDER.filter((s) => s === 'ONLINE' || rows.some((r) => r.status === s));
  return (
    <div className="tp-root tp-stack">
      <Attention v={v} items={portfolioAlerts(rows)} empty="Every charger in service has reported recently, and none is faulted or offline." />
      <Card title="Sites" subtitle={v.portCount ?? undefined}>
        <ul className="ops-board" aria-label="Sites by state">
          {states.map((s) => { const count = rows.filter((r) => r.status === s).length; return (
            <li key={s} className={`ops-board__item ops-board__item--${count ? BOARD[s]!.tone : 'none'}`}>
              <span className="ops-board__label">{s}</span><span className="ops-board__count">{count}</span><span className="ops-board__note">{BOARD[s]!.note}</span>
            </li>); })}
        </ul>
      </Card>
      <Kpis items={(v.portKpis ?? []) as Kpi[]} label="Portfolio" />
      <Card title="Every site" subtitle="Energy and use are of this month, from completed and priced sessions.">
        <DataTable caption="Sites of this organisation" rows={rows} rowKey={(r) => r.id ?? r.site} pageSize={20} initialSort={{ id: 'status', dir: 'asc' }}
          empty="No site belongs to this organisation yet."
          columns={[
            { id: 'site', header: 'Site', sort: (r) => r.site, cell: (r) => <><strong>{r.site}</strong><br /><span className="ops-sub">{r.parish} · {r.dept}</span></> },
            { id: 'status', header: 'State', sort: (r) => ORDER.indexOf(r.status), cell: (r) => <><Badge tone={TONE[r.status] ?? 'neutral'} dot>{words(r.status)}</Badge>{r.why ? <><br /><span className="ops-sub">{r.why}</span></> : null}</> },
            { id: 'chargers', header: 'Chargers', numeric: true, sort: (r) => Number(r.chargers), cell: (r) => r.chargers },
            { id: 'energy', header: 'Energy', numeric: true, sort: (r) => figure(r.energy, r.energyKwh), cell: (r) => r.energy },
            { id: 'use', header: v.isPrototype ? 'Uptime' : 'Utilisation', numeric: true, sort: (r) => figure(r.uptime, r.utilisation), cell: (r) => r.uptime },
          ]} />
      </Card>
    </div>
  );
}
