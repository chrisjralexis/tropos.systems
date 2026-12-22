// C.10.2: what a gateway may forget. A record of lost readings, or of a damaged queue, is cleared only by a receipt that
// names this gateway, this report and every incident in it. Synthetic data; loopback only.
import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Agent } from '../src/agent';
import { loadOrCreateIdentity, saveEnrolment } from '../src/identity';
import { Queue } from '../src/queue';
import type { Observation } from '@tropos/edge-protocol';

const T0 = Date.UTC(2026, 10, 20, 12, 0, 0), GATEWAY = 'egw_synthetic01';
const at = (i: number) => new Date(T0 + i * 1000).toISOString();
const o = (i: number): Observation => ({ equipment: 'edev_synthetic_inverter_0001', parameter: 'ac_active_power', value: i, unit: 'kW', observedAt: at(i), collectedAt: at(i), profile: 'synthetic.inverter@1', quality: 'good', raw: { register: 0, type: 'int32', scale: 0.001, raw: i } });
let cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const f of cleanup.reverse()) await f(); cleanup = []; });

type Reply = unknown | 'drop' | { status: number; body?: unknown };
/** What Tropos Core answers: this gateway, this report, every incident in it. `known` ids were stored by an earlier report. */
const receipt = (j: any, known: string[] = []) => {
  const dataLoss = j.dataLoss.map((l: any) => ({ id: l.id, state: known.includes(l.id) ? 'already_recorded' : 'recorded' }));
  return { received: true, configRevision: 1, dataLossRecorded: dataLoss.filter((l: any) => l.state === 'recorded').length,
    receipt: { gatewayId: GATEWAY, reportId: j.reportId, dataLoss, queueDamage: j.queueDamage ? { at: j.queueDamage.at, state: 'recorded' } : null } };
};
const change = (j: any, f: (r: any) => void) => { const r = receipt(j); f(r); return r; };
const DAMAGE = { at: at(0), recovered: 3, file: 'synthetic' };
/** A server that answers health reports as told, and a gateway with two incidents waiting to be acknowledged. */
async function gatewayWithTwoLosses(reply: (json: any, n: number) => Reply) {
  const reports: any[] = [];
  const srv = http.createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const json = JSON.parse(Buffer.concat(chunks).toString()); reports.push(json);
    const a = reply(json, reports.length);
    if (a === 'drop') { req.socket.destroy(); return; }
    const refused = a && typeof a === 'object' && 'status' in a ? (a as { status: number; body?: unknown }) : null;
    if (refused) { res.writeHead(refused.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(refused.body ?? null)); return; }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(typeof a === 'string' ? a : JSON.stringify(a));
  });
  await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
  cleanup.push(() => new Promise<void>((ok) => { srv.closeAllConnections(); srv.close(() => ok()); }));
  const dir = mkdtempSync(path.join(tmpdir(), 'edge-ack-'));
  loadOrCreateIdentity(dir); saveEnrolment(dir, GATEWAY, `http://127.0.0.1:${(srv.address() as AddressInfo).port}`);
  const start = () => { const a = new Agent(dir, { queueCap: 2 }); cleanup.push(() => { try { a.close(); } catch { /* the test closed it */ } }); return a; };
  const agent = start();
  agent.queue.push([o(1), o(2), o(3)]); agent.queue.push([o(4)]);
  expect(agent.queue.unreportedLoss()).toHaveLength(2);
  return { agent, reports, start, pending: (a = agent) => a.queue.unreportedLoss().map((l) => l.ref) };
}

