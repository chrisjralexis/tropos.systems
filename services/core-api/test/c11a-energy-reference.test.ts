// C.11A: files with an answer that was worked out by hand (docs/samples/energy/reference). The same figure is asked for in every place that shows it.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { confirmLegacyForTest, harness, U } from './helpers';

interface File { csv: string[]; interval?: 60; status?: number; result?: Record<string, number> }
interface Case { id: string; why: string; arithmetic: string; zone?: string; inServiceOn?: string | null; closedOn?: string; refusedAfterClosing?: string[]; from?: string; to?: string; after?: string[]; files: File[];
  expect: { generationKwh: number | null; consumptionKwh?: number; completeness?: number; daylight?: number; outside?: number; buckets: [number | null, boolean][]; provenance?: Record<string, string>; stored?: Record<string, [number, string]> } }
const CASES = JSON.parse(readFileSync(new URL('../../../docs/samples/energy/reference/cases.json', import.meta.url), 'utf8')) as Case[];

let h: Awaited<ReturnType<typeof harness>>, app: ReturnType<typeof createApp>;
beforeAll(async () => { h = await harness(); app = createApp(h.deps, h.svc); });
afterAll(async () => { await h.close(); });
const sql = (q: string, a: unknown[] = []) => h.deps.db.sys((d) => d.query<any>(q, a)).then((r) => r.rows);
const get = async (path: string) => (await h.req('GET', path, { as: U.energyMgr })).json;

describe('energy reference cases', () => {
  it.each(CASES.map((c) => [c.id, c] as const))('%s', async (name, c) => {
    const id = `esite_ref_${name.replace(/-/g, '_')}`, zone = c.zone ?? 'America/Grenada', from = c.from ?? '2026-08-01', to = c.to ?? '2026-08-02', q = `?from=${from}&to=${to}`;
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id, tenantId: 'ten_harbour', portfolio: 'C11A reference', name: `SYNTHETIC ${name}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 100, refYieldPerDay: 4 } })).status).toBe(201);
    await sql('UPDATE energy_sites SET timezone=$2 WHERE id=$1', [id, zone]);
    if (c.inServiceOn !== null) { await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: c.inServiceOn ?? '2026-01-01', statement: 'SYNTHETIC facility of the reference cases, in service before Tropos.' } }); await confirmLegacyForTest(h, id); }
    for (const f of c.files) {
      const r = await app.request(`/v1/energy/sites/${id}/import${f.interval ? `?interval=${f.interval}` : ''}`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'text/csv' }, body: f.csv.join('\n') + '\n' });
      expect(r.status).toBe(f.status ?? 200); if (f.result) expect(await r.json()).toMatchObject(f.result);
    }
    for (const s of c.after ?? []) await sql(s, [id]);
    if (c.closedOn) { // as people do it: one asks, the customer decides
      const k = await h.req('POST', `/v1/energy/sites/${id}/closures`, { as: U.energyMgr, body: { kind: 'close', closedOn: c.closedOn, reason: 'SYNTHETIC: the plant was taken down.' } }); expect([k.status, k.json.error]).toEqual([201, undefined]);
      expect((await h.req('POST', `/v1/energy/closures/${k.json.id}/decision`, { as: U.harbour, body: { decision: 'applied' } })).status).toBe(200);
      const late = await app.request(`/v1/energy/sites/${id}/import`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'text/csv' }, body: c.refusedAfterClosing!.join('\n') }); expect(late.status).toBe(409);
    }

    const e = c.expect, page = await get(`/v1/energy/sites/${id}${q}`), listed = (await get(`/v1/energy/sites${q}`)).data.find((s: any) => s.id === id);
    const kpis = (await get(`/v1/energy/sites/${id}/performance${q}`)).kpis, kpi = (k: string) => kpis.find((x: any) => x.id === k) ?? { value: null, provenance: 'unavailable' };
    // One figure, five places: the page, its chart, the list of facilities, the indicators, the report.
    const known = page.series.filter((s: any) => s.generationKwh != null);
    expect(page.generationKwh, 'page').toBe(e.generationKwh); expect(listed.generationKwh, 'list').toBe(e.generationKwh); expect(kpi('generation').value, 'indicators').toBe(e.generationKwh);
    expect(known.length ? known.reduce((a: number, s: any) => a + s.generationKwh, 0) : null, 'chart').toBe(e.generationKwh);
    const report = await (await app.request(`/v1/energy/sites/${id}/report${q}&format=csv`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } })).text(), days = [...report.matchAll(/^(\d{4}-\d{2}-\d{2}),([\d.]+),.*,(yes|no)\r?$/gm)];
    expect(days.length ? days.reduce((a, d) => a + Number(d[2]), 0) : null, 'days of the report').toBe(e.generationKwh);
    expect(page.series.map((s: any) => [s.generationKwh, s.complete])).toEqual(e.buckets); expect(days.map((d) => d[3] === 'yes')).toEqual(e.buckets.filter(([v]) => v != null).map(([, x]) => x));
    if (e.completeness != null) { expect(page.dataCompleteness).toBeCloseTo(e.completeness, 6); expect(kpi('data_completeness').value).toBeCloseTo(e.completeness * 100, 1); }
    if (e.daylight != null) expect(page.daylightCompleteness).toBeCloseTo(e.daylight, 6);
    if (e.consumptionKwh != null) { expect(page.consumptionKwh).toBe(e.consumptionKwh); expect(page.series.reduce((a: number, s: any) => a + (s.consumptionKwh ?? 0), 0)).toBe(e.consumptionKwh); }
    expect(page.outsideService.readings).toBe(e.outside ?? 0);
    for (const [k, v] of Object.entries(e.provenance ?? {})) { expect(page.provenance[k], `origin of ${k}`).toBe(v); if (k === 'generation') expect(kpi('generation').provenance).toBe(v); }
    if (e.stored) { const { performanceInterval } = await import('../src/modules/energy-services'); const rows = (await sql('SELECT * FROM energy_intervals WHERE energy_site_id=$1', [id])).map(performanceInterval);
      const short = { generation: 'gen', battery_charge: 'bch', battery_discharge: 'bdis', poa_irradiation: 'poa' } as const;
      for (const [k, [sum, source]] of Object.entries(e.stored)) { const ch = short[k as keyof typeof short]; expect(rows.reduce((a, r) => a + (r[ch] ?? 0), 0), k).toBeCloseTo(sum, 6); expect(rows.every((r) => r.sources![ch] === source), `origin of ${k}`).toBe(true); } }
    // The export has every reading, also what no figure has, and says so; imported again, it changes nothing.
    const csv = (await get(`/v1/energy/sites/${id}/intervals.csv${q}`)) as unknown as string, lines = csv.split('\r\n').filter((l) => /^\d{4}/.test(l)); expect(lines.filter((l) => l.endsWith(',no'))).toHaveLength(e.outside ?? 0);
    if (!c.after && !c.closedOn && lines.length) { const back = await app.request(`/v1/energy/sites/${id}/import`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'text/csv' }, body: csv }); expect(await back.json()).toMatchObject({ written: 0, corrected: 0, unchanged: lines.length, keptMeasured: 0 }); }
  });
});
