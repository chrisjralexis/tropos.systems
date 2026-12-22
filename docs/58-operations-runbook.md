# 58 · Operations runbook: backup, recovery, monitoring and incidents (Phase 5)

**Status:** procedures and tooling are built and tested locally and in CI. **No production
environment exists.** Nothing here has been run against REAP infrastructure. The targets are
proposals for REAP to approve.

## 1 · Backup scope and schedule

| What | How | Schedule (proposal) | Retention |
|---|---|---|---|
| PostgreSQL (all tenant data, audit chain, ledger) | Managed point-in-time recovery (provider) | Continuous WAL | 7–14 days PITR window |
| PostgreSQL logical dump | `scripts/db-backup.sh` (pg_dump custom format) to separate storage | Daily 02:00 local, and before every migration | 30 daily, 12 monthly |
| Uploaded files (documents, inspection images) | `scripts/objects-backup.sh` (manifest with SHA-256 for every object) | Daily, after the database dump | Same as the database dump it pairs with |
| Object storage versioning | Provider setting | Always on | 30 days for non-current versions |
| Secrets | Provider secret manager. Never in backups | On change | Provider |

A database dump and a file backup taken together form one **restore point**. The file manifest is
checked against the `documents` table on restore.

## 2 · Recovery objectives (proposal; REAP to approve)

| Deployment | RPO | RTO | Basis |
|---|---|---|---|
| Energy-only pilot | ≤ 24 h (dump), ≤ 15 min with PITR | ≤ 8 h, business hours | Monitoring data can be re-pulled from the vendor portal or re-imported from CSV |
| Charging and payments | ≤ 15 min (PITR required) | ≤ 4 h | Sessions, ledger and payments must not be lost; webhooks are idempotent and replay safely from the provider |

## 3 · Restore procedure (verified by `scripts/backup-drill.mjs`)

1. Provision an empty database and storage location. Never restore over the live database.
2. Run `scripts/db-restore.sh <dump>`, then `scripts/objects-restore.sh <manifest>`.
3. Run `scripts/db-verify.sh` and `node scripts/backup-verify.mjs`. They check:
   - table row counts;
   - wallet, ledger and payment money totals;
   - row-level security enabled on every tenant table;
   - app-role privileges;
   - that every document has a file whose SHA-256 matches.
4. Point `DATABASE_URL` and object storage at the restored copy, then restart. `/readyz` must return 200.
5. Record the restore in the incident log, with the restore point and the verification output.

**Evidence to date:**
- The drill passes in CI on every push (PostgreSQL 16 container).
- It also passed locally in this phase: all rows and money totals matched, 51 tables had RLS, and 3/3 uploaded documents were hash-verified.

**Monthly drill:** REAP should run the same drill against the real provider before go-live and then monthly.

## 4 · Monitoring and alert thresholds (proposal)

| Signal | Source | Warn | Page (act now) |
|---|---|---|---|
| API liveness | `/healthz` | — | 3 consecutive failures (1 min) |
| Readiness | `/readyz` (returns 503 while draining) | 503 for 2 min outside a deploy | 503 for 5 min |
| Error rate | Access logs (5xx / all) | > 1 % over 5 min | > 5 % over 5 min |
| Latency | Access logs p95 | > 800 ms over 10 min | > 2 s over 10 min |
| Database pool | Pool waiting clients | > 0 for 5 min | Statement timeouts > 10 in 5 min |
| Worker | `/v1/system/health` job heartbeat | No heartbeat 5 min | No heartbeat 15 min, or any dead job |
| Energy connector | Connection staleness alert | Stale > 2 polling intervals | Auth failure (connection disabled) |
| Edge gateway out of contact | `edge.offline.*` alert (once when it opens, once when it ends) | No contact for 3 polls + 2 min | Same gateway offline for a working day |
| Edge delivery | `edge.telemetry_stale`, `edge.equipment_unreachable`, `edge.deliveries_rejected`, `edge.queue_backlog` alerts | Any | Still open after a working day |
| Edge data loss | `edge.data_loss.*` alert | Any reported loss | — (the period is recorded; it cannot be recovered) |
| Field sync exceptions | `/v1/system/health` → `field.sync`; Energy → Field work | Any waiting for a supervisor > 48 h | — |
| Charger commands | `commands.timeout` job | Any `timed_out` command | > 3 in 1 h at one site |
| Payments | Reconciliation, `payments.session_unpaid.*` | Any unmatched item > 24 h | Any session completed without captured payment |
| Security | Security-event thresholds (failed logins, refused cross-tenant access) | Threshold alert | Repeated alerts from one source |
| Audit chain | `GET /v1/platform/audit/verify` (weekly) | — | Any break |
| Backups | Backup job exit status and age | Last dump > 26 h | Last dump > 48 h, or a failed drill |
| Disk / DB size | Provider metrics | > 70 % | > 85 % |

