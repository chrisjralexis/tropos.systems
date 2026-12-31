// Starts the Core API, Tropos Energy and Tropos Operations together (Replit / local).
// The Driver mobile app runs separately with Expo (docs/handbook/04-local-setup.md §4.3).
import { spawn, spawnSync } from 'node:child_process';
import { listenHost, npmCommand, portFree, stopTree, whoHoldsPort } from './platform.mjs';
import { stopUnlessReady } from './preflight.mjs';

await stopUnlessReady();

// A taken port moved an application to the address of another one, or ended the API between the lines of the others (stage 5).
const busy = []; for (const [name, port] of [['Core API', 4000], ['Energy', 5174], ['Transition', 5176], ['Operations', 3000]]) if (!(await portFree(port))) busy.push(`  :${port}  (needed for ${name})`);
if (busy.length) { console.error(`These ports are already in use:\n${busy.join('\n')}\nFind the program with: ${whoHoldsPort('<port>')}`); process.exit(3); }

// Operations is served from its production build (strict CSP); build it first.
const b = spawnSync(...npmCommand(['run', 'build', '-w', 'tropos-operations']), { stdio: 'inherit' });
if (b.status !== 0) { console.error('Operations build failed'); process.exit(1); }
const procs = [
  ['api', ['run', 'dev', '-w', '@tropos/core-api']],
  ['energy', ['run', 'dev', '-w', '@tropos/energy']],
  ['transition', ['run', 'dev', '-w', '@tropos/transition']],
  ['ops', ['run', 'start', '-w', 'tropos-operations']],
];
const kids = procs.map(([name, args]) => {
  const p = spawn(...npmCommand(args), { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, HOST: listenHost() } });
  const tag = (d) => process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n');
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  p.on('exit', (code) => console.log(`[${name}] exited ${code}`));
  return p;
});
const stop = () => { for (const k of kids) { if (process.platform === 'win32') stopTree(k.pid); else k.kill('SIGTERM'); } process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log('Core API :4000 · Energy :5174 · Transition :5176 · Operations :3000 — open /start.html (use npm run demo to include the Driver web app)');
