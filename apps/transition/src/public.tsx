// C.9.6.1 (package E): regional comparison and public-data views, moved unchanged out of TransitionApp.tsx.
import { useMemo, useState } from 'react';
import { SeriesChart } from './analytics';
import { PERIOD_RE } from './state';
import { API, n, useLoad, COMPARABILITY_TEXT, ASSESSMENT_LABEL, INDICATOR_LABEL, Pending, type Client, Status, Coverage, Basis } from './ui';

export function Regional({ client }: { client: Client }) {
  const [period, setPeriod] = useState('2025');
  const valid = PERIOD_RE.test(period);
  const r = useLoad<any>(valid ? () => client.request('GET', `/v1/transition/regional?period=${period}`) : null, [period]);
  const v = (x: any) => (x.value == null ? <span className="sub">— {x.reason ?? ''}</span> : <>{x.value.toLocaleString('en-GB')} {x.unit} <Status s={x.inputStatus} /> <Coverage c={x.coverage} /></>);
  return (
    <section className="card"><h2>CARICOM regional comparison</h2>
      <div className="row" style={{ alignItems: 'flex-end' }}><label>Period (YYYY or YYYY-MM)<input value={period} onChange={(e) => setPeriod(e.target.value)} size={8} aria-invalid={!valid} /></label></div>
      {!valid ? <p className="sub" role="alert">Enter a year (2025) or a month (2025-06).</p> : r.data ? (
        <>
          <p className="sub">{r.data.note}</p><Basis b={r.data.dataBasis} />
          {!r.data.harmonised ? <p className="sub" role="note">Not harmonised: datasets were submitted under different methodology registers ({r.data.methodologyVersions.join(', ')}).</p> : null}
          {r.data.compatibility ? <div role="note" aria-label="Comparability" className="sub" style={{ marginTop: 8 }}><strong>{COMPARABILITY_TEXT[r.data.compatibility.assessment as string] ?? (r.data.compatibility.comparable ? 'Comparable.' : 'Compare with care:')}</strong>
            {r.data.compatibility.indicators ? <ul>{Object.entries(r.data.compatibility.indicators as Record<string, any>).map(([k, a]) => (
              <li key={k}>{INDICATOR_LABEL[k] ?? k}: {ASSESSMENT_LABEL[a.assessment as string] ?? a.assessment} ({a.usable} countr{a.usable === 1 ? 'y' : 'ies'} with usable data){[...a.reasons, ...a.caveats].length ? ` — ${[...a.reasons, ...a.caveats].join(' ')}` : ''}</li>))}</ul>
              : r.data.compatibility.issues.length ? <ul>{r.data.compatibility.issues.map((t: string) => <li key={t}>{t}</li>)}</ul> : null} {r.data.compatibility.boundaryNote}</div> : null}
          <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Jurisdiction</th><th>Renewable generation share</th><th>Renewable capacity share</th><th>Fossil-fuel share of generation</th><th>Electric vehicles</th><th>Boundary and period</th></tr></thead>
            <tbody>{r.data.jurisdictions.map((j: any) => j.included
              ? <tr key={j.jurisdiction}><td>{j.name}{j.synthetic ? <> <span className="pill warn">SYNTHETIC</span></> : null}</td><td>{v(j.reGenerationShare)}</td><td>{v(j.reCapacityShare)}</td><td>{v(j.fossilGenerationShare)}</td><td>{v(j.evStock)}</td><td className="sub">{j.compatibility ? <>{j.compatibility.boundary.join(', ')} · {j.compatibility.periodBasis} · generation share v{j.compatibility.methods.re_generation_share ?? '—'}</> : '—'}</td></tr>
              : <tr key={j.jurisdiction}><td>{j.name}</td><td colSpan={5} className="sub">{j.reason}</td></tr>)}</tbody></table></div>
        </>
      ) : <Pending s={r} what="this report" />}
    </section>
  );
}

