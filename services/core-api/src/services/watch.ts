// C.10.8: who tells somebody when the worker has stopped? The worker raises most alerts, and its own monitor runs as a job from the
// database. So with the worker away, or the database, nothing was raised at all (shown in the staging rehearsal). Each API copy
// therefore looks once a minute at these two. It needs neither of them to send an alert.
import type { Deps } from '../modules/common';
import { healthChecks, type Check } from './monitor';

const WATCHED = ['database', 'worker'];
/** Two looks in a row have to fail: a restart or an update is not an incident. Two API copies may both say so. */
export function createWatch(deps: Deps, patienceMs = 20_000) {
  const failed = new Map<string, number>(), told = new Set<string>();
  return async function look(): Promise<void> {
    if (deps.heartbeat.draining) return;
    let checks: Check[], timer: ReturnType<typeof setTimeout> | undefined;
    try { checks = await Promise.race([healthChecks(deps), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(`no answer within ${patienceMs / 1000} s`)), patienceMs); })]); }
    catch (e) { checks = [{ name: 'database', ok: false, detail: (e as Error).message }]; } finally { clearTimeout(timer); }
    for (const name of WATCHED) {
      const c = checks.find((x) => x.name === name); if (!c) continue; // without a database nobody knows about the worker
      if (c.ok) { failed.delete(name); if (told.delete(name)) deps.alerts.alert(`health.${name}.recovered`, `${name} is well again: ${c.detail}`); continue; }
      const n = (failed.get(name) ?? 0) + 1; failed.set(name, n);
      if (n >= 2) { told.add(name); deps.alerts.alert(`health.${name}`, name === 'worker' ? `the worker does nothing: ${c.detail}. Background work and most alerts wait for it (docs/58 §7)` : `the database does not answer an API copy: ${c.detail} (docs/58 §7)`); }
    }
  };
}
export function startWatch(deps: Deps, everyMs = 60_000): () => void {
  const look = createWatch(deps); let busy = false;
  const t = setInterval(() => { if (busy) return; busy = true; void look().catch((e) => deps.errors.capture(e, { component: 'watch' })).finally(() => { busy = false; }); }, everyMs);
  return () => clearInterval(t);
}
