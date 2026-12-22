// C.9.6 §8.1: the Energy portfolio as an engineering workspace, on Design System 2.0 components.
// What it adds over the C.9.5 table: an attention queue (why each site needs an engineer), operating and planned
// capacity kept apart, filters (customer/portfolio, parish, lifecycle, attention, search) that survive reload in the
// URL, and a sortable table with provenance. Rules (data honesty, ADR-0008):
//  • planned facilities never receive generation, yield, savings or attention for performance;
//  • attention comes only from data the API returns: open alarms, the API's own underperformance severity, data
//    completeness under 90 %, and an operating site with no data in the period. No fault is inferred from a
//    portfolio-level deviation; the reason names the evidence;
//  • unknown values are "—"; synthetic data is labelled by the provenance tag; money keeps its currency.
import { useMemo, useState } from 'react';
import type { EnergySiteSummaryDto } from '@tropos/shared';
import { Badge, Card, DataTable, EmptyState, MetricCard, MetricGrid, Notice, ProvenanceTag, SearchField, Segmented, Select, fmtMoney, fmtNumber, type Provenance, type Tone } from '@tropos/ui-web';

type Pf = { sites: number; dcKwp: number; excludedSyntheticSites: number; generationKwh: number | null; generationSitesReporting: number; avoidedKgCo2: number | null; avoidedSitesReporting: number; openAlarms: number; estimatedSavings: { amountMinor: number; currency: string } | null };
export type Attention = { level: 'investigate' | 'watch'; reasons: string[] };

/** Why an engineer should look at this site, from returned evidence only. null = nothing to act on (or planned). */
export function attentionOf(s: Pick<EnergySiteSummaryDto, 'lifecycle' | 'openAlarms' | 'underperformance' | 'dataCompleteness' | 'generationKwh'>): Attention | null {
  if (s.lifecycle === 'planned') return null;
  const reasons: string[] = []; let level: Attention['level'] = 'watch';
  if (s.openAlarms > 0) { reasons.push(`${s.openAlarms} open alarm${s.openAlarms === 1 ? '' : 's'}`); level = 'investigate'; }
  // With measured sunlight the finding is a performance ratio, not a share of the expected generation (C.10.1).
  const u = s.underperformance;
  const why = u ? (u.basis === 'irradiance-adjusted' ? `performance ratio ${Math.round(u.ratio * 100)} % (adjusted for measured sunlight)` : `generation ${Math.round(u.ratio * 100)} % of the expected-yield estimate`) : '';
  if (u?.severity === 'investigate') { reasons.push(why); level = 'investigate'; } else if (u?.severity === 'watch') reasons.push(why);
  if (s.generationKwh == null) reasons.push('no generation data in the period');
  else if (s.dataCompleteness < 0.9) reasons.push(`data completeness ${Math.round(s.dataCompleteness * 100)} %`);
  return reasons.length ? { level, reasons } : null;
}

/** Generation against the expected-yield model. The column used to show the performance ratio for sites with a sunlight
 *  sensor, so the same heading meant two different things (C.10.1). null = nothing to compare. */
export function vsExpected(s: Pick<EnergySiteSummaryDto, 'lifecycle' | 'generationKwh' | 'expectedKwh'>): number | null {
  return s.lifecycle === 'planned' || s.generationKwh == null || !(s.expectedKwh > 0) ? null : s.generationKwh / s.expectedKwh;
}

