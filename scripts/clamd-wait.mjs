#!/usr/bin/env node
// C.9R RC-10: wait until a clamd answers PING (signatures downloaded and loaded), then print its VERSION line and the
// time it took. Exit 1 on timeout. Usage: node scripts/clamd-wait.mjs <host> <port> <timeoutSeconds>
import { Socket } from 'node:net';

const [host = '127.0.0.1', port = '3310', timeout = '900'] = process.argv.slice(2);
const ask = (cmd) => new Promise((resolve) => {
  const s = new Socket(); let out = '';
  s.setTimeout(5000, () => { s.destroy(); resolve(null); });
  s.on('error', () => resolve(null)); s.on('data', (d) => { out += d; }); s.on('end', () => resolve(out.replace(/\0/g, '').trim()));
  s.connect(Number(port), host, () => s.write(`z${cmd}\0`));
});
const t0 = Date.now();
while (Date.now() - t0 < Number(timeout) * 1000) {
  if ((await ask('PING')) === 'PONG') {
    console.log(`CLAMD-READY after ${((Date.now() - t0) / 1000).toFixed(1)} s · ${await ask('VERSION')}`);
    process.exit(0);
  }
  await new Promise((r) => setTimeout(r, 3000));
}
console.error(`clamd at ${host}:${port} did not answer PING within ${timeout} s`);
process.exit(1);
