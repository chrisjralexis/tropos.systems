// C.10.1: the fleet overview's status rule, and the site owner's figures when Core withholds or cannot give them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, fleetAttention, fleetSummary, statusBoard, type FleetVehicle } from '../src/model/fleet';
import { hostView, type HostSite } from '../src/model/host';
import { noticeRetention, noticeStates } from '../src/model/notice';
import { cappedNote, SESSION_LIMIT, type OperatorSession } from '../src/model/sessions';

const v = (plate: string, readiness: string, charging = false): FleetVehicle => ({ plate, readiness, reason: `because ${plate}`, charging: charging ? { charger: 'C1' } : null });

test('a vehicle that is charging but will miss its departure needs a person: the board and the list agree', () => {
  const fleet = [v('A', 'ACTION REQUIRED', true), v('B', 'CHARGING', true), v('C', 'READY'), v('D', 'DATA STALE'), v('E', 'NO DATA'), v('F', 'UNASSIGNED'), v('G', 'WAITING'), v('H', 'DATA STALE', true), v('I', 'READY', true)];
  assert.equal(bucketOf(fleet[0]!), 'ACTION REQUIRED');
  const board = Object.fromEntries(statusBoard(fleet).map((b) => [b.label, b.count]));
  assert.deepEqual(board, { 'ACTION REQUIRED': 1, READY: 2, CHARGING: 2, WAITING: 2, 'NO CURRENT DATA': 2 });
  assert.equal(statusBoard(fleet).reduce((a, b) => a + b.count, 0), fleet.length, 'every vehicle once');
  assert.deepEqual(fleetAttention(fleet).map((a) => [a.tag, a.title]), [['ACTION', 'A will miss its departure'], ['STALE', 'D has not reported recently'], ['STALE', 'H has not reported recently']]);
});

test('the attention list is complete, and only departures still ahead are "next"', () => {
  assert.equal(fleetAttention(Array.from({ length: 9 }, (_, i) => v(`P${i}`, 'ACTION REQUIRED'))).length, 9, 'it was cut to three');
  const hm = (iso: string) => iso.slice(11, 16), now = Date.parse('2026-12-22T10:00:00Z');
  const car = (depot: string, departureAt: string | null) => ({ depot, assignment: { departureAt } });
  assert.equal(fleetSummary([car('X', '2026-12-22T09:00:00Z'), car('Y', '2026-12-22T11:30:00Z'), car('Y', '2026-12-22T11:30:00Z')], hm, now), '3 vehicles across 2 depots · next departure 11:30');
  assert.equal(fleetSummary([car('X', '2026-12-22T09:00:00Z')], hm, now), '1 vehicle across 1 depot · no departure ahead');
  assert.equal(fleetSummary([car('X', '2026-12-22T11:00:00Z'), car('X', '2026-12-22T12:00:00Z')], hm, now), '2 vehicles across 1 depot · next departures 11:00–12:00');
});

test('a chart built from the latest sessions says when older days are missing', () => {
  const many = (oldest: string) => Array.from({ length: SESSION_LIMIT }, (_, i) => ({ id: `s${i}`, requestedAt: i ? '2026-12-20T15:00:00Z' : oldest }) as OperatorSession);
  assert.match(cappedNote(many('2026-12-14T15:00:00Z'), '2026-12-08')!, /back to 2026-12-14: that day and earlier days are incomplete/);
  assert.equal(cappedNote(many('2026-12-01T15:00:00Z'), '2026-12-08'), undefined, 'the limit is outside the period');
  assert.equal(cappedNote(many('2026-12-14T15:00:00Z').slice(1), '2026-12-08'), undefined, 'all sessions were read');
});

const f = { money: (n: number, dp = 0) => n.toFixed(dp), symbol: (c: string) => ({ XCD: 'EC$', BBD: 'Bds$' })[c] ?? c, fallbackSymbol: 'EC$' };
const x = (n: number, currency = 'XCD') => ({ amountMinor: n, currency });
const site = (o: Partial<HostSite> = {}): HostSite => ({ name: 'Quay', agreementRef: 'HA-1', hostSharePct: 18.4, sessions: 12, energyKwh: 313.6, utilisation: 0.005, suppressed: false, suppressionThreshold: 5, currency: 'XCD', mixedCurrency: false, gross: x(58309), net: x(50703), tax: x(7606), hostShare: x(9329), ...o });
const kpi = (h: ReturnType<typeof hostView>, label: string) => h.kpis.find((k) => k.label === label)!;

test('site owner: withheld figures are "—" with the reason, never 0 kWh or "null"', () => {
  const h = hostView([site({ sessions: null, energyKwh: null, utilisation: null, suppressed: true })], f);
  for (const label of ['ENERGY DELIVERED', 'SESSIONS', 'UTILISATION']) assert.deepEqual([kpi(h, label).value, kpi(h, label).note], ['—', 'withheld: fewer than 5 sessions']);
  assert.equal(kpi(h, 'YOUR SHARE').value, 'EC$ 93', 'the amount owed is never withheld');
  assert.deepEqual([h.heading, h.sub], ['Quay', 'Agreement HA-1 · 18.4% of net revenue']);
});

test('site owner: a site billed in two currencies has no amount, and sites in different currencies are not added', () => {
  const none = { currency: null, mixedCurrency: true, gross: null, net: null, tax: null, hostShare: null };
  const mixed = hostView([site(none), site({ name: 'Bay' })], f);
  assert.equal(kpi(mixed, 'YOUR SHARE').value, '—');
  assert.deepEqual(mixed.rows.map((r) => r.gross), ['—', '583.09', '—']);
  assert.match(mixed.rows[2]!.meta, /Not totalled/);
  assert.deepEqual(mixed.share.map((r) => r.value), ['—', '—', '—', '—']);
  assert.equal(hostView([site(), site({ currency: 'BBD' })], f).rows[2]!.gross, '—');
  assert.equal(hostView([site(), site()], f).rows[2]!.gross, '1166.18');
  assert.equal(kpi(hostView([site({ currency: 'BBD' })], f), 'YOUR SHARE').value, 'Bds$ 93', 'the site’s own currency');
  assert.deepEqual(hostView([], f).rows, []);
});

test('driver notice: periods and settings are the ones Core applies, and a missing period is not invented', () => {
  const retention = [{ dataClass: 'vehicle_telemetry', retainDays: 395, action: 'delete' }, { dataClass: 'payments', retainDays: null, action: 'keep' }, { dataClass: 'jobs', retainDays: 30, action: 'delete' }];
  assert.deepEqual(noticeRetention({ retention }), [{ label: 'Readiness and battery readings', period: '395 DAYS' }, { label: 'Charging and cost records', period: 'KEPT · PERIOD UNDER REVIEW' }]);
  assert.deepEqual(noticeRetention({}), []);
  const location = (revokedAt: string | null, vehicleId = 'v1') => ({ consents: [{ vehicleId, scopes: ['soc', 'location'], revokedAt }] });
  assert.equal(noticeStates(location(null), 'v1')[0]!.state, 'ON, WITH YOUR CONSENT');
  assert.equal(noticeStates(location('2026-12-01T00:00:00Z'), 'v1')[0]!.state, 'OFF');
  assert.equal(noticeStates(location(null, 'v2'), 'v1')[0]!.state, 'OFF', 'consent for another vehicle');
});
