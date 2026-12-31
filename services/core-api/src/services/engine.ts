// Background engine: advances simulated sessions, drains the payment outbox, emits simulator
// heartbeats and runs durable jobs (monitoring, retention, notifications, scheduled reports,
// maintenance plans, webhook processing). With several API instances run it on ONE replica
// (ENGINE=on) or as a dedicated worker; jobs themselves are safe with multiple workers.
import type { Config } from '../config';
import type { Deps } from '../modules/common';
import type { ChargingService } from './charging';
import { processOutbox } from './payments';
import { simulatorHeartbeat } from '../modules/sites';
import type { JobHandler } from './jobs';

const RECONCILE_LOOK_BACK_DAYS = 7;
/** Work that repeats itself: how often, in minutes, and whether this deployment does it at all. services/work-evidence.ts reads the same list, so that
 *  what is expected and what is done cannot differ. */
export const RECURRING: Record<string, { every: number; on: (c: Config) => boolean }> = {
  'monitor.check': { every: 1, on: () => true },
  'edge.monitor': { every: 5, on: (c) => c.CAPS.energy_monitoring !== 'off' },
  'retention.sweep': { every: 1440, on: () => true },
  'storage.look': { every: 1440, on: (c) => c.STORAGE_RECONCILE_SCHEDULE === 'dry-run' },
  'maintenance.generate': { every: 1440, on: (c) => c.CAPS.energy_services !== 'off' },
  'energy.poll': { every: 1, on: (c) => c.ENERGY_CONNECTORS === 'on' && c.CAPS.energy_monitoring !== 'off' },
  'audit.seal': { every: 60, on: () => true },
  'commands.timeout': { every: 1, on: (c) => c.CAPS.charging !== 'off' },
  'csms.stale': { every: 60, on: (c) => c.CAPS.charging !== 'off' },
  'payments.reconcile': { every: 1440, on: (c) => c.CAPS.payments !== 'off' },
  'ai.sweep': { every: 10, on: (c) => c.AI_PROVIDER !== 'off' },
  'saas.usage': { every: 1440, on: (c) => c.CAPS.subscriptions !== 'off' },
  'reports.scheduled': { every: 1440, on: (c) => c.CAPS.reporting !== 'off' },
};
export function startEngine(deps: Deps, svc: ChargingService, opts: { sessionMs?: number; outboxMs?: number; heartbeatMs?: number; jobsMs?: number; handlers?: Record<string, JobHandler> } = {}) {
  const running = new Set<string>();
  const guard = (name: string, fn: () => Promise<unknown>) => async () => {
    if (running.has(name)) return;
    running.add(name);
    // Restored from a backup and not yet accepted: nothing is sent, paid, read or written by itself (services/recovery.ts). The worker lives and waits.
    try { if (!(await deps.recovery.waiting())) await fn(); deps.heartbeat.engineAt = deps.now(); } catch (e) { deps.errors.capture(e, { component: `engine.${name}` }); } finally { running.delete(name); }
  };
  const handlers = opts.handlers ?? {}, due = (kind: string) => handlers[kind] != null && RECURRING[kind]!.on(deps.cfg);
  // C.11H: every day is reconciled, also those on which no worker ran. Looked at once after a start; the key of a day keeps it from running twice.
  let lookBack = RECONCILE_LOOK_BACK_DAYS;
  const schedule = async () => {
    const t = deps.now();
    const minute = t.toISOString().slice(0, 16);
    const day = t.toISOString().slice(0, 10);
    await deps.jobs.enqueue('monitor.check', {}, { dedupeKey: `monitor:${minute}`, maxAttempts: 1 });
    if (due('edge.monitor')) await deps.jobs.enqueue('edge.monitor', {}, { dedupeKey: `edge-monitor:${Math.floor(t.getTime() / 300_000)}`, maxAttempts: 1 });
    if (due('retention.sweep')) await deps.jobs.enqueue('retention.sweep', {}, { dedupeKey: `retention:${day}` });
    if (due('storage.look')) await deps.jobs.enqueue('storage.look', {}, { dedupeKey: `storage-look:${day}` });
    if (due('maintenance.generate')) await deps.jobs.enqueue('maintenance.generate', {}, { dedupeKey: `maintenance:${day}` });
    if (due('energy.poll')) await deps.jobs.enqueue('energy.poll', {}, { dedupeKey: `energy-poll:${minute}`, maxAttempts: 1 });
    if (due('audit.seal')) await deps.jobs.enqueue('audit.seal', {}, { dedupeKey: `audit-seal:${t.toISOString().slice(0, 13)}` });
    if (due('commands.timeout')) await deps.jobs.enqueue('commands.timeout', {}, { dedupeKey: `cmd-timeout:${minute}`, maxAttempts: 1 });
    if (due('csms.stale')) await deps.jobs.enqueue('csms.stale', {}, { dedupeKey: `csms-stale:${t.toISOString().slice(0, 13)}` });
    if (due('payments.reconcile')) {
      const on = (back: number) => new Date(t.getTime() - back * 86_400_000).toISOString().slice(0, 10);
      for (; lookBack > 0; lookBack--) await deps.jobs.enqueue('payments.reconcile', { date: on(lookBack + 1) }, { dedupeKey: `reconcile:${on(lookBack)}` });
      await deps.jobs.enqueue('payments.reconcile', { date: on(1) }, { dedupeKey: `reconcile:${day}` });
    }
    if (due('ai.sweep')) await deps.jobs.enqueue('ai.sweep', {}, { dedupeKey: `ai-sweep:${t.toISOString().slice(0, 15)}`, maxAttempts: 1 });
    if (due('saas.usage')) await deps.jobs.enqueue('saas.usage', {}, { dedupeKey: `saas-usage:${day}` });
    if (due('reports.scheduled')) await deps.jobs.enqueue('reports.scheduled', {}, { dedupeKey: `reports:${day}` });
  };
  const timers = [
    setInterval(guard('sessions', () => (deps.cfg.CAPS.charging === 'off' ? Promise.resolve(0) : svc.tick())), opts.sessionMs ?? 2_000),
    setInterval(guard('outbox', () => processOutbox(deps)), opts.outboxMs ?? 3_000),
    setInterval(guard('heartbeat', () => simulatorHeartbeat(deps)), opts.heartbeatMs ?? 60_000),
    setInterval(guard('jobs', async () => { await schedule(); await deps.jobs.runDue(handlers); }), opts.jobsMs ?? 5_000),
  ];
  return () => timers.forEach(clearInterval);
}