Alerts go to `ALERT_WEBHOOK_URL`, de-duplicated for 15 minutes.

## 5 · Incident response

| Severity | Examples | Response |
|---|---|---|
| S1 | Data exposed across organisations; money wrong; platform down | Acknowledge within 30 min. Disable the affected capability (`CAP_<NAME>=off`, then restart). Preserve logs. Notify REAP leadership. Assess whether regulator or customer notification is needed under the applicable data-protection law (REAP's counsel) |
| S2 | One subsystem down (charging, a connector); repeated failed payments | Acknowledge within 2 h, business hours. Disable or degrade that capability. Inform affected customers |
| S3 | Single-user problem, cosmetic issue | Next business day |

**Rules:**
- Never fix data by hand without an audit note.
- Never re-send charger commands or payments to "catch up". Commands time out and are not retried automatically.
- Capability switches are the first containment tool. Equipment control is disabled platform-wide and stays so.

**After an incident:** within 5 business days, write a short review covering timeline, cause, fix and follow-up actions. Add a regression test where code was at fault.

## 6 · Deploy and shutdown

- Rolling deploy:
  1. On SIGTERM the API sets draining.
  2. `/readyz` returns 503, so the load balancer stops sending traffic.
  3. In-flight requests finish within `SHUTDOWN_GRACE_MS`, and the process exits.
- Migrations:
  - Run once per release as the migration job, with the **owner** login (`MIGRATION_DATABASE_URL`), before the API starts. The API and the worker use a login that cannot change the schema, so `MIGRATE_ON_START` is for development only.
  - Take a backup first and record its id with the release (docs/42).

## 7 · Phase 6.4 additions

**Alert `payments.contradiction.<paymentId>`.** The provider reported a capture for a payment Tropos recorded as failed or declined. Nothing was credited.
1. Open the payment's reconciliation case (Operations → Payment reconciliation). The case history shows a `discrepancy` event.
2. Obtain the provider's own record (settlement report or portal). Record it as evidence.
3. If the customer was charged: refund through the provider, or resolve with a second person, as finance decides. Never mark it paid on a statement.

**Operations shows "Not current: last updated HH:MM".** The last reload failed. Refunds, charger commands, tariff publishing and support replies are paused until a reload succeeds. Check `/readyz` and the API logs.

**Operations shows "Your access has ended".** The session expired or the membership was removed (401/403). Sign in again. If it persists, check the membership.

**Security report or suspected leak.** Follow `SECURITY.md`. For a credential: revoke or rotate it first, then remove it, then decide with REAP about history (`docs/security/history-scan.md`). Run `npm run check:secrets:history` at least quarterly while the repository is public.

## 8 · Phase 6.5: settling a capture reported after failure (exception case)

1. **Operations → Payment reconciliation** lists it with `exception: late_capture_after_failure`. The payer sees "under review"; nothing was credited.
2. Open an exception case, then obtain **independent** provider evidence: the settlement report or a portal record. The webhook alone is not accepted, and "not found" does not settle it.
3. A **second person** resolves:
   - **capture confirmed:** the payment is corrected to captured once, with a receipt, and wallet top-ups are credited once (audited `payment.correction.late_capture`);
   - **not captured:** the payment stays as recorded.
4. If the evidence conflicts, escalate to the provider, and resolve on its settlement answer.
