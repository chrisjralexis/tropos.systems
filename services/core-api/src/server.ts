// Start of Tropos Core: configuration, database, migrations, adapters, HTTP server and the engine; and an orderly stop.
import { serve } from '@hono/node-server';
import { createMessageProvider } from './services/messages';
import { createAiProvider, createGateway } from './services/intelligence';
import { createAnthropicProvider } from './services/ai-anthropic';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config';
import { openDb } from './db/db';
import { migrate } from './db/migrate';
import { enforceRuntimeIdentity } from './db/identity';
import { seed } from './db/seed';
import { lockSyntheticAccounts } from './db/bootstrap';
import { profileOf } from './config';
import { createAuthProvider } from './auth/principal';
import { createSessionService } from './auth/sessions';
import { createRecovery } from './services/recovery';
import { createAlertSink, createErrorReporter, createLogger } from './obs/log';
import { createJobQueue } from './services/jobs';
import { createObjectStore } from './storage/objects';
import { createApp } from './http/app';
import { createChargingSimulator } from './integrations/charging/simulator';
import { createClamAvScanner, createNoScanner } from './storage/scanner';
import { createPaymentSandbox } from './integrations/payments/sandbox';
import { createChargingService } from './services/charging';
import { startEngine } from './services/engine';
import { startWatch } from './services/watch';
import { disabledCharging, disabledPayments } from './integrations/disabled';
import { createCitrineOsAdapter } from './integrations/charging/citrineos';
import { sessionIdTag } from './integrations/charging/ocpp';
import { csmsTokens } from './modules/csms';
import { jobHandlers } from './services/handlers';
import type { Deps } from './modules/common';
import { drainable } from './http/drain';

function chargingAdapter(cfg: ReturnType<typeof loadConfig>, db: Deps['db'], now: () => Date): Deps['charging'] {
  // Mode is validated in config: off → refuses, simulated → simulator, live → CSMS adapter. Never a silent fallback.
  if (cfg.CAPS.charging === 'off') return disabledCharging();
  if (cfg.CAPS.charging === 'simulated') return createChargingSimulator({ now });
  const one = async (sql: string, args: unknown[]) => (await db.sys((q) => q.query<Record<string, unknown>>(sql, args))).rows[0];
  return createCitrineOsAdapter({
    baseUrl: cfg.CITRINEOS_BASE_URL, tenantId: cfg.CITRINEOS_TENANT_ID, callbackBase: cfg.CSMS_CALLBACK_BASE_URL ?? null,
    callbackToken: csmsTokens(process.env, 'citrineos')[0] ?? null,
    version: async (ref) => ((await one('SELECT protocol FROM chargers WHERE id=$1', [ref.chargerId]))?.protocol === 'ocpp2.0.1' ? '2.0.1' : '1.6'),
    csmsTransactionId: async (sid) => ((await one(`SELECT csms_tx_id FROM csms_transactions WHERE session_id=$1 AND csms_tx_id IS NOT NULL ORDER BY created_at DESC LIMIT 1`, [sid]))?.csms_tx_id as string) ?? null,
    idTag: sessionIdTag,
  });
}

export async function buildDeps(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Deps> = {}): Promise<Deps> {
  const cfg = loadConfig(env);
  const db = await openDb(cfg);
  const now = overrides.now ?? (() => new Date());
  const log = overrides.log ?? createLogger(cfg.TROPOS_ENV === 'test' ? 'error' : cfg.LOG_LEVEL);
  const alerts = overrides.alerts ?? createAlertSink(cfg, log, now);
  const recovery = createRecovery(db);
  const deps: Deps = {
    cfg, db, auth: createAuthProvider(cfg), charging: chargingAdapter(cfg, db, now), payments: cfg.CAPS.payments === 'simulated' ? createPaymentSandbox({ now }) : disabledPayments(), now,
    sessions: createSessionService(cfg, db, now, recovery), recovery, log, errors: createErrorReporter(cfg, log), alerts,
    jobs: createJobQueue(db, now, (j) => alerts.alert(`job.dead.${j.kind}`, `Background job ${j.kind} #${j.id} failed permanently`, { error: j.error })),
    objects: createObjectStore(cfg), mail: createMessageProvider(cfg, log), scanner: cfg.UPLOAD_SCANNER === 'clamav' ? createClamAvScanner(cfg.CLAMAV_HOST, cfg.CLAMAV_PORT) : createNoScanner(), heartbeat: { engineAt: null },
    aiProvider: createAiProvider(cfg, (c) => createAnthropicProvider({ apiKey: c.ANTHROPIC_API_KEY!, model: c.AI_MODEL, timeoutMs: c.AI_TIMEOUT_MS })), ai: null as never, ...overrides,
  };
  // C.8.6: the gateway reads the provider at each request, so tests (and an emergency) can replace it.
  if (!overrides.ai) deps.ai = createGateway({ db, cfg, now, log, alerts, ai: () => deps.aiProvider });
  return deps;
}

