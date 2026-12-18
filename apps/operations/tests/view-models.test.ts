// Phase 6.1 §10: session and charger view models extracted from live.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paymentLabel, revenueByDay, sessionCounts, sessionRow, todayTotals, type OperatorSession } from '../src/model/sessions';
import { chargerStatus, commandPhaseAfterError, fleetCounts, maxPowerKw, statusFamily, type OperatorCharger } from '../src/model/chargers';

const NOW = new Date('2026-12-03T15:00:00Z');
const xcd = (m: number) => ({ amountMinor: m, currency: 'XCD' });
const s = (o: Partial<OperatorSession>): OperatorSession => ({ id: 'ses_0123456789abcdef', state: 'completed', siteId: 'site_a', chargerOcppId: 'GD-1', connectorNo: 1, startedAt: '2026-12-03T10:00:00Z', endedAt: '2026-12-03T11:00:00Z', energyKwh: 10, gross: xcd(1500), paymentStatus: 'captured', ...o });
const money = (v: number, dp = 0) => v.toFixed(dp);

test('payment label: never PAID unless captured; unconfirmed card outcome stays visible', () => {
  assert.equal(paymentLabel(s({})), 'PAID');
  assert.equal(paymentLabel(s({ paymentStatus: 'authorised' })), 'AUTHORISED');
  assert.equal(paymentLabel(s({ paymentStatus: null })), '—');
  assert.equal(paymentLabel(s({ paymentMethod: 'fleet_account', paymentStatus: null })), 'INVOICED');
  assert.equal(paymentLabel(s({ state: 'charging' })), 'IN PROGRESS');
  assert.equal(paymentLabel(s({ state: 'failed' })), 'FAILED');
});

test('C.6.1: an interrupted session is shown as a lost charger awaiting its reading, never as in progress or charging', () => {
  const l = paymentLabel(s({ state: 'interrupted', gross: null, endedAt: null }));
  assert.equal(l, 'CHARGER LOST · AWAITING READING');
  assert.equal(sessionRow(s({ state: 'interrupted', gross: null, endedAt: null }), money, NOW.getTime()).tone, 'bad');
  const c = sessionCounts([s({ state: 'interrupted' }), s({ state: 'charging' })]);
  assert.deepEqual([c.active, c.interrupted], [1, 1]);
});

test('session row keeps the currency with the cost and shows unavailable energy as —', () => {
  const r = sessionRow(s({ gross: { amountMinor: 2500, currency: 'BBD' }, energyKwh: null, receiptNumber: 'R-1' }), money, NOW.getTime());
  assert.deepEqual([r.id, r.cost, r.currency, r.kwh, r.dur, r.tone], ['R-1', '25.00', 'BBD', '—', '1:00:00', 'ok']);
  assert.equal(sessionRow(s({ gross: null }), money).cost, '—');
});

test('revenue today is never added across currencies (was summed as one figure in Phase 6)', () => {
  const one = todayTotals([s({}), s({ gross: xcd(500) })], NOW);
  assert.deepEqual(one.revenue, { total: 20, currency: 'XCD', missing: 0, mixed: false });
  const mixed = todayTotals([s({}), s({ gross: { amountMinor: 900, currency: 'BBD' } })], NOW);
  assert.equal(mixed.revenue.total, null);
  assert.equal(mixed.revenue.mixed, true);
  assert.equal(mixed.energyKwh, 20);
  assert.equal(todayTotals([s({ endedAt: '2026-12-02T23:00:00Z' })], NOW).count, 0);
});

test('daily revenue bars use one currency; other currencies are counted, not converted', () => {
  const r = revenueByDay([s({}), s({ gross: { amountMinor: 900, currency: 'BBD' } }), s({ endedAt: '2026-12-01T11:00:00Z' })], 'XCD', 14, NOW);
  assert.equal(r.values.at(-1), 15);
  assert.equal(r.values.at(-3), 15);
  assert.equal(r.otherCurrency, 1);
  assert.equal(r.keys.length, 14);
});

test('session counts: active states and sites', () => {
  assert.deepEqual(sessionCounts([s({ state: 'charging' }), s({ state: 'finishing', siteId: 'site_b' }), s({})]), { active: 2, activeSites: 2, completed: 1, interrupted: 0 });
});

const c = (o: Partial<OperatorCharger>): OperatorCharger => ({ id: 'chg_1', ocppId: 'GD-1', siteName: 'Site', lifecycle: 'live', freshness: 'live', lastSeenAt: '2026-12-03T14:59:00Z', utilisation30d: 0.2,
  connectors: [{ connectorNo: 1, standard: 'CCS2', status: 'available', powerKw: 60 }], ...o });

test('charger status comes only from reported state', () => {
  assert.equal(chargerStatus(c({})), 'available');
  assert.equal(chargerStatus(c({ connectors: [{ connectorNo: 1, standard: 'CCS2', status: 'inuse', powerKw: 60 }] })), 'charging');
  assert.equal(chargerStatus(c({ connectors: [{ connectorNo: 1, standard: 'CCS2', status: 'faulted', powerKw: 60 }] })), 'faulted');
  assert.equal(chargerStatus(c({ freshness: 'stale' })), 'unknown');
  assert.equal(chargerStatus(c({ freshness: 'unavailable' })), 'offline');
  assert.equal(chargerStatus(c({ lifecycle: 'commissioning' })), 'commissioning');
  assert.equal(statusFamily('faulted'), 'offline');
  assert.equal(maxPowerKw(c({ connectors: [] })), null);
});

test('fleet counts: utilisation unavailable is null, never 0', () => {
  assert.equal(fleetCounts([c({ utilisation30d: null })]).utilisation, null);
  const f = fleetCounts([c({}), c({ freshness: 'stale' }), c({ lifecycle: 'planned' })]);
  assert.deepEqual({ ...f, utilisation: Math.round(f.utilisation! * 1000) / 1000 }, { live: 2, online: 1, offline: 1, faulted: 0, utilisation: 0.2 });
});

test('a refused command is rejected; a timeout or server error is UNKNOWN and never resent', () => {
  assert.equal(commandPhaseAfterError({ status: 403, code: 'forbidden' }).phase, 'rejected');
  assert.equal(commandPhaseAfterError({ status: 409, code: 'conflict' }).phase, 'rejected');
  for (const e of [{ status: 0, code: 'network' }, { status: 0, code: 'timeout' }, { status: 502, code: 'outcome_unknown' }, { status: 503 }, new Error('x')]) {
    const r = commandPhaseAfterError(e);
    assert.equal(r.phase, 'unknown');
    assert.equal(r.resend, false);
  }
});
