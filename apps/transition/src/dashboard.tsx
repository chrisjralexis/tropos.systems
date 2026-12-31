// Country dashboard (redrawn with the design system in C.10.3C) and monthly analytics.
import { useEffect, useState } from 'react';
import { comparisonMeasure, comparisonValues, measureText } from '@tropos/shared';
import { Badge, Button, Card, DataTable, EmptyState, Field, MetricCard, MetricGrid, replaceAddress, Select } from '@tropos/ui-web';
import { Country, isoCodes } from './identity';
import { MixChart, TrendChart } from './charts';
import { fmt, SeriesChart } from './analytics';
import { PERIOD_RE, periodChoices, plainReason } from './state';
import { n, useLoad, Pending, type Client, Status, Coverage, MethodLink, Basis } from './ui';

const DATASET_NAME: Record<string, string> = { generation: 'Electricity generation', capacity: 'Installed capacity', projects: 'Project register', ndc: 'Climate targets (NDC)', ev: 'Electric vehicles', policy: 'Policies and milestones' };
/** What each share is a share of. */
const SHARE_OF: Record<string, string> = { re_generation_share: 'MWh generated', re_supply_share: 'MWh supplied', fossil_generation_share: 'MWh generated', re_capacity_share: 'MW AC installed' };

export function Dashboard({ client, code, name }: { client: Client; code: string; name: string }) {
  // A link may name a period (#/dashboard/GD?period=2023); otherwise the latest published period.
  const linked = new URLSearchParams(location.hash.split('?')[1] ?? '').get('period');
  const [period, setPeriod] = useState<string>(linked && PERIOD_RE.test(linked) ? linked : '');
  const [choices, setChoices] = useState<{ value: string; label: string }[]>([]);
  // The chosen period is part of the address, so it can be shared and is there again on Back. It is not carried to another country.
  const choose = (p: string) => { setPeriod(p); replaceAddress(`#/dashboard/${code}?period=${p}`); };
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/dashboard${period ? `?period=${period}` : ''}`), [code, period]);
  useEffect(() => { if (d.data?.periods) setChoices(periodChoices(d.data.periods)); }, [d.data]);
  // The selector stays usable while a period loads; figures for the previous selection are never shown meanwhile.
  const selector = <div className="tt-period"><Field label="Period">{(f) => <Select id={f.id} value={period || d.data?.period || ''} onChange={(e) => choose(e.target.value)} disabled={!choices.length}>
    {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select>}</Field></div>;
  const head = <div><div className="tt-eyebrow">National energy dashboard · {period || d.data?.period || '—'}</div><h2 className="tt-title"><Country code={code} name={name} /> <span className="mono">{isoCodes(code)}</span></h2></div>;
  if (!d.data) return <Card><div className="tt-between">{head}{selector}</div><Pending s={d} what={d.error ? 'the dashboard' : `${name}${period ? `, ${period}` : ''}`} /></Card>;
  const x = d.data;
  const measures = comparisonValues(x.indicators, x.generationMix ?? []);
  /** One indicator: the value, what it is based on, and how it was calculated one step away. */
  const tile = (k: string, label: string) => {
    const i = x.indicators.find((v: any) => v.indicator === k);
    if (!i) return null;
    const digits = comparisonMeasure(k)?.decimals ?? (i.unit === '%' ? 1 : 0);
    return (
      <MetricCard key={k} label={label} unit={i.unit} value={i.value == null ? null : `${i.status === 'partial' ? '≥ ' : ''}${fmt(i.value, digits)}`} note={<>
        <div className="tt-tags"><Status s={i.inputStatus} />{i.value == null && i.coverage?.level === 'complete' ? null : <Coverage c={i.coverage?.level} />}</div>
        <div>{i.reason ? `${i.status === 'partial' ? 'Partial' : 'Unavailable'}: ${plainReason(i.reason)}` : i.denominator != null ? `${n(i.numerator)} of ${n(i.denominator)} ${SHARE_OF[k] ?? ''}` : i.secondary?.value != null ? `Stores ${fmt(i.secondary.value, 1)} ${i.secondary.unit}` : k === 'electricity_supplied' ? comparisonMeasure(k)!.definition : i.notes[0] ?? ''}</div>
        <details><summary>How this is calculated</summary><div><MethodLink m={i.method} /></div>
          {i.uncertainty?.quantified ? <div>Range {i.uncertainty.lower}–{i.uncertainty.upper}{i.unit === '%' ? ' %' : ` ${i.unit}`} (stated uncertainty{i.uncertainty.confidence ? `, ${i.uncertainty.confidence} confidence` : ''})</div> : i.value != null ? <div>Uncertainty not quantified</div> : null}
          {i.approval ? <div>{i.approval.status === 'approved' ? `Approved here: ${i.approval.institution} (${i.approval.reference})${i.approval.synthetic ? ' — SYNTHETIC' : ''}` : 'Definition not approved in this jurisdiction'}</div> : null}
          {i.factor ? <div>Emission factor {i.factor.id} ({i.factor.status})</div> : null}</details></>} />
    );
  };
  const derived = (k: string) => { const m = comparisonMeasure(k)!, v = measures[k]!; return (
    <MetricCard key={k} label={m.name} unit={m.unit} value={v.value == null ? null : measureText(m, v.value)} note={<><div className="tt-tags"><Status s={v.inputStatus} /></div><div>{v.value == null ? `Unavailable: ${plainReason(v.reason ?? 'not reported')}` : m.definition}</div>
      <details><summary>How this is calculated</summary><div className="mono">{v.method}</div></details></>} />); };
  // C.9.6.3 (E3): an executive reading order. A one-sentence summary built only from published indicator values (never
  // inferred), the headline indicators, the rest secondary; raw dataset identifiers move to an expandable section.
  const ind = (k: string) => x.indicators.find((v: any) => v.indicator === k && v.value != null);
  const pct = (k: string) => { const i = ind(k); return i ? `${i.status === 'partial' ? 'at least ' : ''}${i.value.toLocaleString('en-GB')} %` : null; };
  const re = pct('re_generation_share'); const sup = ind('electricity_supplied'); const co2 = ind('power_sector_co2');
  const summary = x.period ? [
    re ? `Renewables generated ${re} of electricity` : 'The renewable generation share is not available for this period',
    sup ? `${fmt(sup.value)} ${sup.unit} was supplied` : null,
    co2 ? `power-sector CO₂ is estimated at ${fmt(co2.value)} ${co2.unit}` : 'power-sector CO₂ is not available',
  ].filter(Boolean).join('; ') + '.' : null;
  const status = (x.reportingStatus ?? []) as { kind: string; latestPublishedPeriod: string | null; version: number | null; synthetic: boolean | null }[];
  const published = status.filter((r) => r.latestPublishedPeriod).length;
  const synthetic = status.some((r) => r.synthetic);
  const qs = x.period ? `?period=${encodeURIComponent(x.period)}` : '';
  return (
    <>
      <Card>
        <div className="tt-between">{head}{selector}</div>
        {summary ? <p className="tt-lead">{summary}{synthetic ? <> <Badge tone="warn">SYNTHETIC</Badge></> : null}</p> : <p className="tt-lead">Nothing is published yet.</p>}
        <div className="sub">Reporting coverage: {published} of {status.length} datasets published. Systems: {x.systems.map((s: any) => s.name).join(', ')}.</div>
        <Basis b={x.dataBasis} />
        {x.periodNotes?.length ? <div className="sub">{x.periodNotes.map((t: string) => <div key={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</div>)}</div> : null}
        <div className="tt-links"><a href={`#/regional${x.granularity === 'annual' ? `?p=${x.period}` : ''}`}>Compare countries</a><a href={`#/analytics/${code}${qs}`}>Monthly analytics</a><a href={`#/quality/${code}`}>Data quality</a><a href={`#/methodology/${code}`}>Methodology</a></div>
      </Card>
      <MetricGrid label="Headline indicators">
        {tile('re_generation_share', 'Renewable generation share')}{tile('re_capacity_share', 'Renewable capacity share')}{tile('electricity_supplied', 'Electricity supplied')}{tile('power_sector_co2', 'Power-sector CO₂ (estimate)')}
      </MetricGrid>
      <div className="tt-split">{x.period ? <MixChart mix={x.generationMix} period={x.period} /> : null}<TrendChart trend={x.trend} /></div>
      <h2 className="tt-section">Efficiency, emissions and other indicators</h2>
      <MetricGrid label="Other indicators">
        {derived('emissions_intensity')}{derived('diesel_fuel_rate')}{tile('diesel_generation_co2', 'CO₂ from diesel generation (estimate)')}{tile('re_supply_share', 'Renewable share of supply')}
        {tile('fossil_generation_share', 'Fossil-fuel share of generation')}{tile('storage_capacity', 'Battery storage')}{tile('ev_stock', 'Electric vehicles')}
      </MetricGrid>
      <div className="tt-split"><Targets client={client} code={code} /><Projects client={client} code={code} /></div>
      <Card title="Reporting status" subtitle="The latest published release of each kind of data.">
        <DataTable rows={status} rowKey={(r) => r.kind} caption={`Published data of ${name}`} columns={[
          { id: 'k', header: 'Data', cell: (r) => DATASET_NAME[r.kind] ?? r.kind }, { id: 'p', header: 'Latest published period', cell: (r) => r.latestPublishedPeriod ?? <span className="sub">Nothing published</span> },
          { id: 'v', header: 'Version', cell: (r) => r.version ?? '—' }, { id: 's', header: 'Source', cell: (r) => (r.synthetic == null ? '—' : r.synthetic ? <Badge tone="warn">SYNTHETIC</Badge> : 'submitted') }]} />
        {x.datasetsUsed?.length ? (
          <details className="tt-more"><summary>Sources and identifiers used for {x.period}</summary>
            <div className="sub">Datasets used: {x.datasetsUsed.map((u: any) => `${u.kind} ${u.period} v${u.version}`).join(' · ')} · method register {x.dataBasis?.methodRegister}</div>
          </details>) : null}
      </Card>
    </>
  );
}

