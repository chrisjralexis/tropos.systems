// Phase 6.3 §8: no design samples in live mode; organisation switching never shows the previous organisation's data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LatestOnly, liveScreen, statusAfterFailure } from '../src/model/live-state';

test('live mode never falls back to design samples', () => {
  assert.equal(liveScreen('live', false, 'offline'), 'unavailable');
  assert.equal(liveScreen('live', false, 'loading'), 'connecting');
  assert.equal(liveScreen('live', false, undefined), 'connecting');
  assert.equal(liveScreen('live', true, 'offline'), 'live'); // a refresh failed: keep the data already loaded for this organisation
  assert.equal(liveScreen('demo', false, 'offline'), 'demo-samples');
});

test('only the latest load for a role may apply its answer', () => {
  const g = new LatestOnly();
  const orgA = g.start('operator');
  const orgB = g.start('operator');
  assert.equal(orgA(), false); // the slow answer for the previous organisation is dropped
  assert.equal(orgB(), true);
  const other = g.start('fleet');
  assert.equal(other(), true);
  assert.equal(orgB(), true); // keys are independent
});

test('Phase 6.4: a failed refresh is stale, not live; a 401/403 clears data and shows no figures', () => {
  assert.equal(statusAfterFailure(false, true), 'stale');
  assert.equal(statusAfterFailure(false, false), 'offline');
  assert.equal(statusAfterFailure(true, true), 'unauthorised');
  assert.equal(liveScreen('live', true, 'unauthorised'), 'unauthorised');   // even if data were still held
  assert.equal(liveScreen('live', true, 'stale'), 'live');                  // shown, but labelled stale and actions blocked
  assert.equal(liveScreen('live', false, 'refreshing'), 'connecting');
});

// Phase 6.5: session expiry is session-wide; a refusal is role-scoped; late answers cannot restore ended sessions.
test('an expired session (401) clears every role and marks every role unauthorised', async () => {
  const { afterLoadFailure } = await import('../src/model/live-state');
  const n = afterLoadFailure('expired', 'fleet', { operator: { secret: 1 }, fleet: { secret: 2 } }, { operator: 'live', fleet: 'refreshing', admin: 'loading' });
  assert.deepEqual(n.live, { operator: undefined, fleet: undefined, admin: undefined });
  assert.deepEqual(n.status, { operator: 'unauthorised', fleet: 'unauthorised', admin: 'unauthorised' });
});

test('a refusal (403) clears only that role; a network failure keeps data as stale', async () => {
  const { afterLoadFailure } = await import('../src/model/live-state');
  const f = afterLoadFailure('forbidden', 'fleet', { operator: { a: 1 }, fleet: { b: 2 } }, { operator: 'live', fleet: 'live' });
  assert.deepEqual(f.live, { operator: { a: 1 }, fleet: undefined });
  assert.deepEqual(f.status, { operator: 'live', fleet: 'unauthorised' });
  const o = afterLoadFailure(null, 'fleet', { fleet: { b: 2 } }, { fleet: 'refreshing' });
  assert.equal(o.status.fleet, 'stale');
  assert.equal(afterLoadFailure(null, 'admin', {}, {}).status.admin, 'offline');
});

test('invalidateAll: a load started before session expiry can never apply its answer, for any role', async () => {
  const { LatestOnly } = await import('../src/model/live-state');
  const g = new LatestOnly();
  const op = g.start('operator'), fl = g.start('fleet');
  g.invalidateAll();
  assert.equal(op(), false);
  assert.equal(fl(), false);
  const next = g.start('operator');
  assert.equal(next(), true);
});