// ── Public data (Phase 6.7) ─────────────────────────────────────────────────────────────────────────────────────
// National reference statistics from licensed public sources (World Bank WDI first). Kept visually and in the data
// apart from the datasets submitted through Tropos: these are the publisher's figures, not Tropos measurements, not
// verified by Tropos, and never government-approved Tropos data. Shown only when the indicator's licence allows
// display (enforced in Core); exports and rankings only where the licence allows them (uses.export / uses.derive).
export type PublicObs = { period: string; value: number | null; provenance: string; datasetVersion: string; retrievedAt: string; originalRef: string; superseded: boolean };
export type Uses = { display: boolean; api: boolean; export: boolean; derive: boolean };
export type PublicInd = { source: string; code: string; name: string; unit: string; decimals: number | null; definition: string | null; limitations: string | null; provider: string | null; originalUrl: string | null; metadataRef: string | null; licence: { status: string; name: string | null; url: string | null; evidence: string | null }; uses: Uses; attribution: string; exportable: boolean; observations: PublicObs[] };
export type PublicMembership = { organisation: string; classification: string; effectiveDate: string | null; evidence: string; sourceUrl: string; verifiedOn: string | null };
export type PublicTerr = { iso2: string; name: string; politicalStatus: string; administeringState: string | null; wbCode: string | null; caricom: string | null; oecs: string | null; unfcccParty: boolean; climateReporting: string; membershipSource: string; memberships: PublicMembership[] };
export type MembershipCounts = { reported: { caricomFull: number; caricomAssociate: number; oecsProtocol: number; oecsAssociate: number; reportedOn: string }; registry: { caricomFull: number; caricomAssociate: number; oecsProtocol: number; oecsAssociate: number } };
export type PublicRestricted = { code: string; name: string; provider: string | null; publisher: string; dataset: string; originalUrl: string | null; reason: string };
export type PublicSrc = { id: string; publisher: string; datasetName: string; originalUrl: string; licence: { status: string; name: string | null }; verification: string; lastIngestedAt: string | null; qualityLimitations: string | null; integration: string };
export type PublicDoc = { id: string; territory: string; kind: string; title: string; publisher: string; documentDate: string | null; registeredOn: string | null; version: string | null; url: string; extraction: string; verified: boolean; note: string };
export type SourcesRes = { data: PublicSrc[]; territories: PublicTerr[]; membershipVerified: boolean; membershipCounts?: MembershipCounts; knownGaps?: string[]; documents: PublicDoc[] };

export const fmtPub = (v: number | null | undefined, i: { unit: string; decimals: number | null }) => {
  if (v == null) return '—';
  if (i.unit === 'USD' && Math.abs(v) >= 1e6) return `US$${(v / 1e9).toLocaleString('en-GB', { maximumFractionDigits: 2 })} bn`;
  // Small percentages keep two decimals (1.97 %, not "2 %"): rounding would hide real differences between islands.
  const dp = i.unit === '%' && Math.abs(v) < 10 ? 2 : i.decimals ?? 1;
  return `${v.toLocaleString('en-GB', { maximumFractionDigits: dp })}${i.unit === '%' ? ' %' : ''}`;
};
export const unitLabel = (u: string) => (u === 'USD' ? 'US$' : u);
export const latestOf = (o: PublicObs[]) => [...o].reverse().find((x) => !x.superseded && x.value != null) ?? null;
export const PUB_VIEWS = [['profile', 'Country profile'], ['compare', 'Compare countries'], ['quality', 'Data quality'], ['sources', 'Sources and documents']] as const;

