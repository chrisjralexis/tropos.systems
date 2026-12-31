// C.9.6.1 (C961-10): a report distinguishes zero from "not assessed" and "not applicable". The planned REAP Conference
// facility (200 kW AC design, not in service) must not read as a facility that produced 0 kWh against an expectation
// of 0 kWh with "no faults"; a period without telemetry must not claim that no faults occurred.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { reportCsv, reportDays, reportMonths, reportHtml, RENDERER_VERSION, type ReportInput } from '../src/services/energy-report';

let h: Awaited<ReturnType<typeof harness>>;
let app: ReturnType<typeof import("../src/http/app").createApp>;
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

  describe('days without any data (C.10.3A)', () => {
    // 1 to 10 June 2026 in Grenada. Data on seven days: six complete, one with gaps. Nothing at all on 4, 5 and 6 June.
    const day = (d: number, complete = true) => ({ day: `2026-06-${String(d).padStart(2, '0')}`, generationKwh: 100, consumptionKwh: 50, complete });
    const report = async (daily: ReportInput['daily'], over: Partial<ReportInput> = {}): Promise<ReportInput> => {
      const r = await app.request('/v1/energy/sites', { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } });
      const site = ((await r.json()) as { data: any[] }).data.find((x) => x.id === 'esite_harbour_cold');
      return { kind: 'performance', dataBasis: 'synthetic', timezone: 'America/Grenada', site: { ...site, period: { from: '2026-06-01T04:00:00.000Z', to: '2026-06-11T04:00:00.000Z' }, dataCompleteness: 0.65 },
        daily, alarms: [], workOrders: [], recommendation: null, recommendations: [], generatedAt: '2026-06-20T12:00:00Z', showMoney: false, ...over };
    };
    const some = [day(1), day(2), day(3), day(7), day(8, false), day(9), day(10)];

    it('are counted and said; a period with silent days is never called complete', async () => {
      const html = reportHtml(await report(some));
      expect(html).toContain('6 of 10 days were complete; 1 had gaps or was partial and 3 had no data. Totals include only data received; gaps are not filled.');
      expect(html).not.toMatch(/days in the period were complete/);
      // In the chart, in their own place: one mark for the day with gaps, one band over 4 to 6 June (each day is 65.2 wide).
      expect(html.match(/◌<\/text>/g)).toHaveLength(1);
      expect([...html.matchAll(/<rect x="([\d.]+)" y="20" width="([\d.]+)"[^>]*class="none"/g)].map((m) => [m[1], m[2]])).toEqual([['223.6', '195.6']]);
      expect(html).toContain('>1 Jun 2026</text>'); expect(html).toContain('>10 Jun 2026</text>');
    });
    it('leave the bars of the other days side by side, inside the chart', async () => {
      const html = reportHtml(await report(some.slice(2))); // the period begins with two silent days
      const bars = [...html.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="([\d.]+)" fill="(#\w+)"/g)].filter((m) => m[4] !== '#EFEDE8').map((m) => ({ x: Number(m[1]), w: Number(m[2]), h: Number(m[3]) })).filter((b) => b.h > 0).sort((a, b) => a.x - b.x);
      expect(bars).toHaveLength(10); // generation and consumption on five days
      bars.forEach((b, i) => expect(b.x + b.w).toBeLessThanOrEqual((bars[i + 1]?.x ?? 680) + 0.01));
    });
    it('only a period with every day complete is called complete', async () => {
      const html = reportHtml(await report(Array.from({ length: 10 }, (_, i) => day(i + 1))));
      expect(html).toContain('A reading was received for every quarter hour of all 10 days in the period.');
      expect(html).not.toMatch(/◌<\/text>|class="none"/);
    });
    it('are listed in the CSV with empty cells, never zero', async () => {
      const csv = reportCsv(await report(some));
      expect(csv).toContain('2026-06-04,,,no\r\n'); expect(csv.match(/^2026-06-\d\d,/gm)).toHaveLength(10);
    });
    it('an annual review lists the months without data as well', async () => {
      const r = await report([day(1)], { kind: 'annual', monthly: [{ month: '2026-02', generationKwh: 900, completeness: 0.4 }, { month: '2026-04', generationKwh: 1000, completeness: 1 }] });
      r.site.period = { from: '2026-01-01T04:00:00.000Z', to: '2027-01-01T04:00:00.000Z' }; r.generatedAt = '2026-05-10T12:00:00Z';
      expect(reportMonths(r).map((m) => [m.month, m.generationKwh])).toEqual([['2026-01', null], ['2026-02', 900], ['2026-03', null], ['2026-04', 1000], ['2026-05', null]]); // June has not come
      expect(reportHtml(r)).toContain('<tr><td>Mar 2026</td><td class="n">—</td><td class="n">0.0%</td></tr>');
    });
    it('a day that has not come yet is not a day without data', async () => {
      const r = await report([day(1), day(2), day(3, false)], { generatedAt: '2026-06-03T16:00:00Z' });
      expect(reportDays(r).map((d) => d.day)).toEqual(['2026-06-01', '2026-06-02', '2026-06-03']);
      expect(reportHtml(r)).toContain('2 of 3 days were complete; 1 had gaps or was partial.');
    });
    it('the days before a facility was commissioned are not asked for, and the report says so once (C.10.7)', async () => {
      const r = await report([day(6), day(7), day(8), day(9), day(10)]); r.site.commissionedOn = '2026-06-06';
      expect(reportDays(r).map((d) => d.day)).toEqual(['2026-06-06', '2026-06-07', '2026-06-08', '2026-06-09', '2026-06-10']);
      const html = reportHtml(r); expect(html).toContain('In service on 5 of the 10 days of this period.'); expect(html).toContain('was commissioned on 6 Jun 2026'); expect(html).toContain('A reading was received for every quarter hour of all 5 days in the period.');
    });
    it('prints its key and header in colour, and lets a long table continue on the next page', async () => {
      const css = reportHtml(await report(some)).split('</style>')[0]!;
      expect(css).toMatch(/print-color-adjust:exact/); expect(css).not.toMatch(/section\{break-inside/); expect(css).toMatch(/tr,svg[^{]*\{break-inside:avoid-page\}/);
    });
    it('the renderer has a new version, so a report approved in the earlier wording is not issued in this one', () => expect(RENDERER_VERSION).toBe('tropos.energy.report/3.3'));
  });
});
