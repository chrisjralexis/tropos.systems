// Phase 6.4 §4: dataset availability — "could not be loaded" is never "none" or "zero".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionsAllowed, countOf, missing, partialNotice, roleDataState, track, type Availability } from '../src/model/datasets';

const NOW = () => new Date('2026-12-05T12:00:00Z');
const fail = (status: number) => Promise.reject(Object.assign(new Error(`HTTP ${status}`), { status }));

test('a failed request is recorded as unavailable and returns null, never an empty list', async () => {
  const av: Availability = {};
  const payments = await track(av, 'payments', fail(503), NOW);
  const cases = await track(av, 'cases', Promise.resolve({ data: [] as unknown[] }), NOW);
  assert.equal(payments, null);
  assert.deepEqual(cases, { data: [] });
  assert.deepEqual(av.payments, { state: 'unavailable', syncedAt: null, reason: 'HTTP 503' });
  assert.equal(av.cases!.state, 'current');
  assert.equal(av.cases!.syncedAt, '2026-12-05T12:00:00.000Z');
  assert.equal(countOf(payments as unknown[] | null), '—');   // failed payments are not "0"
  assert.equal(countOf([]), '0');                             // a real empty list is
  assert.deepEqual(missing(av), ['payments']);
  assert.match(partialNotice(av)!, /payments could not be loaded.*not as none or zero/);
});

test('401 and 403 are "no access", not "unavailable"', async () => {
  const av: Availability = {};
  await track(av, 'report', fail(403), NOW);
  await track(av, 'audit', fail(401), NOW);
  assert.equal(av.report!.state, 'unauthorised');
  assert.equal(av.audit!.state, 'unauthorised');
  assert.equal(partialNotice({}), null);
});

test('role state: loading, current, partial, refreshing, stale, unavailable, unauthorised', () => {
  assert.equal(roleDataState({ hasData: false, loading: true, lastLoad: null, partial: false }), 'loading');
  assert.equal(roleDataState({ hasData: false, loading: false, lastLoad: 'failed', partial: false }), 'unavailable');
  assert.equal(roleDataState({ hasData: true, loading: false, lastLoad: 'ok', partial: false }), 'current');
  assert.equal(roleDataState({ hasData: true, loading: false, lastLoad: 'ok', partial: true }), 'partial');
  assert.equal(roleDataState({ hasData: true, loading: true, lastLoad: 'ok', partial: false }), 'refreshing');
  assert.equal(roleDataState({ hasData: true, loading: false, lastLoad: 'failed', partial: false }), 'stale');
  assert.equal(roleDataState({ hasData: true, loading: false, lastLoad: 'unauthorised', partial: false }), 'unauthorised');
});

test('money, charger and price actions need current data', () => {
  assert.equal(actionsAllowed('current'), true);
  assert.equal(actionsAllowed('partial'), true);
  for (const s of ['stale', 'refreshing', 'loading', 'unavailable', 'unauthorised'] as const) assert.equal(actionsAllowed(s), false, s);
});

test('blank() removes design samples: KPI labels stay with "—", lists empty, text "—", actions explain', async () => {
  const { blank } = await import('../src/model/datasets');
  let explained = 0;
  const o: Record<string, unknown> = { kpis: [{ label: 'OPEN CASES', value: '12', note: 'sample' }], rows: [{ id: 'CS-1' }], heading: '3 open', act: () => { throw new Error('must not run'); } };
  blank(o, ['kpis', 'rows', 'heading', 'act'], 'unavailable', () => { explained++; });
  assert.deepEqual(o.kpis, [{ label: 'OPEN CASES', value: '—', note: 'unavailable' }]);
  assert.deepEqual(o.rows, []);
  assert.equal(o.heading, '—');
  (o.act as () => void)();
  assert.equal(explained, 1);
});
