import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

// Fixed loopback destinations only. Neither URLs nor credentials come from
// request parameters, and redirects must never leave these upstreams.
const APPS = [
  ['operations', 'Operations', 'apps/operations', 3000, '/healthz'],
  ['energy', 'Energy', 'apps/energy', 5174, '/'],
  ['driver', 'Driver', 'apps/driver', 8081, '/'],
  ['transition', 'Transition', 'apps/transition', 5176, '/healthz'],
  ['api', 'Core API', 'services/core-api', 4000, '/readyz'],
];
const root = new URL('../', import.meta.url);
const version = (dir) => JSON.parse(readFileSync(new URL(`${dir}/package.json`, root), 'utf8')).version;
let commit = null, dirty = null;
try {
  commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  dirty = !!execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8', timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch { /* Explicitly unavailable when the source checkout has no Git metadata. */ }
const build = { version: version('.'), commit, dirty };

export async function demoStatus() {
  const apps = await Promise.all(APPS.map(async ([id, name, dir, port, pathname]) => {
    const start = performance.now();
    let available = false;
    try {
      const r = await fetch(`http://127.0.0.1:${port}${pathname}`, { redirect: 'error', signal: AbortSignal.timeout(1500) });
      available = r.ok;
      await r.body?.cancel();
    } catch { /* A failed check is unavailable, never a synthetic success. */ }
    return { id, name, version: version(dir), available, latencyMs: Math.round(performance.now() - start) };
  }));
  return { ...build, checkedAt: new Date().toISOString(), apps };
}
