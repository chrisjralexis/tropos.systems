// Tropos Transition as a source of evidence (services/evidence.ts, docs/120): which reporting periods or submissions are incomplete, and which years of a
// jurisdiction can be compared with each other.
//
// It rests on the calculation of the quality page (services/transition-quality.ts) and on the rule that compares countries, so there is one rule. What a
// role may not see is not hinted at: a viewer and a contributor of another agency hear that something is not published, not that nobody submitted it.
// Contributions of businesses, with their disclosure thresholds and consent, are not read here at all; neither are other countries. No figure is given:
// the figures stand on their own pages, with their data basis. A release that was issued keeps its figures, whatever came after it.
import { PERIOD_QUESTIONS, type EvidenceRef } from '@tropos/shared';
import type { Deps } from '../modules/common';
import { only, type Draft, type Item, type Source } from './evidence';
import { many, named } from './evidence-words';
import { day, month } from './report-words';
import { comparableYears, jurisdictionToday, qualityOf, type TransitionRole, type YearOf } from './transition-quality';

export const KIND: Record<string, string> = { generation: 'generation', capacity: 'capacity', ev: 'electric vehicles', projects: 'project register', ndc: 'NDC tracker', policy: 'policy measures' };
const SHARES = [['re_generation_share', 'renewable share of generation'], ['re_capacity_share', 'renewable share of capacity']] as const;
const period = (p: string) => (p.length === 4 ? p : month(p));
/** What the rule for comparisons found, said of years. */
const DIFFERS: [RegExp, string][] = [[/^Periods are built/, 'some are built from one dataset for the year and others from twelve months'], [/^Methodology registers/, 'they were made under different versions of the methodology register'], [/^Indicator method/, 'the method of the indicator differs'], [/^Units/, 'the units differ'], [/^Synthetic/, 'synthetic and submitted data would be mixed']];
/** What is missing, year by year, the latest first: every year is named, so that none is hidden behind a number of others. */
function byPeriod(xs: { kind: string; period: string }[]): string {
  const years = [...new Set(xs.map((x) => x.period.slice(0, 4)))].sort().reverse();
  return years.map((y) => {
    const own = xs.filter((x) => x.period.startsWith(y)), whole = own.filter((x) => x.period.length === 4).map((x) => KIND[x.kind] ?? 'another dataset'), months = own.filter((x) => x.period.length === 7).map((x) => month(x.period)).reverse();
    return [...(whole.length ? [`${named(whole, 6)} ${y}`] : []), ...(months.length ? [`generation ${named(months, 3)}`] : [])].join(', ');
  }).join('; ');
}
const differs = (reasons: string[]) => named([...new Set(reasons.map((r) => DIFFERS.find(([x]) => x.test(r))?.[1] ?? 'they were not made in the same way'))], 5);

