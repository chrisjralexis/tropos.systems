// C.11I, after the independent audit of 28 December 2026: what a file says about its own readings is kept (F01), alarms of one inverter that
// overlap are one stop (F02), and where nothing reports faults, availability is not known (F03).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computePerformance, FAULTS_NOT_WATCHED, type PerformanceInput } from '@tropos/shared';
import { parseEnergyCsv } from '../src/modules/energy-import';
import { createApp } from '../src/http/app';
import { methodText } from '../src/services/report-words';
import { harness, U } from './helpers';

const Z = 'America/Grenada', H = 3_600_000, D = Date.parse('2026-11-10T04:00:00Z');
const read = (header: string, ...rows: string[]) => parseEnergyCsv([header, ...rows].join('\n'), { zone: Z, intervalMinutes: 15, mode: 'interval' });
const T = (n: number) => new Date(D + 8 * H + n * 900_000).toISOString();

describe('what a file says about its readings', () => {
  it('simulated or planned readings are refused, whatever the column is called', () => {
    for (const [heading, word] of [['Quality', 'simulated'], ['Source', 'Simulated'], ['data_source', 'SYNTHETIC'], ['Data Quality', 'forecast'], ['Origin', 'test'], ['Remarks', 'simulated'], ['Type', 'Synthetic'], ['generation_source', 'simulated'], ['Simulated', 'yes'], ['is_simulated', 'TRUE']]) {
      const r = read(`Timestamp,Generation (kWh),${heading}`, `${T(0)},1,${word}`); expect(r.intervals, heading).toEqual([]);
      expect(r.report.errors[0]!.message, heading).toMatch(/cannot be imported as a real one/);
    }
  });
  it('estimated and calculated stay so, a doubtful value is not taken over, and the check says it', () => {
    const r = read('Timestamp,Generation (kWh),Quality', `${T(0)},1,good`, `${T(1)},2,Estimated`, `${T(2)},3,interpolated`, `${T(3)},4,calculated`, `${T(4)},5,suspect`, `${T(5)},6,`);
    expect(r.report.errors).toEqual([]);
    expect(r.intervals.map((x) => [x.values.generation, x.source, x.quality])).toEqual([[1, 'reported', 'good'], [2, 'estimated', 'good'], [3, 'estimated', 'good'], [4, 'calculated', 'good'], [null, 'reported', 'missing'], [6, 'reported', 'good']]);
    const w = r.report.warnings.find((x) => x.code === 'marked_readings')!.message;
    expect(w).toContain('2 rows as estimated'); expect(w).toContain('1 row as calculated'); expect(w).toContain('1 row as doubtful'); expect(r.report.ignoredColumns).toEqual([]);
    expect(read('Timestamp,Generation (kWh),Estimated', `${T(0)},1,yes`, `${T(1)},1,no`).intervals.map((x) => x.source)).toEqual(['estimated', 'reported']);
    expect(read('Timestamp,Generation (kWh),Quality,Source', `${T(0)},1,good,estimated`).intervals[0]!.source).toBe('estimated'); // the weaker of two marks
  });
  it('an hour or a register that is estimated gives estimated quarters and intervals', () => {
    const o = { zone: Z, now: undefined } as const;
    expect(parseEnergyCsv(`timestamp,generation,quality\n${T(0)},4,estimated`, { ...o, intervalMinutes: 60, mode: 'interval' }).intervals.map((x) => x.source)).toEqual(Array(4).fill('estimated'));
    expect(parseEnergyCsv(`timestamp,generation,quality\n${T(0)},100,good\n${T(1)},101,estimated`, { ...o, intervalMinutes: 15, mode: 'cumulative' }).intervals.map((x) => x.source)).not.toContain('reported');
  });
  it('a word that Tropos does not know is asked about, once', () => {
    const r = read('Timestamp,Generation (kWh),Quality', `${T(0)},1,B7`, `${T(1)},2,B7`, `${T(2)},2,good`);
    expect(r.report.errorCount).toBe(1); expect(r.report.errors[0]!.message).toMatch(/"Quality" says "B7", which Tropos does not know/); expect(r.intervals).toEqual([]);
  });
  it('columns about something else change nothing', () => {
    const r = read('Timestamp,Generation (kWh),Inverter status,Expected (kWh),Plant,Quality', `${T(0)},1,error,1,Roof,measured`, `${T(1)},2,offline,0,Roof,OK`);
    expect(r.report.errors).toEqual([]); expect(r.intervals.map((x) => [x.values.generation, x.source])).toEqual([[1, 'reported'], [2, 'reported']]);
    expect(r.report.warnings).toEqual([]); expect(r.report.ignoredColumns).toEqual(['Inverter status', 'Expected (kWh)', 'Plant']);
  });
  it('an export of Tropos whose first heading was changed keeps the marks of its channels', () => {
    const r = read('timestamp,generation_kwh,consumption_kwh,source,quality,channel_provenance', `${T(0)},1,2,reported,good,consumption=estimated/good/csv_import`);
    expect(r.report.errors).toEqual([]); expect(r.intervals[0]!.sources).toEqual({ generation: 'reported', consumption: 'estimated' });
    expect(read('timestamp,generation_kwh,consumption_kwh,channel_provenance', `${T(0)},1,2,consumption=measured/simulated/sim`).report.errors[0]!.message).toMatch(/cannot be imported as a real one/);
  });
});

