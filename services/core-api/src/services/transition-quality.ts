// The quality of the published data of a jurisdiction: which datasets were expected and are there, what they cover, and which years can be compared.
// One calculation for the page (GET …/quality) and for what Tropos Intelligence says about it (services/period-evidence.ts), so that they cannot differ.
import { assessComparability, computeIndicators, DATASET_KINDS, DEFAULT_TIMEZONE, localDate, monthRange, type IndicatorValue, type RegionalEntry } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { iso, num } from '../modules/common';
import { methodApprovals, observations, periodInputs, periodsOf, yearInputs } from './transition-data';

type Row = Record<string, unknown>;
export type TransitionRole = 'viewer' | 'contributor' | 'reviewer' | 'publisher';

/** Today's date in the jurisdiction's own zone (territories.timezone; Phase 6.4 §6). Deadlines and "overdue" are local:
 *  at 21:00 on a due date in Grenada it is already the next day in UTC, and the item is not yet overdue. */
export async function jurisdictionToday(db: { query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }> }, code: string, now: Date): Promise<string> {
  const tz = (await db.query<{ timezone: string }>('SELECT timezone FROM territories WHERE code=$1', [code])).rows[0]?.timezone ?? DEFAULT_TIMEZONE;
  return localDate(now, tz);
}

