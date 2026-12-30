// Stage 5, regression of Tropos Edge by an independent tester role (an AI): nothing twice, nothing invented, nothing from a gateway that is revoked. SYNTHETIC only.
// Cases E01 to E13, written down before the first run. PostgreSQL: TEST_DATABASE_URL.
import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U } from './helpers';
import { DAY, gateway, kit, MIN, type Kit } from './s5-reg-core-kit';

let k: Kit, g: Awaited<ReturnType<typeof gateway>>;
beforeAll(async () => { k = await kit(); g = await gateway(k); });
afterAll(async () => { await k.h.close(); });
const rows = async (from = -7 * DAY) => k.ok(await k.get(`/v1/edge/observations?energySiteId=esite_harbour_cold&from=${encodeURIComponent(k.at(from))}`, U.energyMgr)), kwh = (v: number | null, ago: number, x = {}) => g.reading('ac_energy_total_kwh', v, 'kWh', ago, x);
const evidence = async () => k.ok(await k.get(`/v1/intelligence/evidence/edge.gateway:${g.id}`, U.energyMgr)).statements.map((s: any) => s.text).join('\n') as string;

describe('enrolment', () => {
  it('E09: two enrolments with one code make one key; nothing is accepted before a person has compared the fingerprint', async () => {
    const r = await Promise.all([g.enrol(), g.enrol()]); expect(r.map((x) => x.status).sort()).toEqual([201, 404]); const keys = async () => (await k.sys(`SELECT count(*)::int n FROM edge_gateway_keys WHERE gateway_id=$1`, [g.id]))[0].n; expect(await keys()).toBe(1);
    expect([401, 403]).toContain((await g.send('s5-early-01', [kwh(1, 1)])).status); expect((await rows()).data).toHaveLength(0); expect((await g.approve('aa:bb')).status).toBeGreaterThanOrEqual(400); expect((await g.send('s5-early-02', [kwh(1, 1)])).status).toBeGreaterThanOrEqual(401);
    k.ok(await g.approve()); expect((await g.map()).status).toBeLessThan(300); const other = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), code = 'WRONG-CODE-0000'; expect((await k.post('/v1/edge/enrol', undefined, { code, publicKey: other, agentVersion: '0.1.0-alpha.1' })).status).toBeGreaterThanOrEqual(400);
  });
});

describe('delivery', () => {
  it('E01 E02 E12: the same delivery, and the same readings in another delivery, are stored once; another value for a moment does not replace the first', async () => {
    const obs = [kwh(1000, 30), kwh(1001, 29), kwh(1002, 28)], a = k.ok(await g.send('s5-batch-01', obs) as any); expect(a).toMatchObject({ accepted: 3, duplicates: 0, rejected: [] }); const b = k.ok(await g.send('s5-batch-01', obs) as any); expect(b).toMatchObject({ accepted: 3, replayed: true }); expect((await g.send('s5-batch-01', [kwh(5000, 30)])).status).toBe(422);
    expect(k.ok(await g.send('s5-batch-02', [...obs, kwh(1003, 27)]) as any)).toMatchObject({ accepted: 1, duplicates: 3 }); const c = k.ok(await g.send('s5-batch-03', [kwh(7777, 30), kwh(1004, 26)]) as any); expect(c).toMatchObject({ accepted: 1, rejected: [{ index: 0, reason: expect.stringMatching(/already recorded/) }] });
    const d = (await rows()).data; expect(d.map((x: any) => x.value)).toEqual([1000, 1001, 1002, 1003, 1004]); // two halves at the same time, the later one first
    const [x, y] = await Promise.all([g.send('s5-batch-05', [kwh(1006, 24), kwh(1005, 25)]), g.send('s5-batch-04', [kwh(1005, 25), kwh(1006, 24)])]); expect([x.json.accepted + y.json.accepted, x.json.duplicates + y.json.duplicates]).toEqual([2, 2]); expect((await rows()).counters[0]).toMatchObject({ observedKwh: 6, gaps: 0, resets: 0 });
  });
  it('E03: a request that was seen before, is old, is ahead of the clock, or was changed on the way is refused, and stores nothing', async () => {
    const was = (await rows()).data.length, body = g.batch('s5-again-01', [kwh(1007, 23)]), nonce = 'n'.repeat(24); k.ok(await g.signed('/v1/edge/telemetry', body, { nonce }) as any); expect((await g.signed('/v1/edge/telemetry', g.batch('s5-again-02', [kwh(1008, 22)]), { nonce })).status).toBe(401);
    for (const ms of [-20 * MIN, 20 * MIN]) expect((await g.signed('/v1/edge/telemetry', g.batch('s5-again-03', [kwh(1008, 22)]), { ts: k.at(ms) })).status).toBe(401); expect((await g.signed('/v1/edge/telemetry', body, { raw: JSON.stringify(g.batch('s5-again-04', [kwh(9999, 22)])) })).status).toBe(401); expect((await g.signed('/v1/edge/telemetry', body, { key: generateKeyPairSync('ed25519').privateKey })).status).toBe(401);
    expect((await rows()).data).toHaveLength(was + 1);
  });
  it('E05 E13: what is not from its own equipment, has another unit or lies in the future is refused by its place in the delivery; the rest is stored', async () => {
    const r = k.ok(await g.send('s5-mixed-01', [kwh(1, 1, { equipment: 'edev_other' }), kwh(1, 1, { equipment: 'edev_gog_inv1' }), { ...kwh(1, 1), unit: 'MWh' }, kwh(1, -60), kwh(1008, 22)]) as any); expect(r.accepted).toBe(1); expect(r.rejected.map((x: any) => [x.index, /mapped|unit|future/.exec(x.reason)?.[0]])).toEqual([[0, 'mapped'], [1, 'mapped'], [2, 'unit'], [3, 'future']]);
    expect((await k.sys(`SELECT count(*)::int n FROM edge_observations WHERE device_id<>'edev_harbour_inv1' AND gateway_id=$1`, [g.id]))[0].n).toBe(0);
  });
});

