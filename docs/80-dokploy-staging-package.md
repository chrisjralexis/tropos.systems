# Dokploy staging package (C.8.4)

Status: **template, not provisioned.** Choosing a host, buying a server or managed database, pointing DNS and deploying all need REAP approval (owner actions OA-10 to OA-14). Validate the configuration offline first with `node scripts/check-deploy.mjs` (topology) and `node scripts/check-deploy.mjs --env <file>` (an operator's env file; values are never printed).

## 1. Topology

```mermaid
flowchart LR
  U[Browsers and Driver app] -->|HTTPS 443| T[Traefik via Dokploy\nTLS, HTTP to HTTPS redirect]
  subgraph host[Staging host: only 22 admin-restricted, 80, 443 open]
    T --> OPS[operations web + BFF :3000]
    T --> EN[energy web + BFF :5174]
    T -. only when authorised .-> TR[transition web + BFF :5176]
    subgraph backend[private backend network]
      OPS --> API[Core API :4000\nENGINE=off]
      EN --> API
      TR --> API
      W[worker\nENGINE=on, exactly one]
      M[migrate one-shot]
      C[ClamAV clamd]
      API --> C
    end
  end
  API -->|TLS| PG[(Managed PostgreSQL 16\nnon-superuser owner, RLS)]
  W -->|TLS| PG
  M -->|TLS| PG
  API --> S3[(Private object storage)]
  API --> IDP[Managed OIDC identity provider]
```

- Browsers reach the API **only** through a web server's same-origin proxy (BFF). That is why `TRUSTED_PROXY_HOPS=2` (Traefik + BFF).
- `api.staging.` is **not** routed in this phase. If it is routed later (for mobile or external clients), that router must use `TRUSTED_PROXY_HOPS=1` on a separate API service. The validator enforces this.
- The worker, migrations and ClamAV have no router and no host port.

## 2. Files

| File | Purpose |
|---|---|
| `deploy/compose.staging.yml` | Base topology (no host ports, no database container, switches pinned off) |
| `deploy/compose.dokploy.yml` | Traefik labels for the web hosts on `dokploy-network` |
| `deploy/compose.staging.local.yml` | Local rehearsal and the CI smoke only: PostgreSQL stand-in and loopback ports |
| `deploy/managed-db-setup.sql` | Owner role and database on the managed PostgreSQL, plus verification queries |
| `deploy/staging.env.example` | Variable template (placeholders only) |
| `scripts/check-deploy.mjs` | Offline validator (topology and env file) |

## 3. Dokploy instructions

1. **Server.** Ubuntu LTS, at least 4 vCPU and 8 GB RAM (ClamAV needs about 1.5 GB). Install Dokploy with its documented installer. Restrict SSH to named addresses with key authentication only.
2. **Project.** Create a project `tropos-staging` with a **Compose** service from this repository.
   - Branch: the release branch, or a pinned commit.
   - Compose path: `deploy/compose.staging.yml`.
   - Additional compose file: `deploy/compose.dokploy.yml`.
3. **Environment.** Enter the variables from §4 in Dokploy's Environment tab (secrets there, never in git). Set `TROPOS_IMAGE` to a CI-built image digest or SHA tag. Never build on the server from an unreviewed branch.
4. **Database.** Run `deploy/managed-db-setup.sql` once as the provider's administrator. Allow-list the server's egress address on the database firewall.
5. **Validate.** Run `node scripts/check-deploy.mjs --env staging.env` on an administrator's machine, against the same values.
6. **Deploy manually.** No automatic deploy on push: disable Dokploy auto-deploy and webhooks for this service. Run the migration preflight (§6), then deploy.
7. **Verify.** Run the acceptance tests in §10.

## 4. Environment variable matrix

| Variable | Dev | Staging | Production | Notes |
|---|---|---|---|---|
| `TROPOS_ENV` | development | staging | production | |
| `DATABASE_URL` | local | managed, `sslmode=verify-full`, runtime login `tropos_runtime` (C.9V) | same, separate instance | secret |
| `MIGRATION_DATABASE_URL` | — | same database, schema owner `tropos_owner`; migrate job only | same, separate instance | secret |
| `AUTH_MODE` | dev | oidc | oidc | dev sign-in refused outside development |
| `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID` | — | IdP staging tenant | IdP production tenant | https only |
| `OIDC_CLIENT_SECRET` | — | web servers only, if confidential | same | secret; never on the API |
| `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET` | any | 48+ random characters | 48+, separate values | secret; rotate with `SESSION_SECRET_PREVIOUS` |
| `TRUSTED_PROXY_HOPS` | 0 | 2 | 2 | 1 only for a directly routed API |
| `RATE_LIMIT_STORE` | memory | postgres | postgres | |
| `OBJECT_STORAGE`, `S3_*`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | local | s3 (private bucket) | s3 | keys are secrets |
| `UPLOAD_SCANNER` | none | clamav | clamav (required) | |
| `DEPLOYMENT_PROFILE` | demo | beta_staging | energy_production etc. | |
| `CAP_TRANSITION_MRV` | live (demo) | off | off | on only with institutional authorisation |
| `CROSS_PRODUCT_REPORTING` | off | **off (pinned)** | refused on | |
| `ENERGY_CONNECTORS` | off | **off (pinned)** | per verified connector | |
| `CHARGING_ADAPTER` | sim | **sim (pinned)** | citrineos once verified | |
| `MAIL_PROVIDER` | log | off | off until a provider is chosen | `log` refused outside dev/test |
| `AI_PROVIDER` | off / mock | **off (pinned)** | off (mock refused) | [83](83-tropos-intelligence.md) |
| `WEB_URL_*` | localhost | `https://<product>.staging.<domain>` | `https://<product>.<domain>` | used in e-mail links |
| `ERROR_REPORT_URL`, `ALERT_WEBHOOK_URL` | — | set | set | secret |

## 5. Firewall and HTTPS checklist

- [ ] Inbound: 80 and 443 from anywhere; 22 from named administrator addresses only. Nothing else, including the Dokploy panel port: reach the panel through an SSH tunnel or an allow-list.
- [ ] Database reachable only from the server's address, TLS required, no public superuser login.
- [ ] Let's Encrypt certificates via Traefik for each host; HTTP redirects to HTTPS; `HSTS=on` (preload only after the domain is final).
- [ ] `docker ps` shows no `0.0.0.0` port mappings except Traefik.
- [ ] Unattended security updates on; Docker log rotation set.
- [ ] Backups of the database and object storage verified (§8) before any invited user signs in.

## 6. Build, deploy and migration preflight

```bash
# Build (CI does this on every PR; the image is tagged with the commit)
docker build -f deploy/Dockerfile --build-arg GIT_SHA=<sha12> -t <registry>/tropos:<sha12> .
# Preflight against the staging database (read-only; stops on findings)
npm run db:preflight -- "$DATABASE_URL"
# Backup before migrating
scripts/db-backup.sh ./backups
# Migrate with the SAME image the app will run, then roll services
docker compose -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml run --rm migrate
docker compose -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml up -d api worker operations energy clamav
```

## 7. Observability

- **Health:** `/healthz` (liveness) and `/readyz` (database, build SHA) on the API. Each web server has `/healthz`. Container health checks are defined in the compose file.
- **Logs:** structured JSON to stdout. Use Dokploy's log viewer, or ship to a log service (owner choice).
- **Errors and alerts:** `ERROR_REPORT_URL` and `ALERT_WEBHOOK_URL`. These alerts fire: dead jobs, AI budget thresholds, the AI emergency switch, and security events.
- **Platform console:** jobs, messages (including `unknown` outcomes), integrations, AI budgets and usage.
- **External uptime:** a status check on each public host (C.8.3 `status.` host, when published).

## 8. Backup, restore and rollback

| Item | Method | Drill |
|---|---|---|
| Database | Provider point-in-time recovery, plus `scripts/db-backup.sh` before every deploy | `node scripts/backup-drill.mjs`, then `scripts/db-verify.sh` on the restored copy |
| Object storage | Bucket versioning, plus `scripts/objects-backup.sh` | `scripts/objects-restore.sh` to a scratch bucket |
| Rollback (code) | Set `TROPOS_IMAGE` to the previous SHA and redeploy. **Not from rc.3 to rc.2 without a decision:** rc.2 shows a closed facility as operating ([42](42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)) | Practised in the acceptance tests |
| Rollback (data) | Restore the pre-deploy backup only if a migration damaged data ([79 §6](79-release-manifest-and-consolidation.md#6-rollback)) | |

## 9. Cost estimate (illustrative, to verify before purchase)

These are assumptions, not quotes. Prices vary by provider and region and change over time.

| Item | Assumption | Monthly (USD) |
|---|---|---|
| Staging server (4 vCPU, 8 GB) | Mainstream VPS provider | 25–60 |
| Managed PostgreSQL 16 (small, backups, TLS) | Single node, staging | 15–60 |
| Object storage (< 50 GB) | S3-compatible | 1–5 |
| Identity provider | Free or developer tier for under 50 users | 0–25 |
| Domain and DNS | One domain | 1–2 |
| Error reporting and uptime | Free tiers | 0–30 |
| AI (off in staging; mock is free) | [88 §4](88-commercial-guide-and-cost-model.md#4-ai-operating-cost-model) | 0 |
| **Total** | | **≈ 45–180** |

## 10. Staging acceptance tests

| # | Test | Pass condition |
|---|---|---|
| S1 | `node scripts/check-deploy.mjs --env <staging env>` | ok |
| S2 | Port scan of the host | only 22 (restricted), 80 and 443 open |
| S3 | `https://operations.staging.<domain>/healthz`, `https://energy.staging.<domain>/healthz` | 200, valid certificate, HSTS header |
| S4 | API not publicly reachable | no route for the API; `/v1/...` works only through the web hosts |
| S5 | OIDC sign-in through each web app | session cookie set; MFA enforced per IdP policy |
| S6 | `node scripts/staging-smoke.mjs` | passes (Transition off) |
| S7 | Upgrade rehearsal: a backup of the version before, migrated with the new image, smoke. For the first deployment (rc.3): an empty database migrated to `0095` | passes |
| S8 | The way back: for the first deployment, restore the backup into a second database and verify it. Later: the previous image on the migrated database, if [42](42-deployment.md#versions-and-rollback) allows it | API healthy; no errors in logs; figures and states as before |
| S9 | Backup drill (§8) | restored copy verifies |
| S10 | AI switch: `/v1/platform/ai` shows provider `off`; the copilot returns evidence with `ai_off` | as described |
| S11 | Upload of the EICAR test file | rejected by ClamAV |
| S12 | Cross-tenant check with two invited test organisations | no cross-organisation data visible |