describe('an answer that does not account for the report clears nothing', () => {
  const answers: [string, (j: any) => Reply][] = [
    ['a bare "received" (the reproduced defect)', () => ({ received: true })],
    ['the answer of a Tropos Core without receipts', (j) => ({ received: true, configRevision: 1, dataLossRecorded: j.dataLoss.length })],
    ['an empty object', () => ({})],
    ['a web page with status 200', () => '<!doctype html><title>Sign in to the network</title>'],
    ['a truncated receipt', (j) => JSON.stringify(receipt(j)).slice(0, -20)],
    ['"received" set to false', (j) => change(j, (r) => { r.received = false; })],
    ['a receipt for another gateway', (j) => change(j, (r) => { r.receipt.gatewayId = 'egw_synthetic02'; })],
    ['a receipt for another report', (j) => change(j, (r) => { r.receipt.reportId = 'another-synthetic-report-01'; })],
    ['one incident missing', (j) => change(j, (r) => { r.receipt.dataLoss.pop(); r.dataLossRecorded = 1; })],
    ['one incident named twice, the other missing', (j) => change(j, (r) => { r.receipt.dataLoss[1] = r.receipt.dataLoss[0]; })],
    ['an incident that was never sent', (j) => change(j, (r) => { r.receipt.dataLoss.push({ id: 'loss_foreign_0001', state: 'already_recorded' }); })],
    ['an incident that was not kept', (j) => change(j, (r) => { r.receipt.dataLoss[1].state = 'rejected'; r.dataLossRecorded = 1; })],
    ['a count that contradicts the list', (j) => change(j, (r) => { r.dataLossRecorded = 0; })],
    ['the damaged queue left out', (j) => change(j, (r) => { r.receipt.queueDamage = null; })],
    ['the damaged queue of another day', (j) => change(j, (r) => { r.receipt.queueDamage.at = at(-86_400); })],
  ];
  it.each(answers)('%s', async (_name, reply) => {
    const { agent, pending } = await gatewayWithTwoLosses(reply);
    agent.queue.setMeta('damage', JSON.stringify(DAMAGE));
    const before = pending();
    expect(await agent.health()).toBe(false);
    expect(pending()).toEqual(before);
    expect(agent.queue.damage()).toEqual(DAMAGE);
  });
});

describe('a receipt that accounts for the report', () => {
  it('clears the incidents it names and the damaged queue, once', async () => {
    const { agent, reports, pending } = await gatewayWithTwoLosses((j) => receipt(j));
    agent.queue.setMeta('damage', JSON.stringify(DAMAGE));
    expect(await agent.health()).toBe(true);
    expect(pending()).toEqual([]); expect(agent.queue.damage()).toBeNull();
    expect(await agent.health()).toBe(true);
    expect(reports.map((r) => [r.dataLoss.length, !!r.queueDamage])).toEqual([[2, true], [0, false]]);
    expect(reports[0].queueDamage).toEqual({ at: DAMAGE.at, recovered: 3 }); // how many readings were lost is never stated
  });
  it('an old receipt sent again for a newer report clears nothing', async () => {
    let first: unknown;
    const { agent, reports, pending } = await gatewayWithTwoLosses((j) => (first ??= receipt(j)));
    expect(await agent.health()).toBe(true);
    agent.queue.push([o(5)]);
    const waiting = pending(); expect(waiting).toHaveLength(1);
    expect(await agent.health()).toBe(false);
    expect(pending()).toEqual(waiting);
    expect(reports[1].reportId).not.toBe(reports[0].reportId);
  });
  it('an incident recorded while the report is on its way stays for the next report', async () => {
    let during: (() => void) | null = null;
    const { agent, reports, pending } = await gatewayWithTwoLosses((j) => { during?.(); during = null; return receipt(j); });
    during = () => { agent.queue.push([o(5)]); agent.queue.setMeta('damage', JSON.stringify(DAMAGE)); };
    expect(await agent.health()).toBe(true);
    const later = pending(); expect(later).toHaveLength(1);
    expect(reports[0].dataLoss.map((l: any) => l.id)).not.toContain(later[0]);
    expect(agent.queue.damage()).toEqual(DAMAGE);
    expect(await agent.health()).toBe(true);
    expect(pending()).toEqual([]); expect(agent.queue.damage()).toBeNull();
  });
  it('a lost response: the incidents survive a restart, are sent again with the same ids, and "already recorded" clears them', async () => {
    const known: string[] = [];
    const { agent, reports, start, pending } = await gatewayWithTwoLosses((j, n) => {
      const r = receipt(j, known); known.push(...j.dataLoss.map((l: any) => l.id));
      return n === 1 ? 'drop' : r;
    });
    const before = pending();
    expect(await agent.health()).toBe(false);
    expect(pending()).toEqual(before);
    agent.close();
    const again = start();
    expect(pending(again)).toEqual(before);
    expect(await again.health()).toBe(true);
    expect(pending(again)).toEqual([]);
    expect(reports[1].dataLoss).toEqual(reports[0].dataLoss);
  });
  it('more incidents than one report holds: the rest stay until their own report', async () => {
    const { agent, reports, pending } = await gatewayWithTwoLosses((j) => receipt(j));
    for (let i = 5; i < 106; i++) agent.queue.push([o(i)]);
    const total = () => pending().length;
    expect(total()).toBe(100);
    expect(await agent.health()).toBe(true); expect(total()).toBe(3);
    expect(await agent.health()).toBe(true); expect(total()).toBe(0);
    expect(new Set(reports.flatMap((r) => r.dataLoss.map((l: any) => l.id))).size).toBe(103);
  });
});

