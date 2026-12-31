// The simulation of two facilities (docs/pilot/simulation-outcome.md) needs a real PostgreSQL and is run by hand. Tested here: what it refuses, and that the
// arithmetic to which it holds the product is right, on numbers that can be worked out in the head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { A, B, DAYS, dateOf, expected, indicators, indexOf, inFile, PLOT, refusal, weekShould, world } from '../pilot-simulation.mjs';

const URL_ = 'postgres://owner:x@127.0.0.1:5999/tropos_sim', NONE = async () => 0;
/** One facility of 10 kWp that should give 48 kWh a day: 1 kWh in each of the 48 quarter hours of daylight. */
const F = { kwp: 10, yieldPerDay: 4.8, importMinor: 100, exportMinor: 40 };
const day = (g, change = () => ({})) => Array.from({ length: 96 }, (_, q) => { const light = q >= 24 && q < 72; const x = change(q); return x === null ? null : { g: light ? g : 0, c: 0.5, i: light ? 0 : 0.5, e: light ? g - 0.5 : 0, ...x }; });

test('it takes only an empty database of this computer that was named for it, because it empties it at the end', async () => {
  assert.equal(await refusal(URL_, null, NONE), null);
  assert.match(await refusal(URL_.replace('tropos_sim', 'tropos'), null, NONE), /must begin with tropos_sim/);
  assert.match(await refusal(URL_, null, async () => 3), /is not empty: nothing was touched/);
  assert.match(await refusal(URL_.replace('127.0.0.1', 'db.example.invalid'), null, NONE), /only databases on this computer/);
  assert.match(await refusal(`${URL_}?host=db.example.invalid`, null, NONE), /only databases on this computer/);
  assert.match(await refusal(undefined, null, NONE), /^usage/);
});

test('a whole day: 48 kWh of 48, half of it sold', () => {
  const x = expected(F, [day(1)], 0, 1);
  assert.deepEqual([x.generation, x.expected_generation, x.performance_deviation, x.grid_export, x.grid_import, x.self_consumption, x.estimated_savings, x.peak_demand, x.data_completeness, x.wholeDays], [48, 48, 0, 24, 24, 50, 24 * 100 + 24 * 40, 2, 100, 1]);
});

test('what was not read is not zero: half a day of daylight has half the expectation, and an export meter that was silent leaves no savings', () => {
  const half = expected(F, [day(1, (q) => (q >= 48 ? null : {}))], 0, 1);
  assert.deepEqual([half.generation, half.expected_generation, half.performance_deviation, half.data_completeness, half.plant_availability, half.wholeDays], [24, 24, 0, 50, null, 0]);
  const silent = expected(F, [day(1), day(1, () => ({ e: null }))], 0, 2);
  assert.deepEqual([silent.generation, silent.data_completeness, silent.self_consumption, silent.estimated_savings, silent.wholeDays], [96, 100, null, null, 1]);
});

test('a system that stands still is a zero that was read', () => {
  const x = expected(F, [day(1, (q) => (q >= 40 && q < 52 ? { g: 0, e: 0 } : {}))], 0, 1);
  assert.deepEqual([x.generation, x.expected_generation, x.plant_availability, x.performance_deviation], [36, 48, 75, -25]);
});

test('the mark is 90 % over seven days, and a missing day leaves the week unknown', () => {
  const week = (g) => Array.from({ length: 7 }, () => day(g));
  assert.equal(weekShould(F, week(0.89), 6).status, 'below'); assert.equal(weekShould(F, week(0.91), 6).status, 'normal');
  const gap = week(0.5); gap[3] = undefined; assert.deepEqual(weekShould(F, gap, 6), { status: 'unknown', ratio: null });
});

test('the invented meters agree with each other, and are the same in every run', () => {
  for (const f of [A, B]) {
    const days = world(f); assert.equal(days.length, DAYS); assert.deepEqual(days, world(f));
    for (const x of days.flat()) assert.ok(Math.abs(x.c - x.i - (x.g - x.e)) < 2e-4 && Math.min(x.g, x.c, x.i, x.e) >= 0);
  }
  assert.deepEqual([dateOf(0), dateOf(DAYS - 1), indexOf('2026-11-30')], ['2026-09-01', '2026-11-30', DAYS - 1]);
  assert.deepEqual([inFile(PLOT.lateDay, 40), inFile(PLOT.lateDay, 40, true), inFile(PLOT.silentDay, 40, true)], [false, true, false]);
});

test('only the table of indicators is read from a report, and an empty cell is not zero', () => {
  assert.deepEqual(indicators('generation_kwh,1\r\n\r\nkpi,value,unit\r\ngeneration,12.5,kWh\r\nestimated_savings,,currency\r\n\r\nusable_readings,received\r\ngeneration,96\r\n'), { generation: 12.5, estimated_savings: null });
});

test('the arithmetic does not ask the product: nothing of it is imported before the system is started', () => {
  const text = readFileSync(new URL('../pilot-simulation.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...text.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]).filter((x) => /tropos|packages|services/.test(x)), []);
});
