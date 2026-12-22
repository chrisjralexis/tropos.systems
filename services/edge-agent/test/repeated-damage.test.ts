// B50: the gateway's queue file is damaged again before Tropos Core has acknowledged the first damage. Both incidents
// stay distinct, survive a restart, are reported with an unknown number of lost readings, and are forgotten one by one,
// each only after its own receipt. Synthetic data; loopback only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import { closeSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Observation } from '@tropos/edge-protocol';
import { Agent } from '../src/agent';
import { loadOrCreateIdentity, saveEnrolment } from '../src/identity';
import { Queue } from '../src/queue';

const T0 = Date.UTC(2026, 10, 20, 12, 0, 0), GATEWAY = 'egw_synthetic01';
const o = (i: number): Observation => { const t = new Date(T0 + i * 1000).toISOString(); return { equipment: 'edev_synthetic_inverter_0001', parameter: 'ac_active_power', value: i, unit: 'kW', observedAt: t, collectedAt: t, profile: 'synthetic.inverter@1', quality: 'good', raw: { register: 0, type: 'int32', scale: 0.001, raw: i } }; };
const many = (n: number, from = 0) => Array.from({ length: n }, (_, i) => o(from + i));
let cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const f of cleanup.reverse()) await f(); cleanup = []; });

/** A gateway and a Tropos Core that keeps incidents like the real one: once for each gateway and moment. */
async function lab() {
  const reports: any[] = [], kept: { at: string; recovered: number }[] = [];
  let answer: 'receipt' | 'drop' | 'refuse' | 'other-damage' = 'receipt';
  const srv = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    if (req.method === 'GET') { req.socket.destroy(); return; } // the configuration cannot be fetched: an outage
    const j = JSON.parse(Buffer.concat(chunks).toString()), d = j.queueDamage as { at: string; recovered: number } | undefined;
    reports.push(j);
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (answer === 'refuse') { send(400, { error: { code: 'bad_request', message: 'invalid health report' } }); return; }
    const known = !!d && kept.some((k) => k.at === d.at);
    if (d && !known) kept.push(d);
    if (answer === 'drop') { req.socket.destroy(); return; } // stored, and the answer is lost
    const at = answer === 'other-damage' ? new Date(T0).toISOString() : d?.at;
    send(200, { received: true, dataLossRecorded: j.dataLoss.length, receipt: { gatewayId: GATEWAY, reportId: j.reportId, dataLoss: j.dataLoss.map((l: any) => ({ id: l.id, state: 'recorded' })), queueDamage: d ? { at, state: known ? 'already_recorded' : 'recorded' } : null } });
  });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  cleanup.push(() => new Promise<void>((ok) => { srv.closeAllConnections(); srv.close(() => ok()); }));
  const dir = mkdtempSync(path.join(tmpdir(), 'edge-b50-')), file = path.join(dir, 'queue.db');
  loadOrCreateIdentity(dir); saveEnrolment(dir, GATEWAY, `http://127.0.0.1:${(srv.address() as AddressInfo).port}`);
  const start = () => { const a = new Agent(dir); cleanup.push(() => { try { a.close(); } catch { /* the test closed it */ } }); return a; };
  const setAside = () => readdirSync(dir).filter((x) => /damaged-\d+$/.test(x)).sort();
  /** Two pages in the middle of the file are overwritten: some readings can still be read. */
  const damagePartly = () => {
    const db = new DatabaseSync(file); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close();
    const size = statSync(file).size, fd = openSync(file, 'r+'); writeSync(fd, Buffer.alloc(8192, 0xa5), 0, 8192, Math.floor(size / 2 / 4096) * 4096); closeSync(fd);
  };
  /** Nothing in the file can be read any more. */
  const destroy = () => { for (const x of ['-wal', '-shm']) rmSync(file + x, { force: true }); writeFileSync(file, Buffer.alloc(20_000, 0x5a)); };
  return { dir, file, start, reports, kept, setAside, damagePartly, destroy, answerWith: (a: typeof answer) => { answer = a; } };
}