/** Declared targets with the indicator that measures them. Tropos calculates the distance; it never declares a target met. */
function Targets({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/ndc`), [code]);
  const measured = ((d.data?.targets ?? []) as any[]).filter((t) => t.progress?.assessed && t.target);
  const other = ((d.data?.targets ?? []) as any[]).length - measured.length;
  return (
    <Card title="Progress towards declared targets" subtitle={d.data?.targets?.[0]?.ndcVersion ?? 'Targets as declared by the country'} actions={<a href={`#/ndc/${code}`}>NDC tracker</a>}>
      {!d.data ? <Pending s={d} what="the targets" /> : measured.length === 0 ? <EmptyState title="No target can be measured yet">{other ? `${other} declared target${other === 1 ? '' : 's'} without a comparable indicator.` : 'No targets are published.'}</EmptyState> : (
        <>
          <ul className="tt-targets">{measured.map((t) => { const p = t.progress; const share = p.progressPct; return (
            <li key={t.code}><div className="tt-between"><b>{t.description}</b><span className="mono">{t.target.value.toLocaleString('en-GB')} {t.target.unit} by {t.targetYear}</span></div>
              {share != null ? <div className="tt-progress" role="img" aria-label={`${share} % of the way from the baseline to the target`}><span style={{ width: `${Math.max(0, Math.min(100, share))}%` }} /></div> : null}
              <div className="sub">{n(p.value)} {p.unit} in {p.period}{t.baselineValue != null ? `, from ${n(t.baselineValue)} ${t.target.unit} in ${t.baselineYear}` : ''}{share != null ? `: ${n(share)} % of the way` : ''}. {t.conditionality === 'conditional' ? 'Conditional on support. ' : ''}Declared status: {String(t.implementationStatus).replace(/_/g, ' ')}.</div></li>); })}</ul>
          <p className="tt-foot">Calculated from published data. Tropos never declares a target met.{other ? ` ${other} other target${other === 1 ? ' needs' : 's need'} data that is not tracked here.` : ''}</p>
        </>)}
    </Card>
  );
}

