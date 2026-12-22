// C.10.3C: figures of live screens that used to be wrong or invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, mainCurrency } from '../src/model/money';
import { energyFlow, energyTiles, lastDay, type HourBucket } from '../src/model/energy-flow';
import { commandSteps, commandText } from '../src/model/chargers';
import { disputedMinor, queueOrder, type SupportCase } from '../src/model/cases';
import { zonedDayTime } from '../src/model/format';
import { OpsApp } from '../src/OpsApp';
import { applyLive } from '../src/live';
import { liveFixture } from './live-fixtures';

test('amounts keep the currency they were recorded in and are never converted', () => {
  assert.equal(amount({ amountMinor: 5050, currency: 'XCD' }, 2), 'EC$ 50.50');
  assert.equal(amount({ amountMinor: 5050, currency: 'JMD' }), 'J$ 51');
  assert.equal(amount(null), '—');
  const live: any = new OpsApp({ mode: 'live' }), demo: any = new OpsApp({ mode: 'demo' });
  live.state = { ...live.state, currency: 'USD' }; demo.state = { ...demo.state, currency: 'USD' };
  assert.equal(live.money(50.5, 2), '50.50', 'live: as recorded, whatever the prototype\'s currency button holds');
  assert.equal(demo.money(27, 2), '10.00', 'prototype: its own fixed rate');
});

test('the console speaks the currency of the organisation\'s records', () => {
  assert.equal(mainCurrency([{ currency: 'BBD' }, { currency: 'BBD' }, { currency: 'XCD' }, null]), 'BBD');
  assert.equal(mainCurrency([]), 'XCD');
  const live = liveFixture('fleet', 'empty');
  live.data.costsMtd = { data: [], totals: { energyKwh: 10, cost: { amountMinor: 12300, currency: 'BBD' } } };
  const out = applyLive(new OpsApp({ mode: 'demo' }).designVals(), live, helpers());
  assert.equal(out.currency, 'Bds$');
  assert.equal(out.fleetKpis.find((k: any) => k.label === 'COST · MONTH').value, 'Bds$ 123');
});

test('a cost in more than one currency is unknown, not zero', () => {
  const live = liveFixture('fleet', 'empty');
  live.data.costsMtd = { data: [], totals: { energyKwh: 10, cost: null, mixedCurrency: true } };
  const out = applyLive(new OpsApp({ mode: 'demo' }).designVals(), live, helpers());
  assert.equal(out.fleetKpis.find((k: any) => k.label === 'COST · MONTH').value, '—');
  assert.ok(out.costKpis.filter((k: any) => k.label.startsWith('COST')).every((k: any) => k.value === '—'));
});

const hour = (t: string, x: Partial<HourBucket> = {}): HourBucket => ({ t, complete: true, generationKwh: 10, consumptionKwh: 8, gridImportKwh: 1, gridExportKwh: 3, batterySocPct: 50, ...x });
test('energy flow: the last 24 hours, not everything since the previous midnight; the hour is named by its start and end', () => {
  const s = Array.from({ length: 38 }, (_, i) => hour(new Date(Date.UTC(2026, 11, 21, i)).toISOString().slice(0, 19)));
  const d = lastDay(s)!;
  assert.equal(d.hours, 24);
  assert.equal(d.generation, 240);
  assert.equal(d.hourLabel, '13:00–14:00');
  assert.equal(lastDay([hour('2026-12-21T00:00:00', { complete: false })]), null);
});
test('energy flow: what the site does not meter is "—", never 0 kW', () => {
  const d = lastDay([hour('2026-12-21T12:00:00', { consumptionKwh: null, gridImportKwh: null, gridExportKwh: null, batterySocPct: null })])!;
  const t = energyTiles(d, 30);
  assert.deepEqual([t['BUILDING LOAD']!.value, t.GRID!.value, t['BATTERY SOC']!.value, t['SOLAR NOW']!.value], ['—', '—', '—', '10 kW']);
  assert.equal(energyFlow(d).find((x) => x.label === 'Solar used on site (incl. battery)')!.value, '—');
  assert.doesNotMatch(JSON.stringify(t), /200 kWh/);
});

test('an unknown command outcome is not shown as accepted, and no reason is invented', () => {
  assert.deepEqual(commandSteps('unknown').map((s) => s.label), ['SUBMITTED', 'OUTCOME UNKNOWN']);
  assert.match(commandText('unknown', 'X-1'), /may or may not have reached X-1/);
  assert.doesNotMatch(commandText('rejected', 'X-1'), /Faulted|connector/);
  assert.match(commandText('rejected', 'X-1', 'The charger is not live.'), /The charger is not live\./);
  assert.deepEqual(commandSteps('completed').map((s) => s.label), ['SUBMITTED', 'ACCEPTED', 'COMPLETED']);
});

test('disputes: undecided first with the oldest on top; an amount nobody recorded is not zero', () => {
  const c = (id: string, ageHours: number, decision: 'refund' | null = null) => ({ id, ageHours, decision, requestedAmountMinor: null, paidMinor: null }) as SupportCase;
  assert.deepEqual(queueOrder([c('new', 1), c('done', 90, 'refund'), c('old', 50)]).map((x) => x.id), ['old', 'new', 'done']);
  assert.equal(disputedMinor(c('x', 1)), null);
});

test('a departure time is set on the organisation\'s own clock', () => {
  const now = Date.UTC(2026, 11, 22, 12);
  assert.equal(new Date(zonedDayTime(0, '06:30', now, 'America/Grenada')).toISOString(), '2026-12-22T10:30:00.000Z');
  assert.equal(new Date(zonedDayTime(1, '06:30', now, 'America/Jamaica')).toISOString(), '2026-12-23T11:30:00.000Z');
});

function helpers(): any {
  const app: any = new OpsApp({ mode: 'live' });
  return { s: app.state, cur: 'EC$', money: (x: number, dp?: number) => app.money(x, dp), setState: () => {}, toast: () => {}, reload: () => {}, client: {}, apiError: String };
}
