// Starts the Core API, Tropos Energy and Tropos Operations together (Replit / local).
// The Driver mobile app runs separately with Expo (see docs/08-setup.md).
import { spawn, spawnSync } from 'node:child_process';

// Operations is served from its production build (strict CSP); build it first.
const b = spawnSync('npm', ['run', 'build', '-w', 'tropos-operations'], { stdio: 'inherit' });
if (b.status !== 0) { console.error('Operations build failed'); process.exit(1); }
const procs = [
  ['api', 'npm', ['run', 'dev', '-w', '@tropos/core-api']],
  ['energy', 'npm', ['run', 'dev', '-w', '@tropos/energy']],
  ['transition', 'npm', ['run', 'dev', '-w', '@tropos/transition']],
  ['ops', 'npm', ['run', 'start', '-w', 'tropos-operations']],
];
const kids = procs.map(([name, cmd, args]) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const tag = (d) => process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n');
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  p.on('exit', (code) => console.log(`[${name}] exited ${code}`));
  return p;
});
const stop = () => { for (const k of kids) k.kill('SIGTERM'); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log('Core API :4000 · Energy :5174 · Transition :5176 · Operations :3000 — open /start.html (use npm run demo to include the Driver web app)');