describe('a queue that is damaged again before the first damage was acknowledged', () => {
  it.each<['partly' | 'entirely', string]>([['partly', 'some of the second file can be read'], ['entirely', 'nothing in the second file can be read']])('second damage %s: both incidents are reported, each once (%s)', async (second) => {
    const L = await lab();
    let a = L.start(); a.queue.push(many(5000)); a.close();
    L.damagePartly();
    L.answerWith('refuse');                              // Tropos Core cannot take the first report
    a = L.start(); const saved = a.queue.depth(); expect(await a.health()).toBe(false); a.close();
    if (second === 'partly') L.damagePartly(); else L.destroy();
    a = L.start(); a.close(); a = L.start();             // and the gateway restarts once more
    L.answerWith('receipt');
    for (let i = 0; i < 3; i++) expect(await a.health()).toBe(true);
    expect(L.kept).toHaveLength(2);
    expect(new Set(L.kept.map((k) => k.at)).size).toBe(2);
    expect(L.kept[0]!.recovered).toBe(saved);            // the first incident, unchanged
    expect(L.reports.at(-1)!.queueDamage).toBeUndefined(); // nothing is left to report
    expect(L.setAside()).toHaveLength(2);                // and both files are still there to be looked at
    expect(JSON.stringify(L.reports)).not.toMatch(/"lost"/); // how many were lost is unknown, and nothing pretends to know
  });

  it('two damages within one second keep two files and two incidents', async () => {
    const L = await lab();
    for (let i = 0; i < 3; i++) { L.start().close(); L.destroy(); }
    const a = L.start();
    for (let i = 0; i < 4; i++) await a.health();
    expect(L.setAside()).toHaveLength(3); expect(L.kept).toHaveLength(3);
  });

  it('an answer that is lost, refused or about another damage forgets neither; the repeated report is recorded once', async () => {
    const L = await lab();
    L.start().close(); L.destroy(); L.start().close(); L.destroy();
    const a = L.start(), two = a.queue.damages(); expect(two).toHaveLength(2);
    for (const bad of ['refuse', 'other-damage', 'drop'] as const) { L.answerWith(bad); expect(await a.health()).toBe(false); expect(a.queue.damages()).toEqual(two); }
    a.close(); const again = L.start(); expect(again.queue.damages()).toEqual(two);
    L.answerWith('receipt');
    expect(await again.health()).toBe(true); expect(again.queue.damages()).toEqual([two[1]]); // only the one that was named
    expect(await again.health()).toBe(true); expect(again.queue.damages()).toEqual([]);
    expect(L.kept.map((k) => k.at)).toEqual(two.map((d) => d.at));
    expect(readdirSync(L.dir).filter((x) => x.endsWith('.json')).sort()).toEqual(['identity.json']); // nothing waits, no list
  });
});

describe('a power cut while a damaged file is being set aside', () => {
  const listOf = (file: string) => `${file}.damage.json`;
  const begun = (file: string) => { const l = JSON.parse(readFileSync(listOf(file), 'utf8')); l[0].recovered = null; writeFileSync(listOf(file), JSON.stringify(l)); return l[0] as { at: string; file: string }; };

  it('before the file was moved: one damage, one incident', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(2000)); a.close(); L.damagePartly();
    const b = L.start(), first = b.queue.damage()!; b.close();
    const i = begun(L.file); renameSync(i.file, L.file); // back to the moment after the incident was written down
    const c = L.start();
    expect(c.queue.damages()).toEqual([first]); expect(c.queue.depth()).toBe(first.recovered); expect(L.setAside()).toHaveLength(1);
  });
  it('after the file was moved: the readings are still saved, and the incident is still reported', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(2000)); a.close(); L.damagePartly();
    const b = L.start(), first = b.queue.damage()!; b.close();
    begun(L.file); for (const x of ['', '-wal', '-shm']) rmSync(L.file + x, { force: true }); // the new queue was never created
    const c = L.start();
    expect(first.recovered).toBeGreaterThan(1000); expect(c.queue.damages()).toEqual([first]); expect(c.queue.depth()).toBe(first.recovered);
  });
  it('after the readings were saved: they are not saved a second time', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(2000)); a.close(); L.damagePartly();
    const b = L.start(), first = b.queue.damage()!; b.queue.push(many(3, 9000)); b.close();
    begun(L.file);
    const c = L.start();
    expect(c.queue.damages()).toEqual([first]); expect(c.queue.depth()).toBe(first.recovered + 3);
  });
  it('written down, and then the file turns out to be readable: nothing was damaged and nothing is reported', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(5)); a.close();
    writeFileSync(listOf(L.file), JSON.stringify([{ at: new Date(T0).toISOString(), recovered: null, file: `${L.file}.damaged-20261120120000000` }]));
    const b = L.start(); expect(b.queue.damages()).toEqual([]); expect(b.queue.depth()).toBe(5);
    await b.health(); expect(L.kept).toEqual([]);
  });
});

