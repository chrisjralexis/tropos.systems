// Was the output of a facility low, and has it recovered? (Tropos Energy; Stage 2, ADR-0013, docs/119-shared-intelligence.md §4)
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
import { CAUSES } from './ai-statements';
import { countable } from './energy-basis';
import { lifecycleAt, serviceOf, summarise } from '../modules/energy';
import { day } from './report-words';
import { batteryDays, EQUIPMENT_SQL } from './equipment';
import { solarDaysOf } from './solar-use-sql';

type Row = Record<string, unknown>;
const DAY = 86_400_000, QUARTER = 900_000;
export const OUTPUT_METHOD = `${ENERGY_METHODOLOGY} · output check 1`;
export type OutputReason = 'no_service_date' | 'not_in_service' | 'too_new' | 'no_readings' | 'no_expectation' | 'generation_gaps' | 'readings_contradict' | 'desk';
/** Reasons that lie in what is recorded about the facility, and not in its readings. */
const RECORDED: readonly OutputReason[] = ['no_service_date', 'not_in_service', 'too_new', 'no_expectation'];
/** A service company is not told what the customer recorded or changed at a desk. */
export const forCompany = (f: OutputFinding): OutputFinding => (f.reason && RECORDED.includes(f.reason) ? { ...f, reason: 'desk' } : f);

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
  /** Why no performance ratio was made of the sunlight: it was measured in some of the quarter hours only, or read as zero throughout. null: none was
   *  measured, or the ratio was used. */
  sunlight: 'part' | 'zero' | null;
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

/** Readings that contradict each other prove nothing about the generation either (docs/53 §2a). */
function contradicts(read: Awaited<ReturnType<typeof solarDaysOf>> extends Map<string, infer D> ? D | undefined : never, battery: ReturnType<typeof batteryDays>, s: Row, service: ReturnType<typeof serviceOf>, generationKwh: number, now: Date): boolean {
  const zone = String(s.timezone ?? 'UTC'), use = read ? solarUse(read, { battery, kwp: Number(s.dc_kwp ?? 0), first: localDate(service.from, zone), expected: expectedBy(service, now, zone) }).selfConsumption : null;
  if (use && withheld(use) && (use.reason === 'readings_contradict' || use.reason === 'export_above_sources')) return true;
  // A negative reading is a fault and not a small output. No import stores one; the sums of a day leave it out, the total of the page does not.
  return Math.abs((read ?? []).reduce((a, d) => a + d.gen, 0) - generationKwh) > 1e-3;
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
  const sun = site!.underperformance?.basis === 'irradiance-adjusted' ? null : (await q.query<{ total: number | null }>('SELECT sum(poa_irradiation_kwh_m2)::float8 AS total FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= $2 AND interval_start < $3', [s.id, base.from, base.to])).rows[0]!.total;
  const sunlight: OutputFinding['sunlight'] = sun == null ? null : sun > 0 ? 'part' : 'zero';
  const none = (reason: OutputReason): OutputFinding => ({ ...base, status: 'unknown', severity: null, reason, basis: null, ratio: null, generationKwh: site!.generationKwh, expectedKwh: null, coverage, source: site!.provenance.generation, alarms, sunlight });
  if (!s.commissioned_on) return none('no_service_date'); // its readings are kept and counted nowhere (docs/53 §1)
  if (service.days <= 0 || lifecycleAt(s, to, now) === 'planned') return none('not_in_service');
  if (Math.round(service.days) < days) return none('too_new');
  if (site!.generationKwh == null) return none('no_readings');
  if (!(full > 0)) return none('no_expectation');
  if (coverage! < MIN_COVERAGE - 1e-9) return none('generation_gaps');
  const battery = batteryDays((await q.query<Row>(`SELECT ${EQUIPMENT_SQL} FROM energy_devices d WHERE d.energy_site_id=$1`, [s.id])).rows), read = (await solarDaysOf(q, [{ id: s.id as string, from: service.from, to: service.to, timeZone: zone, battery }])).get(s.id as string);
  if (contradicts(read, battery, s, service, site!.generationKwh, now)) return none('readings_contradict');
  const u = site!.underperformance;
  if (!u) return none('no_expectation');
  return { ...base, status: u.severity === 'none' ? 'normal' : 'below', severity: u.severity === 'none' ? null : u.severity as 'investigate' | 'watch', reason: null, basis: u.basis as OutputFinding['basis'], ratio: Math.round(u.ratio * 1e6) / 1e6,
    generationKwh: Math.round(site!.generationKwh * 1000) / 1000, expectedKwh: Math.round(site!.expectedKwh * 1000) / 1000, coverage, source: site!.provenance.generation, alarms, sunlight };
}

