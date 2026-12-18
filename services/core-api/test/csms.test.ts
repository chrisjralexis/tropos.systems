import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, T0, U } from './helpers';
import { createCitrineOsAdapter, remoteStartId } from '../src/integrations/charging/citrineos';
import { normalise, parseFrame, readSamples, sessionIdTag } from '../src/integrations/charging/ocpp';
import { flagStaleCsmsTransactions } from '../src/services/csms';
import { loadConfig } from '../src/config';

const TOKEN = 'csms-test-token-0123456789abcdefghijklmnop';
let h: Awaited<ReturnType<typeof harness>>;
let charger: { id: string; ocpp_id: string };
beforeAll(async () => {
  process.env.CSMS_INGEST_TOKEN_CITRINEOS = TOKEN;
  h = await harness();
  charger = (await h.deps.db.sys((q) => q.query<any>(`SELECT c.id, c.ocpp_id FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id='reap-grand-anse' AND k.connector_no=1 LIMIT 1`))).rows[0];
});
afterAll(async () => { delete process.env.CSMS_INGEST_TOKEN_CITRINEOS; await h.close(); });

const at = (min: number) => new Date(T0.getTime() + min * 60_000).toISOString();
let n = 0;
const frame = (station: string, f: unknown[], origin: 'cs' | 'csms' = 'cs') => h.req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: station, event: 'message', origin, message: JSON.stringify(f) } });
const call = (action: string, payload: unknown, id = `m${++n}`) => frame(charger.ocpp_id, [2, id, action, payload]);
const session = async (id: string) => (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM charging_sessions WHERE id=$1', [id]))).rows[0];
const tx = async (sessionId: string) => (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM csms_transactions WHERE session_id=$1', [sessionId]))).rows[0];
const startSession = async (key: string) => {
  const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: key } });
  expect(r.status).toBe(201);
  return (await session(r.json.id)) as { id: string; ocpp_id_tag: string };
};

describe('OCPP-J normaliser (pure)', () => {
  it('parses frames and reads energy registers in Wh/kWh with multipliers', () => {
    expect(parseFrame('[2,"a","Heartbeat",{}]')).toMatchObject({ kind: 'call', action: 'Heartbeat' });
    expect(parseFrame('[3,"a",{"currentTime":"x"}]')).toMatchObject({ kind: 'result' });
    expect(parseFrame('not json')).toBeNull();
    expect(parseFrame('[9,"a"]')).toBeNull();
    expect(readSamples([{ timestamp: 't', sampledValue: [{ value: '12.5', unit: 'kWh' }, { value: '7200', measurand: 'Power.Active.Import', unit: 'W' }, { value: 55, measurand: 'SoC', unitOfMeasure: { unit: 'Percent' } }] }]))
      .toMatchObject({ energyWh: 12500, powerW: 7200, socPct: 55 });
    expect(readSamples([{ timestamp: 't', sampledValue: [{ value: 3, unitOfMeasure: { unit: 'Wh', multiplier: 3 } }] }]).energyWh).toBe(3000);
    expect(readSamples([{ timestamp: 't', sampledValue: [{ value: 3, unit: 'varh' }] }]).energyWh).toBeNull(); // unknown unit → not guessed
    expect(normalise('1.6', parseFrame('[2,"s","StatusNotification",{"connectorId":0,"errorCode":"NoError","status":"Available"}]')!)).toEqual([]); // whole charge point
  });
  it('session id tags match the database generated column and fit an OCPP 1.6 idTag', async () => {
    const s = await startSession('csms-tag-0001');
    expect(await sessionIdTag(s.id)).toBe(s.ocpp_id_tag);
    expect(s.ocpp_id_tag).toHaveLength(20);
    await h.deps.db.sys((q) => q.query(`UPDATE charging_sessions SET state='failed', ended_at=$2 WHERE id=$1`, [s.id, at(0)]));
    await h.deps.db.sys((q) => q.query(`UPDATE connectors SET status='available' WHERE charger_id=$1`, [charger.id]));
  });
});

