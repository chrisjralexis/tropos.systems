// Tropos Edge agent command line (laboratory alpha).
//   enrol    --api URL --code TEC-… --data DIR    generate the key pair, enrol, print the fingerprint to compare
//   run      --data DIR [--once]                  pull configuration, poll read-only, queue, send, report health
//   simulate --port N                             synthetic Modbus TCP inverter (describes no real product)
import { Agent, enrol } from './agent';
import { isDamaged } from './queue';
import { startSimulator, tick } from './simulator';

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const cmd = args[0];

if (cmd === 'enrol') {
  const r = await enrol(opt('data') ?? './edge-data', opt('api') ?? 'http://127.0.0.1:4000', opt('code') ?? '');
  console.log(JSON.stringify({ gatewayId: r.gatewayId, fingerprint: r.fingerprint, next: 'Ask an administrator to compare this fingerprint and approve the gateway in Tropos Energy.' }));
} else if (cmd === 'run') {
  const open = () => new Agent(opt('data') ?? './edge-data', { queueCap: Number(opt('queue-cap') ?? 100_000) });
  let agent = open();
  const once = args.includes('--once');
  let stop = false;
  process.on('SIGTERM', () => { stop = true; }); process.on('SIGINT', () => { stop = true; });
  do {
    // One failed cycle is reported and the next one still runs: a gateway must not stop acquiring because of one error.
    try {
      const r = await agent.cycle();
      console.log(JSON.stringify({ at: new Date().toISOString(), ...r, upload: { ...r.upload, acked: r.upload.acked.length } }));
    } catch (e) {
      console.error(JSON.stringify({ at: new Date().toISOString(), error: e instanceof Error ? e.message : String(e) }));
      if (once) process.exitCode = 1;
      // The queue file was damaged while running: opening it again sets it aside and saves what can be read.
      if (isDamaged(e)) { try { agent.close(); } catch { /* already closed */ } agent = open(); }
    }
    if (once) break;
    const wait = (agent.config?.pollSeconds ?? 60) * 1000;
    for (let t = 0; t < wait && !stop; t += 250) await new Promise((ok) => setTimeout(ok, 250));
  } while (!stop);
  agent.close();
} else if (cmd === 'simulate') {
  const sim = await startSimulator(Number(opt('port') ?? 15020), { startEnergyKwh: Number(opt('start-kwh') ?? 1000) });
  console.log(JSON.stringify({ simulator: 'synthetic.inverter@1', port: sim.port }));
  setInterval(() => tick(sim.state, 5), 5000);
  process.on('SIGTERM', () => { void sim.close().then(() => process.exit(0)); });
} else {
  console.error('usage: edge-agent enrol|run|simulate (see src/cli.ts)');
  process.exit(2);
}
