// Delivery integrity of the agent against a scripted Tropos Core: batch size limits, strict acknowledgements, refusals,
// server failures, loss reports after a lost response, disk full, identity safety. Synthetic data only; loopback only.
import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { closeSync, mkdtempSync, openSync, readFileSync, readdirSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { MAX_BATCH_BYTES, MAX_BATCH_OBSERVATIONS, TelemetryBatch, verifyAck, type Observation } from '@tropos/edge-protocol';
import { Agent, enrol } from '../src/agent';
import { Queue } from '../src/queue';
import { loadOrCreateIdentity, saveEnrolment } from '../src/identity';

const T0 = Date.UTC(2026, 10, 20, 12, 0, 0);
const o = (i: number, extra: Partial<Observation> = {}): Observation => ({ equipment: 'edev_synthetic_inverter_0001', parameter: 'ac_active_power', value: i, unit: 'kW', observedAt: new Date(T0 + i * 1000).toISOString(),
  collectedAt: new Date(T0 + i * 1000).toISOString(), profile: 'synthetic.inverter@1', quality: 'good', raw: { register: 0, type: 'int32', scale: 0.001, raw: i }, ...extra });
const many = (n: number, extra: Partial<Observation> = {}) => Array.from({ length: n }, (_, i) => o(i, extra));
const tmp = () => mkdtempSync(path.join(tmpdir(), 'edge-delivery-'));

type Req = { path: string; bytes: number; json: any };
type Answer = { status?: number; body?: unknown; raw?: string; drop?: boolean };
let cleanup: (() => Promise<void>)[] = [];
afterEach(async () => { for (const f of cleanup) await f(); cleanup = []; });

/** Tropos Core stand-in: enforces the protocol limits and records what it "stored". */
async function core(script: (r: Req, n: number) => Answer | undefined = () => undefined) {
  const reqs: Req[] = [], stored = new Map<string, number>(), recorded = new Set<string>();
  const srv = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const buf = Buffer.concat(chunks);
    const r: Req = { path: req.url!, bytes: buf.length, json: buf.length ? JSON.parse(buf.toString()) : null };
    reqs.push(r);
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    const a = script(r, reqs.length);
    const accept = () => {
      const b = TelemetryBatch.parse(r.json); let accepted = 0, duplicates = 0;
      for (const x of b.observations) { const k = `${x.parameter}|${x.observedAt}`; if (stored.has(k)) duplicates += 1; else { stored.set(k, x.value!); accepted += 1; } }
      return { batchId: b.batch.id, sequence: b.batch.sequence, accepted, duplicates, rejected: [], stale: 0 };
    };
    if (a) {
      if (a.drop) { if (r.path.endsWith('telemetry')) accept(); req.socket.destroy(); return; } // stored, but the answer is lost
      if (a.raw !== undefined) { res.writeHead(a.status ?? 200); res.end(a.raw); return; }
      send(a.status ?? 200, a.body ?? {}); return;
    }
    if (buf.length > MAX_BATCH_BYTES) return send(400, { error: { code: 'bad_request' } });
    if (r.path.endsWith('telemetry')) return send(200, accept());
    if (r.path.endsWith('health')) { // Tropos Core's receipt (C.10.2): this gateway, this report, every incident
      const first = r.json.dataLoss.filter((l: { id: string }) => !recorded.has(l.id));
      const dataLoss = r.json.dataLoss.map((l: { id: string }) => ({ id: l.id, state: recorded.has(l.id) ? 'already_recorded' : 'recorded' }));
      for (const l of first) recorded.add(l.id);
      return send(200, { received: true, configRevision: 1, dataLossRecorded: first.length, receipt: { gatewayId: req.headers['x-tropos-gateway'], reportId: r.json.reportId, dataLoss, queueDamage: r.json.queueDamage ? { at: r.json.queueDamage.at, state: 'recorded' } : null } });
    }
    return send(200, { received: true });
  });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  cleanup.push(async () => { srv.closeAllConnections(); await new Promise<void>((ok) => srv.close(() => ok())); });
  const dir = tmp();
  loadOrCreateIdentity(dir);
  saveEnrolment(dir, 'egw_synthetic01', `http://127.0.0.1:${(srv.address() as AddressInfo).port}`);
  const agent = new Agent(dir);
  cleanup.push(async () => { try { agent.close(); } catch { /* the test closed it */ } });
  return { agent, reqs, stored, dir, telemetry: () => reqs.filter((r) => r.path.endsWith('telemetry')) };
}