export function PublicData({ client, code, bearer }: { client: Client; code: string; bearer: () => Promise<string | null> }) {
  const [view, setView] = useState<(typeof PUB_VIEWS)[number][0]>('profile');
  const src = useLoad(() => client.request<SourcesRes>('GET', '/v1/public-data/sources'), [client]);
  return (
    <>
      <div className="card" role="note" aria-label="About public data">
        <b>Public reference statistics.</b> <span className="sub">Figures published by the source named on each item. They describe the country, not Tropos-connected assets or datasets submitted through Tropos; they are not verified by Tropos and are not government-approved Tropos data. Each figure shows its own year: a historical value is not a current one. A year without a published value shows "—", never zero.</span>
      </div>
      <div className="row" role="group" aria-label="Public data views">{PUB_VIEWS.map(([k, l]) => <button key={k} aria-pressed={view === k} className={view === k ? 'primary' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'profile' ? <PublicProfile client={client} code={code} bearer={bearer} terr={src.data?.territories.find((t) => t.iso2 === code)} /> : null}
      {view === 'compare' ? <PublicCompare client={client} code={code} sources={src} /> : null}
      {view === 'quality' ? <PublicQuality client={client} /> : null}
      {view === 'sources' ? <PublicSources s={src} /> : null}
    </>
  );
}

/** Indicators held for internal licence review: named and linked, never shown with values (Phase 6.7.3). */
export function PublicReferenceOnly({ items }: { items: PublicRestricted[] }) {
  if (!items.length) return null;
  return (
    <section className="card" aria-labelledby="pub-ref-h">
      <h2 id="pub-ref-h">Reference only: values not shown</h2>
      <p className="sub">Tropos holds these indicators for internal licence review. Commercial display has not been confirmed by the data owner, so their values are not shown, served or exported. Follow the link to read them at the source.</p>
      <ul>{items.map((i) => <li key={i.code}><b>{i.name}</b> <span className="mono sub">{i.code}</span> · {i.publisher}, {i.dataset}{i.provider ? <> · original data: {i.provider.split(';')[0]!.replace(/,\s*uri:.*$/, '')}</> : null}{i.originalUrl ? <> · <a href={i.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a></> : null}</li>)}</ul>
    </section>
  );
}

export function PublicProfile({ client, code, bearer, terr }: { client: Client; code: string; bearer: () => Promise<string | null>; terr?: PublicTerr }) {
  const d = useLoad(() => client.request<{ territory: string; note: string; indicators: PublicInd[]; restricted?: PublicRestricted[] }>('GET', `/v1/public-data/profile?territory=${encodeURIComponent(code)}`), [client, code]);
  const years = useMemo(() => [...new Set((d.data?.indicators ?? []).flatMap((i) => i.observations.map((o) => o.period)))].sort(), [d.data]);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const f = from || years[Math.max(0, years.length - 15)] || ''; const t = to || years[years.length - 1] || '';
  const download = async () => {
    const tok = await bearer();
    const r = await fetch(`${API}/v1/public-data/observations.csv?territory=${encodeURIComponent(code)}`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} });
    if (!r.ok) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = `tropos-public-${code}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  if (d.error || !d.data) return <section className="card"><h2>Public reference data · {code}</h2><Pending s={d} what="public data" /></section>;
  const inds = d.data.indicators;
  const restricted = d.data.restricted ?? [];
  if (!inds.length) return <><section className="card" aria-labelledby="pub-h"><h2 id="pub-h">Public reference data · {code}</h2><p className="sub">No public indicator is cleared for display for {code} yet. Sources stay hidden until their licence allows it (see Sources and documents).</p></section><PublicReferenceOnly items={restricted} /></>;
  const by = (c: string) => inds.find((i) => i.code === c);
  const TILES = ['SP.POP.TOTL', 'NY.GDP.MKTP.CD', 'EG.ELC.ACCS.ZS', 'EG.ELC.RNEW.ZS', 'EG.FEC.RNEW.ZS', 'EG.USE.ELEC.KH.PC'];
  const gaps = inds.filter((i) => !latestOf(i.observations));
  // "Historical, not current": more than two years older than the newest year with a value anywhere in this profile
  // (no wall-clock dependence). Grenada: the 2021 renewable share and 2022 final-energy share are historical.
  const newest = Math.max(...inds.map((i) => Number(latestOf(i.observations)?.period ?? 0)));
  return (
    <>
      <section className="card" aria-labelledby="pub-h">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div><h2 id="pub-h">Public reference data · {terr?.name ?? code}</h2>
            <p className="sub">{terr ? `${terr.caricom ? `CARICOM ${terr.caricom === 'full' ? 'Member State' : 'associate member'}` : 'Not a CARICOM member'}${terr.oecs ? ` · OECS ${terr.oecs === 'full' ? 'Protocol Member' : 'associate member'}` : ''}${terr.unfcccParty ? ' · UNFCCC Party (own NDC)' : ' · climate reporting via administering state'}${terr.memberships?.some((m) => !m.verifiedOn) ? ' · membership not yet verified' : ''}` : ''}</p></div>
          {inds.some((i) => i.uses.export) ? <button onClick={download}>Download CSV (exportable indicators, with attribution)</button> : null}
        </div>
        <div className="grid">{TILES.map((c) => {
          const i = by(c); if (!i) return null;
          const l = latestOf(i.observations);
          return (
            <div key={c} className="card" style={{ padding: 12 }}>
              <div className="sub">{i.name}</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{l ? fmtPub(l.value, i) : '—'}</div>
              <div className="sub">{l ? `${l.period} · publicly reported · ${newest - Number(l.period) > 2 ? 'historical, not current' : 'latest published'}` : 'Not published by the source for this country'}</div>
              {!i.uses.api ? <div className="sub" style={{ marginTop: 4 }}><span className="pill warn">DISPLAY ONLY</span> underlying data from the IEA; not exported</div> : null}
            </div>
          );
        })}</div>
      </section>
      <section className="card" aria-labelledby="pub-range-h">
        <h2 id="pub-range-h">Historical trends</h2>
        <div className="row">
          <label>From<select value={f} onChange={(e) => setFrom(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <label>To<select value={t} onChange={(e) => setTo(e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
          <span className="sub">Comparison period {f}–{t}. Hatched markers are years without a published value (not zero).</span>
        </div>
      </section>
      {inds.map((i) => (
        <SeriesChart key={i.code} id={`pub-${i.code}`} title={i.name} sub={`${i.attribution}`} unit={i.unit === 'USD' ? 'US$ million' : unitLabel(i.unit)} dp={i.unit === 'USD' ? 0 : i.unit === '%' ? 2 : i.decimals ?? 1}
          points={i.observations.filter((o) => !o.superseded && o.period >= f && o.period <= t).map((o) => ({ period: o.period, value: i.unit === 'USD' && o.value != null ? Math.round(o.value / 1e6) : o.value, note: o.value == null ? 'not published by the source' : null }))} />
      ))}
      <section className="card" aria-labelledby="pub-gaps-h">
        <h2 id="pub-gaps-h">Data gaps and limitations</h2>
        {gaps.length ? <p>{gaps.map((i) => i.name).join('; ')}: <b>no value published</b> for {terr?.name ?? code} in this dataset. Shown as "—", never zero.</p> : <p className="sub">Every displayed indicator has at least one published value.</p>}
        <p className="sub">Renewable electricity figures are shares of electricity <i>generated</i> in the year shown; they are not current renewable penetration, not capacity, and not progress against an economy-wide emissions target. GDP is in current US dollars (millions in the chart).</p>
        {inds.map((i) => (
          <details key={i.code}><summary>{i.name}</summary>
            <p className="sub">{i.definition ?? 'No definition in the source metadata.'}</p>
            {i.limitations ? <p className="sub">Limitations (from the source): {i.limitations}</p> : null}
            <p className="sub">{i.attribution} Licence evidence: {i.licence.evidence ?? '—'}. Permitted uses: display{i.uses.api ? ', API' : ''}{i.uses.export ? ', export' : ''}{i.uses.derive ? ', derived figures' : ''}.{i.originalUrl ? <> <a href={i.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a></> : null}</p>
          </details>
        ))}
      </section>
      <PublicReferenceOnly items={restricted} />
    </>
  );
}

export type CompareRow = { territory: string; name: string; wbCovered: boolean; status: 'value' | 'unavailable' | 'no_series'; value: number | null; latest: { period: string; value: number } | null; stale: boolean };
export type CompareRes = { indicator: PublicInd; year: string | null; rows: CompareRow[]; coverage: { selected: number; withValue: number; noSeries: number }; rankable: boolean; note: string; series?: Record<string, { period: string; value: number | null }[]> };

export function PublicCompare({ client, code, sources }: { client: Client; code: string; sources: { data?: SourcesRes } }) {
  const terrs = sources.data?.territories ?? [];
  const inds = (sources.data?.data.find((x) => x.id === 'worldbank.wdi') as unknown as { indicators?: { code: string; name: string; customerVisible: boolean }[] } | undefined)?.indicators?.filter((i) => i.customerVisible) ?? [];
  const [indicator, setIndicator] = useState('EG.ELC.ACCS.ZS');
  const [sel, setSel] = useState<string[]>(() => [code, 'BB', 'LC', 'VC', 'DM', 'AG', 'KN', 'MS'].filter((x, i, a) => a.indexOf(x) === i));
  const [year, setYear] = useState('');
  const [mode, setMode] = useState<'year' | 'trend'>('year');
  const d = useLoad(() => (sel.length ? client.request<CompareRes>('GET', `/v1/public-data/compare?indicator=${encodeURIComponent(indicator)}&territories=${sel.join(',')}${year ? `&year=${year}` : ''}&series=1`) : Promise.resolve(null)), [client, indicator, sel.join(','), year]);
  const r = d.data;
  const years = useMemo(() => [...new Set(Object.values(r?.series ?? {}).flat().map((p) => p.period))].sort(), [r]);
  const rows = r ? (r.rankable && mode === 'year' ? [...r.rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity)) : r.rows) : [];
  const max = Math.max(1e-9, ...rows.map((x) => x.value ?? 0));
  const exportCsv = () => {
    if (!r || !r.indicator.uses.export) return;
    const lines = [`# ${r.indicator.attribution}`, '# Same indicator and observation year for every territory. Empty value = not published (not zero). No regional average.',
      ['territory', 'name', 'indicator', 'year', 'value', 'status'].join(','), ...r.rows.map((x) => [x.territory, `"${x.name}"`, r.indicator.code, r.year ?? '', x.value ?? '', x.status].join(','))];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/csv' })); a.download = `tropos-compare-${r.indicator.code}-${r.year}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const toggle = (t: string) => setSel((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  return (
    <section className="card" aria-labelledby="cmp-h">
      <h2 id="cmp-h">Compare countries (public data)</h2>
      <p className="sub">One indicator, the same observation year, for each selected territory. No regional average is calculated: national percentages cannot be averaged without weights and full coverage.</p>
      <div className="row">
        <label>Indicator<select value={indicator} onChange={(e) => setIndicator(e.target.value)}>{inds.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select></label>
        <label>Year<select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Latest year with a value</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select></label>
        <div role="group" aria-label="View" className="row"><button aria-pressed={mode === 'year'} onClick={() => setMode('year')}>One year</button><button aria-pressed={mode === 'trend'} onClick={() => setMode('trend')}>Historical trend</button></div>
        {r?.indicator.uses.export ? <button onClick={exportCsv}>Export comparison (CSV)</button> : null}
      </div>
      <fieldset style={{ border: '1px solid var(--line)', borderRadius: 10, marginTop: 10 }}>
        <legend className="sub">Territories ({sel.length} selected)</legend>
        <div className="row" style={{ gap: 4 }}>{terrs.map((t) => (
          <label key={t.iso2} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, marginRight: 8 }}>
            <input type="checkbox" checked={sel.includes(t.iso2)} onChange={() => toggle(t.iso2)} />{t.name}{!t.wbCode ? <span className="sub"> (no World Bank series)</span> : null}
          </label>))}</div>
      </fieldset>
      {d.error ? <Pending s={d} what="the comparison" /> : !r ? <p className="sub">{sel.length ? 'Loading the comparison…' : 'Select at least one territory.'}</p> : (
        <>
          <p className="sub" role="status">{r.indicator.name}, {mode === 'year' ? `year ${r.year ?? '—'}` : 'all published years'}: {r.coverage.withValue} of {r.coverage.selected} selected territories have a value{mode === 'year' ? ` for ${r.year}` : ''}; {r.coverage.noSeries} {r.coverage.noSeries === 1 ? 'has' : 'have'} no series in this dataset. This is not complete CARICOM coverage. {r.rankable ? (mode === 'year' ? 'Sorted by value.' : '') : 'Not ranked: derived figures from this indicator are not cleared by its licence.'}</p>
          {mode === 'year' ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Comparison table"><table>
              <thead><tr><th scope="col">Territory</th><th scope="col">Value ({r.year})</th><th scope="col" style={{ width: '35%' }}><span className="sr-only">Bar</span></th><th scope="col">Latest published</th></tr></thead>
              <tbody>{rows.map((x) => (
                <tr key={x.territory}><td>{x.name}</td>
                  <td>{x.status === 'value' ? fmtPub(x.value, r.indicator) : x.status === 'no_series' ? <span className="sub">no series</span> : <span className="sub">— not published</span>}</td>
                  <td aria-hidden="true">{x.value != null ? <div style={{ height: 10, width: `${Math.max(2, (x.value / max) * 100)}%`, background: 'var(--accent)', borderRadius: 4 }} /> : <div className="gap-mark" style={{ height: 10, width: 24 }} />}</td>
                  <td className="sub">{x.latest ? `${fmtPub(x.latest.value, r.indicator)} (${x.latest.period})` : '—'}{x.stale ? <> <span className="pill warn">STALE</span></> : null}</td></tr>))}</tbody>
            </table></div>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Historical trend table"><table>
              <thead><tr><th scope="col">Year</th>{r.rows.map((x) => <th key={x.territory} scope="col">{x.name}</th>)}</tr></thead>
              <tbody>{years.map((y) => <tr key={y}><td>{y}</td>{r.rows.map((x) => { const p = r.series?.[x.territory]?.find((s) => s.period === y); return <td key={x.territory} className="num">{p ? fmtPub(p.value, r.indicator) : '—'}</td>; })}</tr>)}</tbody>
            </table></div>
          )}
          <p className="sub">{r.indicator.attribution} STALE: the territory's latest value is more than 3 years older than the newest value in the selection. {r.indicator.originalUrl ? <a href={r.indicator.originalUrl} target="_blank" rel="noopener noreferrer">Original source</a> : null}</p>
        </>
      )}
    </section>
  );
}

