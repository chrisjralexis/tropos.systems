// Two small, accessible charts. Palette validated with the dataviz validator (light surface): renewable #00b894 and
// fossil #6a4ce2 pass lightness, chroma, CVD (ΔE 27.0) and normal-vision (ΔE 33.7) checks. Identity is never colour
// alone: a legend, direct value labels and a table view accompany every chart; each bar has a hover/focus tooltip.
import { useState } from 'react';
import { technologyLabel } from '@tropos/shared';

const fmt = (v: number) => v.toLocaleString('en-GB');

type Mix = { technology: string; renewable: boolean; mwh: number | null; basis?: 'total' | 'reported_subtotal' | 'unavailable'; missingSystems?: string[]; partialSystems?: string[] };
// C.4 MRV-02: a figure that does not cover every selected system is a reported subtotal (a lower bound), never a total.
const isSub = (m: Mix) => m.basis === 'reported_subtotal';
const gaps = (m: Mix) => [...(m.missingSystems ?? []).map((s) => `${s} not reported`), ...(m.partialSystems ?? []).map((s) => `${s} partial`)].join(', ');
const shown = (m: Mix) => (m.mwh == null ? 'unavailable' : `${isSub(m) ? 'at least ' : ''}${fmt(m.mwh)} MWh${isSub(m) ? ` (reported subtotal: ${gaps(m)})` : ''}`);

export function MixChart({ mix, period }: { mix: Mix[]; period: string }) {
  const [table, setTable] = useState(false);
  const known = mix.filter((m) => m.mwh != null) as { technology: string; renewable: boolean; mwh: number }[];
  const max = Math.max(1, ...known.map((m) => m.mwh));
  const label = technologyLabel;
  return (
    <section className="card" aria-labelledby="mix-h">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div><h2 id="mix-h">Electricity generation by technology, {period}</h2><div className="sub">MWh, selected systems. Battery discharge is storage, not generation, and is not shown.</div></div>
        <button onClick={() => setTable((x) => !x)} aria-pressed={table}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {mix.some(isSub) ? <p className="banner" role="note" style={{ marginTop: 10 }}>Some systems did not report every technology for {period}. Figures marked “at least” are reported subtotals (lower bounds), not complete totals for the selected systems.</p> : null}
      <div className="row" style={{ marginTop: 10, fontSize: 12 }} aria-hidden="true">
        <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--renewable)' }} />Renewable</span>
        <span className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: 'var(--fossil)' }} />Fossil fuel</span>
      </div>
      {table ? (
        <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Technology</th><th>Type</th><th className="num">MWh</th><th>Coverage</th></tr></thead>
          <tbody>{mix.map((m) => <tr key={m.technology}><td>{label(m.technology)}</td><td>{m.renewable ? 'Renewable' : 'Fossil fuel'}</td><td className="num">{m.mwh == null ? '—' : `${isSub(m) ? '≥ ' : ''}${fmt(m.mwh)}`}</td><td>{m.mwh == null ? 'unavailable' : isSub(m) ? `reported subtotal: ${gaps(m)}` : 'complete'}</td></tr>)}</tbody></table></div>
      ) : (
        <div role="img" aria-label={`Generation by technology in ${period}: ${mix.map((m) => `${label(m.technology)} ${shown(m)}`).join('; ')}`} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
          {mix.map((m) => (
            <div key={m.technology} style={{ display: 'grid', gridTemplateColumns: '170px 1fr', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <span>{label(m.technology)}</span>
              {m.mwh == null ? <span className="sub">— unavailable</span> : (
                <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                  <div className="chart-bar" title={`${label(m.technology)}: ${shown(m)} (${m.renewable ? 'renewable' : 'fossil fuel'})`}
                    style={{ height: 14, width: `${Math.max(0.5, (m.mwh / max) * 100)}%`, background: m.renewable ? 'var(--renewable)' : 'var(--fossil)', borderRadius: '0 4px 4px 0', minWidth: 3 }} />
                  <span className="mono" style={{ whiteSpace: 'nowrap' }}>{isSub(m) ? `≥ ${fmt(m.mwh)}` : fmt(m.mwh)}</span>
                  {isSub(m) ? <span className="sub" style={{ whiteSpace: 'nowrap' }}>subtotal</span> : null}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function TrendChart({ trend: all }: { trend: { period: string; reGenerationShare: number | null; reCapacityShare: number | null; basis?: string }[] }) {
  const [table, setTable] = useState(false);
  const trend = all.filter((t) => t.basis !== 'year_to_date');
  return (
    <section className="card" aria-labelledby="trend-h">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div><h2 id="trend-h">Renewable generation share by year</h2><div className="sub">% of net generation (generation only; imports excluded), complete years from published data. A year to date is shown in Monthly analytics, not here.</div></div>
        <button onClick={() => setTable((x) => !x)} aria-pressed={table}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {table || trend.length === 0 ? (
        <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Year</th><th className="num">Generation share</th><th className="num">Capacity share</th></tr></thead>
          <tbody>{trend.map((t) => <tr key={t.period}><td>{t.period}</td><td className="num">{t.reGenerationShare == null ? '—' : `${t.reGenerationShare} %`}</td><td className="num">{t.reCapacityShare == null ? '—' : `${t.reCapacityShare} %`}</td></tr>)}</tbody></table></div>
      ) : (
        <div role="img" aria-label={`Renewable generation share: ${trend.map((t) => `${t.period} ${t.reGenerationShare == null ? 'unavailable' : t.reGenerationShare + ' %'}`).join('; ')}`}
          style={{ display: 'flex', alignItems: 'flex-end', gap: 18, height: 160, marginTop: 14, borderBottom: '1px solid var(--line)', paddingLeft: 4 }}>
          {trend.map((t) => {
            const v = t.reGenerationShare;
            const top = Math.max(10, ...trend.map((x) => x.reGenerationShare ?? 0)) * 1.15;
            return (
              <div key={t.period} style={{ display: 'grid', justifyItems: 'center', gap: 4, alignSelf: 'flex-end' }}>
                <span className="mono">{v == null ? '—' : `${v} %`}</span>
                {v == null ? null : <div className="chart-bar" title={`${t.period}: ${v} %`} style={{ width: 36, height: `${(v / top) * 120}px`, minHeight: 3, background: 'var(--renewable)', borderRadius: '4px 4px 0 0' }} />}
                <span style={{ fontSize: 12, color: 'var(--muted)', marginBottom: -22 }}>{t.period}</span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
