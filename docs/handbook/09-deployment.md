# 9 · Deployment, backup and operations

**Status:** nothing is provisioned. No staging or production environment exists, and no provider has been chosen.

**The authoritative step-by-step runbook is [docs/67](../67-deployment-runbook.md); REAP's practical staging walkthrough is [docs/78](../78-staging-setup-guide.md) (C.7.6).** This page is the developer's map of them. Related documents:
- hosting options for the Grenada pilot and regional growth: [docs/59](../59-hosting-architecture.md);
- container, compose and rollback detail: [docs/42](../42-deployment.md);
- operations (RPO/RTO, alerts, incidents): [docs/58](../58-operations-runbook.md).

## 9.1 · What is deployed

**One container image** (`deploy/Dockerfile`, built in CI as `tropos:<sha>`) contains:
- **Core API:** `node services/core-api/dist/server.mjs` on port 4000; health checks at `/healthz` (liveness), `/readyz` (database and schema version) and `/v1/meta` (build id);
- **CLI:** `node services/core-api/dist/cli.mjs migrate | verify | bootstrap-admin`;
- **web servers:** `apps/operations/server.mjs` (3000), `apps/energy/server.mjs` (5174) and `apps/transition/server.mjs` (5176), each serving its built app.

| Role | Instances | Setting |
|---|---|---|
| API | 2 or more | `ENGINE=off` |
| Worker (background engine and jobs) | **exactly one** | `ENGINE=on` |
| Web servers | 1 or more each | `TROPOS_API_URL` points to the API |
| ClamAV | 1 on the private network | `UPLOAD_SCANNER=clamav` |

**Required managed services:**
- PostgreSQL 16, with a non-superuser owner and point-in-time recovery;
- an OIDC identity provider with MFA;
- an S3-compatible bucket;
- TLS at the load balancer;
- error-report and alert webhooks.

The full table, with how each service fails safely, is in [docs/67 §3](../67-deployment-runbook.md). Templates: `deploy/staging.env.example`, `deploy/energy-production.env.example` and `deploy/compose.staging.yml`.

**Profiles.**
- The first production use is planned as **Energy only** (`DEPLOYMENT_PROFILE=energy_production`), with charging and payments off.
- Tropos Transition needs its own approval (`CAP_TRANSITION_MRV=live`).

## 9.2 · Release sequence (every deployment)

1. **Backup:** `scripts/db-backup.sh`; record the backup id with the release.
2. **Preflight:** `npm run db:preflight -- <url>`. Any FAIL stops the release.
3. **Migrate:** run `cli.mjs migrate` with the new image (a one-off task).
4. **Roll out:** API replicas, then the worker, then the web servers.
5. **Verify:** `cli.mjs verify --url https://<api-host>`; every check must PASS.

**Rollback:**
- Redeploy the previous image. Migrations are additive and the previous code runs on the new schema; per-migration notes are in [docs/66](../66-release-candidate.md).
- Restore data only when the data itself must be reverted: restore into a **new** database, run `scripts/db-verify.sh`, then switch `DATABASE_URL`.

## 9.3 · Backup and recovery

| Item | Tool | Evidence |
|---|---|---|
| Database dump (custom format) | `scripts/db-backup.sh` | CI backup → restore → verify |
| Restore into a new database | `scripts/db-restore.sh` | — |
| Verify a restored copy (row counts, money totals, RLS tables, app-role privileges) | `scripts/db-verify.sh` | — |
| End-to-end drill (database **and** documents) | `node scripts/backup-drill.mjs <src> <dst>` | CI on every push. Must also be run on the chosen provider before the first production use |

The targets (RPO and RTO), the schedule and retention are in [docs/58](../58-operations-runbook.md) and [docs/67 §6](../67-deployment-runbook.md).

## 9.4 · CI (`.github/workflows/ci.yml`)

| Job | What it proves |
|---|---|
| Checks | Secrets scan; documentation links and generated references; typecheck; unit and API tests (PGlite); web builds; native configuration; SBOM and licences; `npm audit` with no high or critical advisories |
| API on PostgreSQL 16 | The full API suite as a non-superuser, so RLS is enforced; backup → restore → verify; backup drill; production-profile and staging smoke tests |
| Docker image and container smoke | The image builds and runs the staging profile with a mock identity provider |
| Browser end-to-end | Playwright across Driver (web), Energy, Operations and Transition, with axe accessibility checks |

`deploy/deploy-workflow.example.yml` is a manual deployment workflow. It is enabled only once REAP chooses a provider, and environments need approval.