describe('what stays true around a damage', () => {
  it('a list that cannot be read is itself reported as an unknown loss, and is kept', async () => {
    const L = await lab();
    L.start().close(); L.destroy(); L.start().close();
    writeFileSync(`${L.file}.damage.json`, '[{"at":"2026-');
    const a = L.start();
    expect(a.queue.damages()).toEqual([{ at: expect.any(String), recovered: 0, file: expect.stringMatching(/damaged-\d{17}$/) }]);
    expect(L.setAside()).toHaveLength(2); a.close();
    const b = L.start(); expect(b.queue.damages()).toHaveLength(1); // written down at once: the same after a restart
    expect(await b.health()).toBe(true); expect(b.queue.damages()).toEqual([]); expect(L.kept).toHaveLength(1);
  });
  it('no room to save the old readings: acquisition goes on, the damage is reported and the file stays', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(2000)); a.close(); L.damagePartly();
    const full = vi.spyOn(Queue.prototype as any, 'store').mockImplementationOnce(() => { throw Object.assign(new Error('database or disk is full'), { errcode: 13 }); });
    cleanup.push(() => full.mockRestore());
    const b = L.start();
    expect(b.queue.damages()).toMatchObject([{ recovered: 0 }]); expect(L.setAside()).toHaveLength(1);
    b.queue.push(many(4)); expect(b.queue.depth()).toBe(4);
  });
  it('the last configuration is kept, so that polling goes on when the damage happens during an outage', async () => {
    const L = await lab();
    const a = L.start(), config = JSON.stringify({ protocol: 1, gatewayId: GATEWAY, configRevision: 7, pollSeconds: 60, mappings: [], profiles: {} });
    a.queue.setMeta('config', config); a.queue.push(many(5000)); a.close(); L.damagePartly();
    const b = L.start(); expect(b.queue.meta('config')).toBe(config);
    expect(await b.pullConfig()).toBe('offline'); expect(b.config).toMatchObject({ configRevision: 7 });
  });
  it('a damage that an earlier agent noted inside the queue is still reported', async () => {
    const L = await lab(), D = { at: new Date(T0).toISOString(), recovered: 3, file: 'synthetic' };
    const a = L.start(); a.queue.setMeta('damage', JSON.stringify(D)); a.close();
    const b = L.start(); expect(b.queue.damages()).toEqual([D]); expect(b.queue.meta('damage')).toBeNull(); b.close();
    const c = L.start(); expect(c.queue.damages()).toEqual([D]);
    expect(await c.health()).toBe(true); expect(L.kept).toEqual([{ at: D.at, recovered: 3 }]);
  });
  it('unreported losses and the queue limit are what they were', async () => {
    const L = await lab();
    const a = L.start(); a.queue.push(many(3000)); a.close();
    const q = new Queue(L.file, 2500); q.push(many(1, 5000)); const lost = q.unreportedLoss(); expect(lost).toHaveLength(1); q.close();
    L.damagePartly();
    const r = new Queue(L.file, 1000); cleanup.push(() => r.close());
    expect(r.depth()).toBe(1000); expect(r.unreportedLoss().map((l) => l.ref)).toContain(lost[0]!.ref);
    expect(r.unreportedLoss().filter((l) => l.reason === 'queue_full').length).toBe(2); // the earlier one, and what did not fit into the smaller limit
    expect(r.nextBatch(10)!.sequence).toBeGreaterThan(0);
  });
});
