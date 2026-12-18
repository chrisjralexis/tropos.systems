// Synthetic Modbus TCP inverter for laboratory tests. It is NOT a model of any real product: its register map is the
// `synthetic.inverter@1` profile (migration 0080). It answers read requests only; any other function code receives
// Modbus exception 01 (illegal function) and is counted, so tests can prove that nothing tried to write.
import net from 'node:net';

export type SimState = { powerW: number; energyTenthKwh: number; tempDeci: number; status: number; writesAttempted: number; reads: number; failNext: number };
export function startSimulator(port: number, opts: { host?: string; startEnergyKwh?: number } = {}): Promise<{ server: net.Server; state: SimState; port: number; close(): Promise<void> }> {
  const state: SimState = { powerW: 41_200, energyTenthKwh: Math.round((opts.startEnergyKwh ?? 1000) * 10), tempDeci: 412, status: 1, writesAttempted: 0, reads: 0, failNext: 0 };
  const regs = () => {
    const w = new Array<number>(6).fill(0);
    w[0] = (state.powerW >>> 16) & 0xffff; w[1] = state.powerW & 0xffff;
    w[2] = (state.energyTenthKwh >>> 16) & 0xffff; w[3] = state.energyTenthKwh & 0xffff;
    w[4] = state.tempDeci & 0xffff; w[5] = state.status;
    return w;
  };
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    sock.on('error', () => {});
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8 && buf.length >= 6 + buf.readUInt16BE(4)) {
        const len = buf.readUInt16BE(4), frame = buf.subarray(0, 6 + len); buf = buf.subarray(6 + len);
        const tid = frame.readUInt16BE(0), unit = frame.readUInt8(6), fc = frame.readUInt8(7);
        const reply = (pdu: Buffer) => { const h = Buffer.alloc(7); h.writeUInt16BE(tid, 0); h.writeUInt16BE(0, 2); h.writeUInt16BE(pdu.length + 1, 4); h.writeUInt8(unit, 6); sock.write(Buffer.concat([h, pdu])); };
        if (fc !== 3 && fc !== 4) { state.writesAttempted += 1; reply(Buffer.from([fc | 0x80, 0x01])); continue; }
        if (state.failNext > 0) { state.failNext -= 1; reply(Buffer.from([fc | 0x80, 0x04])); continue; }
        const addr = frame.readUInt16BE(8), count = frame.readUInt16BE(10), w = regs();
        if (addr + count > w.length) { reply(Buffer.from([fc | 0x80, 0x02])); continue; }
        state.reads += 1;
        const pdu = Buffer.alloc(2 + count * 2); pdu.writeUInt8(fc, 0); pdu.writeUInt8(count * 2, 1);
        for (let i = 0; i < count; i++) pdu.writeUInt16BE(w[addr + i]!, 2 + i * 2);
        reply(pdu);
      }
    });
  });
  return new Promise((resolve) => server.listen(port, opts.host ?? '127.0.0.1', () => {
    const p = (server.address() as net.AddressInfo).port;
    resolve({ server, state, port: p, close: () => new Promise((r) => server.close(() => r())) });
  }));
}
/** Advance the synthetic plant by `seconds`: energy accumulates from the current power (never decreases unless reset). */
export function tick(state: SimState, seconds: number) { state.energyTenthKwh += Math.round((state.powerW / 1000) * (seconds / 3600) * 10); }
