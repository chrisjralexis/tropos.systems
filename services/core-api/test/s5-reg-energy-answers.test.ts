// Stage 5, regression of the energy figures: what the output check and the assistant say about them. By an AI tester, no approval by an engineer.
import { mkdirSync, writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench, everywhere, file, hhmm, isSun, NIGHT, span, type Any, type Bench, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench(); }); afterAll(() => b.close());
const F = '2026-11-13', T = '2026-11-20'; // seven whole days before "today", 20 November
/** 0.5 kWh a quarter hour of sun, all of it used: 24 kWh a day where 40 are expected. */
const LOW = (k: number): Row => (isSun(k) ? [0.5, 0.5, 0, 0] : NIGHT);
const said = (x: Any) => x.statements.map((s: Any) => `${s.text} ${s.uncertainty}`).join(' ');
const whole = (x: Any) => JSON.stringify(x);
const keep = (o: unknown) => { if (process.env.S5_OUT) { mkdirSync(process.env.S5_OUT, { recursive: true }); writeFileSync(`${process.env.S5_OUT}/${(expect.getState().currentTestName ?? 'x').replace(/[^\w]+/g, '_').slice(0, 90)}.json`, JSON.stringify(o, null, 1)); } };
const look = async (id: string) => { const check = await b.check(id), ev = await b.evidence(id), co = await b.copilot(id); keep({ check, ev, co }); return { check, ev, co }; };

