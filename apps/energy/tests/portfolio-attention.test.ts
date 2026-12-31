// C.9.6 §8.1: the attention queue uses returned evidence only; planned facilities are never flagged for performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { vsExpected } from '../src/PortfolioWorkspace';
import { attentionList, attentionOf, type SiteWork } from '../src/attention';
import { silent, wholePeriod } from '../src/series';
import { chartPeriod, onDay } from '../src/dates';

const base = { lifecycle: 'operating' as const, openAlarms: 0, underperformance: { ratio: 1, severity: 'none', basis: 'expected-yield' }, dataCompleteness: 1, generationKwh: 1000 };

test('a healthy operating site needs nothing', () => assert.equal(attentionOf(base), null));
test('planned facilities are never flagged, even with no data', () => assert.equal(attentionOf({ ...base, lifecycle: 'planned', generationKwh: null, dataCompleteness: 0 }), null));
test('open alarms and a large shortfall mean investigate, with the evidence named', () => {
  const a = attentionOf({ ...base, openAlarms: 2, underperformance: { ratio: 0.71, severity: 'investigate', basis: 'expected-yield' } })!;
  assert.equal(a.level, 'investigate');
  assert.deepEqual(a.reasons, ['2 open alarms', 'generation 71 % of the expected-yield estimate']);
});
test('C.10.8: where readings come by file, the days after the last file are not a gap; a gap inside the files is', () => {
  const file = { ...base, dataByFile: true, latestIntervalAt: '2026-11-11T03:45:00Z', commissionedOn: '2024-01-01', period: { from: '2026-10-22T04:00:00Z', to: '2026-11-21T04:00:00Z' } };
  assert.equal(attentionOf({ ...file, dataCompleteness: 20 / 30 }), null);
  assert.deepEqual(attentionOf({ ...file, dataCompleteness: 15 / 30 }), { level: 'watch', reasons: ['readings received 75 % up to the last file'] });
  assert.equal(attentionOf({ ...file, commissionedOn: '2026-11-01', dataCompleteness: 10 / 20 }), null); // in service for the last twenty days
  assert.deepEqual(attentionOf({ ...file, dataByFile: false, dataCompleteness: 20 / 30 })!.reasons, ['readings received 67 %']);
});
test('C.10.9: a source without readings at night is not a facility to look at; a gap by day is', () => {
  assert.equal(attentionOf({ ...base, dataCompleteness: 0.5, daylightCompleteness: 1 }), null);
  assert.equal(attentionOf({ ...base, dataCompleteness: 0.52, daylightCompleteness: 0.99 }), null); // a few readings at dusk
  for (const [all, day] of [[0.5, 0.5], [0.5, 0.94], [0.8, 1], [0.5, undefined]] as const) assert.deepEqual(attentionOf({ ...base, dataCompleteness: all, daylightCompleteness: day })!.reasons, [`readings received ${Math.round(all * 100)} %`], `${all} ${day}`);
  // By file: twenty of thirty days have come, each of them without its night.
  const file = { ...base, dataByFile: true, latestIntervalAt: '2026-11-11T03:45:00Z', commissionedOn: '2024-01-01', period: { from: '2026-10-22T04:00:00Z', to: '2026-11-21T04:00:00Z' } };
  assert.equal(attentionOf({ ...file, dataCompleteness: 10 / 30, daylightCompleteness: 20 / 30 }), null);
  assert.deepEqual(attentionOf({ ...file, dataCompleteness: 8 / 30, daylightCompleteness: 16 / 30 })!.reasons, ['readings received 40 % up to the last file']);
});
test('data gaps and missing data are watch items, not inferred faults', () => {
  assert.deepEqual(attentionOf({ ...base, dataCompleteness: 0.82 }), { level: 'watch', reasons: ['readings received 82 %'] });
  assert.deepEqual(attentionOf({ ...base, generationKwh: null, underperformance: null }), { level: 'watch', reasons: ['no generation data in the period'] });
});
test('C.10.1: with measured sunlight the reason is a performance ratio, not a share of expected generation', () => {
  assert.deepEqual(attentionOf({ ...base, underperformance: { ratio: 0.68, severity: 'watch', basis: 'irradiance-adjusted' } }), { level: 'watch', reasons: ['performance ratio 68 % (adjusted for the sunlight received)'] });
});
test('C.10.1: "Vs expected" is generation over the expected-yield model for every site, and unknown when there is nothing to compare', () => {
  assert.equal(vsExpected({ lifecycle: 'operating', generationKwh: 970, expectedKwh: 1000 }), 0.97); // the column showed PR (80 %) for such a site
  assert.equal(vsExpected({ lifecycle: 'operating', generationKwh: 0, expectedKwh: 1000 }), 0, 'zero generation is a measurement');
  for (const s of [{ lifecycle: 'planned' as const, generationKwh: 970, expectedKwh: 1000 }, { lifecycle: 'operating' as const, generationKwh: null, expectedKwh: 1000 }, { lifecycle: 'operating' as const, generationKwh: 970, expectedKwh: 0 }]) assert.equal(vsExpected(s), null);
});
test('C.10.1: dates are written one way, as the day at the facility', () => {
  assert.equal(onDay('2023-08-02'), '2 Aug 2023');
  assert.equal(onDay('2026-12-13T01:30:00Z'), '12 Dec 2026', '21:30 on 12 December in Grenada');
  assert.equal(onDay('2026-12-13T01:30:00Z', 'Europe/Paris'), '13 Dec 2026');
  assert.equal(onDay(null), '—');
  assert.deepEqual((['hour', 'day', 'month', 'year'] as const).map((b) => chartPeriod('2026-12-21T14:00:00', b)), ['21 Dec 2026, 14:00', '21 Dec 2026', 'Dec 2026', '2026']);
});

