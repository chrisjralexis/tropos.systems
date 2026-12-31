# 58 · Operations runbook: backup, recovery, monitoring and incidents (Phase 5)

**Status:** procedures and tooling are built and tested locally and in CI. **No production
environment exists.** Nothing here has been run against REAP infrastructure. The targets are
proposals for REAP to approve.

## 1 · Backup scope and schedule

| What | How | Schedule (proposal) | Retention |
|---|---|---|---|
| PostgreSQL (all tenant data, audit chain, ledger) | Managed point-in-time recovery (provider) | Continuous WAL | 7–14 days PITR window |
| PostgreSQL logical dump | `scripts/db-backup.sh` (pg_dump custom format, with a manifest of every table's content) to separate storage | Every night with the files, `scripts/backup-nightly.sh`: also to another provider, read back and compared (C.11A); and before every migration | 30 daily, 12 monthly |
| Uploaded files (documents, inspection images) | `scripts/objects-backup.sh` (manifest with SHA-256 for every object). It compares the copy with the files that the database backup in the same folder knows, and ends with an error and an alert when one is missing or changed | Daily, after the database dump | Same as the database dump it pairs with |
| Object storage versioning | Provider setting | Always on | 30 days for non-current versions |
| Secrets | Provider secret manager. Never in backups | On change | Provider |

A database dump and a file backup taken together form one **restore point**. The file manifest is
checked against the `documents` table twice: when the copy is made, and on restore.

**"INCOMPLETE" from the backup of the files:** everything that is there was copied, and at night it was also taken to the other provider. A file that the database knows is gone or altered. Do not remove older copies: one of
them may be the only one that has it. Look for the key in the manifests of earlier nights and in the versions of the bucket, put the file back, and run the backup again. An installation that never stored a file is copied without an error.

## 2 · Recovery objectives (proposal; REAP to approve)

| Deployment | RPO | RTO | Basis |
|---|---|---|---|
| Energy-only pilot | ≤ 24 h (dump), ≤ 15 min with PITR | ≤ 8 h, business hours | Monitoring data can be re-pulled from the vendor portal or re-imported from CSV |
| Charging and payments | ≤ 15 min (PITR required) | ≤ 4 h | Sessions, ledger and payments must not be lost; webhooks are idempotent and replay safely from the provider |

## 3 · Restore procedure

Rehearsed in CI on a new server (`scripts/staging-rehearsal.mjs recover`).

Never restore over the live database. The live one stays as it is until the copy is verified: it is evidence, and what is missing in the copy can be read from it.

0. **Stop what is left of the old system,** its worker first. A worker that goes on in the lost system does the same work as the one of the copy: it sends the same messages, and what it writes is lost.
1. **New places:** an empty database (on a new server: `deploy/managed-db-setup.sql` first) and an empty bucket.
2. **Database:** `TARGET_DATABASE_URL=<schema owner> TROPOS_IMAGE=<the release, by digest> scripts/db-restore.sh <file>.dump`.
   Bring the `.sha256` and the `.manifest` with the `.dump`: without them it refuses before it writes anything, because nobody could say whether the copy is the original (`TROPOS_OLD_BACKUP=yes` restores without them, and says what was
   not compared). It refuses a target that is not empty, compares the copy with the manifest, **every table by its rows and its content**, the policies, triggers, rules, columns, indexes, functions and rights, and only then applies newer
   migrations. "The manifest is not complete" means that the manifest was cut off or changed: take the one of the other copy.
3. **On a new server** the rights of the running login come from step 1; nothing is granted afterwards (C.11A).
4. **Files:** `S3_ENDPOINT=… scripts/objects-restore.sh <file>.tar.gz s3://<the empty bucket>`.
5. **Start the API of the same release, without the worker and without public hosts,** with the new `DATABASE_URL` and `S3_BUCKET`. Then in its container: `cli.mjs verify`, and `cli.mjs documents-verify`, which reads every stored
   file and compares it with the hash recorded at its upload.
6. **What is missing, and what came back:** `DATABASE_URL=<the old one> scripts/db-since.sh <file>.dump.manifest` lists what people and the system recorded after the backup, by time and id.
   **First what was taken back.** Access, consent, a role or an invitation that somebody ended after the backup is in force again in the copy. The list begins with it. End each of them once more before anybody can sign in.
   When the old database cannot be read, ask every customer whether they ended anybody's access since the time of the backup.
   **Then the work that starts by itself.** Step 2 ended with what waits in the copy; it begins with the first worker. A message (`message.send`, `notify.push`) that was sent between the backup and the loss is sent a second time;
   the link of an invitation works once all the same. Cancel what is not wanted (Operations → *Platform console* → *Messages*). The other jobs are made to be run twice, and a job that was under way when the system was lost is
   taken up after five minutes. **Now start the worker.**
   **Then what was lost.** The incident owner decides who enters it again. Payments and charging sessions are never entered by hand: they are settled with the provider's record (§8).
   **Phones, technicians on site first:** a phone does not send again what the lost server had confirmed. What it still holds it sends by itself when it is opened, and Core refuses it while the start of its visit is lost.
   Have the lost records entered again, the start first. Then look at what waits for a decision (Energy → *Field work* → *Work not saved*), and have each refused record entered again before it is closed there.
   When the old database cannot be read, ask everybody who recorded something since the time of the backup ([121 §2](121-pilot-review-rehearsal.md#2--loss-and-recovery)).
7. Switch the public hosts to the copy. Write down the restore point, the output of steps 2, 5 and 6, and who decided.

With provider tools (point-in-time recovery) steps 1 and 2 are the provider's; the rest is the same. `scripts/db-verify.sh <manifest>` works on any copy, before new migrations and before anybody uses it.

**Measured on one machine, synthetic data, 23 December 2026:** backup 2 s, restored on a new server and ready 10 s after the start; 149 tables the same by content. That says that the way works. How long it takes with real data
on the real provider is measured in the staging drill; the targets of §2 are still proposals.

**Every week, without a person:** `scripts/restore-check.sh <folder>` restores the newest copy into a throwaway database and compares it. It shows that the copy is good, not that the service can be recovered.

**Monthly drill:** the procedure above against the real provider, by a person, before go-live and then monthly. CI also runs `scripts/backup-drill.mjs`.

## 4 · Monitoring and alert thresholds (proposal)

| Signal | Source | Warn | Page (act now) |
|---|---|---|---|
| API liveness | `/healthz` | — | 3 consecutive failures (1 min) |
| Readiness | `/readyz` (returns 503 while draining) | 503 for 2 min outside a deploy | 503 for 5 min |
| Error rate | Access logs (5xx / all) | > 1 % over 5 min | > 5 % over 5 min |
| Latency | Access logs p95 | > 800 ms over 10 min | > 2 s over 10 min |
| Database capacity | `/v1/system/health` → `database.capacity` (size, connections); provider metrics | > 70 % of the connections | > 85 % |
| Files waiting for the scanner | `/v1/system/health` → `documents.scan` | Any for 1 h | Any for 6 h |
| Worker | `health.worker` alert from the API copies (C.10.8); `/v1/system/health` | No heartbeat 3 min | No heartbeat 15 min, or any dead job |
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

## 7 · When a part fails

Each row was broken on purpose and watched from outside (`scripts/staging-rehearsal.mjs faults`, `gateway`; 23 December 2026, one machine, synthetic data). Seconds are those of that machine.

| What fails | What people notice | What comes back by itself | Who is told | What you do |
|---|---|---|---|---|
| **Database away** (network, provider) | "Temporarily unavailable", at once for new requests; a request on its way waits at most 35 s. Nobody is signed out | Everything, about 1 s after the database answers. No restart | `health.database` from each API copy after two minutes; the uptime check on `/api/readyz` | The provider's status page. If it does not come back: §3 |
| Database restarts | At most a few failed requests | Everything | — | Nothing |
| **One API copy dies** | Nothing; the other one answers | Docker starts it again | — (health page) | If it repeats: its log, then memory |
| **Worker dies** | Nothing | Docker starts it again; it takes up what was waiting, nothing twice | — | Nothing |
| **Worker stays away** | Nothing at first: no new alarms, reports, readings of vendors | No | `health.worker` from each API copy, 3 to 5 minutes after its last sign of life | `docker compose up -d worker`; its log |
| **Malware scanner stops** | A new file is locked and cannot be opened | Scanned and released about 30 s after the scanner is back; after hours, up to six hours later | Dead job after the last try | Start it. Files waiting: health page, `documents.scan`. Never open the lock by hand |
| **File storage away** | Uploads and downloads: 503 "cannot reach its file storage … not stored". No record without a file. The rest works | Yes | Error reports | The provider's status page |
| **Identity provider away** | Who is signed in works on. A new sign-in is refused with that reason | Yes | Uptime check of the provider | Its status page |
| **Gateway away** | Readings arrive late, once each, up to its buffer | Yes | `edge.offline`, and `edge.data_loss` if its buffer was too small | [103](103-field-edge-staging-package.md) |
| A change is sent twice, or late | Nothing: applied once | — | A supervisor sees late field work that no longer fits | [103](103-field-edge-staging-package.md) |
| **Migration fails half-way** | Nothing; the old version works on | Nothing of it stays | The job's exit code | Do not start the new version. Correct the migration in a new candidate |
| **Update without its migration** | Nothing: the first new copy never gets a request and the roll stops | No | `scripts/rolling-restart.sh` ends with 1 | Migrate and roll again; or the previous image: `up -d --no-deps api`, then roll |
| **Alert address wrong or away** | Nothing | Three tries | "ALERT NOT DELIVERED" in the log. **Nobody is called** | Test it monthly: `cli.mjs verify --send-test-alert` |
| **Backup fails** | Nothing | No | `backup.failed` if the job has `ALERT_WEBHOOK_URL`; a backup that never ran only shows in the uptime service (`BACKUP_PING_URL`) | Repeat it the same day |

**Updating the web servers** interrupts each of them for about 5 s: every one exists once. The two API copies are updated without a failed request. Announce it, or use a quiet hour.

**Order in every incident:** look (`/api/readyz`, health page, container states), keep (copy the logs before a restart), then change one thing. Write down when it began, who was affected and what was done. Who is called at night, and who tells customers, is OA-27.

### Forward, back, or refused

| | When | How |
|---|---|---|
| **Go forward** (the rule) | A function is wrong, data is right | Switch the function off if possible ([79 §6](79-release-manifest-and-consolidation.md#6-rollback)); a corrected candidate through the same checks |
| **The previous image** | The new version does not work, and no newer migration forbids it | `/readyz` of the previous image decides: it answers "not ready" when a migration does not allow it, and then gets no request. Nobody has to know this by heart |
| **Refused** | A facility has been closed, and the previous image does not know that (1.0.0-rc.2) | Since migration 0096 the database refuses it. Only a written decision of the owner lifts that ([42](42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)) |
| **Restore the backup** | Data itself was damaged | §3, with the list of what is missing. The owner decides, because work of customers is lost |

## 7a · Messages and what to do (Phase 6.4)


**Alert `payments.contradiction.<paymentId>`.** The provider reported a capture for a payment Tropos recorded as failed or declined. Nothing was credited.
1. Open the payment's reconciliation case (Operations → Payment reconciliation). The case history shows a `discrepancy` event.
2. Obtain the provider's own record (settlement report or portal). Record it as evidence.
3. If the customer was charged: refund through the provider, or resolve with a second person, as finance decides. Never mark it paid on a statement.

**Alert `charging.no_start_reading.<sessionId>`, or a transaction "ended without a meter reading".** Nobody knows the energy, so nothing was priced or charged. Look for the reading with the operator of the charger. Resolve the transaction with a note of what was found; do not charge an estimate.

**Before a production migration of a database with readings:** `npm run db:energy-preflight` ([53 §1a](53-energy-data.md#1a--readings-from-before-the-rule-never-negative)). It only reads.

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
