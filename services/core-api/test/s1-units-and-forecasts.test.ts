// Stage 1, F01 and F02 (audit of C.11I): a unit that is not kWh and a forecast do not become production, however the file says it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnergyCsv } from '../src/modules/energy-import';
import { readHeading } from '../src/services/import-columns';
import { bench, cell, daylight, DAY, NEXT, printed, stamp } from './s1-site';
import { U } from './helpers';

const Z = 'America/Grenada', T = '2026-10-31 12:00', T2 = '2026-10-31 12:15';
const read = (head: string, ...rows: string[]) => parseEnergyCsv([head, ...rows].join('\n'), { zone: Z, intervalMinutes: 15, mode: 'interval' });
const refused = (head: string, ...rows: string[]) => { const r = read(head, ...rows); expect(r.intervals, `${head} | ${rows}`).toEqual([]); expect(r.report.errorCount, head).toBeGreaterThan(0); return r.report.errors[0]!.message; };
const taken = (head: string, ...rows: string[]) => { const r = read(head, ...rows); expect(r.report.errors, `${head} | ${rows}`).toEqual([]); return r; };

describe('units', () => {
  it('a unit column that is not kWh stops the import, in words and whichever way it is headed', () => {
    for (const unit of ['MWh', 'Wh', 'GWh', 'mwh', 'MWH', ' MWh ', 'megawatt hours', 'Watt-hours', 'MJ', 'kJ', 'BTU', 'kWh/15min', 'kVAh']) expect(refused('timestamp,generation,unit', `${T},0.005,${unit}`), unit).toMatch(/not kWh: convert the values first and write kWh/);
    for (const unit of ['kW', 'W', 'MW', 'kWp', 'kilowatts', 'kVA']) expect(refused('timestamp,generation,unit', `${T},5,${unit}`), unit).toMatch(/power, not energy/);
    for (const head of ['Unit', 'units', 'UOM', 'Einheit', 'Unit of measure', 'Energy unit', 'generation_unit', 'Generation unit', 'Unit (generation)', 'Measured in']) refused(`timestamp,generation,${head}`, `${T},0.005,MWh`);
    expect(refused('timestamp,generation,unit', `${T},0.005,INV-1`)).toMatch(/does not know as a unit of energy/);
  });
  it('one row, the first row or a mixture is enough', () => {
    refused('timestamp,generation,unit', `${T},0.005,MWh`, `${T2},5,`); refused('timestamp,generation,unit', `${T},5,kWh`, `${T2},0.005,MWh`);
    expect(read('timestamp,generation,unit', `${T},5,kWh`, `${T2},0.005,MWh`).report.errors[0]!.line).toBe(3);
    refused('timestamp,generation,unit,unit', `${T},5,kWh,MWh`);
  });
  it('a heading with another unit is refused for every channel, also beside a valid one', () => {
    for (const h of ['generation_mwh', 'Generation (Wh)', 'GENERATION [MWh]', 'Generation (kW)', 'generation_kw', 'Generation (MJ)', 'Generation (kWh/15min)']) refused(`timestamp,${h}`, `${T},5`);
    for (const h of ['Grid export (MWh)', 'consumption_wh', 'Battery charge (Wh)', 'poa_irradiation (MJ/m2)', 'poa_irradiation_wh_m2']) refused(`timestamp,generation_kwh,${h}`, `${T},5,1`);
    // Power is another quantity: beside a channel in kWh it is listed as ignored, like the irradiance of every weather station (second challenge, finding 9).
    for (const h of ['POA (W/m2)', 'Consumption (kW)', 'poa_w_m2']) { const r = taken(`timestamp,generation_kwh,${h}`, `${T},5,520`); expect(r.report.ignoredColumns, h).toEqual([h]); expect(r.intervals[0]!.values.generation).toBe(5); expect(r.intervals[0]!.values.consumption ?? null).toBeNull(); }
    refused('timestamp,generation_kwh,unit', `${T},0.005,MWh`); refused('timestamp,generation,generation_mwh', `${T},5,0.005`);
    expect(refused('timestamp,generation,grid_export', ',kWh,kWh', `${T},5,1`)).toMatch(/this line holds units/);
  });
  it('what always was valid stays valid', () => {
    const v = (head: string, row: string) => taken(head, `${T},${row}`).intervals[0]!;
    for (const h of ['generation', 'generation_kwh', 'Generation (kWh)', 'Generation [kWh]', 'Generation kWh', 'GENERATION(KWH)', 'generation-kwh']) expect(v(`timestamp,${h}`, '5').values.generation, h).toBe(5);
    expect(v('timestamp,generation,unit', '5,kWh').values.generation).toBe(5); expect(v('timestamp,generation,Unit of measure', '5,KWH ').values.generation).toBe(5); expect(v('timestamp,generation,unit', '5,').values.generation).toBe(5);
    expect(v('timestamp,generation_kwh,generation_wh', '5,5000').values.generation).toBe(5); // the same once more, beside a heading that says kWh
    expect(v('timestamp,generation,poa (kWh/m2)', '5,0.2').poa).toBe(0.2); expect(v('timestamp,generation,POA (kWh/m²)', '5,0.2').poa).toBe(0.2); expect(v('timestamp,generation,poa_irradiation_kwh_m2', '5,0.2').poa).toBe(0.2);
    const r = taken('timestamp,generation,Site,Inverter status,Currency,Temperature (C),Rated power unit,Unit price,Irradiance (W/m2)', `${T},5,Roof,error,XCD,31,kW,0.9,850`);
    expect(r.report.ignoredColumns).toEqual(['Site', 'Inverter status', 'Currency', 'Temperature (C)', 'Rated power unit', 'Unit price', 'Irradiance (W/m2)']);
  });
  it('reads a heading once', () => {
    expect(readHeading('Grid export [MWh]')).toMatchObject({ name: 'grid_export', channel: null, wrong: 'energy' }); expect(readHeading('consumption_a')).toMatchObject({ channel: null, wrong: null }); expect(readHeading('\uFEFFtimestamp').name).toBe('timestamp');
  });
});

