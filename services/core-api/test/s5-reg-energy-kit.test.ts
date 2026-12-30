// Stage 5, regression of the energy figures by an independent tester (an AI with the knowledge of a renewable energy performance engineer; no approval by an
// engineer). The kit: a facility, a file, and one reader for each surface that shows a figure. Synthetic data only. Nothing here calculates with product code:
// the expected figures were worked out by hand from the readings before the first answer was looked at (see the report of the stage).
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { approveReport, harness, U } from './helpers';

export type Any = any; // eslint-disable-line
export { U };
export const DAY_MS = 86_400_000;
/** One quarter hour: generation, consumption, import, export, charge, discharge, irradiation. null or missing: an empty cell. */
export type Row = (number | null | string)[];
export const HEADS = ['generation_kwh', 'consumption_kwh', 'grid_import_kwh', 'grid_export_kwh', 'battery_charge_kwh', 'battery_discharge_kwh', 'poa_irradiation_kwh_m2'];
export const isSun = (k: number) => k >= 24 && k < 72;
export const SUN: Row = [1, 0.5, 0, 0.5], NIGHT: Row = [0, 0.25, 0.25, 0];
export const std = (k: number): Row => (isSun(k) ? SUN : NIGHT);
export const plus = (date: string, n: number) => new Date(Date.parse(date) + n * DAY_MS).toISOString().slice(0, 10);
export const hhmm = (k: number) => `${String(k >> 2).padStart(2, '0')}:${String((k % 4) * 15).padStart(2, '0')}`;
/** A file in the local time of the facility, as a portal writes it. `f` gives a row, or null for a row that is not in the file. */
export const file = (days: string[], f: (k: number, date: string) => Row | null = std, cols = 4, extra?: { head: string; cell: (k: number, date: string) => string }) =>
  [['timestamp', ...HEADS.slice(0, cols), ...(extra ? [extra.head] : [])].join(','),
    ...days.flatMap((d) => Array.from({ length: 96 }, (_, k) => k).flatMap((k) => { const r = f(k, d); return r ? [[`${d} ${hhmm(k)}`, ...Array.from({ length: cols }, (_, c) => r[c] ?? ''), ...(extra ? [extra.cell(k, d)] : [])].join(',')] : []; }))].join('\n') + '\n';
export const span = (from: string, to: string) => { const out: string[] = []; for (let d = from; d < to; d = plus(d, 1)) out.push(d); return out; };

/** The figures of one facility and period as one surface shows them. undefined: this surface does not show it. null: shown as not known. */
export type Figures = Partial<Record<'generation' | 'consumption' | 'imp' | 'exp' | 'yield' | 'expected' | 'selfConsumption' | 'solarShare' | 'savings' | 'bill' | 'pr' | 'co2' | 'received' | 'availability' | 'inverters' | 'losses' | 'deviation', number | null>>;