describe('what is missing is not zero', () => {
  it('E07 E11: a gap, a counter that begins again and a bad reading are shown as such and add nothing', async () => {
    k.h.advance(3 * 60 * MIN); k.ok(await g.send('s5-gap-01', [kwh(1050, 30), kwh(12, 29), kwh(13, 28), kwh(0, 27, { quality: 'invalid' }), kwh(null, 26, { quality: 'invalid' }), kwh(14, 25)]) as any); const r = await rows(), c = r.counters[0]; expect(c).toMatchObject({ gaps: 1, resets: 1 });
    expect(r.data.filter((d: any) => d.quality !== 'good').map((d: any) => d.value)).toEqual([null, null]); const day = c.intervals.filter((i: any) => i.flag !== 'gap' && i.flag !== 'reset').reduce((a: number, i: any) => a + (i.kwh ?? 0), 0); expect(c.observedKwh).toBeCloseTo(day, 3); expect(c.observedKwh).toBeCloseTo(8 + 1, 3); expect(c.intervals.filter((i: any) => i.flag === 'gap' || i.flag === 'reset').every((i: any) => i.kwh == null)).toBe(true); expect(await evidence()).toMatch(/without|no reading|missing/i);
  });
  it('E08: a gateway that is silent says nothing about the plant: no zero, no outage', async () => {
    k.h.advance(5 * 60 * MIN); const t = await evidence(); expect(t).toMatch(/not been in contact|out of contact|last in contact/i); expect(t).not.toMatch(/\b0(\.0)? kWh|no production|did not generate|produced nothing/i); const l = k.ok(await k.get(`/v1/edge/gateways/${g.id}`, U.energyMgr)); expect(JSON.stringify(l)).toMatch(/offline|out_of_contact|stale|silent|unknown/i);
    const now = k.ok(await k.get('/v1/energy/sites/esite_harbour_cold', U.energyMgr)); expect(JSON.stringify(now)).not.toMatch(/"(acPowerKw|powerKw|currentKw)":0[,}]/);
  });
  it('E06: readings that arrive days later are taken, marked late, and close the gap', async () => {
    const start = Date.parse(k.at(0)); k.ok(await g.send('s5-late-00', [kwh(100, 0)]) as any); k.h.advance(3 * 60 * MIN); k.ok(await g.send('s5-late-01', [kwh(220, 0)]) as any); const c0 = (await rows(-3 * 60 * MIN)).counters[0]; expect(c0).toMatchObject({ gaps: 1, observedKwh: 0 });
    k.h.advance(2 * DAY); const ago = (m: number) => (Date.parse(k.at(0)) - start) / MIN - m, late = [...Array(119).keys()].map((m) => kwh(101 + m, ago(1.5 * (m + 1)))), a = k.ok(await g.send('s5-late-02', late.reverse()) as any); expect(a).toMatchObject({ accepted: 119, stale: 119 });
    const from = new Date(start).toISOString(), to = new Date(start + 180 * MIN).toISOString(), c = k.ok(await k.get(`/v1/edge/observations?energySiteId=esite_harbour_cold&from=${from}&to=${to}`, U.energyMgr)).counters[0]; expect(c).toMatchObject({ gaps: 0, observedKwh: 120 });
  });
});

describe('health and end', () => {
  it('E10: a report about lost readings counts once; the same number for another loss is refused as a whole', async () => {
    const loss = (id: string, observations: number) => ({ id, from: k.at(-60 * MIN), to: k.at(-30 * MIN), observations, reason: 'queue_full' }); const send = (dataLoss: object[]) => g.signed('/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss, polls: [] });
    k.ok(await send([loss('loss_s5_0001', 5)]) as any); expect((await send([loss('loss_s5_0001', 5)])).json.dataLossRecorded).toBe(0); expect((await send([loss('loss_s5_0002', 7), loss('loss_s5_0001', 6)])).status).toBe(409); expect((await k.sys('SELECT sum(observations)::int s FROM edge_data_loss WHERE gateway_id=$1', [g.id]))[0].s).toBe(5);
  });
  it('E04: after the revocation nothing is taken, not even a delivery signed before; the readings and the word stay', async () => {
    const was = (await rows()).data.length, ts = k.at(0); expect((await k.post(`/v1/edge/gateways/${g.id}/revoke`, U.greenOp, { reason: 'SYNTHETIC' })).status).toBe(404); k.ok(await k.post(`/v1/edge/gateways/${g.id}/revoke`, U.energyMgr, { reason: 'SYNTHETIC lost' }));
    for (const path of ['/v1/edge/telemetry', '/v1/edge/health']) expect([401, 403]).toContain((await g.signed(path, g.batch('s5-end-0001', [kwh(1, 1)]), { ts })).status); expect([401, 403, 404, 409]).toContain((await g.enrol()).status); expect((await g.approve()).status).toBeGreaterThanOrEqual(400); expect((await rows()).data).toHaveLength(was); expect(await evidence()).toMatch(/taken out of use/i);
  });
});
