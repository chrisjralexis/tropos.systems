// Stage 5.1 (B79): a fleet manager can tell a complete cost from a partial one, from one that is not known, and from a genuine zero.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costWords, energyWords, perKmWords, together, type FleetCost } from '../src/model/fleet-cost';
import { dayValue, daysTotal, leftOut, noBars } from '../src/views/DayBars';
import { fleetAttention } from '../src/model/fleet';
import { OpsApp } from '../src/OpsApp';
import { applyLive } from '../src/live';
import { liveFixture } from './live-fixtures';

const m = (amountMinor: number, currency = 'XCD') => ({ amountMinor, currency });
const c = (o: Partial<FleetCost>): FleetCost => ({ sessions: 2, pricedSessions: 2, unpricedSessions: 0, freeSessions: 0, sessionsWithoutEnergy: 0, energyKwh: 20, knownEnergyKwh: 20, cost: null, knownCost: null, amounts: [], ...o } as FleetCost);
const whole = c({ cost: m(3000), knownCost: m(3000), costState: 'complete', costPerKm: m(30), amounts: [{ sessions: 2, gross: m(3000) }] });
const free = c({ cost: m(0), knownCost: m(0), costState: 'complete', freeSessions: 2, costPerKm: m(0), amounts: [{ sessions: 2, gross: m(0) }] });
const part = c({ sessions: 3, knownCost: m(1000), costState: 'partial', unpricedSessions: 1, amounts: [{ sessions: 2, gross: m(1000) }] });
const unknown = c({ sessions: 20, costState: 'unavailable', unpricedSessions: 20 });
const mixed = c({ sessions: 3, costState: 'mixed_currency', mixedCurrency: true, unpricedSessions: 1, amounts: [{ sessions: 1, gross: m(700, 'USD') }, { sessions: 1, gross: m(1000) }] });
const none = c({ sessions: 0, cost: m(0), knownCost: m(0), costState: 'no_sessions', energyKwh: 0, knownEnergyKwh: 0 });

test('each state has words of its own', () => {
  assert.deepEqual([whole, free, part, unknown, mixed, none].map((x) => costWords(x, 2)), [
    { value: 'EC$ 30.00', known: false, note: 'every session has a price' }, { value: 'EC$ 0.00', known: false, note: '2 sessions, free of charge' },
    { value: 'EC$ 10.00', known: true, note: 'incomplete: 1 of 3 sessions has no price' }, { value: '—', known: false, note: 'not known: none of 20 sessions has a price' },
    { value: '—', known: false, note: 'US$ 7.00 + EC$ 10.00: not added together, and 1 of 3 sessions has no price' }, { value: 'EC$ 0.00', known: false, note: 'no charging in this period' }]);
  assert.deepEqual([whole, free, part, unknown, mixed, none].map((x) => perKmWords(x).value), ['EC$ 0.30', 'EC$ 0.00', '—', '—', '—', '—']);
  assert.match(perKmWords(part).note, /not calculated: 1 of 3/);
  assert.deepEqual(energyWords(c({ energyKwh: null, knownEnergyKwh: 10, sessionsWithoutEnergy: 1 })), { value: 10, known: true, note: 'incomplete: 1 of 2 sessions without a meter reading' });
  assert.equal(energyWords(c({ energyKwh: null, knownEnergyKwh: null, sessionsWithoutEnergy: 2 })).value, null);
});
test('the vehicles of a depot: what one lacks, the sum lacks', () => {
  assert.equal(costWords(together([whole, none, free])).value, 'EC$ 30'); assert.equal(together([whole, none, free]).costState, 'complete');
  assert.deepEqual(costWords(together([whole, unknown])), { value: 'EC$ 30', known: true, note: 'incomplete: 20 of 22 sessions have no price' });
  assert.equal(together([unknown, unknown]).costState, 'unavailable'); assert.equal(together([whole, c({ ...whole, cost: m(700, 'USD'), amounts: [{ sessions: 2, gross: m(700, 'USD') }] })]).costState, 'mixed_currency');
  assert.equal(together([]).costState, 'no_sessions'); assert.equal(together([whole, c({ energyKwh: null, knownEnergyKwh: null, sessionsWithoutEnergy: 2 })]).energyKwh, null);
});
test('an answer of an older Core is read as before', () => {
  const old = { sessions: 2, energyKwh: 20, cost: m(3000) }; assert.equal(costWords(old).value, 'EC$ 30');
  assert.equal(costWords({ ...old, cost: null, mixedCurrency: true }).note, 'charged in more than one currency: not added together');
});

const helpers = () => { const app: any = new OpsApp({ mode: 'live' }); return { s: app.state, money: app.money.bind(app), setState: () => {}, toast: () => {}, apiError: String, reload: () => {}, client: {} } as any; };
const screen = (role: 'fleet' | 'orgrole', data: object) => { const live = liveFixture(role, 'empty'); Object.assign(live.data, data); return applyLive(new OpsApp({ mode: 'demo' }).designVals(), live, helpers()); };
const kpi = (list: any[], label: string) => list.find((k) => k.label === label);
const veh = (plate: string, x: FleetCost) => ({ vehicleId: plate, plate, model: 'M', ...x });

