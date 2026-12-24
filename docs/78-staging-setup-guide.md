# Staging setup guide for REAP (Phase C.7.6)

**For a developer who does not know Tropos: [110](110-private-staging-one-page.md), the whole way on one page with the commands.** This guide explains the choices behind it.

This guide takes REAP from no infrastructure to a running, owner-controlled **staging** environment for its products. It is a practical companion to `67-deployment-runbook.md` (provider choice, required services, release and rollback), `42-deployment.md` and `20-environments.md`.

**Nothing here has been provisioned.** No account, domain, certificate or paid service exists. Every step marked **REAP** needs an account in REAP's name and REAP's approval. Engineering must not create or pay for anything without written approval.

**Mock or live.** Staging runs with real sign-in, a real database and real storage. Everything that touches equipment or money stays simulated:

| Part | Staging state | How to tell |
|---|---|---|
| Identity provider | **Live** (REAP's chosen IdP); the mock IdP is for CI only | `/v1/meta` → `authMode: "oidc"` |
| PostgreSQL, object storage, ClamAV | **Live** (REAP's accounts) | `cli.mjs verify` |
| Transactional e-mail | **Off** until a provider is chosen (DEC-C6-01); messages are recorded as `not_configured` | Operations → platform console → Messages: "none configured" |
| Chargers (OCPP / CitrineOS) | **Simulated** (`DEPLOYMENT_PROFILE=beta_staging`) | `/v1/meta` capabilities `charging: simulated` |
| Payments | **Simulated** (sandbox provider in code; no money moves) | capabilities `payments: simulated` |
| Vehicle telematics | **Simulated** | capabilities |
| Inverter connectors (Huawei, SolarEdge) | **Off** (`ENERGY_CONNECTORS=off`) until a test plan is authorised | Energy → connectors: polling disabled |
| Cross-product reporting | **Off** (`CROSS_PRODUCT_REPORTING=off`; production refuses on) | `/v1/meta` |
| Tropos Transition | **Off** unless the institutional pilot is authorised (`CAP_TRANSITION_MRV=live` + compose profile) | `/v1/transition/*` → 503 |
| Public data (World Bank, NASA POWER, Open Charge Map) | Approved snapshots only | Transition and Driver labels |

## 1. Infrastructure requirements

| Item | Minimum for staging | Notes |
|---|---|---|
| Container host | 1 VM, 4 vCPU, 8 GB RAM, 80 GB SSD (Ubuntu 24.04 LTS), or a managed container platform | ClamAV needs about 1.5 GB RAM, and staging refuses to run without it |
| PostgreSQL 16 | Managed, with point-in-time recovery and TLS; 1 vCPU, 2 GB | Two logins, neither a superuser, so row-level security applies (`deploy/managed-db-setup.sql`) |
| Object storage | S3-compatible private bucket, encryption at rest, versioning | For uploaded documents and reports. Tropos asks for encryption with every file, and **not every provider accepts that request**: Cloudflare R2 marks the header as [unsupported](https://developers.cloudflare.com/r2/api/s3/api/). See below |
| Identity provider | OIDC with MFA, authorization code + PKCE | See §5 |
| DNS | A domain REAP controls | See §7 |
| Backups | A **second** location (another provider or account) for logical copies | See §13 |

**Choosing the object storage.** Four things, all looked at by `cli.mjs verify` with a file it writes and removes:

| | Needed for staging | If the provider cannot |
|---|---|---|
| Accepts `x-amz-server-side-encryption: AES256` | Yes | Only when its documentation says that it always encrypts: `S3_SERVER_SIDE_ENCRYPTION=provider-default`. A person confirms that; the program cannot see it |
| Refuses to read without a signature | Yes | Do not use it |
| Keeps earlier versions of a file | Yes | Do not use it: a deletion or an overwrite could not be taken back |
| Honours a deletion that is bound to a version (HTTP 412) | No | `S3_CONDITIONAL_DELETE=unverified` stays; the clean-up of files without a record only reports (OA-C961-02) |

**With Dokploy** (self-hosted PaaS on the VM):
1. Install it on the VM (`curl -sSL https://dokploy.com/install.sh | sh`, as its documentation says; review the script first).
2. Create a project named `tropos-staging` with a **Docker Compose** application.
3. Point it at this repository's `deploy/compose.staging.yml`, with `TROPOS_IMAGE=<registry>/tropos@sha256:<digest>` of the published image.
4. Dokploy's Traefik terminates TLS: add a domain per web service in its UI. Otherwise use `deploy/Caddyfile.example`.
5. Do **not** use Dokploy's bundled database for anything but a throwaway rehearsal. Use managed PostgreSQL with PITR.

## 2. Environment variables

Start from `deploy/staging.env.example`; every variable is described there and in `docs/handbook/09-deployment.md`. Grouped:

| Group | Variables |
|---|---|
| Profile | `TROPOS_ENV=staging`, `DEPLOYMENT_PROFILE=beta_staging`, `AUTO_SEED=off`, `REPORTS_INCLUDE_SYNTHETIC=off` |
| Database | `DATABASE_URL` and `MIGRATION_DATABASE_URL` (`?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`), `PG_CA_CERT` |
| Image and host names | `TROPOS_IMAGE` (by digest), `HOST_OPERATIONS`, `HOST_ENERGY`, and `HOST_TRANSITION`, `HOST_FIELD`, `HOST_EDGE` when chosen |
| Identity | `AUTH_MODE=oidc`, `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID`; `OIDC_CLIENT_SECRET` on the **web servers only**, if the client is confidential; `OIDC_EMAIL_VERIFIED` (keep `required` unless REAP approves otherwise) |
| Sessions | `SESSION_SECRET`, `SESSION_SECRET_PREVIOUS` (rotation) |
| Network | `TRUSTED_PROXY_HOPS` (proxy + web server = 2), `CORS_ORIGINS` (only if the Driver web build calls the API cross-origin), `HSTS=on` on web servers |
| Storage and scanning | `OBJECT_STORAGE=s3`, `S3_*`, `AWS_*`, `UPLOAD_SCANNER=clamav`, `CLAMAV_HOST` |
| Messages | `MAIL_PROVIDER=off`, `MAIL_FROM`, `WEB_URL_OPERATIONS`, `WEB_URL_ENERGY`, `WEB_URL_TRANSITION` |
| Observability | `ERROR_REPORT_URL`, `ALERT_WEBHOOK_URL`, `LOG_LEVEL=info` |
| Features | `CAP_TRANSITION_MRV` (off), `ENERGY_CONNECTORS` (off), `CROSS_PRODUCT_REPORTING` (off) |

The API **refuses to start** on unsafe values, so a mistake shows at deploy time, not in use. It refuses development sign-in, a missing database, weak secrets, an in-memory rate limiter, and the development mail provider.

## 3. Secret management

- Secrets live only in the platform's secret store (Dokploy environment secrets, or the cloud provider's secret manager). Never put them in the repository or in a committed `.env` file; `npm run check:secrets` and CI block common patterns.
- Generate each secret with `openssl rand -base64 48`: `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `POSTGRES_PASSWORD`, `POSTGRES_ADMIN_PASSWORD`.
- **Rotation of `SESSION_SECRET`:** move the old value to `SESSION_SECRET_PREVIOUS`, then set the new one. Sessions survive. Queued invitation e-mails do not: their links fail and must be renewed (by design).
- REAP holds the administrator credentials for every account. Engineers get least-privilege access, which is revoked when they leave.

## 4. Database provisioning

1. **REAP:** create a managed PostgreSQL 16 instance with PITR and TLS.
2. As the provider's admin user, run `deploy/managed-db-setup.sql`. It creates the `tropos` database, the **non-superuser, non-BYPASSRLS** schema owner `tropos_owner` and the separate runtime login `tropos_runtime`, with their rights. The administrator needs `CREATEROLE` and `CREATEDB`, not a superuser; the passwords come from the environment, and it must end with 0 ([110 §4](110-private-staging-one-page.md#4-first-deployment)).
3. `MIGRATION_DATABASE_URL=postgres://tropos_owner:<password>@<host>:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt` (the migrate job only) and `DATABASE_URL=postgres://tropos_runtime:<password>@<host>:5432/tropos?…` (the API and worker; same TLS parameters).
4. The same file makes the roles without a login, `tropos_app` (requests), `tropos_system` (system paths) and `tropos_evidence_custodian`, before the first migration, so nothing has to be granted by hand afterwards (C.11A). Staging and production refuse to start as the owner.
5. `cli.mjs verify` checks all of this: no login is superuser or BYPASSRLS, the runtime login owns nothing and cannot create objects, TLS is on, RLS is active, and migrations match their checksums.

## 5. Identity-provider configuration

REAP chooses the provider (DEC-C4-01). Any OIDC provider with MFA and PKCE works; no vendor is assumed. Configure:

| Setting | Value |
|---|---|
| Application type | Web application, **authorization code with PKCE** |
| Redirect URIs (exact) | `https://<operations host>/auth/callback`, `https://<energy host>/`, `https://<transition host>/`, `https://<field host>/` |
| Scopes | `openid profile email` |
| Claims | `sub`, `email`, `email_verified` (true only for verified addresses), and `amr` including an MFA method for multi-factor sign-ins |
| Token audience | An API audience, set as `OIDC_AUDIENCE` (the web servers then send the access token); or none (the ID token is sent, audience = client id) |
| MFA | **Required** for platform administrators, organisation administrators and charge operators (Tropos refuses them without an MFA `amr`) |
| `prompt=login` | Must be supported: invitations ask for a fresh sign-in |
| Self-service sign-up | **Off**: access is by invitation only |

Then bootstrap the first platform administrator: `node services/core-api/dist/cli.mjs bootstrap-admin <email>`. Share the one-time link securely; the person signs in with MFA and accepts.

The browser journey for this, including new institutional users, is tested end to end against the mock provider (`npm run test:e2e:oidc`). Repeat it in staging against the real provider before inviting anyone else.

## 6. Transactional e-mail configuration

E-mail stays off until a provider is chosen. The steps, DNS records (SPF, DKIM, DMARC), credentials and remaining engineering are in `77-transactional-communications.md` §3. Until then, administrators send invitation links by another secure channel. In staging, the platform administrator can **renew** an invitation, but the link is not displayed outside the sandbox. This is the main reason e-mail delivery is a closed-beta blocker.

## 7. Domain and DNS configuration

**REAP** registers or chooses a domain (none is purchased by engineering) and creates:

| Record | Name (example) | Points to |
|---|---|---|
| A / AAAA | `operations.staging.<domain>` | Staging host or load balancer |
| A / AAAA | `energy.staging.<domain>` | Same |
| A / AAAA | `transition.staging.<domain>` | Same (only when Transition is enabled) |
| A / AAAA | `field.staging.<domain>`, `edge.staging.<domain>` | Same (only when Field or gateways are chosen, [103](103-field-edge-staging-package.md)) |
| — | `api.staging.<domain>` | **Not in this phase:** the API has no public address ([80 §1](80-dokploy-staging-package.md#1-topology)) |
| CAA (optional) | `<domain>` | `0 issue "letsencrypt.org"` (or the certificate authority used) |
| SPF, DKIM, DMARC | `<sending domain>` | When e-mail is activated (doc 77) |

## 8. TLS

- Caddy (`deploy/Caddyfile.example`) or Dokploy's Traefik obtain certificates automatically once DNS resolves to the host. A managed load balancer uses a managed certificate.
- Set `HSTS=on` on the web servers (they send `Strict-Transport-Security`).
- `TRUSTED_PROXY_HOPS` must equal the number of proxies in front of the API: TLS proxy + web server = 2. Otherwise client addresses (rate limits, audit) are wrong.
- `cli.mjs verify --url https://<host>` checks HTTPS, HSTS and that the certificate has more than 14 days left.

## 9. Database migrations

- Migrations are additive and checksummed. Startup refuses an edited applied migration.
- Before each release: `npm run db:preflight -- <DATABASE_URL>` (read-only checks; exit 1 = stop).
- Then run the one-shot `migrate` service (`node services/core-api/dist/cli.mjs migrate`) **before** starting the new API.
- Whether the image before still runs on the new schema is recorded for each migration, and its own `/readyz` says it ([42](42-deployment.md#versions-and-rollback)).

## 10. Deployment order

1. Backup (`scripts/db-backup.sh`, `scripts/objects-backup.sh`); record the backup id.
2. Preflight, then `migrate`.
3. API replicas (`ENGINE=off`).
4. **Exactly one** worker (`ENGINE=on`): jobs, message delivery, retention, audit sealing.
5. Web servers: Operations, Energy, then Transition (only with its profile).
6. `cli.mjs verify --url … --send-test-alert`.
7. The browser checks in §11.

## 11. Health checks

| Check | Expected |
|---|---|
| `GET /healthz` (API) | 200 while the process is up |
| `GET /readyz` (API) | 200 when the database is reachable and migrations match; 503 while draining |
| `GET /healthz` (each web server) | 200 with the profile |
| `GET /v1/meta` | `authMode: "oidc"`, the expected capabilities, `build` = the deployed git SHA |
| Worker heartbeat | `/readyz` reports the engine's last tick. Alert if it is more than 5 minutes old |
| Browser | Sign in on each app; accept a test invitation; a platform administrator sees Messages and Failed jobs empty or explained |

`scripts/staging-smoke.mjs` automates the API-side checks against a staging database.

## 12. Monitoring

- `ERROR_REPORT_URL`: an error-reporting ingest endpoint. Without it `verify` fails in staging.
- `ALERT_WEBHOOK_URL`: a chat or on-call webhook. It receives dead jobs, payment reconciliation mismatches, stale charger transactions and monitor failures. `verify --send-test-alert` proves it.
- Watch:
  - `/readyz`, every minute, from an external uptime monitor;
  - the platform console's **Failed jobs** and **Messages** panels, daily;
  - database storage and connections;
  - certificate expiry.
- Logs are JSON on stdout; keep them at least 30 days, in the platform or a log service. They never contain tokens, message bodies or invitation links.

## 13. Backup and restoration

As `67-deployment-runbook.md` §6:
- PITR on the database;
- a daily logical dump (`scripts/db-backup.sh`) and object copy (`scripts/objects-backup.sh`) to a **second** location;
- a monthly restore drill (`scripts/backup-drill.mjs`), which restores both into scratch targets and verifies row counts, checksums and document hashes.

Run the drill once in staging **before** any real data is entered, and record the result. Proposed RPO and RTO are in docs/58 §2, for REAP to approve.

## 14. Rollback and incident recovery

- **Code rollback:** redeploy the previous image tag. Migrations are additive, so it runs on the new schema.
- **Data rollback:** only if data must be reverted. Restore into a **new** database from PITR or the last dump, verify it (`scripts/backup-verify.mjs`), then switch `DATABASE_URL`. Never restore over the live database.
- **Secret compromise:** rotate the secret in the store and restart. For `SESSION_SECRET`, follow §3. For a leaked invitation link, revoke or renew the invitation (the old link stops at once).
- **Account compromise:** a platform administrator deactivates the user (all sessions revoked at once), then recovers the account by re-linking it through a new invitation.
- **Incident ownership:** REAP names an incident owner and an on-call rota before any real customer uses the system (`58-operations-runbook.md`). This is a closed-beta gate.

## Rehearsal evidence

- **CI, every pull request:** the image is built and two container smokes run on PostgreSQL 16 with a mock identity provider. The `docker` job covers the staging profile; the `docker-transition` job adds Transition. CI also runs the staging smoke, the backup drill and the browser identity-provider journey.
- **C.7 rehearsal:** the same build and both smoke configurations were run locally in a disposable Docker environment. Results are in `qa/phase-c7-report.md` §C.7.6.
