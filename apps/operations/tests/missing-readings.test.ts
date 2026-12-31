// What the console says when a session has no meter reading or no price (docs/qa/c9-calculation-verification.md §5). Unknown is a dash or a stated gap, never 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { revenueSummary } from '../src/model/finance';
import { hostView, type HostSite } from '../src/model/host';
import { portfolioKpis, portfolioRows, type PortfolioSite } from '../src/model/portfolio';

const xcd = (amountMinor: number) => ({ amountMinor, currency: 'XCD' }), words = { energy: (k: number | null) => (k == null ? '—' : `${k} kWh`), percent: (x: number) => `${x}` };
const place: PortfolioSite = { id: 'a', name: 'A', parish: 'St. George', access: 'public', lifecycle: 'live', chargers: [] };
test('revenue: the energy of the sites that have one, and how many sessions are in neither', () => {
  const site = (energyKwh: number | null, energy: number, price: number) => ({ gross: xcd(1150), net: xcd(1000), tax: xcd(150), energyKwh, missing: { energy, price } });
  const r = revenueSummary([site(null, 2, 0), site(10, 1, 1)], []);
  assert.deepEqual([r.energyKwh, r.sessionsWithoutEnergy, r.sessionsWithoutPrice, r.gross], [10, 3, 1, 23]);
  assert.equal(revenueSummary([site(null, 2, 0)], []).energyKwh, null); assert.equal(revenueSummary([], []).energyKwh, 0);
});
test('sites: a dash where nobody read, a stated gap where some did not, and 0 without a session', () => {
  const row = (sites: { sessions: number; energyKwh: number | null; missing: { energy: number } }[]) => {
    const report = { sites: sites.map((s) => ({ siteId: 'a', utilisation: null, ...s })) }, rows = portfolioRows([place], report, words), k = portfolioKpis([place], rows, report).find((x) => x.label === 'ENERGY MTD')!;
    return [rows[0]!.energyKwh, rows[0]!.energy, k.value, k.note];
  };
  assert.deepEqual(row([{ sessions: 2, energyKwh: null, missing: { energy: 2 } }]).slice(0, 3), [null, '—', '—']);
  assert.deepEqual(row([{ sessions: 3, energyKwh: 20, missing: { energy: 1 } }]), [20, '20 kWh', '20', 'kWh · without 1 session that has no meter reading']);
  assert.deepEqual(row([]), [0, 'No sessions', '0', 'kWh · completed sessions']);
});
test('the owner of a site: a share that is not whole says so, one that is not known is a dash', () => {
  const f = { money: (v: number, dp = 2) => v.toFixed(dp), symbol: () => 'EC$', fallbackSymbol: 'EC$' };
  const base: HostSite = { name: 'A', agreementRef: 'R', hostSharePct: 20, sessions: 6, energyKwh: 10, utilisation: null, currency: 'XCD', gross: xcd(1150), net: xcd(1000), tax: xcd(150), hostShare: xcd(200), amountsComplete: false, missing: { energy: 5, price: 5, duration: 6 } };
  const kpi = (s: HostSite, l: string) => hostView([s], f).kpis.find((k) => k.label === l)!;
  assert.match(kpi(base, 'YOUR SHARE').note, /a session has no price/); assert.match(kpi(base, 'ENERGY DELIVERED').note, /without 5 sessions/); assert.deepEqual([kpi(base, 'UTILISATION').value, kpi(base, 'UTILISATION').note], ['—', 'no session has a start and an end']);
  assert.equal(kpi({ ...base, gross: null, net: null, tax: null, hostShare: null }, 'YOUR SHARE').value, '—');
});