/** C.9.4.7: when each electricity system was in service (null = not recorded). */
export type Lifecycle = Map<string, { commissioned: string | null; retired: string | null }>;
export async function lifecycleOf(q: Queryable, code?: string): Promise<Lifecycle> {
  const rows = (await q.query<Row>(`SELECT id, commissioned_on::text AS c, retired_on::text AS r FROM transition_systems${code ? ' WHERE jurisdiction=$1' : ''}`, code ? [code] : [])).rows;
  return new Map(rows.map((x) => [x.id as string, { commissioned: (x.c as string | null) ?? null, retired: (x.r as string | null) ?? null }]));
}
/** First and last day of a period label (YYYY or YYYY-MM). */
export function periodBounds(period: string): [string, string] {
  if (period.length === 4) return [`${period}-01-01`, `${period}-12-31`];
  const [y, m] = period.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${period}-01`, `${period}-${String(last).padStart(2, '0')}`];
}
/**
 * C.9.4.7: the systems that were in service at some point in the period. A system retired before the period starts (or
 * commissioned after it ends) is not part of that period's boundary, so its absence never makes a later period
 * "partial"; its own earlier data is unaffected.
 */
export function activeIn(lc: Lifecycle, ids: string[], period: string | null): string[] {
  if (!period) return ids;
  const [a, b] = periodBounds(period);
  return ids.filter((id) => { const l = lc.get(id); return !l || (!(l.retired && a > l.retired) && !(l.commissioned && b < l.commissioned)); });
}

/** Published (non-superseded) datasets of a jurisdiction, optionally of one kind and period. Synthetic ones are excluded unless REPORTS_INCLUDE_SYNTHETIC
 *  is on (demo/test), and the exclusion is counted. */
export async function publishedOf(q: Queryable, code: string, includeSynthetic: boolean, filter: { kind?: string; period?: string } = {}) {
  const all = (await q.query<Row>(`SELECT * FROM transition_datasets WHERE jurisdiction=$1 AND state='published' AND ($2::text IS NULL OR kind=$2) AND ($3::text IS NULL OR period_label=$3) ORDER BY period_label, kind`,
    [code, filter.kind ?? null, filter.period ?? null])).rows;
  const used = includeSynthetic ? all : all.filter((d) => !d.synthetic);
  return { used, excludedSynthetic: all.length - used.length };
}

// Reporting deadlines are ILLUSTRATIVE until agreed with the institutions: annual generation, capacity and vehicle data by 31 March of the following
// year; the project register and NDC tracker by 30 June; monthly generation 45 days after the month ends.
const DUE = { annual: (y: string, k: string) => (k === 'projects' || k === 'ndc' ? `${Number(y) + 1}-06-30` : `${Number(y) + 1}-03-31`),
  monthly: (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1) + 44 * 86_400_000).toISOString().slice(0, 10) };

/** One year as the rule for comparisons needs it (assessComparability, the same one that compares countries). */
/** `ended`: the year is over. `months`: how many of its months have generation published. */
export interface YearOf { year: string; ended: boolean; months: number; basis: string; systems: string[]; entry: RegionalEntry }
const BASIS: Record<string, string> = { annual_dataset: 'annual dataset', annual_other: 'annual dataset', derived_12_months: 'monthly datasets' };
function yearOf(year: string, ended: boolean, months: number, inp: Awaited<ReturnType<typeof yearInputs>>, ind: IndicatorValue[], systems: string[]): YearOf {
  // A year that has not ended, or with a month missing, has no value to compare, whatever its months say. A year with annual datasets of other kinds
  // only (`annual_other`) has a capacity at its end; its generation is not covered, so it gets no value by the rule of coverage.
  const whole = ended && ['annual_dataset', 'derived_12_months', 'annual_other'].includes(inp.basis);
  return { year, ended, months, basis: inp.basis, systems: [...systems].sort(), entry: { jurisdiction: year, synthetic: inp.datasets.some((d) => d.synthetic), periodBasis: BASIS[inp.basis] ?? inp.basis, registerVersions: [...new Set(inp.datasets.map((d) => d.methodology_version as string))].sort(),
    indicators: Object.fromEntries(ind.map((i) => [i.indicator, { value: whole && i.status === 'calculated' ? i.value : null, unit: i.unit, coverage: i.coverage.level, method: i.method, inputStatus: i.inputStatus }])) } };
}
/** Years that can be compared with each other for one indicator, and the others with the reason. Two years are compared by the rule for two countries;
 *  what differs between groups (how the period was built, the register, the method) is given with each group after the first. */
export function comparableYears(years: YearOf[], indicator: string): { groups: YearOf[][]; without: YearOf[]; between: string[] } {
  const usable = years.filter((y) => { const i = y.entry.indicators[indicator]; return i?.value != null && i.coverage === 'complete'; }), groups: YearOf[][] = [], between = new Set<string>();
  for (const y of usable) {
    const home = groups.find((g) => assessComparability([g[0]!.entry, y.entry], [indicator]).comparable);
    if (home) home.push(y); else { for (const g of groups) for (const r of assessComparability([g[0]!.entry, y.entry], [indicator]).indicators[indicator]!.reasons) between.add(r); groups.push([y]); }
  }
  return { groups, without: years.filter((y) => !usable.includes(y)), between: [...between] };
}

export async function qualityOf(q: Queryable, o: { code: string; roles: Set<TransitionRole>; today: string; includeSynthetic: boolean }) {
  const { code, roles, today } = o;
  // A contributor sees the submissions of the own agency only: that nothing is visible does not say that nothing was submitted.
  const sees = roles.has('reviewer') || roles.has('publisher');
  const visible = (await q.query<Row>('SELECT * FROM transition_datasets WHERE jurisdiction=$1 ORDER BY period_label, kind, version', [code])).rows;
  const pub = await publishedOf(q, code, o.includeSynthetic);
  const systems = (await q.query<Row>('SELECT id FROM transition_systems WHERE jurisdiction=$1', [code])).rows.map((x) => x.id as string);
  const lc = await lifecycleOf(q, code);
  const avail = periodsOf(pub.used);
  const thisYear = Number(today.slice(0, 4)), lastDue = DUE.annual(String(thisYear - 1), 'generation') <= today ? thisYear - 1 : thisYear - 2;
  // To the last year for which anything is published, and at least to the last one that was due: a year of which nothing arrived is missing as well.
  const years = avail.annual.length ? Array.from({ length: Math.max(Number(avail.annual.at(-1)), lastDue) - Number(avail.annual[0]) + 1 }, (_, i) => String(Number(avail.annual[0]) + i)) : [];
  // Months are expected of a country that reports its GENERATION by month (capacity by quarter does not say that), and not in a year for which it published
  // one dataset for the whole year.
  const generation = pub.used.filter((d) => d.kind === 'generation').map((d) => d.period_label as string), byMonth = [...new Set(generation.filter((x) => x.length === 7))].sort(), whole = new Set(generation.filter((x) => x.length === 4));
  const expected: { kind: string; period: string; dueBy: string }[] = [];
  for (const y of years) for (const k of DATASET_KINDS) if (DUE.annual(y, k) <= today || pub.used.some((d) => d.kind === k && (d.period_label as string).startsWith(y))) expected.push({ kind: k, period: y, dueBy: DUE.annual(y, k) });
  if (byMonth.length) for (const m of monthRange(byMonth[0]!, today.slice(0, 7))) if (!whole.has(m.slice(0, 4))) expected.push({ kind: 'generation', period: m, dueBy: DUE.monthly(m) });
  const datasets = expected.map((e) => {
    const isYear = e.period.length === 4;
    const pubd = pub.used.find((d) => d.kind === e.kind && d.period_label === e.period) ?? (isYear && e.kind !== 'projects' && e.kind !== 'ndc' && pub.used.filter((d) => d.kind === e.kind && (d.period_label as string).startsWith(`${e.period}-`)).length === 12 ? { id: 'monthly' } : null);
    const pending = visible.find((d) => d.kind === e.kind && d.period_label === e.period && ['submitted', 'validated', 'reviewed', 'approved'].includes(d.state as string));
    // Only for those who can see it: whoever cannot reads "not published", as before.
    const returned = visible.some((d) => d.kind === e.kind && d.period_label === e.period && d.state === 'returned');
    const state = pubd ? 'published' : pending ? `in review (${pending.state})` : returned ? 'sent back for a correction' : sees ? 'not submitted' : 'not published';
    return { ...e, state, overdue: !pubd && e.dueBy < today };
  });
  const coverage: { period: string; indicator: string; level: string; reason: string | null }[] = [], byYear: YearOf[] = [];
  for (const per of [...years, ...avail.monthly.slice(-12)]) {
    const act = activeIn(lc, systems, per);
    const inp = per.length === 4 ? await yearInputs(q, pub.used, per, act) : await periodInputs(q, pub.used, per);
    if (!inp.datasets.length) continue;
    const ind = computeIndicators(inp.obs, act, { allSystems: act });
    if (per.length === 4) byYear.push(yearOf(per, Number(per) < thisYear, byMonth.filter((m) => m.startsWith(`${per}-`)).length, inp as Awaited<ReturnType<typeof yearInputs>>, ind, act));
    for (const i of ind) if (i.coverage.level !== 'complete' && ['re_generation_share', 're_capacity_share', 'storage_capacity', 'ev_stock'].includes(i.indicator))
      coverage.push({ period: (inp as { basis?: string }).basis === 'year_to_date' ? (Number(per.slice(0, 4)) < thisYear ? `${per} (${byMonth.filter((m) => m.startsWith(`${per}-`)).length} of 12 months)` : `${per} (year to date)`) : per, indicator: i.indicator, level: i.coverage.level, reason: i.reason });
  }
  const latest = years.filter((y) => y <= avail.annual.at(-1)!).filter((y) => DUE.annual(y, 'generation') <= today).at(-1) ?? null;
  const latestInd = latest ? computeIndicators((await yearInputs(q, pub.used, latest, activeIn(lc, systems, latest))).obs, activeIn(lc, systems, latest), { allSystems: activeIn(lc, systems, latest) }) : [];
  const obsLatest = avail.monthly.length ? await observations(q, pub.used.filter((d) => d.period_label === avail.monthly.at(-1)).map((d) => d.id as string)) : [];
  const valued = obsLatest.filter((o) => o.value != null);
  return {
    datasets, awaitingReview: visible.filter((d) => ['submitted', 'validated', 'reviewed', 'approved'].includes(d.state as string)),
    coverage, byYear, approvals: await methodApprovals(q, code), latest, latestInd,
    revisions: visible.filter((d) => num(d.version) > 1 || d.state === 'superseded').map((d) => ({ id: d.id, kind: d.kind, period: d.period_label, version: num(d.version), state: d.state, supersedesId: d.supersedes_id ?? null, createdAt: iso(d.created_at) })),
    uncertainty: { period: avail.monthly.at(-1) ?? null, values: valued.length, withStatedUncertainty: valued.filter((o) => (o.lower != null && o.upper != null) || o.uncertaintyPct != null || o.value === 0).length,
      withConfidence: valued.filter((o) => o.confidence).length, verified: valued.filter((o) => o.verification === 'third_party_verified').length },
    pub,
  };
}
