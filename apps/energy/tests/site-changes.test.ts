// C.11H: the form for a facility shows a name and three numbers. What the person did not touch is not sent, or it would put back what a colleague corrected.
import test from 'node:test';
import assert from 'node:assert/strict';
import { siteChanges } from '../src/EnergyExtras';

const shown = { name: 'Harbour Foods', dcKwp: '182.4', acKw: '', refYieldPerDay: '' };
test('nothing touched, or the same written differently: nothing to send', () => {
  assert.deepEqual(siteChanges(shown, { ...shown, id: 'esite_x' }), {});
  assert.deepEqual(siteChanges(shown, { ...shown, name: ' Harbour Foods ', dcKwp: '182.40' }), {});
});
test('one field, also one that had no value', () => {
  assert.deepEqual(siteChanges(shown, { ...shown, dcKwp: '200' }), { dcKwp: 200 });
  assert.deepEqual(siteChanges(shown, { ...shown, acKw: '150', refYieldPerDay: '4.6' }), { acKw: 150, refYieldPerDay: 4.6 });
});
test('an emptied field is left as it is: the API has no way to forget a capacity', () => {
  assert.deepEqual(siteChanges({ ...shown, acKw: '150' }, { ...shown, acKw: '', name: '' }), {});
});