const work = (over: Partial<SiteWork> = {}): SiteWork => ({ siteId: 's1', siteName: 'S1', organisation: 'Org', overdue: 0, dueSoon: 0, severeFindings: 0, openAlarms: { critical: 0, major: 0, minor: 0 }, ...over });
const site = (id: string, over = {}) => ({ ...base, id, name: id.toUpperCase(), portfolio: 'P', ...over });
test('C.10.3B: work, alarms, findings, output and data are one list, the most serious reason first', () => {
  assert.deepEqual(attentionOf({ ...base, openAlarms: 1, dataCompleteness: 0.5 }, work({ overdue: 2, dueSoon: 1, severeFindings: 1, openAlarms: { critical: 0, major: 1, minor: 0 } })),
    { level: 'investigate', reasons: ['2 jobs overdue', '1 open alarm', '1 open critical or major finding', 'readings received 50 %', '1 job due within 7 days'] });
  assert.deepEqual(attentionOf(base, work({ dueSoon: 1 })), { level: 'watch', reasons: ['1 job due within 7 days'] });
  assert.equal(attentionOf(base, work()), null);
});
test('C.10.3B: a planned facility can have overdue work, and still no low output or missing data', () => {
  assert.deepEqual(attentionOf({ ...base, lifecycle: 'planned', generationKwh: null, dataCompleteness: 0 }, work({ overdue: 1 })), { level: 'investigate', reasons: ['1 job overdue'] });
});
test('C.10.3B: the list has every facility once, most urgent first, and only those of the filter', () => {
  const sites = [site('s1'), site('s2', { dataCompleteness: 0.2 }), site('s3', { openAlarms: 1 }), site('s4')];
  const jobs = [work({ siteId: 's1', overdue: 1 }), work({ siteId: 's9', siteName: 'Not in the summary', overdue: 3 })];
  assert.deepEqual(attentionList(sites, jobs).map((r) => [r.id, r.name, r.tab]), [['s9', 'Not in the summary', 'maintenance'], ['s1', 'S1', 'maintenance'], ['s3', 'S3', 'maintenance'], ['s2', 'S2', 'performance']]);
  assert.deepEqual(attentionList(sites, jobs, new Set(['s2', 's4'])).map((r) => r.id), ['s2']);
});

