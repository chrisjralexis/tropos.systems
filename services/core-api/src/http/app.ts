// The Core API application: middleware pipeline and route registration (Hono).
//
// Order of the pipeline (each step relies on the previous one):
//   1. correlation id + access log (no bodies, no query strings, pseudonymous user id)
//   2. security headers → capability gate (a subsystem switched off in this deployment answers 503
//      `capability_disabled` before authentication, docs/52)
//   3. CORS for the configured origins → body-size limits (64 KB JSON; 8 MB energy CSV; 15 MB uploads)
//   4. rate limits (per IP for credential endpoints, per account for everything signed in)
//      then, only in a system that was restored and not yet accepted: nobody but platform administrators (services/recovery.ts)
//   5. authentication: Tropos session token, else identity-provider/dev token → `principal` (or null)
//   6. `Cache-Control: no-store` on every API response
// Then the modules register their routes. Order matters where paths overlap: a literal path must be registered
// before a parameterised one that would also match it (for example `/v1/payments/recon-cases` must not be captured
// by `/v1/payments/:id/...`). Errors are mapped to the JSON error envelope by http/errors.ts.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { MAX_BATCH_BYTES } from '@tropos/edge-protocol';
import { randomUUID } from 'node:crypto';
import { ApiError, PartAway, refusedByDatabase } from './errors';
import { createPgRateLimiter, createRateLimiter } from './rate-limit';
import { hasMfa, loadPrincipal, narrowToTenant, PRIVILEGED_ROLES, type VerifiedToken } from '../auth/principal';
import type { Deps, Env } from '../modules/common';
import { registerSystem } from '../modules/system';
import { registerAuth } from '../modules/auth';
import { registerSites } from '../modules/sites';
import { registerCharging } from '../modules/charging';
import { registerVehicles } from '../modules/vehicles';
import { registerEnergy } from '../modules/energy';
import { registerDailySessions, registerHostReports, registerReports } from '../modules/reports';
import { registerSupport } from '../modules/support';
import { registerNetwork } from '../modules/network';
import { registerFleetOnboarding } from '../modules/fleet-onboarding';
import { registerFleet } from '../modules/fleet';
import { registerIdentity } from '../modules/identity';
import { registerAssets } from '../modules/assets';
import { registerEnergyReports } from '../modules/energy-reports';
import { registerPortfolioMaintenance } from '../modules/portfolio-maintenance';
import { registerFieldEdge } from '../modules/field-edge';
import { registerField } from '../modules/field';
import { registerEvidence } from '../modules/evidence';
import { registerEdge } from '../modules/edge';
import { createChargingService, type ChargingService } from '../services/charging';
import { registerAdmin, registerJobsAdmin, registerOnboarding } from '../modules/admin';
import { registerPrivacy } from '../modules/privacy';
import { registerEnergyWaiting } from '../modules/energy-waiting';
import { registerOrganisationExport } from '../modules/organisation-export';
import { registerHomeCharging } from '../modules/home-charging';
import { registerPlanning } from '../modules/planning';
import { registerMaintenance } from '../modules/maintenance';
import { registerDriverServices } from '../modules/driver';
import { registerPayments } from '../modules/payments';
import { registerReconCases } from '../modules/recon-cases';
import { registerIntegrations } from '../modules/integrations';
import { registerPlatform } from '../modules/platform';
import { registerRecovery } from '../modules/recovery';
import { registerIntelligence } from '../modules/intelligence';
import { registerEnergyServices } from '../modules/energy-services';
import { registerEnergyOnboarding } from '../modules/energy-onboarding';
import { registerEnergyCommissioning } from '../modules/energy-commissioning';
import { registerEnergyLifecycle } from '../modules/energy-lifecycle';
import { registerStorageReconcile } from '../modules/storage-reconcile';
import { registerTransition } from '../modules/transition';
import { registerTransitionAdmin } from '../modules/transition-admin';
import { registerEcosystemReporting } from '../modules/ecosystem-reporting';
import { registerRegional } from '../modules/regional';
import { registerPublicData } from '../modules/public-data';
import { registerCsms } from '../modules/csms';
import { registerAccounting } from '../modules/accounting';
import { registerSaas } from '../modules/saas';
import { registerEnergyImport } from '../modules/energy-import';
import { redactPath } from './redact';
import { CapabilityDisabledError } from '../integrations/disabled';
import { CAPABILITY_LABELS, capabilityFor } from '@tropos/shared';
import { createCsmsIngest } from '../services/csms';
import { clientIp } from './client-ip';
import { recordSecurityEvent } from '../services/security';
import { refusal } from '../services/recovery';
export { clientIp };