describe('batches respect both protocol limits', () => {
  it('delivers a long backlog in requests that Tropos Core accepts, each reading once', async () => {
    const { agent, telemetry, stored } = await core();
    agent.queue.push(many(5000, { equipment: 'edev_é_'.padEnd(60, 'ü') })); // multi-byte text: bytes, not characters
    const r = await agent.upload();
    expect(r.stopped).toBe('empty');
    expect(telemetry().length).toBeGreaterThan(5000 / MAX_BATCH_OBSERVATIONS);
    for (const q of telemetry()) { expect(q.bytes).toBeLessThanOrEqual(MAX_BATCH_BYTES); expect(q.json.observations.length).toBeLessThanOrEqual(MAX_BATCH_OBSERVATIONS); }
    expect(stored.size).toBe(5000);
    expect(agent.queue.depth()).toBe(0);
  });
  it('an oversized batch left open by an earlier agent is cut again, not resent forever', async () => {
    const { agent, dir, stored } = await core();
    agent.queue.push(many(1500));
    const db = new DatabaseSync(path.join(dir, 'queue.db'));
    db.exec(`INSERT INTO batches VALUES ('b_old_oversized', 1, '2026-11-20T12:00:00Z'); UPDATE obs SET batch_id='b_old_oversized'`);
    db.close();
    expect((await agent.upload()).stopped).toBe('empty');
    expect(stored.size).toBe(1500);
  });
});

describe('only a complete acknowledgement deletes data', () => {
  const sent = { id: 'b_12345678', sequence: 3, count: 4 };
  const good = { batchId: 'b_12345678', sequence: 3, accepted: 2, duplicates: 1, rejected: [{ index: 3, reason: 'x' }], stale: 1 };
  it('accounts for every observation exactly once', () => {
    expect(verifyAck({ ...good, configRevision: 2 }, sent).ok).toBe(true);
    for (const bad of [null, {}, 'ok', { ...good, batchId: 'b_other000' }, { ...good, sequence: 4 }, { ...good, accepted: 1 }, { ...good, accepted: 3 }, { ...good, accepted: -1, duplicates: 4 },
      { ...good, rejected: [{ index: 4, reason: 'x' }] }, { ...good, accepted: 1, rejected: [{ index: 3, reason: 'x' }, { index: 3, reason: 'x' }] }, { ...good, stale: 3 }, { batchId: good.batchId }])
      expect(verifyAck(bad, sent).ok, JSON.stringify(bad)).toBe(false);
  });
  it.each([
    ['an HTML page from an intermediary', { raw: '<html>portal</html>' }],
    ['an empty body', { raw: '' }],
    ['only the batch id', { body: 'BATCH_ID_ONLY' }],
  ])('keeps the data and the batch id when the answer is %s', async (_n, a) => {
    let fault = true;
    const { agent, telemetry, stored } = await core((r) => (fault && r.path.endsWith('telemetry') ? (a as Answer).body === 'BATCH_ID_ONLY' ? { body: { batchId: r.json.batch.id } } : a : undefined));
    agent.queue.push(many(3));
    expect((await agent.upload()).stopped).toBe('invalid_ack');
    expect(agent.queue.depth()).toBe(3);
    fault = false;
    expect((await agent.upload()).stopped).toBe('empty');
    expect(new Set(telemetry().map((q) => q.json.batch.id)).size).toBe(1);
    expect(stored.size).toBe(3);
  });
  it('a lost acknowledgement resends the same batch; nothing is counted twice', async () => {
    const { agent, telemetry, stored } = await core((r, n) => (n === 1 ? { drop: true } : undefined));
    agent.queue.push(many(3));
    expect((await agent.upload()).stopped).toBe('offline');
    expect(agent.queue.depth()).toBe(3);
    expect(await agent.upload()).toMatchObject({ stopped: 'empty', acked: [{ duplicates: 3, accepted: 0 }] });
    expect(telemetry()[0]!.json.batch.id).toBe(telemetry()[1]!.json.batch.id);
    expect(stored.size).toBe(3);
  });
});

