// R-01 (Phase 5.5): CSMS frames for one charger arriving at two API instances at once are applied once and in
// order; a redelivered StopTransaction on both instances completes and bills the session exactly once.
// PostgreSQL only: PGlite cannot host two independent instances.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, secondInstance, T0, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
const TOKEN = 'csms-test-token-0123456789abcdefghijklmnop';
let h: Awaited<ReturnType<typeof harness>>;
let h2: Awaited<ReturnType<typeof secondInstance>>;
let charger: { id: string; ocpp_id: string };
const at = (min: number) => new Date(T0.getTime() + min * 60_000).toISOString();

describe.skipIf(!PG)('CSMS ingestion across two API instances', () => {
  beforeAll(async () => {
    process.env.CSMS_INGEST_TOKEN_CITRINEOS = TOKEN;
    h = await harness();
    h2 = await secondInstance(h);
    charger = (await h.deps.db.sys((q) => q.query<any>(`SELECT c.id, c.ocpp_id FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id='reap-grand-anse' AND k.connector_no=1 LIMIT 1`))).rows[0];
  });
  afterAll(async () => { delete process.env.CSMS_INGEST_TOKEN_CITRINEOS; await h2?.close(); await h?.close(); });

  const frame = (i: number, f: unknown[], origin: 'cs' | 'csms' = 'cs') => (i % 2 ? h2 : h).req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: charger.ocpp_id, event: 'message', origin, message: JSON.stringify(f) } });

  it('a burst of meter frames and redeliveries split across instances: one transaction row, duplicates counted once', async () => {
    const mv = (k: number) => [2, `mi-mv-${k}`, 'MeterValues', { connectorId: 1, transactionId: 8801, meterValue: [{ timestamp: at(100 + k), sampledValue: [{ value: String(1000 + k * 100), unit: 'Wh' }] }] }];
    const burst = await Promise.all([
      ...Array.from({ length: 8 }, (_, k) => frame(k, mv(k))),
      ...Array.from({ length: 6 }, (_, k) => frame(k, mv(0))),
    ]);
    expect(burst.every((r) => r.status === 200)).toBe(true);
    expect(burst.filter((r) => r.json.outcome === 'duplicate').length).toBe(6);
    const rows = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n, max(meter_last_wh)::int last FROM csms_transactions WHERE station_id=$1 AND csms_tx_id='8801'`, [charger.ocpp_id]))).rows[0];
    expect(rows).toMatchObject({ n: 1, last: 1700 });
  });

  it('StopTransaction delivered to both instances at once completes and bills the session once', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: 'mi-start-0001' } });
    expect(r.status).toBe(201);
    const tag = (await h.deps.db.sys((q) => q.query<any>('SELECT ocpp_id_tag FROM charging_sessions WHERE id=$1', [r.json.id]))).rows[0].ocpp_id_tag;
    await frame(0, [2, 'mi-st', 'StartTransaction', { connectorId: 1, idTag: tag, meterStart: 2000, timestamp: at(1) }]);
    await frame(1, [3, 'mi-st', { transactionId: 4242, idTagInfo: { status: 'Accepted' } }], 'csms');
    const stop = [2, 'mi-stop', 'StopTransaction', { transactionId: 4242, meterStop: 12000, timestamp: at(30), reason: 'Local' }];
    const rs = await Promise.all([0, 1, 2, 3].map((i) => frame(i, stop)));
    expect(rs.every((x) => x.status === 200)).toBe(true);
    expect(rs.filter((x) => x.json.outcome === 'applied').length).toBe(1);
    const s = (await h.deps.db.sys((q) => q.query<any>('SELECT state, meter_stop_wh, gross_minor FROM charging_sessions WHERE id=$1', [r.json.id]))).rows[0];
    expect(s.state).toBe('completed');
    expect(Number(s.meter_stop_wh)).toBe(12000);
    const n = async (sql: string) => ((await h.deps.db.sys((q) => q.query<any>(sql, [r.json.id]))).rows[0].n as number);
    expect(await n('SELECT count(*)::int n FROM payments WHERE session_id=$1')).toBe(1);
    expect(await n(`SELECT count(*)::int n FROM ledger_entries WHERE session_id=$1 AND kind='charge'`)).toBe(1);
  });
});
