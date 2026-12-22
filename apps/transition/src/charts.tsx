// Two small, accessible charts. Palette validated with the dataviz validator (light surface): renewable #00b894 and
// fossil #6a4ce2 pass lightness, chroma, CVD (ΔE 27.0) and normal-vision (ΔE 33.7) checks. Identity is never colour
// alone: a legend, direct value labels and a table view accompany every chart; each bar has a hover/focus tooltip.
// C.10.3C: both are drawn in the design system's chart frame (title, unit, period, legend, table view).
import { technologyLabel } from '@tropos/shared';
import { ChartFrame } from '@tropos/ui-web';

const fmt = (v: number) => v.toLocaleString('en-GB');

type Mix = { technology: string; renewable: boolean; mwh: number | null; basis?: 'total' | 'reported_subtotal' | 'unavailable'; missingSystems?: string[]; partialSystems?: string[] };
// C.4 MRV-02: a figure that does not cover every selected system is a reported subtotal (a lower bound), never a total.
const isSub = (m: Mix) => m.basis === 'reported_subtotal';
const gaps = (m: Mix) => [...(m.missingSystems ?? []).map((s) => `${s} not reported`), ...(m.partialSystems ?? []).map((s) => `${s} partial`)].join(', ');
const shown = (m: Mix) => (m.mwh == null ? 'unavailable' : `${isSub(m) ? 'at least ' : ''}${fmt(m.mwh)} MWh${isSub(m) ? ` (reported subtotal: ${gaps(m)})` : ''}`);

export function MixChart({ mix, period }: { mix: Mix[]; period: string }) {
  const max = Math.max(1, ...mix.map((m) => m.mwh ?? 0));
  const label = technologyLabel;
  return (
    <ChartFrame title={`Electricity generation by technology, ${period}`} unit="MWh" period={period} legend={[{ label: 'Renewable', color: 'var(--renewable)' }, { label: 'Fossil fuel', color: 'var(--fossil)' }]}
      missing="Battery discharge is storage, not generation, and is not shown."
      table={<div className="table-scroll" tabIndex={0}><table><thead><tr><th>Technology</th><th>Type</th><th className="num">MWh</th><th>Coverage</th></tr></thead>
        <tbody>{mix.map((m) => <tr key={m.technology}><td>{label(m.technology)}</td><td>{m.renewable ? 'Renewable' : 'Fossil fuel'}</td><td className="num">{m.mwh == null ? '—' : `${isSub(m) ? '≥ ' : ''}${fmt(m.mwh)}`}</td><td>{m.mwh == null ? 'unavailable' : isSub(m) ? `reported subtotal: ${gaps(m)}` : 'complete'}</td></tr>)}</tbody></table></div>}>
      {mix.some(isSub) ? <p className="banner" role="note">Some systems did not report every technology for {period}. Figures marked “at least” are reported subtotals (lower bounds), not complete totals for the selected systems.</p> : null}
      <div role="img" aria-label={`Generation by technology in ${period}: ${mix.map((m) => `${label(m.technology)} ${shown(m)}`).join('; ')}`} className="tt-mix">
        {mix.map((m) => (
          <div key={m.technology} className="tt-mix__row">
            <span>{label(m.technology)}</span>
            {m.mwh == null ? <span className="sub">— unavailable</span> : (
              <div className="tt-mix__bar">
                <div className="chart-bar" title={`${label(m.technology)}: ${shown(m)} (${m.renewable ? 'renewable' : 'fossil fuel'})`}
                  style={{ flex: `0 1 ${Math.max(0.5, (m.mwh / max) * 100)}%`, background: m.renewable ? 'var(--renewable)' : 'var(--fossil)' }} />
                <span className="mono">{isSub(m) ? `≥ ${fmt(m.mwh)}` : fmt(m.mwh)}{isSub(m) ? ' subtotal' : ''}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

export function TrendChart({ trend: all }: { trend: { period: string; reGenerationShare: number | null; reCapacityShare: number | null; basis?: string }[] }) {
  const trend = all.filter((t) => t.basis !== 'year_to_date');
  const top = Math.max(10, ...trend.map((x) => x.reGenerationShare ?? 0)) * 1.1;
  const span = trend.length ? `${trend[0]!.period} to ${trend.at(-1)!.period}` : 'no complete year';
  return (
    <ChartFrame title="Renewable generation share by year" unit="% of electricity generated" period={span}
      missing="Complete years only; imports excluded. A year to date is in Monthly analytics."
      table={<div className="table-scroll" tabIndex={0}><table><thead><tr><th>Year</th><th className="num">Generation share</th><th className="num">Capacity share</th></tr></thead>
        <tbody>{trend.map((t) => <tr key={t.period}><td>{t.period}</td><td className="num">{t.reGenerationShare == null ? '—' : `${t.reGenerationShare} %`}</td><td className="num">{t.reCapacityShare == null ? '—' : `${t.reCapacityShare} %`}</td></tr>)}</tbody></table></div>}>
      {trend.length === 0 ? <p className="sub">No complete year is published yet.</p> : (
        <div role="img" aria-label={`Renewable generation share: ${trend.map((t) => `${t.period} ${t.reGenerationShare == null ? 'unavailable' : t.reGenerationShare + ' %'}`).join('; ')}`} className="tt-trend">
          {trend.map((t) => (
            <div key={t.period}>
              <span className="mono">{t.reGenerationShare == null ? '—' : `${t.reGenerationShare} %`}</span>
              {t.reGenerationShare == null ? <span className="gap-mark" title={`${t.period}: not available`} style={{ width: 36, height: 18 }} /> : <div className="chart-bar" title={`${t.period}: ${t.reGenerationShare} %`} style={{ height: `${(t.reGenerationShare / top) * 150}px` }} />}
              <span className="sub">{t.period}</span>
            </div>))}
        </div>)}
    </ChartFrame>
  );
}