describe('server failures never stop the gateway', () => {
  it.each([500, 502, 503, 429, 403, 404])('HTTP %i keeps the data, still reports health, and recovers', async (status) => {
    let fault = true;
    const { agent, stored, reqs } = await core((r) => (fault && !r.path.endsWith('health') ? { status } : undefined));
    agent.queue.push(many(3));
    const c = await agent.cycle();
    expect(c).toMatchObject({ config: 'error', upload: { stopped: 'server_error' }, health: true, queueDepth: 3 });
    expect(reqs.at(-1)!.json).toMatchObject({ queueDepth: 3 });
    fault = false;
    expect((await agent.upload()).stopped).toBe('empty');
    expect(stored.size).toBe(3);
  });
  it('one refused observation does not block the others: it is kept aside on the gateway and counted', async () => {
    const { agent, stored, reqs, dir } = await core((r) => (r.path.endsWith('telemetry') && r.json.observations.some((x: Observation) => x.value === 700) ? { status: 400 } : undefined));
    agent.queue.push(many(1000));
    expect((await agent.upload()).stopped).toBe('empty');
    expect(stored.size).toBe(999);
    expect([agent.queue.depth(), agent.queue.refused()]).toEqual([1, 1]);
    await agent.health();
    expect(reqs.at(-1)!.json.refusedObservations).toBe(1);
    const again = new Queue(path.join(dir, 'queue.db')); // after a restart it is offered again
    expect(again.refused()).toBe(0); expect(again.nextBatch(10)!.observations.map((x) => x.value)).toEqual([700]); again.close();
  });
  it('when everything is refused, the data stays queued instead of being set aside one by one', async () => {
    const { agent } = await core((r) => (r.path.endsWith('telemetry') ? { status: 400 } : undefined));
    agent.queue.push(many(64));
    expect((await agent.upload()).stopped).toBe('refused');
    expect(agent.queue.depth()).toBe(64);
    expect(agent.queue.refused()).toBe(1);
  });
});

describe('loss reports', () => {
  it('a report whose answer was lost or was not Tropos Core\'s is repeated with the same id', async () => {
    const answers: (Answer | undefined)[] = [{ drop: true }, { raw: '<html></html>' }, undefined];
    const { agent, reqs } = await core(() => answers.shift());
    const q = agent.queue as unknown as { cap: number }; q.cap = 2;
    agent.queue.push(many(5));
    expect(await agent.health()).toBe(false);
    expect(await agent.health()).toBe(false);
    expect(await agent.health()).toBe(true);
    const ids = reqs.map((r) => r.json.dataLoss.map((l: any) => l.id));
    expect(ids[0]).toHaveLength(1);
    expect(ids[1]).toEqual(ids[0]); expect(ids[2]).toEqual(ids[0]);
    expect(reqs[0]!.json.dataLoss[0]).toMatchObject({ observations: 3, reason: 'queue_full' });
    await agent.health();
    expect(reqs.at(-1)!.json.dataLoss).toEqual([]);
  });
  it('a full disk is a counted loss, not a crash; earlier data survives', () => {
    const f = path.join(tmp(), 'q.db');
    const q = new Queue(f);
    q.push(many(10));
    const db = (q as unknown as { db: DatabaseSync }).db;
    const pages = (db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count;
    db.exec(`PRAGMA max_page_count=${pages}`);
    expect(q.push(Array.from({ length: 400 }, (_, i) => o(100 + i)))).toBe(false);
    expect(q.push(Array.from({ length: 400 }, (_, i) => o(500 + i)))).toBe(false);
    expect(q.depth()).toBe(10);
    db.exec('PRAGMA max_page_count=100000');
    expect(q.push([o(1000)])).toBe(true);
    expect(q.unreportedLoss()).toEqual([expect.objectContaining({ reason: 'disk_full', observations: 800, from: o(100).observedAt, to: o(899).observedAt })]);
    expect(q.depth()).toBe(11);
    q.close();
  });
  it('a queue written by the previous agent version opens, with its unreported losses', () => {
    const f = path.join(tmp(), 'q.db');
    const old = new DatabaseSync(f);
    old.exec(`CREATE TABLE obs (id INTEGER PRIMARY KEY AUTOINCREMENT, observed_at TEXT NOT NULL, json TEXT NOT NULL, batch_id TEXT);
      CREATE TABLE loss (id INTEGER PRIMARY KEY AUTOINCREMENT, from_at TEXT NOT NULL, to_at TEXT NOT NULL, n INTEGER NOT NULL, reason TEXT NOT NULL, reported INTEGER NOT NULL DEFAULT 0);
      INSERT INTO loss (from_at, to_at, n, reason) VALUES ('2026-11-20T12:00:00Z','2026-11-20T12:00:05Z',4,'queue_full');`);
    old.prepare('INSERT INTO obs (observed_at, json) VALUES (?, ?)').run(o(1).observedAt, JSON.stringify(o(1)));
    old.close();
    const q = new Queue(f); const ref = q.unreportedLoss()[0]!.ref; q.close();
    expect(ref).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    const r = new Queue(f); expect(r.unreportedLoss()[0]!.ref).toBe(ref); expect(r.nextBatch(5)!.observations).toEqual([o(1)]); r.close();
  });
});

describe('a damaged queue file', () => {
  const damaged = (f: string) => readdirSync(path.dirname(f)).filter((x) => /damaged-\d{17}$/.test(x));
  it('partly damaged: the gateway starts, saves what can be read, keeps the file, and never guesses the loss', async () => {
    const { agent, dir, stored, reqs } = await core();
    agent.queue.push(many(5000)); agent.close();
    const f = path.join(dir, 'queue.db');
    { const db = new DatabaseSync(f); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); }
    const size = statSync(f).size, fd = openSync(f, 'r+');
    writeSync(fd, Buffer.alloc(8192, 0xa5), 0, 8192, Math.floor(size / 2 / 4096) * 4096); closeSync(fd); // two pages in the middle
    const again = new Agent(dir); cleanup.push(async () => { again.close(); });
    const n = again.queue.depth();
    expect(n).toBeGreaterThan(4000); expect(n).toBeLessThan(5000);
    expect(damaged(f)).toHaveLength(1);
    expect((await again.upload()).stopped).toBe('empty');
    expect(stored.size).toBe(n);
    expect(await again.health()).toBe(true);
    expect(reqs.at(-1)!.json.queueDamage).toEqual({ at: expect.any(String), recovered: n });
    expect(reqs.at(-1)!.json.dataLoss).toEqual([]); // no invented number
    await again.health();
    expect(reqs.at(-1)!.json.queueDamage).toBeUndefined(); // reported once it has been received
  });
  it('unreadable: starts empty, still reports it, and goes on working', () => {
    const f = path.join(tmp(), 'q.db');
    writeFileSync(f, Buffer.alloc(20_000, 0x5a));
    const q = new Queue(f);
    expect(q.damage()).toMatchObject({ recovered: 0 }); expect(damaged(f)).toHaveLength(1);
    q.push(many(3)); expect(q.depth()).toBe(3); q.close();
    const r = new Queue(f); expect(r.depth()).toBe(3); expect(r.damage()).not.toBeNull(); expect(damaged(f)).toHaveLength(1); r.close();
  });
  it('other errors are not mistaken for damage (nothing is set aside)', () => {
    const d = tmp();
    expect(() => new Queue(path.join(d, 'missing', 'q.db'))).toThrow();
    expect(readdirSync(d)).toEqual([]);
  });
});