export const cells = (line: string) => { const out: string[] = []; let cur = '', q = false; for (let i = 0; i < line.length; i++) { const c = line[i]!; if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
export const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
/** Every table row of a page: label -> the other cells as text. The first one of a label counts. */
export const rowsOf = (html: string) => { const m = new Map<string, string[]>(); for (const tr of html.match(/<tr[\s>][\s\S]*?<\/tr>/g) ?? []) { const c = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((x) => text(x[1]!)); if (c.length > 1 && !m.has(c[0]!)) m.set(c[0]!, c.slice(1)); } return m; };

export async function bench(env: Record<string, string> = {}) {
  const h = await harness(env); let n = 0;
  const must = (r: { status: number; json: Any }, ...s: number[]) => { expect(s.length ? s : [200, 201], JSON.stringify(r.json)?.slice(0, 600)).toContain(r.status); return r.json; };
  const sql = async <T = Any>(q: string, p: unknown[] = []) => (await h.deps.db.sys((c) => c.query<Any>(q, p))).rows as T[];
  const raw = async (as: string, method: string, p: string, body?: string) => { const r = await h.app.request(p, { method, headers: { authorization: `Bearer ${await h.token(as)}`, ...(body == null ? {} : { 'content-type': 'text/csv' }) }, body }); return { status: r.status, headers: r.headers, text: await r.text() }; };
  type Site = { zone?: string; territory?: string; kwp?: number; since?: string; confirmed?: boolean; synthetic?: boolean; battery?: number };
  const site = async (o: Site = {}) => {
    const id = `esite_s5_${++n}_${Math.random().toString(36).slice(2, 7)}`;
    must(await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Stage 5', id, name: `SYNTHETIC stage 5 roof ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: o.kwp ?? 10, refYieldPerDay: 4 } }));
    must(await h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 100, exportCreditMinorPerKwh: 40 } }));
    // No door sets these four (the API creates facilities in Grenada, confirms no tariff and marks no facility synthetic): set-up only.
    if (o.zone) await sql('UPDATE energy_sites SET timezone=$2 WHERE id=$1', [id, o.zone]);
    if (o.territory) await sql('UPDATE energy_sites SET territory=$2 WHERE id=$1', [id, o.territory]);
    if (o.confirmed) await sql('UPDATE energy_sites SET tariffs_confirmed=true WHERE id=$1', [id]);
    if (o.synthetic) await sql(`UPDATE energy_sites SET record_kind='synthetic' WHERE id=$1`, [id]);
    const l = must(await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: o.since ?? '2024-01-01', statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.' } }));
    must(await h.req('POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { as: U.reviewer, body: { decision: 'confirmed' } }));
    if (o.battery) await device(id, { kind: 'battery', capacityKwh: o.battery });
    return id;
  };
  const device = async (id: string, extra: Record<string, unknown> = {}) => must(await h.req('POST', `/v1/energy/sites/${id}/devices`, { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'SYNTHETIC', model: 'S5', serial: `S5-${++n}-${Math.random().toString(36).slice(2, 7)}`, ...(extra.kind === 'battery' ? {} : { ratedKw: 5 }), ...extra } })).id as string;
  const alarm = (id: string, dev: string | null, severity: string, from: string, to: string | null, source = 'reported') => sql(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, vendor_code, severity, message, source, raised_at, cleared_at) VALUES ($1,'ten_harbour',$2,$3,'S5',$4,'SYNTHETIC fault',$7,$5,$6)`, [`alm_s5_${++n}_${id}`, id, dev, severity, from, to, source]);
  /** The two steps of a person: check the file, then import it. */
  const send = async (id: string, csv: string, q = '') => { const r = await raw(U.energyMgr, 'POST', `/v1/energy/sites/${id}/import${q}`, csv); return { status: r.status, json: JSON.parse(r.text) as Any }; };
  const bring = async (id: string, csv: string, q = '') => { const c = await send(id, csv, `${q ? `${q}&` : '?'}dryRun=1`); expect(c.status, JSON.stringify(c.json).slice(0, 500)).toBe(200); const r = await send(id, csv, `${q ? `${q}&` : "?"}confirm=${c.json.validationToken}`); expect(r.status, JSON.stringify(r.json).slice(0, 500)).toBe(200); return { checked: c.json, ...r.json } as Any; };
  /** The clock of the test. A door that writes "today" writes this day. */
  const clock = (iso: string) => h.advance(Date.parse(iso) - h.deps.now().getTime());
  const rows = (id: string) => sql(`SELECT interval_start AS t, generation_kwh::float8 AS g, consumption_kwh::float8 AS c, grid_import_kwh::float8 AS i, grid_export_kwh::float8 AS e, source, quality, provider, channel_provenance AS cp FROM energy_intervals WHERE energy_site_id=$1 ORDER BY 1`, [id]);

  // ── one reader for each surface ──
  const per = (from: string, to: string) => `from=${from}&to=${to}`;
  const perf = async (id: string, from: string, to: string, as: string = U.energyMgr) => { const j = must(await h.req('GET', `/v1/energy/sites/${id}/performance?${per(from, to)}`, { as })); return { j, k: Object.fromEntries(j.kpis.map((x: Any) => [x.id, x])) as Record<string, Any> }; };
  const page = async (id: string, from: string, to: string, bucket = 'day', as: string = U.energyMgr) => must(await h.req('GET', `/v1/energy/sites/${id}?${per(from, to)}&bucket=${bucket}`, { as }));
  const list = async (from: string, to: string, as: string = U.energyMgr) => must(await h.req('GET', `/v1/energy/sites?${per(from, to)}`, { as }));
  const preview = async (id: string, from: string, to: string, format: 'html' | 'csv', kind = 'performance') => { const r = await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/report?${per(from, to)}&format=${format}&kind=${kind}`); expect(r.status, r.text.slice(0, 300)).toBe(200); return r.text; };
  const intervals = async (id: string, from: string, to: string) => { const r = await raw(U.energyMgr, 'GET', `/v1/energy/sites/${id}/intervals.csv?${per(from, to)}`); expect(r.status, r.text.slice(0, 300)).toBe(200); const [head, ...lines] = r.text.replace(/^\ufeff/, '').trim().split(/\r?\n/).map(cells); return lines.map((l) => Object.fromEntries(head!.map((c, i) => [c, l[i] ?? ''])) as Record<string, string>); };
  const draft = async (id: string, from: string, to: string, kind = 'performance') => must(await h.req('POST', `/v1/energy/sites/${id}/reports`, { as: U.energyMgr, body: { kind, from, to } })) as Any;
  const step = (rv: string, what: string, as: string = U.energyMgr, body: unknown = {}) => h.req('POST', `/v1/energy/report-revisions/${rv}/${what}`, { as, body });
  const approve = (rv: string, extra: Record<string, unknown> = {}) => approveReport(h, rv, U.reviewer, extra);
  const document = async (rv: string, format: 'html' | 'csv', as: string = U.energyMgr) => { const r = await raw(as, 'GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`); expect(r.status, r.text.slice(0, 300)).toBe(200); return r.text; };
  const issue = async (id: string, from: string, to: string, extra: Record<string, unknown> = {}) => { const d = await draft(id, from, to), rv = d.revisionId as string; must(await step(rv, 'submit')); must(await approve(rv, extra)); must(await step(rv, 'issue')); return { reportId: d.reportId ?? d.id, rv, html: await document(rv, 'html'), csv: await document(rv, 'csv') }; };
  const check = async (id: string) => must(await h.req('GET', `/v1/energy/sites/${id}/output-check`, { as: U.energyMgr }));
  const evidence = async (id: string) => must(await h.req('GET', `/v1/intelligence/evidence/energy.current:${id}`, { as: U.energyMgr }));
  const copilot = async (id: string, question = 'How did the facility perform?') => must(await h.req('POST', `/v1/energy/sites/${id}/copilot`, { as: U.energyMgr, body: { question } }));
  return { h, clock, must, sql, raw, site, device, alarm, send, bring, rows, perf, page, list, preview, intervals, draft, step, approve, document, issue, check, evidence, copilot, close: () => h.close() };
}
export type Bench = Awaited<ReturnType<typeof bench>>;

// ── the same figure in one form: kWh, %, EC$, kg ──
const pc = (x: number | null | undefined) => (x == null ? null : x * 100), cents = (m: Any) => (m == null ? null : m.amountMinor / 100);
export const ofKpis = (k: Record<string, Any>): Figures => { const v = (id: string) => (k[id] ? k[id].value : undefined); const m = (id: string) => (v(id) == null ? v(id) : v(id) / 100);
  return { generation: v('generation'), imp: v('grid_import'), exp: v('grid_export'), yield: v('specific_yield'), expected: v('expected_generation'), selfConsumption: v('self_consumption'), savings: m('estimated_savings'), bill: m('system_savings'), pr: v('performance_ratio'), co2: v('avoided_emissions'), received: v('data_completeness'), availability: v('plant_availability'), inverters: v('inverter_availability'), losses: v('generation_losses'), deviation: v('performance_deviation') }; };
export const ofSummary = (s: Any): Figures => ({ generation: s.generationKwh, consumption: s.consumptionKwh, imp: s.gridImportKwh, exp: s.gridExportKwh, yield: s.specificYield, expected: s.expectedKwh, selfConsumption: pc(s.selfConsumption), solarShare: pc(s.selfSufficiency), savings: cents(s.estimatedSavings), bill: cents(s.systemSavings), pr: pc(s.performanceRatio), co2: s.avoidedKgCo2, received: pc(s.dataCompleteness) });
export const ofSeries = (series: Any[]): Figures => { const t = (c: string) => { const v = series.map((b) => b[c]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) : null; }; return { generation: t('generationKwh'), consumption: t('consumptionKwh'), imp: t('gridImportKwh'), exp: t('gridExportKwh') }; };
/** Sums of the export of intervals, as a person would add them up in a spreadsheet. */
export const ofIntervals = (r: Record<string, string>[]): Figures => { const t = (c: string) => { const v = r.map((x) => x[c]).filter((x) => x !== '' && x != null).map(Number); return v.length ? v.reduce((a, b) => a + b, 0) : null; }; return { generation: t('generation_kwh'), consumption: t('consumption_kwh'), imp: t('grid_import_kwh'), exp: t('grid_export_kwh') }; };
export function ofCsv(csv: string): Figures & { top: Record<string, string>; kpi: Record<string, { value: string; unit: string; provenance: string; note: string }> } {
  const top: Record<string, string> = {}, kpi: Any = {}; let at = false;
  for (const line of csv.replace(/^\ufeff/, '').split(/\r?\n/)) { const c = cells(line); if (c[0] === 'kpi') { at = true; continue; } if (!line) { at = false; continue; } if (at) kpi[c[0]!] = { value: c[1], unit: c[2], provenance: c[3], note: c[4] ?? '' }; else if (!(c[0]! in top)) top[c[0]!] = c[1] ?? ''; }
  const f = ofKpis(Object.fromEntries(Object.entries(kpi).map(([id, x]: Any) => [id, { value: x.value === '' ? null : Number(x.value) }]))), t = (k: string) => (top[k] == null ? undefined : top[k] === '' ? null : Number(top[k]));
  return { ...f, consumption: t('consumption_kwh'), solarShare: t('self_sufficiency') == null ? t('self_sufficiency') : t('self_sufficiency')! * 100, top, kpi };
}
/** The figures at the head of the CSV, and the sum of its days: one document must not hold two answers. */
export const ofHead = (csv: string): Figures => { const { top } = ofCsv(csv), t = (k: string) => (top[k] == null ? undefined : top[k] === '' ? null : Number(top[k])), p = (k: string) => { const v = t(k); return v == null ? v : v * 100; }; return { generation: t('generation_kwh'), consumption: t('consumption_kwh'), imp: t('grid_import_kwh'), exp: t('grid_export_kwh'), selfConsumption: p('self_consumption'), solarShare: p('self_sufficiency'), received: p('data_completeness'), pr: p('performance_ratio') }; };
export const ofDays = (csv: string): Figures => { const l = csv.split(/\r?\n/), at = l.findIndex((x) => x.startsWith('day_local,')); if (at < 0) return {}; const d = l.slice(at + 1).map(cells).filter((c) => /^\d{4}-\d\d-\d\d$/.test(c[0]!)), t = (i: number) => { const v = d.map((c) => c[i]).filter((x) => x !== '' && x != null).map(Number); return v.length ? v.reduce((a, b) => a + b, 0) : null; }; return { generation: t(1), consumption: t(2) }; };
const num = (s: string | undefined) => { if (s == null) return undefined; const m = /(-?\d[\d,]*(?:\.\d+)?)/.exec(s.replace(/[−–]/g, '-')); return m ? Number(m[1]!.replace(/,/g, '')) : null; };
export const ofHtml = (html: string): Figures & { rows: Map<string, string[]> } => { const r = rowsOf(html), v = (l: string) => num(r.get(l)?.[0]);
  return { generation: v('Generation'), imp: v('Grid import'), exp: v('Grid export'), yield: v('Specific yield'), expected: v('Expected generation'), selfConsumption: v('Self-consumption'), savings: v('Estimated savings from solar energy'), bill: v('Estimated change of the bill, solar and battery'), pr: v('Performance ratio'), received: v('Readings received'), availability: v('Plant availability (data-based)'), inverters: v('Inverter availability'), losses: v('Estimated generation losses'), deviation: v('Performance deviation'), rows: r }; };

/** Half of the last digit that a surface prints, so that a rounded figure passes and another figure does not. */
export const ROUND: Record<string, number> = { generation: 0.051, consumption: 0.051, imp: 0.051, exp: 0.051, yield: 0.0051, expected: 0.051, selfConsumption: 0.051, solarShare: 0.051, savings: 0.0051, bill: 0.0051, pr: 0.051, co2: 0.51, received: 0.051, availability: 0.051, inverters: 0.051, losses: 0.051, deviation: 0.051 };
/** The printed report gives whole kWh. */
export const PRINTED: Record<string, number> = { generation: 0.501, consumption: 0.501, imp: 0.501, exp: 0.501, expected: 0.501, losses: 0.501, yield: 0.051 };
/** What a surface says against what was worked out by hand. Figures that a surface does not show are left out, never assumed. */
export function wrong(where: string, says: Figures, want: Figures, tol: Record<string, number> = {}) {
  const out: string[] = [];
  for (const [k, w] of Object.entries(want) as [keyof Figures, number | null][]) { const s = says[k]; if (s === undefined || w === undefined) continue; const ok = w == null || s == null ? w === s : Math.abs(s - w) <= (tol[k] ?? ROUND[k]!); if (!ok) out.push(`${where}: ${k} is ${s}, by hand ${w}`); }
  return out;
}
/** One facility and period on every surface. The figures by hand; `want` with null: must be shown as not known. */
export async function everywhere(b: Bench, id: string, from: string, to: string, want: Figures, o: { issue?: boolean; month?: boolean; tol?: Record<string, number>; skip?: string[]; note?: Record<string, unknown> } = {}) {
  const p = await b.perf(id, from, to), day = await b.page(id, from, to, 'day'), hour = await b.page(id, from, to, 'hour'), month = await b.page(id, from, to, 'month'), all = await b.list(from, to), row = all.data.find((x: Any) => x.id === id), iv = await b.intervals(id, from, to);
  const csv = await b.preview(id, from, to, 'csv'), html = await b.preview(id, from, to, 'html'), issued = o.issue ? await b.issue(id, from, to, o.note) : null;
  const seen: Record<string, Figures> = { 'performance JSON': ofKpis(p.k), 'page of the facility': ofSummary(day), 'bars by day': ofSeries(day.series), 'bars by hour': ofSeries(hour.series), 'bars by month': ofSeries(month.series), 'row of the portfolio': ofSummary(row), 'export of intervals': ofIntervals(iv), 'report CSV': ofCsv(csv), 'report CSV, head': ofHead(csv), 'report CSV, days': ofDays(csv), 'report HTML': ofHtml(html), ...(issued ? { 'issued CSV': ofCsv(issued.csv), 'issued CSV, head': ofHead(issued.csv), 'issued CSV, days': ofDays(issued.csv), 'issued HTML': ofHtml(issued.html) } : {}) };
  const bad = Object.entries(seen).filter(([w]) => !o.skip?.includes(w)).flatMap(([w, s]) => wrong(w, s, want, { ...(w.endsWith('HTML') ? PRINTED : {}), ...o.tol })); let n = 0; for (const [w, s] of Object.entries(seen)) if (!o.skip?.includes(w)) for (const [k, v] of Object.entries(want)) if (v !== undefined && (s as Any)[k] !== undefined) n++; count.figures += n;
  if (process.env.S5_OUT) { mkdirSync(process.env.S5_OUT, { recursive: true }); const name = (expect.getState().currentTestName ?? id).replace(/[^\w]+/g, '_').slice(0, 90); writeFileSync(path.join(process.env.S5_OUT, `${name}.json`), JSON.stringify({ want, compared: n, bad, seen, kpis: p.j.kpis.map(({ method: _m, ...x }: Any) => x), dataBasis: p.j.dataBasis, page: { ...day, devices: undefined, integrations: undefined }, hour: hour.series, csv, html: text(html) }, null, 1)); }
  return { bad, compared: n, p, day, hour, month, all, row, iv, csv, html, issued, seen };
}

/** Figures compared so far with one worked out by hand. S5_OUT=<directory> keeps the numbers of a run; never part of a verdict. */
export const count = { figures: 0 };
if (process.env.S5_OUT) afterEach(() => { mkdirSync(process.env.S5_OUT!, { recursive: true }); appendFileSync(path.join(process.env.S5_OUT!, 'counts.txt'), `${expect.getState().assertionCalls}\t${count.figures}\t${expect.getState().currentTestName}\n`); count.figures = 0; });

describe('the kit reads what it says it reads', () => {
  it('a figure that is wrong by more than its rounding is found, and a zero is not "not known"', () => {
    expect(wrong('x', { generation: 48 }, { generation: 48 })).toEqual([]); expect(wrong('x', { generation: 48.2 }, { generation: 48 })).toHaveLength(1);
    expect(wrong('x', { generation: 0 }, { generation: null })).toHaveLength(1); expect(wrong('x', { generation: null }, { generation: 0 })).toHaveLength(1); expect(wrong('x', {}, { generation: 48 })).toEqual([]);
  });
  it('the standard day balances: 48 of sun, 36 used, 12 bought, 24 sold', () => {
    const d = Array.from({ length: 96 }, (_, k) => std(k) as number[]), t = (c: number) => d.reduce((a, r) => a + r[c]!, 0); expect([t(0), t(1), t(2), t(3)]).toEqual([48, 36, 12, 24]); for (const r of d) expect(r[1]).toBe(r[0]! - r[3]! + r[2]!);
    expect(file(['2026-10-30']).split('\n')).toHaveLength(98);
  });
});
