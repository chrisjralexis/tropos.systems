// C.9.5: advisory fleet plan revisions are compared vehicle by vehicle; unknown values stay unknown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePlans, planItemQuality, type PlanItem } from '../src/model/plan-compare';

const item = (over: Partial<PlanItem>): PlanItem => ({ vehicleId: 'v1', vehicle: 'GOV 100 · Atto 3', depot: 'Tanteen', departureAt: '2026-12-10T11:30:00Z', requiredSocPct: 80, socPct: 40,
  socFreshness: 'live', energyNeededKwh: 24, chargerKw: 7.2, kwSource: 'depot charger (reported)', windowStart: '2026-12-10T04:00:00Z', windowEnd: '2026-12-10T07:20:00Z',
  advisoryStatus: 'OFF-PEAK', reason: '', priority: 3, ...over });

test('added, removed, changed and unchanged vehicles are listed in that order', () => {
  const before = [item({}), item({ vehicleId: 'v2', vehicle: 'GOV 101' }), item({ vehicleId: 'v3', vehicle: 'GOV 102' })];
  const after = [item({ energyNeededKwh: 30, windowEnd: '2026-12-10T08:10:00Z' }), item({ vehicleId: 'v3', vehicle: 'GOV 102' }), item({ vehicleId: 'v4', vehicle: 'GOV 103' })];
  const d = comparePlans(before, after);
  assert.deepEqual(d.map((r) => [r.vehicleId, r.change]), [['v4', 'added'], ['v2', 'removed'], ['v1', 'changed'], ['v3', 'unchanged']]);
  const ch = d.find((r) => r.vehicleId === 'v1')!;
  assert.deepEqual(ch.fields.map((f) => f.field), ['Charging window', 'Energy needed']);
  assert.equal(ch.fields[1]!.before, '24 kWh');
  assert.equal(ch.fields[1]!.after, '30 kWh');
});

test('a missing reading is compared as unknown ("—"), never as zero', () => {
  const d = comparePlans([item({ socPct: 0 })], [item({ socPct: null })]);
  assert.deepEqual(d[0]!.fields.find((f) => f.field === 'Battery at planning'), { field: 'Battery at planning', before: '0%', after: '—' });
});

test('data quality is stated in words', () => {
  assert.deepEqual(planItemQuality(item({ socPct: null })), { tone: 'danger', label: 'No battery reading' });
  assert.equal(planItemQuality(item({ socFreshness: 'stale' })).label, 'Battery reading is old');
  assert.equal(planItemQuality(item({ kwSource: 'assumed 7.2 kW — depot charger power not recorded' })).label, 'Charger power assumed');
  assert.equal(planItemQuality(item({})).tone, 'ok');
});
