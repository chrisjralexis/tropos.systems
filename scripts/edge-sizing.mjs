#!/usr/bin/env node
// Edge sizing (staging gap ST-04): database, backup and request load for a number of gateways, from MEASURED row sizes.
//   node scripts/edge-sizing.mjs --gateways 5 --devices 2 --parameters 4 --poll 60 --retention-days 365
//   node scripts/edge-sizing.mjs --measure postgres://…   # measure the row sizes on a DISPOSABLE migrated database
// Planning arithmetic only: it makes no recommendation about how long REAP keeps readings.
import { pathToFileURL } from 'node:url';

/** Bytes per row including indexes, PostgreSQL 16, measured with --measure (docs/103). Re-measure after a schema change. */
export const MEASURED = { observation: 544, batch: 582, compressedObservation: 20 };
const DAY = 86_400;

export function size({ gateways, devices, parameters, poll, retentionDays, rows = MEASURED }) {
  for (const [k, v] of Object.entries({ gateways, devices, parameters, poll, retentionDays })) if (!(Number.isFinite(v) && v > 0)) throw new Error(`${k} must be a positive number`);
  const observationsPerDay = (gateways * devices * parameters * DAY) / poll;
  const batchesPerDay = (gateways * DAY) / poll; // one batch per poll while connected
  const bytesPerDay = observationsPerDay * rows.observation + batchesPerDay * rows.batch;
  return {
    observationsPerDay: Math.round(observationsPerDay),
    // Each poll makes three requests: configuration, telemetry, health.
    requestsPerSecond: (gateways * 3) / poll,
    databaseBytesPerDay: Math.round(bytesPerDay), databaseBytesAtRetention: Math.round(bytesPerDay * retentionDays),
    dumpBytesAtRetention: Math.round(observationsPerDay * retentionDays * rows.compressedObservation),
    // What a gateway holds and then sends after a day without a connection.
    backlogPerGatewayDay: Math.round(observationsPerDay / gateways), backlogRequestsPerGatewayDay: Math.ceil(observationsPerDay / gateways / 850),
  };
}

async function measure(url) {
  const { default: pg } = await import('pg');
  const { gzipSync } = await import('node:zlib');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('BEGIN');
    // A copy of the real tables (columns, constraints, indexes) without foreign keys; discarded at the end.
    await c.query('CREATE TEMP TABLE s_obs (LIKE edge_observations INCLUDING ALL); CREATE TEMP TABLE s_batch (LIKE edge_batches INCLUDING ALL)');
    const N = 200_000, B = N / 8;
    await c.query(`INSERT INTO s_obs (tenant_id, energy_site_id, gateway_id, device_id, parameter, value, unit, quality, observed_at, collected_at, received_at, stale, batch_id, profile, raw)
      SELECT 'ten_harbour', 'esite_harbour_cold', 'egw_synthetic0001', 'edev_synthetic_inverter_' || (g % 2), (ARRAY['ac_active_power','ac_energy_total_kwh','inverter_temperature','device_status'])[1 + (g / 2) % 4],
        round((random() * 100)::numeric, 3), 'kW', 'good', t, t, t, false, 'b_' || md5((g / 8)::text), 'synthetic.inverter@1', jsonb_build_object('register', 0, 'type', 'int32', 'scale', 0.001, 'raw', (random() * 100000)::int)
      FROM (SELECT g, timestamptz '2026-01-01' + (g / 8) * interval '60 seconds' AS t FROM generate_series(0, ${N - 1}) g) x`);
    await c.query(`INSERT INTO s_batch (gateway_id, batch_id, tenant_id, sequence, agent_version, config_revision, ack, received_at, content_sha256)
      SELECT 'egw_synthetic0001', 'b_' || md5(g::text), 'ten_harbour', g, '0.1.0-alpha.1', 1, jsonb_build_object('batchId', 'b_' || md5(g::text), 'sequence', g, 'accepted', 8, 'duplicates', 0, 'rejected', '[]'::jsonb, 'stale', 0),
        timestamptz '2026-01-01' + g * interval '60 seconds', md5(g::text) || md5(g::text) FROM generate_series(0, ${B - 1}) g`);
    const bytes = async (t, n) => Math.round(Number((await c.query('SELECT pg_total_relation_size($1::regclass) AS b', [t])).rows[0].b) / n);
    const text = (await c.query('SELECT s_obs::text AS t FROM s_obs LIMIT 20000')).rows.map((r) => r.t).join('\n');
    return { observation: await bytes('s_obs', N), batch: await bytes('s_batch', B), compressedObservation: Math.ceil(gzipSync(text).length / 20_000) };
  } finally { await c.query('ROLLBACK').catch(() => {}); await c.end(); }
}

const human = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${(b / 1e6).toFixed(1)} MB`);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  if (arg('measure')) console.log(JSON.stringify(await measure(arg('measure'))));
  else {
    const input = { gateways: Number(arg('gateways', 1)), devices: Number(arg('devices', 1)), parameters: Number(arg('parameters', 4)), poll: Number(arg('poll', 60)), retentionDays: Number(arg('retention-days', 365)) };
    const r = size(input);
    console.log(`${input.gateways} gateway(s) × ${input.devices} device(s) × ${input.parameters} parameter(s), every ${input.poll} s, kept ${input.retentionDays} days`);
    console.log(`  readings per day       ${r.observationsPerDay.toLocaleString('en')}\n  requests per second    ${r.requestsPerSecond.toFixed(2)}\n  database per day       ${human(r.databaseBytesPerDay)}\n  database at retention  ${human(r.databaseBytesAtRetention)}\n  compressed dump        ${human(r.dumpBytesAtRetention)}\n  one day offline        ${r.backlogPerGatewayDay.toLocaleString('en')} readings per gateway, ${r.backlogRequestsPerGatewayDay} request(s) to catch up`);
  }
}