const SRC: Record<string, Provenance> = { measured: 'measured', reported: 'reported', calculated: 'calculated', estimated: 'estimated', simulated: 'simulated', unavailable: 'none' };
const kwh = (v: number | null) => (v == null ? '—' : v >= 10_000 ? `${fmtNumber(v / 1000, 1)} MWh` : `${fmtNumber(v, 0)} kWh`);
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)} %`);
type Life = 'all' | 'operating' | 'planned';
type Att = 'all' | 'attention' | 'ok';

const readQ = () => new URLSearchParams(location.hash.split('?')[1] ?? '');
function useHashFilter<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (readQ().get(key) as T | null) ?? initial);
  const set = (x: T) => {
    setV(x);
    const q = readQ(); if (x === initial || !x) q.delete(key); else q.set(key, x);
    const base = location.hash.split('?')[0] || '#/';
    history.replaceState(null, '', `${base}${q.toString() ? `?${q}` : ''}`);
  };
  return [v, set];
}

export function PortfolioWorkspace({ sites, pf, periodLabel, onOpen }: { sites: EnergySiteSummaryDto[]; pf: Pf | undefined; periodLabel: string; onOpen: (id: string) => void }) {
  const [q, setQ] = useHashFilter<string>('q', '');
  const [life, setLife] = useHashFilter<Life>('life', 'all');
  const [att, setAtt] = useHashFilter<Att>('att', 'all');
  const [owner, setOwner] = useHashFilter<string>('portfolio', '');
  const [parish, setParish] = useHashFilter<string>('parish', '');

  const rows = useMemo(() => sites.map((s) => ({ s, a: attentionOf(s) })), [sites]);
  const operating = sites.filter((s) => s.lifecycle !== 'planned');
  const planned = sites.filter((s) => s.lifecycle === 'planned');
  const sum = (xs: EnergySiteSummaryDto[], f: (s: EnergySiteSummaryDto) => number | null) => xs.reduce((a, s) => a + (f(s) ?? 0), 0);
  const acKnown = operating.filter((s) => s.acKw != null);
  const queue = rows.filter((r) => r.a).sort((x, y) => (x.a!.level === y.a!.level ? y.s.openAlarms - x.s.openAlarms : x.a!.level === 'investigate' ? -1 : 1));
  const owners = [...new Set(sites.map((s) => s.portfolio))].sort();
  const parishes = [...new Set(sites.map((s) => s.parish))].sort();
  const shown = rows.filter(({ s, a }) => (life === 'all' || s.lifecycle === life) && (att === 'all' || (att === 'attention' ? !!a : !a))
    && (!owner || s.portfolio === owner) && (!parish || s.parish === parish)
    && (!q || `${s.name} ${s.portfolio} ${s.parish} ${s.devices.map((d) => d.manufacturer).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const completeness = operating.length ? sum(operating, (s) => s.dataCompleteness) / operating.length : null;

  return (
    <div className="tp-root tp-stack" style={{ marginTop: 20 }}>
      <MetricGrid label={`Portfolio summary, ${periodLabel}`}>
        <MetricCard label="Operating capacity" value={fmtNumber(sum(operating, (s) => s.dcKwp), 1)} unit="kWp DC"
          note={`${operating.length} operating site${operating.length === 1 ? '' : 's'}${acKnown.length ? ` · ${fmtNumber(sum(acKnown, (s) => s.acKw), 0)} kW AC on ${acKnown.length}` : ''}`} />
        <MetricCard label="Planned capacity" value={fmtNumber(sum(planned, (s) => s.dcKwp), 1)} unit="kWp DC" note={`${planned.length} planned · no generation is attributed`} />
        <MetricCard label={`Generation, ${periodLabel}`} value={pf ? kwh(pf.generationKwh) : '—'}
          source={SRC[weakest(operating.map((s) => s.provenance?.generation))] ?? 'none'} note={pf ? `${pf.generationSitesReporting} of ${operating.length} operating sites reporting; gaps are not filled` : undefined} />
        <MetricCard label="Sites needing attention" value={queue.length} note={queue.length ? `${queue.filter((r) => r.a!.level === 'investigate').length} to investigate` : 'None'} />
        <MetricCard label="Open alarms" value={pf?.openAlarms ?? '—'} source="reported" />
        <MetricCard label="Mean data completeness" value={pct(completeness)} source="calculated" note="Share of expected 15-minute intervals, operating sites" />
        <MetricCard label="Estimated savings" value={pf?.estimatedSavings ? fmtMoney(pf.estimatedSavings.amountMinor, pf.estimatedSavings.currency) : '—'} source={pf?.estimatedSavings ? 'estimated' : 'none'}
          note={pf?.estimatedSavings ? 'Estimate from recorded tariffs; not invoiced revenue' : 'Not shared with your role, or no tariff recorded'} />
      </MetricGrid>

      <Card title="Needs engineering attention" subtitle="From open alarms, the expected-yield check and data completeness. Each reason names its evidence; no fault is inferred from portfolio totals.">
        {queue.length ? (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {queue.slice(0, 8).map(({ s, a }) => (
              <li key={s.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderBottom: '1px solid var(--tp-color-line)', paddingBottom: 8 }}>
                <div style={{ minWidth: 0 }}>
                  <a href={`#/site/${s.id}/${s.openAlarms ? 'maintenance' : 'performance'}`} style={{ fontWeight: 600, color: 'var(--tp-color-brand)' }}>{s.name}</a>
                  <div style={{ fontSize: 13, color: 'var(--tp-color-text-secondary)' }}>{a!.reasons.join(' · ')}</div>
                </div>
                <Badge tone={a!.level === 'investigate' ? 'danger' : 'warn'} dot>{a!.level === 'investigate' ? 'Investigate' : 'Watch'}</Badge>
              </li>))}
          </ul>
        ) : <EmptyState title="Nothing needs attention">No open alarms, no site below its expected yield and no data gaps over 10 % in this period.</EmptyState>}
      </Card>

      <Card title="Sites" subtitle={`${shown.length} of ${sites.length} shown`}>
        <div className="tp-stack">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 220px', minWidth: 0 }}><SearchField label="Search sites" value={q} onChange={setQ} placeholder="Site, customer, parish or manufacturer" /></div>
            <Segmented label="Lifecycle" value={life} onChange={setLife} options={[{ id: 'all', label: 'All' }, { id: 'operating', label: 'Operating' }, { id: 'planned', label: 'Planned' }]} />
            <Segmented label="Attention" value={att} onChange={setAtt} options={[{ id: 'all', label: 'All' }, { id: 'attention', label: 'Needs attention' }, { id: 'ok', label: 'On track' }]} />
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Customer / portfolio
              <Select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">All</option>{owners.map((o) => <option key={o}>{o}</option>)}</Select></label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>Parish
              <Select value={parish} onChange={(e) => setParish(e.target.value)}><option value="">All</option>{parishes.map((o) => <option key={o}>{o}</option>)}</Select></label>
          </div>
          <DataTable rows={shown} rowKey={(r) => r.s.id} caption={`Energy sites, ${periodLabel}`} pageSize={25}
            empty={<EmptyState title="No site matches these filters">Clear a filter to see more sites.</EmptyState>}
            initialSort={{ id: 'attention', dir: 'desc' }}
            columns={[
              { id: 'name', header: 'Site', sort: (r) => r.s.name, cell: (r) => <div style={{ minWidth: 180 }}><a href={`#/site/${r.s.id}`} style={{ fontWeight: 600, color: 'var(--tp-color-brand)', display: 'inline-block', minHeight: 24, paddingBlock: 2 }}>{r.s.name}</a>
                <div style={{ fontSize: 12, color: 'var(--tp-color-text-secondary)' }}>{r.s.portfolio} · {r.s.parish}{r.s.recordKind === 'synthetic' ? ' · synthetic' : ''}</div></div> },
              { id: 'life', header: 'Lifecycle', sort: (r) => r.s.lifecycle, cell: (r) => <Badge tone={r.s.lifecycle === 'planned' ? 'info' : 'ok'}>{r.s.lifecycle === 'planned' ? 'Planned' : 'Operating'}</Badge> },
              { id: 'kwp', header: 'kWp DC', numeric: true, sort: (r) => r.s.dcKwp, cell: (r) => fmtNumber(r.s.dcKwp, 1) },
              { id: 'gen', header: 'Generation', numeric: true, sort: (r) => r.s.generationKwh, cell: (r) => r.s.lifecycle === 'planned' ? '—' : <span>{kwh(r.s.generationKwh)} <ProvenanceTag source={SRC[r.s.provenance?.generation ?? 'unavailable'] ?? 'none'} /></span> },
              { id: 'yield', header: 'Specific yield (kWh/kWp)', numeric: true, sort: (r) => r.s.specificYield, cell: (r) => r.s.lifecycle === 'planned' || r.s.specificYield == null ? '—' : fmtNumber(r.s.specificYield, 1) },
              { id: 'vs', header: 'Vs expected', numeric: true, sort: (r) => vsExpected(r.s), cell: (r) => pct(vsExpected(r.s)) },
              { id: 'pr', header: 'PR', numeric: true, sort: (r) => r.s.performanceRatio, cell: (r) => pct(r.s.performanceRatio) },
              { id: 'data', header: 'Data', numeric: true, sort: (r) => (r.s.lifecycle === 'planned' ? null : r.s.dataCompleteness), cell: (r) => (r.s.lifecycle === 'planned' ? '—' : pct(r.s.dataCompleteness)) },
              { id: 'alarms', header: 'Alarms', numeric: true, sort: (r) => r.s.openAlarms, cell: (r) => r.s.openAlarms ? <Badge tone="danger">{r.s.openAlarms}</Badge> : '0' },
              { id: 'attention', header: 'Attention', sort: (r) => (r.a ? (r.a.level === 'investigate' ? 2 : 1) : 0), cell: (r) => r.a ? <Badge tone={(r.a.level === 'investigate' ? 'danger' : 'warn') as Tone} title={r.a.reasons.join('; ')}>{r.a.level === 'investigate' ? 'Investigate' : 'Watch'}</Badge> : r.s.lifecycle === 'planned' ? '—' : <Badge tone="ok">On track</Badge> },
            ]} />
          <Notice tone="info">“Vs expected” compares generation with the expected-yield model, which is an estimate. The performance ratio (PR) also allows for the sunlight received, and is shown only where a sensor measures it. Planned facilities carry no generation, yield or savings.</Notice>
        </div>
      </Card>
    </div>
  );
}

const ORDER = ['unavailable', 'simulated', 'estimated', 'calculated', 'reported', 'measured'];
function weakest(xs: (string | undefined)[]): string { const have = xs.filter(Boolean) as string[]; return have.length ? have.reduce((a, b) => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b)) : 'unavailable'; }
