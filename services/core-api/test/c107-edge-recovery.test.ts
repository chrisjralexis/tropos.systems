// C.10.7: a gateway that has just come back is not yet late with anything. After an outage, a renewed key or a stop of Tropos Core itself,
// the time in which nothing could arrive is not counted against it; what is still wrong after that is reported as before. Synthetic only.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { runEdgeMonitor } from '../src/services/edge-monitor';
import { createAlertSink, createLogger } from '../src/obs/log';

let h: Awaited<ReturnType<typeof harness>>, sink: ReturnType<typeof createAlertSink>, user = '', n = 0;
const MIN = 60_000, G = 'egw_c107recover1', DEV = 'edev_harbour_inv1';
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const ago = (min: number) => new Date(h.deps.now().getTime() - min * MIN);
const contact = () => sys('UPDATE edge_gateways SET last_seen_at=$2 WHERE id=$1', [G, h.deps.now()]);
const report = (oldest: Date | null = null) => sys('UPDATE edge_gateways SET last_seen_at=$2, last_health=$3 WHERE id=$1', [G, h.deps.now(), JSON.stringify({ receivedAt: h.deps.now().toISOString(), queueDepth: oldest ? 900 : 0, oldestUnacknowledgedAt: oldest?.toISOString() ?? null, polls: [{ equipment: DEV, ok: true }] })]);
const readings = () => sys(`INSERT INTO edge_batches (gateway_id, batch_id, tenant_id, sequence, agent_version, config_revision, ack, received_at) VALUES ($1,$2,'ten_harbour',$3,'0.1.0',1,$4,$5)`,
  [G, `batch_c107_${++n}`, n, JSON.stringify({ batchId: `batch_c107_${n}`, sequence: n, accepted: 4, duplicates: 0, rejected: [], stale: 0 }), h.deps.now()]);
/** One look of the monitor, as the worker does it: the job is recorded as done. */
const look = async () => { await runEdgeMonitor(h.deps); await sys(`INSERT INTO jobs (kind, dedupe_key, state, run_at, created_at, updated_at) VALUES ('edge.monitor',$1,'done',$2,$2,$2)`, [`c107:${++n}`, h.deps.now()]); return open(); };
const open = async () => (await sys('SELECT signal FROM edge_gateway_signals WHERE gateway_id=$1 AND resolved_at IS NULL ORDER BY signal', [G])).map((r: any) => r.signal as string);
const pass = async (min: number, each: () => Promise<unknown>) => { for (let i = 0; i < min; i += 5) { h.advance(5 * MIN); await each(); await look(); } };
const well = async () => { await report(); await readings(); };