describe('inverter availability', () => {
  const iv = Array.from({ length: 96 }, (_, k) => ({ t: D + k * H / 4, gen: k >= 24 && k < 72 ? 1 : 0, cons: null, imp: null, exp: null, bch: null, bdis: null, poa: null, missing: false, source: 'measured' as const }));
  const of = (faults: [string, number, number | null][], over: Partial<PerformanceInput> = {}) => {
    const k = computePerformance({ dcKwp: 10, days: 1, refYieldPerDay: 4, timeZone: Z, intervals: iv, inverterCount: 1, batteryUsableKwh: null, faultsWatched: true, alarms: [], periodEnd: D + 24 * H, emissionFactorKgPerKwh: null,
      tariffs: { importMinorPerKwh: null, exportMinorPerKwh: null, confirmed: false }, inverterFaults: faults.map(([inverter, a, b]) => ({ inverter, raisedAt: D + a * H, clearedAt: b == null ? null : D + b * H })), ...over });
    return { kpis: k, availability: k.find((x) => x.id === 'inverter_availability')!, faults: k.find((x) => x.id === 'fault_history')! };
  };
  it('one stop is one stop, however many alarms it raised', () => {
    for (const n of [1, 2, 6]) expect(of(Array(n).fill(['a', 10, 12])).availability.value, `${n} alarms`).toBe(83.33); // 66.67 and 0 before
    expect(of([['a', 10, 12], ['a', 11, 13]]).availability.value).toBe(75);     // partly
    expect(of([['a', 9, 13], ['a', 10, 11]]).availability.value).toBe(66.67);   // one within the other
    expect(of([['a', 11, 12], ['a', 10, 11]]).availability.value).toBe(83.33);  // one after the other, in any order
    expect(of([['a', 16, null], ['a', 17, null]]).availability.value).toBe(83.33); // never cleared: to the end of the day
    expect(of([['a', 10.25, 10.5], ['a', 10.4, 10.75]]).availability.value).toBe(95.83); // within one hour
  });
  it('two inverters that stop at the same time are two stops', () => {
    expect(of([['a', 10, 12], ['b', 10, 12]], { inverterCount: 2 }).availability.value).toBe(83.33);
    expect(of([['a', 10, 12], ['a', 10, 12]], { inverterCount: 2 }).availability.value).toBe(91.67);
  });
  it('is not known where nothing reports faults; none recorded is not none', () => {
    const r = of([], { faultsWatched: false });
    expect(r.availability).toMatchObject({ value: null, provenance: 'unavailable' }); expect(r.availability.note).toContain(FAULTS_NOT_WATCHED);
    expect(r.faults).toMatchObject({ value: null, provenance: 'unavailable' });
    const one = of([['a', 10, 12]], { faultsWatched: false, alarms: [{ severity: 'major', raisedAt: D + 10 * H, clearedAt: D + 12 * H }] });
    expect(one.availability.value).toBeNull(); expect(one.availability.note).toMatch(/somebody recorded took 2 h/);
    expect(one.faults).toMatchObject({ value: 1, provenance: 'reported' });
    expect(methodText(one.faults, one.kpis)).toBe('Alarms raised: 0 critical, 1 major, 0 minor, 0 information. Average time to clear: 2 hours. Only those that somebody recorded: nothing reports faults to Tropos here.');
  });
});