describe('CSMS ingestion (raw OCPP-J frames as CitrineOS subscriptions deliver them)', () => {
  it('rejects unknown sources and wrong tokens without revealing them; records unknown stations', async () => {
    expect((await h.req('POST', `/v1/csms/citrineos/frames/wrong-token-wrong-token-wrong-token-xx`, { body: { ocppConnectionName: 'x', event: 'connected' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/csms/other/frames/${TOKEN}`, { body: { ocppConnectionName: 'x', event: 'connected' } })).status).toBe(404);
    const r = await frame('NOT-A-STATION', [2, 'u1', 'Heartbeat', {}]);
    expect(r.json.outcome).toBe('unknown_station');
  });

  it('OCPP 1.6: start (id from CallResult) → meter → stop completes and prices the Tropos session; redelivery applied once', async () => {
    const s = await startSession('csms-16-0001');
    await call('BootNotification', { chargePointVendor: 'TestVendor', chargePointModel: 'TV-22' });
    expect((await call('StartTransaction', { connectorId: 1, idTag: s.ocpp_id_tag, meterStart: 1000, timestamp: at(1) }, 'st16')).json.outcome).toBe('applied');
    await frame(charger.ocpp_id, [3, 'st16', { transactionId: 77, idTagInfo: { status: 'Accepted' } }], 'csms');
    expect(await session(s.id)).toMatchObject({ state: 'charging' });
    expect(Number((await session(s.id)).meter_start_wh)).toBe(1000);
    const mv = [2, 'mv16', 'MeterValues', { connectorId: 1, transactionId: 77, meterValue: [{ timestamp: at(10), sampledValue: [{ value: '4000', unit: 'Wh' }, { value: '7.2', measurand: 'Power.Active.Import', unit: 'kW' }] }] }];
    expect((await frame(charger.ocpp_id, mv)).json.outcome).toBe('applied');
    expect((await frame(charger.ocpp_id, mv)).json.outcome).toBe('duplicate');
    const mid = await session(s.id);
    expect([Number(mid.last_meter_wh), Number(mid.last_power_w)]).toEqual([4000, 7200]);
    await call('StopTransaction', { transactionId: 77, meterStop: 9000, timestamp: at(40), reason: 'Remote' });
    const done = await session(s.id);
    expect(done.state).toBe('completed');
    expect(Number(done.meter_stop_wh) - Number(done.meter_start_wh)).toBe(8000);
    expect(Number(done.gross_minor)).toBeGreaterThan(0);
    expect(await tx(s.id)).toMatchObject({ csms_tx_id: '77', state: 'ended', reconciliation: 'matched' });
    const ch = (await h.deps.db.sys((q) => q.query<any>('SELECT vendor, model FROM chargers WHERE id=$1', [charger.id]))).rows[0];
    expect(ch).toMatchObject({ vendor: 'TestVendor', model: 'TV-22' });
    await call('StatusNotification', { connectorId: 1, errorCode: 'NoError', status: 'Available', timestamp: at(41) });
  });

  it('concurrent frames for one charger are applied in order: one transaction row, redeliveries counted once (R-01)', async () => {
    const st = charger.ocpp_id;
    const mv = (k: number) => [2, `cc-mv-${k}`, 'MeterValues', { connectorId: 1, transactionId: 9901, meterValue: [{ timestamp: at(100 + k), sampledValue: [{ value: String(1000 + k * 100), unit: 'Wh' }] }] }];
    const burst = await Promise.all([
      ...Array.from({ length: 6 }, (_, k) => frame(st, mv(k))),
      ...Array.from({ length: 4 }, () => frame(st, mv(0))), // concurrent redeliveries of the same message
    ]);
    expect(burst.map((r) => r.status)).toEqual(Array(10).fill(200));
    const outcomes = burst.map((r) => r.json.outcome);
    expect(outcomes.filter((o) => o === 'duplicate').length).toBe(4);
    const rows = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n, max(meter_last_wh)::int last FROM csms_transactions WHERE station_id=$1 AND csms_tx_id='9901'`, [st]))).rows[0];
    expect(rows).toMatchObject({ n: 1, last: 1500 });
  });

  it('C.5.4 journey A: connection lost → interrupted (visible, not stoppable, not priced); reconnection → the late stop completes it at CSMS meter values, once', async () => {
    const s = await startSession('c54-a-0001');
    expect((await call('StartTransaction', { connectorId: 1, idTag: s.ocpp_id_tag, meterStart: 20000, timestamp: at(200) }, 'c54a-st')).json.outcome).toBe('applied');
    await frame(charger.ocpp_id, [3, 'c54a-st', { transactionId: 5401, idTagInfo: { status: 'Accepted' } }], 'csms');
    await call('MeterValues', { connectorId: 1, transactionId: 5401, meterValue: [{ timestamp: at(210), sampledValue: [{ value: '23000', unit: 'Wh' }] }] });
    expect((await session(s.id)).state).toBe('charging');
    const conn = (event: 'closed' | 'connected') => h.req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: charger.ocpp_id, event } });
    const interruptedAudits = async () => (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM audit_events WHERE target_id=$1 AND action='charging.session.interrupted'`, [s.id]))).rows[0].n;

    // 1. The station's connection closes while charging: the session is interrupted (audited once, even if repeated).
    expect((await conn('closed')).json.outcome).toBe('applied');
    expect((await conn('closed')).json.outcome).toBe('applied');
    expect((await session(s.id)).state).toBe('interrupted');
    expect(await interruptedAudits()).toBe(1);
    // 2. The driver sees it, with no price and no invented energy end; a stop cannot reach the charger and is refused.
    const seen = await h.req('GET', `/v1/sessions/${s.id}`, { as: U.driver });
    expect(seen.status).toBe(200);
    expect(seen.json).toMatchObject({ state: 'interrupted', price: null, endedAt: null });
    const stop = await h.req('POST', `/v1/sessions/${s.id}/stop`, { as: U.driver });
    expect(stop.status).toBe(409);
    expect((await session(s.id)).stop_requested_at).toBeNull();
    // 3. Authorisation and isolation: another driver and another operator's staff cannot see or stop it.
    expect((await h.req('GET', `/v1/sessions/${s.id}`, { as: U.fleetDriver })).status).toBe(404);
    expect((await h.req('POST', `/v1/sessions/${s.id}/stop`, { as: U.greenOp })).status).toBe(404);
    // 4. A stale meter value delivered while interrupted does not move the session.
    await call('MeterValues', { connectorId: 1, transactionId: 5401, meterValue: [{ timestamp: at(215), sampledValue: [{ value: '24000', unit: 'Wh' }] }] });
    expect(Number((await session(s.id)).last_meter_wh)).toBe(23000);
    // 5. Reconnection alone does not complete it (nothing is guessed) ...
    expect((await conn('connected')).json.outcome).toBe('applied');
    expect((await session(s.id)).state).toBe('interrupted');
    // ... the station's stored StopTransaction does, at the CSMS meter value, and is applied once.
    const stopFrame = [2, 'c54a-stop', 'StopTransaction', { transactionId: 5401, meterStop: 31000, timestamp: at(260), reason: 'EVDisconnected' }];
    expect((await frame(charger.ocpp_id, stopFrame)).json.outcome).toBe('applied');
    expect((await frame(charger.ocpp_id, stopFrame)).json.outcome).toBe('duplicate');
    const done = await session(s.id);
    expect(done.state).toBe('completed');
    expect(Number(done.meter_stop_wh) - Number(done.meter_start_wh)).toBe(11000);
    expect(await tx(s.id)).toMatchObject({ reconciliation: 'recovered', stop_reason: 'EVDisconnected' });
    const pays = (await h.deps.db.sys((q) => q.query<any>('SELECT count(*)::int n FROM payments WHERE session_id=$1', [s.id]))).rows[0].n;
    expect(pays).toBe(1);
    const after = await h.req('GET', `/v1/sessions/${s.id}`, { as: U.driver });
    expect(after.json.state).toBe('completed');
    expect(after.json.price).not.toBeNull();
    const actions = (await h.deps.db.sys((q) => q.query<any>(`SELECT action FROM audit_events WHERE target_id=$1 ORDER BY id`, [s.id]))).rows.map((r: any) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['charging.session.interrupted', 'charging.session.recovered_offline']));
    // 6. An invalid transition: a completed session is not interrupted again by a later disconnection.
    await conn('closed');
    expect((await session(s.id)).state).toBe('completed');
    await conn('connected');
    await call('StatusNotification', { connectorId: 1, errorCode: 'NoError', status: 'Available', timestamp: at(261) });
  });

  it('OCPP 2.0.1 offline: session interrupted, replayed seqNo ignored, offline Ended recovers it at CSMS meter values', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE chargers SET protocol='ocpp2.0.1' WHERE id=$1`, [charger.id]));
    const s = await startSession('csms-201-0001');
    const ev = (eventType: string, seqNo: number, wh: number | null, extra: Record<string, unknown> = {}) => call('TransactionEvent', {
      eventType, timestamp: at(50 + seqNo * 10), triggerReason: 'MeterValuePeriodic', seqNo, transactionInfo: { transactionId: 'TX-201-A' }, evse: { id: 1 },
      ...(wh == null ? {} : { meterValue: [{ timestamp: at(50 + seqNo * 10), sampledValue: [{ value: wh, unitOfMeasure: { unit: 'Wh' } }] }] }), ...extra,
    });
    await ev('Started', 0, 2000, { idToken: { idToken: s.ocpp_id_tag, type: 'Central' } });
    expect((await session(s.id)).state).toBe('charging');
    await ev('Updated', 1, 5000);
    // Tropos lost contact (charger offline) and marked the session interrupted.
    expect((await h.req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: charger.ocpp_id, event: 'closed' } })).status).toBe(200);
    expect((await session(s.id)).state).toBe('interrupted');
    expect((await ev('Updated', 1, 4000)).json.outcome).toBe('stale'); // replay with an old seqNo
    const end = await ev('Ended', 3, 12000, { offline: true, transactionInfo: { transactionId: 'TX-201-A', stoppedReason: 'EVDisconnected' } });
    expect(end.json.outcome).toBe('applied');
    const done = await session(s.id);
    expect(done.state).toBe('completed');
    expect(Number(done.meter_stop_wh)).toBe(12000);
    expect(await tx(s.id)).toMatchObject({ reconciliation: 'recovered', stop_reason: 'EVDisconnected' });
    expect(Number((await tx(s.id)).offline_events)).toBe(1);
    const audit = (await h.deps.db.sys((q) => q.query<any>(`SELECT action FROM audit_events WHERE target_id=$1`, [s.id]))).rows.map((r: any) => r.action);
    expect(audit).toContain('charging.session.recovered_offline');
    await h.deps.db.sys((q) => q.query(`UPDATE chargers SET protocol='sim' WHERE id=$1`, [charger.id]));
  });

  it('status: out-of-order notifications are not applied; faults raise and clear alarms', async () => {
    await call('StatusNotification', { connectorId: 1, errorCode: 'GroundFailure', status: 'Faulted', timestamp: at(120), vendorErrorCode: 'E-17' });
    const alarm = async () => (await h.deps.db.sys((q) => q.query<any>(`SELECT * FROM alarms WHERE charger_id=$1 AND vendor_code LIKE 'ocpp:%' ORDER BY raised_at DESC LIMIT 1`, [charger.id]))).rows[0];
    expect((await alarm()).cleared_at).toBeNull();
    expect((await call('StatusNotification', { connectorId: 1, errorCode: 'NoError', status: 'Available', timestamp: at(110) })).json.outcome).toBe('stale');
    const conn = async () => (await h.deps.db.sys((q) => q.query<any>('SELECT status FROM connectors WHERE charger_id=$1 AND connector_no=1', [charger.id]))).rows[0].status;
    expect(await conn()).toBe('faulted');
    await call('StatusNotification', { connectorId: 1, errorCode: 'NoError', status: 'Available', timestamp: at(130) });
    expect(await conn()).toBe('available');
    expect((await alarm()).cleared_at).not.toBeNull();
  });

  it('transactions with no Tropos session are held for review; operators resolve them; other tenants see nothing', async () => {
    await call('StopTransaction', { transactionId: 999, meterStop: 5000, timestamp: at(140) });
    const list = await h.req('GET', '/v1/csms/transactions', { as: U.operator });
    const t = list.json.data.find((x: any) => x.csmsTxId === '999');
    expect(t).toMatchObject({ reconciliation: 'unmatched', note: 'start of transaction not received', sessionId: null });
    expect((await h.req('GET', '/v1/csms/transactions', { as: U.greenOp })).json.data.find((x: any) => x.csmsTxId === '999')).toBeUndefined();
    expect((await h.req('POST', `/v1/csms/transactions/${t.id}/resolve`, { as: U.greenOp, body: { note: 'not my organisation at all' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/csms/transactions/${t.id}/resolve`, { as: U.operator, body: { note: 'Local RFID test by technician; no charge' } })).status).toBe(200);
    expect((await h.req('GET', `/v1/chargers/${charger.id}/messages`, { as: U.operator })).json.data.length).toBeGreaterThan(5);
    expect((await h.req('GET', `/v1/chargers/${charger.id}/messages`, { as: U.greenOp })).status).toBe(404);
    expect((await h.req('GET', `/v1/chargers/${charger.id}/messages`, { as: U.driver })).status).toBe(404);
  });

  it('station responses to dispatched commands settle the command via the callback', async () => {
    const id = 'cmd_cbtest00000001';
    await h.deps.db.sys((q) => q.query(`INSERT INTO charger_commands (id,tenant_id,charger_id,connector_no,command,state,requested_by) SELECT $1, tenant_id, id, 1, 'hard_reset', 'submitted', 'usr_operator' FROM chargers WHERE id=$2`, [id, charger.id]));
    const r = await h.req('POST', `/v1/csms/citrineos/callback/${TOKEN}?command=${id}`, { body: { status: 'Rejected' } });
    expect(r.json.applied).toBe(true);
    expect((await h.deps.db.sys((q) => q.query<any>('SELECT state FROM charger_commands WHERE id=$1', [id]))).rows[0].state).toBe('rejected');
    expect((await h.req('POST', `/v1/csms/citrineos/callback/${TOKEN}?command=${id}`, { body: { status: 'Accepted' } })).json.applied).toBe(false); // settled once
  });
  // Last in this block: it advances the clock by 12 h.
  it('C.5.6: a transaction silent for 6 h is flagged stale and its session interrupted (not left charging, not priced)', async () => {
    const s = await startSession('c56-stale-0001');
    expect((await call('StartTransaction', { connectorId: 1, idTag: s.ocpp_id_tag, meterStart: 50000, timestamp: at(300) }, 'c56-st')).json.outcome).toBe('applied');
    await frame(charger.ocpp_id, [3, 'c56-st', { transactionId: 5601, idTagInfo: { status: 'Accepted' } }], 'csms');
    expect((await session(s.id)).state).toBe('charging');
    h.advance(12 * 3_600_000); // the last frame is stamped T0 + 5 h; the cut-off is now − 6 h
    expect(await flagStaleCsmsTransactions(h.deps)).toBeGreaterThanOrEqual(1);
    expect((await session(s.id)).state).toBe('interrupted');
    expect(await tx(s.id)).toMatchObject({ reconciliation: 'stale' });
    expect((await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM audit_events WHERE target_id=$1 AND action='charging.session.interrupted'`, [s.id]))).rows[0].n).toBe(1);
    expect(await flagStaleCsmsTransactions(h.deps)).toBe(0); // already flagged: nothing repeated
    await call('StopTransaction', { transactionId: 5601, meterStop: 58000, timestamp: at(320), reason: 'Local' });
    expect((await session(s.id)).state).toBe('completed');
    expect(Number((await session(s.id)).meter_stop_wh)).toBe(58000);
  });
});