beforeAll(async () => {
  h = await harness(); user = (await sys('SELECT id FROM users LIMIT 1'))[0].id;
  await sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, poll_seconds, created_by, created_at) VALUES ($1,'ten_harbour','esite_harbour_cold','SYNTHETIC gateway',60,$2,$3)`, [G, user, ago(900)]);
  await sys(`UPDATE edge_gateways SET status='awaiting_approval' WHERE id=$1`, [G]);
  await sys(`UPDATE edge_gateways SET status='active', approved_by=$2, approved_at=$3 WHERE id=$1`, [G, user, ago(600)]);
  await sys(`INSERT INTO edge_equipment_mappings (id, gateway_id, tenant_id, energy_site_id, device_id, profile_key, profile_version, host, port, unit_id, created_by, created_at) VALUES ('eem_c107',$1,'ten_harbour','esite_harbour_cold',$2,'synthetic.inverter',1,'127.0.0.1',1502,1,$3,$4)`, [G, DEV, user, ago(600)]);
});
afterAll(async () => { await h.close(); });
beforeEach(async () => { sink = createAlertSink({ TROPOS_ENV: 'test' }, createLogger('error', () => {}), () => h.deps.now()); h.deps.alerts = sink; await pass(20, well); sink.sent.length = 0; expect(await open()).toEqual([]); });
const alerts = () => sink.sent.map((a) => a.key.replace(`.${G}`, '').replace('edge.', ''));

describe('the first minutes after an outage', () => {
  it('the contact is back: that is all that is said, although the last reading and report are hours old', async () => {
    await pass(180, async () => {}); expect(await open()).toEqual(['offline']);
    h.advance(5 * MIN); await contact(); // it fetched its configuration; its readings are on the way
    expect(await look()).toEqual([]); expect(alerts()).toEqual(['offline', 'offline.resolved']);
    h.advance(MIN); await well(); h.advance(4 * MIN); await contact(); expect(await look()).toEqual([]); expect(sink.sent).toHaveLength(2);
  });
  it('when readings and reports do not follow within the usual time, that is said', async () => {
    await pass(60, async () => {}); await pass(15, contact); expect(await open()).toEqual([]);
    await pass(10, contact); expect(await open()).toEqual(['health_missing', 'telemetry_stale']);
    await well(); expect(await look()).toEqual([]);
  });
  it('a gateway that is still sending what it kept during the outage is catching up; one that does not manage it is reported', async () => {
    const stopped = h.deps.now(); await pass(120, async () => {});
    await pass(15, async () => { await report(stopped); await readings(); }); expect(await open()).toEqual([]);
    await pass(10, async () => { await report(stopped); await readings(); }); expect(await open()).toEqual(['queue_backlog']);
  });
  it('repeated outages are separate lines of the history, each alerted once and ended once', async () => {
    const before = (await sys(`SELECT count(*)::int AS n FROM edge_gateway_signals WHERE gateway_id=$1 AND signal='offline'`, [G]))[0].n;
    for (let i = 0; i < 3; i++) { await pass(15, async () => {}); await pass(20, well); }
    expect((await sys(`SELECT count(*)::int AS n FROM edge_gateway_signals WHERE gateway_id=$1 AND signal='offline'`, [G]))[0].n - before).toBe(3);
    expect(alerts()).toEqual(['offline', 'offline.resolved', 'offline', 'offline.resolved', 'offline', 'offline.resolved']);
  });
});

it('a renewed key that waited hours for its approval: the gateway is given the time to come back', async () => {
  await sys(`UPDATE edge_gateways SET status='awaiting_approval' WHERE id=$1`, [G]); await pass(120, async () => {}); expect(await open()).toEqual([]);
  await sys(`UPDATE edge_gateways SET status='active', approved_at=$2 WHERE id=$1`, [G, h.deps.now()]);
  h.advance(MIN); expect(await look()).toEqual([]);
  await contact(); h.advance(3 * MIN); expect(await look()).toEqual([]); // no reading yet, and none is late
  await pass(15, async () => {}); expect(await open()).toEqual(['offline']);
});

describe('Tropos Core itself was stopped', () => {
  it('the gateways could not reach it: none is called silent for that; one that stays away is', async () => {
    h.advance(90 * MIN); expect(await look()).toEqual([]); expect(sink.sent).toEqual([]);
    h.advance(MIN); await contact(); h.advance(4 * MIN); await contact(); expect(await look()).toEqual([]);
    h.advance(90 * MIN); expect(await look()).toEqual([]); await pass(10, async () => {}); expect(await open()).toEqual(['offline']);
  });
  it('a gateway that was silent before is not declared back', async () => {
    await pass(15, async () => {}); expect(await open()).toEqual(['offline']); sink.sent.length = 0;
    h.advance(90 * MIN); expect(await look()).toEqual(['offline']); expect(sink.sent).toEqual([]);
  });
  it('a loss reported while nobody looked is still reported to the operator', async () => {
    h.advance(20 * MIN); await sys(`INSERT INTO edge_data_loss (gateway_id, tenant_id, from_at, to_at, observations, reason, reported_at) VALUES ($1,'ten_harbour',$2,$2,7,'queue_full',$3)`, [G, ago(60), h.deps.now()]);
    h.advance(40 * MIN); await well(); expect(await look()).toEqual(['data_loss']);
    await pass(5, well); await pass(15, well); expect(await open()).toEqual([]);
    expect(sink.sent.at(-1)!.summary).not.toMatch(/is over/); // what was lost stays lost
  });
});
