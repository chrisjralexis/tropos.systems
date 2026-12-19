// C.9EF: descriptive statistics for an Edge diagnostic session inside a Field visit.
//
// The session window is split at the one intervention time the technician marks. Each side is summarised separately;
// the only derived difference is the change of the mean of an instantaneous parameter, and only when both sides have
// at least DIAGNOSTIC_MIN_SAMPLES good readings. Cumulative counters report energy over the side (via counterIntervals,
// so resets and gaps are flagged, never bridged). Nothing here judges a result: no limits, no pass/fail, no diagnosis.
import { counterIntervals, type CounterReading } from './index';

export const DIAGNOSTIC_MIN_SAMPLES = 3;
export const DIAGNOSTIC_BASIS =
  'Descriptive comparison of telemetry observed before and after the marked intervention. It is not a diagnosis, an acceptance result or proof of improvement; conditions such as irradiance and load may differ between the two periods.';

export type ParameterKind = 'instantaneous' | 'cumulative' | 'state';
export type DiagnosticReading = CounterReading;

export interface WindowSummary {
  from: string;
  to: string;
  readings: number;
  good: number;
  invalid: number;
  uncertain: number;
  commError: number;
  /** instantaneous: over good readings; null when there are none. */
  mean: number | null;
  min: number | null;
  max: number | null;
  first: { at: string; value: number } | null;
  last: { at: string; value: number } | null;
  /** cumulative only: energy over valid counter intervals inside the side; null when no valid interval exists. */
  energyKwh: number | null;
  resets: number;
  gaps: number;
  /** state only: the distinct values observed, in order of first appearance. */
  states: number[];
}

const round = (x: number) => Math.round(x * 1e4) / 1e4;

export function summariseWindow(readings: DiagnosticReading[], kind: ParameterKind, from: string, to: string): WindowSummary {
  const a = Date.parse(from), b = Date.parse(to);
  const r = readings.filter((x) => { const t = Date.parse(x.observedAt); return t >= a && t < b; })
    .slice().sort((x, y) => Date.parse(x.observedAt) - Date.parse(y.observedAt));
  const good = r.filter((x) => x.quality === 'good' && x.value != null) as (DiagnosticReading & { value: number })[];
  const out: WindowSummary = {
    from, to, readings: r.length, good: good.length,
    invalid: r.filter((x) => x.quality === 'invalid').length, uncertain: r.filter((x) => x.quality === 'uncertain').length,
    commError: r.filter((x) => x.quality === 'comm_error').length,
    mean: null, min: null, max: null,
    first: good[0] ? { at: good[0].observedAt, value: good[0].value } : null,
    last: good.length ? { at: good[good.length - 1]!.observedAt, value: good[good.length - 1]!.value } : null,
    energyKwh: null, resets: 0, gaps: 0, states: [],
  };
  if (kind === 'instantaneous' && good.length) {
    const v = good.map((x) => x.value);
    out.mean = round(v.reduce((s, x) => s + x, 0) / v.length);
    out.min = Math.min(...v); out.max = Math.max(...v);
  }
  if (kind === 'cumulative') {
    const iv = counterIntervals(r);
    const ok = iv.filter((x) => x.flag === 'ok');
    out.resets = iv.filter((x) => x.flag === 'reset').length;
    out.gaps = iv.filter((x) => x.flag === 'gap').length;
    out.energyKwh = ok.length ? round(ok.reduce((s, x) => s + (x.kwh ?? 0), 0)) : null;
  }
  if (kind === 'state') for (const x of good) if (!out.states.includes(x.value)) out.states.push(x.value);
  return out;
}

export interface PrePost {
  kind: ParameterKind;
  before: WindowSummary;
  after: WindowSummary;
  /** after.mean − before.mean for instantaneous parameters with enough good readings on both sides; otherwise null. */
  meanChange: number | null;
  /** Why meanChange is null, in plain words; null when it is given. */
  note: string | null;
}

export function comparePrePost(readings: DiagnosticReading[], kind: ParameterKind, window: { from: string; to: string }, interventionAt: string): PrePost {
  const before = summariseWindow(readings, kind, window.from, interventionAt);
  const after = summariseWindow(readings, kind, interventionAt, window.to);
  let meanChange: number | null = null, note: string | null = null;
  if (kind !== 'instantaneous') note = kind === 'cumulative' ? 'counters are compared as energy per side, not as a change of mean' : 'state values are listed, not compared';
  else if (before.good < DIAGNOSTIC_MIN_SAMPLES || after.good < DIAGNOSTIC_MIN_SAMPLES) note = `fewer than ${DIAGNOSTIC_MIN_SAMPLES} good readings on one side`;
  else meanChange = round(after.mean! - before.mean!);
  return { kind, before, after, meanChange, note };
}
