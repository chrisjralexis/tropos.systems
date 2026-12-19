// Read-only Modbus TCP client (ADR-0010 §5). Only function codes 1–4 can be sent; every write code (5, 6, 15, 16, 22,
// 23) and anything else is refused before a byte leaves the gateway. There is no API to write a register or coil.
import net from 'node:net';
import { READ_FUNCTION_CODES, WRITE_FUNCTION_CODES } from '@tropos/edge-protocol';

export class WriteRefused extends Error {}
export function assertReadOnly(fc: number): asserts fc is 1 | 2 | 3 | 4 {
  if ((WRITE_FUNCTION_CODES as readonly number[]).includes(fc)) throw new WriteRefused(`Modbus function code ${fc} writes to equipment and is refused (Tropos Edge is read-only)`);
  if (!(READ_FUNCTION_CODES as readonly number[]).includes(fc)) throw new WriteRefused(`Modbus function code ${fc} is not a read function and is refused`);
}

/** Read `count` registers (FC 3 or 4). Resolves with 16-bit words; rejects on timeout, exception or malformed reply. */
export function readRegisters(o: { host: string; port: number; unitId: number; fc: 3 | 4; address: number; count: number; timeoutMs?: number }): Promise<number[]> {
  assertReadOnly(o.fc);
  if (!Number.isInteger(o.count) || o.count < 1 || o.count > 125) throw new RangeError('count must be 1–125');
  const tid = Math.floor(Math.random() * 0xffff);
  const req = Buffer.alloc(12);
  req.writeUInt16BE(tid, 0); req.writeUInt16BE(0, 2); req.writeUInt16BE(6, 4); req.writeUInt8(o.unitId, 6);
  req.writeUInt8(o.fc, 7); req.writeUInt16BE(o.address, 8); req.writeUInt16BE(o.count, 10);
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: o.host, port: o.port });
    let buf = Buffer.alloc(0);
    const done = (e: Error | null, words?: number[]) => { clearTimeout(timer); sock.destroy(); if (e) reject(e); else resolve(words!); };
    const timer = setTimeout(() => done(new Error('timeout')), o.timeoutMs ?? 3000);
    sock.on('connect', () => sock.write(req));
    sock.on('error', (e) => done(e));
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length < 9) return;
      const len = buf.readUInt16BE(4);
      if (buf.length < 6 + len) return;
      if (buf.readUInt16BE(0) !== tid) return done(new Error('transaction id mismatch'));
      const fc = buf.readUInt8(7);
      if (fc === (o.fc | 0x80)) return done(new Error(`Modbus exception ${buf.readUInt8(8)}`));
      if (fc !== o.fc) return done(new Error('unexpected function code in reply'));
      const n = buf.readUInt8(8);
      if (n !== o.count * 2) return done(new Error('unexpected byte count'));
      done(null, Array.from({ length: o.count }, (_, i) => buf.readUInt16BE(9 + i * 2)));
    });
  });
}