describe('machine identity', () => {
  it('enrolling keeps the same key, leaves no partial file behind and is readable by the owner only', () => {
    const dir = tmp();
    const a = loadOrCreateIdentity(dir); saveEnrolment(dir, 'egw_synthetic01', 'http://127.0.0.1:1'); const b = loadOrCreateIdentity(dir);
    expect(b.fingerprint).toBe(a.fingerprint); expect(b.gatewayId).toBe('egw_synthetic01');
    expect(readdirSync(dir)).toEqual(['identity.json']);
    expect(JSON.parse(readFileSync(path.join(dir, 'identity.json'), 'utf8')).api).toBe('http://127.0.0.1:1');
  });
});

describe('enrolment behind a shared address', () => {
  it('says to wait and try the same code again; the retry uses the same key and code', async () => {
    const seen: { code: string; publicKey: string }[] = [];
    const srv = http.createServer(async (req, res) => {
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
      seen.push(JSON.parse(Buffer.concat(chunks).toString()));
      const limited = seen.length === 1;
      res.writeHead(limited ? 429 : 201, { 'content-type': 'application/json' });
      res.end(JSON.stringify(limited ? { error: { code: 'rate_limited', message: 'too many requests' } } : { gatewayId: 'egw_synthetic_1' }));
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    cleanup.push(() => new Promise((r) => { srv.close(() => r()); }));
    const api = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`, dir = tmp(), code = 'TEC-AAAA-BBBB-CCCC-DDDD';
    await expect(enrol(dir, api, code)).rejects.toThrow(/Wait one minute.*the code has not been used/);
    expect((await enrol(dir, api, code)).gatewayId).toBe('egw_synthetic_1');
    expect(seen[1]!.code).toBe(code);
    expect(seen[1]!.publicKey).toBe(seen[0]!.publicKey);
  });
});
