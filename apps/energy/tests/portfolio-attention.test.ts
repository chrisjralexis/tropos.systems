// C.9.6 §8.1: the attention queue uses returned evidence only; planned facilities are never flagged for performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionOf, vsExpected } from '../src/PortfolioWorkspace';
import { chartPeriod, onDay } from '../src/dates';

const base = { lifecycle: 'operating' as const, openAlarms: 0, underperformance: { ratio: 1, severity: 'none', basis: 'expected-yield' }, dataCompleteness: 1, generationKwh: 1000 };

test('a healthy operating site needs nothing', () => assert.equal(attentionOf(base), null));
test('planned facilities are never flagged, even with no data', () => assert.equal(attentionOf({ ...base, lifecycle: 'planned', generationKwh: null, dataCompleteness: 0 }), null));
test('open alarms and a large shortfall mean investigate, with the evidence named', () => {
  const a = attentionOf({ ...base, openAlarms: 2, underperformance: { ratio: 0.71, severity: 'investigate', basis: 'expected-yield' } })!;
  assert.equal(a.level, 'investigate');
  assert.deepEqual(a.reasons, ['2 open alarms', 'generation 71 % of the expected-yield estimate']);
});
test('data gaps and missing data are watch items, not inferred faults', () => {
  assert.deepEqual(attentionOf({ ...base, dataCompleteness: 0.82 }), { level: 'watch', reasons: ['data completeness 82 %'] });
  assert.deepEqual(attentionOf({ ...base, generationKwh: null, underperformance: null }), { level: 'watch', reasons: ['no generation data in the period'] });
});
test('C.10.1: with measured sunlight the reason is a performance ratio, not a share of expected generation', () => {
  assert.deepEqual(attentionOf({ ...base, underperformance: { ratio: 0.68, severity: 'watch', basis: 'irradiance-adjusted' } }), { level: 'watch', reasons: ['performance ratio 68 % (adjusted for measured sunlight)'] });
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
