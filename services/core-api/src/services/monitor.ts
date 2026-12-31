// Health checks used by /v1/system/health (platform admin) and the engine's monitor job.
// Each failing check raises a de-duplicated alert (AlertSink → ALERT_WEBHOOK_URL).
import type { Deps } from '../modules/common';
import type { AlertSink } from '../obs/log';

export interface Check { name: string; ok: boolean; detail: string }

export async function healthChecks(deps: Deps): Promise<Check[]> {
  const checks: Check[] = [];
  try { await deps.db.query('SELECT 1'); checks.push({ name: 'database', ok: true, detail: deps.db.kind }); }
  catch (e) { checks.push({ name: 'database', ok: false, detail: (e as Error).message }); return checks; }
  const waiting = await deps.recovery.waiting();
  if (waiting) checks.push({ name: 'recovery', ok: false, detail: 'restored from a backup and not yet accepted: only platform administrators, no background work (Operations → Incidents; docs/58 §3)' });
  const engineOn = deps.cfg.ENGINE === 'on';
  const age = deps.heartbeat.engineAt ? (deps.now().getTime() - deps.heartbeat.engineAt.getTime()) / 1000 : null;
  checks.push({ name: 'engine', ok: !engineOn || (age != null && age < 60), detail: !engineOn ? 'disabled on this instance' : age == null ? 'no tick yet' : `last tick ${Math.round(age)} s ago` });
  if (!engineOn) {
    // API replicas run without the engine: the separate worker must have completed its per-minute
    // monitor job recently, otherwise background work (jobs, polling, sealing, payments) has stopped.
    const last = (await deps.db.sys((q) => q.query<{ t: string | null }>(`SELECT max(updated_at) AS t FROM jobs WHERE kind='monitor.check' AND state='done'`))).rows[0]?.t;
    const wAge = last ? (deps.now().getTime() - new Date(last).getTime()) / 1000 : null;
    checks.push({ name: 'worker', ok: !!waiting || (wAge != null && wAge < 180), detail: waiting ? 'held back until the restored system is accepted' : wAge == null ? 'no worker heartbeat yet' : `last monitor run ${Math.round(wAge)} s ago` });
  }
  const jobs = await deps.jobs.stats();
  checks.push({ name: 'jobs', ok: (jobs.dead ?? 0) === 0, detail: `queued ${jobs.queued ?? 0} · running ${jobs.running ?? 0} · dead ${jobs.dead ?? 0}` });
  // Stage 6A: a worker that lives and does not keep up looked healthy. Work that should have begun is late after a quarter of an hour; a retry waits on purpose.
  const late = (await deps.db.sys((q) => q.query<{ n: number; oldest: string | null }>(`SELECT count(*)::int n, min(run_at) oldest FROM jobs WHERE state='queued' AND run_at < $1`, [new Date(deps.now().getTime() - 15 * 60_000).toISOString()]))).rows[0]!;
  checks.push({ name: 'jobs.late', ok: late.n === 0, detail: late.n ? `${late.n} should have begun more than 15 min ago, the oldest ${Math.round((deps.now().getTime() - new Date(late.oldest!).getTime()) / 60_000)} min ago` : 'none waits longer than 15 min' });
  const r = await deps.db.sys(async (q) => ({
    failedRefunds: Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM payment_operations WHERE state='failed'`)).rows[0]!.n),
    stuckOutbox: Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM payment_operations WHERE state='pending' AND created_at < $1`, [new Date(deps.now().getTime() - 15 * 60_000).toISOString()])).rows[0]!.n),
    pendingWebhooks: Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM payment_webhooks WHERE processed_at IS NULL AND received_at < $1`, [new Date(deps.now().getTime() - 15 * 60_000).toISOString()])).rows[0]!.n),
    gateways: (await q.query<{ active: number; affected: number }>(`SELECT (SELECT count(*)::int FROM edge_gateways WHERE status='active') AS active, (SELECT count(DISTINCT gateway_id)::int FROM edge_gateway_signals WHERE resolved_at IS NULL) AS affected`)).rows[0]!,
    syncWaiting: Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM field_sync_operations WHERE result IN ('conflict','quarantined') AND resolution IS NULL AND received_at < $1`, [new Date(deps.now().getTime() - 48 * 3_600_000).toISOString()])).rows[0]!.n),
  }));
  // C.10.8, for information. What is too much is REAP's decision (docs/58 §4), so these two never raise an alert.
  if (deps.db.kind === 'pg') {
    const c = (await deps.db.query<{ size: string; used: number; most: number }>(`SELECT pg_size_pretty(pg_database_size(current_database())) AS size, (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS used, current_setting('max_connections')::int AS most`)).rows[0]!;
    checks.push({ name: 'database.capacity', ok: true, detail: `${c.size} · ${c.used} of ${c.most} connections` });
  }
  const w = (await deps.db.sys((q) => q.query<{ n: number; oldest: string | null }>(`SELECT count(*)::int n, min(created_at) oldest FROM documents WHERE state='quarantined' AND deleted_at IS NULL`))).rows[0]!;
  checks.push({ name: 'documents.scan', ok: true, detail: w.n ? `${w.n} locked until the scanner has looked, the oldest for ${Math.round((deps.now().getTime() - new Date(w.oldest!).getTime()) / 60_000)} min` : 'none waiting' });
  // Edge signals raise their own alerts when they open and end (edge-monitor.ts); this line shows the current state.
  checks.push({ name: 'edge.gateways', ok: true, detail: `active ${r.gateways.active} · with an open signal ${r.gateways.affected}` });
  // For information: supervisors decide these in Energy → Field work. They are not a platform fault.
  checks.push({ name: 'field.sync', ok: true, detail: `conflicts and quarantined changes waiting for a supervisor > 48 h: ${r.syncWaiting}` });
  checks.push({ name: 'payments.outbox', ok: r.failedRefunds === 0 && r.stuckOutbox === 0, detail: `failed ${r.failedRefunds} · pending >15 min ${r.stuckOutbox}` });
  checks.push({ name: 'payments.webhooks', ok: r.pendingWebhooks === 0, detail: `unprocessed >15 min ${r.pendingWebhooks}` });
  return checks;
}