describe('a facility of a customer, whose readings come by file', () => {
  let h: Awaited<ReturnType<typeof harness>>, app: ReturnType<typeof createApp>; const SITE = 'esite_c11i';
  beforeAll(async () => {
    h = await harness(); app = createApp(h.deps, h.svc);
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Pilot', id: SITE, name: 'SYNTHETIC C.11I roof', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10 } })).status).toBe(201);
    await h.deps.db.sys(async (q) => {
      await q.query(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter, status) VALUES ('edev_c11i','ten_harbour',$1,'inverter','SYNTHETIC','I-10','C11I-1','none','in_service')`, [SITE]);
    });
  });
  afterAll(async () => { await h.close(); });
  const send = async (csv: string, as: string = U.energyMgr) => { const r = await app.request(`/v1/energy/sites/${SITE}/import`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'text/csv' }, body: csv }); return { status: r.status, json: (await r.json()) as any }; };
  const file = (word: string) => ['Timestamp,Generation (kWh),Quality,Source', ...Array.from({ length: 48 }, (_, k) => `${new Date(D + 6 * H + k * H / 4).toISOString()},1,${word},${word}`)].join('\n');
  const stored = async () => (await h.deps.db.sys((q) => q.query<any>('SELECT source, quality, count(*)::int n FROM energy_intervals WHERE energy_site_id=$1 GROUP BY 1,2', [SITE]))).rows;
  it('the 48 simulated readings of the audit are refused and nothing is written', async () => {
    const r = await send(file('simulated')); expect(r.status).toBe(422); expect(r.json.written).toBe(0); expect(await stored()).toEqual([]);
  });
  it('estimated readings are stored, exported and shown as estimated', async () => {
    expect((await send(file('estimated'))).json.written).toBe(48); expect(await stored()).toEqual([{ source: 'estimated', quality: 'good', n: 48 }]);
    const csv = await (await app.request(`/v1/energy/sites/${SITE}/intervals.csv?from=2026-11-10&to=2026-11-11`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } })).text();
    expect(csv.split('\r\n').filter((l) => l.includes(',estimated,good,'))).toHaveLength(48);
  });
  it('availability is not known for a real facility, in the figures and in the report', async () => {
    const l = await h.req('POST', `/v1/energy/sites/${SITE}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: '2026-11-01', statement: 'SYNTHETIC: in operation before Tropos, by the owner' } }); expect(l.status, JSON.stringify(l.json)).toBe(201);
    const ok = await h.req('POST', `/v1/energy/legacy-commissioning/${l.json.id}/decision`, { as: U.reviewer, body: { decision: 'confirmed' } }); expect(ok.status, JSON.stringify(ok.json)).toBeLessThan(300);
    const perf = async () => (await h.req('GET', `/v1/energy/sites/${SITE}/performance?from=2026-11-10&to=2026-11-11`, { as: U.energyMgr })).json;
    const k = (p: any, id: string) => p.kpis.find((x: any) => x.id === id);
    const p = await perf(); expect(k(p, 'inverter_availability').value).toBeNull(); expect(k(p, 'fault_history').value).toBeNull(); expect(k(p, 'generation')).toMatchObject({ value: 48, provenance: 'estimated' });
    const html = (await h.app.request(`/v1/energy/sites/${SITE}/report?from=2026-11-10&to=2026-11-11&format=html`, { headers: { authorization: `Bearer ${await h.token(U.energyMgr)}` } })); const text = await html.text();
    expect(html.status, text.slice(0, 200)).toBe(200); expect(text).toContain('<span>Alarms in period</span><b>—</b>'); expect(text).not.toMatch(/100(\.0)?\s?%<\/td><td>Calculated<\/td><td>Share of daylight hours without/);
  });
  it('in the demonstration, a second alarm for the same stop changes nothing', async () => {
    const value = async () => (await h.req('GET', '/v1/energy/sites/esite_harbour_cold/performance?from=2026-11-05&to=2026-11-06', { as: U.energyMgr })).json.kpis.find((x: any) => x.id === 'inverter_availability').value;
    const device = (await h.deps.db.sys((q) => q.query<any>(`SELECT id FROM energy_devices WHERE energy_site_id='esite_harbour_cold' AND kind='inverter' ORDER BY id LIMIT 1`))).rows[0].id;
    const alarm = (id: string, code: string) => h.deps.db.sys((q) => q.query(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, vendor_code, severity, message, source, raised_at, cleared_at) VALUES ($1,'ten_harbour','esite_harbour_cold',$2,$3,'major','SYNTHETIC','reported','2026-11-05T14:00:00Z','2026-11-05T16:00:00Z')`, [id, device, code]));
    const none = await value(); await alarm('alm_c11i_a', 'A'); const one = await value(); await alarm('alm_c11i_b', 'B');
    expect(none).toBeGreaterThan(50); expect(one).toBeLessThan(none); expect(await value()).toBe(one);
  });
  it('another organisation can still not import into it', async () => { expect((await send(file('good'), U.greenOp)).status).toBe(404); });
});
