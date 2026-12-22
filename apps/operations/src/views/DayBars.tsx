// One bar per day of one currency's amount, on a labelled, zero-based axis with the real dates (C.9.6.1; shared by the
// operator's revenue and the fleet's charging cost since C.10.1).
import { useEffect, useRef, useState } from 'react';
import { fmtNumber } from '@tropos/ui-web';

export type DaySeries = { keys: string[]; values: number[]; otherCurrency: number; /** Completed sessions without a price. */ unpriced?: number; currency: string; sample?: boolean };
/** What the series leaves out, in words; undefined when it covers every completed session. */
export const leftOut = (s: DaySeries) => [s.otherCurrency ? `${s.otherCurrency} session(s) billed in another currency are not included` : '', s.unpriced ? `${s.unpriced} completed session(s) have no price yet` : '', s.sample ? 'Design sample, not your data' : ''].filter(Boolean).join(' · ') || undefined;
const day = (k: string, opts: Intl.DateTimeFormatOptions) => new Date(`${k}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
/** "8 Dec", or "21 Dec 2026" with the year. */
export const dayLabel = (k: string, year = false) => day(k, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
/** "Mon 8 Dec", for a table row. */
export const dayName = (k: string) => day(k, { weekday: 'short', day: 'numeric', month: 'short' });

/** A "nice" axis maximum (1, 2, 2.5 or 5 × 10ⁿ) at or above the largest value. */
export function niceMax(max: number): number {
  if (!(max > 0)) return 0;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= max)!;
}

/** The chart is drawn at the width it has, so its text is the same size on a phone and on a desktop screen. A drawing
 *  scaled down to a phone had dates about 5 px high. */
export function DayBars({ s, what }: { s: DaySeries; what: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => setW(Math.max(240, Math.round(el.clientWidth)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 500 ? 180 : 210, L = 48, B = 26, T = 10;
  const top = niceMax(Math.max(...s.values));
  const n = s.values.length;
  // Room at the right, so that the last date (about 40 px) stands centred under its own bar and is not cut off.
  const R = Math.max(0, 21 - (W - L) / Math.max(1, n) / 2);
  const per = (W - L - R) / Math.max(1, n);
  const y = (v: number) => T + (H - T - B) * (1 - (top ? v / top : 0));
  const ticks = top ? [0, top / 2, top] : [0];
  const labelEvery = Math.max(1, Math.ceil(48 / per)); // a date needs about 48 px
  return (
    <div ref={box} style={{ minWidth: 0 }}>
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${what} per day in ${s.currency}: ${s.keys.map((k, i) => `${dayLabel(k)} ${fmtNumber(s.values[i]!, 2)}`).join(', ')}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W} y1={y(t)} y2={y(t)} stroke="var(--tp-color-line-strong, #D8D5CF)" strokeDasharray={t ? '3 3' : undefined} />
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--tp-color-text-muted, #5F6270)" fontFamily="JetBrains Mono, monospace">{fmtNumber(t, t % 1 ? 1 : 0)}</text>
        </g>
      ))}
      {s.values.map((v, i) => {
        const x = L + i * per + per * 0.15, w = per * 0.7;
        return (
          <g key={s.keys[i]}>
            {v > 0 ? <rect x={x} y={y(v)} width={w} height={y(0) - y(v)} rx="2" fill={i === n - 1 ? 'var(--tp-color-brand, #174C4F)' : '#9FBFBB'}><title>{`${dayName(s.keys[i]!)}: ${s.currency} ${fmtNumber(v, 2)}`}</title></rect> : null}
            {(n - 1 - i) % labelEvery === 0 ? <text x={x + w / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--tp-color-text-muted, #5F6270)" fontFamily="JetBrains Mono, monospace">{dayLabel(s.keys[i]!)}</text> : null}
          </g>
        );
      })}
    </svg>
    </div>
  );
}

/** The line under the chart. A latest day without a bar is not "highlighted". */
export const daysTotal = (s: DaySeries) => `Total ${s.currency} ${fmtNumber(s.values.reduce((a, x) => a + x, 0), 2)} · ${s.values.at(-1) ? 'latest day highlighted' : `nothing yet on ${dayLabel(s.keys.at(-1)!)}`}`;