function Projects({ client, code }: { client: Client; code: string }) {
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/register`), [code]);
  const t = d.data?.totals; const count = (g: string) => ((d.data?.projects ?? []) as any[]).filter((p) => p.stageGroup === g).length;
  const mw = (v: number | null | undefined) => (v == null ? null : fmt(v, 1));
  return (
    <Card title="Renewable energy projects" subtitle="Installed and planned capacity are never added together." actions={<a href={`#/register/${code}`}>Project register</a>}>
      {!d.data ? <Pending s={d} what="the project register" /> : !d.data.projects?.length ? <EmptyState title="No projects are published" /> : (
        <MetricGrid label="Projects">
          <MetricCard label="In operation" value={mw(t.commissioned.acMw)} unit="MW AC" note={`${count('installed')} registered project${count('installed') === 1 ? '' : 's'}${t.commissioned.storageMw != null ? `, with ${fmt(t.commissioned.storageMw, 1)} MW of battery storage` : ''}${t.commissioned.withoutAcMw ? `; ${t.commissioned.withoutAcMw} without a stated capacity` : ''}. Rooftop systems may not be registered.`} />
          <MetricCard label="Planned or being built" value={mw(t.pipeline.acMw)} unit="MW AC" note={`${count('pipeline')} project${count('pipeline') === 1 ? '' : 's'}${t.pipeline.withoutAcMw ? `; ${t.pipeline.withoutAcMw} without a stated capacity` : ''}. Not capacity until it operates.`} />
        </MetricGrid>)}
    </Card>
  );
}