export interface CurrentOutput { finding: OutputFinding | null; /** Days between the end of the finding and today. */ behind: number }
/** The last whole days that were read. null: nothing was ever read. */
export async function currentOutput(q: Queryable, s: Row, now: Date): Promise<CurrentOutput> {
  const zone = String(s.timezone ?? 'UTC'), end = await lastWholeDay(q, s.id, zone, now);
  if (!end) return { finding: null, behind: 0 };
  return { finding: await outputOf(q, s, daysBefore(end, OUTPUT_DAYS, zone), end, now), behind: Math.round((startOf(localDate(now, zone), zone).getTime() - end.getTime()) / DAY) };
}

export type RecentLow = { ratio: number; basis: string; severity: 'watch' | 'investigate'; firstDay: string; lastDay: string };
/** Which of these facilities were low in the last days that were read (stage 6A). The page of a month said 91 % and "nothing needs attention" in a week that
 *  gave 66 %. One sum for all facilities whose readings end on the same day; only where that is below the mark are the other conditions of the output check asked. */
export async function recentlyLow(q: Queryable, sites: { row: Row; latest: string | null | undefined }[], now: Date): Promise<Map<string, RecentLow>> {
  const out = new Map<string, RecentLow>(), windows = new Map<string, { from: Date; to: Date; rows: Row[] }>();
  for (const { row, latest } of sites) {
    if (!latest || !row.commissioned_on || lifecycleAt(row, now, now) !== 'operating') continue;
    const zone = String(row.timezone ?? 'UTC'), t = new Date(latest).getTime(), today = startOf(localDate(now, zone), zone), date = localDate(new Date(t), zone);
    // As lastWholeDay(), from the time that is known already.
    const end = new Date(Math.min(today.getTime(), (localHour(t + QUARTER, zone) >= DAYLIGHT_HOURS.to || localDate(new Date(t + QUARTER), zone) !== date ? after(date, zone) : startOf(date, zone)).getTime())), key = `${zone} ${end.getTime()}`;
    const w = windows.get(key) ?? { from: daysBefore(end, OUTPUT_DAYS, zone), to: end, rows: [] }; w.rows.push(row); windows.set(key, w);
  }
  // The same conditions as outputOf(), asked for all of them together: in a week of cloud every facility of a portfolio can be low.
  for (const w of windows.values()) {
    const rows = new Map(w.rows.map((r) => [r.id as string, r])), zone = String(w.rows[0]!.timezone ?? 'UTC');
    const low = (await summarise(q, w.rows, w.from, w.to, now)).flatMap((s) => { const r = rows.get(s.id)!, service = serviceOf(r, w.from, w.to), full = expectedGenerationKwh(Number(r.dc_kwp ?? 0), Number(r.ref_yield_kwh_per_kwp_day ?? 0) * OUTPUT_DAYS);
      return s.underperformance && s.underperformance.severity !== 'none' && s.generationKwh != null && Math.round(service.days) >= OUTPUT_DAYS && full > 0 && s.expectedKwh / full >= MIN_COVERAGE - 1e-9 ? [{ s, r, service, u: s.underperformance }] : []; });
    if (!low.length) continue;
    const devices = (await q.query<Row>(`SELECT d.energy_site_id, ${EQUIPMENT_SQL} FROM energy_devices d WHERE d.energy_site_id = ANY($1)`, [low.map((x) => x.s.id)])).rows, batteries = new Map(low.map((x) => [x.s.id, batteryDays(devices.filter((d) => d.energy_site_id === x.s.id))]));
    const read = await solarDaysOf(q, low.map((x) => ({ id: x.s.id, from: x.service.from, to: x.service.to, timeZone: zone, battery: batteries.get(x.s.id)! })));
    for (const x of low) if (!contradicts(read.get(x.s.id), batteries.get(x.s.id)!, x.r, x.service, x.s.generationKwh!, now))
      out.set(x.s.id, { ratio: Math.round(x.u.ratio * 1e6) / 1e6, basis: x.u.basis, severity: x.u.severity as 'watch' | 'investigate', firstDay: localDate(w.from, zone), lastDay: localDate(new Date(w.to.getTime() - 1), zone) });
  }
  return out;
}

