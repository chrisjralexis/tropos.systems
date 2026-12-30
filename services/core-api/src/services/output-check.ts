// Was the output of a facility low, and has it recovered? (Tropos Energy; Stage 2, ADR-0012, docs/119-shared-intelligence.md §4)
//
// The rule is not new: it is the mark by which the portfolio has always listed a facility (packages/shared underperformance: a performance ratio
// below 0.75 where sunlight was measured, otherwise less than 90 % of the expected yield), over the same readings (summarise). New is only when it may
// be said: over whole days, with generation read in at least 95 % of the daylight, and from readings that do not contradict each other. Otherwise the
// answer is that nobody can tell, and why.
//
// The words are written here once, for Tropos Energy and for Tropos Field, each with its qualification in the same sentence. They state no cause, no
// amount of money and no name, and give no instruction about equipment.
import { DAYLIGHT_HOURS, ENERGY_METHODOLOGY, expectedBy, expectedGenerationKwh, localDate, localHour, localPeriod, MIN_COVERAGE, OUTPUT_DAYS, solarUse, withheld,
  type EvidenceStatement, type OutputStatus, type RecoveryState } from '@tropos/shared';
import type { Queryable } from '../db/db';
import { CAUSES, CHECKS } from './ai-statements';
import { countable } from './energy-basis';
import { serviceOf, summarise } from '../modules/energy';
import { day } from './report-words';
import { solarSumsOf } from './solar-use-sql';

type Row = Record<string, unknown>;
const DAY = 86_400_000, QUARTER = 900_000;
export const OUTPUT_METHOD = `${ENERGY_METHODOLOGY} · output check 1`;
export type OutputReason = 'not_in_service' | 'too_new' | 'no_readings' | 'no_expectation' | 'generation_gaps' | 'readings_contradict';

/** What was calculated. This is what is kept with a work order. */
export interface OutputFinding {
  status: OutputStatus; severity: 'investigate' | 'watch' | null; reason: OutputReason | null;
  /** [from, to) as instants, and the first and last day on the clock of the facility. */
  from: string; to: string; firstDay: string; lastDay: string; timeZone: string; days: number;
  basis: 'expected-yield' | 'irradiance-adjusted' | null; ratio: number | null; generationKwh: number | null; expectedKwh: number | null;
  /** Share of the daylight quarter hours in which generation was read. */
  coverage: number | null; source: string;
  /** Major and critical alarms of equipment in these days; null where nobody receives alarms. */
  alarms: number | null;
}

/** The first moment of the day after `date`, on that clock. */
const after = (date: string, zone: string) => new Date(localPeriod(date, zone)!.to);
const startOf = (date: string, zone: string) => new Date(localPeriod(date, zone)!.from);
/** So many calendar days before the day that begins at `end`. Noon is on the right day whatever the clock does in between. */
const daysBefore = (end: Date, days: number, zone: string) => startOf(localDate(new Date(end.getTime() - DAY / 2 - (days - 1) * DAY), zone), zone);
const daysAfter = (start: Date, days: number, zone: string) => startOf(localDate(new Date(start.getTime() + DAY / 2 + days * DAY), zone), zone);

/** The end of the last whole day that has readings of generation until the evening: a day that is still running, or that the last file broke off in,
 *  would look like a day of low output. */
async function lastWholeDay(q: Queryable, siteId: unknown, zone: string, now: Date): Promise<Date | null> {
  const r = (await q.query<{ t: unknown }>(`SELECT interval_start t FROM energy_intervals WHERE energy_site_id=$1 AND interval_start < $2 AND generation_kwh IS NOT NULL AND ${countable('generation_kwh')}
    ORDER BY interval_start DESC LIMIT 1`, [siteId, startOf(localDate(now, zone), zone).toISOString()])).rows[0];
  if (!r) return null;
  const t = new Date(r.t as string).getTime(), date = localDate(new Date(t), zone);
  // The last quarter hour of daylight was read, or one after it.
  return localHour(t + QUARTER, zone) >= DAYLIGHT_HOURS.to || localDate(new Date(t + QUARTER), zone) !== date ? after(date, zone) : startOf(date, zone);
}

