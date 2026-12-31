#!/usr/bin/env node
// npm run e2e:prepare: builds what the browser tests open (playwright.config.ts): the four web applications, the
// public demonstration, and the Driver twice, once with its built-in demo data (dist-demo) and once against Tropos Core on this computer (dist-live).
// A script instead of one long command, because Windows has no `NAME=value command` (B51).
import { spawnSync } from 'node:child_process';
import { npmCommand } from './platform.mjs';
import { stopUnlessReady } from './preflight.mjs';

await stopUnlessReady();

const npm = (args, env = {}) => {
  console.log(`\n> npm ${args.join(' ')}${Object.entries(env).map(([k, v]) => ` (${k}=${v})`).join('')}`);
  const r = spawnSync(...npmCommand(args), { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error(`e2e:prepare stopped: npm ${args.join(' ')} failed (${r.error?.message ?? `exit ${r.status}`})`); process.exit(1); }
};
for (const w of ['tropos-operations', '@tropos/energy', '@tropos/transition', '@tropos/field']) npm(['run', 'build', '-w', w]);
npm(['run', 'build:public-demo']); // docs/115; its answers are recorded anew each time
const driver = (dir, env) => npm(['run', 'export:web', '-w', 'tropos-driver', '--', '--clear', '--output-dir', dir], env);
driver('dist-demo');
driver('dist-live', { EXPO_PUBLIC_TROPOS_API_URL: 'http://127.0.0.1:4000' });
