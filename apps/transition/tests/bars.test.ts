// C.10.5: a bar is as long as its figure says. A share is drawn on 0 to 100 %; everything else on 0 to the highest value
// shown, which is named. Zero has no bar, and a missing value is not zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COMPARISON_MEASURES } from '@tropos/shared';
import { barScale, barWidth } from '../src/bars';

const m = (key: string) => COMPARISON_MEASURES.find((x) => x.key === key)!;

test('every share is drawn on the whole: 20.8 % fills a fifth of the bar, also when it is the highest', () => {
  for (const x of COMPARISON_MEASURES.filter((y) => y.kind === 'share')) {
    for (const values of [[8.4, 20.8], [8.4, 20.8, 5.5], [8.4, 20.8, 18.1, 5.5]]) {
      const s = barScale(x, values)!;
      assert.deepEqual(s, { max: 100, text: 'Bars run from 0 to 100 %.' });
      assert.equal(barWidth(20.8, s), 20.8); assert.equal(barWidth(5.5, s), 5.5);
    }
    assert.equal(x.unit, '%', 'a share has a natural end only as a percentage');
  }
  assert.equal(barWidth(100, barScale(m('re_generation_share'), [100, 0])!), 100);
});
test('amounts and ratios run to the highest value shown, and the text names it with its unit', () => {
  const s = barScale(m('electricity_supplied'), [228760, 963000, 3797000, 405500])!;
  assert.equal(s.text, 'Bars run from 0 to 3,797,000 MWh, the highest value shown.');
  assert.equal(barWidth(3797000, s), 100); assert.equal(Math.round(barWidth(963000, s)), 25);
  assert.equal(barScale(m('re_capacity'), [15.3, 117])!.text, 'Bars run from 0 to 117.0 MW AC, the highest value shown.');
  assert.equal(barScale(m('emissions_intensity'), [581, 480, null, 585])!.text, 'Bars run from 0 to 585 kg CO₂/MWh, the highest value shown.');
});
test('zero is a value without a bar; a missing value is left out of the scale', () => {
  const s = barScale(m('storage_capacity'), [2.5, null, 20, 0])!;
  assert.equal(s.max, 20); assert.equal(barWidth(0, s), 0);
  assert.equal(barScale(m('storage_capacity'), [0, 0]), null, 'nothing but zeros has no length');
  assert.equal(barWidth(0, barScale(m('re_generation_share'), [0, 0])!), 0);
});
test('a single value is not compared with anything', () => {
  for (const x of COMPARISON_MEASURES) { assert.equal(barScale(x, [13.9, null]), null); assert.equal(barScale(x, []), null); assert.equal(barScale(x, [null, null]), null); }
});
