// Phase 6.5: Energy data loading — out-of-order answers, site switching, account switching and sign-out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RequestGate, loadKey, visible, type LoadState } from '../src/load';

test('an answer for an earlier request is discarded when a newer one has started', () => {
  const g = new RequestGate();
  const siteA = g.begin();
  const siteB = g.begin();
  assert.equal(siteA(), false);   // A answers late: not applied
  assert.equal(siteB(), true);
  g.invalidate();                 // unmount or sign-out
  assert.equal(siteB(), false);
});

test("while site B loads, site A's figures are not shown", () => {
  const a: LoadState<{ id: string }> = { key: loadKey(true, ['tok', 'site-a', 'day']), data: { id: 'site-a' }, loading: false };
  const v = visible(a, loadKey(true, ['tok', 'site-b', 'day']));
  assert.equal(v.data, undefined);
  assert.equal(v.loading, true);
  assert.deepEqual(visible(a, a.key).data, { id: 'site-a' });
});

test('after sign-out or an account switch nothing from before is shown', () => {
  const st: LoadState<string[]> = { key: loadKey(true, ['token-1']), data: ['site-a'], loading: false };
  assert.deepEqual(visible(st, loadKey(false, ['token-1'])), { key: null, loading: false });  // signed out
  assert.equal(visible(st, loadKey(true, ['token-2'])).data, undefined);                    // another account
});

test('a service that is away is said in the same words on every page; a refusal keeps the words of Tropos Core (stage 5)', async () => {
  const { refused } = await import('../src/fieldApi');
  assert.equal(refused(503, {}).message, 'Tropos Core is temporarily unavailable. Wait a moment, then try again.');
  assert.match(refused(502, { error: { message: 'upstream connect error' } }).message, /^Tropos Core is temporarily unavailable/);
  assert.equal(refused(409, { error: { message: 'This visit was submitted already.' } }).message, 'This visit was submitted already.');
  assert.equal(refused(403, {}).message, 'Your account does not have access to this.');
});
