// C.9.6.1 (package E): country dashboard and monthly analytics, moved unchanged out of TransitionApp.tsx.
import { useEffect, useRef, useState } from 'react';
import { MixChart, TrendChart } from './charts';
import { fmt, SeriesChart } from './analytics';
import { PERIOD_RE, periodChoices } from './state';
import { n, useLoad, Pending, type Client, Status, Coverage, MethodLink, Basis } from './ui';

export function Dashboard({ client, code }: { client: Client; code: string }) {
  // A link may name a period (#/dashboard/GD?period=2023); otherwise the latest published period.
  const linked = new URLSearchParams(location.hash.split('?')[1] ?? '').get('period');
  const [period, setPeriod] = useState<string>(linked && PERIOD_RE.test(linked) ? linked : '');
  const [choices, setChoices] = useState<{ value: string; label: string }[]>([]);
  const shownCode = useRef(code);
  useEffect(() => { // a period chosen for one country is not carried to another
    if (shownCode.current !== code) { shownCode.current = code; setPeriod(''); setChoices([]); }
  }, [code]);
  const d = useLoad<any>(() => client.request('GET', `/v1/transition/jurisdictions/${code}/dashboard${period ? `?period=${period}` : ''}`), [code, period]);
  useEffect(() => { if (d.data?.periods) setChoices(periodChoices(d.data.periods)); }, [d.data]);
  // The selector stays usable while a period loads; figures for the previous selection are never shown meanwhile.
  const selector = (
    <label>Period<select value={period || d.data?.period || ''} onChange={(e) => setPeriod(e.target.value)} disabled={!choices.length}>
      {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>);
  if (d.error) return <div className="card"><div className="row" style={{ justifyContent: 'flex-end' }}>{selector}</div><Pending s={d} what="the dashboard" /></div>;
  if (!d.data) return <div className="card"><div className="row" style={{ justifyContent: 'space-between' }}><p className="sub" role="status">Loading {code}{period ? ` · ${period}` : ''}…</p>{selector}</div></div>;
  const x = d.data;
  const tile = (k: string, label: string) => {
    const i = x.indicators.find((v: any) => v.indicator === k);
    if (!i) return null;
    return (
      <div key={k} className="card tile">
        <div className="l">{label}</div>
        <div className="v">{i.value == null ? '—' : `${i.status === 'partial' ? '≥ ' : ''}${i.value.toLocaleString('en-GB')}${i.unit === '%' ? ' %' : ` ${i.unit}`}`}{i.secondary?.value != null ? <span className="sub"> / {i.secondary.value} {i.secondary.unit}</span> : null}</div>
        <div className="row" style={{ gap: 6 }}><Status s={i.inputStatus} /><Coverage c={i.coverage?.level} /><MethodLink m={i.method} /></div>
        <div className="sub" style={{ marginTop: 6 }}>{i.reason ? `${i.status === 'partial' ? 'Partial' : 'Unavailable'}: ${i.reason}` : i.denominator != null ? `${n(i.numerator)} of ${n(i.denominator)}` : i.notes[0] ?? ''}</div>
        {i.uncertainty?.quantified ? <div className="sub">Range {i.uncertainty.lower}–{i.uncertainty.upper}{i.unit === '%' ? ' %' : ` ${i.unit}`} (stated uncertainty{i.uncertainty.confidence ? `, ${i.uncertainty.confidence} confidence` : ''})</div>
          : i.value != null ? <div className="sub">Uncertainty not quantified</div> : null}
        {i.approval ? <div className="sub">{i.approval.status === 'approved' ? `Approved here: ${i.approval.institution} (${i.approval.reference})${i.approval.synthetic ? ' — SYNTHETIC' : ''}` : 'Definition not approved in this jurisdiction'}</div> : null}
        {i.factor ? <div className="sub">Factor {i.factor.id} ({i.factor.status})</div> : null}
      </div>
    );
  };
  // C.9.6.3 (E3): an executive reading order. A one-sentence summary built only from published indicator values (never
  // inferred), three headline indicators, the rest secondary; raw dataset identifiers move to an expandable section.
  const ind = (k: string) => x.indicators.find((v: any) => v.indicator === k && v.value != null);
  const pct = (k: string) => { const i = ind(k); return i ? `${i.status === 'partial' ? 'at least ' : ''}${i.value.toLocaleString('en-GB')} %` : null; };
  const re = pct('re_generation_share'); const sup = ind('electricity_supplied'); const co2 = ind('power_sector_co2');
  const summary = x.period ? [
    re ? `Renewables generated ${re} of electricity` : 'The renewable generation share is not available for this period',
    sup ? `${sup.value.toLocaleString('en-GB')} ${sup.unit} was supplied` : null,
    co2 ? `power-sector CO₂ is estimated at ${co2.value.toLocaleString('en-GB')} ${co2.unit}` : null,
  ].filter(Boolean).join('; ') + '.' : null;
  const published = (x.reportingStatus ?? []).filter((r: any) => r.latestPublishedPeriod).length;
  const synthetic = (x.reportingStatus ?? []).some((r: any) => r.synthetic);
  const qs = x.period ? `?period=${encodeURIComponent(x.period)}` : '';
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2>National energy dashboard · {x.period ?? 'no published period'}{x.granularity === 'monthly' ? ' (month)' : ''}</h2><div className="sub">Systems: {x.systems.map((s: any) => s.name).join(', ')}. Published data only.</div></div>
          {selector}
        </div>
        {summary ? <p style={{ fontSize: 16, margin: '10px 0 6px' }}>{summary}{synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</p> : null}
        <div className="sub">Reporting coverage: {published} of {(x.reportingStatus ?? []).length} datasets published{x.dataBasis?.label ? ` · ${x.dataBasis.label}` : ''}.
          {' '}<a href={`#/analytics/${code}${qs}`}>Monthly analytics</a> · <a href={`#/quality/${code}`}>Data quality</a> · <a href={`#/methodology/${code}`}>Methodology</a></div>
        <Basis b={x.dataBasis} />
        {x.periodNotes?.length ? <ul className="sub">{x.periodNotes.map((t: string) => <li key={t}>{t}</li>)}</ul> : null}
      </section>
      <div className="grid" role="group" aria-label="Headline indicators" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,280px),1fr))' }}>
        {tile('re_generation_share', 'Renewable generation share')}{tile('electricity_supplied', 'Electricity supplied')}{tile('power_sector_co2', 'Power-sector CO₂ (estimate)')}
      </div>
      {x.period ? <MixChart mix={x.generationMix} period={x.period} /> : null}
      <TrendChart trend={x.trend} />
      <h2 style={{ margin: '18px 0 8px', fontSize: 15 }}>More indicators</h2>
      <div className="grid" role="group" aria-label="Other indicators">
        {tile('re_supply_share', 'Renewable share of supply')}{tile('re_capacity_share', 'Renewable capacity share')}{tile('fossil_generation_share', 'Fossil-fuel share of generation')}
        {tile('storage_capacity', 'Battery storage')}{tile('diesel_generation_co2', 'CO₂ from diesel generation (estimate)')}{tile('ev_stock', 'Electric vehicles')}
      </div>
      <section className="card"><h2>Reporting status</h2>
        <div className="table-scroll" tabIndex={0}><table><thead><tr><th>Dataset</th><th>Latest published period</th><th>Version</th><th>Data</th></tr></thead>
          <tbody>{x.reportingStatus.map((r: any) => <tr key={r.kind}><td>{r.kind}</td><td>{r.latestPublishedPeriod ?? '—'}</td><td>{r.version ?? '—'}</td><td>{r.synthetic == null ? '—' : r.synthetic ? <span className="pill warn">SYNTHETIC</span> : 'submitted'}</td></tr>)}</tbody></table></div>
        {x.datasetsUsed?.length ? (
          <details style={{ marginTop: 10 }}><summary>Sources and identifiers used for {x.period}</summary>
            <div className="sub" style={{ marginTop: 6 }}>Datasets used: {x.datasetsUsed.map((u: any) => `${u.kind} ${u.period} v${u.version}`).join(' · ')} · method register {x.dataBasis?.methodRegister}</div>
          </details>) : null}
      </section>
    </>
  );
}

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
  return (
    <>
      <section className="card">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div><h2>Monthly and annual analytics</h2><div className="sub">Published data only. Gaps are months without data or with incomplete coverage — never zero, never interpolated. Capacity and storage are end-of-period levels.</div></div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <label>View<select value={g} onChange={(e) => { setG(e.target.value as 'monthly' | 'annual'); setFrom(''); setTo(''); }}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>
            <label>From<input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={g === 'monthly' ? 'YYYY-MM' : 'YYYY'} size={8} aria-invalid={!!from && !(g === 'monthly' ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/).test(from)} /></label>
            <label>To<input value={to} onChange={(e) => setTo(e.target.value)} placeholder={g === 'monthly' ? 'YYYY-MM' : 'YYYY'} size={8} aria-invalid={!!to && !(g === 'monthly' ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/).test(to)} /></label>
            <label>Boundary<select value={sys} onChange={(e) => setSys(e.target.value)}><option value="">National (all systems)</option>{(x?.systems ?? []).map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </div>
        </div>
        {x ? <div className="sub" style={{ marginTop: 6 }}>{x.granularity === 'monthly' ? `${x.from} to ${x.to}` : `${x.from ?? '—'} to ${x.to ?? '—'}`} · {months.length} published month(s) available · {x.rules.join(' ')}</div> : null}
        {x ? <Basis b={x.dataBasis} /> : null}
      </section>
      {d.error || !x ? <Pending s={d} what="analytics" /> : pts.length === 0 ? <p className="sub">No published data in this range.</p> : (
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