export interface Recovery { state: RecoveryState; reason: 'work_open' | 'days_missing' | 'not_proven' | 'other_basis' | 'finding_superseded' | null; daysSince: number;
  /** The days that the answer rests on. */ finding: OutputFinding | null;
  /** The last whole days that were read, where they are others, also when they cannot be judged or are judged by another measure. */ latest: OutputFinding | null;
  /** The output was not low before the order was closed: these days. */ already: OutputFinding | null }
/** What the readings show after the work: as many whole days as the finding had, from the day after the order was closed. The day of the work itself
 *  belongs to neither side. When these days cannot be judged, the last ones count. Each answer names its days: it is not said that it is so today. */
export async function recoveryOf(q: Queryable, s: Row, before: OutputFinding, completedAt: Date | null, now: Date, stillHolds = true): Promise<Recovery> {
  const none = (reason: Recovery['reason'], daysSince = 0, finding: OutputFinding | null = null): Recovery => ({ state: 'unknown', reason, daysSince, finding, latest: null, already: null });
  if (!stillHolds) return none('finding_superseded');
  if (!completedAt) return none('work_open');
  const zone = before.timeZone, closed = localDate(completedAt, zone), from = after(closed, zone), end = await lastWholeDay(q, s.id, zone, now);
  const read = end ? Math.max(0, Math.round((end.getTime() - from.getTime()) / DAY)) : 0;
  if (read < before.days) return none('days_missing', read);
  const first = await outputOf(q, s, from, daysAfter(from, before.days, zone), now), last = read > before.days ? await outputOf(q, s, daysBefore(end!, before.days, zone), end!, now) : null;
  const says = (f: OutputFinding | null) => f != null && f.status !== 'unknown' && f.basis === before.basis; // a performance ratio and a share of an estimate are not the same measure
  const finding = says(first) || !says(last) ? first : last!;
  if (!says(finding)) return none(finding.status === 'unknown' ? 'not_proven' : 'other_basis', read, finding);
  const latest = last && last !== finding ? last : null, day0 = startOf(closed, zone), earlier = daysBefore(day0, before.days, zone);
  const prior = earlier.getTime() >= new Date(before.to).getTime() ? await outputOf(q, s, earlier, day0, now) : null;
  return { state: latest && latest.status !== 'unknown' && latest.status !== finding.status ? 'changed' : finding.status === 'normal' ? 'restored' : 'not_restored', reason: null, daysSince: read, finding, latest, already: prior && says(prior) && prior.status === 'normal' ? prior : null };
}
/** What was changed since a finding was kept, in words; null when it is the same. A corrected yield is not a corrected reading. */
export function changeOf(was: OutputFinding, is: OutputFinding, company = false): string | null {
  const differ = (a: number | null, b: number | null) => (a == null || b == null ? a !== b : Math.abs(a - b) > 1e-3 * Math.max(1, Math.abs(a))), full = (f: OutputFinding) => (f.expectedKwh != null && f.coverage ? f.expectedKwh / f.coverage : null);
  const recorded = company ? 'something that Tropos holds about the facility was changed' : 'the recorded size, reference yield or time of service of the facility was changed';
  // Without a time of service or a size no reading is counted: the sums are empty, and nobody touched a reading.
  if (was.reason !== is.reason && [was.reason, is.reason].some((x) => x && RECORDED.includes(x))) return recorded;
  const readings = differ(was.generationKwh, is.generationKwh) || differ(was.coverage, is.coverage) || was.source !== is.source || (was.basis !== is.basis && is.basis != null) || (was.basis === 'irradiance-adjusted' && differ(was.ratio, is.ratio) && !differ(full(was), full(is)));
  const expected = is.status !== 'unknown' && differ(full(was), full(is)), other = !readings && !expected && was.status !== is.status;
  // The generation is the same, and the other meters or the battery beside it are not: that is no change of the size of the facility.
  if (other && [was.reason, is.reason].includes('readings_contradict')) return `readings were added or corrected, or ${company ? 'something that Tropos holds about the facility' : 'the recorded equipment'} was changed`;
  const what = [readings && 'readings were added or corrected', (expected || other) && recorded].filter(Boolean);
  return what.length ? what.join(', and ') : null;
}

