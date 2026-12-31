// Every setting of Tropos Core, its default, and the combinations that stop a deployment from starting.
import { z } from 'zod';
import { entraProblem } from './auth/entra';
import { CAPABILITIES, DEPLOYMENT_PROFILES, PROFILE_DEFAULTS, type Capability, type CapabilityMode, type DeploymentProfile } from '@tropos/shared';

// Environments (docs/20-environments.md):
//   development / test → DEMO: synthetic users and data, simulated equipment, dev sign-in allowed.
//   staging            → invited users via the managed IdP (OIDC), isolated data, simulated equipment
//                        and payments. No dev sign-in, no prototypes, shared rate limits.
//   production         → real users and approved live integrations. Refuses simulation and seeding.
//                        Disabled until REAP formally authorises it.
const Env = z.object({
  TROPOS_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  /** Where the API listens. Not set: this computer only on a developer's machine, where anybody is let in without a password; everywhere in staging and production (containers). */
  HOST: z.string().optional(),
  /** Postgres URL. When absent the API runs on embedded PGlite (demo only). */
  DATABASE_URL: z.string().optional(),
  /** PGlite data directory; omit for in-memory. */
  PGLITE_DIR: z.string().optional(),
  AUTH_MODE: z.enum(['dev', 'oidc']).default('dev'),
  /** HS256 secret for dev tokens (demo only). */
  DEV_AUTH_SECRET: z.string().default('dev-only-insecure-secret-change-me-0000'),
  OIDC_ISSUER: z.string().optional(),
  OIDC_AUDIENCE: z.string().optional(),
  OIDC_JWKS_URL: z.string().optional(),
  /** Public OAuth client id used by the web apps / Driver for authorization-code + PKCE (not a secret). */
  OIDC_CLIENT_ID: z.string().optional(),
  /** Invitation acceptance requires the IdP's `email_verified: true` (C.4.6). Set `implied` ONLY for an approved IdP
   *  that issues verified addresses alone and omits the claim; record that approval in the deployment runbook. An
   *  explicit `email_verified: false` is refused in both modes. */
  OIDC_EMAIL_VERIFIED: z.enum(['required', 'implied']).default('required'),
  /** HS256 secret for Tropos session (access) tokens. ≥32 random chars outside demo. */
  SESSION_SECRET: z.string().default('dev-only-session-secret-change-me-000000'),
  /** Previous session secret, accepted for verification only while rotating (remove after one access-token TTL). */
  SESSION_SECRET_PREVIOUS: z.string().optional(),
  ACCESS_TOKEN_TTL_S: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:5174,http://localhost:3000,http://localhost:19006,http://127.0.0.1:8081,http://127.0.0.1:19006,http://127.0.0.1:5174'),
  /** Simulated adapters and sandbox endpoints. Derived from the capability modes when unset; refused in production. */
  SIMULATION: z.enum(['on', 'off']).optional(),
  /** Deployment profile (docs/52-capabilities.md). Required in production; defaults to sandbox (dev/test) or beta_staging (staging). */
  DEPLOYMENT_PROFILE: z.enum(DEPLOYMENT_PROFILES).optional(),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().default(300),
  /** Site-host views: below this many sessions in a period, counts/energy/utilisation are suppressed
   *  (provisional default 5 — REAP to approve; docs/19-privacy.md §5). Money owed to the host is not suppressed. */
  HOST_REPORT_MIN_SESSIONS: z.coerce.number().int().min(1).max(50).default(5),
  RATE_LIMIT_PER_USER_PER_MIN: z.coerce.number().int().min(10).default(600),
  /** Credential presentations (sign-in, token exchange, invitation accept) per IP per minute. */
  /** Reverse proxies in front of the API that append X-Forwarded-For (0 = use the socket address;
   *  the header is then ignored, so clients cannot spoof their address to dodge rate limits). */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(20),
  /** memory = single instance (demo); postgres = shared across instances (staging/production). */
  RATE_LIMIT_STORE: z.enum(['memory', 'postgres']).default('memory'),
  AUTO_SEED: z.enum(['on', 'off']).default('on'),
  /** Background engine (session progression, payment outbox, heartbeats, jobs). */
  ENGINE: z.enum(['on', 'off']).default('on'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Optional HTTPS endpoint receiving error reports (Sentry-compatible relay or webhook). */
  ERROR_REPORT_URL: z.string().optional(),
  /** Optional HTTPS endpoint receiving alerts (health degraded, dead jobs, outbox failures). */
  ALERT_WEBHOOK_URL: z.string().optional(),
  /** Object storage for documents and images. */
  OBJECT_STORAGE: z.enum(['local', 's3']).default('local'),
  OBJECT_STORAGE_DIR: z.string().default('.data/objects'),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  // C.9.6.1 (C961-05): set to if-match only after verifying the provider refuses a DELETE whose If-Match ETag does not
  // match (HTTP 412). Until then, destructive orphan reconciliation is refused on S3.
  S3_CONDITIONAL_DELETE: z.enum(['unverified', 'if-match']).default('unverified'),
  /** C.10.8: how files are encrypted at rest. AES256 asks for it with every file, and a provider that does not know the request
   *  refuses the file (Cloudflare R2). provider-default does not ask: only for a provider whose documentation says that it encrypts
   *  everything without being asked, checked by a person (docs/78 §1). */
  S3_SERVER_SIDE_ENCRYPTION: z.enum(['AES256', 'provider-default']).default('AES256'),
  // C.9R RC-08: destructive orphan reconciliation (deleting objects) is a separate, explicit operator decision. A store
  // request already sent cannot be recalled, so a frozen executor could still delete late; outside development and
  // test it is therefore OFF unless set to enabled. Dry runs, reviews and inspection-only recovery stay available.
  STORAGE_RECONCILE_DESTRUCTIVE: z.enum(['enabled', 'disabled']).optional(),
  /** C.10.6 (B29): dry-run = once a day, look for stored files without a record, write it to the audit log and alert. Deletes nothing. */
  STORAGE_RECONCILE_SCHEDULE: z.enum(['off', 'dry-run']).default('off'),
  /** Signing secret for payment-provider webhooks (simulator uses a fixed dev value). */
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-only-webhook-secret-change-me-0000'),
  /** Upload malware scanning: none (documents marked not_scanned) | clamav (clamd INSTREAM). Required in production. */
  UPLOAD_SCANNER: z.enum(['none', 'clamav']).default('none'),
  // C.7.3 transactional messages. `log` (development and test only) records redacted metadata and never sends; `off`
  // sends nothing and marks messages not_configured. A real provider adapter is added when one is chosen (DEC-C6-01).
  MAIL_PROVIDER: z.enum(['off', 'log', 'smtp']).optional(),
  // C.9.0.13: provider-neutral SMTP (any transactional e-mail provider). Credentials are secrets; TLS is mandatory outside
  // development. Not enabled anywhere until REAP chooses a provider and sending domain (DEC-C6-01).
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURITY: z.enum(['starttls', 'tls', 'none']).default('starttls'),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default('Tropos Systems <no-reply@tropos.example.invalid>'),
  MAIL_RATE_PER_RECIPIENT_HOUR: z.coerce.number().int().min(1).max(100).default(5),
  MAIL_RATE_PER_SCOPE_HOUR: z.coerce.number().int().min(1).max(10_000).default(200),
  // Public addresses of the web apps, used to build links in messages (https outside the demo).
  WEB_URL_TRANSITION: z.string().url().default('http://localhost:5176'),
  WEB_URL_OPERATIONS: z.string().url().default('http://localhost:3000'),
  WEB_URL_ENERGY: z.string().url().default('http://localhost:5174'),
  /** Institutional (aggregate) reports: include synthetic (simulated) records, labelled and never official?
   *  Default: on in demo/test only, off elsewhere. Production refuses on (Phase 6 WS3). */
  REPORTS_INCLUDE_SYNTHETIC: z.enum(['on', 'off']).optional(),
  /** Cross-product reporting (C.5.5): consenting organisations' Operations/Energy aggregates offered to a jurisdiction's
   *  institutions for review. Off by default everywhere; production refuses on until an approved integration plan exists. */
  CROSS_PRODUCT_REPORTING: z.enum(['off', 'on']).default('off'),
  // C.7.1: how revised releases of an already released year are treated (docs/75 §4). `frozen` until DEC-C5-01 approves a method.
  CONTRIBUTION_REVISIONS: z.enum(['frozen', 'assessed']).default('frozen'),
  // C.9.0.9B: set ONLY by deploy/compose.staging.local.yml and the CI smoke (a disposable local database without TLS).
  // A real staging deployment must not set it; production refuses it.
  TROPOS_REHEARSAL: z.enum(['local']).optional(),
  /** Erasing a person's data for good (docs/19). `off` until REAP has decided who approves it and when (OA-C963-02): people can ask,
   *  administrators see every request and can decline it, and an approval is refused. */
  PRIVACY_ERASURE: z.enum(['off', 'on']).default('off'),
  /** The copy of an organisation's records (docs/112). `synthetic`: for invented organisations, refused in production. There is no `on` until REAP and
   *  counsel have decided what a customer receives and who may ask for it (D11, OA-C11B-01). */
  ORGANISATION_EXPORT: z.enum(['off', 'synthetic']).default('off'),
  // C.8.6 Tropos Intelligence (docs/83). `off` everywhere by default; `mock` is the in-process test provider (no network,
  // no cost) for development and staging rehearsal. External providers are NOT implemented in this phase: adding one
  // needs REAP approval, a data-processing review and a budget (docs/84 AI governance).
  AI_PROVIDER: z.enum(['off', 'mock', 'anthropic']).default('off'),
  // C.9.0.10A: an external provider also needs the owner's recorded approval (docs/84), a key and an approved model.
  AI_EXTERNAL_APPROVED: z.enum(['no', 'yes']).default('no'),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.enum(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']).default('claude-opus-5-5'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
  AI_RATE_PER_TENANT_MIN: z.coerce.number().int().min(1).max(600).default(10),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().default(3310),
  /** Read-only energy vendor polling. Off by default everywhere; turn on per environment once a
   *  connection's credentials are authorised (docs/06-integrations.md). Never sends commands. */
  ENERGY_CONNECTORS: z.enum(['off', 'on']).default('off'),
  SOLAREDGE_BASE_URL: z.string().url().default('https://monitoringapi.solaredge.com'),
  /** Huawei northbound base URL is region-specific (given with the northbound account); no default host is assumed. */
  HUAWEI_BASE_URL: z.string().url().default('https://huawei-northbound.invalid'),
  /** Allow enabling connectors built to unconfirmed vendor specifications (testing only; refused in production). */
  ALLOW_UNVERIFIED_CONNECTORS: z.enum(['off', 'on']).default('off'),
  /** Charger path: the simulator, or a CSMS (CitrineOS) adapter built to its source but not yet verified live. */
  CHARGING_ADAPTER: z.enum(['sim', 'citrineos']).default('sim'),
  CITRINEOS_BASE_URL: z.string().url().default('http://citrineos.invalid'),
  CITRINEOS_TENANT_ID: z.coerce.number().int().positive().default(1),
  /** Base URL CitrineOS uses to reach Tropos for command callbacks (private network). */
  CSMS_CALLBACK_BASE_URL: z.string().url().optional(),
  ALLOW_UNVERIFIED_CSMS: z.enum(['off', 'on']).default('off'),
  /** Entitlements (docs/49): enforce refuses unlicensed new units; report allows them and alerts. Default: enforce in production. */
  ENTITLEMENT_MODE: z.enum(['enforce', 'report']).optional(),
  /** Days after a past-due period end during which new licensed units may still be added (REAP to approve). */
  ENTITLEMENT_GRACE_DAYS: z.coerce.number().int().min(0).max(90).default(14),
  /** PostgreSQL pool size per process and per-statement timeout. */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(30_000),
  /** Graceful shutdown: time allowed for in-flight requests after readiness turns 503. */
  SHUTDOWN_GRACE_MS: z.coerce.number().int().min(0).max(120_000).default(10_000),
  // C.9.3.3: behind a health-checking load balancer (two API replicas), readiness turns 503 first and the process keeps
  // serving for this long, so the balancer removes it before it starts refusing requests. 0 = single replica (no wait).
  SHUTDOWN_DELAY_MS: z.coerce.number().int().min(0).max(60_000).default(0),
  /** Run migrations when the API starts (demo convenience). In staging/production the migrate job does it. */
  MIGRATE_ON_START: z.enum(['on', 'off']).optional(),
});

type RawConfig = z.infer<typeof Env>;
export type Config = Omit<RawConfig, 'HOST' | 'SIMULATION' | 'DEPLOYMENT_PROFILE' | 'ENTITLEMENT_MODE' | 'REPORTS_INCLUDE_SYNTHETIC'> & {
  HOST: string;
  ENTITLEMENT_MODE: 'enforce' | 'report';
  REPORTS_INCLUDE_SYNTHETIC: 'on' | 'off';
  SIMULATION: 'on' | 'off';
  DEPLOYMENT_PROFILE: DeploymentProfile;
  /** Resolved mode of every subsystem (profile defaults + CAP_<NAME> overrides), validated. */
  CAPS: Record<Capability, CapabilityMode>;
};

const MODES = ['off', 'simulated', 'live'] as const;

/** Resolve capability modes for an environment and refuse unsafe combinations. Exported for tests and docs. */
export function resolveCapabilities(env: NodeJS.ProcessEnv, c: RawConfig): { profile: DeploymentProfile; caps: Record<Capability, CapabilityMode>; simulation: 'on' | 'off' } {
  if (c.TROPOS_ENV === 'production' && !c.DEPLOYMENT_PROFILE) throw new Error('DEPLOYMENT_PROFILE is required in production (energy_production, operations_production or full_production)');
  const profile: DeploymentProfile = c.DEPLOYMENT_PROFILE ?? (c.TROPOS_ENV === 'staging' ? 'beta_staging' : 'sandbox');
  if (c.TROPOS_ENV === 'production' && !profile.endsWith('_production')) throw new Error(`DEPLOYMENT_PROFILE=${profile} is not a production profile`);
  const caps = { ...PROFILE_DEFAULTS[profile] };
  for (const cap of CAPABILITIES) {
    const v = env[`CAP_${cap.toUpperCase()}`];
    if (v == null || v === '') continue;
    if (!(MODES as readonly string[]).includes(v)) throw new Error(`CAP_${cap.toUpperCase()} must be off, simulated or live`);
    caps[cap] = v as CapabilityMode;
  }
  const internal: Capability[] = ['energy_services', 'fleet', 'wallets', 'subscriptions', 'notifications', 'reporting', 'platform_admin'];
  for (const cap of internal) if (caps[cap] === 'simulated') throw new Error(`${cap} has no simulated mode (off or live)`);
  const prod = c.TROPOS_ENV === 'production';
  const simulated = CAPABILITIES.filter((k) => caps[k] === 'simulated');
  if (prod && c.ORGANISATION_EXPORT !== 'off') throw new Error('ORGANISATION_EXPORT=synthetic is refused in production: what a customer receives is not decided yet (docs/112)');
  if (prod && simulated.length) throw new Error(`simulated capabilities are not allowed in production: ${simulated.join(', ')}`);
  // Live integrations exist only where a verified adapter does. Never fall back to simulation.
  if (caps.payments === 'live') throw new Error('payments=live: no payment provider has been verified and certified yet (docs/21); use off (or simulated outside production)');
  if (caps.telematics === 'live') throw new Error('telematics=live: no telematics provider is implemented yet (docs/23); use off (or simulated outside production)');
  if (caps.charging === 'live' && c.CHARGING_ADAPTER !== 'citrineos') throw new Error('charging=live requires CHARGING_ADAPTER=citrineos (and a verified CSMS)');
  if (caps.charging === 'simulated' && c.CHARGING_ADAPTER !== 'sim') throw new Error('charging=simulated requires CHARGING_ADAPTER=sim');
  if (caps.charging === 'off' && c.CHARGING_ADAPTER !== 'sim') throw new Error('CHARGING_ADAPTER is set but charging is off');
  if (caps.wallets !== 'off' && caps.payments === 'off') throw new Error('wallets require payments (wallet top-ups go through the payment provider)');
  if (caps.subscriptions !== 'off' && caps.platform_admin === 'off') throw new Error('subscriptions are administered by platform administrators: platform_admin must be live');
  const simulation = c.SIMULATION ?? (simulated.length ? 'on' : 'off');
  if (simulation === 'off' && simulated.length) throw new Error(`SIMULATION=off conflicts with simulated capabilities: ${simulated.join(', ')}`);
  return { profile, caps, simulation };
}
export type Profile = 'demo' | 'staging' | 'production';
export const profileOf = (c: Pick<Config, 'TROPOS_ENV'>): Profile => (c.TROPOS_ENV === 'staging' ? 'staging' : c.TROPOS_ENV === 'production' ? 'production' : 'demo');

const weak = (s: string) => s.length < 32 || s.startsWith('dev-only');

/** Every setting Tropos Core reads through this schema (used to keep .env.example and docs/57 complete). */
export const SETTINGS = Object.keys(Env.shape);

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  // `NAME=` without a value means "not set": the default applies, and the checks below judge the default. .env.example is
  // written that way. TROPOS_ENV is the exception: a blank one is refused, because its default is the open demo profile.
  const env = Object.fromEntries(Object.entries(source).filter(([k, v]) => v !== '' || k === 'TROPOS_ENV')) as NodeJS.ProcessEnv;
  const raw = Env.parse(env);
  const r = resolveCapabilities(env, raw);
  const c: Config = { ...raw, HOST: raw.HOST ?? (profileOf(raw) === 'demo' && !env.REPL_ID ? '127.0.0.1' : '0.0.0.0'), SIMULATION: r.simulation, DEPLOYMENT_PROFILE: r.profile, CAPS: r.caps, ENTITLEMENT_MODE: raw.ENTITLEMENT_MODE ?? (profileOf(raw) === 'demo' ? 'report' : 'enforce'), // C.9.1: staging enforces too
    REPORTS_INCLUDE_SYNTHETIC: raw.REPORTS_INCLUDE_SYNTHETIC ?? (profileOf(raw) === 'demo' ? 'on' : 'off'),
    MAIL_PROVIDER: raw.MAIL_PROVIDER ?? (profileOf(raw) === 'demo' ? 'log' : 'off') };
  const profile = profileOf(c);
  if (profile !== 'demo') {
    // Development sign-in, automatic demo accounts and role switching are demo-only.
    if (c.AUTH_MODE === 'dev') throw new Error(`AUTH_MODE=dev is not allowed in ${c.TROPOS_ENV}: use the managed identity provider (AUTH_MODE=oidc)`);
    if (!c.DATABASE_URL) throw new Error(`DATABASE_URL is required in ${c.TROPOS_ENV} (managed PostgreSQL)`);
    if (weak(c.SESSION_SECRET)) throw new Error(`Set a strong SESSION_SECRET (≥32 random characters) in ${c.TROPOS_ENV}`);
    if (c.SESSION_SECRET_PREVIOUS && weak(c.SESSION_SECRET_PREVIOUS)) throw new Error('SESSION_SECRET_PREVIOUS must also be a strong secret');
    if (c.AUTH_RATE_LIMIT_PER_MIN > 60) throw new Error(`AUTH_RATE_LIMIT_PER_MIN above 60 is only allowed in demo/test (credential stuffing protection)`);
    if (c.RATE_LIMIT_STORE !== 'postgres') throw new Error(`RATE_LIMIT_STORE=postgres is required in ${c.TROPOS_ENV} (shared across instances)`);
    if (c.OBJECT_STORAGE === 's3' && !c.S3_BUCKET) throw new Error('S3_BUCKET is required when OBJECT_STORAGE=s3');
    if (c.MAIL_PROVIDER === 'log') throw new Error(`MAIL_PROVIDER=log is for development and test only, not ${c.TROPOS_ENV}`);
    if (c.MAIL_PROVIDER === 'smtp' && c.SMTP_SECURITY === 'none') throw new Error(`SMTP_SECURITY=none is not allowed in ${c.TROPOS_ENV}: use starttls or tls`);
    // Links in sent messages must be https outside the demo (checked whenever a sending provider is configured).
    if (c.MAIL_PROVIDER !== 'off') for (const k of ['WEB_URL_TRANSITION', 'WEB_URL_OPERATIONS', 'WEB_URL_ENERGY'] as const)
      if (!c[k].startsWith('https://')) throw new Error(`${k} must be an https:// address in ${c.TROPOS_ENV} (links in messages)`);
  }
  if (c.CHARGING_ADAPTER === 'citrineos' && c.ALLOW_UNVERIFIED_CSMS !== 'on') throw new Error('CHARGING_ADAPTER=citrineos is not verified against a live CSMS yet: set ALLOW_UNVERIFIED_CSMS=on (staging/test only)');
  if (profile === 'production') {
    if (c.SIMULATION === 'on') throw new Error('SIMULATION=on is not allowed in production');
    if (c.ALLOW_UNVERIFIED_CONNECTORS === 'on') throw new Error('ALLOW_UNVERIFIED_CONNECTORS is not allowed in production');
    if (c.ALLOW_UNVERIFIED_CSMS === 'on') throw new Error('ALLOW_UNVERIFIED_CSMS is not allowed in production');
    if (c.REPORTS_INCLUDE_SYNTHETIC === 'on') throw new Error('REPORTS_INCLUDE_SYNTHETIC=on is not allowed in production (synthetic data must never enter an official report)');
    if (c.CROSS_PRODUCT_REPORTING === 'on') throw new Error('CROSS_PRODUCT_REPORTING=on is not allowed in production without an approved commercial-to-government reporting plan');
    if (c.UPLOAD_SCANNER === 'none') throw new Error('UPLOAD_SCANNER=clamav is required in production (uploads must be malware-scanned)');
    if (c.AUTO_SEED === 'on') throw new Error('AUTO_SEED=on is not allowed in production');
    if (c.AI_PROVIDER === 'mock') throw new Error('AI_PROVIDER=mock is for development and staging rehearsal only, not production');
    if (c.CAPS.payments !== 'off' && weak(c.PAYMENT_WEBHOOK_SECRET)) throw new Error('Set PAYMENT_WEBHOOK_SECRET in production');
  }
  if (c.AUTH_MODE === 'oidc' && (!c.OIDC_ISSUER || !c.OIDC_JWKS_URL)) throw new Error('OIDC_ISSUER and OIDC_JWKS_URL required for AUTH_MODE=oidc');
  // Without an audience a token that the provider made for any other application would be accepted here (Stage 6A).
  if (c.AUTH_MODE === 'oidc' && profile !== 'demo' && !c.OIDC_AUDIENCE) throw new Error(`OIDC_AUDIENCE is required in ${c.TROPOS_ENV}: only tokens that were made for Tropos may be accepted`);
  const entra = c.AUTH_MODE === 'oidc' ? entraProblem(c) : null; if (entra) throw new Error(entra);
  // C.9.0.9B: staging and production talk to managed PostgreSQL over TLS. Only an explicit local rehearsal may skip it, so the
  // rehearsal override (a local database container) cannot be deployed as real staging by accident.
  if (c.MAIL_PROVIDER === 'smtp' && (!c.SMTP_HOST || !c.SMTP_USER || !c.SMTP_PASSWORD)) throw new Error('MAIL_PROVIDER=smtp needs SMTP_HOST, SMTP_USER and SMTP_PASSWORD');
  if (c.AI_PROVIDER === 'anthropic') {
    if (c.AI_EXTERNAL_APPROVED !== 'yes') throw new Error('AI_PROVIDER=anthropic needs AI_EXTERNAL_APPROVED=yes, recorded only after REAP approves the provider, budget and data rules (docs/84)');
    if (!c.ANTHROPIC_API_KEY || c.ANTHROPIC_API_KEY.length < 20) throw new Error('AI_PROVIDER=anthropic needs ANTHROPIC_API_KEY (server-side secret)');
  }
  if (c.TROPOS_REHEARSAL && profile === 'production') throw new Error('TROPOS_REHEARSAL is for local rehearsals and CI only, never production');
  if ((profile === 'staging' || profile === 'production') && c.DATABASE_URL && !c.TROPOS_REHEARSAL) {
    // C.9.1 (DEP-05): only verify-full. node-postgres treats require/verify-ca as verify-full today, but its own security
    // warning says they adopt libpq semantics (no certificate or hostname check for `require`) in pg v9, and
    // uselibpqcompat=true gives those weaker semantics now. Accepting only verify-full keeps certificate AND hostname
    // verification whatever the driver version. The provider's CA goes in sslrootcert= (docs/90).
    const q = (() => { try { return new URL(c.DATABASE_URL!).searchParams; } catch { return null; } })();
    if (q?.get('sslmode') !== 'verify-full') throw new Error(`DATABASE_URL must use sslmode=verify-full in ${c.TROPOS_ENV} (certificate and hostname verification; add sslrootcert= for the provider's CA). A local rehearsal sets TROPOS_REHEARSAL=local`);
    if ((q.get('uselibpqcompat') ?? '').toLowerCase() === 'true') throw new Error(`DATABASE_URL must not set uselibpqcompat=true in ${c.TROPOS_ENV} (it weakens TLS verification)`);
  }
  // C.9.1 (DEP-04): a genuine staging deployment cannot run with security controls switched off by an environment override.
  // Only a named local rehearsal (TROPOS_REHEARSAL=local, refused in production) may relax storage and entitlements.
  if (profile === 'staging' || profile === 'production') {
    if (c.UPLOAD_SCANNER !== 'clamav') throw new Error(`UPLOAD_SCANNER=clamav is required in ${c.TROPOS_ENV} (uploads must be malware-scanned before they can be downloaded)`);
    if (!c.TROPOS_REHEARSAL) {
      if (c.OBJECT_STORAGE !== 's3') throw new Error(`OBJECT_STORAGE=s3 is required in ${c.TROPOS_ENV} (private, versioned object storage; local disk is for rehearsals)`);
      if (c.ENTITLEMENT_MODE !== 'enforce') throw new Error(`ENTITLEMENT_MODE=enforce is required in ${c.TROPOS_ENV} (subscriptions and limits must be enforced, not only reported)`);
      if (c.AUTO_SEED === 'on') throw new Error(`AUTO_SEED=on is not allowed in ${c.TROPOS_ENV} (no synthetic demonstration accounts)`);
    }
  }
  return c;
}
