// A commissioned customer's facility of 50 kWp with one synthetic day, driven through the real doors: import, storage, API, draft, second
// reviewer, issue. Shared by the tests of stage 1 (s1-*.test.ts). Nothing here calculates a figure.
import { expect } from 'vitest';
import { createApp } from '../src/http/app';
import { approveReport, harness, U } from './helpers';

export const Z = 'America/Grenada', DAY = '2026-10-31', NEXT = '2026-11-01', START = Date.parse('2026-10-31T04:00:00Z'), Q = 900_000;
export type Channels = Partial<Record<'generation' | 'consumption' | 'grid_import' | 'grid_export' | 'battery_charge' | 'battery_discharge' | 'poa_irradiation', number | null>>;
/** 96 quarters of the day; `fill` gives the channels of one of them (hour as a number: 12.25 is 12:15). null is an empty cell. */
export const day = (channels: (keyof Channels)[], fill: (hour: number) => Channels, days = 1) =>
  [['timestamp', ...channels].join(','), ...Array.from({ length: 96 * days }, (_, k) => { const v = fill((k % 96) / 4); return [stamp(k), ...channels.map((c) => (v[c] === null ? '' : v[c] ?? 0))].join(','); })].join('\n');
/** Local time without an offset, as a portal writes it. */
export const stamp = (k: number) => new Date(START - 4 * 3_600_000 + k * Q).toISOString().slice(0, 16).replace('T', ' ');
export const daylight = (h: number) => h >= 6 && h < 18;
export const ALL = ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge'] as const;

export async function bench(env: Record<string, string> = {}) {
  const h = await harness(env), app = createApp(h.deps, h.svc); let n = 0;
  const ok = (r: { status: number; json: any }, ...s: number[]) => { expect(s.length ? s : [200, 201], JSON.stringify(r.json)?.slice(0, 400)).toContain(r.status); return r.json; };
  const sys = async (sql: string, p: unknown[] = []) => (await h.deps.db.sys((q) => q.query<any>(sql, p))).rows;
  const raw = async (method: string, path: string, as: string, body?: string) => { const r = await app.request(path, { method, headers: { authorization: `Bearer ${await h.token(as)}`, ...(body == null ? {} : { 'content-type': 'text/csv' }) }, body }); return { status: r.status, text: await r.text(), headers: r.headers }; };
  /** A new facility in service since January, with tariffs of EC$ 1.00 and 0.40. */
  const site = async (o: { battery?: boolean; kwp?: number; confirmed?: boolean; since?: string } = {}) => {
    const id = `esite_s1_${++n}`;
    ok(await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Stage 1', id, name: `SYNTHETIC stage 1 roof ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: o.kwp ?? 50, refYieldPerDay: 4.4 } }));
    ok(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 100, exportCreditMinorPerKwh: 40 } }));
    if (o.confirmed) await sys('UPDATE energy_sites SET tariffs_confirmed=true WHERE id=$1', [id]);
    if (o.battery) await sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter, status, capacity_kwh) VALUES ($1,'ten_harbour',$2,'battery','SYNTHETIC','B-40',$1,'none','in_service',40)`, [`edev_${id}`, id]);
    const l = ok(await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: o.since ?? '2026-01-01', statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.' } }));
    ok(await h.req('POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { as: U.reviewer, body: { decision: 'confirmed' } })); return id;
  };
  const send = async (id: string, csv: string, q = '', as: string = U.energyMgr) => { const r = await raw('POST', `/v1/energy/sites/${id}/import${q}`, as, csv); return { status: r.status, json: JSON.parse(r.text) }; };
  const period = `from=${DAY}&to=${NEXT}`;
  const kpis = async (id: string, as: string = U.energyMgr, p = period) => { const r = ok(await h.req('GET', `/v1/energy/sites/${id}/performance?${p}`, { as })); return Object.assign(Object.fromEntries(r.kpis.map((k: any) => [k.id, k])) as Record<string, any>, { $: r }); };
  const page = async (id: string, as: string = U.energyMgr, p = period) => ok(await h.req('GET', `/v1/energy/sites/${id}?${p}`, { as }));
  const list = async (as: string = U.energyMgr, p = period) => ok(await h.req('GET', `/v1/energy/sites?${p}`, { as }));
  const preview = async (id: string, format: 'html' | 'csv', as: string = U.energyMgr) => (await raw('GET', `/v1/energy/sites/${id}/report?${period}&format=${format}`, as)).text;
  const draft = async (id: string, kind = 'performance') => ok(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind, from: DAY, to: NEXT } })).revisionId as string;
  const step = (rv: string, what: string, as: string = U.energyMgr, body: unknown = {}) => h.req('POST', `/v1/energy/report-revisions/${rv}/${what}`, { as, body });
  const approve = (rv: string, as: string = U.reviewer) => approveReport(h, rv, as);
  const document = async (rv: string, format: 'html' | 'csv', as: string = U.energyMgr) => { const r = await raw('GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`, as); expect(r.status, r.text.slice(0, 300)).toBe(200); return r.text; };
  /** Draft, submission, approval by a second person, issue. */
  const issue = async (id: string) => { const rv = await draft(id); ok(await step(rv, 'submit')); ok(await approve(rv)); ok(await step(rv, 'issue')); return { rv, html: await document(rv, 'html'), csv: await document(rv, 'csv') }; };
  const stored = async (id: string) => (await sys(`SELECT count(*)::int AS n, sum(generation_kwh)::float8 AS generation, string_agg(DISTINCT source || '/' || quality, ' ') AS marks FROM energy_intervals WHERE energy_site_id=$1`, [id]))[0];
  return { h, app, ok, sys, raw, site, send, kpis, page, list, preview, draft, step, approve, document, issue, stored, close: () => h.close() };
}
/** What a person reads: the text of a page without its tags. */
export const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, '’').replace(/\s+/g, ' ');
/** The row of an indicator in the printed table: value, source, method. */
export const printed = (html: string, name: string) => { const m = new RegExp(`<tr><td>${name.replace(/[()]/g, '\\$&')}</td><td class="n">(.*?)</td><td>(.*?)</td><td>(.*?)</td></tr>`).exec(html); return m ? { value: plain(m[1]!).trim(), source: m[2]!, method: plain(m[3]!).trim() } : null; };
/** A line of the CSV after its name. */
export const cell = (csv: string, name: string) => csv.split('\r\n').map((l) => l.split(',')).find((l) => l[0] === name)?.slice(1) ?? null;