async function main() {
  const deps = await buildDeps();
  // C.9V VG-04: staging and production refuse to serve as the schema owner (src/db/identity.ts).
  const identity = await enforceRuntimeIdentity(deps.db, profileOf(deps.cfg));
  if (identity?.problems.length) deps.log.warn('runtime database login is not separated from the schema owner', { login: identity.login, problems: identity.problems });
  // Migrations: the dedicated migrate job in staging/production (compose `migrate` service); on start in the demo.
  if ((deps.cfg.MIGRATE_ON_START ?? (profileOf(deps.cfg) === 'demo' ? 'on' : 'off')) === 'on') {
    const applied = await migrate(deps.db);
    if (applied.length) deps.log.info('migrations applied', { files: applied });
  }
  const empty = (await deps.db.query<{ n: number }>('SELECT count(*)::int n FROM tenants')).rows[0]!.n === 0;
  if (deps.cfg.AUTO_SEED === 'on' && (empty || deps.db.kind === 'pglite')) {
    // Approved machine-local public-data snapshots load in the demo, never in the test profile (runs match CI).
    const r = await seed(deps.db, { unconfirmedDemoPayment: true, localPublicData: deps.cfg.TROPOS_ENV !== 'test', demoAiBudgets: deps.cfg.AI_PROVIDER === 'mock' && deps.cfg.TROPOS_ENV !== 'test' });
    deps.log.info('synthetic seed loaded', { energyIntervals: r.energyIntervals });
  }
  // Outside the demo profile, synthetic fixture accounts are always locked (no demo sign-in).
  if (profileOf(deps.cfg) !== 'demo') deps.log.info('synthetic accounts locked', { count: await lockSyntheticAccounts(deps.db) });
  const svc = createChargingService(deps);
  const stopEngine = deps.cfg.ENGINE === 'on' ? startEngine(deps, svc, { handlers: jobHandlers(deps) }) : startWatch(deps); // an API copy watches the worker and the database
  const app = createApp(deps, svc);
  const drain = drainable(app.fetch);
  const server = serve({ fetch: drain.fetch, port: deps.cfg.PORT, hostname: deps.cfg.HOST }, (i) =>
    deps.log.info('Tropos Core API listening', { environment: deps.cfg.TROPOS_ENV, profile: profileOf(deps.cfg), db: deps.db.kind, auth: deps.cfg.AUTH_MODE, simulation: deps.cfg.SIMULATION, deploymentProfile: deps.cfg.DEPLOYMENT_PROFILE, capabilities: deps.cfg.CAPS, port: i.port }));
  // Graceful shutdown: readiness turns 503 (load balancer drains), engine timers stop, in-flight requests get
  // SHUTDOWN_GRACE_MS to finish, then connections close. A second signal exits immediately.
  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) process.exit(1);
    stopping = true;
    deps.heartbeat.draining = true;
    deps.log.info('shutting down', { signal, graceMs: deps.cfg.SHUTDOWN_GRACE_MS });
    stopEngine();
    // C.9.3.3: with replicas behind a health-checking balancer, keep serving while readiness reports 503, so the balancer
    // stops routing here BEFORE requests are refused (no 503 reaches a user during a planned rolling restart).
    if (deps.cfg.SHUTDOWN_DELAY_MS > 0) await new Promise((r) => setTimeout(r, deps.cfg.SHUTDOWN_DELAY_MS));
    // C.9.2.8: refuse new requests (503, Connection: close), stop accepting connections, close idle keep-alive ones, then
    // wait for in-flight requests to finish before the pool closes (a request must never see a closed pool).
    drain.startDraining();
    server.close();
    (server as unknown as { closeIdleConnections?: () => void }).closeIdleConnections?.();
    const clean = await drain.idle(deps.cfg.SHUTDOWN_GRACE_MS);
    if (!clean) deps.log.warn('shutdown grace elapsed with requests still in flight', { inflight: drain.inflight() });
    (server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.();
    if (deps.alerts.settled) await Promise.race([deps.alerts.settled(), new Promise((r) => setTimeout(r, 5_000))]); // an alert raised just now still leaves
    await deps.db.close().catch(() => {});
    deps.log.info('stopped');
    process.exit(0);
  };
  process.on('SIGINT', () => void stop('SIGINT')); process.on('SIGTERM', () => void stop('SIGTERM'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