const p = (t: string, g: number | null = 1, c: number | null = 1) => ({ t, generationKwh: g, consumptionKwh: c, complete: true });
const TZ = 'America/Grenada', now = Date.parse('2026-12-22T15:00:00Z');
test('C.10.3B: every day of the period has its place; a silent one has no figures, never zero', () => {
  const s = wholePeriod([p('2026-12-18T00:00:00'), p('2026-12-21T00:00:00')], { from: '2026-12-18T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'day', TZ, now);
  assert.deepEqual(s.map((x) => [x.t.slice(0, 10), x.generationKwh, silent(x)]), [['2026-12-18', 1, false], ['2026-12-19', null, true], ['2026-12-20', null, true], ['2026-12-21', 1, false], ['2026-12-22', null, true]]);
  assert.equal(silent(p('2026-12-18', null, 5)), false, 'one channel is enough');
  assert.equal(silent(p('2026-12-18', 0, 0)), false, 'zero is a measurement');
});
test('C.10.3B: hours, months and years as well; what has not come yet is not missing', () => {
  const hours = wholePeriod([p('2026-12-22T09:00:00')], { from: '2026-12-21T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'hour', TZ, now);
  assert.equal(hours.length, 36, 'yesterday, and today to 11:00 in Grenada'); assert.equal(hours[0]!.t, '2026-12-21T00:00:00'); assert.equal(hours.at(-1)!.t, '2026-12-22T11:00:00');
  assert.deepEqual(wholePeriod([p('2026-11-01T00:00:00')], { from: '2026-09-15T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'month', TZ, now).map((x) => x.t), ['2026-09-01T00:00:00', '2026-10-01T00:00:00', '2026-11-01T00:00:00', '2026-12-01T00:00:00']);
  assert.deepEqual(wholePeriod([p('2026-01-01T00:00:00')], { from: '2024-12-22T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'year', TZ, now).map((x) => x.t.slice(0, 4)), ['2024', '2025', '2026']);
});
test('C.10.3B: a change of clock neither skips nor repeats a day, and nothing received is left out', () => {
  assert.equal(wholePeriod([p('2026-10-20T00:00:00')], { from: '2026-10-19T22:00:00Z', to: '2026-10-29T23:00:00Z' }, 'day', 'Europe/Paris', now).length, 10);
  assert.equal(wholePeriod([p('2026-12-30T00:00:00')], { from: '2026-12-22T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'day', TZ, now).length, 2);
  assert.deepEqual(wholePeriod([], { from: '2026-12-01T04:00:00Z', to: '2026-12-23T04:00:00Z' }, 'day', TZ, now), []);
});
test('C.11H: work of somebody who lost access is a reason to look, beside the others', () => {
  const work = { siteId: 'a', siteName: 'A', organisation: 'O', overdue: 0, dueSoon: 1, severeFindings: 0, withoutAccess: 2, openAlarms: { critical: 0, major: 0, minor: 0 } };
  assert.deepEqual(attentionOf(base, work), { level: 'watch', reasons: ['2 jobs assigned to somebody without access', '1 job due within 7 days'] });
  assert.equal(attentionOf(base, { ...work, withoutAccess: 0, dueSoon: 0 }), null);
});
test('stage 6A: a good month hides a low week, so the last seven days count; a month that is low says it once', () => {
  const recentLow = { ratio: 0.6551, basis: 'expected-yield', severity: 'investigate' as const, firstDay: '2026-10-05', lastDay: '2026-10-11' };
  assert.deepEqual(attentionOf({ ...base, recentLow }), { level: 'investigate', reasons: ['generation 65 % of expected, 5 Oct 2026 to 11 Oct 2026'] });
  assert.deepEqual(attentionOf({ ...base, recentLow: { ...recentLow, ratio: 0.8999, severity: 'watch' } }), { level: 'watch', reasons: ['generation 89 % of expected, 5 Oct 2026 to 11 Oct 2026'] }); // never "90 %", which is not low
  assert.deepEqual(attentionOf({ ...base, recentLow, underperformance: { ratio: 0.7, severity: 'investigate', basis: 'expected-yield' } })!.reasons, ['generation 70 % of the expected-yield estimate']);
  assert.equal(attentionOf({ ...base, recentLow: null }), null);
});
