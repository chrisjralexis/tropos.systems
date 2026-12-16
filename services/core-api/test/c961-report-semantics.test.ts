// C.9.6.1 (C961-10): a report distinguishes zero from "not assessed" and "not applicable". The planned REAP Conference
// facility (200 kW AC design, not in service) must not read as a facility that produced 0 kWh against an expectation
// of 0 kWh with "no faults"; a period without telemetry must not claim that no faults occurred.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { reportHtml } from '../src/services/energy-report';

let h: Awaited<ReturnType<typeof harness>>;
let app: { request: (url: string, init?: RequestInit) => Promise<Response> };
const get = async (site: string, kind: string, format = 'html') => {
  const r = await app.request(`/v1/energy/sites/${site}/report?format=${format}&kind=${kind}`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
  expect(r.status, await r.clone().text()).toBe(200);
  return r.text();
};
beforeAll(async () => { h = await harness(); app = (await import('../src/http/app')).createApp(h.deps, h.svc); });
afterAll(async () => { await h.close(); });

describe('report semantics for planned facilities and missing data (C961-10)', () => {
  it('a planned facility states not applicable, never 0 kWh, expected 0 kWh or "no faults"', async () => {
    for (const kind of ['performance', 'annual', 'maintenance']) {
      const html = await get('esite_reap_200kwac', kind);
      expect(html, kind).not.toMatch(/>0 kWh</);
      expect(html, kind).not.toMatch(/No faults or maintenance in this period/);
      expect(html, kind).not.toMatch(/No alarms or maintenance recorded/);
      if (kind !== 'maintenance') {
        expect(html, kind).toMatch(/Planned facility\./);
        expect(html, kind).toMatch(/Not applicable — planned facility, not in service/);
        expect(html, kind).not.toContain('Daily generation and consumption');
      }
      expect(html, kind).toMatch(/Not monitored — the facility is planned and not in service/);
    }
    const csv = await get('esite_reap_200kwac', 'performance', 'csv');
    expect(csv).toMatch(/lifecycle,planned/);
    expect(csv).toMatch(/generation_kwh,\r\n/);
    expect(csv).not.toMatch(/generation_kwh,0/);
  });

  it('an operating facility with telemetry keeps its measured figures and its plain "no alarms" statement', async () => {
    const html = await get('esite_harbour_cold', 'performance');
    expect(html).not.toMatch(/Planned facility\./);
    expect(html).not.toMatch(/Not applicable — planned facility/);
    expect(html).toContain('Daily generation and consumption');
    const csv = await get('esite_harbour_cold', 'performance', 'csv');
    expect(csv).toMatch(/lifecycle,operating/);
  });

  it('a period with no telemetry: expectation not assessed, alarms "—", and no claim that no faults occurred', async () => {
    const r = await app.request('/v1/energy/sites', { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
    const list = (await r.json()) as { data?: any[] } | any[];
    const site = (Array.isArray(list) ? list : list.data!).find((x: any) => x.id === 'esite_harbour_cold');
    expect(site).toBeTruthy();
    const html = reportHtml({ kind: 'performance', dataBasis: 'none', site: { ...site, generationKwh: null, expectedKwh: 0, commissionedOn: site.commissionedOn ?? null },
      daily: [], alarms: [], workOrders: [], recommendation: null, recommendations: [], generatedAt: '2026-12-16T00:00:00Z', showMoney: false });
    expect(html).toMatch(/Not assessed — no days with generation data/);
    expect(html).not.toMatch(/>0 kWh</);
    expect(html).toMatch(/<span>Alarms in period<\/span><b>—<\/b>/);
    expect(html).toMatch(/faults may not have been detected/);
    expect(html).not.toMatch(/No alarms or maintenance recorded/);
  });
});
