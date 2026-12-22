import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import net from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeRegisters, WRITE_FUNCTION_CODES, type Observation } from '@tropos/edge-protocol';
import { assertReadOnly, readRegisters, WriteRefused } from '../src/modbus';
import { startSimulator, tick } from '../src/simulator';
import { Queue } from '../src/queue';

let sim: Awaited<ReturnType<typeof startSimulator>>;
beforeAll(async () => { sim = await startSimulator(0); });
afterAll(async () => { await sim.close(); });

describe('read-only Modbus', () => {
  it('refuses every write function code before anything is sent', () => {
    for (const fc of WRITE_FUNCTION_CODES) expect(() => assertReadOnly(fc)).toThrow(WriteRefused);
    for (const fc of [0, 7, 8, 17, 43, 90]) expect(() => assertReadOnly(fc)).toThrow(WriteRefused);
    expect(() => readRegisters({ host: '127.0.0.1', port: sim.port, unitId: 1, fc: 6 as unknown as 3, address: 0, count: 1 })).toThrow(WriteRefused);
    expect(sim.state.writesAttempted).toBe(0);
  });
  it('reads and decodes the synthetic inverter; counter grows with time; errors are reported, not zero', async () => {
    const p = await readRegisters({ host: '127.0.0.1', port: sim.port, unitId: 1, fc: 3, address: 0, count: 2 });
    expect(decodeRegisters(p, { type: 'int32', scale: 0.001, wordOrder: 'big', invalidRaw: [] }).value).toBe(41.2);
    const e0 = decodeRegisters(await readRegisters({ host: '127.0.0.1', port: sim.port, unitId: 1, fc: 3, address: 2, count: 2 }), { type: 'uint32', scale: 0.1, wordOrder: 'big', invalidRaw: [] }).value!;
    tick(sim.state, 3600);
    const e1 = decodeRegisters(await readRegisters({ host: '127.0.0.1', port: sim.port, unitId: 1, fc: 3, address: 2, count: 2 }), { type: 'uint32', scale: 0.1, wordOrder: 'big', invalidRaw: [] }).value!;
    expect(Math.round((e1 - e0) * 10) / 10).toBe(41.2);
    sim.state.failNext = 1;
    await expect(readRegisters({ host: '127.0.0.1', port: sim.port, unitId: 1, fc: 3, address: 0, count: 2 })).rejects.toThrow(/exception 4/);
    await expect(readRegisters({ host: '127.0.0.1', port: 1, unitId: 1, fc: 3, address: 0, count: 1, timeoutMs: 500 })).rejects.toThrow();
  });
  it('the simulator refuses a raw write frame from any client and counts it', async () => {
    const frame = Buffer.from([0, 1, 0, 0, 0, 6, 1, 6, 0, 0, 0, 1]); // FC 6 write single register
    const reply = await new Promise<Buffer>((ok) => { const s = net.createConnection({ host: '127.0.0.1', port: sim.port }, () => s.write(frame)); s.on('data', (d) => { s.destroy(); ok(d); }); });
    expect(reply.readUInt8(7)).toBe(0x86);
    expect(reply.readUInt8(8)).toBe(1);
    expect(sim.state.writesAttempted).toBe(1);
  });
});

describe('local queue', () => {
  const o = (i: number): Observation => ({ equipment: 'd', parameter: 'ac_active_power', value: i, unit: 'kW', observedAt: new Date(Date.UTC(2026, 10, 20, 12, 0, i)).toISOString(),
    collectedAt: new Date().toISOString(), profile: 'synthetic.inverter@1', quality: 'good' });
  it('a batch keeps its id until acknowledged, then its rows are deleted', () => {
    const q = new Queue(path.join(mkdtempSync(path.join(tmpdir(), 'edgeq-')), 'q.db'));
    q.push([o(1), o(2), o(3)]);
    const b1 = q.nextBatch(2)!;
    expect(b1.observations.map((x) => x.value)).toEqual([1, 2]);
    expect(q.nextBatch(2)!.id).toBe(b1.id); // resent as the same batch after a lost acknowledgement
    q.acknowledge(b1.id);
    const b2 = q.nextBatch(2)!;
    expect(b2.id).not.toBe(b1.id);
    expect(b2.sequence).toBe(b1.sequence + 1);
    expect(b2.observations.map((x) => x.value)).toEqual([3]);
    q.acknowledge(b2.id);
    expect(q.depth()).toBe(0);
    expect(q.nextBatch(2)).toBeNull();
    q.close();
  });
  it('when full, evicts the oldest unsent observations and records the loss; batches in flight are kept', () => {
    const q = new Queue(path.join(mkdtempSync(path.join(tmpdir(), 'edgeq-')), 'q.db'), 5);
    q.push([o(1), o(2)]);
    const inflight = q.nextBatch(2)!;
    q.push([o(3), o(4), o(5), o(6), o(7)]);
    expect(q.depth()).toBe(5);
    const loss = q.unreportedLoss();
    expect(loss).toEqual([expect.objectContaining({ observations: 2, reason: 'queue_full', from: o(3).observedAt, to: o(4).observedAt })]);
    expect(q.nextBatch(10)!.id).toBe(inflight.id);
    q.incidentsReported(loss.map((l) => l.ref), null);
    expect(q.unreportedLoss()).toEqual([]);
    q.close();
  });
  it('survives a restart: queued data and the open batch are still there', () => {
    const f = path.join(mkdtempSync(path.join(tmpdir(), 'edgeq-')), 'q.db');
    const q = new Queue(f); q.push([o(1), o(2)]); const b = q.nextBatch(10)!; q.close();
    const r = new Queue(f); expect(r.nextBatch(10)!.id).toBe(b.id); expect(r.depth()).toBe(2); r.close();
  });
});
