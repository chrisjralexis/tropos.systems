// Phase 6.1 §10: session and charger view models extracted from live.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amountByDay, paymentLabel, sessionRow, todayTotals, type DailySessions, type OperatorSession } from '../src/model/sessions';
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
});

test('session row keeps the currency with the cost and shows unavailable energy as —', () => {
  const r = sessionRow(s({ gross: { amountMinor: 2500, currency: 'BBD' }, energyKwh: null, receiptNumber: 'R-1' }), money, NOW.getTime());
  assert.deepEqual([r.id, r.cost, r.currency, r.kwh, r.dur, r.tone], ['R-1', '25.00', 'BBD', '—', '1:00:00', 'ok']);
  assert.equal(sessionRow(s({ gross: null }), money).cost, '—');
});

const day = (d: string, ...amounts: [number, number, string][]): DailySessions['days'][number] =>
  ({ day: d, sessions: amounts.reduce((n, a) => n + a[0], 0), energyKwh: 10 * amounts.length, amounts: amounts.map(([sessions, amountMinor, currency]) => ({ sessions, gross: { amountMinor, currency } })), unpriced: 0 });
const daily = (...days: DailySessions['days']): DailySessions => ({ period: { from: days[0]!.day, to: days.at(-1)!.day, timeZone: 'America/Grenada' }, days, now: { active: 0, activeSites: 0, interrupted: 0 } });

test('revenue today is never added across currencies (was summed as one figure in Phase 6)', () => {
  assert.deepEqual(todayTotals(daily(day('2026-12-02', [9, 90_000, 'XCD']), day('2026-12-03', [2, 2000, 'XCD']))), { count: 2, energyKwh: 10, revenue: { total: 20, currency: 'XCD', missing: 0, mixed: false } });
  const mixed = todayTotals(daily(day('2026-12-03', [1, 1500, 'XCD'], [1, 900, 'BBD'])));
  assert.deepEqual([mixed.revenue.total, mixed.revenue.mixed, mixed.energyKwh, mixed.count], [null, true, 20, 2]);
  assert.equal(todayTotals(daily(day('2026-12-03'))).count, 0);
});

test('a daily chart uses one currency; other currencies are counted, not converted, and a day whose sessions have no price yet is unknown, not 0', () => {
  const r = amountByDay(daily(day('2026-12-01', [1, 1500, 'XCD']), { ...day('2026-12-02'), sessions: 3, unpriced: 3 }, day('2026-12-03', [4, 6000, 'XCD'], [2, 900, 'BBD'])), 'XCD');
  assert.deepEqual(r, { keys: ['2026-12-01', '2026-12-02', '2026-12-03'], values: [15, null, 60], otherCurrency: 2, unpriced: 3 });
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
  assert.deepEqual({ ...f, utilisation: Math.round(f.utilisation! * 1000) / 1000 }, { live: 2, planned: 1, online: 1, offline: 1, faulted: 0, utilisation: 0.2 });
});

test('a charger that is not installed yet is planned, not offline (C.10.6)', () => {
  const site = c({ freshness: 'unavailable', connectors: [{ connectorNo: 1, standard: 'CCS2', status: 'planned', powerKw: 60 }] });
  const f = fleetCounts([c({}), site]);
  assert.deepEqual([f.live, f.planned, f.online, f.offline], [1, 1, 1, 0]);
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
