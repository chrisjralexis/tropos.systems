// ST-05 Edge monitoring: signals open once, alert once, end once; nothing is judged about a gateway that cannot be heard;
// people see only their own gateways' signals; the request role cannot write them. Synthetic data only.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { judge, runEdgeMonitor, contactLimitMs } from '../src/services/edge-monitor';
import { createAlertSink, createLogger } from '../src/obs/log';
import { healthChecks } from '../src/services/monitor';

let h: Awaited<ReturnType<typeof harness>>;
let sink: ReturnType<typeof createAlertSink>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const ago = (min: number) => new Date(h.deps.now().getTime() - min * 60_000);
const G = 'egw_monitor00001', DEV = 'edev_harbour_inv1';
const open = async (id = G) => (await sys('SELECT signal FROM edge_gateway_signals WHERE gateway_id=$1 AND resolved_at IS NULL ORDER BY signal', [id])).map((r: any) => r.signal);
const sent = () => sink.sent.map((a) => a.key);
let n = 0;
const batch = (accepted: number, rejected: { index: number; reason: string }[] = []) => sys(`INSERT INTO edge_batches (gateway_id, batch_id, tenant_id, sequence, agent_version, config_revision, ack, received_at) VALUES ($1,$2,'ten_harbour',$3,'0.1.0',1,$4,$5)`,
  [G, `batch_mon_${++n}`, n, JSON.stringify({ batchId: `batch_mon_${n}`, sequence: n, accepted, duplicates: 0, rejected, stale: 0 }), h.deps.now()]);
