# 42 · Deployment, release and recovery

Builds on `docs/20-environments.md` (profiles and guards). Nothing here provisions paid services;
REAP approves and owns every account.

## Artefacts

| Artefact | Built by | Runs |
|---|---|---|
| `tropos:<git-sha>` Docker image | `deploy/Dockerfile` (CI builds it on every push) | Core API (`node services/core-api/dist/server.mjs`), worker (same, `ENGINE=on`), `cli.mjs migrate`, Operations (`apps/operations/server.mjs`), Energy (`apps/energy/server.mjs`) |
| Driver app | EAS (`apps/driver/eas.json`) — needs REAP's Expo/Apple/Google accounts | iOS / Android |

Core is bundled with esbuild into plain JavaScript; production images contain no TypeScript runtime and
only production dependencies, and run as uid 10001.

## Topology (`deploy/compose.staging.yml`)

```
            TLS load balancer / reverse proxy (HSTS)
             │                │                │
        operations:3000   energy:5174      api:4000 (×N, ENGINE=off)  ──┐
        (CSP, /api, /bff) (CSP, /api, /bff)                              │
                 └──────────────┴────────► api ◄── worker (×1, ENGINE=on) │
                                            │                             │
                     PostgreSQL 16 (non-superuser owner, RLS) ◄───────────┘
                     Object storage (private bucket, SSE) · clamd (upload scanning)
```

* **migrate** runs once before every rollout. API replicas report `not_ready` until the schema matches.
* **Exactly one worker**: it runs the simulator engine, background jobs, vendor polling, audit sealing and
  reconciliation. Replicas check its liveness (`worker` health check).
* `TRUSTED_PROXY_HOPS` = number of proxies that append `X-Forwarded-For` in front of the API
  (load balancer + web server = 2).

## TLS and domains (guidance)

* Suggested names: `ops.<domain>`, `energy.<domain>`, `api.<domain>`. With the BFF, browsers
  only call their own origin, so the API can stay private (no public DNS) if desired.
* Terminate TLS at the provider's load balancer with managed certificates (Let's Encrypt/ACM). Redirect
  HTTP→HTTPS. Set `HSTS=on` on the web servers once HTTPS is confirmed. Cookies are `__Host-` and Secure
  outside demo, so the web apps **must** be served over HTTPS.
* CORS: unnecessary for the web apps (same origin); keep `CORS_ORIGINS` empty unless a separate client needs it.

## Secrets

All secrets come from the platform's secret manager. Never use files or images.

| Secret | Rotation |
|---|---|
| `SESSION_SECRET` | Set the new value, move the old one to `SESSION_SECRET_PREVIOUS`, deploy. Remove `SESSION_SECRET_PREVIOUS` after 15 minutes. Nobody is signed out. |
| `PAYMENT_WEBHOOK_SECRET_<PROVIDER>` | Set `new,old` in the provider console and here, then drop `old` when the provider confirms. |
| Vendor keys (`env://NAME`) | Put the new key in `NAME_NEXT`. When the old key is rejected, the runner uses the new one and alerts. Then promote it. |
| Database, S3 and IdP client credentials | Follow the provider's procedure. Restart the API and the worker. |

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) runs on every push:
- **Code checks:** secret scan, types, unit and API tests, web builds, `npm audit`.
- **PostgreSQL tests:** API on PostgreSQL 16 with RLS; backup → restore → verify; staging smoke (mock IdP).
- **Container:** Docker image build, container smoke test (14 checks: readiness on the migrated schema, build id, staging guards, invitation and MFA sign-in, cookie session through the proxy, worker liveness, CSP on both web apps).
- **Browser tests:** Playwright e2e.