describe('CitrineOS adapter (built to source; fake HTTP server)', () => {
  const ref = { chargerId: 'chg_x', ocppId: 'CP-1', connectorNo: 2, lastSeenAt: null, connectorStatus: 'available', powerKw: 22, mode: 'AC' as const };
  const mk = (ver: '1.6' | '2.0.1', respond: (url: string, body: any) => Response | Promise<Response>) => {
    const calls: { url: string; body: any }[] = [];
    const a = createCitrineOsAdapter({ baseUrl: 'http://citrineos.test:8080/', tenantId: 1, callbackBase: 'http://api:8787', callbackToken: TOKEN, version: async () => ver,
      csmsTransactionId: async () => 'TX-9', idTag: sessionIdTag,
      fetch: (async (u: string, init: RequestInit) => { const body = JSON.parse(String(init.body)); calls.push({ url: u, body }); return respond(u, body); }) as typeof fetch });
    return { a, calls };
  };
  const ok = () => new Response(JSON.stringify([{ success: true }]), { status: 200 });
  it('2.0.1 start/stop/reset use the CitrineOS message routes and OCPP bodies', async () => {
    const { a, calls } = mk('2.0.1', ok);
    const r = await a.remoteStart(ref, 'ses_abc');
    expect(r).toMatchObject({ state: 'accepted', awaitingStation: true });
    expect(calls[0]!.url).toBe('http://citrineos.test:8080/ocpp/2.0.1/evdriver/requestStartTransaction?identifier=CP-1&tenantId=1');
    expect(calls[0]!.body).toEqual({ idToken: { idToken: await sessionIdTag('ses_abc'), type: 'Central' }, remoteStartId: remoteStartId('ses_abc'), evseId: 2 });
    await a.remoteStop(ref, 'ses_abc');
    expect(calls[1]!.body).toEqual({ transactionId: 'TX-9' });
    await a.command(ref, 'hard_reset', { commandId: 'cmd_abc123' });
    expect(calls[2]!.url).toContain('/ocpp/2.0.1/configuration/reset?');
    expect(decodeURIComponent(calls[2]!.url)).toContain(`callbackUrl=http://api:8787/v1/csms/citrineos/callback/${TOKEN}?command=cmd_abc123`);
    expect(calls[2]!.body).toEqual({ type: 'Immediate' });
    expect((await a.command(ref, 'change_availability')).state).toBe('rejected');
  });
  it('1.6 uses remoteStart/StopTransaction; failures map to rejected/timeout, never accepted', async () => {
    const { a, calls } = mk('1.6', () => new Response(JSON.stringify([{ success: false, payload: 'station offline' }]), { status: 200 }));
    const r = await a.remoteStart(ref, 'ses_abc');
    expect(r.state).toBe('rejected');
    expect(calls[0]!.url).toContain('/ocpp/1.6/evdriver/remoteStartTransaction?');
    expect(calls[0]!.body).toEqual({ connectorId: 2, idTag: await sessionIdTag('ses_abc') });
    expect((await a.remoteStop(ref, 'ses_abc')).detail).toMatch(/not an integer/);
    const down = mk('1.6', () => { throw new Error('ECONNREFUSED'); });
    expect((await down.a.remoteStart(ref, 'ses_abc')).state).toBe('timeout');
  });
  it('the CitrineOS adapter cannot be enabled without an explicit unverified opt-in, and never in production', () => {
    expect(() => loadConfig({ TROPOS_ENV: 'test', CHARGING_ADAPTER: 'citrineos', CAP_CHARGING: 'live' } as any)).toThrow(/ALLOW_UNVERIFIED_CSMS/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', CHARGING_ADAPTER: 'citrineos', CAP_CHARGING: 'live', ALLOW_UNVERIFIED_CSMS: 'on' } as any)).not.toThrow();
    expect(() => loadConfig({ TROPOS_ENV: 'test', CHARGING_ADAPTER: 'citrineos', ALLOW_UNVERIFIED_CSMS: 'on' } as any)).toThrow(/charging=simulated requires CHARGING_ADAPTER=sim/);
    expect(() => loadConfig({ TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'operations_production', CHARGING_ADAPTER: 'citrineos', CAP_CHARGING: 'live', ALLOW_UNVERIFIED_CSMS: 'on' } as any)).toThrow();
  });
});

describe('command acknowledgement timeouts', () => {
  it('unacknowledged commands time out, are audited, and are never re-sent', async () => {
    const { timeOutCommands } = await import('../src/services/csms');
    await h.deps.db.sys((q) => q.query(`INSERT INTO charger_commands (id,tenant_id,charger_id,connector_no,command,state,requested_by,created_at) SELECT 'cmd_tout0000000001', tenant_id, id, 1, 'unlock_connector', 'submitted', 'usr_operator', $2 FROM chargers WHERE id=$1`,
      [charger.id, new Date(h.deps.now().getTime() - 10 * 60_000).toISOString()]));
    const sent: string[] = [];
    const orig = h.deps.charging.command;
    h.deps.charging.command = (async (...a: Parameters<typeof orig>) => { sent.push(String(a[1])); return orig(...a); }) as typeof orig;
    expect(await timeOutCommands(h.deps)).toBeGreaterThanOrEqual(1);
    h.deps.charging.command = orig;
    const row = (await h.deps.db.sys((q) => q.query<any>(`SELECT state, detail FROM charger_commands WHERE id='cmd_tout0000000001'`))).rows[0];
    expect(row.state).toBe('timeout');
    expect(row.detail).toMatch(/not retried automatically/);
    expect(sent).toEqual([]);
    expect(await timeOutCommands(h.deps)).toBe(0); // idempotent
  });
});