export type QualityRes = { sources: number; indicators: { code: string; name: string; licenceStatus: string; uses: Uses; provider: string | null }[]; cleared: number; uncleared: number; records: number; withValue: number; missing: number; territories: string[]; latestYear: string | null;
  admin: null | { revisions: number; latestRun: { finishedAt: string; status: string; seen: number } | null; runs: { id: number; source: string; mode: string; status: string; startedAt: string; finishedAt: string | null; seen: number; inserted: number; unchanged: number; revised: number; rejected: number; sha256: string | null; errors: string[] }[] } };

export function PublicQuality({ client }: { client: Client }) {
  const d = useLoad(() => client.request<QualityRes>('GET', '/v1/public-data/quality'), [client]);
  if (d.error || !d.data) return <section className="card"><h2>Public data quality</h2><Pending s={d} what="data quality" /></section>;
  const q = d.data;
  const tile = (label: string, v: string | number) => <div className="card" style={{ padding: 12 }}><div className="sub">{label}</div><div style={{ fontSize: 20, fontWeight: 700 }}>{v}</div></div>;
  return (
    <section className="card" aria-labelledby="pq-h">
      <h2 id="pq-h">Public data quality</h2>
      <div className="grid">{tile('Registered sources', q.sources)}{tile('Indicators cleared for display', `${q.cleared} of ${q.cleared + q.uncleared}`)}{tile('Records (current)', q.records.toLocaleString('en-GB'))}{tile('With a value', q.withValue.toLocaleString('en-GB'))}{tile('Not published (missing)', q.missing.toLocaleString('en-GB'))}{tile('Territories with data', q.territories.length)}{tile('Latest observation year', q.latestYear ?? '—')}</div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Indicator permissions"><table style={{ marginTop: 10 }}>
        <thead><tr><th scope="col">Indicator</th><th scope="col">Licence</th><th scope="col">Display</th><th scope="col">API</th><th scope="col">Export</th><th scope="col">Derived</th></tr></thead>
        <tbody>{q.indicators.map((i) => <tr key={i.code}><td>{i.name}<br /><span className="mono sub">{i.code}</span></td><td><span className={`pill ${i.licenceStatus === 'green' ? 'ok' : 'warn'}`}>{i.licenceStatus.toUpperCase()}</span></td>
          {(['display', 'api', 'export', 'derive'] as const).map((u) => <td key={u}>{i.uses[u] ? 'Yes' : 'No'}</td>)}</tr>)}</tbody>
      </table></div>
      {q.admin ? (
        <>
          <h3>Ingestion runs (platform administrators)</h3>
          <p className="sub">Latest successful import: {q.admin.latestRun ? `${q.admin.latestRun.finishedAt.slice(0, 16).replace('T', ' ')} (${q.admin.latestRun.seen} records)` : 'none'} · revised records: {q.admin.revisions}</p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Ingestion runs"><table>
            <thead><tr><th scope="col">Run</th><th scope="col">Status</th><th scope="col">Finished</th><th scope="col">Seen / new / unchanged / revised / rejected</th><th scope="col">Bundle SHA-256</th><th scope="col">Errors</th></tr></thead>
            <tbody>{q.admin.runs.map((x) => <tr key={x.id}><td>{x.id} · {x.mode}</td><td>{x.status}</td><td>{x.finishedAt ? x.finishedAt.slice(0, 16).replace('T', ' ') : '—'}</td><td className="mono">{x.seen} / {x.inserted} / {x.unchanged} / {x.revised} / {x.rejected}</td><td className="mono">{x.sha256 ? `${x.sha256.slice(0, 12)}…` : '—'}</td><td className="sub">{x.errors.length ? x.errors.slice(0, 3).join('; ') : 'none'}</td></tr>)}</tbody>
          </table></div>
        </>
      ) : <p className="sub">Ingestion run details are visible to platform administrators.</p>}
    </section>
  );
}

