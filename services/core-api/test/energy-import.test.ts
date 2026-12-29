import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U, confirmLegacyForTest } from './helpers';
import { parseEnergyCsv, parseTimestamp } from '../src/modules/energy-import';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness();
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });
const post = async (as: string, site: string, csv: string, q = '') => {
  const t = await h.token(as);
  const r = await fetchApp(`/v1/energy/sites/${site}/import${q}`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'text/csv' }, body: csv });
  return { status: r.status, json: (await r.json()) as any };
};
const Z = 'America/Grenada';

describe('CSV parsing rules', () => {
  it('local times use the site zone; offsets are honoured', () => {
    expect(new Date(parseTimestamp('2026-11-01 08:00', Z)!).toISOString()).toBe('2026-11-01T12:00:00.000Z');
    expect(new Date(parseTimestamp('2026-11-01T08:00:00-04:00', Z)!).toISOString()).toBe('2026-11-01T12:00:00.000Z');
    expect(parseTimestamp('01/11/2026 8am', Z)).toBeNull();
  });
  it('rejects misaligned, duplicate and negative rows; empty cells are missing, not zero', () => {
    const bad = parseEnergyCsv('timestamp,generation\n2026-11-01 08:07,1\n2026-11-01 08:15,2\n2026-11-01 08:15,3\n2026-11-01 08:30,-1\n', { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(bad.report.errors.map((e) => e.line)).toEqual([2, 4, 5]);
    const ok = parseEnergyCsv('timestamp,generation_kwh,grid_export_kwh\n2026-11-01 08:15,2.5,\n2026-11-01 08:00,,\n', { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(ok.report.errors).toEqual([]);
    expect(ok.intervals[0]).toMatchObject({ quality: 'missing', source: 'reported' });
    expect(ok.intervals[0]!.values.generation).toBeNull();
    expect(ok.intervals[1]!.values).toEqual({ generation: 2.5, grid_export: null });
  });
  it('cumulative registers are differenced; a register that goes down is a reset (missing), never negative', () => {
    const r = parseEnergyCsv('timestamp,generation\n2026-11-01 08:00,1000\n2026-11-01 08:15,1002.5\n2026-11-01 08:30,3\n2026-11-01 08:45,5\n', { zone: Z, intervalMinutes: 15, mode: 'cumulative' });
    expect(r.intervals.map((x) => x.values.generation)).toEqual([2.5, null, 2]);
    expect(r.report.resets).toBe(1);
  });
  it('hourly data is split into quarters and labelled calculated, never reported as measured 15-minute data', () => {
    const r = parseEnergyCsv('timestamp,generation\n2026-11-01 10:00,40\n', { zone: Z, intervalMinutes: 60, mode: 'interval' });
    expect(r.intervals).toHaveLength(4);
    expect(r.intervals.every((x) => x.source === 'calculated' && x.values.generation === 10)).toBe(true);
  });
});

describe('import API → data appears in client reports (workflow 5)', () => {
  it('dry run validates without writing; import writes; reports and performance use it', async () => {
    const site = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id: 'esite_harbour_csv', name: 'Harbour Foods — CSV-onboarded roof', segment: 'industrial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 } });
    expect(site.status).toBe(201);
    // C.9.5 F1: historical data means the roof was in service before Tropos: recorded by an audited attestation.
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_csv/legacy-commissioning', { as: U.energyMgr, body: { inServiceOn: '2026-01-01', statement: 'SYNTHETIC roof in service before onboarding; installer certificate held by Harbour Foods.' } })).status).toBe(201);
    await confirmLegacyForTest(h, 'esite_harbour_csv');
    const lines = ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh'];
    for (let hh = 6; hh < 18; hh++) for (const mm of ['00', '15', '30', '45']) lines.push(`2026-11-10 ${String(hh).padStart(2, '0')}:${mm},${hh === 12 && mm === '30' ? '' : '3.25'},2,0.5,1.75`);
    const csv = lines.join('\n') + '\n';
    const dry = await post(U.energyMgr, 'esite_harbour_csv', csv, '?dryRun=1');
    expect(dry.json).toMatchObject({ dryRun: true, written: 0, report: { intervals: 48, errors: [] } });
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.energyMgr })).json.split('\r\n').filter((l: string) => /^\d{4}/.test(l))).toHaveLength(0);
    const done = await post(U.energyMgr, 'esite_harbour_csv', csv);
    expect(done.json).toMatchObject({ written: 48, corrected: 0 });
    const again = await post(U.energyMgr, 'esite_harbour_csv', csv);
    expect(again.json).toMatchObject({ written: 0, corrected: 0, unchanged: 48 }); // the same file again changes nothing, and says so (C.10.8)
    const exp = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.harbour })).json);
    const rows = exp.split('\r\n').filter((l) => /^\d{4}/.test(l));
    expect(rows).toHaveLength(48);
    expect(rows.find((l) => l.startsWith('2026-11-10T16:30'))).toMatch(/^2026-11-10T16:30:00.000Z,,2,0.5,1.75,,,,reported,good,csv_import,,yes$/); // missing stays empty; channel_provenance (0024) empty
    const rep = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/report?from=2026-11-10&to=2026-11-11', { as: U.harbour })).json);
    expect(rep).toContain('Harbour Foods — CSV-onboarded roof');
    // C.10.9: not synthetic, and not "received telemetry" either: this test used to ask for that and for the basis "measured".
    expect(rep).toContain('READINGS FROM A FILE OR PORTAL'); expect(rep).not.toMatch(/SYNTHETIC|RECEIVED TELEMETRY|received from the site integration/); expect(rep).toContain('Tropos did not read them from the meter itself');
    expect(rep).toContain('only those that somebody recorded are known'); expect(rep).toMatch(/<strong>reported<\/strong> figures were supplied by a file/);
    const perf = await h.req('GET', '/v1/energy/sites/esite_harbour_csv/performance?from=2026-11-10&to=2026-11-11', { as: U.energyMgr });
    expect(perf.json.kpis.find((k: any) => k.id === 'generation').value).toBe(Math.round(47 * 3.25 * 10) / 10);
    expect(perf.json).toMatchObject({ dataBasis: 'reported', note: expect.stringMatching(/supplied by a file or by a manufacturer's portal/) });
    expect((await h.req('POST', '/v1/energy/sites/esite_harbour_csv/copilot', { as: U.energyMgr, body: { question: 'How did the plant perform?' } })).json.dataBasis).not.toBe('measured');
    // Every interval from a meter: measured. One of them from a file: reported.
    const basis = async () => (await h.req('GET', '/v1/energy/sites/esite_harbour_csv/performance?from=2026-11-10&to=2026-11-11', { as: U.energyMgr })).json.dataBasis;
    const set = (source: string, provider: string, where: string) => h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET source='${source}', provider='${provider}' WHERE energy_site_id='esite_harbour_csv' ${where}`));
    await set('measured', 'edge.gateway', ''); expect(await basis()).toBe('measured');
    await set('reported', 'csv_import', `AND interval_start='2026-11-10T14:00:00Z'`); expect(await basis()).toBe('reported');
    await set('reported', 'csv_import', '');
  });
  it('never overwrites connector-measured intervals', async () => {
    // A genuinely measured row (the synthetic seed is quality "simulated", which real data may replace — docs/53 §1).
    await h.deps.db.sys((q) => q.query(`UPDATE energy_intervals SET source='measured', quality='good', provider='edge.gateway' WHERE energy_site_id='esite_harbour_cold' AND interval_start='2026-11-10T14:00:00Z'`));
    const r = await post(U.energyMgr, 'esite_harbour_cold', 'timestamp,generation\n2026-11-10 10:00,9.99\n');
    expect(r.json).toMatchObject({ written: 0, keptMeasured: 1 });
  });
  it('rejects bad files with line-numbered errors and nothing written', async () => {
    const r = await post(U.energyMgr, 'esite_harbour_csv', 'when,generation\nx,1\n');
    expect(r.status).toBe(422);
    expect(r.json.report.errors[0].message).toMatch(/missing timestamp column/);
  });
  it('permissions: other organisations cannot import or export; technicians cannot import', async () => {
    expect((await post(U.host, 'esite_harbour_csv', 'timestamp,generation\n2026-11-10 10:00,1\n')).status).toBe(404);
    expect((await post(U.tech, 'esite_harbour_cold', 'timestamp,generation\n2026-11-10 10:00,1\n')).status).toBe(403);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-10&to=2026-11-11', { as: U.host })).status).toBe(404);
  });
});

// C.9R F5: the CSV fallback for the first pilot — the cases the C.9A protocol depends on and earlier tests did not name.
describe('C.9R F5 · CSV fallback edge cases', () => {
  it('unexpected and unit-suffixed headers are reported as ignored, never guessed into kWh', () => {
    const csv = 'timestamp,generation_kwh,generation_wh,ac_power_w,Notes\n2026-11-10T10:00:00-04:00,3.2,3200,12800,ok\n';
    const { report, intervals } = parseEnergyCsv(csv, { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(report.errors).toEqual([]);
    expect(report.columns).toEqual(['generation']);
    expect(report.ignoredColumns).toEqual(['generation_wh', 'ac_power_w', 'Notes']);
    expect(intervals[0]!.values.generation).toBe(3.2);
  });

  it('a file with any rejected row writes nothing (no partial import); the report names every bad line', async () => {
    const lines = ['timestamp,generation_kwh', '2026-11-12 10:00,1.0', '2026-11-12 10:15,-0.5', '2026-11-12 10:30,1.1', 'not-a-time,1.2', '2026-11-12 10:30,1.3'];
    const r = await post(U.energyMgr, 'esite_harbour_csv', lines.join('\n') + '\n');
    expect(r.status).toBe(422);
    expect(r.json.written).toBe(0);
    expect(r.json.report.errors.map((e: any) => e.line)).toEqual(expect.arrayContaining([3, 5, 6]));
    const exp = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-11-12&to=2026-11-13', { as: U.energyMgr })).json);
    expect(exp.split('\r\n').filter((l) => /^\d{4}/.test(l))).toHaveLength(0);
  });
});

// C.10.8, before the first pilot. Files as portals and spreadsheets write them; each of these was accepted and stored wrongly before, unless the
// comment says otherwise. Nothing is repaired by a guess: the person gets the line and the reason.
describe('what cannot be true is refused with its line and the reason', () => {
  const read = (rows: string, o: Partial<Parameters<typeof parseEnergyCsv>[1]> = {}, header = 'timestamp,generation_kwh') => parseEnergyCsv(`${header}\n${rows}\n`, { zone: Z, intervalMinutes: 15, mode: 'interval', ...o });
  const why = (rows: string, o = {}, header?: string) => read(rows, o, header).report.errors.map((e) => `${e.line}: ${e.message}`);
  it('a comma that can be read in two ways: "1,5" was stored as 15', () => {
    expect(why('2026-11-01 08:00,"1,5"\n2026-11-01 08:15,"0,25"\n2026-11-01 08:30,"12,345"')).toEqual([2, 3, 4].map((n, i) => `${n}: generation: "${['1,5', '0,25', '12,345'][i]}" can be read in two ways. Use a point for decimals and no separator for thousands`));
    expect(read('2026-11-01 08:00,"1,234.5"\n2026-11-01 08:15,"1,234,567"\n2026-11-01 08:30,1.2E-1').intervals.map((x) => x.values.generation)).toEqual([1234.5, 1234567, 0.12]);
    expect(why('2026-11-01 08:00,0x10')).toEqual(['2: generation: not a number "0x10"']);
    expect(read('2026-11-01 08:00,1,"0,8"', {}, 'timestamp,generation_kwh,poa_irradiation').report.errors[0]!.message).toMatch(/poa_irradiation: invalid "0,8"/);
  });
  it('a day or an hour that does not exist: 31 February was stored as 3 March', () => {
    for (const t of ['2026-02-31 08:00', '2026-11-01 25:00', '2026-11-01 08:75', '2026-13-01 08:00', '2026-02-31T08:00:00-04:00']) expect(why(`${t},1`), t).toEqual([`2: "${t}" does not exist: no such day or hour`]);
    expect(why('01/11/2026 08:00,1')[0]).toMatch(/unreadable timestamp.*write 2026-11-01 08:00/); // refused before as well, without saying how
  });
  it('a time in the future: it made a facility look current for years', () => {
    const now = Date.parse('2026-11-01T12:07:00Z'); expect(why('2036-11-01 08:00,1\n2026-11-01 08:15,1', { now })).toEqual(['2: 2036-11-01 08:00 is in the future', '3: 2026-11-01 08:15 is in the future']);
    expect(read('2026-11-01 08:00,1', { now }).report.errors).toEqual([]);
  });
  it('more than the panels can produce: Wh written as kWh', () => {
    expect(why('2026-06-01 12:00,12500', { dcKwp: 50 })[0]).toMatch(/^2: generation: 12500 kWh in 15 minutes is more than twice what 50 kWp can produce\. Are the values in Wh/);
    expect(why('2026-06-01 12:00,25\n2026-06-01 12:15,25.1', { dcKwp: 50 })).toHaveLength(1); // the limit itself passes
    expect(why('2026-06-01 12:00,101', { dcKwp: 50, intervalMinutes: 60 })).toHaveLength(1);
    expect(why('2026-06-01 12:00,1000\n2026-06-01 12:15,14000', { dcKwp: 50, mode: 'cumulative' })[0]).toMatch(/^3: generation: 13000 kWh/);
    expect(why('2026-06-01 12:00,12500')).toEqual([]); // without a capacity there is no yardstick
  });
  it('the header: units in brackets are understood, another unit or two columns for one channel are not guessed at', () => {
    for (const header of ['Timestamp,Generation (kWh)', 'timestamp,generation [kWh]', 'TIME,Generation_kWh']) expect(read('2026-11-01 08:00,2', {}, header).intervals[0]!.values.generation, header).toBe(2);
    expect(why('2026-11-01 08:00,1500', {}, 'timestamp,Generation (Wh)')[0]).toMatch(/"Generation \(Wh\)" is not in kWh: convert the values first/);
    expect(why('2026-11-01 08:00,1,2', {}, 'timestamp,generation,generation_kwh')[0]).toMatch(/two columns for generation: "generation" and "generation_kwh"; keep one/);
    expect(why('2026-11-01 08:00;1', {}, 'timestamp;generation_kwh')[0]).toMatch(/separated by semicolons/);
  });
  it('every problem is counted, also those that are not listed', () => {
    const r = read(Array.from({ length: 300 }, (_, i) => `2026-11-01 08:0${1 + (i % 9)},1`).join('\n')).report; expect(r.errors).toHaveLength(200); expect(r.errorCount).toBe(300);
  });
});

describe('the export of Tropos can be imported again', () => {
  const read = (rows: string) => parseEnergyCsv(`interval_start_utc,generation_kwh,source,quality,provider\n${rows}\n`, { zone: Z, intervalMinutes: 15, mode: 'interval' });
  it('with its times in UTC and its gaps; a doubtful value does not become a good one', () => {
    const r = read('2026-11-10T12:00:00.000Z,2.5,reported,good,csv_import\n2026-11-10T12:15:00.000Z,,reported,missing,csv_import\n2026-11-10T12:30:00.000Z,99,reported,suspect,csv_import');
    expect(r.report.errors).toEqual([]); expect(r.intervals.map((x) => [new Date(x.start).toISOString().slice(11, 16), x.values.generation, x.quality])).toEqual([['12:00', 2.5, 'good'], ['12:15', null, 'missing'], ['12:30', null, 'missing']]);
  });
  it('simulated readings are refused: they would come back as "reported"', () => { expect(read('2026-11-10T12:00:00.000Z,2.5,measured,simulated,sim').report.errors[0]!.message).toMatch(/simulated; it cannot be imported as a real one/); });
});

describe('time zones whose clocks change', () => {
  const read = (rows: string) => parseEnergyCsv(`timestamp,generation\n${rows}\n`, { zone: 'America/New_York', intervalMinutes: 15, mode: 'interval' });
  it('spring: the hours after the change were one hour late; the hour that does not exist is refused', () => {
    expect(read('2026-03-08 01:45,1\n2026-03-08 03:00,2\n2026-03-08 06:45,3\n2026-03-08 07:00,4').intervals.map((x) => new Date(x.start).toISOString().slice(11, 16))).toEqual(['06:45', '07:00', '10:45', '11:00']);
    expect(read('2026-03-08 02:30,1').report.errors[0]!.message).toBe('"2026-03-08 02:30" does not exist in America/New_York: the clocks were set forward');
  });
  it('autumn: the hour that comes twice is refused with the way out, and accepted with offsets', () => {
    expect(read('2026-11-01 01:00,1\n2026-11-01 01:00,2').report.errors[0]!.message).toMatch(/ambiguous.*The clocks were set back in this hour: write its times with their offset/);
    expect(read('2026-11-01T01:00:00-04:00,1\n2026-11-01T01:00:00-05:00,2').intervals.map((x) => new Date(x.start).toISOString())).toEqual(['2026-11-01T05:00:00.000Z', '2026-11-01T06:00:00.000Z']);
    expect(read('2026-07-01 08:00,1\n2026-07-01 08:00,2').report.errors[0]!.message).toBe('duplicate timestamp in file: the same time as line 2');
  });
});

describe('what is true but lost or not counted is said before the import', () => {
  it('returns no confirmation token or writes for a file without usable intervals', async () => {
    for (const query of ['?dryRun=1', '?mode=cumulative']) {
      const csv = 'timestamp,generation\n' + (query.includes('cumulative') ? '2026-11-03 12:00,5\n' : '');
      const r = await post(U.energyMgr, 'esite_harbour_cold', csv, query);
      expect(r.status).toBe(422);
      expect(r.json).toMatchObject({ written: 0, validationToken: null, report: { errorCount: 1 } });
    }
  });
  it('an empty cell that would remove a reading of an earlier file is said before the import (C.11H)', async () => {
    const id = 'esite_harbour_cold', file = (a: string, b: string) => `timestamp,generation_kwh,consumption_kwh\n2025-03-04 10:00,4,2\n2025-03-04 10:15,${a},${b}\n`;
    const check = async (csv: string) => { const r = await post(U.energyMgr, id, csv, '?dryRun=1'); expect(r.status).toBe(200); return r.json.report.warnings.find((w: any) => w.code === 'empties_readings')?.message; };
    const kept = async () => (await (h.deps.db as any).sys((q: any) => q.query(`SELECT generation_kwh g, consumption_kwh c FROM energy_intervals WHERE energy_site_id=$1 AND interval_start='2025-03-04T14:15:00Z'`, [id]) as any)).rows.map((r: any) => [r.g, r.c].map((x) => (x == null ? null : Number(x))))[0];
    expect((await post(U.energyMgr, id, file('5', '3'))).json.written).toBe(2);
    expect(await check(file('6', '3'))).toBeUndefined(); // a correction with a value
    expect(await check('timestamp,generation_kwh\n2025-03-04 10:15,7\n')).toBeUndefined(); // a file without the other column
    // A row without any value takes nothing away: it says that nothing was read, not that the earlier reading was wrong.
    expect(await check(file('', ''))).toBeUndefined(); await post(U.energyMgr, id, file('', '')); expect(await kept()).toEqual([5, 3]);
    // A blank beside a value does. The warning says so first, and tells the truth.
    expect(await check(file('5', ''))).toMatch(/^One reading that Tropos holds would be removed/);
    await post(U.energyMgr, id, file('5', '')); expect(await kept()).toEqual([5, null]);
    expect(await check(file('5', ''))).toBeUndefined(); // nothing left to remove
  });
  it('a gap between register readings: how much is known, when is not', () => {
    const r = parseEnergyCsv('timestamp,generation\n2026-11-01 08:00,1000\n2026-11-01 08:15,1002\n2026-11-01 10:00,1030\n2026-11-01 10:15,1033\n', { zone: Z, intervalMinutes: 15, mode: 'cumulative' });
    expect(r.intervals.map((x) => x.values.generation)).toEqual([2, 3]); expect(r.report.warnings).toEqual([{ code: 'register_gaps', message: 'One gap between register readings: 28 kWh were generated in it, but not known when. These intervals stay missing and no day total contains them.' }]);
  });
  it('days, on the facility\'s own clock', () => {
    const rows = (d: string, n: number) => Array.from({ length: n }, (_, i) => `${d} ${String(i >> 2).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')},1`).join('\n');
    const { report } = parseEnergyCsv(`timestamp,generation\n${rows('2026-11-01', 96)}\n${rows('2026-11-02', 40)}\n`, { zone: Z, intervalMinutes: 15, mode: 'interval' });
    expect(report).toMatchObject({ days: { covered: 2, complete: 1 }, firstLocal: '2026-11-01 00:00', lastLocal: '2026-11-02 09:45', timezone: Z });
  });
  it('a planned facility keeps the readings and shows no figure; from its date of service on, only later days count', async () => {
    const id = 'esite_harbour_early', list = async (from: string, to: string) => (await h.req('GET', `/v1/energy/sites?from=${from}&to=${to}`, { as: U.energyMgr })).json, of = (l: any) => l.data.find((s: any) => s.id === id);
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id, name: 'SYNTHETIC roof before its service', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 } })).status).toBe(201);
    const before = await list('2026-11-01', '2026-11-20'), csv = 'timestamp,generation_kwh\n2026-11-04 12:00,7\n2026-11-10 12:00,9\n', dry = await post(U.energyMgr, id, csv, '?dryRun=1');
    expect(dry.json.report.warnings.map((w: any) => w.code)).toEqual(['not_in_service', 'interval_gaps']); expect((await post(U.energyMgr, id, csv)).json.written).toBe(2);
    const planned = await list('2026-11-01', '2026-11-20'); expect(of(planned)).toMatchObject({ lifecycle: 'planned', generationKwh: null, avoidedKgCo2: null, specificYield: null, provenance: { generation: 'unavailable' } });
    expect(planned.portfolio).toMatchObject({ generationKwh: before.portfolio.generationKwh, avoidedKgCo2: before.portfolio.avoidedKgCo2, generationSitesReporting: before.portfolio.generationSitesReporting });
    expect((await h.req('GET', `/v1/energy/sites/${id}`, { as: U.energyMgr })).json.generationKwh).toBeNull();
    await h.req('POST', `/v1/energy/sites/${id}/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: '2026-11-05', statement: 'SYNTHETIC roof in service before onboarding to Tropos.' } }); await confirmLegacyForTest(h, id);
    expect(of(await list('2026-11-01', '2026-11-20'))).toMatchObject({ lifecycle: 'operating', generationKwh: 9 });
    const perf = (await h.req('GET', `/v1/energy/sites/${id}/performance?from=2026-11-01&to=2026-11-20`, { as: U.energyMgr })).json; expect(perf.kpis.find((k: any) => k.id === 'generation').value).toBe(9);
    const late = await post(U.energyMgr, id, csv, '?dryRun=1'); expect(late.json.report.warnings[0].message).toMatch(/^One day is before the date of service \(2026-11-05\)/);
  });
});


describe('independent C.10.8 CSV assurance', () => {
  const opts = { zone: Z, intervalMinutes: 15, mode: 'interval' } as const;
  it('rejects unquoted decimal commas, stray and unterminated quotes and missing columns', () => {
    for (const row of ['2026-11-01 08:00,1,5', '2026-11-01 08:00,1"2"', '2026-11-01 08:00,"1.5', '2026-11-01 08:00', '2026-11-01 08:00,"1"2']) {
      const { report, intervals } = parseEnergyCsv(`timestamp,generation\n${row}`, opts);
      expect(report.errors[0]?.line, row).toBe(2); expect(intervals, row).toEqual([]);
    }
  });
  it('preserves quoted commas, escaped quotes, CRLF, blank cells and physical lines', () => {
    const csv = 'timestamp,generation,notes\r\n\r\n2026-11-01 08:00,1.5,"hello, ""world""\r\nnext"\r\n2026-11-01 08:15,,ok\r\n';
    const valid = parseEnergyCsv(csv, opts);
    expect(valid.report.errors).toEqual([]);
    expect(valid.intervals.map((r) => r.values.generation)).toEqual([1.5, null]);
    expect(parseEnergyCsv(csv + '2026-11-01 08:30,1,5,extra', opts).report.errors[0]?.line).toBe(6);
  });
  it('rejects ambiguous timestamp/irradiation/quality headers', () => {
    for (const csv of ['timestamp,interval_start,generation\n2026-11-01 08:00,2026-11-01 09:00,1', 'timestamp,generation,poa,poa_irradiation\n2026-11-01 08:00,1,2,3', 'interval_start_utc,generation,quality,quality\n2026-11-01T12:00:00Z,1,good,simulated']) {
      expect(parseEnergyCsv(csv, opts).report.errors[0]?.message).toMatch(/two .* columns/);
    }
  });
  it('refuses fractional seconds, illegal offsets and a single ambiguous local time', () => {
    for (const stamp of ['2026-11-01T08:00:00.999-04:00', '2026-11-01T08:00:00-04:60', '2026-11-01T08:00:00+24:00', '2026-11-01T08:00:60Z']) {
      expect(parseTimestamp(stamp, Z), stamp).toBeNull();
    }
    expect(parseTimestamp('2026-11-01 01:00', 'America/New_York')).toBeNull();
    expect(parseTimestamp('2026-04-05 01:45', 'Australia/Lord_Howe')).toBeNull();
    expect(parseTimestamp('2026-11-01T08:00:00.000-04:00', Z)).toBe(Date.parse('2026-11-01T12:00:00Z'));
  });
  it('missing, suspect and unknown export quality cannot become good energy or irradiation', () => {
    const read = (quality: string) => parseEnergyCsv('interval_start_utc,generation,poa_irradiation,quality\n2026-11-01T12:00:00Z,2,3,' + quality, opts);
    for (const q of ['missing', 'suspect']) expect(read(q).intervals[0]).toMatchObject({ quality: 'missing', values: { generation: null }, poa: null });
    expect(read('unknown').report.errors[0]?.message).toMatch(/unknown quality/);
  });
  it('refuses unrepresentable interval values before a database error', () => {
    for (const value of ['1e308', '100000000', '99999999.99999']) {
      const r = parseEnergyCsv('timestamp,generation\n2026-11-01 08:00,' + value, opts);
      expect(r.report.errors[0]?.message, value).toMatch(/exceeds storage range/); expect(r.intervals).toEqual([]);
    }
    expect(parseEnergyCsv('timestamp,generation,poa\n2026-11-01 08:00,1,1000', opts).report.errors[0]?.message).toMatch(/poa_irradiation.*storage range/);
  });
  it('completeness uses the actual local day length across daylight savings', () => {
    for (const [start, n] of [['2026-03-08T05:00:00Z', 92], ['2026-11-01T04:00:00Z', 100]] as const) {
      const csv = (count: number) => 'timestamp,generation\n' + Array.from({ length: count }, (_, i) => new Date(Date.parse(start) + i * 900_000).toISOString() + ',1').join('\n');
      expect(parseEnergyCsv(csv(n), { ...opts, zone: 'America/New_York' }).report.days).toEqual({ covered: 1, complete: 1 });
      expect(parseEnergyCsv(csv(n - 1), { ...opts, zone: 'America/New_York' }).report.days).toEqual({ covered: 1, complete: 0 });
    }
  });
  it('an invalid file is refused by both dry run and real import', async () => {
    const csv = 'timestamp,generation\n2026-11-10 10:00,1,5\n';
    for (const q of ['?dryRun=1', '']) {
      const r = await post(U.energyMgr, 'esite_harbour_cold', csv, q);
      expect(r.status).toBe(422); expect(r.json.written).toBe(0);
      expect(r.json.report.errors[0].message).toMatch(/expected 2 CSV columns, found 3/);
    }
  });
});

describe('C.10.8A: what the integration of the independent findings adds', () => {
  const opts = { zone: Z, intervalMinutes: 15, mode: 'interval' } as const;
  const EXPORT = 'interval_start_utc,generation_kwh,consumption_kwh,source,quality,provider,channel_provenance\n';
  const back = (row: string) => { const r = parseEnergyCsv(EXPORT + row, opts); return r.report.errors[0]?.message ?? r.intervals.map((x) => ({ g: x.values.generation, c: x.values.consumption, source: x.source })); };
  it('a channel that came from somewhere else keeps its own quality when an export comes back', () => {
    expect(back('2026-11-01T12:00:00Z,2,9,reported,good,huawei,consumption=reported/simulated/demo\n')).toMatch(/simulated; it cannot be imported as a real one/);
    expect(back('2026-11-01T12:00:00Z,2,9,reported,good,huawei,consumption=reported/suspect/csv_import\n')).toEqual([{ g: 2, c: null, source: 'reported' }]);
    expect(back('2026-11-01T12:00:00Z,2,9,reported,suspect,huawei,consumption=reported/good/csv_import\n')).toEqual([{ g: null, c: 9, source: 'reported' }]);
    expect(back('2026-11-01T12:00:00Z,2,9,reported,good,huawei,consumption:good\n')).toMatch(/unknown channel_provenance "consumption:good"/);
  });
  it('an estimated or a calculated value does not come back as a reported one', () => {
    expect(back('2026-11-01T12:00:00Z,2,,estimated,good,manual,\n')).toEqual([{ g: 2, c: null, source: 'estimated' }]);
    expect(back('2026-11-01T12:00:00Z,2,9,calculated,good,csv_import,consumption=estimated/good/manual\n')).toEqual([{ g: 2, c: 9, source: 'estimated' }]);
    expect(back('2026-11-01T12:00:00Z,2,,measured,good,edge,\n')).toEqual([{ g: 2, c: null, source: 'reported' }]); // a file is never a measurement of Tropos
    expect(back('2026-11-01T12:00:00Z,2,,invented,good,edge,\n')).toMatch(/unknown source "invented"/);
    // C.11I: the words mean this in every file. This test used to say that they mean nothing outside an export of Tropos, and a file marked "simulated" came in as reported.
    expect(parseEnergyCsv('timestamp,generation,source,quality\n2026-11-01 08:00,2,portal A,good\n', opts).report).toMatchObject({ errorCount: 0, ignoredColumns: ['source'] });
    expect(parseEnergyCsv('timestamp,generation,source,quality\n2026-11-01 08:00,2,portal A,B+\n', opts).report.errors[0]!.message).toMatch(/"quality" says "B\+", which Tropos does not know/);
  });
  it('an hour in four quarters, exported and imported again, changes nothing: not a value and not its label', async () => {
    const hour = await post(U.energyMgr, 'esite_harbour_csv', 'timestamp,generation\n2026-10-05 08:00,8\n', '?interval=60'); expect(hour.json).toMatchObject({ written: 4 });
    const exported = String((await h.req('GET', '/v1/energy/sites/esite_harbour_csv/intervals.csv?from=2026-10-05&to=2026-10-06', { as: U.energyMgr })).json); expect(exported).toMatch(/,calculated,good,csv_import,/);
    expect((await post(U.energyMgr, 'esite_harbour_csv', exported)).json).toMatchObject({ written: 0, corrected: 0, unchanged: 4 });
    // A spreadsheet leaves out the last, empty cell of a row when it saves the file. It is still the same file.
    const saved = exported.split('\r\n').map((l, i) => (i ? l.replace(/,,(?:yes|no)$/, '') : l)).join('\r\n'); expect(saved).not.toBe(exported);
    expect((await post(U.energyMgr, 'esite_harbour_csv', saved)).json).toMatchObject({ written: 0, corrected: 0, unchanged: 4, report: { warnings: [] } });
  });
  it('a row that ends before a column of energy is missing there, and that is said before the import', () => {
    const { report, intervals } = parseEnergyCsv('timestamp,generation,consumption\n2026-11-01 08:00,1,2\n2026-11-01 08:15,1\n2026-11-01 08:30\n', opts);
    expect(report.errors).toEqual([]); expect(report.missingCells).toBe(3); expect(intervals.map((x) => [x.values.generation, x.values.consumption])).toEqual([[1, 2], [1, null], [null, null]]);
    expect(report.warnings).toEqual([{ code: 'short_rows', message: '2 rows end before the last column, as spreadsheets write empty cells. What is not there counts as missing.' }]);
    expect(parseEnergyCsv('timestamp,generation,consumption\n2026-11-01 08:00,1,2\n2026-11-01 08:15,1', opts).report.errors[0]?.message).toMatch(/was it cut off/);
  });
  it('an offset that no clock has is refused; those at the ends of the world are read', () => {
    expect(parseTimestamp('2026-11-01T08:00:00+14:00', Z)).toBe(Date.parse('2026-10-31T18:00:00Z')); expect(parseTimestamp('2026-11-01T08:00:00-1200', Z)).toBe(Date.parse('2026-11-01T20:00:00Z'));
    for (const x of ['+14:15', '-15:00', '+23:59']) expect(parseTimestamp(`2026-11-01T08:00:00${x}`, Z), x).toBeNull();
  });
});