/** A report as Tropos Core stores it: complete, or a real gateway could not have sent it. */
const poll = (ok: boolean) => ({ equipment: DEV, ok, at: h.deps.now().toISOString() });
const seen = (health: Record<string, unknown> = {}) => sys('UPDATE edge_gateways SET last_seen_at=$2, last_health=$3 WHERE id=$1', [G, h.deps.now(), JSON.stringify({ protocol: 1, agent: { version: '0.1.0' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null,
  diskFreeBytes: null, dataLoss: [], polls: [poll(true)], receivedAt: h.deps.now().toISOString(), ...health })]);

async function gateway(id: string, site = 'esite_harbour_cold', tenant = 'ten_harbour') {
  const user = (await sys('SELECT id FROM users LIMIT 1'))[0].id;
  await sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, poll_seconds, created_by, created_at) VALUES ($1,$2,$3,'SYNTHETIC monitored gateway',60,$4,$5)`, [id, tenant, site, user, ago(600)]);
  await sys(`UPDATE edge_gateways SET status='awaiting_approval' WHERE id=$1`, [id]);
  await sys(`UPDATE edge_gateways SET status='active', approved_by=$2, approved_at=$3 WHERE id=$1`, [id, user, ago(30)]);
  return user as string;
}
beforeAll(async () => {
  h = await harness();
  const user = await gateway(G);
  await sys(`INSERT INTO edge_equipment_mappings (id, gateway_id, tenant_id, energy_site_id, device_id, profile_key, profile_version, host, port, unit_id, created_by, created_at) VALUES ('eem_mon1',$1,'ten_harbour','esite_harbour_cold',$2,'synthetic.inverter',1,'127.0.0.1',15020,1,$3,$4)`, [G, DEV, user, ago(30)]);
});
afterAll(async () => { await h.close(); });
beforeEach(() => { sink = createAlertSink({ TROPOS_ENV: 'test' }, createLogger('error', () => {}), () => h.deps.now()); h.deps.alerts = sink; });

describe('signals', () => {
  it('a gateway that is still being connected raises nothing for an hour, then "offline"', async () => {
    await runEdgeMonitor(h.deps); expect(await open()).toEqual([]);
    h.advance(40 * 60_000);
    expect(await runEdgeMonitor(h.deps)).toMatchObject({ gateways: 1, opened: 1 });
    expect(await open()).toEqual(['offline']); expect(sent()).toEqual([`edge.offline.${G}`]);
  });
  it('the alert is sent once however long it lasts, and once more when it is over', async () => {
    for (let i = 0; i < 20; i++) { h.advance(5 * 60_000); await runEdgeMonitor(h.deps); }
    expect(sent()).toEqual([]);
    await seen(); await batch(4);
    expect(await runEdgeMonitor(h.deps)).toMatchObject({ opened: 0, resolved: 1 });
    expect(await open()).toEqual([]); expect(sent()).toEqual([`edge.offline.${G}.resolved`]);
    expect((await sys('SELECT count(*)::int AS n FROM edge_gateway_signals WHERE gateway_id=$1', [G]))[0].n).toBe(1); // one episode, one row
  });
  it('in contact but delivering nothing usable is not "online and fine"', async () => {
    h.advance(20 * 60_000); await seen({ polls: [poll(false)], queueDepth: 5000, oldestUnacknowledgedAt: ago(90).toISOString() });
    await batch(0, [{ index: 0, reason: 'unit must be kW (values are never converted)' }, { index: 1, reason: 'unit must be kW (values are never converted)' }]);
    await sys(`INSERT INTO edge_data_loss (gateway_id, tenant_id, from_at, to_at, observations, reason, reported_at) VALUES ($1,'ten_harbour',$2,$2,7,'queue_full',$3)`, [G, ago(60), h.deps.now()]);
    await runEdgeMonitor(h.deps);
    expect(await open()).toEqual(['data_loss', 'deliveries_rejected', 'equipment_unreachable', 'queue_backlog', 'telemetry_stale']);
    const d = Object.fromEntries((await sys('SELECT signal, detail FROM edge_gateway_signals WHERE gateway_id=$1 AND resolved_at IS NULL', [G])).map((r: any) => [r.signal, r.detail]));
    expect(d.deliveries_rejected).toEqual({ observations: 2, batches: 1, reasons: ['unit must be kW (values are never converted)'] });
    expect(d.data_loss).toEqual({ observations: 7 });
    expect(d.equipment_unreachable).toEqual({ equipment: [DEV], count: 1 });
  });
  it('while it cannot be heard, earlier signals are left as they are (no false "resolved")', async () => {
    h.advance(30 * 60_000);
    await runEdgeMonitor(h.deps);
    expect(await open()).toEqual(['data_loss', 'deliveries_rejected', 'equipment_unreachable', 'offline', 'queue_backlog', 'telemetry_stale']);
    expect(sent()).toEqual([`edge.offline.${G}`]);
    expect(sink.sent.at(-1)!.summary).toMatch(/has not been in contact\. This is about the connection: whether the facility produces is not known$/); // Stage 6A
    await seen(); await batch(4); await runEdgeMonitor(h.deps);
    expect(await open()).toEqual([]);
  });
  it('alerts carry identifiers only', () => {
    expect(JSON.stringify(sink.sent)).not.toMatch(/SYNTHETIC monitored|Harbour|127\.0\.0\.1/);
  });
  it('two workers running at once open one signal', async () => {
    h.advance(30 * 60_000);
    const r = await Promise.all([runEdgeMonitor(h.deps), runEdgeMonitor(h.deps)]);
    expect(r[0]!.opened + r[1]!.opened).toBe(1);
    expect(await open()).toEqual(['offline']);
  });
  it('uses the same contact limit as the screen', async () => {
    const now = new Date(1_800_000_000_000);
    const f = { id: G, tenant_id: 't', energy_site_id: 'e', poll_seconds: 60, approved_at: new Date(0), last_health: { receivedAt: now.toISOString() }, health_refused_at: null, health_refused_reason: null, mapped_since: null, last_accepted_at: null, rejected: 0, rejected_batches: 0, reasons: null, lost: 0, damaged: 0 };
    expect(judge({ ...f, last_seen_at: new Date(now.getTime() - contactLimitMs(60)) }, now).open).toEqual({});
    expect(Object.keys(judge({ ...f, last_seen_at: new Date(now.getTime() - contactLimitMs(60) - 1) }, now).open)).toEqual(['offline']);
  });
});

describe('health reports (B59)', () => {
  const now = new Date(1_800_000_000_000), before = (min: number) => new Date(now.getTime() - min * 60_000);
  const report = (min: number, polls = [{ equipment: DEV, ok: true }]) => ({ receivedAt: before(min).toISOString(), queueDepth: 0, oldestUnacknowledgedAt: null, polls });
  /** An approved gateway that was in contact a minute ago and delivers readings; `x` says what its reports did. */
  const at = (x: Partial<Parameters<typeof judge>[0]>) => judge({ id: G, tenant_id: 't', energy_site_id: 'e', poll_seconds: 60, approved_at: before(600), last_seen_at: before(1), last_health: report(1), health_refused_at: null, health_refused_reason: null,
    mapped_since: before(600), last_accepted_at: before(1), rejected: 0, rejected_batches: 0, reasons: null, lost: 0, damaged: 0, ...x }, now);
  const refusedAt = (min: number) => ({ health_refused_at: before(min), health_refused_reason: 'invalid_report' });

  it('says nothing while reports are accepted, and nothing about one refused report between accepted ones', () => {
    expect(at({})).toEqual({ open: {}, unknown: [] });
    expect(at({ ...refusedAt(1), last_health: report(2) }).open).toEqual({});
    expect(at({ ...refusedAt(2), last_health: report(1) })).toEqual({ open: {}, unknown: [] });
  });
  it('refused: only refused reports for longer than a contact may be late (three polls and two minutes)', () => {
    expect(at({ ...refusedAt(0), last_health: report(5) }).open).toEqual({});
    expect(at({ ...refusedAt(0), last_health: report(5.01) }).open).toEqual({ health_refused: { reason: 'invalid_report', lastRefusedAt: now.toISOString(), lastAcceptedAt: before(5.01).toISOString() } });
    expect(at({ ...refusedAt(0), last_health: null }).open.health_refused).toEqual({ reason: 'invalid_report', lastRefusedAt: now.toISOString(), lastAcceptedAt: null });
  });
  it('missing: in contact, but no report for 15 minutes; a refused one has arrived, so it is not missing', () => {
    expect(at({ last_health: report(15) }).open).toEqual({});
    expect(at({ last_health: report(15.01) }).open).toEqual({ health_missing: { lastAcceptedAt: before(15.01).toISOString() } });
    expect(Object.keys(at({ last_health: null, approved_at: before(16) }).open)).toEqual(['health_missing']);
    expect(at({ last_health: null, approved_at: before(14) }).open).toEqual({}); // just approved
    expect(Object.keys(at({ last_health: report(60), ...refusedAt(3) }).open)).toEqual(['health_refused']);
  });
  it('a gateway that falls silent after a refusal was not accepted again: the refusal is not declared over', () => {
    const j = at({ last_health: report(60), ...refusedAt(20) });
    expect(Object.keys(j.open)).toEqual(['health_missing']); expect(j.unknown).toContain('health_refused');
  });
  it('without a present report nothing is said about the equipment and the queue: neither a problem nor "over"', () => {
    const j = at({ last_health: report(60, [{ equipment: DEV, ok: false }]) });
    expect(j.open.equipment_unreachable).toBeUndefined(); expect(j.unknown).toEqual(expect.arrayContaining(['equipment_unreachable', 'queue_backlog']));
  });
  it('out of contact says only that', () => {
    const j = at({ last_seen_at: before(30), last_health: report(30), ...refusedAt(29) });
    expect(Object.keys(j.open)).toEqual(['offline']); expect(j.unknown).toEqual(expect.arrayContaining(['health_refused', 'health_missing']));
  });

  it('in the worker: alerted once, not repeated, over once a report is accepted; the equipment signal survives the silence', async () => {
    const tick = async (min: number, health: Record<string, unknown> | 'refused' | 'none') => {
      h.advance(min * 60_000);
      await sys('UPDATE edge_gateways SET last_seen_at=$2 WHERE id=$1', [G, h.deps.now()]); await batch(4);
      if (health === 'refused') await sys(`UPDATE edge_gateways SET health_refused_at=$2, health_refused_reason='unsupported_protocol' WHERE id=$1`, [G, h.deps.now()]);
      else if (health !== 'none') await seen(health);
      await runEdgeMonitor(h.deps);
    };
    await tick(5, { polls: [{ equipment: DEV, ok: false }] });
    expect(await open()).toEqual(['equipment_unreachable']); sink.sent.length = 0;
    await tick(5, 'refused'); await tick(5, 'refused'); await tick(5, 'refused'); await tick(5, 'refused');
    expect(await open()).toEqual(['equipment_unreachable', 'health_refused']); expect(sent()).toEqual([`edge.health_refused.${G}`]);
    expect((await sys(`SELECT detail FROM edge_gateway_signals WHERE gateway_id=$1 AND signal='health_refused' AND resolved_at IS NULL`, [G]))[0].detail).toMatchObject({ reason: 'unsupported_protocol' });
    await tick(20, 'none'); await tick(5, 'none');
    expect(await open()).toEqual(['equipment_unreachable', 'health_missing', 'health_refused']); expect(sent().at(-1)).toBe(`edge.health_missing.${G}`);
    sink.sent.length = 0;
    await tick(5, {});
    expect(await open()).toEqual([]); expect(sent().sort()).toEqual([`edge.equipment_unreachable.${G}.resolved`, `edge.health_missing.${G}.resolved`, `edge.health_refused.${G}.resolved`]);
  });
  it('a gateway that never made contact is said to have never made it', async () => {
    const id = 'egw_monitor00002', user = await gateway(id);
    h.advance(61 * 60_000); await sys('UPDATE edge_gateways SET last_seen_at=$2 WHERE id=$1', [G, h.deps.now()]);
    await runEdgeMonitor(h.deps);
    expect(sink.sent.find((a) => a.key === `edge.offline.${id}`)?.summary).toBe(`Edge gateway ${id} has never been in contact`);
    await sys(`UPDATE edge_gateways SET status='revoked', revoked_by=$2, revoked_at=$3, revoke_reason='SYNTHETIC returned' WHERE id=$1`, [id, user, h.deps.now()]);
    await seen(); await batch(4); await runEdgeMonitor(h.deps); expect(await open(id)).toEqual([]);
  });
});

describe('who sees them', () => {
  beforeAll(async () => { h.advance(30 * 60_000); await runEdgeMonitor(h.deps); }); // out of contact again

  it('the owner sees its gateway\'s signals; another customer does not see the gateway at all', async () => {
    const d = await h.req('GET', `/v1/edge/gateways/${G}`, { as: U.energyMgr });
    expect(d.json.gateway.connectivity).toBe('offline');
    expect(d.json.signals[0]).toMatchObject({ signal: 'offline', resolvedAt: null });
    expect(d.json.signals.filter((x: any) => x.resolvedAt).length).toBeGreaterThan(0);
    expect((await h.req('GET', `/v1/edge/gateways/${G}`, { as: U.host })).status).toBe(404);
  });
  it('row-level security: another organisation reads nothing; the request role cannot write', async () => {
    const as = (tenant: string, sql: string) => h.deps.db.tx({ tenantIds: [tenant], userId: 'usr_x' }, (q) => q.query<any>(sql));
    expect((await as('ten_harbour', 'SELECT 1 FROM edge_gateway_signals')).rows.length).toBeGreaterThan(0);
    expect((await as('ten_coral', 'SELECT 1 FROM edge_gateway_signals')).rows).toHaveLength(0);
    await expect(as('ten_harbour', `UPDATE edge_gateway_signals SET resolved_at=now()`)).rejects.toThrow(/permission denied/);
    await expect(as('ten_harbour', `INSERT INTO edge_gateway_signals (gateway_id, tenant_id, energy_site_id, signal, opened_at, last_observed_at) VALUES ('${G}','ten_harbour','esite_harbour_cold','offline',now(),now())`)).rejects.toThrow(/permission denied/);
  });
  it('the platform health page counts them; revoking a gateway ends its signals', async () => {
    expect((await healthChecks(h.deps)).find((c) => c.name === 'edge.gateways')).toEqual({ name: 'edge.gateways', ok: true, detail: 'active 1 · with an open signal 1' });
    const user = (await sys('SELECT id FROM users LIMIT 1'))[0].id;
    await sys(`UPDATE edge_gateways SET status='revoked', revoked_by=$2, revoked_at=$3, revoke_reason='SYNTHETIC returned' WHERE id=$1`, [G, user, h.deps.now()]);
    await runEdgeMonitor(h.deps);
    expect(await open()).toEqual([]);
  });
});
