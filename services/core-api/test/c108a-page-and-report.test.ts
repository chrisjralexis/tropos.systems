// C.10.8A: the page of a facility and its report are computed in two places (SQL for a portfolio, kpis.ts for one facility). They said different things
// about the same readings: a healthy plant stood at a performance ratio of 48 % on the page and 80 % in the report. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { NIGHTS_MISSING } from '@tropos/shared';
import { confirmLegacyForTest, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>, app: ReturnType<typeof createApp>;
beforeAll(async () => { h = await harness(); app = createApp(h.deps, h.svc); });
afterAll(async () => { await h.close(); });

const KWP = 100, YIELD = 4.4, DAYS = 10, HEAD = 'timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh,poa_irradiation';
/** The sun on a clear day in 96 quarters, 4.4 kWh/kWp × 100 kWp with a performance ratio of 0.8. */
const sun = (i: number) => (i >= 24 && i < 72 ? Math.sin(((i - 24) / 48) * Math.PI) : 0), G = (i: number) => 14.4 * sun(i), POA = (i: number) => 0.18 * sun(i);
type Cells = (string | number)[];
const full = (i: number, share = 1): Cells => { const g = G(i) * share; return [g.toFixed(4), 3, Math.max(0, 3 - g).toFixed(4), Math.max(0, g - 3).toFixed(4), POA(i).toFixed(5)]; };
/** null: the row is not in the file. */
const file = (cells: (day: number, i: number) => Cells | null) => `${HEAD}\n${Array.from({ length: DAYS * 96 }, (_, n) => { const d = Math.floor(n / 96) + 1, i = n % 96, c = cells(d, i);
  return c && `2026-11-${String(d).padStart(2, '0')} ${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')},${c.join(',')}`; }).filter(Boolean).join('\n')}\n`;
let made = 0;
async function facility(csv: string) {
  const id = `esite_c108a_p${++made}`;
  expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id, tenantId: 'ten_harbour', portfolio: 'C108A', name: `SYNTHETIC roof ${made}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: KWP, refYieldPerDay: YIELD } })).status).toBe(201);
  await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: '2026-01-01', statement: 'SYNTHETIC roof in service before onboarding to Tropos.' } }); await confirmLegacyForTest(h, id);
  const r = await app.request(`/v1/energy/sites/${id}/import`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'text/csv' }, body: csv }); expect(r.status).toBe(200);
  const Q = '?from=2026-11-01&to=2026-11-11', page = (await h.req('GET', `/v1/energy/sites/${id}${Q}`, { as: U.energyMgr })).json, list = (await h.req('GET', `/v1/energy/sites${Q}`, { as: U.energyMgr })).json.data.find((s: any) => s.id === id);
  const all = (await h.req('GET', `/v1/energy/sites/${id}/performance${Q}`, { as: U.energyMgr })).json.kpis, kpis = Object.fromEntries(all.map((k: any) => [k.id, k.value])) as Record<string, number | null>;
  const note = all.find((k: any) => k.id === 'data_completeness').note as string | undefined, report = (await app.request(`/v1/energy/sites/${id}/report${Q}&format=html`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } })).text();
  for (const k of ['generationKwh', 'expectedKwh', 'performanceRatio', 'underperformance', 'dataCompleteness', 'daylightCompleteness']) expect(list[k], `${id} ${k}: portfolio and page`).toEqual(page[k]);
  return { page, kpis, note, report: await report };
}
const near = (a: number | null, b: number | null, digits: number, what: string) => (a == null || b == null ? expect(a, what).toBe(b) : expect(a, what).toBeCloseTo(b, digits));
function same({ page: p, kpis: k }: Pick<Awaited<ReturnType<typeof facility>>, 'page' | 'kpis'>) {
  const pct = (x: number | null) => (x == null ? null : x * 100);
  near(p.generationKwh, k.generation!, 0, 'generation'); near(p.expectedKwh || null, k.expected_generation!, 0, 'expected generation'); near(pct(p.performanceRatio), k.performance_ratio!, 1, 'performance ratio');
  near(pct(p.selfConsumption), k.self_consumption!, 1, 'self-consumption'); near(p.specificYield, k.specific_yield!, 1, 'specific yield'); near(p.avoidedKgCo2, k.avoided_emissions!, -1, 'avoided emissions');
  near(p.estimatedSavings?.amountMinor ?? null, k.estimated_savings!, -1, 'savings');
}

describe('the page and the report say the same about the same readings', () => {
  it('REPRODUCED: generation not known on four days, irradiation known: still a healthy plant', async () => {
    const r = await facility(file((d, i) => (d <= 4 ? ['', ...full(i).slice(1)] : full(i)))); same(r);
    expect(r.page.performanceRatio).toBeCloseTo(0.8, 3); expect(r.page.underperformance.severity).toBe('none'); expect(r.page.expectedKwh).toBeCloseTo(6 * KWP * YIELD, 0); // it said 0.48 and "investigate"
  });
  it('REPRODUCED: four days without a value: expected are the six others, whether the rows are empty or not there', async () => {
    for (const none of [['', '', '', '', ''], null]) { const r = await facility(file((d, i) => (d <= 4 ? none : full(i)))); same(r); expect(r.page.expectedKwh).toBeCloseTo(6 * KWP * YIELD, 0); expect(r.page.dataCompleteness).toBeCloseTo(0.6, 3); } // empty rows: 4,400 kWh for six days
  });
  it('REPRODUCED: a portal without rows at night does not hide a plant that gives 60 % of what it should', async () => {
    const r = await facility(file((_, i) => (sun(i) || i === 24 ? [(G(i) * 0.6).toFixed(4), '', '', '', ''] : null))); same(r);
    expect(r.page.expectedKwh).toBeCloseTo(DAYS * KWP * YIELD, 0); expect(r.page.underperformance).toMatchObject({ severity: 'investigate', basis: 'expected-yield' }); expect(r.page.underperformance.ratio).toBeCloseTo(0.6, 2); // it said 1.2 and "none"
    expect(r.page.dataCompleteness).toBeCloseTo(0.5, 2);
    // C.10.9: the figure stays 50 %, and both say why. The report asked to "restore" a connection that was never broken.
    expect(r.page.daylightCompleteness).toBe(1); expect(r.kpis.data_completeness).toBeCloseTo(50, 0); expect(r.note).toBe(NIGHTS_MISSING);
    expect(r.report).toContain('The readings between 06:00 and 18:00 are complete; the source has none at night'); expect(r.report).toContain('Readings at night, if consumption matters'); expect(r.report).not.toContain('Restore data completeness');
  });
  it('C.10.9: a gap by day is still a gap, also beside missing nights', async () => {
    const r = await facility(file((d, i) => (sun(i) && d > 2 ? [G(i).toFixed(4), '', '', '', ''] : null))); same(r);
    expect(r.page.daylightCompleteness).toBeLessThan(0.85); expect(r.note).toBeUndefined(); expect(r.report).toContain('Restore data completeness'); expect(r.report).not.toContain('none at night');
    const whole = await facility(file((_, i) => full(i))); expect(whole.page).toMatchObject({ dataCompleteness: 1, daylightCompleteness: 1 }); expect(whole.note).toBeUndefined();
  });
  it('whatever is missing, wherever', async () => {
    let seed = 108; const random = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
    for (const share of [0.01, 0.04, 0.2]) same(await facility(file((_, i) => (random() < share / 2 ? null : full(i, 0.7 + random() * 0.3).map((c) => (random() < share ? '' : c))))));
  });
});
