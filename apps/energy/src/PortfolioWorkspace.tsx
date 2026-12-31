// C.9.6 §8.1: the Energy portfolio as an engineering workspace, on Design System 2.0 components.
// What it adds over the C.9.5 table: an attention queue (why each site needs an engineer), operating and planned
// capacity kept apart, filters (customer/portfolio, parish, lifecycle, attention, search) that survive reload in the
// URL, and a sortable table with provenance. Rules (data honesty, ADR-0008):
//  • planned facilities never receive generation, yield, savings or attention for performance;
//  • attention comes only from data the API returns, by the same rule as Maintenance (attention.ts);
//  • unknown values are "—"; synthetic data is labelled by the provenance tag; money keeps its currency.
import { useMemo, useState } from 'react';
import type { EnergySiteSummaryDto } from '@tropos/shared';
import { billNote, type Amount } from './savings';
import { AttentionCard, type Missing } from './AttentionCard';
import { attentionList, attentionOf, nightsOnly, type SiteWork } from './attention';
import { Badge, Button, Card, DataTable, EmptyState, MetricCard, MetricGrid, Notice, ProvenanceTag, replaceAddress, SearchField, Segmented, Select, Skeleton, fmtMoney, fmtNumber, type Provenance, type Tone } from '@tropos/ui-web';

type Pf = { sites: number; closedInPeriod?: number; dcKwp: number; excludedSyntheticSites: number; generationKwh: number | null; generationSitesReporting: number; avoidedKgCo2: number | null; avoidedSitesReporting: number; openAlarms: number; billChange?: Amount | null; billChangeSites?: number | null; billChangeSitesReporting?: number | null; billChangeSitesUnconfirmed?: number | null };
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
    replaceAddress(`${base}${q.toString() ? `?${q}` : ''}`);
  };
  return [v, set];
}

/** The same layout before the first answer: the page does not jump, and no figure is shown that nobody has sent. */
export function PortfolioLoading() {
  return (
    <div className="tp-root tp-stack" style={{ marginTop: 20 }}>
      <p role="status" className="tp-sr">Loading from Tropos Core…</p>
      <MetricGrid label="Portfolio summary, loading">
        {['Operating capacity', 'Planned capacity', 'Generation, last 30 days', 'Sites needing attention', 'Open alarms', 'Mean readings received', 'Estimated bill savings'].map((l) => <MetricCard key={l} label={l} value={null} loading />)}
      </MetricGrid>
      <Card title="Needs attention"><Skeleton height={64} /></Card>
      <Card title="Sites"><Skeleton height={160} /></Card>
    </div>
  );
}