describe('forecasts, plans and other marks', () => {
  it('no way of writing it makes production of a forecast', () => {
    for (const yes of ['yes', 'Y', 'TRUE', '1', 'x', '✓', 'forecast', 'Predicted']) expect(refused('timestamp,generation,forecast', `${T},2,${yes}`), yes).toMatch(/cannot be imported as a real one/);
    for (const head of ['Forecast', 'is_forecast', 'forecast?', 'Forecast flag', 'Prediction', 'planned', 'Budget', 'generation_forecast', 'is simulated', 'Synthetic data', 'target', 'expected']) refused(`timestamp,generation,${head}`, `${T},2,yes`);
    for (const [head, word] of [['Data type', 'Forecast'], ['type', 'forecast'], ['Scenario', 'Budget'], ['reading_type', 'PLAN DATA forecast'], ['Status', 'Forecast'], ['Actual/Forecast', 'Forecast'], ['Version', 'planned'], ['Remarks', 'day-ahead forecast'], ['Source', 'forecast model'], ['generation_source', 'predicted'], ['Series', 'P50']]) refused(`timestamp,generation,${head}`, `${T},2,${word}`);
    refused('interval_start_utc,generation,forecast', '2026-10-31T16:00:00Z,2,yes'); // the heading of an export of Tropos does not open a side door
    refused('interval_start_utc,generation_kwh,source,quality,forecast', '2026-10-31T16:00:00Z,2,reported,good,yes'); refused('timestamp,generation,quality,forecast', `${T},2,good,yes`);
  });
  it('what can mean either is asked about', () => {
    for (const [head, word] of [['forecast', 'maybe'], ['forecast', 'F'], ['Data type', 'F'], ['Reading type', 'E'], ['quality', 'B7'], ['Remarks', 'planned'], ['Status', 'not estimated']]) expect(refused(`timestamp,generation,${head}`, `${T},2,${word}`), word).toMatch(/does not know|If it means that these readings are planned/);
    refused('timestamp,generation,Actual/Forecast', `${T},2,A`, `${T2},2,F`);
  });
  it('no, blank, a second series of numbers and other remarks change nothing', () => {
    for (const no of ['no', 'N', 'FALSE', '0', '', 'actual']) expect(taken('timestamp,generation,forecast', `${T},2,${no}`).intervals[0]).toMatchObject({ source: 'reported', quality: 'good', values: { generation: 2 } });
    taken('timestamp,generation,forecast', `${T},2,T`.replace('T', 'F').replace(',F', ',F'), `${T2},2,no`.replace('no', 'false')).intervals.forEach((x) => expect(x.quality).toBe('good'));
    for (const [head, cell] of [['forecast_kwh', '2.4'], ['Expected (kWh)', '1'], ['forecast', '2.4'], ['Weather forecast', 'sunny'], ['Plant', 'Roof'], ['Actual/Forecast', 'Actual'], ['Remarks', 'cleaned'], ['Forecast provider', 'Met office']]) {
      const r = taken(`timestamp,generation,${head}`, `${T},2,${cell}`); expect(r.intervals[0], head).toMatchObject({ source: 'reported', quality: 'good' });
    }
  });
  it('a mark on one channel stays with that channel; the weaker of two marks counts', () => {
    const r = taken('timestamp,generation,consumption,consumption_quality,generation_estimated', `${T},2,3,suspect,yes`).intervals[0]!;
    expect(r.values).toEqual({ generation: 2, consumption: null }); expect(r.sources).toEqual({ generation: 'estimated' });
    expect(taken('timestamp,generation,quality,estimated', `${T},2,good,yes`).intervals[0]!.source).toBe('estimated');
    expect(taken('interval_start_utc,generation_kwh,source,quality,remarks', '2026-10-31T16:00:00Z,2,reported,good,Estimated by the portal').intervals[0]!.source).toBe('estimated');
    expect(refused('timestamp,generation,consumption,consumption_forecast', `${T},2,3,yes`)).toMatch(/cannot be imported/);
  });
});