/** The published periods, with the one that is shown now even if it is a gap. */
const choicesWith = (all: string[], shown?: string | null) => [...new Set([...all, ...(shown ? [shown] : [])])].sort();

export const BASIS: Record<string, string> = { annual_dataset: 'Complete year (annual dataset)', derived_12_months: 'Complete year (twelve monthly datasets)', year_to_date: 'Year to date', annual_other: 'Annual data other than generation (no generation published: not a complete year)', months_incomplete: 'Twelve months published, but incomplete for some systems (not a complete year)', none: 'No data' };
export function Analytics({ client, code }: { client: Client; code: string }) {
  const [g, setG] = useState<'monthly' | 'annual'>('monthly');
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [sys, setSys] = useState('');
  const qs = new URLSearchParams({ granularity: g, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(sys ? { systems: sys } : {}), bySystem: '1' }).toString();
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/series?${qs}`), [code, qs]);
  const x = d.data;
  const v = (p: any, k: string) => p.indicators?.[k] ?? null;
  const val = (p: any, k: string, field: 'value' | 'numerator' | 'denominator' = 'value') => { const i = v(p, k); return i && i.status === 'calculated' ? i[field] : null; };
  const why = (p: any, k: string) => (!p.hasData && p.hasData !== undefined ? p.reason : v(p, k)?.reason ?? (v(p, k)?.status === 'partial' ? 'partial coverage' : null));
  const pts = (x?.points ?? []) as any[];
  const label = (p: any) => (p.basis === 'year_to_date' ? `${p.period} (to ${p.through?.slice(5)})` : p.period);
  const months = (x?.availableMonths ?? []) as string[];
  const [periods, setPeriods] = useState<string[]>([]); // kept while the next range loads, so the choice stays usable
  useEffect(() => { if (x) setPeriods((x.granularity === 'monthly' ? x.availableMonths : x.availableYears) ?? []); }, [x]);
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div><h2>Monthly and annual analytics</h2><div className="sub">Published data only. Gaps are months without data or with incomplete coverage — never zero, never interpolated. Capacity and storage are end-of-period levels.</div></div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <Field label="View">{(f) => <Select id={f.id} value={g} onChange={(e) => { setG(e.target.value as 'monthly' | 'annual'); setFrom(''); setTo(''); }}><option value="monthly">Monthly</option><option value="annual">Annual</option></Select>}</Field>
            {/* Only published periods can be chosen. A start after the end, or the reverse, lets the other end follow. */}
            <Field label="From">{(f) => <Select id={f.id} value={x?.from ?? ''} onChange={(e) => { setFrom(e.target.value); if (to && to < e.target.value) setTo(''); }} disabled={!periods.length}>{choicesWith(periods, x?.from).map((v) => <option key={v} value={v}>{v}</option>)}</Select>}</Field>
            <Field label="To">{(f) => <Select id={f.id} value={x?.to ?? ''} onChange={(e) => { setTo(e.target.value); if (from && from > e.target.value) setFrom(''); }} disabled={!periods.length}>{choicesWith(periods, x?.to).map((v) => <option key={v} value={v}>{v}</option>)}</Select>}</Field>
            <Field label="Boundary">{(f) => <Select id={f.id} value={sys} onChange={(e) => setSys(e.target.value)}><option value="">National (all systems)</option>{(x?.systems ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
          </div>
        </div>
        {x ? <div className="sub" style={{ marginTop: 6 }}>{x.from ? `${x.from} to ${x.to} · ` : ''}{months.length === 1 ? '1 month' : `${months.length} months`} published · {x.rules.join(' ')}</div> : null}
        {x ? <Basis b={x.dataBasis} /> : null}
      </section>
      {d.error || !x ? <Pending s={d} what="analytics" /> : pts.length === 0 ? <Card><EmptyState title={g === 'monthly' && !months.length ? 'No monthly data is published' : 'No published data in this range'} action={g === 'monthly' && !months.length ? <Button onClick={() => setG('annual')}>Show annual figures</Button> : undefined}>
        {g === 'monthly' && !months.length ? 'This country publishes annual datasets only.' : null}</EmptyState></Card> : (
        <>
          <SeriesChart id="an-share" title="Renewable share of generation" sub="% of net generation (re_generation_share@2.0). Battery discharge and imports excluded." unit="%" dp={1}
            points={pts.map((p) => ({ period: label(p), value: val(p, 're_generation_share'), note: why(p, 're_generation_share') }))} />
          <SeriesChart id="an-mix" title="Generation by source" sub="MWh. Renewable and fossil stacked; technology detail in the table view of the country dashboard." unit="MWh"
            legend={[{ color: 'var(--renewable)', label: 'Renewable' }, { color: 'var(--fossil)', label: 'Fossil fuel' }]}
            points={pts.map((p) => { const re = val(p, 're_generation_share', 'numerator'), all = val(p, 're_generation_share', 'denominator');
              return { period: label(p), value: all, note: why(p, 're_generation_share'), segments: all == null ? undefined : [{ value: re, color: 'var(--renewable)', label: 'Renewable' }, { value: all - re, color: 'var(--fossil)', label: 'Fossil fuel' }] }; })} />
          <SeriesChart id="an-supply" title="Electricity supplied" sub="MWh: generation + imports − exports (electricity_supplied@1.0). Not measured customer demand." unit="MWh"
            points={pts.map((p) => ({ period: label(p), value: val(p, 'electricity_supplied'), note: why(p, 'electricity_supplied') }))} />
          <SeriesChart id="an-cap" title="Installed generating capacity (level at period end)" sub="MW AC, operational. A stock: reported at quarter ends here; months without a reported level are gaps (never carried forward)." unit="MW" dp={1}
            legend={[{ color: 'var(--renewable)', label: 'Renewable' }, { color: 'var(--fossil)', label: 'Fossil fuel' }]}
            points={pts.map((p) => { const re = val(p, 're_capacity_share', 'numerator'), all = val(p, 're_capacity_share', 'denominator');
              return { period: label(p), value: all, note: why(p, 're_capacity_share'), segments: all == null ? undefined : [{ value: re, color: 'var(--renewable)', label: 'Renewable' }, { value: all - re, color: 'var(--fossil)', label: 'Fossil fuel' }] }; })} />
          <SeriesChart id="an-storage" title="Battery storage (level at period end)" sub="MW (energy in MWh in the table note). Not generation capacity." unit="MW" dp={1}
            points={pts.map((p) => { const i = v(p, 'storage_capacity'); return { period: label(p), value: i?.status === 'calculated' ? i.value : null, note: i?.status === 'calculated' ? (i.secondary?.value != null ? `${i.secondary.value} MWh` : null) : why(p, 'storage_capacity') }; })} />
          <SeriesChart id="an-co2" title="CO₂ from diesel generation (estimate)" sub="t CO₂ = litres × diesel_ipcc2006_v1 (factor UNVERIFIED). Diesel generation only — not total power-sector or economy-wide emissions." unit="t CO₂"
            points={pts.map((p) => ({ period: label(p), value: val(p, 'diesel_generation_co2'), note: why(p, 'diesel_generation_co2') }))} />
          {x.granularity === 'monthly' ? (
            <section className="card"><h2>Year-on-year and by electricity system</h2>
              <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Month</th><th className="num">Renewable share</th><th className="num">Same month, previous year</th><th className="num">Change (points)</th>{(x.systems as any[]).map((s) => <th key={s.id} className="num">{s.name}</th>)}</tr></thead>
                <tbody>{pts.map((p) => { const a = val(p, 're_generation_share'), b = p.previousYear?.reGenerationShare ?? null;
                  return <tr key={p.period}><td>{p.period}</td><td className="num">{fmt(a, 1)}</td><td className="num">{fmt(b, 1)}</td><td className="num">{a != null && b != null ? fmt(Math.round((a - b) * 10) / 10, 1) : '—'}</td>
                    {(x.systems as any[]).map((s) => <td key={s.id} className="num">{p.bySystem?.[s.id]?.value == null ? <span title={p.bySystem?.[s.id]?.reason ?? 'no data'}>—</span> : fmt(p.bySystem[s.id].value, 1)}</td>)}</tr>; })}</tbody></table></div>
              <p className="sub">"—" means no data or incomplete coverage for that month (hover for the reason). Changes are shown only when both months are complete.</p>
            </section>
          ) : (
            <section className="card"><h2>Annual and year-to-date</h2>
              <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Year</th><th>Basis</th><th className="num">Renewable share</th><th className="num">Supply share</th><th className="num">Supplied (MWh)</th><th className="num">Capacity share</th><th>Comparable period, previous year</th></tr></thead>
                <tbody>{pts.map((p) => <tr key={p.period}><td>{p.period}</td><td>{BASIS[p.basis] ?? p.basis}{p.basis === 'year_to_date' ? ` (January–${p.through?.slice(5)})` : ''}{p.notes?.[0] && p.basis === 'year_to_date' ? <div className="sub">{p.notes[0]}</div> : null}</td>
                  <td className="num">{fmt(val(p, 're_generation_share'), 1)}</td><td className="num">{fmt(val(p, 're_supply_share'), 1)}</td><td className="num">{fmt(val(p, 'electricity_supplied'))}</td><td className="num">{fmt(val(p, 're_capacity_share'), 1)}</td>
                  <td>{p.ytdComparison ? <>{p.ytdComparison.period}: {fmt(p.ytdComparison.indicators.re_generation_share?.status === 'calculated' ? p.ytdComparison.indicators.re_generation_share.value : null, 1)} %</> : '—'}</td></tr>)}</tbody></table></div>
              <p className="sub">A year-to-date figure is never a full year; it is compared only with the same months of the previous year.</p>
            </section>
          )}
        </>
      )}
    </>
  );
}

// C.9.4.7: the jurisdiction's reporting convention (calendar year by default) and fiscal-year views derived from
// published monthly data. Tropos never chooses a convention: only a publisher records the institution's own decision.
