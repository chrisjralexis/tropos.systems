# C.9R · Release consolidation, private staging runbook and operations package

**Status: instructions to execute after the owner's decisions.** Nothing here has been executed: no merge, tag,
publication, account, purchase, DNS change or deployment. Commands use placeholders (`<…>`); never put real secrets
in the repository, an issue, a pull request or a document.

**New here?** [110](../110-private-staging-one-page.md) has the whole way on one page, with the commands. This page keeps the evidence, the registers and the owner's steps.

Related, more detailed references: [42 deployment](../42-deployment.md), [80 Dokploy staging package](../80-dokploy-staging-package.md)
(acceptance tests S1–S19), [78 staging setup](../78-staging-setup-guide.md), [C.9.3 execution plan](c9.3-deployment-execution-plan.md),
[93 budget](../93-infrastructure-schedule-and-budget.md), [79 release manifest](../79-release-manifest-and-consolidation.md).

## 1. Main-branch consolidation options (B1)

| | 1. Standard merge | 2. Squash merge, history kept on `release/1.0` (**recommended**) | 3. Separate clean commercial repository |
|---|---|---|---|
| Auditability | Every commit on `main` | One reviewed commit on `main`; full history preserved on the protected `release/1.0` branch and PR #26 | History only in the old repository |
| Traceability | Direct | Squash message records source SHA and tree hash (79 §14) | Needs a mapping document |
| IP | History (incl. early experiments) becomes `main` history | `main` holds only the accepted product; history retained privately once the repository is private | Cleanest public surface; two repositories to protect |
| Release history | Noisy | One commit per release | One commit per release |
| CI | Runs on merge | Runs on the squash commit (new SHA: image rebuilt and rescanned) | Full CI set-up again |
| Rollback | Revert range | Revert one commit, or redeploy the previous image digest | Same as 2 |
| Effort | Lowest | Low (demonstrated in C.9.4, OA-41) | Highest |

Recommendation: **option 2**, after OA-03 (make private), OA-25/OA-06 (CODEOWNERS, protection) and OA-38 (owner test).

## 2. Repository protection checklist (B2) — current state as read on 17 Dec 2026

| Control | Current (read) | Owner action |
|---|---|---|
| Visibility | **Public** | OA-03: make private |
| Access permissions | Not readable by this integration | Review collaborators; least privilege |
| MFA | Not readable | Require MFA for the account and organisation |
| CODEOWNERS | **Absent** | OA-25: add (owner reviews `database/`, `deploy/`, `.github/`, `services/core-api/src/auth/`) |
| Branch protection / rulesets | Branch protection not readable (403); **rulesets: none** | OA-06: protect `main` and `release/*`: PR required, 1 review, status checks, no force-push, no deletion |
| Required status checks | Not configured as far as readable | The 7 CI job names (§3); set `REQUIRED_CHECKS` for the release workflow |
| Protected release tags | None | Ruleset for `v*` tags: only the release workflow, no deletion |
| Force-push restrictions | `allow_force_pushes` not set on any readable rule | Part of OA-06 |
| Secret scanning, push protection | `security_and_analysis` not readable | Enable both (free for private repositories on eligible plans; confirm plan) |
| Dependency alerts | Not readable | Enable Dependabot alerts |
| Vulnerability reporting | Not readable | Enable private vulnerability reporting |
| Actions permissions | Not readable through this proxy | Allow only pinned actions; workflow token read-only by default (CI already declares `contents: read`) |
| Package registry | GHCR not yet used for releases | Private package; write only from the release workflow |
| Backup and recovery | GitHub only | Periodic `git clone --mirror` to REAP storage |

## 3. CI model (B5)

Pull requests and `main` only; superseded runs cancelled. **Seven jobs** after C.9R: the six established jobs plus
**"Malware scanner rehearsal (ClamAV candidate digest, EICAR, fail closed, restart)"** — once per CI run, about
3–4 minutes of runner time (pull, 10–15 s readiness, tests, stop/restart), started in parallel so it does not lengthen
the run. Add its exact name to the required checks and to `REQUIRED_CHECKS`.

## 4. Environment separation (C2)

