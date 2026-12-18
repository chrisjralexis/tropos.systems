// Monthly and annual analytics (Phase 6.2 §4). Every bar comes from /series for exactly that period; a period with no
// published data, or with incomplete coverage, is drawn as a GAP (hatched marker, "—" in the table), never as zero.
// Stocks (capacity, storage) are levels at the period end. A year-to-date figure is labelled as such.
import { useState } from 'react';

export const fmt = (v: number | null | undefined, dp = 0) => (v == null ? '—' : v.toLocaleString('en-GB', { maximumFractionDigits: dp }));
type Pt = { period: string; value: number | null; segments?: { value: number; color: string; label: string }[]; note?: string | null };

/** Accessible bar series with explicit gaps. Identity is never colour alone: legend + values + table view. */
export function SeriesChart({ id, title, sub, unit, points, legend, dp = 0 }: { id: string; title: string; sub: string; unit: string; points: Pt[]; legend?: { color: string; label: string }[]; dp?: number }) {
  const [table, setTable] = useState(false);
  const max = Math.max(1e-9, ...points.map((p) => p.value ?? 0));
  const W = Math.max(28, Math.min(56, Math.floor(880 / Math.max(1, points.length))));
  return (
    <section className="card" aria-labelledby={id}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div><h2 id={id}>{title}</h2><div className="sub">{sub}</div></div>
        <button onClick={() => setTable((x) => !x)} aria-pressed={table}>{table ? 'Show chart' : 'Show table'}</button>
      </div>
      {legend ? <div className="row" style={{ marginTop: 8, fontSize: 12 }} aria-hidden="true">{legend.map((l) => <span key={l.label} className="row" style={{ gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: l.color }} />{l.label}</span>)}
        <span className="row" style={{ gap: 6 }}><span className="gap-mark" style={{ width: 12, height: 12 }} />No data / incomplete</span></div> : null}
      {table ? (
        <div className="table-scroll" tabIndex={0}><table style={{ marginTop: 10 }}><thead><tr><th>Period</th><th className="num">{unit}</th>{legend ? legend.map((l) => <th key={l.label} className="num">{l.label}</th>) : null}<th>Note</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.period}><td>{p.period}</td><td className="num">{fmt(p.value, dp)}</td>{legend ? legend.map((l) => <td key={l.label} className="num">{fmt(p.segments?.find((s) => s.label === l.label)?.value, dp)}</td>) : null}<td className="sub">{p.note ?? ''}</td></tr>)}</tbody></table></div>
      ) : (
        // C.4.5 (A11Y-768-03): the scrolling wrapper is the keyboard-focusable region; the image role stays on the chart
        // itself (an element with role="img" cannot also be a reachable scroll container).
        <div className="chart-scroll" tabIndex={0} role="group" aria-label={`${title} (scrolls horizontally)`} style={{ overflowX: 'auto', marginTop: 12 }}>
        <div role="img" aria-label={`${title}: ${points.map((p) => `${p.period} ${p.value == null ? 'no data' : `${fmt(p.value, dp)} ${unit}`}`).join('; ')}`}
          style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 170, width: 'max-content', minWidth: '100%', borderBottom: '1px solid var(--line)', paddingBottom: 2 }}>
          {points.map((p) => (
            <div key={p.period} style={{ display: 'grid', justifyItems: 'center', gap: 3, minWidth: W, alignSelf: 'flex-end' }}>
              <span className="mono" style={{ fontSize: 10 }}>{fmt(p.value, dp)}</span>
              {p.value == null ? <div className="gap-mark" title={`${p.period}: ${p.note ?? 'no data'}`} style={{ width: W - 10, height: 18 }} /> : (
                <div title={`${p.period}: ${fmt(p.value, dp)} ${unit}${p.note ? ` — ${p.note}` : ''}`} style={{ width: W - 10, height: `${Math.max(2, (p.value / max) * 130)}px`, display: 'flex', flexDirection: 'column-reverse', borderRadius: '3px 3px 0 0', overflow: 'hidden' }}>
                  {(p.segments ?? [{ value: p.value, color: 'var(--accent)', label: '' }]).map((s, i) => <div key={i} style={{ flex: `${s.value} 0 0`, background: s.color }} />)}
                </div>
              )}
              <span style={{ fontSize: 10, color: 'var(--muted)' }}>{p.period.length === 7 ? p.period.slice(2) : p.period}</span>
            </div>
          ))}
        </div>
        </div>
      )}
    </section>
  );
}