export function PublicSources({ s }: { s: { data?: SourcesRes; error?: string; reload?: () => void } }) {
  if (s.error || !s.data) return <section className="card"><h2>Sources and documents</h2><Pending s={s} what="the source register" /></section>;
  const src = s.data;
  return (
    <>
      <section className="card" aria-labelledby="pubsrc-h">
        <h2 id="pubsrc-h">Source register</h2>
        <p className="sub">Every public source Tropos knows about, with its licence status. GREEN: use verified as permitted, with conditions. AMBER: under review, not shown or redistributed. RED: restricted. Publicly accessible does not mean openly licensed.</p>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Public data sources"><table>
          <thead><tr><th scope="col">Source</th><th scope="col">Licence</th><th scope="col">Status</th><th scope="col">Last ingested</th></tr></thead>
          <tbody>{src.data.map((x) => (
            <tr key={x.id}><td><a href={x.originalUrl} target="_blank" rel="noopener noreferrer">{x.publisher}</a><br /><span className="sub">{x.datasetName}</span></td>
              <td className="sub">{x.licence.name ?? 'Unknown (treated as AMBER)'}</td>
              <td><span className={`pill ${x.licence.status === 'green' ? 'ok' : 'warn'}`}>{x.licence.status.toUpperCase()}</span></td>
              <td className="sub">{x.lastIngestedAt ? x.lastIngestedAt.slice(0, 10) : 'never'}</td></tr>))}</tbody>
        </table></div>
      </section>
      <section className="card" aria-labelledby="pubdoc-h">
        <h2 id="pubdoc-h">NDC and policy documents (references only)</h2>
        <p className="sub">Titles, dates and links only. No text, figure or target is extracted into Tropos data until reuse is cleared. These references are separate from the submission and review workflow and are not government-approved Tropos data.</p>
        <ul>{src.documents.map((x) => <li key={x.id}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> · {x.publisher} · document {x.documentDate ?? '—'}{x.registeredOn ? `, registered ${x.registeredOn}` : ''} · {x.version ?? ''} · <span className="pill warn">{x.extraction === 'cleared' ? 'CLEARED' : 'EXTRACTION PENDING CLEARANCE'}</span>{x.verified ? null : <span className="sub"> (details not yet checked against the live page)</span>}</li>)}</ul>
      </section>
      <section className="card" aria-labelledby="pubterr-h">
        <h2 id="pubterr-h">Territories and regional membership</h2>
        <p className="sub">Membership is political status; it says nothing about whether a dataset covers the place ("World Bank series"). Only sovereign UNFCCC Parties submit their own NDC; territories are covered by their administering state's reporting.</p>
        <p className="sub" role="status">{src.membershipVerified ? 'Every membership verified against its official page.' : 'Not yet verified: caricom.org and oecs.int could not be reached from the development environment. Each row shows its evidence and its official page to check.'}
          {src.membershipCounts ? ` Reported by the owner on ${src.membershipCounts.reported.reportedOn}: CARICOM ${src.membershipCounts.reported.caricomFull} full and ${src.membershipCounts.reported.caricomAssociate} associate members; OECS ${src.membershipCounts.reported.oecsProtocol} Protocol and ${src.membershipCounts.reported.oecsAssociate} associate members. This registry lists ${src.membershipCounts.registry.caricomFull} + ${src.membershipCounts.registry.caricomAssociate} and ${src.membershipCounts.registry.oecsProtocol} + ${src.membershipCounts.registry.oecsAssociate}.` : ''}</p>
        {src.knownGaps?.length ? <ul className="sub">{src.knownGaps.map((g) => <li key={g}>{g}</li>)}</ul> : null}
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Territories"><table>
          <thead><tr><th scope="col">Territory</th><th scope="col">Status</th><th scope="col">CARICOM</th><th scope="col">OECS</th><th scope="col">World Bank series</th><th scope="col">Climate reporting</th></tr></thead>
          <tbody>{src.territories.map((t) => {
            const m = (org: string) => t.memberships?.find((x) => x.organisation === org);
            const cell = (org: string, label: string | null) => { const x = m(org); return x ? <>{label}{x.effectiveDate ? <span className="sub"> from {x.effectiveDate}</span> : null}<br /><a className="sub" href={x.sourceUrl} target="_blank" rel="noopener noreferrer">{x.verifiedOn ? `verified ${x.verifiedOn}` : x.evidence === 'owner-reported' ? 'owner-reported, to verify' : 'to verify'}</a></> : '—'; };
            return <tr key={t.iso2}><td>{t.name} <span className="mono sub">{t.iso2}</span></td>
              <td className="sub">{({ sovereign: 'Sovereign state', uk_overseas_territory: 'UK overseas territory', french_overseas_region: 'French overseas region', french_overseas_collectivity: 'French overseas collectivity' } as Record<string, string>)[t.politicalStatus] ?? '—'}</td>
              <td>{cell('CARICOM', t.caricom === 'full' ? 'Member State' : t.caricom === 'associate' ? 'Associate' : null)}</td>
              <td>{cell('OECS', t.oecs === 'full' ? 'Protocol Member' : t.oecs === 'associate' ? 'Associate' : null)}</td>
              <td>{t.wbCode ? 'Yes' : 'No series'}</td>
              <td className="sub">{t.climateReporting === 'own_ndc' ? 'Own NDC (UNFCCC Party)' : `Via administering state${t.administeringState ? ` (${t.administeringState})` : ''}`}</td></tr>;
          })}</tbody>
        </table></div>
      </section>
    </>
  );
}