/** The finding for whole days [from, to). `s` is a row of SITE_SQL. */
export async function outputOf(q: Queryable, s: Row, from: Date, to: Date, now: Date): Promise<OutputFinding> {
  const zone = String(s.timezone ?? 'UTC'), days = Math.round((to.getTime() - from.getTime()) / DAY), service = serviceOf(s, from, to);
  const base = { from: from.toISOString(), to: to.toISOString(), firstDay: localDate(from, zone), lastDay: localDate(new Date(to.getTime() - 1), zone), timeZone: zone, days };
  const [site] = await summarise(q, [s], from, to, now);
  const full = expectedGenerationKwh(Number(s.dc_kwp ?? 0), Number(s.ref_yield_kwh_per_kwp_day ?? 0) * days);
  const coverage = site!.generationKwh == null ? 0 : full > 0 ? Math.min(1, site!.expectedKwh / full) : null;
  const watched = s.record_kind === 'synthetic'; // only the demonstration receives alarms (docs/53 §4a)
  const alarms = watched ? Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM alarms WHERE energy_site_id=$1 AND severity IN ('major','critical') AND device_id IS NOT NULL AND raised_at < $3 AND (cleared_at IS NULL OR cleared_at >= $2)`,
    [s.id, base.from, base.to])).rows[0]!.n) : null;
  const none = (reason: OutputReason): OutputFinding => ({ ...base, status: 'unknown', severity: null, reason, basis: null, ratio: null, generationKwh: site!.generationKwh, expectedKwh: null, coverage, source: site!.provenance.generation, alarms });
  if (service.days <= 0) return none('not_in_service');
  if (Math.round(service.days) < days) return none('too_new');
  if (site!.generationKwh == null) return none('no_readings');
  if (!(full > 0)) return none('no_expectation');
  if (coverage! < MIN_COVERAGE - 1e-9) return none('generation_gaps');
  // Readings that contradict each other prove nothing about the generation either (docs/53 §2a).
  const battery = site!.solarEvidence?.battery ?? false, sums = (await solarSumsOf(q, [{ id: s.id as string, from: service.from, to: service.to, timeZone: zone, battery }])).get(s.id as string);
  const use = sums ? solarUse(sums, { battery, expected: expectedBy(service, now, zone) }).selfConsumption : null;
  if (use && withheld(use) && (use.reason === 'readings_contradict' || use.reason === 'export_above_sources')) return none('readings_contradict');
  const u = site!.underperformance;
  if (!u) return none('no_expectation');
  return { ...base, status: u.severity === 'none' ? 'normal' : 'below', severity: u.severity === 'none' ? null : u.severity as 'investigate' | 'watch', reason: null, basis: u.basis as OutputFinding['basis'], ratio: Math.round(u.ratio * 1e6) / 1e6,
    generationKwh: Math.round(site!.generationKwh * 1000) / 1000, expectedKwh: Math.round(site!.expectedKwh * 1000) / 1000, coverage, source: site!.provenance.generation, alarms };
}

export interface CurrentOutput { finding: OutputFinding | null; /** Days between the end of the finding and today. */ behind: number }
/** The last whole days that were read. null: nothing was ever read. */
export async function currentOutput(q: Queryable, s: Row, now: Date): Promise<CurrentOutput> {
  const zone = String(s.timezone ?? 'UTC'), end = await lastWholeDay(q, s.id, zone, now);
  if (!end) return { finding: null, behind: 0 };
  return { finding: await outputOf(q, s, daysBefore(end, OUTPUT_DAYS, zone), end, now), behind: Math.round((startOf(localDate(now, zone), zone).getTime() - end.getTime()) / DAY) };
}

export interface Recovery { state: RecoveryState; reason: 'work_open' | 'days_missing' | 'not_proven' | 'other_basis' | 'finding_superseded' | null; daysSince: number; finding: OutputFinding | null }
/** What the readings show after the work. As many whole days as the finding had, from the day after the order was closed: the day of the work itself
 *  belongs to neither side. */
export async function recoveryOf(q: Queryable, s: Row, before: OutputFinding, completedAt: Date | null, now: Date, stillHolds = true): Promise<Recovery> {
  const none = (reason: Recovery['reason'], daysSince = 0, finding: OutputFinding | null = null): Recovery => ({ state: 'unknown', reason, daysSince, finding });
  if (!stillHolds) return none('finding_superseded');
  if (!completedAt) return none('work_open');
  const zone = before.timeZone, from = after(localDate(completedAt, zone), zone), end = await lastWholeDay(q, s.id, zone, now);
  const read = end ? Math.max(0, Math.round((end.getTime() - from.getTime()) / DAY)) : 0;
  if (read < before.days) return none('days_missing', read);
  const finding = await outputOf(q, s, from, daysAfter(from, before.days, zone), now);
  if (finding.status === 'unknown') return none('not_proven', read, finding);
  if (finding.basis !== before.basis) return none('other_basis', read, finding); // a performance ratio and a share of an estimate are not the same measure
  return { state: finding.status === 'normal' ? 'restored' : 'not_restored', reason: null, daysSince: read, finding };
}

// ── The words ──
const n = (v: number, digits = 0) => v.toLocaleString('en-GB', { maximumFractionDigits: digits });
/** One decimal. 89.96 % does not become the 90 % at which the mark is, nor 94.96 % the 95 % that are needed. */
export const share = (v: number, mark = MIN_COVERAGE) => { const r = Math.round(v * 1000) / 10; return `${n(v < mark - 1e-9 && r >= mark * 100 ? Math.floor(v * 1000) / 10 : r, 1)} %`; };
const kwh = (v: number) => `${n(v, v < 100 ? 1 : 0)} kWh`;
export const span = (f: Pick<OutputFinding, 'firstDay' | 'lastDay'>) => (f.firstDay === f.lastDay ? `On ${day(f.firstDay)}` : `From ${day(f.firstDay)} to ${day(f.lastDay)}`);
const READ: Record<string, string> = { simulated: 'the readings are simulated', reported: 'the readings come from a file or a portal, not from the meter itself', measured: 'the readings were measured', calculated: 'the readings are calculated', estimated: 'the readings are estimates' };
const BRIEFLY: Record<string, string> = { simulated: 'simulated readings', reported: 'readings from a file or a portal', measured: 'measured readings', calculated: 'calculated readings', estimated: 'estimated readings' };
export const sourceText = (f: Pick<OutputFinding, 'source' | 'coverage'>) => `${(READ[f.source] ?? 'the origin of the readings is not known').replace(/^t/, 'T')}${f.coverage == null ? '' : `; generation was read in ${share(f.coverage)} of the daylight`}.`;
const YIELD = 'The expected output is an estimate from the reference yield of the facility and does not know the weather of these days', RATIO = 'The performance ratio allows for the sunlight that was measured on site, not for the temperature of the modules';
export const limitationsOf = (f: OutputFinding): string[] => [f.basis === 'irradiance-adjusted' ? RATIO : YIELD, 'Low output is not a fault: nothing in the readings shows the cause',
  ...(f.alarms == null ? ['Tropos receives no alarms from the equipment of this facility'] : [])];

/** What was measured, as one sentence that cannot be read without what it rests on. */
export function outputText(f: OutputFinding): string {
  if (f.status === 'unknown') return `${span(f)} it is not known whether the output was low: ${WHY[f.reason!](f)}.`;
  const basis = `${BRIEFLY[f.source] ?? 'readings of unknown origin'}, ${share(f.coverage!)} of the daylight read`;
  if (f.basis === 'irradiance-adjusted') return `${span(f)} the performance ratio was ${f.ratio!.toFixed(2)} (allowing for the sunlight measured on site; ${basis}). Tropos marks a facility below 0.75.`;
  return `${span(f)} the facility generated ${kwh(f.generationKwh!)}, ${share(f.ratio!, 0.9)} of the ${kwh(f.expectedKwh!)} expected (an estimate that does not know the weather; ${basis}). Tropos marks a facility below 90 %.`;
}
const WHY: Record<OutputReason, (f: OutputFinding) => string> = {
  not_in_service: () => 'the facility was not in service',
  too_new: (f) => `the facility was not in service on all of these ${f.days} days`,
  no_readings: () => 'no generation was read',
  no_expectation: () => 'the size or the reference yield of the facility is not recorded, so nothing says what to expect',
  generation_gaps: (f) => `generation was read in ${share(f.coverage ?? 0)} of the daylight, and ${MIN_COVERAGE * 100} % is needed`,
  readings_contradict: () => 'the readings contradict each other, so none of them can be relied on until somebody has compared them with the meters',
};
export function recoveryText(r: Recovery, before: OutputFinding): string {
  const f = r.finding;
  if (r.state !== 'unknown') return `${r.state === 'restored' ? 'Since the work the output is not below the mark any more.' : 'Since the work the output is still below the mark.'} ${outputText(f!)} ${r.state === 'restored' ? 'This does not show that the work was the cause.' : 'This does not show that the work was wrong.'}`;
  const start = 'It is not known whether the output has recovered: ';
  if (r.reason === 'work_open') return `${start}the work order is not closed.`;
  if (r.reason === 'days_missing') return `${start}${before.days} whole days with readings are needed after the day on which the work order was closed, and there ${r.daysSince === 1 ? 'is 1' : `are ${r.daysSince}`}.`;
  if (r.reason === 'other_basis') return `${start}sunlight was measured on one side of the work only, and the two results cannot be compared.`;
  if (r.reason === 'finding_superseded') return `${start}with the readings that Tropos holds now, the output was not shown to be low before the work.`;
  return `${start}${WHY[f!.reason!](f!)}.`;
}

type Draft = Omit<EvidenceStatement, 'id'> & { slug: string };
/** Everything Tropos is prepared to say about a finding. `where`: only what can be looked at on site, or also what is decided at a desk. */
export function outputStatements(f: OutputFinding, ref: string, where: 'desk' | 'site'): Draft[] {
  // A cause or a check does not come from the readings: it is general knowledge, offered because of what they show.
  const say = (slug: string, kind: Draft['kind'], text: string, uncertainty: string): Draft => ({ slug, kind, text, evidence: [ref], source: kind === 'observation' ? sourceText(f) : 'General knowledge about solar plants, offered because of this finding.', uncertainty });
  const out = [say('value:output', 'observation', outputText(f), f.status === 'unknown' ? 'Not enough is known for a finding.' : `${f.basis === 'irradiance-adjusted' ? RATIO : YIELD}.`)];
  if (f.status === 'below') {
    if (f.alarms) out.push(say('value:alarms', 'observation', `In these days ${f.alarms} major or critical alarm${f.alarms === 1 ? ' was' : 's were'} active (as the equipment reported). That an alarm explains the output is not shown.`, 'An alarm is the message of the equipment, not a finding of a person.'));
    // With measured sunlight a dull week does not explain a low performance ratio.
    for (const [id, text] of Object.entries(CAUSES.lower_output!)) if (!(id === 'weather' && f.basis === 'irradiance-adjusted') && !(id === 'reference' && f.basis === 'irradiance-adjusted'))
      out.push(say(`cause:${id}`, 'hypothesis', `Possible, not confirmed: ${text}.`, 'Nothing recorded here points to one of them more than to the others.'));
    for (const [id, text] of Object.entries(CHECKS.lower_output)) if (where === 'desk' || id !== 'reference') out.push(say(`check:${id}`, 'check', `Worth checking: ${text}.`, 'What may be touched, and how, is decided by the qualified person on site.'));
  }
  if (f.status === 'unknown' && (f.reason === 'generation_gaps' || f.reason === 'no_readings' || f.reason === 'readings_contradict'))
    for (const [id, text] of Object.entries(CHECKS.missing_readings)) if (where === 'desk' || id === 'meter') out.push(say(`check:${id}`, 'check', `Worth checking: ${text}.`, 'A suggestion. The readings do not say why they are missing or wrong.'));
  return out;
}
/** What the evidence cannot tell, said whether or not somebody asks. */
export function outputUnknowns(f: OutputFinding): string[] {
  return ['The cause. The readings show how much was generated, not why.', ...(f.basis === 'expected-yield' ? ['How much of it was the weather: no sunlight was measured on site.'] : []),
    ...(f.alarms == null ? ['Whether the equipment reported a fault: Tropos receives no alarms from this facility.'] : []), 'Whether the installation is safe to touch. Nothing here says so.'];
}