// ── The words ──
const n = (v: number, digits = 0) => v.toLocaleString('en-GB', { maximumFractionDigits: digits });
/** One decimal. 89.96 % does not become the 90 % at which the mark is, nor 94.96 % the 95 % that are needed. */
export const share = (v: number, mark = MIN_COVERAGE) => { const r = Math.round(v * 1000) / 10; return `${n(v < mark - 1e-9 && r >= mark * 100 ? Math.floor(v * 1000) / 10 : r, 1)} %`; };
const kwh = (v: number) => `${n(v, v < 100 ? 1 : 0)} kWh`;
/** Two decimals, or three where two would say that it is at the mark. */
const ratioText = (v: number) => (v < 0.75 - 1e-9 && Math.round(v * 100) >= 75 ? (Math.floor(v * 1000) / 1000).toFixed(3) : v.toFixed(2));
const dates = (f: Pick<OutputFinding, 'firstDay' | 'lastDay'>) => (f.firstDay === f.lastDay ? day(f.firstDay) : `${day(f.firstDay)} to ${day(f.lastDay)}`);
export const span = (f: Pick<OutputFinding, 'firstDay' | 'lastDay'>) => (f.firstDay === f.lastDay ? `On ${day(f.firstDay)}` : `From ${day(f.firstDay)} to ${day(f.lastDay)}`);
/** The source is the weakest one among the readings, so a part of them is enough for it (stage 5). */
const READ: Record<string, string> = { simulated: 'the readings, or a part of them, are simulated', reported: 'the readings come from a file or a portal, not from the meter itself', measured: 'the readings were measured', calculated: 'the readings, or a part of them, are calculated', estimated: 'the readings, or a part of them, are estimates' };
const BRIEFLY: Record<string, string> = { simulated: 'simulated readings', reported: 'readings from a file or a portal', measured: 'measured readings', calculated: 'calculated readings', estimated: 'estimated readings' };
export const sourceText = (f: Pick<OutputFinding, 'source' | 'coverage'>) => `${(READ[f.source] ?? 'the origin of the readings is not known').replace(/^t/, 'T')}${f.coverage == null ? '' : `; generation was read in ${share(f.coverage)} of the daylight`}.`;
const YIELD = 'The expected output is an estimate from the reference yield of the facility and does not know the weather of these days', RATIO = 'The performance ratio allows for the sunlight that was measured on site, not for the temperature of the modules';
export const limitationsOf = (f: OutputFinding): string[] => [f.basis === 'irradiance-adjusted' ? RATIO : YIELD, 'Low output is not a fault: nothing in the readings shows the cause',
  ...(f.alarms == null ? ['The alarms of the equipment of this facility do not reach Tropos'] : [])];