const UNLINKED_OK = ['/v1/invitations/accept', '/v1/transition/invitations/accept'];

export function createApp(deps: Deps, svc: ChargingService = createChargingService(deps)) {
  const app = new Hono<Env>();
  const mk = (n: number) => (deps.cfg.RATE_LIMIT_STORE === 'postgres' ? createPgRateLimiter(deps.db, n) : createRateLimiter(n));
  const limiter = mk(deps.cfg.RATE_LIMIT_PER_MIN);
  const authLimiter = mk(deps.cfg.AUTH_RATE_LIMIT_PER_MIN); // credential presentations per IP per minute
  const userLimiter = mk(deps.cfg.RATE_LIMIT_PER_USER_PER_MIN); // per signed-in account, across all addresses
  const origins = deps.cfg.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

  app.use('*', async (c, next) => {
    const inbound = c.req.header('x-correlation-id');
    c.set('cid', inbound && /^[A-Za-z0-9-]{8,64}$/.test(inbound) ? inbound : randomUUID());
    c.set('principal', null);
    const t0 = Date.now();
    await next();
    c.header('x-correlation-id', c.get('cid'));
    c.header('x-tropos-api-version', '1');
    // Access log: method, route path, status, duration, correlation id, pseudonymous user id. No bodies, no query strings.
    if (c.req.path !== '/healthz') deps.log.info('request', { cid: c.get('cid'), method: c.req.method, path: redactPath(c.req.path), status: c.res.status, ms: Date.now() - t0, user: c.get('principal')?.userId ?? null });
  });
  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site' }));
  // Capability enforcement: subsystems switched off in this deployment are refused server-side (docs/52).
  app.use('/v1/*', async (c, next) => {
    const cap = capabilityFor(c.req.method, c.req.path);
    if (cap && deps.cfg.CAPS[cap] === 'off') {
      return c.json({ error: { code: 'capability_disabled', message: `${CAPABILITY_LABELS[cap]} is not enabled in this deployment`, correlationId: c.get('cid'), details: { capability: cap } } }, 503);
    }
    await next();
  });
  app.use('*', cors({ origin: (o) => (origins.includes(o) ? o : null), allowHeaders: ['authorization', 'content-type', 'x-correlation-id', 'x-tropos-tenant', 'x-filename', 'idempotency-key'], allowMethods: ['GET', 'POST', 'OPTIONS'], maxAge: 600,
    // Report integrity headers a browser client must read cross-origin (C.9.6.3: approval and acknowledgement name them).
    exposeHeaders: ['x-correlation-id', 'x-report-sha256', 'x-report-artifact-sha256', 'x-report-content-sha256', 'x-report-material-sha256', 'x-report-variant', 'x-report-state', 'x-report-stored'] }));
  // 64 KB for JSON APIs; 15 MB only on the document upload route (validated and sniffed there).
  const smallBody = bodyLimit({ maxSize: 64 * 1024, onError: () => { throw new ApiError('bad_request', 'request body too large'); } });
  const uploadBody = bodyLimit({ maxSize: 15 * 1024 * 1024, onError: () => { throw new ApiError('unprocessable', 'file larger than 15 MB'); } });
  // Energy CSV import: 8 MB (same limit as the web proxies in tools/bff.mjs).
  const importBody = bodyLimit({ maxSize: 8 * 1024 * 1024, onError: () => { throw new ApiError('unprocessable', 'CSV file larger than 8 MB; split it by period'); } });
  // Transition CSV submissions and previews (C.4.3 GOV-01): the schema allows 2 MB of CSV, so the transport limit is
  // 4 MB (JSON escaping of the CSV). Before, the general 64 KB limit refused any file over about 64 KB.
  const transitionBody = bodyLimit({ maxSize: 4 * 1024 * 1024, onError: () => { throw new ApiError('unprocessable', 'CSV file larger than 2 MB; split it by period or agency'); } });
  // Edge telemetry and health: the protocol's own limit. Under the general 64 KB limit a gateway that had buffered through
  // an outage could never deliver its backlog.
  const edgeBody = bodyLimit({ maxSize: MAX_BATCH_BYTES, onError: () => { throw new ApiError('bad_request', `request body above ${MAX_BATCH_BYTES} bytes`); } });
  const TRANSITION_CSV = /^\/v1\/transition\/submissions(\/preview)?$/;
  app.use('/v1/*', (c, next) => (c.req.path === '/v1/documents/upload' ? uploadBody(c, next) : /^\/v1\/energy\/sites\/[^/]+\/import$/.test(c.req.path) ? importBody(c, next)
    : TRANSITION_CSV.test(c.req.path) ? transitionBody(c, next) : c.req.path === '/v1/edge/telemetry' || c.req.path === '/v1/edge/health' ? edgeBody(c, next) : smallBody(c, next)));
  app.use('/v1/*', async (c, next) => {
    const ip = clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS);
    // Credential-presenting endpoints get a strict per-IP limit; refresh/logout use the general limit.
    const group = ['/v1/auth/session', '/v1/auth/dev-login', '/v1/invitations/accept', '/v1/transition/invitations/accept', '/v1/edge/enrol'].includes(c.req.path) ? 'auth' : 'api';
    const r = await (group === 'auth' ? authLimiter : limiter)(`${group}:${ip}`);
    c.header('x-ratelimit-remaining', String(r.remaining));
    if (!r.ok) {
      if (group === 'auth') await recordSecurityEvent(deps, { kind: 'auth.rate_limited', ip, detail: { path: redactPath(c.req.path) } });
      throw new ApiError('rate_limited', 'too many requests');
    }
    await next();
  });
  // What says where one is, and the sign-in, which itself lets only platform administrators through while the system waits (modules/auth.ts).
  const WHILE_IN_RECOVERY = ['/v1/meta', '/v1/capabilities'], SIGN_IN = ['/v1/auth/session', '/v1/auth/dev-login', '/v1/auth/refresh'];
  app.use('/v1/*', async (c, next) => {
    const waiting = WHILE_IN_RECOVERY.includes(c.req.path) ? null : await deps.recovery.waiting();
    c.set('recovery', waiting);
    if (waiting && (waiting.phase === 'restoring' || (!SIGN_IN.includes(c.req.path) && (!c.req.header('authorization')?.startsWith('Bearer ') || UNLINKED_OK.includes(c.req.path))))) throw refusal(waiting);
    await next();
  });
  app.use('/v1/*', async (c, next) => {
    const h = c.req.header('authorization');
    c.set('sessionId', null);
    // Invitation acceptance verifies the (not yet linked) identity-provider token itself. C.7.2 (C7-02): the Transition
    // route was missing here, so with a managed IdP a new institutional user was refused before reaching it.
    const unlinkedOk = UNLINKED_OK.includes(c.req.path);
    if (h?.startsWith('Bearer ') && !unlinkedOk) {
      const raw = h.slice(7);
      let p;
      // 1) Tropos session access token (issued by /v1/auth/session or /v1/auth/refresh).
      const sess = await deps.sessions.verifyAccess(raw);
      if (sess === 'revoked') throw new ApiError('unauthenticated', 'session revoked or expired');
      if (sess) {
        if (sess.method === 'dev' && deps.cfg.AUTH_MODE !== 'dev') throw new ApiError('unauthenticated', 'development sessions are not accepted here');
        p = await loadPrincipal(deps.db, sess.userId, 'session', sess.epoch, deps.now());
        if (!p) throw new ApiError('unauthenticated', 'account not found, disabled or signed out');
        if (sess.method === 'oidc' && p.memberships.some((m) => PRIVILEGED_ROLES.includes(m.role)) && !sess.mfa) {
          throw new ApiError('forbidden', 'mfa_required: privileged accounts must sign in with multi-factor authentication');
        }
        c.set('sessionId', sess.sessionId);
      } else {
        // 2) Identity-provider token (OIDC) or a demo dev token, verified directly.
        let tok: VerifiedToken;
        try { tok = await deps.auth.verify(raw); } catch {
          await recordSecurityEvent(deps, { kind: 'auth.token_rejected', ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS), detail: { path: redactPath(c.req.path) } });
          throw new ApiError('unauthenticated', 'invalid or expired token');
        }
        p = await loadPrincipal(deps.db, tok.sub, tok.kind, tok.epoch, deps.now());
        if (!p) throw new ApiError('unauthenticated', 'account not found, disabled or signed out');
        if (tok.kind === 'oidc' && p.memberships.some((m) => PRIVILEGED_ROLES.includes(m.role)) && !hasMfa(tok.amr)) {
          throw new ApiError('forbidden', 'mfa_required: privileged accounts must sign in with multi-factor authentication');
        }
      }
      const waiting = c.get('recovery');
      if (waiting) {
        if (!p.memberships.some((m) => m.role === 'platform_admin')) throw refusal(waiting);
        p = { ...p, grants: [] }; // a support access that was ended after the backup would be in force again
      }
      const tenant = c.req.header('x-tropos-tenant');
      if (tenant) {
        if (!/^ten_[a-z0-9_]+$/.test(tenant)) throw new ApiError('bad_request', 'invalid x-tropos-tenant');
        const narrowed = narrowToTenant(p, tenant);
        if (!narrowed) throw new ApiError('forbidden', 'not a member of the selected organisation');
        p = narrowed;
      }
      c.set('principal', p);
      // Per-account limit: stops one account (or a stolen token) from flooding the API from many addresses.
      const u = await userLimiter(`user:${p.userId}`);
      if (!u.ok) throw new ApiError('rate_limited', 'too many requests for this account');
    }
    await next();
    // API responses can contain personal or commercial data: never cache them in shared or browser caches.
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
  });

  registerSystem(app, deps);
  registerAuth(app, deps);
  registerSites(app, deps);
  registerCharging(app, deps, svc);
  registerSupport(app, deps);
  registerNetwork(app, deps);
  registerFleet(app, deps);
  registerFleetOnboarding(app, deps);
  registerIdentity(app, deps);
  registerAssets(app, deps);
  registerEnergyReports(app, deps);
  registerPortfolioMaintenance(app, deps);
  registerFieldEdge(app, deps);
  registerField(app, deps);
  registerEvidence(app, deps);
  registerEdge(app, deps);
  registerEnergyOnboarding(app, deps);
  registerEnergyCommissioning(app, deps);
  registerEnergyLifecycle(app, deps);
  registerStorageReconcile(app, deps);
  registerTransition(app, deps);
  registerTransitionAdmin(app, deps);
  registerEcosystemReporting(app, deps);
  registerDailySessions(app, deps);
  registerHostReports(app, deps);
  registerVehicles(app, deps);
  registerEnergy(app, deps);
  registerReports(app, deps);
  registerAdmin(app, deps);
  registerJobsAdmin(app, deps);
  registerOnboarding(app, deps);
  registerPrivacy(app, deps);
  registerOrganisationExport(app, deps);
  registerEnergyWaiting(app, deps);
  registerHomeCharging(app, deps);
  registerPlanning(app, deps);
  registerMaintenance(app, deps);
  registerDriverServices(app, deps);
  registerPayments(app, deps);
  registerReconCases(app, deps);
  registerIntegrations(app, deps);
  registerPlatform(app, deps);
  registerRecovery(app, deps);
  registerIntelligence(app, deps);
  registerEnergyServices(app, deps);
  registerRegional(app, deps);
  registerPublicData(app, deps);
  registerCsms(app, deps, createCsmsIngest(deps, svc));
  registerAccounting(app, deps);
  registerSaas(app, deps);
  registerEnergyImport(app, deps);

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'route not found', correlationId: c.get('cid') } }, 404));
  app.onError((err, c) => {
    const cid = c.get('cid') ?? 'n/a';
    if (err instanceof CapabilityDisabledError) return c.json({ error: { code: 'capability_disabled', message: err.message, correlationId: cid, details: { capability: err.capability } } }, 503);
    if (err instanceof ApiError) return c.json({ error: { code: err.code, message: err.message, correlationId: cid, details: err.details } }, err.status as 400);
    // Unique-violation on active connector → conflict, not 500.
    if ((err as { code?: string }).code === '23505') return c.json({ error: { code: 'conflict', message: 'conflicting state (already in use)', correlationId: cid } }, 409);
    // A zero byte in what was sent: PostgreSQL stores no such text. Only a request can bring one, so it is no fault of Core (C.10.7).
    if (['22021', '22P05'].includes((err as { code?: string }).code ?? '')) return c.json({ error: { code: 'bad_request', message: 'the request has characters that cannot be stored', correlationId: cid } }, 400);
    // A rule of Tropos's own database triggers (0093): its text is written for people.
    if ((err as { code?: string }).code === 'TR001') return c.json({ error: { code: 'conflict', message: String((err as Error).message).replace(/^error:\s*/i, ''), correlationId: cid } }, 409);
    deps.errors.capture(err, { cid, path: redactPath(c.req.path), method: c.req.method });
    const refused = refusedByDatabase((err as { code?: string }).code);
    if (refused) return c.json({ error: { code: 'bad_request', message: refused, correlationId: cid } }, 400);
    if (err instanceof PartAway) { c.header('retry-after', '30'); return c.json({ error: { code: 'upstream_unavailable', message: err.forPeople, correlationId: cid } }, 503); }
    return c.json({ error: { code: 'internal', message: 'internal error', correlationId: cid } }, 500);
  });
  return app;
}