test('overview and cost screen: the label itself says that only a part is known', () => {
  const costs = { data: [veh('P1', whole), veh('P2', part), veh('P3', unknown), veh('P4', none)], totals: { ...part, sessions: 25, unpricedSessions: 21, knownCost: m(4000) } }, o = screen('fleet', { costs, costsMtd: costs });
  assert.equal(kpi(o.fleetKpis, 'COST · MONTH'), undefined); assert.deepEqual([kpi(o.fleetKpis, 'KNOWN COST · MONTH').value, kpi(o.fleetKpis, 'KNOWN COST · MONTH').note], ['EC$ 40', 'month to date · incomplete: 21 of 25 sessions have no price']);
  assert.equal(kpi(o.fleetKpis, 'COST / KM').value, '—'); assert.equal(kpi(o.costKpis, 'KNOWN COST MTD').value, 'EC$ 40'); assert.equal(kpi(o.costKpis, 'COST / VEHICLE').value, '—');
  assert.deepEqual(o.costRows.map((r: any) => [r.name.slice(0, 2), r.value, r.known]), [['P3', '—', false], ['P1', 'EC$ 30', false], ['P2', 'EC$ 10', true]]);
  assert.equal(o.costRowsAll.length, 3);
});
test('a genuine zero is shown as a zero', () => {
  const costs = { data: [veh('P1', free)], totals: free }, o = screen('fleet', { costs, costsMtd: costs });
  assert.deepEqual([kpi(o.fleetKpis, 'COST · MONTH').value, kpi(o.fleetKpis, 'COST · MONTH').note], ['EC$ 0', 'month to date · 2 sessions, free of charge']); assert.equal(o.costRows[0].value, 'EC$ 0');
});
test('departments: known, incomplete, already over', () => {
  const d = (o: object) => ({ name: 'D', vehicles: 1, budget: m(5000), energyKwh: 20, sessions: 3, unpricedSessions: 0, otherCurrencySessions: 0, overBudget: false, ...o });
  const o = screen('orgrole', { departments: [d({ spend: m(1000) }), d({ spend: null, knownSpend: m(1000), unpricedSessions: 1, overBudget: null }), d({ spend: null, knownSpend: m(6000), unpricedSessions: 1, overBudget: true }), d({ spend: null, knownSpend: null, unpricedSessions: 3, overBudget: null, energyKwh: null, knownEnergyKwh: null })] }).departments;
  assert.deepEqual(o.map((x: any) => [x.spend, x.known, x.note]), [['EC$ 10', false, null], ['EC$ 10', true, 'Incomplete: of 3 sessions, 1 without a price. Whether it is within the budget is not known.'],
    ['EC$ 60', true, 'Incomplete: of 3 sessions, 1 without a price. Already over the budget.'], ['—', false, 'Incomplete: of 3 sessions, 3 without a price. Whether it is within the budget is not known.']]);
  assert.equal(o[3].kwh, '—'); assert.equal(o[2].c, '#C13B2E');
});
test('the chart of the days: a day without prices is not a day without cost', () => {
  const s = { keys: ['2026-12-01', '2026-12-02'], values: [15, null], otherCurrency: 0, unpriced: 3, currency: 'EC$' };
  assert.equal(dayValue(null), 'no price yet'); assert.equal(daysTotal(s), 'Total EC$ 15.00 known · no price yet on 2 Dec · ? = no price yet'); assert.match(leftOut(s)!, /3 completed session\(s\) have no price yet/);
  assert.match(noBars({ ...s, values: [null, null] }, 'Charging cost').text, /missing data, not zero/); assert.match(noBars({ ...s, unpriced: 0, values: [0, 0] }, 'Charging cost').text, /zero charging cost, not missing data/);
});

test('B80: a vehicle whose driver can no longer drive asks for another one, and the person can choose', async () => {
  const live = liveFixture('fleet', 'sparse'), v = (live.data as any).ready[0]; v.tenantId = 'ten_a'; v.readiness = 'ACTION REQUIRED'; v.reason = 'Assign another driver.'; v.assignment = { userId: 'usr_old', driver: 'Ann', driverActive: false, departureAt: '2020-01-01T10:00:00Z', requiredSocPct: 80, note: null };
  assert.equal(fleetAttention([v])[0]!.title, 'X 1 needs another driver');
  (live.data as any).drivers = [{ id: 'usr_new', displayName: 'Ben', tenantId: 'ten_a' }, { id: 'usr_b', displayName: 'Cy', tenantId: 'ten_b' }];
  const said: string[] = [], sent: any[] = [], h = (s: object) => ({ ...helpers(), s: { ...helpers().s, ...s }, toast: (t: string) => said.push(t), client: { assign: async (b: any) => { sent.push(b); } } }) as any, base = () => new OpsApp({ mode: 'demo' }).designVals();
  const needs = applyLive(base(), live, h({ fvEdit: 'needs' })); assert.match(needs.fvDriver, /Ann · can no longer drive/); await needs.fvChoices[0].pick(); assert.equal(sent.length, 0); assert.match(said[0]!, /can no longer be given a vehicle/);
  const pick = applyLive(base(), live, h({ fvEdit: 'driver' })); assert.deepEqual(pick.fvChoices.map((x: any) => x.label), ['Ben']); await pick.fvChoices[0].pick();
  assert.deepEqual(sent, [{ vehicleId: 'veh_x', userId: 'usr_new', departureAt: undefined, requiredSocPct: 80, note: undefined }]);
  (live.data as any).drivers = []; assert.match(applyLive(base(), live, h({ fvEdit: 'driver' })).fvChoicesNote, /No active fleet driver/);
  (live.data as any).drivers = null; assert.match(applyLive(base(), live, h({ fvEdit: 'driver' })).fvChoicesNote, /could not be loaded/);
});