/** What was measured, as one sentence that cannot be read without what it rests on. */
export function outputText(f: OutputFinding): string {
  if (f.status === 'unknown') return `${span(f)} it is not known whether the output was low: ${WHY[f.reason!](f)}.`;
  const basis = `${BRIEFLY[f.source] ?? 'readings of unknown origin'}, ${share(f.coverage!)} of the daylight read`;
  const mark = (at: string) => (f.status === 'below' ? `Tropos marks a facility below ${at}.` : `Tropos marks a facility only below ${at}; this one is not marked.`);
  if (f.basis === 'irradiance-adjusted') return `${span(f)} the performance ratio was ${ratioText(f.ratio!)} (allowing for the sunlight measured on site; ${basis}). ${mark('0.75')}`;
  return `${span(f)} the facility generated ${kwh(f.generationKwh!)}, ${share(f.ratio!, 0.9)} of the ${kwh(f.expectedKwh!)} expected (an estimate that does not know the weather; ${basis}). ${mark('90 %')}`;
}
const WHY: Record<OutputReason, (f: OutputFinding) => string> = {
  no_service_date: () => 'the facility has no date of service, so its readings are not counted',
  not_in_service: () => 'by its recorded dates the facility was not in service',
  too_new: (f) => `the facility was not in service on all of these ${f.days} days`,
  no_readings: () => 'no generation was read',
  desk: () => 'something that is recorded about the facility has to be looked at first, by those who keep its records',
  no_expectation: () => 'the size or the reference yield of the facility is not recorded, so nothing says what to expect',
  generation_gaps: (f) => `generation was read in ${share(f.coverage ?? 0)} of the daylight, and ${MIN_COVERAGE * 100} % is needed`,
  readings_contradict: () => 'the readings contradict each other, so none of them can be relied on until somebody has compared them with the meters',
};
export function recoveryText(r: Recovery, before: OutputFinding): string {
  const f = r.finding;
  if (r.state !== 'unknown') {
    const normal = f!.status === 'normal', was = (x: OutputFinding) => (x.status === 'normal' ? 'not below the mark' : 'below the mark');
    const other = r.latest != null && r.latest.basis !== f!.basis; // sunlight is measured throughout on one side only
    return [`In ${r.latest || r.daysSince === f!.days ? `the ${f!.days} whole days after the order was closed` : `the last ${f!.days} whole days that were read since the order was closed`} the output was ${was(f!)}.`, outputText(f!),
      !r.already ? '' : normal ? `It was not below the mark before the order was closed either (${dates(r.already)}).` : `Before the order was closed it had not been below the mark (${dates(r.already)}).`,
      !r.latest ? '' : r.latest.status === 'unknown' ? `Whether it is still so cannot be told. ${outputText(r.latest)}` : r.latest.status === f!.status ? `The last ${f!.days} whole days that were read say the same (${dates(r.latest)}${other ? `, by another measure: ${r.latest.basis === 'irradiance-adjusted' ? `a performance ratio of ${ratioText(r.latest.ratio!)}` : `${share(r.latest.ratio!, 0.9)} of the output expected`}` : ''}).` : `${other ? `The last ${f!.days} whole days that were read were judged by another measure, and it says otherwise.` : 'That is not so any more.'} ${outputText(r.latest)}`,
      normal ? 'This does not show that the work was the cause.' : 'This does not show why.'].filter(Boolean).join(' ');
  }
  const start = 'It is not known whether the output has recovered: ';
  if (r.reason === 'work_open') return `${start}the work order is not closed.`;
  if (r.reason === 'days_missing') return `${start}${before.days} whole days with readings are needed after the day on which the work order was closed, and there ${r.daysSince === 1 ? 'is 1' : `are ${r.daysSince}`}.`;
  if (r.reason === 'other_basis') return `${start}sunlight was measured throughout on one side of the work only, and the two results cannot be compared.`;
  if (r.reason === 'finding_superseded') return `${start}with what Tropos holds now, the output is not shown to have been low before the work.`;
  return `${start}${WHY[f!.reason!](f!)}.`;
}

type Draft = Omit<EvidenceStatement, 'id'> & { slug: string };
/** What a person could look at. No instruction about equipment, and nothing that this evidence says is not there to compare with. */
const LOOK = { modules: 'look at the modules for dirt, shading or damage, from where you may safely stand', meter: 'compare the generation reading with the meter on site', alarms: 'read the messages of the inverter on its display or in its portal; they do not reach Tropos',
  irradiance: 'measure the sunlight on site, or take it from a nearby station, and compare it with the output', reference: 'ask an engineer whether the reference yield suits this site' };
