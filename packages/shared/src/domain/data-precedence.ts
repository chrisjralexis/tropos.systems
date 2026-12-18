// Data-source precedence for energy intervals (docs/53 §1). Single rule used by every writer:
// an interval is replaced only by data of equal or higher rank. Mirrors the SQL function
// tropos_interval_rank (migration 0019); test/energy-integrity.test.ts checks they agree.
//
//   50 measured            read by Tropos from a meter or device (live connector, edge gateway)
//   40 vendor-reported     a manufacturer platform's API (FusionSolar, SolarEdge …)
//   30 manually imported   CSV import or manual entry
//   20 calculated          derived, e.g. hourly values split into quarters
//   10 estimated           model or assumption
//    0 simulated / missing  synthetic data or an explicit gap: never displaces real data
export type IntervalSource = 'measured' | 'reported' | 'calculated' | 'estimated';
export type IntervalQuality = 'good' | 'suspect' | 'missing' | 'simulated';

export function intervalRank(source: IntervalSource | string, quality: IntervalQuality | string, provider: string): number {
  if (quality === 'missing' || quality === 'simulated') return 0;
  if (source === 'measured') return 50;
  if (source === 'reported') return provider === 'csv_import' || provider === 'manual' ? 30 : 40;
  if (source === 'calculated') return 20;
  if (source === 'estimated') return 10;
  return 0;
}

export const mayReplace = (existing: { source: string; quality: string; provider: string }, incoming: { source: string; quality: string; provider: string }) =>
  intervalRank(incoming.source, incoming.quality, incoming.provider) >= intervalRank(existing.source, existing.quality, existing.provider);

/** Label for a provenance class as shown to people (API, dashboards, reports, exports). */
export const PROVENANCE_LABEL = {
  measured: 'Measured', reported: 'Reported', calculated: 'Calculated', estimated: 'Estimated', simulated: 'Simulated', unavailable: 'No data',
} as const;

/** Local wall-clock hour of an instant in an IANA zone (no fixed offsets; DST-safe). */
export function localHour(t: number, timeZone: string): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(t));
  return Number(h) % 24;
}

/** UTC offset in hours of an IANA zone at an instant (for vendor APIs that take a fixed offset per request). */
export function zoneOffsetHours(timeZone: string, at: Date = new Date()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour! % 24, +p.minute!, +p.second!);
  return Math.round(((asUtc - at.getTime()) / 3_600_000) * 4) / 4;
}