/** Stage 6A: the file storage and the malware scanner. Apart from `healthChecks`, because the watch of an API copy gives those twenty seconds and takes
 *  silence for an absent database; a storage that is slow must not be reported as that. Reads one name that never exists, and sends the scanner a few harmless bytes. */
export async function partChecks(deps: Pick<Deps, 'objects' | 'scanner'>, patienceMs = 10_000): Promise<Check[]> {
  const within = async (what: Promise<string | null>): Promise<string | null> => {
    let t: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([what, new Promise<string>((ok) => { t = setTimeout(() => ok(`no answer within ${patienceMs / 1000} s`), patienceMs); })]); } catch (e) { return (e as Error).message; } finally { clearTimeout(t); }
  };
  const [storage, scanner] = await Promise.all([
    within(deps.objects.head('probe/health').then(() => null)),
    deps.scanner.kind === 'none' ? null : within(deps.scanner.scan(new TextEncoder().encode('tropos health probe')).then((v) => (v.verdict === 'clean' ? null : v.verdict === 'error' ? v.detail : 'refuses harmless bytes'))),
  ]);
  return [{ name: 'storage', ok: !storage, detail: storage ?? 'answers' }, { name: 'scanner', ok: !scanner, detail: scanner ?? (deps.scanner.kind === 'none' ? 'no scanner in this deployment' : 'answers') }];
}

const PART: Record<string, string> = { storage: 'the file storage does not answer: files cannot be uploaded or opened; readings and figures are not affected', scanner: 'the malware scanner does not answer: new files stay locked, nothing else is affected' };
const looked = new WeakMap<AlertSink, Map<string, number>>();
export async function runMonitor(deps: Deps): Promise<Check[]> {
  const checks = await healthChecks(deps);
  for (const c of checks) if (!c.ok) deps.alerts.alert(`health.${c.name}`, `${c.name} unhealthy: ${c.detail}`);
  // Two looks in a row have to fail, as in services/watch.ts: a restart is not an incident. And its end is told.
  const failed = looked.get(deps.alerts) ?? new Map<string, number>(); looked.set(deps.alerts, failed);
  const parts = await partChecks(deps);
  for (const c of parts) {
    const n = c.ok ? 0 : (failed.get(c.name) ?? 0) + 1;
    if (n >= 2) deps.alerts.alert(`health.${c.name}`, `${PART[c.name]} (${c.detail}; docs/58 §7)`);
    else if (c.ok && (failed.get(c.name) ?? 0) >= 2) deps.alerts.alert(`health.${c.name}.recovered`, `the ${c.name === 'storage' ? 'file storage' : 'malware scanner'} answers again`);
    failed.set(c.name, n);
  }
  return [...checks, ...parts];
}
