// B49: a refused report, a report that did not arrive, a gateway without contact and a gateway that never reported are
// four different facts. None of them is "fine", and none of them is explained beyond what Tropos Core knows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { healthState, lossFigure, refusal, REFUSAL } from '../src/edge-health';

const now = Date.parse('2026-12-22T12:00:00Z'), ago = (min: number) => new Date(now - min * 60_000).toISOString();
const state = (o: { acceptedAt?: string | null; refusedAt?: string | null; connectivity?: 'online' | 'offline' | 'never_connected'; pollSeconds?: number }) =>
  healthState({ connectivity: o.connectivity ?? 'online', pollSeconds: o.pollSeconds ?? 60, healthReport: { acceptedAt: o.acceptedAt ?? null, refusedAt: o.refusedAt ?? null, refusedReason: o.refusedAt ? 'invalid_report' : null } }, now);

test('the later of the last accepted and the last refused report holds', () => {
  assert.equal(state({ acceptedAt: ago(1) }), 'current');
  assert.equal(state({ acceptedAt: ago(2), refusedAt: ago(1) }), 'refused');
  assert.equal(state({ acceptedAt: ago(1), refusedAt: ago(2) }), 'current', 'an earlier refusal is history');
  assert.equal(state({ refusedAt: ago(1) }), 'refused', 'refused from the first report on');
  assert.equal(state({ acceptedAt: '2026-12-22T11:59:30.000Z', refusedAt: '2026-12-22T11:59:30.500Z' }), 'refused');
});
test('no report at all, no recent report, and no contact are not the same', () => {
  assert.equal(state({}), 'none'); assert.equal(state({ connectivity: 'never_connected' }), 'none');
  assert.equal(healthState({ connectivity: 'online', pollSeconds: 60 }, now), 'none', 'an earlier Tropos Core does not say');
  assert.equal(state({ acceptedAt: ago(16) }), 'overdue');
  assert.equal(state({ acceptedAt: ago(200), refusedAt: ago(60) }), 'overdue', 'an old refusal does not explain today');
  assert.equal(state({ acceptedAt: ago(16), pollSeconds: 900 }), 'current', 'a slow gateway reports less often');
  for (const x of [{ acceptedAt: ago(1) }, { refusedAt: ago(1) }]) assert.equal(state({ ...x, connectivity: 'offline' }), 'unreachable', 'without contact nothing is known about now');
});
test('a reason is one of Core\'s own; anything else is called unknown and never shown', () => {
  for (const k of ['unsupported_protocol', 'invalid_report', 'conflicting_loss']) assert.ok(REFUSAL[k]!.why && REFUSAL[k]!.todo);
  assert.match(refusal('<b>new code</b>').why, /not known/); assert.doesNotMatch(JSON.stringify(refusal('<b>new code</b>')), /<b>/);
  assert.match(refusal(null).why, /not known/);
});
test('readings lost with a damaged queue are an unknown number, not none', () => {
  assert.deepEqual(lossFigure(0, 0, 0), { value: '0', note: 'none reported' });
  assert.deepEqual(lossFigure(240, 1, 0), { value: '240', note: '1 period; never filled in' });
  assert.deepEqual(lossFigure(0, 0, 1), { value: 'Unknown', note: 'a storage failure lost an unknown number' });
  assert.deepEqual(lossFigure(240, 2, 2), { value: 'More than 240', note: '240 counted; 2 storage failures lost an unknown number' });
});
