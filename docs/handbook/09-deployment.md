# 9 · Deployment, backup and operations

**Status:** nothing is provisioned. No staging or production environment exists, and no provider has been chosen.

**To set up staging, start with [docs/110](../110-private-staging-one-page.md): one page, in the order of the work.** Where another document says something else, 110 counts. Details behind it: [docs/67](../67-deployment-runbook.md), [docs/78](../78-staging-setup-guide.md). This page is the developer's map of them. Related documents:
- the recommended architecture for staging and the pilot, with a diagram, and later growth: [docs/59](../59-hosting-architecture.md);
- container, compose and rollback detail: [docs/42](../42-deployment.md);
- operations (RPO/RTO, alerts, incidents): [docs/58](../58-operations-runbook.md).

## 9.1 · What is deployed

**One container image** (`deploy/Dockerfile`, built in CI as `tropos:<sha>`) contains:
- **Core API:** `node services/core-api/dist/server.mjs` on port 4000; health checks at `/healthz` (liveness), `/readyz` (database and schema version) and `/v1/meta` (build id);
- **CLI:** `node services/core-api/dist/cli.mjs migrate | verify | bootstrap-admin`;
- **web servers:** `apps/operations/server.mjs` (3000), `apps/energy/server.mjs` (5174), `apps/transition/server.mjs` (5176) and `apps/field/server.mjs` (5177), each serving its built app;
- **Edge ingress:** `tools/edge-ingress.mjs` (5178), the only public route for gateways.

Transition, Field and the Edge ingress start only with their compose profile (`transition`, `field`, `edge`; [docs/103](../103-field-edge-staging-package.md)). The Driver is not in the image: it is built for the app stores or exported for the web. The corporate website is a separate static site.

| Role | Instances | Setting |
|---|---|---|
| Migration | once per release, before the API | `MIGRATION_DATABASE_URL` (the owner login) |
| API | 2 or more, behind an internal load balancer | `ENGINE=off`; runtime login that owns nothing |
| Worker (background engine and jobs) | **exactly one** | `ENGINE=on` |
| Web servers | 1 or more each | `TROPOS_API_URL` points to the API |
| ClamAV | 1 on the private network | `UPLOAD_SCANNER=clamav` |

**Required managed services:**
- PostgreSQL 16 with TLS, separate owner and runtime logins (neither a superuser) and point-in-time recovery;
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
- **From rc.5 to rc.4** nothing is lost, and errors come back ([114](../114-upgrade-from-rc4.md#5--back-or-forward)). **From rc.4 to rc.3** nothing is lost, and errors come back ([42](../42-deployment.md#from-100-rc4-back-to-100-rc3)). **To rc.2 only after a decision:** rc.2 runs, and shows a closed facility as operating ([42](../42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)). "Ready" says that a version runs, not that what it says is right.
- Otherwise redeploy the previous image. Migrations are additive and the previous code runs on the new schema; which application may run on which schema is recorded per migration ([matrix](../qa/c9.3-schema-compatibility-matrix.md)); the readiness check refuses an unknown combination.
- Restore data only when the data itself must be reverted: restore into a **new** database, run `scripts/db-verify.sh`, accept it ([58 §3](../58-operations-runbook.md#3--restore-procedure)), then switch `DATABASE_URL`.

## 9.3 · Backup and recovery

| Item | Tool | Evidence |
|---|---|---|
| Database dump (custom format) | `scripts/db-backup.sh` | CI backup → restore → verify |
| Restore into a new database, closed until somebody has reconciled and accepted it ([58 §3](../58-operations-runbook.md#3--restore-procedure)) | `scripts/db-restore.sh`; for a copy of the provider `scripts/db-recovery-mode.sh` | Backup drill; `s51-recovery-mode.test.ts` |
| Verify a restored copy (every table by its content; row-level security, policies, triggers, rules, columns, indexes, functions, rights) | `scripts/db-verify.sh` | — |
| End-to-end drill (database **and** documents) | `node scripts/backup-drill.mjs <src> <dst>` | CI on every push. Must also be run on the chosen provider before the first production use |

The targets (RPO and RTO), the schedule and retention are in [docs/58](../58-operations-runbook.md) and [docs/67 §6](../67-deployment-runbook.md).

## 9.4 · CI (`.github/workflows/ci.yml`)

Eight jobs are required on every pull request and on `main`. The list is `release/required-checks.json`; a check keeps it equal to the workflow.

| Required job | What it proves |
|---|---|
| Secrets, types, unit & API tests (PGlite) | Secrets scan; versions and compatibility manifest; documentation links and generated references; types; unit tests of every workspace but Core; builds; native configuration; SBOM and licences; no high or critical advisory |
| Core API tests (PGlite) | The full API suite in process |
| API tests on PostgreSQL 16 | The same suite as a non-superuser, so row-level security is enforced; backup → restore → verify; backup drill with documents; production-profile and staging smoke tests |
| Docker image build + container smoke test | The image is minimal and unprivileged; the staging topology runs with a mock identity provider, Field and the Edge ingress; vulnerability reports |
| Malware scanner rehearsal | ClamAV finds a test virus; uploads stay in quarantine while it is down |
| Docker container smoke with Transition | The optional Transition profile starts, onboards and stops |
| Browser end-to-end | Playwright (Chromium) through every application, accessibility checks, invitation through a mock identity provider, the demo's smoke test |
| Cross-browser smoke | Firefox, WebKit and phone emulation |

Two workflows run only when relevant files change: `native-build.yml` (Driver for Android and iOS, unsigned) and `windows-start.yml` (preflight and demo on Windows). `developer-tasks.yml` is started by hand (Actions → Run workflow), for example before a release: the developer tasks on Windows and macOS ([what it covers](04-local-setup.md#what-has-been-tried-on-which-system)).

`deploy/deploy-workflow.example.yml` is a manual deployment workflow. It is enabled only once REAP chooses a provider, and environments need approval.
