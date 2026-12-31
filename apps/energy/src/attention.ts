// B54 (C.10.3B): one answer to "which facilities need somebody, and why". The portfolio used to know alarms, output and
// data; Maintenance knew work, findings and serious alarms. On the same day they named different facilities.
// Only what Tropos Core returned is a reason, and each reason names its evidence. No fault is inferred.
import { onlyNightsMissing, type EnergySiteSummaryDto } from '@tropos/shared';
import { onDay } from './dates';

/** A facility in the maintenance overview (GET /v1/energy/maintenance/portfolio, `attention`). */
export interface SiteWork { siteId: string; siteName: string; organisation: string; overdue: number; dueSoon: number; severeFindings: number; /** Open work of somebody who lost access (C.11H). */ withoutAccess?: number; openAlarms: { critical: number; major: number; minor: number } }
export type Attention = { level: 'investigate' | 'watch'; reasons: string[] };
type Summary = Pick<EnergySiteSummaryDto, 'lifecycle' | 'openAlarms' | 'underperformance' | 'dataCompleteness' | 'generationKwh'> & Partial<Pick<EnergySiteSummaryDto, 'recentLow'>> & ByFile;
type ByFile = Partial<Pick<EnergySiteSummaryDto, 'dataByFile' | 'latestIntervalAt' | 'period' | 'commissionedOn' | 'daylightCompleteness'>>;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The share of the readings that were expected. Where they come by file, up to the last one that came: the days after it wait for the next
 *  file and are not a gap (C.10.8). */
export function received(s: Pick<EnergySiteSummaryDto, 'dataCompleteness'> & ByFile, share = s.dataCompleteness): number | null {
  if (share == null || !s.dataByFile || !s.latestIntervalAt || !s.period) return share;
  const to = Date.parse(s.period.to), from = Math.max(Date.parse(s.period.from), s.commissionedOn ? Date.parse(s.commissionedOn) : 0), last = Date.parse(s.latestIntervalAt) + 900_000;
  return last <= from || to <= from ? share : Math.min(1, share * (to - from) / (Math.min(last, to) - from));
}
/** Every reading of the day came and none of the night (C.10.9): the source works like that, and there is nothing to repair. */
export const nightsOnly = (s: Pick<EnergySiteSummaryDto, 'dataCompleteness'> & ByFile) => onlyNightsMissing(received(s), received(s, s.daylightCompleteness ?? null));

type Low = NonNullable<EnergySiteSummaryDto['recentLow']>;
export const share7 = (r: Low) => (r.basis === 'irradiance-adjusted' ? `performance ratio ${Math.round(r.ratio * 100)} %` : `${Math.floor(r.ratio * 100)} % of expected`);
/** Which days a figure of the last week is about: 5 Oct 2026 to 11 Oct 2026. They end with the last file, not today. */
export const days7 = (r: Low) => `${onDay(r.firstDay)} to ${onDay(r.lastDay)}`;

/** Why somebody should look at this facility. null = nothing to act on. A planned facility can have work, never low output. */
export function attentionOf(s: Summary | undefined, w?: SiteWork): Attention | null {
  const serious: string[] = [], rest: string[] = [];
  if (w?.overdue) serious.push(`${many(w.overdue, 'job')} overdue`);
  const alarms = Math.max(s?.lifecycle === 'planned' ? 0 : s?.openAlarms ?? 0, w ? w.openAlarms.critical + w.openAlarms.major + w.openAlarms.minor : 0);
  if (alarms) serious.push(many(alarms, 'open alarm'));
  if (w?.severeFindings) serious.push(`${many(w.severeFindings, 'open critical or major finding')}`);
  if (s && s.lifecycle !== 'planned') {
    // With measured sunlight the finding is a performance ratio, not a share of the expected generation (C.10.1).
    const u = s.underperformance;
    const why = u ? (u.basis === 'irradiance-adjusted' ? `performance ratio ${Math.round(u.ratio * 100)} % (adjusted for the sunlight received)` : `generation ${Math.round(u.ratio * 100)} % of the expected-yield estimate`) : '';
    // A good month hides a bad week: what the last seven whole days show counts as well (stage 6A).
    const low = s.recentLow, week = low ? `generation ${share7(low)}, ${days7(low)}` : '';
    if (u?.severity === 'investigate') serious.push(why); else if (low?.severity === 'investigate') serious.push(week); else if (low) rest.push(week); else if (u?.severity === 'watch') rest.push(why);
    if (s.generationKwh == null) rest.push('no generation data in the period');
    else { const share = received(s); if (share != null && share < 0.9 && !nightsOnly(s)) rest.push(`readings received ${Math.round(share * 100)} %${s.dataByFile ? ' up to the last file' : ''}`); }
  }
  if (w?.withoutAccess) rest.push(`${many(w.withoutAccess, 'job')} assigned to somebody without access`);
  if (w?.dueSoon) rest.push(`${many(w.dueSoon, 'job')} due within 7 days`);
  return serious.length || rest.length ? { level: serious.length ? 'investigate' : 'watch', reasons: [...serious, ...rest] } : null;
}

export interface Row { id: string; name: string; owner: string; attention: Attention; tab: 'maintenance' | 'performance' }
/** Every facility that needs somebody, most urgent first. `ids`: only these (the filter of the page that asks). */
export function attentionList(sites: (Summary & { id: string; name: string; portfolio: string })[], work: SiteWork[], ids?: Set<string>): Row[] {
  const byId = new Map(sites.map((s) => [s.id, s])), workOf = new Map(work.map((w) => [w.siteId, w]));
  const rank = (id: string) => { const w = workOf.get(id); return (w ? w.overdue * 10 + w.openAlarms.critical * 8 + w.openAlarms.major * 4 + w.severeFindings * 3 + (w.withoutAccess ?? 0) * 3 + w.dueSoon : 0) + (byId.get(id)?.openAlarms ?? 0); };
  return [...new Set([...byId.keys(), ...workOf.keys()])].filter((id) => !ids || ids.has(id)).flatMap((id): Row[] => {
    const s = byId.get(id), w = workOf.get(id), attention = attentionOf(s, w);
    // The link goes to where the first reason can be dealt with.
    return attention ? [{ id, name: s?.name ?? w!.siteName, owner: s?.portfolio ?? w!.organisation, attention, tab: w?.overdue || w?.severeFindings || w?.dueSoon || w?.withoutAccess || s?.openAlarms ? 'maintenance' : 'performance' }] : [];
  }).sort((a, b) => Number(b.attention.level === 'investigate') - Number(a.attention.level === 'investigate') || rank(b.id) - rank(a.id) || a.name.localeCompare(b.name));
}