export function PortfolioWorkspace({ sites, closed = [], pf, periodLabel, work, missing, loadingWork, register }: { /** The person may register a facility: what the first button does. */ register?: () => void; sites: EnergySiteSummaryDto[]; closed?: EnergySiteSummaryDto[]; pf: Pf | undefined; periodLabel: string; work: SiteWork[]; missing: Missing; loadingWork: boolean }) {
  const [q, setQ] = useHashFilter<string>('q', '');
  const [life, setLife] = useHashFilter<Life>('life', 'all');
  const [att, setAtt] = useHashFilter<Att>('att', 'all');
  const [owner, setOwner] = useHashFilter<string>('portfolio', '');
  const [parish, setParish] = useHashFilter<string>('parish', '');

  const rows = useMemo(() => { const of = new Map(work.map((w) => [w.siteId, w])); return sites.map((s) => ({ s, a: attentionOf(s, of.get(s.id)) })); }, [sites, work]);
  const operating = sites.filter((s) => s.lifecycle !== 'planned');
  const planned = sites.filter((s) => s.lifecycle === 'planned');
  const sum = (xs: EnergySiteSummaryDto[], f: (s: EnergySiteSummaryDto) => number | null) => xs.reduce((a, s) => a + (f(s) ?? 0), 0);
  const acKnown = operating.filter((s) => s.acKw != null);
  const queue = useMemo(() => attentionList(sites, work), [sites, work]);
  const owners = [...new Set(sites.map((s) => s.portfolio))].sort();
  const parishes = [...new Set(sites.map((s) => s.parish))].sort();
  const shown = rows.filter(({ s, a }) => (life === 'all' || s.lifecycle === life) && (att === 'all' || (att === 'attention' ? !!a : !a))
    && (!owner || s.portfolio === owner) && (!parish || s.parish === parish)
    && (!q || `${s.name} ${s.portfolio} ${s.parish} ${s.devices.map((d) => d.manufacturer).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const completeness = operating.length ? sum(operating, (s) => s.dataCompleteness) / operating.length : null;

  // A new customer: no table of zeros and no filters that match nothing, but what happens next (C.11B).
  if (!sites.length && !closed.length) return (
    <div className="tp-root tp-stack" style={{ marginTop: 20 }}>
      <Card title="No facility yet">
        <EmptyState title={register ? 'Register the first facility' : 'Your facilities will stand here'}
          action={register ? <Button variant="primary" onClick={register}>Register a facility</Button> : undefined}>
          {register ? 'You need its name, its position and the power of the modules. Then say since when it has been in service, add the inverters and import the readings.'
            : 'REAP registers them with their equipment and readings. Afterwards you see here what they produce, and you are asked to accept reports and finished work.'}
        </EmptyState>
      </Card>
    </div>
  );

  return (
    <div className="tp-root tp-stack" style={{ marginTop: 20 }}>
      <MetricGrid label={`Portfolio summary, ${periodLabel}`}>
        <MetricCard label="Operating capacity" value={fmtNumber(sum(operating, (s) => s.dcKwp), 1)} unit="kWp DC"
          note={`${operating.length} operating site${operating.length === 1 ? '' : 's'}${acKnown.length ? ` · ${fmtNumber(sum(acKnown, (s) => s.acKw), 0)} kW AC on ${acKnown.length}` : ''}`} />
        {planned.length || !operating.length ? <MetricCard label="Planned capacity" value={fmtNumber(sum(planned, (s) => s.dcKwp), 1)} unit="kWp DC" note={`${planned.length} planned · no generation is attributed`} /> : null}
        <MetricCard label={`Generation, ${periodLabel}`} value={pf ? kwh(pf.generationKwh) : '—'}
          source={SRC[weakest([...operating, ...closed].map((s) => s.provenance?.generation))] ?? 'none'} note={pf ? `${pf.generationSitesReporting} of ${operating.length} operating sites reporting${pf.closedInPeriod ? `, and ${pf.closedInPeriod} until ${pf.closedInPeriod === 1 ? 'it was' : 'they were'} closed` : ''}; gaps are not filled` : undefined} />
        <MetricCard label="Sites needing attention" value={queue.length} note={queue.length ? `${queue.filter((r) => r.attention.level === 'investigate').length} to investigate` : 'None'} />
        <MetricCard label="Open alarms" value={pf?.openAlarms ?? '—'} source="reported" note={operating.length && operating.every((x) => x.dataByFile) ? 'Files bring no alarms: only those that somebody recorded' : undefined} />
        <MetricCard label="Mean readings received" value={pct(completeness)} source="calculated" note="Share of the expected 15-minute readings, operating sites" />
        <MetricCard label="Estimated bill savings" value={pf?.billChange ? fmtMoney(pf.billChange.amountMinor, pf.billChange.currency) : '—'} source={pf?.billChange ? 'estimated' : 'none'} note={billNote(pf)} />
      </MetricGrid>

      <AttentionCard rows={queue} missing={missing} loading={loadingWork} period={periodLabel} />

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
              { id: 'gen', header: 'Generation', numeric: true, sort: (r) => r.s.generationKwh, cell: (r) => r.s.lifecycle === 'planned' ? '—' : <span style={{ whiteSpace: 'normal' }}><span style={{ whiteSpace: 'nowrap' }}>{kwh(r.s.generationKwh)}</span> <ProvenanceTag source={SRC[r.s.provenance?.generation ?? 'unavailable'] ?? 'none'} /></span> },
              { id: 'yield', header: 'Specific yield (kWh/kWp)', numeric: true, sort: (r) => r.s.specificYield, cell: (r) => r.s.lifecycle === 'planned' || r.s.specificYield == null ? '—' : fmtNumber(r.s.specificYield, 1) },
              { id: 'vs', header: 'Vs expected', numeric: true, sort: (r) => vsExpected(r.s), cell: (r) => pct(vsExpected(r.s)) },
              { id: 'pr', header: 'PR', numeric: true, sort: (r) => r.s.performanceRatio, cell: (r) => pct(r.s.performanceRatio) },
              { id: 'data', header: 'Data', numeric: true, sort: (r) => (r.s.lifecycle === 'planned' ? null : r.s.dataCompleteness), cell: (r) => (r.s.lifecycle === 'planned' ? '—' : <>{pct(r.s.dataCompleteness)}{nightsOnly(r.s) ? <div style={{ fontSize: 12, color: 'var(--tp-color-text-secondary)' }}>none at night</div> : null}</>) },
              { id: 'alarms', header: 'Alarms', numeric: true, sort: (r) => r.s.openAlarms, cell: (r) => r.s.openAlarms ? <Badge tone="danger">{r.s.openAlarms}</Badge> : '0' },
              { id: 'attention', header: 'Attention', sort: (r) => (r.a ? (r.a.level === 'investigate' ? 2 : 1) : 0), cell: (r) => r.a ? <Badge tone={(r.a.level === 'investigate' ? 'danger' : 'warn') as Tone} title={r.a.reasons.join('; ')}>{r.a.level === 'investigate' ? 'Investigate' : 'Watch'}</Badge> : r.s.lifecycle === 'planned' ? '—' : <Badge tone="ok">On track</Badge> },
            ]} />
          <Notice tone="info">“Vs expected” compares generation with the expected-yield model, which is an estimate. The performance ratio (PR) also allows for the sunlight received, and is shown only where readings of the sunlight exist. Planned facilities carry no generation, yield or savings.</Notice>
        </div>
      </Card>
      {closed.length ? (
        <Card title={`Closed facilities (${closed.length})`} subtitle="Out of service for good. Their history stays readable, and what they generated before their last day stays in the totals of that time.">
          <DataTable rows={closed} rowKey={(s) => s.id} caption="Closed facilities" columns={[
            { id: 'name', header: 'Site', sort: (s) => s.name, cell: (s) => <><a className="tp-link" href={`#/site/${s.id}`}>{s.name}</a><div style={{ fontSize: 12, color: 'var(--tp-color-text-secondary)' }}>{s.portfolio} · {s.parish}</div></> },
            { id: 'on', header: 'Last day of operation', sort: (s) => s.closedOn ?? null, cell: (s) => (s.closedOn ? new Date(`${s.closedOn}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—') },
            { id: 'kwp', header: 'kWp DC', numeric: true, sort: (s) => s.dcKwp, cell: (s) => fmtNumber(s.dcKwp, 1) },
          ]} />
        </Card>
      ) : null}
    </div>
  );
}

const ORDER = ['unavailable', 'simulated', 'estimated', 'calculated', 'reported', 'measured'];
function weakest(xs: (string | undefined)[]): string { const have = xs.filter(Boolean) as string[]; return have.length ? have.reduce((a, b) => (ORDER.indexOf(a) <= ORDER.indexOf(b) ? a : b)) : 'unavailable'; }