it('the queue forgets all the receipted incidents together, or none when it is interrupted', () => {
  const q = new Queue(path.join(mkdtempSync(path.join(tmpdir(), 'edge-ack-')), 'q.db'), 2);
  cleanup.push(() => q.close());
  q.push([o(1), o(2), o(3)]); q.push([o(4)]); q.setMeta('damage', JSON.stringify(DAMAGE));
  const refs = q.unreportedLoss().map((l) => l.ref), db = (q as unknown as { db: { exec(s: string): void } }).db;
  db.exec(`CREATE TRIGGER interrupted BEFORE DELETE ON meta WHEN old.k='damage' BEGIN SELECT RAISE(ABORT, 'synthetic interruption'); END`);
  expect(() => q.incidentsReported(refs, DAMAGE.at)).toThrow('synthetic interruption');
  expect(q.unreportedLoss().map((l) => l.ref)).toEqual(refs); expect(q.damage()).toEqual(DAMAGE);
  db.exec('DROP TRIGGER interrupted');
  q.incidentsReported(refs, at(99)); // another damage than the one still waiting
  expect(q.unreportedLoss()).toEqual([]); expect(q.damage()).toEqual(DAMAGE);
});

describe('the person at the gateway is told why a report was not accepted (B49)', () => {
  const refusal = (status: number, message?: string) => () => ({ status, body: message ? { error: { code: 'x', message } } : null });
  it.each<[string, (j: any) => Reply, RegExp]>([
    ['a Tropos Core without receipts', () => ({ received: true }), /^Tropos Core answered without a receipt\. It may be an older version: update Tropos Core before gateways$/],
    ['a receipt for another report', (j) => change(j, (r) => { r.receipt.reportId = 'another-synthetic-report-01'; }), /receipt was not usable: receipt names another gateway or report/],
    ['no connection', () => 'drop', /^Tropos Core could not be reached$/],
    ['a refused signature', refusal(401), /did not accept this gateway \(HTTP 401\): check its approval and its clock/],
    ['a reused incident', refusal(409, 'a data-loss id was already used for another incident'), /refused the report \(HTTP 409\): a data-loss id was already used for another incident$/],
    ['a server error', refusal(503, 'stack trace that says nothing here'), /^Tropos Core is busy or failing \(HTTP 503\)$/],
    ['a long message with control characters', refusal(400, `bad\u001b[31m\n${'x'.repeat(400)}`), /^Tropos Core refused the report \(HTTP 400\): bad \[31m x{1,160}$/],
  ])('%s', async (_name, reply, says) => {
    const { agent, pending } = await gatewayWithTwoLosses(reply);
    expect(await agent.health()).toBe(false);
    expect(agent.healthReason).toMatch(says); expect(pending()).toHaveLength(2); // and nothing is forgotten
  });
  it('says nothing once a report is accepted', async () => {
    const { agent } = await gatewayWithTwoLosses((j, n) => (n === 1 ? 'drop' : receipt(j)));
    await agent.health(); expect(agent.healthReason).not.toBeNull();
    expect(await agent.health()).toBe(true); expect(agent.healthReason).toBeNull();
  });
});
