import assert from 'node:assert/strict';
import { test } from 'node:test';
import { billNote, sentence, worth } from '../src/savings';

const xcd = (amountMinor: number) => ({ amountMinor, currency: 'XCD' as const });
const notes = { selfConsumption: null, selfSufficiency: null, estimatedSavings: null, systemSavings: null };
test('the sum of some facilities is not called the sum of all', () => {
  assert.match(billNote({ billChange: xcd(100), billChangeSites: 4, billChangeSitesReporting: 3 })!, /Only 3 of 4 facilities/);
  assert.doesNotMatch(billNote({ billChange: xcd(100), billChangeSites: 4, billChangeSitesReporting: 4 })!, /Only|confirms/);
  assert.match(billNote({ billChange: xcd(100), billChangeSites: 4, billChangeSitesReporting: 4, billChangeSitesUnconfirmed: 2 })!, /For 2 of them no other meter confirms the solar energy/);
});
test('no amount: the role, the readings and the currencies are three different reasons', () => {
  assert.equal(billNote({ billChange: null, billChangeSites: null, billChangeSitesReporting: null }), 'Not shared with your role');
  assert.match(billNote({ billChange: null, billChangeSites: 2, billChangeSitesReporting: 0 })!, /enough readings/);
  assert.match(billNote({ billChange: null, billChangeSites: 2, billChangeSitesReporting: 2 })!, /different currencies/);
  assert.equal(billNote(undefined), undefined);
});
test('with a battery the whole installation counts, and a missing amount says why', () => {
  const battery = { battery: true } as never;
  assert.deepEqual(worth({ estimatedSavings: null, systemSavings: xcd(3440), solarEvidence: battery, figureNotes: { ...notes, estimatedSavings: 'solar energy also charged the battery' } }).amount, xcd(3440));
  assert.deepEqual(worth({ estimatedSavings: null, systemSavings: null, figureNotes: { ...notes, estimatedSavings: 'needs grid export for 95 %' } }), { amount: null, detail: 'Needs grid export for 95 %.' });
  assert.equal(worth({ estimatedSavings: null, systemSavings: null, figureNotes: notes }).detail, 'Not shared with your role');
  assert.match(worth({ estimatedSavings: xcd(4500), systemSavings: null, figureNotes: { ...notes, estimatedSavings: 'covers 45 of the 48 quarter hours' } }).detail, /recorded tariffs.*Covers 45 of the 48 quarter hours\./);
});
test('a remark of the calculation becomes a sentence', () => { assert.equal(sentence('no grid export data'), 'No grid export data.'); assert.equal(sentence('Done.'), 'Done.'); });
test('rates that are confirmed for other days are not called recorded or placeholders', () => {
  const s = { estimatedSavings: xcd(4500), systemSavings: null, figureNotes: notes, tariffsConfirmed: false };
  assert.match(worth({ ...s, tariffNote: 'site tariffs are confirmed only from 2026-11-10, which is not the whole of this period' }).detail, /confirmed only from 2026-11-10/);
  assert.match(worth(s).detail, /placeholders until confirmed/);
});
