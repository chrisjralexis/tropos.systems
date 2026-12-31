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
test('prices are typed as on the bill and sent in cents; a price that changes is confirmed again or not at all (stage 5)', () => {
  const priced = { ...shown, currency: 'XCD', importTariff: '1.00', exportCredit: '0.40', tariffsConfirmed: '' };
  assert.deepEqual(siteChanges(priced, { ...priced, importTariff: '1' }), {});
  assert.deepEqual(siteChanges(priced, { ...priced, tariffsConfirmed: 'yes' }), { tariffsConfirmed: true });
  assert.deepEqual(siteChanges(priced, { ...priced, importTariff: '1.15' }), { importTariffMinorPerKwh: 115 });
  const confirmed = { ...priced, tariffsConfirmed: 'yes' };
  assert.deepEqual(siteChanges(confirmed, { ...confirmed, exportCredit: '0.29', tariffsConfirmed: '' }), { exportCreditMinorPerKwh: 29, tariffsConfirmed: false });
  assert.deepEqual(siteChanges(confirmed, { ...confirmed, exportCredit: '0.29' }), { exportCreditMinorPerKwh: 29, tariffsConfirmed: true });
  assert.deepEqual(siteChanges(confirmed, { ...confirmed, name: 'Harbour Foods East' }), { name: 'Harbour Foods East' });
});
test('the reference yield is shown and goes back only when somebody changed it (stage 5)', () => {
  const now = { ...shown, refYieldPerDay: '4.5' };
  assert.deepEqual(siteChanges(now, { ...now, refYieldPerDay: '4.50' }), {});
  assert.deepEqual(siteChanges(now, { ...now, refYieldPerDay: '4.7' }), { refYieldPerDay: 4.7 });
});
test('where the prices come from and when they hold: sent when changed, taken back when emptied, sent again beside another price', () => {
  const now = { ...shown, currency: 'XCD', importTariff: '1.00', exportCredit: '0.40', tariffsConfirmed: 'yes', tariffSource: 'SYNTHETIC schedule', tariffEffectiveFrom: '2026-01-01', tariffEffectiveTo: '' };
  assert.deepEqual(siteChanges(now, now), {});
  assert.deepEqual(siteChanges(now, { ...now, tariffEffectiveTo: '2026-12-31' }), { tariffEffectiveTo: '2026-12-31' });
  assert.deepEqual(siteChanges(now, { ...now, tariffSource: ' ' }), { tariffSource: null });
  assert.deepEqual(siteChanges(now, { ...now, importTariff: '1.10' }), { importTariffMinorPerKwh: 110, tariffsConfirmed: true, tariffSource: 'SYNTHETIC schedule', tariffEffectiveFrom: '2026-01-01' });
});
