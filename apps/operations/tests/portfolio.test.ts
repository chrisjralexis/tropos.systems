// C.10.6 (B33): the state of a site, from connectors that work, are broken, are silent or do not exist yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { portfolioAlerts, portfolioKpis, portfolioRows, siteState, type PortfolioSite } from '../src/model/portfolio';

const k = (status: string, freshness = 'live') => ({ status, freshness });
const site = (id: string, connectors: { status: string; freshness?: string }[], more: Partial<PortfolioSite> = {}): PortfolioSite =>
  ({ id, name: `GoG · ${id}`, parish: 'St. George', access: 'public', lifecycle: 'live', chargers: connectors.length ? [{ lifecycle: 'live', connectors }] : [], ...more });
const words = { energy: (x: number) => `${x} kWh`, percent: (x: number) => `${(x * 100).toFixed(1)}%` };

test('a site says what its connectors say, and why', () => {
  assert.deepEqual(siteState(site('a', [k('available'), k('inuse')])), { state: 'ONLINE', why: '2 connectors in order' });
  assert.deepEqual(siteState(site('b', [k('faulted'), k('available')])), { state: 'DEGRADED', why: '1 faulted of 2 connectors' });
  assert.deepEqual(siteState(site('c', [k('faulted'), k('offline')])), { state: 'OFFLINE', why: '1 faulted, 1 offline of 2 connectors' });
  assert.equal(siteState(site('d', [])).state, 'NO CHARGERS');
});

test('"available" from days ago is not current, and "not installed yet" is not offline', () => {
  assert.equal(siteState(site('a', [k('available', 'stale'), k('available', 'unavailable')])).state, 'NO CURRENT DATA');
  assert.deepEqual(siteState(site('b', [k('available'), k('available', 'stale')])), { state: 'DEGRADED', why: '1 without a recent report of 2 connectors' });
  assert.equal(siteState(site('c', [k('planned'), k('planned')])).state, 'PLANNED');
  assert.equal(siteState(site('d', [k('available')], { lifecycle: 'planned' })).state, 'PLANNED');
  assert.equal(siteState(site('e', [k('available'), k('planned')])).state, 'ONLINE', 'a planned connector does not count against a working one');
  const rows = portfolioRows([site('f', [k('available'), k('available', 'stale'), k('planned')])], null, words);
  assert.deepEqual([rows[0]!.free, rows[0]!.connectors], [1, 2], 'only a connector that has reported recently is free');
});

test('no session is zero, no report is unknown', () => {
  const sites = [site('a', [k('available')]), site('b', [k('available')])];
  const report = { sites: [{ siteId: 'a', sessions: 3, energyKwh: 120.4, utilisation: 0.016 }] };
  const rows = portfolioRows(sites, report, words);
  assert.deepEqual(rows.map((r) => [r.energy, r.energyKwh, r.uptime]), [['120.4 kWh', 120.4, '1.6%'], ['No sessions', 0, '—']]);
  assert.equal(portfolioKpis(sites, rows, report).find((x) => x.label === 'ENERGY MTD')!.value, '120');
  const unknown = portfolioRows(sites, null, words);
  assert.deepEqual(unknown.map((r) => [r.energy, r.energyKwh]), [['—', null], ['—', null]]);
  const kpi = portfolioKpis(sites, unknown, null).find((x) => x.label === 'ENERGY MTD')!;
  assert.deepEqual([kpi.value, kpi.note], ['—', 'the report of this month could not be loaded']);
});

test('the list of sites that need a person: the worst first, planned ones never', () => {
  const rows = portfolioRows([site('plan', [k('planned')]), site('ok', [k('available')]), site('half', [k('available'), k('offline')]), site('none', []), site('dark', [k('offline')]), site('silent', [k('available', 'stale')])], null, words);
  assert.deepEqual(portfolioAlerts(rows).map((a) => [a.tag, a.title]), [['OFFLINE', 'dark: no charger can be used'], ['WATCH', 'half: part of the chargers can be used'], ['STALE', 'silent: the state is not known']]);
});
