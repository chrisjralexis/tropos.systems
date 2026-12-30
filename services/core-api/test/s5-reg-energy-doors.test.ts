// Stage 5, regression of the energy figures: the ways in beside the file. What a manufacturer's portal may send, and what the pages say of a value that cannot be.
// A synthetic counterpart answers in the public shape of the portal; nothing leaves the machine. By an AI tester, no approval by an engineer.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pollConnections } from '../src/services/energy-connectors';
import { bench, everywhere, file, isSun, std, U, type Any, type Bench } from './s5-reg-energy-kit.test';
import { beforeNegativesWereRefused } from './helpers';

let b: Bench; beforeAll(async () => { b = await bench({ ENERGY_CONNECTORS: 'on' }); }); afterAll(() => b.close());
const D = '2026-10-30', E = '2026-10-31', KEY = 'synthetic-key-not-real'; let n = 100;
type Value = { date: string; value: number | string | null };
/** A facility with a connection whose counterpart answers with `values`, polled at `now` from the cursor on. */
const connect = async (values: Value[], o: { unit?: string; zone?: string; cursor?: string; now?: string } = {}) => {
  const id = await b.site({ zone: o.zone }), con = b.must(await b.h.req('POST', '/v1/energy/connections', { as: U.energyMgr, body: { energySiteId: id, adapter: 'solaredge.monitoring', sourceRef: String(++n), secretRef: 'env://S5_KEY' } })).id as string;
  await b.sql('UPDATE integration_connections SET cursor_at=$2 WHERE id=$1', [con, o.cursor ?? '2026-10-30T05:00:00Z']); b.clock(o.now ?? '2026-10-31T12:00:00Z');
  const poll = async (v = values) => (await pollConnections(b.h.deps, { env: { S5_KEY: KEY }, force: con, fetchImpl: (async () => new Response(JSON.stringify({ energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: o.unit ?? 'Wh', values: v } }), { status: 200 })) as typeof fetch }))[0]!;
  const r = await poll(); b.clock('2026-11-20T15:00:00Z'); return { id, r, poll };
};
const day = (f: (k: number) => number | string | null, date = D): Value[] => Array.from({ length: 96 }, (_, k) => ({ date: `${date} ${String(k >> 2).padStart(2, '0')}:${String((k % 4) * 15).padStart(2, '0')}:00`, value: f(k) }));
const gen = async (id: string) => (await b.rows(id)).filter((r) => r.g != null);

describe('a manufacturer’s portal', () => {
  it('K00 1,000 Wh are 1 kWh, reported; null is a gap', async () => {
    const { id, r } = await connect(day((k) => (k === 48 ? null : isSun(k) ? 1000 : 0))); expect(r.outcome).toBe('ok'); const e = await everywhere(b, id, D, E, { generation: 47, consumption: null, imp: null, exp: null, savings: null, selfConsumption: null }); expect(e.bad).toEqual([]); expect(e.p.k.generation.provenance).toBe('reported'); expect(e.day.provenance.generation).toBe('reported'); expect(e.p.j.dataBasis).toBe('reported');
  });
  for (const v of ['', 'n/a']) it(`K00b the value "${v}" is a gap and not 0`, async () => { const { id } = await connect(day((k) => (k === 48 ? v : isSun(k) ? 1000 : 0))); expect((await b.rows(id))[48].g).toBeNull(); expect((await b.perf(id, D, E)).k.generation.value).toBe(47); });
  it('K04 a row without a readable time stores nothing', async () => { const { id } = await connect([{ date: 'x', value: 1000 }]); expect(await gen(id)).toHaveLength(0); });
  it('a file does not replace what a connection read before it, and says how many', async () => {
    const { id } = await connect(day((k) => (isSun(k) ? 1000 : 0))), r = await b.bring(id, file([D], (k) => (isSun(k) ? [0.9, 0.5, 0, 0.5] : std(k)))); const g = (await b.perf(id, D, E)).k.generation; expect([g.value, g.provenance, r.keptMeasured]).toEqual([48, 'reported', 96]);
  });
});

describe('a negative generation in the table', () => {
  // The import refuses it (C05), and since migration 0099 the table too. A row from before stays: what do the surfaces say?
  it('K01 the stored row is not touched, and the export shows what is stored', async () => {
    const id = await b.site(); await b.bring(id, file([D])); await beforeNegativesWereRefused(b.h, `UPDATE energy_intervals SET generation_kwh=-1 WHERE energy_site_id='${id}' AND interval_start='2026-10-30T16:00:00Z'`); await b.perf(id, D, E); await b.page(id, D, E); expect((await b.rows(id))[48].g).toBe(-1); expect((await b.intervals(id, D, E))[48]!.generation_kwh).toMatch(/^'?-1/); const k = (await b.perf(id, D, E)).k; expect(k.generation.value).toBe(47);
  });
});
export type { Any };
