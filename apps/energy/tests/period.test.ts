// C.10.3A: one period, one figure; and the age of an Edge reading.
import test from 'node:test';
import assert from 'node:assert/strict';
import { periodStart, periodWords } from '../src/dates';
import { outOfDate } from '../src/EdgeConnectivity';

test('30 days is left to Tropos Core, which counts them as the portfolio does; other ranges start on a local day', () => {
  const evening = Date.parse('2026-12-23T02:30:00Z'); // 22:30 on 22 December in Grenada
  assert.equal(periodStart('day', 'America/Grenada', evening), undefined);
  assert.equal(periodStart('hour', 'America/Grenada', evening), '2026-12-21'); // yesterday and today; the UTC date gave 21, and 20 at noon
  assert.equal(periodStart('hour', 'America/Grenada', Date.parse('2026-12-22T16:00:00Z')), '2026-12-21');
  assert.equal(periodStart('month', 'America/Grenada', evening), '2025-12-22');
});
test('a period is written with its first and last day; the end is exclusive', () => {
  assert.equal(periodWords({ from: '2026-11-23T04:00:00.000Z', to: '2026-12-23T04:00:00.000Z' }), '23 Nov to 22 Dec 2026');
  assert.equal(periodWords({ from: '2025-12-22T04:00:00.000Z', to: '2026-12-23T04:00:00.000Z' }), '22 Dec 2025 to 22 Dec 2026');
  assert.equal(periodWords({ from: '2026-12-22T04:00:00.000Z', to: '2026-12-23T04:00:00.000Z' }), '22 Dec 2026');
});
test('an Edge reading is present for 15 minutes, or three polls and two minutes when that is longer', () => {
  const now = Date.parse('2026-12-22T16:00:00Z'), ago = (min: number) => new Date(now - min * 60_000).toISOString();
  assert.equal(outOfDate(ago(14), 60, now), false); assert.equal(outOfDate(ago(16), 60, now), true);
  assert.equal(outOfDate(ago(46), 900, now), false); assert.equal(outOfDate(ago(48), 900, now), true);
});