const LOOK_FOR_READINGS = { meter: 'compare the readings with the utility meter', times: 'find out when readings are missing and whether the site was connected at those times' };
const NO_PERMISSION = 'This is no permission to open, touch, climb or switch. The safety rules and permits of your company apply.';
export const alarmStatement = (ref: string, text: string): Draft => ({ slug: 'value:alarms', kind: 'observation', text, evidence: [ref], source: 'The alarms that the equipment sent to Tropos.', uncertainty: 'An alarm is the message of the equipment, not a finding of a person.' });
/** Everything Tropos is prepared to say about a finding. `where`: only what can be looked at on site, or also what is decided at a desk. */
export function outputStatements(f: OutputFinding, ref: string, where: 'desk' | 'site'): Draft[] {
  // A cause or a check does not come from the readings: it is general knowledge, offered because of what they show.
  const say = (slug: string, kind: Draft['kind'], text: string, uncertainty: string): Draft => ({ slug, kind, text, evidence: [ref], source: kind === 'observation' ? sourceText(f) : 'General knowledge about solar plants, offered because of this finding.', uncertainty });
  const measured = f.basis === 'irradiance-adjusted', out = [say('value:output', 'observation', outputText(f), f.status === 'unknown' ? 'Not enough is known for a finding.' : `${measured ? RATIO : YIELD}.`)];
  // Whatever the output was: a facility can be above the mark with an alarm that somebody has to look at.
  if (f.alarms) out.push(alarmStatement(ref, `In these days ${f.alarms} major or critical alarm${f.alarms === 1 ? ' was' : 's were'} active (as the equipment reported). ${f.status === 'normal' ? 'The output says nothing about such an alarm: somebody has to look at it.' : 'That an alarm explains the output is not shown.'}`));
  if (f.status === 'below') {
    // With measured sunlight a dull week does not explain a low performance ratio.
    for (const [id, text] of Object.entries(CAUSES.lower_output!)) if (!measured || (id !== 'weather' && id !== 'reference')) out.push(say(`cause:${id}`, 'hypothesis', `Possible, not confirmed: ${text}.`, 'The readings alone do not show whether this applies.'));
    for (const [id, text] of Object.entries(LOOK)) if ((id !== 'reference' || (where === 'desk' && !measured)) && (id !== 'irradiance' || !measured) && (id !== 'alarms' || f.alarms == null)) out.push(say(`check:${id}`, 'check', `Worth checking: ${text}.`, NO_PERMISSION));
  }
  if (f.status === 'unknown' && (f.reason === 'generation_gaps' || f.reason === 'no_readings' || f.reason === 'readings_contradict'))
    for (const [id, text] of Object.entries(LOOK_FOR_READINGS)) if (where === 'desk' || id === 'meter') out.push(say(`check:${id}`, 'check', `Worth checking: ${text}.`, `The readings do not say why they are missing or wrong. ${NO_PERMISSION}`));
  return out;
}
/** What has been read since a finding, for whoever is about to go there. null: the finding holds the last day that was read, and that was yesterday. */
export function sinceStatement(f: OutputFinding, c: CurrentOutput, ref: string): Draft | null {
  const last = c.finding; if (!last) return null;
  const about = (text: string, source: string, uncertainty: string): Draft => ({ slug: 'value:latest', kind: 'observation', text, evidence: [ref], source, uncertainty });
  if (last.lastDay <= f.lastDay) return c.behind > 0 ? about(`Nothing is known of the days since ${day(f.lastDay)}: no whole day has been read.`, 'The readings that have arrived.', 'The output may have changed.') : null;
  const newer = Math.round((new Date(last.to).getTime() - new Date(f.to).getTime()) / DAY), behind = c.behind > 0 ? ` Nothing is known of the days after ${day(last.lastDay)}: no whole day has been read.` : '';
  const which = newer >= last.days ? `The last ${last.days} whole days that were read are later than the finding.` : `The last whole day that was read is ${day(last.lastDay)}, ${newer} day${newer === 1 ? '' : 's'} after the finding. The ${last.days} days up to it, some of them days of the finding as well, show this.`;
  return about(`${which} ${outputText(last)}${behind}`, sourceText(last), last.status === 'unknown' ? 'Not enough is known for a finding.' : 'What happens on the day of the visit is not in it.');
}
/** What the evidence cannot tell, said whether or not somebody asks. */
export function outputUnknowns(f: OutputFinding): string[] {
  return ['The cause. The readings show how much was generated, not why.', ...(f.basis === 'expected-yield' ? [f.sunlight === 'part' ? 'How much of it was the weather: sunlight was measured on site in a part of these days only, so no performance ratio can be made of it.' : f.sunlight === 'zero' ? 'How much of it was the weather: the sunlight was read as zero throughout, so it is not used.' : 'How much of it was the weather: no sunlight was measured on site.'] : []),
    ...(f.alarms == null ? ['Whether the equipment reported a fault: its alarms do not reach Tropos. Read them at the inverter.'] : []), 'Whether the installation is safe to touch. Nothing here says so.'];
}