export function periodSource(deps: Deps): Source<Set<TransitionRole>> {
  const ctx = (userId: string) => ({ tenantIds: [] as string[], userId });
  return { product: 'transition', kind: 'periods', capability: 'transition_mrv',
    asks: { feature: 'transition.periods', budget: () => null, questions: {
      [PERIOD_QUESTIONS[0]]: { offer: only(/^value:(expected|overdue|returned|review:late|coverage)/, /^value:(review|excluded|revised)$/) },
      [PERIOD_QUESTIONS[1]]: { offer: only(/^compare:/, /^value:(revised|excluded)$/) } } },
    async authorise(p, id) {
      if (!/^[A-Z]{2}$/.test(id)) return null;
      const roles = (await deps.db.tx(ctx(p.userId), (q) => q.query<{ role: TransitionRole }>('SELECT role FROM transition_members WHERE user_id=$1 AND jurisdiction=$2', [p.userId, id]))).rows.map((r) => r.role);
      return roles.length ? new Set(roles) : null;
    },
    async read(p, id, roles) {
      const now = deps.now(), today = await jurisdictionToday(deps.db, id, now), r = await deps.db.tx(ctx(p.userId), (q) => qualityOf(q, { code: id, roles, today, includeSynthetic: deps.cfg.REPORTS_INCLUDE_SYNTHETIC === 'on' }));
      const ref = `transition.periods:${id}`, evidence = [ref], statements: Draft[] = [], say = (slug: string, kind: Draft['kind'], text: string, source: string, uncertainty: string) => statements.push({ slug, kind, text, evidence, source, uncertainty });
      const EXPECTED = 'The datasets published in Tropos Transition, compared with those expected for each period.', DEADLINE = 'The deadlines are illustrative until the institutions have agreed on them.', sees = roles.has('reviewer') || roles.has('publisher');
      const item = (d: { kind: string; period: string }) => `${KIND[d.kind] ?? 'another dataset'} ${period(d.period)}`, there = r.datasets.filter((d) => d.state === 'published').length, overdue = r.datasets.filter((d) => d.overdue), waiting = overdue.filter((d) => d.state.startsWith('in review')), back = overdue.filter((d) => d.state.startsWith('sent back')), absent = overdue.filter((d) => !waiting.includes(d) && !back.includes(d));
      const later = r.datasets.filter((d) => d.state !== 'published' && !d.overdue).length;
      say('value:expected', 'observation', !r.datasets.length ? 'Nothing has been published for this jurisdiction yet, so there is no period to judge.' : `Of ${many(r.datasets.length, 'dataset')} expected up to ${day(today)}, ${there} ${there === 1 ? 'is' : 'are'} published, ${overdue.length} ${overdue.length === 1 ? 'is' : 'are'} past the deadline and not published, and ${later} ${later === 1 ? 'is' : 'are'} not due yet.`, EXPECTED, DEADLINE);
      if (absent.length) say('value:overdue', 'observation', `Past the deadline and ${sees ? 'not submitted' : 'not published'}: ${byPeriod(absent)}.${sees ? '' : ' Your role does not show whether another agency has submitted it.'}`, EXPECTED, DEADLINE);
      if (back.length) say('value:returned', 'observation', `Past the deadline, and sent back to the institution for a correction: ${named([...back].reverse().map(item), 6)}.`, EXPECTED, DEADLINE);
      if (waiting.length) say('value:review:late', 'observation', `Past the deadline, and submitted but still in review: ${named([...waiting].reverse().map(item), 6)}.`, EXPECTED, DEADLINE);
      if (r.awaitingReview.length) say('value:review', 'observation', `${many(r.awaitingReview.length, 'submission')} that you can see ${r.awaitingReview.length === 1 ? 'is' : 'are'} in review. Until published, ${r.awaitingReview.length === 1 ? 'it counts' : 'they count'} in no figure.`, 'The review workflow of Tropos Transition.', 'A submission can still be changed or sent back.');
      const published = (key: string, per: string) => r.pub.used.some((d) => d.kind === (key === 're_capacity_share' ? 'capacity' : 'generation') && (d.period_label as string).startsWith(per));
      for (const [key, name] of SHARES) {
        // Capacity is reported for a year. That a month has none is not a gap.
        const gaps = r.coverage.filter((g) => g.indicator === key && (key !== 're_capacity_share' || !/^\d{4}-/.test(g.period))); if (!gaps.length) continue;
        // Nothing published is another reason than published for a part of the systems.
        const kind = key === 're_capacity_share' ? 'capacity' : 'generation', has = (g: { period: string }) => published(key, g.period.split(' ')[0]!), list = (xs: typeof gaps) => named([...xs].reverse().map((g) => g.period.replace(/^\d{4}(-\d\d)?/, (x) => period(x))), 6), part = gaps.filter(has), none = gaps.filter((g) => !has(g));
        say(`value:coverage:${key}`, 'observation', [...(part.length ? [`The ${name} cannot be calculated for ${list(part)}, because the published data does not cover every electricity system completely. A share of a part would look like the share of the whole.`] : []), ...(none.length ? [`The ${name} cannot be calculated for ${list(none)}, because no ${kind} was published for ${none.length === 1 ? 'it' : 'them'}.`] : [])].join(' '), 'What the published datasets declare for each electricity system.', 'Coverage as the submitting institutions declared it.');
      }
      if (r.pub.excludedSynthetic) say('value:excluded', 'observation', `${many(r.pub.excludedSynthetic, 'published dataset')} ${r.pub.excludedSynthetic === 1 ? 'is' : 'are'} synthetic and ${r.pub.excludedSynthetic === 1 ? 'is' : 'are'} not counted here.`, 'The mark that a dataset carries.', 'Synthetic data was made for demonstration.');
      const revised = [...new Set(r.revisions.filter((v) => v.state === 'published' && r.revisions.some((x) => x.state === 'superseded' && x.kind === v.kind && x.period === v.period)).map((v) => `${KIND[v.kind as string] ?? 'another dataset'} ${period(v.period as string)}`))];
      if (revised.length) say('value:revised', 'observation', `Published data was replaced by a later version for ${named(revised.reverse(), 6)}. A comparison uses the version in force now; a release that was issued before keeps the figures it had.`, 'The versions of the published datasets.', 'The reason for a new version is recorded with it.');

      const years = r.byYear, before = (key: string) => (y: YearOf) => (!y.ended ? `${y.year} (the year has not ended)` : y.basis === 'year_to_date' ? `${y.year} (generation is published for ${y.months} of 12 months)` : y.basis === 'months_incomplete' ? `${y.year} (a month is incomplete)` : `${y.year} (${published(key, y.year) ? 'not covered completely' : `no ${key === 're_capacity_share' ? 'capacity' : 'generation'} was published`})`);
      for (const [key, name] of SHARES) {
        const { groups, without, between } = comparableYears(years, key), several = groups.filter((g) => g.length > 1), list = (g: YearOf[]) => named(g.map((y) => y.year), 20), alone = groups.filter((g) => g.length === 1).flat();
        const changed = several.some((g) => new Set(g.map((y) => y.systems.join())).size > 1), out = without.length ? ` ${named(without.map(before(key)), 20)} cannot be compared: the ${name} is not known on complete coverage.` : '';
        const text = several.length ? `For the ${name}, ${several.map((g) => `${list(g)} can be compared with each other`).join('; and ')}: each is covered completely and made in the same way.${groups.length > 1 ? ` ${alone.length ? `${list(alone)} cannot be compared with them` : 'These groups cannot be compared with one another'}: ${differs(between)}.` : ''}${out}${changed ? ' The electricity systems in service are not the same in all of these years, and that changes what is counted.' : ''}`
          : `For the ${name}, no two years can be compared.${groups.length > 1 ? ` ${list(groups.flat())} are covered completely, but ${differs(between)}.` : groups.length ? ` Only ${list(groups[0]!)} is covered completely.` : ''}${out}`;
        say(`compare:${key}`, 'observation', text, 'The rule by which Tropos Transition compares countries, applied to years: complete coverage, the same method, unit and register, and periods built alike.', 'That years can be compared does not say why a figure changed.');
      }
      say('compare:countries', 'observation', 'A comparison with other countries is not made here. It has a page of its own, where only countries that agreed to it are shown.', 'The rules of the regional comparison.', 'Whether a country agreed is that country’s decision.');

      const synthetic = r.pub.used.length > 0 && r.pub.used.every((d) => d.synthetic), about: EvidenceRef = { ref, product: 'transition', kind: 'periods', entity: { kind: 'jurisdiction', id }, period: null, source: 'The published datasets of this jurisdiction in Tropos Transition, and the submissions that your role may see.',
        freshness: { state: overdue.length ? 'behind' : 'current', asOf: now.toISOString(), text: `As of ${day(today)}, on the date of the jurisdiction.` }, validity: r.datasets.length ? 'valid' : 'not_proven', coverage: r.datasets.length ? there / r.datasets.length : null, methodology: null,
        limitations: ['It is about the completeness of the data. It is no judgement of an institution, and it makes no statistic official.', DEADLINE, ...(synthetic ? ['The data is synthetic: no government or utility supplied it.'] : [])], link: `#/quality/${id}` };
      const unknown = [...(overdue.length ? ['Why a dataset is missing, and when it will come.'] : []), ...(sees ? [] : ['Whether a dataset that is not published has been submitted by another agency.']), 'Why a share changed from one year to the next.'];
      return { about, statements, unknown, dataClass: synthetic ? 'synthetic' : 'institutional' } satisfies Item;
    } };
}
