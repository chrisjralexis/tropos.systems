#!/usr/bin/env node
// Local OCPP charger simulator for the CSMS integration layer (no real charger, no CSMS needed).
// Posts raw OCPP-J frames to Tropos in the CitrineOS subscription format, as a CSMS would relay them.
//
//   node scripts/ocpp-sim.mjs --api http://127.0.0.1:8787 --token $CSMS_INGEST_TOKEN_CITRINEOS \
//     --station GND-REAP-GRANDA-01 --version 1.6|2.0.1 --scenario normal|offline|fault|unmatched [--id-tag TR...]
//
// The station must exist in Tropos with the matching protocol (sim/ocpp1.6j → 1.6, ocpp2.0.1 → 2.0.1).
// --id-tag links the transaction to a Tropos session (charging_sessions.ocpp_id_tag of a session started in the app).
import { randomUUID } from 'node:crypto';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const api = arg('api', 'http://127.0.0.1:8787'), token = arg('token', process.env.CSMS_INGEST_TOKEN_CITRINEOS ?? ''), station = arg('station', 'GND-REAP-GRANDA-01');
const version = arg('version', '1.6'), scenario = arg('scenario', 'normal'), idTag = arg('id-tag', null);
if (token.length < 32) { console.error('--token (≥ 32 chars) is required'); process.exit(2); }

let clock = Date.now();
const ts = (addMin = 0) => { clock += addMin * 60_000; return new Date(clock).toISOString(); };
async function post(frame, origin = 'cs') {
  const r = await fetch(`${api}/v1/csms/citrineos/frames/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ocppConnectionName: station, event: 'message', origin, message: JSON.stringify(frame) }) });
  const j = await r.json().catch(() => ({}));
  console.log(`${String(r.status).padEnd(4)} ${String(j.outcome ?? j.error?.code).padEnd(15)} ${origin} ${frame[0] === 2 ? frame[2] : 'CallResult'}`);
  return j;
}
const call = (action, payload) => post([2, randomUUID().slice(0, 30), action, payload]);
const wh = (v) => version === '1.6' ? [{ value: String(v), unit: 'Wh' }] : [{ value: v, unitOfMeasure: { unit: 'Wh' } }];

await call('BootNotification', version === '1.6' ? { chargePointVendor: 'SimVendor', chargePointModel: 'SIM-22' } : { reason: 'PowerUp', chargingStation: { vendorName: 'SimVendor', model: 'SIM-22' } });
await call('Heartbeat', {});
if (scenario === 'fault') {
  await call('StatusNotification', version === '1.6' ? { connectorId: 1, errorCode: 'GroundFailure', status: 'Faulted', timestamp: ts() } : { timestamp: ts(), connectorStatus: 'Faulted', evseId: 1, connectorId: 1 });
  await call('StatusNotification', version === '1.6' ? { connectorId: 1, errorCode: 'NoError', status: 'Available', timestamp: ts(5) } : { timestamp: ts(5), connectorStatus: 'Available', evseId: 1, connectorId: 1 });
  process.exit(0);
}
const tag = scenario === 'unmatched' ? 'LOCALRFID01' : idTag;
if (version === '1.6') {
  const id = randomUUID().slice(0, 30);
  await post([2, id, 'StartTransaction', { connectorId: 1, idTag: tag ?? 'LOCALRFID01', meterStart: 100_000, timestamp: ts() }]);
  const txId = Math.floor(Math.random() * 1e6);
  await post([3, id, { transactionId: txId, idTagInfo: { status: 'Accepted' } }], 'csms');
  for (let i = 1; i <= 3; i++) await call('MeterValues', { connectorId: 1, transactionId: txId, meterValue: [{ timestamp: ts(10), sampledValue: wh(100_000 + i * 2_500) }] });
  if (scenario === 'offline') console.log('-- charger offline: frames buffered; mark the session interrupted in Tropos, then press Enter (or wait 5 s)');
  if (scenario === 'offline') await new Promise((r) => setTimeout(r, 5000));
  await call('StopTransaction', { transactionId: txId, meterStop: 110_000, timestamp: ts(10), reason: scenario === 'offline' ? 'PowerLoss' : 'EVDisconnected' });
} else {
  const txId = `SIM-${randomUUID().slice(0, 8)}`;
  const ev = (eventType, seqNo, v, extra = {}) => call('TransactionEvent', { eventType, timestamp: ts(10), triggerReason: eventType === 'Updated' ? 'MeterValuePeriodic' : 'Authorized', seqNo, transactionInfo: { transactionId: txId }, evse: { id: 1, connectorId: 1 }, meterValue: [{ timestamp: ts(), sampledValue: wh(v) }], ...extra });
  await ev('Started', 0, 100_000, tag ? { idToken: { idToken: tag, type: 'Central' } } : {});
  await ev('Updated', 1, 102_500);
  if (scenario === 'offline') { console.log('-- charger offline for 5 s; later events arrive with offline=true'); await new Promise((r) => setTimeout(r, 5000)); }
  const off = scenario === 'offline' ? { offline: true } : {};
  await ev('Updated', 2, 105_000, off);
  await ev('Updated', 1, 104_000, off); // deliberate replay: must be reported "stale"
  await ev('Ended', 3, 110_000, { ...off, transactionInfo: { transactionId: txId, stoppedReason: 'EVDisconnected' } });
}
