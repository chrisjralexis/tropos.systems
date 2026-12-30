// Stage 5: the defects that the regression of the energy figures found. Every test here failed on 3b3157c, and passes since each was corrected.
// Each expects what the definition says (docs/53, the method registry), worked out by hand. By an AI tester, no approval by an engineer. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { worth } from '../../../apps/energy/src/savings';
import { pollConnections } from '../src/services/energy-connectors';
import { bench, everywhere, file, HEADS, hhmm, isSun, NIGHT, ofCsv, span, std, text, U, type Any, type Bench, type Row } from './s5-reg-energy-kit.test';

let b: Bench; beforeAll(async () => { b = await bench({ ENERGY_CONNECTORS: 'on' }); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31', LOW = (k: number): Row => (isSun(k) ? [0.5, 0.5, 0, 0] : NIGHT); let n = 500;
type Value = { date: string; value: number | null };
const connect = async (values: Value[], o: { unit?: string; zone?: string; cursor?: string; now?: string } = {}) => {
  const id = await b.site({ zone: o.zone }), con = b.must(await b.h.req('POST', '/v1/energy/connections', { as: U.energyMgr, body: { energySiteId: id, adapter: 'solaredge.monitoring', sourceRef: String(++n), secretRef: 'env://S5_KEY' } })).id as string;
  await b.sql('UPDATE integration_connections SET cursor_at=$2 WHERE id=$1', [con, o.cursor ?? '2026-10-30T05:00:00Z']); b.clock(o.now ?? '2026-10-31T12:00:00Z');
  const r = (await pollConnections(b.h.deps, { env: { S5_KEY: 'synthetic-key-not-real' }, force: con, fetchImpl: (async () => new Response(JSON.stringify({ energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: o.unit ?? 'Wh', values } }), { status: 200 })) as typeof fetch }))[0]!; b.clock('2026-11-20T15:00:00Z'); return { id, r };
};
const day = (f: (k: number) => number | null, date = D): Value[] => Array.from({ length: 96 }, (_, k) => ({ date: `${date} ${hhmm(k)}:00`, value: f(k) }));

describe('a value that cannot be, from a portal', () => {
  it('−250 Wh in a quarter hour of sun is no good reading', async () => { const { id } = await connect(day((k) => (k === 48 ? -250 : isSun(k) ? 1000 : 0))); const r = (await b.rows(id))[48]; expect(r.g == null || r.quality !== 'good', `stored ${r.g} kWh, ${r.source}, ${r.quality}`).toBe(true); });
  it('one million kWh in a quarter hour at 10 kWp is no good reading (the file import refuses more than 5)', async () => { const { id } = await connect(day((k) => (k === 48 ? 1e9 : isSun(k) ? 1000 : 0))); const g = (await b.perf(id, D, E)).k.generation.value; expect(g).toBe(47); });
  for (const unit of ['MWh', 'W', undefined]) it(`the unit ${unit ?? 'left out'} is not taken for kWh`, async () => { const { id } = await connect(day((k) => (isSun(k) ? 1 : 0)), { unit: unit ?? '' }); expect((await b.perf(id, D, E)).k.generation.value).toBeNull(); });
  it('New York, a window over the end of summer time: noon on 2 November is 17:00Z', async () => {
    const { id } = await connect(day((k) => (k === 48 ? 1000 : 0), '2026-11-02'), { zone: 'America/New_York', cursor: '2026-10-31T12:00:00Z', now: '2026-11-03T12:00:00Z' }); const at = (await b.rows(id)).filter((r) => r.g > 0).map((r) => new Date(r.t).toISOString()); expect(at).toEqual(['2026-11-02T17:00:00.000Z']);
  });
});

describe('a negative reading', () => {
  it('cannot come into the table, by any door: the database refuses it, and nothing is changed', async () => {
    const id = await b.site(); await b.bring(id, file([D]));
    for (const c of ['generation', 'consumption', 'grid_import', 'grid_export', 'battery_charge', 'battery_discharge']) await expect(b.sql(`UPDATE energy_intervals SET ${c}_kwh=-1 WHERE energy_site_id=$1 AND interval_start='2026-10-30T16:00:00Z'`, [id]), c).rejects.toThrow(/energy_intervals_not_negative/);
    const e = await everywhere(b, id, D, E, { generation: 48 }, { skip: ["export of intervals"], issue: true }); expect(e.bad).toEqual([]);
  });
});

describe('a day of which only the night was read', () => {
  it('nobody knows what it saved in CO₂: "—" and not 0, and the facility is not among those that report', async () => {
    const id = await b.site(), before = (await b.list(D, E)).portfolio; await b.bring(id, file([D], (k) => (isSun(k) ? null : NIGHT))); const { k } = await b.perf(id, D, E), all = await b.list(D, E), row = all.data.find((x: Any) => x.id === id); expect(k.expected_generation.value).toBeNull();
    expect({ indicator: k.avoided_emissions.value, page: row.avoidedKgCo2, yield: row.specificYield, reporting: all.portfolio.avoidedSitesReporting - before.avoidedSitesReporting }).toEqual({ indicator: null, page: null, yield: null, reporting: 0 });
  });
});

describe('a unit that is not energy', () => {
  it('generation in kWh/m² is refused, as a heading and in a column', async () => {
    const id = await b.site(), one = `timestamp,Generation (kWh/m2)\n${Array.from({ length: 96 }, (_, k) => `${D} ${hhmm(k)},${isSun(k) ? 0.1 : 0}`).join('\n')}\n`; const a = await b.send(id, one), c = await b.send(id, file([D], std, 4, { head: 'unit', cell: () => 'kWh/m2' })); expect([a.status, c.status]).toEqual([422, 422]);
  });
});

describe('a part that is shown as the whole', () => {
  it('losses and deviation of seven days are not those of October', async () => {
    const id = await b.site(); await b.bring(id, file(span('2026-10-01', '2026-10-08'), LOW)); const { k } = await b.perf(id, '2026-10-01', '2026-11-01'), i = await b.issue(id, '2026-10-01', '2026-11-01'), c = ofCsv(i.csv).kpi; expect([k.generation_losses.value, k.performance_deviation.value]).toEqual([112, -40]); expect(k.generation.note).toMatch(/covers/);
    const says = (x: string | undefined) => /covers|part of|of 31 days/i.test(x ?? ''); expect({ losses: says(k.generation_losses.note), deviation: says(k.performance_deviation.note), issuedLosses: says(c.generation_losses!.note), issuedDeviation: says(c.performance_deviation!.note) }).toEqual({ losses: true, deviation: true, issuedLosses: true, issuedDeviation: true });
  });
});

describe('a part that is shown as the whole, 2', () => {
  it('two dark days of 31: the specific yield has the remark of the generation that it is made of', async () => {
    const id = await b.site(); await b.bring(id, file(span('2026-10-01', '2026-10-31'), (k, d) => (d === '2026-10-05' && isSun(k) ? null : std(k)))); const { k } = await b.perf(id, '2026-10-01', '2026-11-01'); expect([k.generation.value, k.specific_yield.value]).toEqual([1392, 139.2]); expect(k.generation.note).toMatch(/1,392 of the 1,488/); expect(k.specific_yield.note ?? '').toMatch(/covers/);
  });
});

describe('a day that is still running', () => {
  it('readings of the last hour do not invent energy that was not read', async () => {
    // 11:00 in Grenada: every quarter hour until 10:45 has arrived, all four meters. Nothing is missing.
    const id = await b.site(); await b.bring(id, file(['2026-11-19', '2026-11-20'], (k, d) => (d === '2026-11-20' && k >= 44 ? null : std(k)))); const { k } = await b.perf(id, '2026-11-19', '2026-11-21'), p = await b.page(id, '2026-11-19', '2026-11-21'); expect(k.self_consumption.value).toBe(50);
    expect(`${k.self_consumption.note ?? ''} ${k.estimated_savings.note} ${p.figureNotes.selfConsumption ?? ''}`).not.toMatch(/generation was not read|kWh more/); const e = p.solarEvidence; expect(e.readings.generation).toBeLessThanOrEqual(e.expectedQuarters);
    const d = await b.draft(id, '2026-11-19', '2026-11-21'); expect(text(await b.document(d.revisionId, 'html'))).not.toMatch(/kWh more, of which/);
  });
});

describe('tariffs', () => {
  it('a rate that is changed after it was confirmed is not called confirmed', async () => {
    const id = await b.site({ confirmed: true }); await b.bring(id, file([D])); b.must(await b.h.req('POST', `/v1/energy/sites/${id}/update`, { as: U.energyMgr, body: { importTariffMinorPerKwh: 120 } })); const p = await b.page(id, D, E); expect(p.estimatedSavings.amountMinor).toBe(3840); expect(p.tariffsConfirmed).toBe(false);
  });
  it('the page says of an amount that its tariff was confirmed by nobody, as the report does', async () => { const id = await b.site(); await b.bring(id, file([D])); const p = await b.page(id, D, E); expect(p.tariffsConfirmed).toBe(false); expect(worth(p).amount!.amountMinor).toBe(3360); expect(worth(p).detail).toMatch(/placeholder|not confirmed|until confirmed/i); });
});

describe('emissions', () => {
  it('a territory without a factor: the indicators, the assistant and the issued report do not use the factor of Grenada', async () => {
    await b.sql(`INSERT INTO territories (code, name, currency, timezone, vat_rate_bps, status) VALUES ('LC','SYNTHETIC territory without a factor','XCD','America/St_Lucia',0,'planned') ON CONFLICT DO NOTHING`); const id = await b.site({ territory: 'LC' }); await b.bring(id, file([D]));
    const p = await b.page(id, D, E), { j, k } = await b.perf(id, D, E), co = await b.copilot(id), i = await b.issue(id, D, E), t = text(i.html); expect(p.avoidedKgCo2).toBeNull(); expect({ factor: j.emissionFactor, indicator: k.avoided_emissions.value, assistant: co.evidence.find((x: Any) => x.ref === 'kpi:avoided_emissions')?.value ?? null, csv: ofCsv(i.csv).co2, tile: /Avoided CO₂ \(est\.\) —/.test(t), line: /Avoided emissions —/.test(t) }).toEqual({ factor: null, indicator: null, assistant: null, csv: null, tile: true, line: true });
  });
  it('an issued report gives the factor that it used, with its source and year (docs/53 §6)', async () => { const id = await b.site(); await b.bring(id, file([D])); const t = text((await b.issue(id, D, E)).html); expect(t).toMatch(/0\.634/); expect(t).toMatch(/PSB0023|UNFCCC|2010/); });
  it('its words are those of a person: a number of faults without the word "count", and the unit of each line', async () => { const id = await b.site(); await b.bring(id, file([D])); const t = text((await b.issue(id, D, E)).html); expect(t).not.toMatch(/\d count\b/); expect(t).not.toMatch(/except the last line/); expect(t).toMatch(/In quarter hours, where no other unit stands/); });
});
export type { Any }; void HEADS;