| Boundary | Enforcement (tested) |
|---|---|
| Development sign-in never in production | Config guard refuses `AUTH_MODE=dev` outside development/test |
| Synthetic records never shown as real | `record_kind='synthetic'`, SIMULATED/SAMPLE labels; reports carry a synthetic notice |
| Demo never uses real credentials | `npm run demo` does not inherit `DATABASE_URL`, cloud, mail, AI or connector settings (preflight reports them) |
| Staging and production data isolated | Separate database, bucket, IdP client and secrets per environment (scenario 3 in §7) |
| Integrations off until authorised | `ENERGY_CONNECTORS=off`, `ALLOW_UNVERIFIED_CONNECTORS` refused in production, payments sandbox, AI off |
| Entitlements | `ENTITLEMENT_MODE=enforce` for staging acceptance |
| Destructive storage reconciliation | Off outside development/test unless `STORAGE_RECONCILE_DESTRUCTIVE=enabled` (C.9R RC-08); S3 also needs `S3_CONDITIONAL_DELETE=if-match` after verification |
| Secrets outside source control | Secrets scan in CI; `.env` ignored; Dokploy secret store |

## 5. Private staging deployment procedure (C3)

| # | Step | Commands / where | Evidence to keep |
|---|---|---|---|
| 1 | REAP owns every account (domain, cloud, DNS, IdP, e-mail, GitHub) with MFA and a recovery contact | Provider consoles | Account list (names only) |
| 2 | Domain approved (OA-09) | — | Owner decision |
| 3 | VM provisioned (4 vCPU / 8 GB reference, OA-10/OA-33) | Provider console | VM id, region |
| 4 | OS preparation: updates, unattended security upgrades, SSH keys only | `apt-get update && apt-get -y upgrade`; `sshd -T \| grep -E 'passwordauthentication|permitrootlogin'` | Output excerpt |
| 5 | Firewall: 80/443 public; SSH from named addresses; nothing else | Provider firewall + `ufw status verbose` | Rule export |
| 6 | Dokploy installed; project and private `backend` network | [80 §3](../80-dokploy-staging-package.md#3-dokploy-instructions) | Version, network list |
| 7 | Managed PostgreSQL 16 (OA-11) | Provider console | Plan, region, PITR window |
| 8 | Restricted roles | `psql "<admin url>" -v owner_password=<from secret store> -v runtime_password=<another one> -f deploy/managed-db-setup.sql` (blocks A, C and E; **B** also pre-creates `tropos_evidence_custodian` if the provider forbids CREATEROLE) | Role check query output (no passwords) |
| 9 | Verified database TLS | `PG_CA_CERT` from the provider; `node scripts/db-tls-assurance.mjs "<DATABASE_URL>"` | Output |
| 10 | Object storage (OA-12): private bucket, versioning on | Provider console | Bucket policy |
| 11 | Credentials scoped to that bucket only | Provider console | Policy JSON (no keys) |
| 12 | IdP application (OA-13): redirect URIs per §8, MFA for administrators, `email_verified` required | IdP console | Client id (not secret) |
| 13 | Secrets entered in Dokploy's secret store (inventory §9) | Dokploy | List of names |
| 14 | ClamAV: compose default is the rehearsed digest `clamav/clamav:stable@sha256:46eb6eaa…ddd` | `deploy/compose.staging.yml` | Scanner acceptance (Gate C) |
| 15 | Application: `TROPOS_IMAGE=ghcr.io/<org>/tropos@sha256:<digest>` (release workflow output); `node scripts/check-deploy.mjs` with the env file and the resolved configuration ([80 §3](../80-dokploy-staging-package.md#3-dokploy-instructions)) | Dokploy env | Validator output |
| 16 | Migrations | `docker compose -p <project> --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml run --rm migrate` | All 80 migrations applied (rc.3; head `0095`) |
| 16b | After the **first** migration only: the runtime login gets its two roles; without them the API does not start | As the provider's administrator, in the database `tropos`: the two `GRANT` lines of block E in `deploy/managed-db-setup.sql` | `cli.mjs verify`: "runtime identity" passes |
| 17 | Health | `curl -fsS https://<operations host>/api/readyz` (the API has no public address; expects the build and, for rc.3, schema `0095`), then in the API container `node services/core-api/dist/cli.mjs verify --send-test-alert` (database, storage, ClamAV EICAR, alerts). HTTPS and HSTS are looked at from outside (S3): whether a container reaches its own public address depends on the provider | Output |
| 18 | First administrator | Through the IdP; bootstrap as in [78](../78-staging-setup-guide.md) | Audit entry |
| 19 | Monitoring (§11) | Uptime checker, alert webhook | Test alert received |
| 20 | Backup: provider PITR + nightly `scripts/db-backup.sh` and `scripts/objects-backup.sh` + bucket versioning. Give the job `ALERT_WEBHOOK_URL` (a failure is alerted) and `BACKUP_PING_URL` (the uptime service notices a job that never ran) | Cron in Dokploy | First backup with its manifest |
| 21 | Restore test into a **separate** database and bucket | [58 §3](../58-operations-runbook.md): `scripts/db-restore.sh`, `scripts/objects-restore.sh`, `cli.mjs documents-verify` | VERIFIED output, files read |
| 22 | Access acceptance: IP allow-list or IdP group restriction (OA-39) | IdP / proxy | Denied-access screenshot |
| 23 | Incident escalation tested (§12) | — | Test call/log |
| 24 | Formal staging sign-off (OA-37): S1–S19, drills, open findings | `scripts/staging-acceptance.mjs --class hosted` ([80 §10](../80-dokploy-staging-package.md#10-staging-acceptance-tests)); owner | Its evidence and the signed record |

## 6. Domain and service topology (C5, placeholder `example-reap.invalid`)

| Host | Purpose |
|---|---|
| `example-reap.invalid` | Corporate website (static; published only after OA-26) |
| `energy.example-reap.invalid` | Tropos Energy (same-origin `/api` to the private API) |
| `operations.example-reap.invalid` | Tropos Operations and the console |
| `drive.example-reap.invalid` | Driver web (only if required) |
| `transition.example-reap.invalid` | Tropos Transition (opt-in profile; separate environment recommended for institutions) |
| `status.example-reap.invalid` | Status page (external service) |
| `*.staging.example-reap.invalid` | Same set for staging, behind access restriction |
| API | Not public: reached only through each web server's `/api` on the private network |

No domain has been bought and no DNS record created.

## 7. Infrastructure budget scenarios (C4) — USD per month, infrastructure only, before tax

Unit prices were last verified from official pages on **9 Dec 2026** ([93 §3](../93-infrastructure-schedule-and-budget.md#3-unit-prices-official-pages-9-dec-2026)).
**C.9R could not re-verify them** (the provider sites are not reachable from this environment): treat as unverified.

| Item | 1. Minimum private staging | 2. Recommended Energy pilot | 3. Early commercial |
|---|---|---|---|
| VM | 48 (4/8) | 48 staging + 48 pilot production | 2 × app VMs + load balancer — **to quote** |
| VM backups | ≈ 9.60 | ≈ 19.20 | to quote |
| Managed PostgreSQL | ≈ 30.45 (single node) | ≈ 30.45 staging + ≈ 61 HA pilot | larger HA plan — to quote |
| Object storage | 5 | 10 | 5+ usage |
| DNS / TLS (Cloudflare Free) | 0 | 0 | 0 or a paid plan |
| **Subtotal (verified 9 Dec)** | **≈ 93** | **≈ 217** | **to quote** |
| Domain | ≈ 10–20 per year (unverified) | same | same |
| Identity provider | free tier possible (unverified) | free or entry tier | per user |
| Transactional e-mail | free tier possible (unverified) | entry tier | usage-based |
| Monitoring | free tier (uptime) | free/entry | paid |
| Security assessment | — | penetration test before production (one-off, quote) | annual |
| Support | REAP staff time | named engineer time | on-call |
| Taxes, overages | extra | extra | extra |

## 8. Identity redirect URIs (for step 12)

`https://operations.<staging host>/auth/callback`; `https://energy.<staging host>/`, `https://transition.<staging host>/` and `https://field.<staging host>/`
(PKCE; no implicit flow). Sign-out redirect to each app's root. Only Operations has a path of its own; until C.10.8A this page named it for all of them, and the web
servers refuse any other address.

## 9. Secrets and access register (C6)

| Secret | Owner | Environment | Rotation | Revocation |
|---|---|---|---|---|
| `DATABASE_URL` password (`tropos_owner`) | REAP engineering lead | each | 90 days or on staff change | `ALTER ROLE … PASSWORD`, redeploy |
| Evidence custodian login | Retention custodian (named by REAP) | each, only when needed | `VALID UNTIL` per use | `DROP ROLE` / revoke `tropos_evidence_custodian` |
| `PG_CA_CERT` | engineering | each | provider rotation | — |
| S3 access key and secret | engineering | each | 90 days | disable key in provider |
| OIDC client secret | IdP administrator | each | 180 days | rotate in IdP |
| Session / token signing secrets (`*_SECRET`) | engineering | each | 180 days; immediately on suspicion | rotate (forces sign-in) |
| `PAYMENT_WEBHOOK_SECRET` | engineering | when payments approved | 180 days | rotate |
| SMTP / e-mail API key | engineering | when e-mail approved | 180 days | revoke in provider |
| Manufacturer credentials (Huawei northbound) | customer + REAP integration owner | pilot only | per vendor | delete connection, revoke in vendor portal, kill switch `ENERGY_CONNECTORS=off` |
| Alert webhook URL | incident owner | each | on change | regenerate |
| GHCR pull token | engineering | staging/prod | 90 days | revoke token |

Emergency access: a sealed break-glass administrator account in the IdP with MFA, used only with a logged incident.
Access review: quarterly, and on any staff change.

## 10. Backup and disaster recovery (D1, D2)

| Item | Local rehearsal (done) | Cloud (not done) |
|---|---|---|
| Database dump → restore → verify | **VERIFIED** on PostgreSQL 16 on 17 Dec 2026 with migrations through 0067: row counts and sums identical, RLS on 85 tables, app-role privileges intact, documents and files checked (`scripts/backup-drill.mjs`) | Repeat in staging (step 21) |
| Object storage | Files archived and restored with checksums | Bucket versioning + restore test |
| Reports, approvals, acknowledgements, commissioning evidence, maintenance, tenants and permissions | Covered by the drill (all tables; RLS and privileges verified) | Same |
| Point-in-time recovery | Not testable locally | Provider PITR; test a restore to a timestamp |

**Roles are cluster-level and not in a dump.** Since C.10.8 `scripts/db-restore.sh` creates the three it needs (before, a restore onto a new server stopped half-way); the login
`tropos_runtime` and its two GRANTs come from `deploy/managed-db-setup.sql`.

**Proposed initial targets (for approval; not achieved claims):** RPO ≤ 24 h with nightly dumps, ≤ 5 min with
provider PITR; RTO ≤ 4 h for staging, ≤ 8 h for the first pilot (business hours). Measure them in the staging drill.

**Rollback across 0065–0067:** 0065 is `breaking` (min app schema 0065); 0066 and 0067 are additive (min 0065). An
image older than 0065 reports not ready against this database (fail closed) and needs the backup-restore path.
Images at 0065 or later can be redeployed. Take a backup before every migration; prefer forward fixes. Issued reports
are immutable and are restored with the database; in-progress drafts are restored as drafts. Migration 0060 retains
its documented assumption (never applied to a persistent approved environment).

## 11. Minimum monitoring plan (D3)

| Signal | Source | Alert when | Not to confuse with |
|---|---|---|---|
| API / app availability | External uptime check on `https://<operations host>/api/readyz` for the API, expecting `"status":"ready"` in the answer, and `/healthz` on each web host. `/readyz` without `/api` is a page of the web app and says nothing | 2 consecutive failures | — |
| Database connectivity | `/readyz` | not ready > 2 min | — |
| Background job failures, queue age | Jobs view; `jobs.failed` alerts | failure or oldest job > 15 min | — |
| Malware scanner | `cli.mjs verify` scanning check; quarantined documents with `scan_status=error` | scanner unreachable > 10 min | — |
| Storage failures | API errors on upload/download | any | — |
| Authentication failures | Security events | spike over baseline | — |
| Data ingestion failures, stale telemetry | `energy.connection.stale.*` alerts | 3 missed polling intervals | **Engineering asset alarms** (inverter faults) stay in Energy's alarm workflow, not the ops pager |
| Report and scheduled-report failures | Alerts (`report schedule paused`) | any | — |
| Backup status | Backup age | > 26 h | — |
| Resources | VM disk/CPU/memory | disk > 80 %, memory > 90 % for 10 min | — |
| Security incidents | Security events (high) | any | — |

## 12. Incident response (D4)

| Severity | Meaning | First response |
|---|---|---|
| SEV1 | Data exposure, compromise, or total outage | Immediately: incident owner, contain, preserve evidence |
| SEV2 | Partial outage, failed backups, scanner down | Within 1 business hour |
| SEV3 | Degraded feature, single customer issue | Next business day |

Steps: triage → name an incident lead → contain (revoke credentials, switch off integrations with
`ENERGY_CONNECTORS=off`, suspend accounts) → preserve evidence (logs, audit export, database snapshot) → communicate
(owner-approved wording; customers only through the account lead) → recover (restore, redeploy known digest) →
post-incident review within 5 business days.

**Appointments needed (not made here):** incident owner (OA-27) — *to be named by REAP*; deputy — *to be named*;
security contact — *to be named*; customer communications lead — *to be named*.
