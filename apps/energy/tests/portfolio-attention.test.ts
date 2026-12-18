// C.9.6 §8.1: the attention queue uses returned evidence only; planned facilities are never flagged for performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { attentionOf } from '../src/PortfolioWorkspace';

const base = { lifecycle: 'operating' as const, openAlarms: 0, underperformance: { ratio: 1, severity: 'none', basis: 'expected-yield model' }, dataCompleteness: 1, generationKwh: 1000 };

test('a healthy operating site needs nothing', () => assert.equal(attentionOf(base), null));
test('planned facilities are never flagged, even with no data', () => assert.equal(attentionOf({ ...base, lifecycle: 'planned', generationKwh: null, dataCompleteness: 0 }), null));
test('open alarms and a large shortfall mean investigate, with the evidence named', () => {
  const a = attentionOf({ ...base, openAlarms: 2, underperformance: { ratio: 0.71, severity: 'investigate', basis: 'expected-yield model' } })!;
  assert.equal(a.level, 'investigate');
  assert.deepEqual(a.reasons, ['2 open alarms', 'generation 71 % of expected (expected-yield model)']);
});
test('data gaps and missing data are watch items, not inferred faults', () => {
  assert.deepEqual(attentionOf({ ...base, dataCompleteness: 0.82 }), { level: 'watch', reasons: ['data completeness 82 %'] });
  assert.deepEqual(attentionOf({ ...base, generationKwh: null, underperformance: null }), { level: 'watch', reasons: ['no generation data in the period'] });
});