**Proposed continuous delivery** (not enabled; needs REAP's registry and hosting):
1. Push the image to REAP's registry as `tropos:<sha>` on `main`.
2. Deploy to staging: back up, run `migrate`, roll the API, worker and web containers, then run the container smoke test against staging.
3. Promote the same image to production manually after approval.

## Versions and rollback

* **Versions:** the image tag is the git SHA. `/readyz` and `/v1/meta` return `build` (the SHA) and the schema version, and the release notes record both.
* **Migrations are forward-only and additive:** every migration since 0001 only adds tables, columns, policies or triggers.
* **Rollback when the schema is unchanged:** redeploy the previous image tag.
* **Rollback after a migration:**
  1. Redeploy the previous image **only if every newer migration declares compatibility with it** in `schema_compat`
     (C.9.2.4 policy, migration 0053). The previous image's `/readyz` then reports `ready` with `schemaAhead: true`.
     If it reports 503 ("not declared compatible", listing the blocking migrations), that rollback is **not
     supported**: use step 2. **Never** route on `/healthz` to bypass a failing readiness check when compatibility is
     unknown. Images built before C.9.2 do not consult `schema_compat`: check compatibility by hand or use step 2.
     Rehearsed: [C.9.2 evidence §3](qa/c9.2-deployment-and-recovery-evidence.md).
  2. If a migration must be reverted, restore the pre-deploy backup (`scripts/db-restore.sh` → `db-verify.sh`) into a new database, accept it ([58 §3](58-operations-runbook.md#3--restore-procedure): until then only platform administrators are let in) and switch `DATABASE_URL`.
  3. Never hand-edit production schemas.
* **Before every production migration:** take a backup, and record the backup id with the release.

### From 1.0.0-rc.5 back to 1.0.0-rc.4

rc.4 runs on the same database and no record is lost, but its errors come back, and what a file relabels meanwhile stays wrong. When it is right, and what not to do meanwhile: [114 §5](114-upgrade-from-rc4.md#5--back-or-forward).

### From 1.0.0-rc.4 back to 1.0.0-rc.3

rc.3 runs on the same database and no record is lost, also after a facility has been closed. It takes the previous image and no restore ([110 §7](110-private-staging-one-page.md#7-the-way-back)).
No image of rc.3 was ever published, so this matters only where somebody has built one. Three things come back with it; stay on it no longer than a correction takes:

| Subject | What rc.3 does |
|---|---|
| **Erasing a person's data** | One administrator can approve it alone, and it cannot be undone. rc.3 does not know `PRIVACY_ERASURE`; it has no switch for this and no screen, only `POST /v1/privacy/requests/{id}/decide`. **Say to every administrator that nobody sends it**, and look afterwards: `SELECT count(*) FROM data_requests WHERE kind='erasure' AND state='completed';` must not have grown |
| **Figures and imports** | The errors are back ([notes](../release/notes/v1.0.0-rc.4.md#why-not-rc3)). Import no files and issue no reports meanwhile: a decimal comma is stored as another number |
| Its Node.js | Behind a security release. The publication refuses such an image |

### From 1.0.0-rc.3 back to 1.0.0-rc.2: only after a decision

> **Since migration `0096` (C.10.8) the software waits for this decision.** As soon as one facility has been closed, the database no longer allows rc.2: its `/readyz` answers 503 and it gets no request. Shown with the real images
> on 23 December 2026: "ready" before the first closing, "not ready" after it; rc.3 still runs. Reopening the facility does not lift it. Without `0096`, on rc.3 itself, only the steps below protect you.

**1.0.0-rc.2 is not a safe operational rollback.** It starts on the newer database and `/readyz` says `ready`, because the migrations only add things.
Ready means that it runs. It does not mean that what it says is right (rehearsed on 23 December 2026):

| Subject | What rc.2 does |
|---|---|
| **A closed facility** | Shows it as **operating**, without its closing date, and counts it among the operating ones. It judges the days after the closing as missing data |
| New work or readings there | The database refuses them. rc.2 can only answer "internal error" (500) |
| Requests to close, acceptance of replaced equipment, earlier calibration certificates | Kept in the database, not shown. A certificate recorded with rc.2 is missing in the history |
| Everything corrected since | The errors are back, serious ones among them ([notes](../release/notes/v1.0.0-rc.3.md#why-not-rc2)) |

In this order:

1. **Go forward if possible:** a correction as a new candidate. Many functions can be switched off without a deployment ([79 §6](79-release-manifest-and-consolidation.md#6-rollback)).
2. **Look, changing nothing:** `SELECT id, name, closed_on FROM energy_sites WHERE closed_on IS NOT NULL ORDER BY closed_on;`
3. **No facility is closed:** rc.2 can run for a limited time. The person responsible for operation decides, and knows the errors of rc.2.
4. **A facility is closed: the owner decides, in writing** (OA-C107-02). Either the backup from before the upgrade is restored into a new database; everything recorded
   since then is missing there and has to be listed first (`scripts/db-since.sh`, [58 §3](58-operations-runbook.md#3--restore-procedure)). Or rc.2 runs for a limited time, and everybody who uses Tropos Energy is told which facilities are closed.
   For that second way the schema owner records the decision, and only then rc.2 starts:

   ```sql
   UPDATE schema_compat SET min_app_schema = '0080_edge_gateways.sql', evidence = evidence || '. Decision of the owner: <reference, date, name of the role>'
     WHERE name = '0093_energy_site_closing_and_recommissioning.sql';
   ```

**Never reopen a facility to make this easier.** That a facility was closed, when, and by whom is a record of two people. Reopening says that it operates again; it needs
the same two people, a true reason, and here the owner's approval.

## Backups and disaster recovery

| Item | Target (proposal) | Mechanism |
|---|---|---|
| Database | RPO ≤ 15 min, RTO ≤ 4 h | Managed point-in-time recovery, plus daily `scripts/db-backup.sh` to separate storage |
| Restore drill | Monthly, plus before go-live | [58 §3](58-operations-runbook.md): every table by its content, every file by its hash. CI runs it on every pull request, on a new server |
| Object storage | Versioning on, 30-day non-current retention | Provider setting |
| Audit integrity | Verify weekly | `GET /v1/platform/audit/verify` |

## Monitoring

* **Health checks:**
  - Load balancer liveness: `/healthz`.
  - Readiness: `/readyz` (database and schema).
  - Admin health: `/v1/system/health`, covering database, worker, jobs, payment outbox and webhooks.
* **Alerts** go to `ALERT_WEBHOOK_URL`, de-duplicated for 15 minutes. They fire for:
  - failed health checks and dead jobs;
  - unbalanced reconciliation;
  - stale, failing or auth-failed vendor connections;
  - security event thresholds;
  - a broken audit chain;
  - S1 or S2 incidents.
* **Errors:** redacted reports go to `ERROR_REPORT_URL`, and logs are JSON on stdout.