describe('through the doors of the API', () => {
  let b: Awaited<ReturnType<typeof bench>>;
  beforeAll(async () => { b = await bench(); }); afterAll(async () => { await b.close(); });
  const file = (head: string, f: (h: number) => string) => [head, ...Array.from({ length: 96 }, (_, k) => `${stamp(k)},${f((k % 96) / 4)}`)].join('\n');
  const mwh = file('timestamp,generation,unit', (h) => `${daylight(h) ? 0.005 : 0},MWh`), forecast = file('timestamp,generation,forecast', (h) => `${daylight(h) ? 2 : 0},yes`);
  it('the check and the import give the same answer, and nothing is written', async () => {
    for (const csv of [mwh, forecast, file('timestamp,generation,consumption,unit', (h) => `2,${h === 23.75 ? 0.002 : 2},${h === 23.75 ? 'MWh' : 'kWh'}`)]) {
      const id = await b.site(), dry = await b.send(id, csv, '?dryRun=1'), real = await b.send(id, csv);
      expect([dry.status, real.status]).toEqual([422, 422]); expect(dry.json.validationToken).toBeNull(); expect(real.json.report).toEqual(dry.json.report); expect(real.json.written).toBe(0);
      expect(await b.stored(id)).toMatchObject({ n: 0 });
    }
  });
  it('a refused file leaves what was there, and no claim follows from it', async () => {
    const id = await b.site(); await b.send(id, forecast); const none = await b.kpis(id);
    for (const k of ['generation', 'generation_losses', 'estimated_savings', 'avoided_emissions']) expect(none[k].value, k).toBeNull();
    expect((await b.send(id, file('timestamp,generation,unit', (h) => `${daylight(h) ? 5 : 0},kWh`))).json.written).toBe(96); expect((await b.send(id, mwh)).status).toBe(422);
    expect(await b.stored(id)).toMatchObject({ n: 96, generation: 240, marks: 'reported/good' });
    const { html, csv } = await b.issue(id); expect(printed(html, 'Generation')).toMatchObject({ value: '240 kWh', source: 'Reported' }); expect(cell(csv, 'generation_kwh')).toEqual(['240.000']);
  });
  it('the log says which columns of a file were not read; another organisation cannot import', async () => {
    const id = await b.site(); await b.send(id, file('timestamp,generation,Plant', () => '1,Roof'));
    expect((await b.sys(`SELECT detail FROM audit_events WHERE action='energy.import.csv' AND target_id=$1`, [id]))[0].detail).toMatchObject({ columns: ['generation'], ignoredColumns: ['Plant'] });
    expect((await b.send(id, file('timestamp,generation', () => '1'), '', U.greenOp)).status).toBe(404);
  });
  it('an export of Tropos comes back with nothing upgraded', async () => {
    const id = await b.site(); await b.send(id, file('timestamp,generation,consumption,generation_estimated', (h) => `${daylight(h) ? 2 : 0},1,${h < 9 ? 'yes' : 'no'}`));
    const out = (await b.raw('GET', `/v1/energy/sites/${id}/intervals.csv?from=${DAY}&to=${NEXT}`, U.energyMgr)).text, other = await b.site();
    expect((await b.send(other, out)).json.written).toBe(96);
    const marks = async (s: string) => b.sys(`SELECT source, quality, channel_provenance->'consumption'->>'source' AS c, channel_provenance->'generation'->>'source' AS g, count(*)::int n FROM energy_intervals WHERE energy_site_id=$1 GROUP BY 1,2,3,4 ORDER BY n`, [s]);
    expect(await marks(other)).toEqual(await marks(id)); expect((await b.kpis(other)).generation).toMatchObject({ value: 96, provenance: 'estimated' });
  });
});
