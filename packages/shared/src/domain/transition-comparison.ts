// C.10.3C: what the regional comparison may put side by side. Pure; used by the API, the country dashboard and tests.
//
// A measure is either a registered indicator, or an amount or ratio taken from the inputs of registered indicators. Its
// `method` always names the registered versions it rests on, so two countries can only be compared on the same basis.
// Nothing here ranks countries, fills a gap or invents a denominator: Tropos holds no population or GDP, so there is no
// per-person or per-GDP measure.
import type { DataStatus, IndicatorValue, MixEntry } from './transition';

export type MeasureKind = 'share' | 'ratio' | 'amount';
export interface MeasureDef {
  key: string; name: string; unit: string; kind: MeasureKind;
  /** Decimals shown. The inputs are not known more exactly than this, and differences are taken between shown values. */
  decimals: 0 | 1;
  /** What the figure is, in one sentence a non-specialist can read. */
  definition: string;
  group: 'electricity' | 'capacity' | 'emissions' | 'transport';
}
/** Order of display. `amount` follows the size of a country's system and says nothing about performance. */
export const COMPARISON_MEASURES: readonly MeasureDef[] = [
  { key: 're_generation_share', name: 'Renewable share of generation', unit: '%', kind: 'share', decimals: 1, group: 'electricity', definition: 'Renewable electricity as a share of all electricity generated in the period. Imports and battery discharge are not generation.' },
  { key: 're_generation', name: 'Renewable electricity generated', unit: 'MWh', kind: 'amount', decimals: 0, group: 'electricity', definition: 'Energy generated from renewable sources in the period. Not capacity (MW).' },
  { key: 'electricity_supplied', name: 'Electricity supplied', unit: 'MWh', kind: 'amount', decimals: 0, group: 'electricity', definition: 'Generation plus imports minus exports. Supplied to the grid, not the consumption measured at customers.' },
  { key: 're_capacity_share', name: 'Renewable share of installed capacity', unit: '%', kind: 'share', decimals: 1, group: 'capacity', definition: 'Renewable capacity as a share of all generating capacity (MW AC) at the end of the period. Not the share of generation.' },
  { key: 're_capacity', name: 'Renewable installed capacity', unit: 'MW AC', kind: 'amount', decimals: 1, group: 'capacity', definition: 'Operating renewable capacity at the end of the period. The project pipeline and batteries are not included.' },
  { key: 'storage_capacity', name: 'Battery storage', unit: 'MW', kind: 'amount', decimals: 1, group: 'capacity', definition: 'Operating battery power at the end of the period. A declared "none" is 0; a country that did not declare it is unavailable.' },
  { key: 'emissions_intensity', name: 'CO₂ per unit of electricity', unit: 'kg CO₂/MWh', kind: 'ratio', decimals: 0, group: 'emissions', definition: 'Estimated power-sector CO₂ divided by the electricity generated. Lower means less CO₂ for the same energy.' },
  { key: 'power_sector_co2', name: 'Power-sector CO₂', unit: 't CO₂', kind: 'amount', decimals: 0, group: 'emissions', definition: 'CO₂ from fuel burned for electricity, estimated with an unverified factor. Not the national greenhouse-gas inventory.' },
  { key: 'diesel_fuel_rate', name: 'Fuel used per MWh from diesel', unit: 'litres/MWh', kind: 'ratio', decimals: 0, group: 'emissions', definition: 'Diesel burned divided by the electricity generated from diesel: how efficiently the diesel units run.' },
  { key: 'ev_stock', name: 'Electric vehicles registered', unit: 'vehicles', kind: 'amount', decimals: 0, group: 'transport', definition: 'Battery-electric and plug-in hybrid vehicles registered at the end of the period.' },
];
export const comparisonMeasure = (key: string): MeasureDef | undefined => COMPARISON_MEASURES.find((m) => m.key === key);

export interface MeasureValue {
  value: number | null; unit: string; method: string;
  coverage: 'complete' | 'partial' | 'unavailable'; inputStatus: DataStatus | null;
  /** Every input was independently verified. */
  verified: boolean;
  /** Why there is no value. Always set when `value` is null. */
  reason: string | null;
}

const WEAKEST: DataStatus[] = ['simulated', 'projected', 'estimated', 'reported', 'measured', 'verified'];
const weaker = (a: DataStatus | null, b: DataStatus | null): DataStatus | null => (a == null || b == null ? a ?? b : WEAKEST.indexOf(a) <= WEAKEST.indexOf(b) ? a : b);
const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;