describe('energy.current and the output check', () => {
  it('M01 168 of 280 kWh in seven days: the page, the check and the evidence say the same', async () => {
    const id = await b.site(); await b.bring(id, file(span(F, T), LOW)); const e = await everywhere(b, id, F, T, { generation: 168, consumption: 252, imp: 84, exp: 0, expected: 280, losses: 112, deviation: -40, savings: 168, selfConsumption: 100, received: 100 }); expect(e.bad).toEqual([]); expect(e.day.underperformance.ratio).toBeCloseTo(0.6, 2);
    const { check, ev } = await look(id); expect(check.status).toBe('below'); expect(said(check.current)).toMatch(/168/); expect(said(check.current)).toMatch(/280/); expect(said(check.current)).toMatch(/estimate/i); expect(said(ev)).toMatch(/168/); expect(ev.evidence[0]).toMatchObject({ validity: 'valid', coverage: 1, period: { from: F, to: '2026-11-19', timeZone: 'America/Grenada' } });
    expect(ev.evidence[0].source).not.toMatch(/measured/i); expect(whole(ev)).toMatch(/file|reported/i);
  });
  it('M02 one hour a day estimated by the portal: the answer says that a part is an estimate', async () => {
    const id = await b.site(); await b.bring(id, file(span(F, T), LOW, 4, { head: 'estimated', cell: (k) => (k >= 48 && k < 52 ? 'yes' : 'no') })); const { k } = await b.perf(id, F, T); expect(k.generation.provenance).toBe('estimated');
    const { check, ev, co } = await look(id); const text = (x: Any) => whole(x).replace(/estimated from the size|expected[^"]{0,80}estimat\w*/gi, '');
    expect(text({ s: ev.evidence[0].source, l: ev.evidence[0].limitations, t: said(ev) }), 'the evidence').toMatch(/(readings?|output|generation|part)[^".]{0,80}estimat|estimat[^".]{0,80}(readings?|by the source|by the portal|part)/i); expect(whole(check.current)).toMatch(/estimat/i); expect(whole(co.evidence)).toMatch(/estimated/);
  });
  it('M02s simulated readings are called simulated', async () => {
    const id = await b.site({ synthetic: true }); await b.bring(id, file(span(F, T), LOW)); await b.sql(`UPDATE energy_intervals SET quality='simulated' WHERE energy_site_id=$1`, [id]); const e = await everywhere(b, id, F, T, { generation: 168 }); expect(e.bad).toEqual([]);
    expect(e.p.k.generation.provenance).toBe('simulated'); expect(e.p.k.self_consumption.provenance).toBe('simulated'); expect(e.day.provenance.generation).toBe('simulated'); expect(e.row.provenance.generation).toBe('simulated'); expect(e.p.j.dataBasis).toBe('synthetic'); expect(e.csv).toMatch(/generation,168,kWh,simulated/); expect(e.html).toMatch(/SYNTHETIC|simulated/i); expect(e.iv.every((x) => x.quality === 'simulated')).toBe(true);
    const { check, ev, co } = await look(id); expect(whole(ev)).toMatch(/simulated|synthetic/i); expect(whole(check.current)).toMatch(/simulated|synthetic/i); expect(whole(co)).toMatch(/simulated|synthetic/i);
  });
  it('M03 a day is missing: not known, and 144 kWh are not presented as the output of seven days', async () => {
    const id = await b.site(); await b.bring(id, file(span(F, T).filter((d) => d !== '2026-11-16'), LOW)); const e = await everywhere(b, id, F, T, { generation: 144, consumption: 216, received: 100 * 6 / 7, expected: 240, availability: null }); expect(e.bad).toEqual([]);
    const gap = e.day.series.find((x: Any) => x.t.startsWith('2026-11-16')); expect(gap?.generationKwh ?? null).toBeNull(); expect(gap?.complete ?? false).toBe(false); const { check, ev } = await look(id); expect(check.status).toBe('unknown'); expect(ev.evidence[0].validity).toBe('not_proven'); expect(ev.evidence[0].coverage).toBeCloseTo(6 / 7, 2); expect(said(ev)).not.toMatch(/\b0 kWh/);
  });
  it('M04 seven days of zero: 0 kWh and low, not "no readings"', async () => {
    const id = await b.site(); await b.bring(id, file(span(F, T), (k) => (isSun(k) ? [0, 0.5, 0.5, 0] : NIGHT))); const e = await everywhere(b, id, F, T, { generation: 0, expected: 280, losses: 280, savings: 0 }); expect(e.bad).toEqual([]); const { check, ev } = await look(id); expect(check.status).toBe('below'); expect(said(ev)).toMatch(/\b0 (of|kWh)|nothing/i);
  });
  it('M05 no reading at all: not known, and no 0 anywhere', async () => { const id = await b.site(), { check, ev, co } = await look(id); expect(check.status).toBe('unknown'); expect(said(ev)).not.toMatch(/\b0(\.0)? ?(kWh|%)/); expect(co.evidence.filter((x: Any) => x.value === 0).map((x: Any) => x.ref), 'only that 0 % arrived is a 0').toEqual(['kpi:data_completeness']); });
  it('M06 the days before today, on the clock of the facility: Tokyo is at 21 November', async () => {
    const id = await b.site({ zone: 'Asia/Tokyo' }); await b.bring(id, file(span('2026-11-13', '2026-11-20'), LOW)); const a = await b.evidence(id); expect(a.evidence[0].period.to).toBe('2026-11-19'); expect(a.evidence[0].freshness.state, 'the 20th is over in Tokyo and has no readings').toBe('behind');
    await b.bring(id, file(['2026-11-20'], (k) => (isSun(k) ? [1, 0.5, 0, 0.5] : NIGHT))); const { ev } = await look(id); expect(ev.evidence[0]).toMatchObject({ period: { from: '2026-11-14', to: '2026-11-20' }, validity: 'valid', freshness: { state: 'current' } }); expect(said(ev)).toMatch(/192/);
  });
  it('M07 a corrected file changes the answer, the page and the evidence together', async () => {
    const id = await b.site(); await b.bring(id, file(span(F, T), LOW)); const a = await b.evidence(id); await b.bring(id, file(span(F, T), (k) => (isSun(k) ? [0.8, 0.5, 0, 0.3] : NIGHT))); const c = await look(id); expect(c.check.status).toBe('normal'); expect(said(c.ev)).toMatch(/268\.8|269/); expect(a.statements[0].id).not.toBe(c.ev.statements[0].id); expect((await b.perf(id, F, T)).k.generation.value).toBeCloseTo(268.8, 3);
  });
  it('M08 the assistant has the figures of the performance page of the same thirty days, 22 October to today', async () => {
    const id = await b.site(); await b.bring(id, file(span('2026-10-22', T), LOW)); const { co } = await look(id); expect(co.evidence.find((x: Any) => x.ref === 'context:period').value).toBe('2026-10-22 to 2026-11-20'); const { k } = await b.perf(id, '2026-10-22', '2026-11-21'); expect(k.generation.value).toBe(29 * 24);
    const asked = (x: Any) => (x.ref === 'kpi:estimated_savings' ? x.value * 100 : x.value); /* EC$ there, cents here */ const other = co.evidence.map((x: Any) => ({ ...x, value: x.value == null ? null : asked(x) })).filter((x: Any) => x.ref.startsWith('kpi:') && k[x.ref.slice(4)] && (k[x.ref.slice(4)].value ?? null) !== (x.value ?? null)).map((x: Any) => `${x.ref} ${x.value} / ${k[x.ref.slice(4)].value}`); expect(other).toEqual([]);
  });
  it('M09 New York, a week with a day of 25 hours: 168 of 280 kWh', async () => {
    const id = await b.site({ zone: 'America/New_York' }); await b.bring(id, file(span('2026-10-25', '2026-11-01'), LOW)); await b.bring(id, ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh', ...Array.from({ length: 100 }, (_, i) => { const k = i < 8 ? i : i - 4; return [`2026-11-01T${hhmm(k)}:00${i < 8 ? '-04:00' : '-05:00'}`, ...LOW(k)].join(','); })].join('\n') + '\n');
    b.clock('2026-11-02T06:00:00Z'); try { const { check, ev } = await look(id); expect(ev.evidence[0]).toMatchObject({ validity: 'valid', coverage: 1, period: { from: '2026-10-26', to: '2026-11-01' } }); expect(check.status).toBe('below'); expect(said(ev)).toMatch(/168 kWh, 60 % of the 280/); } finally { b.clock('2026-11-20T15:00:00Z'); }
  });
});
