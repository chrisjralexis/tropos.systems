// The energy-flow screen's figures for one site (C.10.3C), from GET /v1/energy/sites/{id}?bucket=hour.
//
// Each bucket's `t` is the START of the hour in the site's own time zone, without an offset. The screen used to call it
// "hour ending … UTC", and "today" was the sum of everything since the previous midnight (up to 48 hours). A quantity the
// site does not measure is null and stays "—": a site without a load meter used to show "0 kW" and "importing".
import { kwhS } from './format';

export interface HourBucket { t: string; complete: boolean; generationKwh: number | null; consumptionKwh: number | null; gridImportKwh: number | null; gridExportKwh: number | null; batterySocPct: number | null }

const HOUR = 3_600_000;
const at = (t: string) => Date.parse(`${t.slice(0, 19)}Z`); // local clock time read as UTC: used for differences only
const clock = (t: string, addH = 0) => new Date(at(t) + addH * HOUR).toISOString().slice(11, 16);

/** The 24 hours that end with the last complete hour. */
export function lastDay(series: readonly HourBucket[]) {
  const done = series.filter((x) => x.complete);
  const last = done.at(-1);
  if (!last) return null;
  const rows = done.filter((x) => at(x.t) > at(last.t) - 24 * HOUR);
  /** Sum over the hours received; null when no hour has the value. */
  const sum = (k: 'generationKwh' | 'consumptionKwh' | 'gridImportKwh' | 'gridExportKwh') => { const v = rows.map((x) => x[k]).filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  return { last, hours: rows.length, hourLabel: `${clock(last.t)}–${clock(last.t, 1)}`, until: clock(last.t, 1), generation: sum('generationKwh'), consumption: sum('consumptionKwh'), imported: sum('gridImportKwh'), exported: sum('gridExportKwh') };
}

/** Average power over the hour, in kW (energy in one hour). */
export const hourKw = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)} kW`);

export function energyTiles(d: NonNullable<ReturnType<typeof lastDay>>, dcKwp: number | null | undefined): Record<string, { value: string; note: string }> {
  const { last } = d, net = last.gridImportKwh == null || last.gridExportKwh == null ? null : last.gridImportKwh - last.gridExportKwh;
  const avg = `average ${d.hourLabel}`;
  return {
    'SOLAR NOW': { value: hourKw(last.generationKwh), note: dcKwp ? `${dcKwp} kWp · ${avg}` : avg },
    'BATTERY SOC': { value: last.batterySocPct == null ? '—' : `${last.batterySocPct}%`, note: last.batterySocPct == null ? 'no battery reading' : avg },
    'EV DEMAND': { value: '—', note: 'the site meter does not separate EV charging' },
    'BUILDING LOAD': { value: hourKw(last.consumptionKwh), note: last.consumptionKwh == null ? 'consumption is not metered' : `includes EV charging · ${avg}` },
    GRID: { value: hourKw(net == null ? null : Math.abs(net)), note: net == null ? 'the grid connection is not metered' : `${net < 0 ? 'exporting' : net > 0 ? 'importing' : 'balanced'} · ${avg}` },
  };
}

export function energyFlow(d: NonNullable<ReturnType<typeof lastDay>>) {
  const used = d.generation == null || d.exported == null ? null : d.generation - d.exported;
  const max = Math.max(d.generation ?? 0, d.consumption ?? 0, d.imported ?? 0, 1);
  const w = (v: number | null) => `${v == null ? 0 : Math.max(0, Math.round((v / max) * 100))}%`;
  return [
    { label: 'Solar generated', value: kwhS(d.generation), w: w(d.generation), c: '#E3E52C' },
    { label: 'Solar used on site (incl. battery)', value: kwhS(used), w: w(used), c: '#A9C6C5' },
    { label: 'Exported to grid', value: kwhS(d.exported), w: w(d.exported), c: '#5E9A8E' },
    { label: 'Imported from grid', value: kwhS(d.imported), w: w(d.imported), c: '#C9C6BE' },
  ];
}