/** Every comparison measure of one country for one period, from its published indicators. */
export function comparisonValues(indicators: readonly IndicatorValue[], mix: readonly MixEntry[]): Record<string, MeasureValue> {
  const ind = (k: string) => indicators.find((i) => i.indicator === k);
  const none = (d: MeasureDef, method: string, reason: string, coverage: MeasureValue['coverage'] = 'unavailable'): MeasureValue => ({ value: null, unit: d.unit, method, coverage, inputStatus: null, verified: false, reason });
  /** A figure counts only when its indicator was calculated on complete coverage: a lower bound is not a value to compare. */
  const ok = (i: IndicatorValue | undefined): i is IndicatorValue => !!i && i.status === 'calculated' && i.value != null && i.coverage.level === 'complete';
  const why = (i: IndicatorValue | undefined) => i?.reason ?? (i?.status === 'partial' ? 'partial coverage: only a lower bound exists' : 'not reported');
  const of = (d: MeasureDef, i: IndicatorValue | undefined, pick: (x: IndicatorValue) => number | null, note = ''): MeasureValue => {
    const method = `${i?.method ?? 'none'}${note}`;
    const v = ok(i) ? pick(i) : null;
    return v == null ? none(d, method, why(i), i?.coverage.level) : { value: v, unit: d.unit, method, coverage: 'complete', inputStatus: i!.inputStatus, verified: i!.coverage.verified, reason: null };
  };
  const out: Record<string, MeasureValue> = {};
  for (const d of COMPARISON_MEASURES) {
    if (d.key === 're_generation') out[d.key] = of(d, ind('re_generation_share'), (x) => x.numerator, ' numerator');
    else if (d.key === 're_capacity') out[d.key] = of(d, ind('re_capacity_share'), (x) => x.numerator, ' numerator');
    else if (d.key === 'emissions_intensity') {
      const co2 = ind('power_sector_co2'), gen = ind('re_generation_share');
      const method = `${co2?.method ?? 'none'} ÷ ${gen?.method ?? 'none'} denominator`;
      out[d.key] = !ok(co2) ? none(d, method, why(co2)) : !ok(gen) || !gen.denominator ? none(d, method, why(gen))
        : { value: round((co2.value! * 1000) / gen.denominator, 1), unit: d.unit, method, coverage: 'complete', inputStatus: weaker(co2.inputStatus, gen.inputStatus), verified: co2.coverage.verified && gen.coverage.verified, reason: null };
    } else if (d.key === 'diesel_fuel_rate') {
      const co2 = ind('diesel_generation_co2'), diesel = mix.find((m) => m.technology === 'diesel');
      const method = `${co2?.method ?? 'none'} litres ÷ diesel generation`;
      out[d.key] = !diesel ? none(d, method, 'no electricity is generated from diesel') : diesel.coverage !== 'complete' || !diesel.mwh ? none(d, method, 'diesel generation is not completely reported')
        : !ok(co2) || co2.numerator == null ? none(d, method, why(co2))
          : { value: round(co2.numerator / diesel.mwh, 1), unit: d.unit, method, coverage: 'complete', inputStatus: weaker(diesel.inputStatus, co2.inputStatus), verified: false, reason: null };
    } else out[d.key] = of(d, ind(d.key), (x) => x.value);
  }
  return out;
}

/** A value as it is shown: grouped digits and the measure's decimals. Unknown is an em dash, never 0. */
export const measureText = (d: MeasureDef, v: number | null): string => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d.decimals, maximumFractionDigits: d.decimals }));

export interface MeasureDifference { value: number; unit: string; text: string }
/** Difference from the reference country, between the values as shown. Shares differ in percentage points, never in per cent. */
export function measureDifference(d: MeasureDef, value: number | null, reference: number | null): MeasureDifference | null {
  if (value == null || reference == null) return null;
  const diff = round(round(value, d.decimals) - round(reference, d.decimals), d.decimals);
  const unit = d.unit === '%' ? 'percentage points' : d.unit;
  return { value: diff, unit, text: diff === 0 ? 'the same' : `${diff > 0 ? '+' : '−'}${measureText(d, Math.abs(diff))} ${unit}` };
}

/** Is a year (2026) or a month (2026-04) over on the local day `today` (YYYY-MM-DD)? */
export const periodEnded = (period: string, today: string): boolean => period < today.slice(0, period.length);

/** The year to open a comparison with: the latest one with annual generation from at least two countries, of those that have ended (`today`: the local day). */
export function defaultComparisonPeriod(all: readonly { jurisdiction: string; kind: string; period: string }[], today: string): string | null {
  const over = all.filter((d) => periodEnded(d.period, today)), datasets = over.length ? over : all;
  const annual = datasets.filter((d) => d.kind === 'generation' && /^\d{4}$/.test(d.period));
  const years = [...new Set(annual.map((d) => d.period))].sort().reverse();
  return years.find((y) => new Set(annual.filter((d) => d.period === y).map((d) => d.jurisdiction)).size >= 2) ?? years[0] ?? datasets.map((d) => d.period).sort().at(-1) ?? null;
}
