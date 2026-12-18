> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 5.5 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.5-ecosystem-acceptance`, from Phase 5.4 `e3576aea0533f227b3e1ecfc600070197812d794` (verified as the head of `feature/tropos-phase5.4-driver-experience`, PR #9, CI green).
- **Resume rule:** take the first row that is not Done. Each row is committed and pushed when verified. Local PostgreSQL for RLS tests: see "How to resume" at the end.

## Prioritised checklist

| # | Workstream (priority) | State |
|---|---|---|
| 1 | P0 Charging and transaction integrity: idempotency, session reservation, stop claim, engine locking, CSMS multi-instance (R-01), financial backstops | **Done** |
| 2 | P0 Security and access integrity audit, with regression tests | **Done** |
| 3 | P1 Financial accuracy: server-side spending summaries (currency-grouped, local periods, personal vs fleet) | **Done** |
| 4 | P1 Energy readiness: site-local reporting periods (**done in 3**), provenance, operational workflows | **Done** |
| 5 | P1 Cross-platform workflow tests (session → Operations, receipt ↔ ledger, alarm → work order → technician, assignments, access changes) | **Done** |
| 6 | P2 UX polish: Driver favourites, notification navigation, history paging (**done in 3**); Operations and Energy targeted fixes | **Done** |
| 7 | Experience Centre and demonstrations | **Done** |
| 8 | Acceptance run: all suites, Docker, backup and restore, load baseline | **Done** (Docker via CI) |
| 9 | Developer handover index, readiness matrix, merge sequence, risk register | **Done** |
| 10 | Phase 6 roadmap; completion report; PR | **Done** (docs/65, docs/phase5.5-completion-report.md, PR #10) |

## 1 · Charging and transaction integrity (P0)

### Reproduced first

`services/core-api/test/concurrency.test.ts` was run on PostgreSQL 16 with **two independent API instances** (`secondInstance()` in `test/helpers.ts`) **before** any fix:

| Scenario | Result before | Cause |
|---|---|---|
| 6 identical concurrent top-ups, one idempotency key | Wallet credited **6 times** (+30,000 instead of +5,000) | `idempotent()` was check → execute → record; all requests passed the check |
| Same key, different payloads, concurrently | **Both executed** | Same |
| One driver, 3 concurrent starts with different keys | **2 active sessions** | Only an application-level check; no database constraint per driver |
| Two drivers racing for one connector | Remote start sent **before** the session row was inserted; the loser got a 500 after the charger had been asked to start | Dispatch before reservation |
| Two concurrent stops | Both could call `remoteStop` | No claim |
| Concurrent polls on two instances | Read-modify-write of meter and state without a lock (lost updates possible) | `advance()` read outside the update transaction |
| CSMS frames for one charger on two instances (R-01) | Errors and inconsistent outcomes (shown by disabling the new lock and rerunning `csms-multi-instance.test.ts`) | Serialisation was an in-process promise chain only |

### Fixes

| Area | Change | Files |
|---|---|---|
| Idempotency | Claim first: `INSERT … ON CONFLICT DO UPDATE … WHERE state='failed' RETURNING`, then execute, then complete. A concurrent duplicate → 409 `request_in_progress`. Different payload → 409 `key_reused`. Failed attempt → marked `failed` and re-claimable. A claim left `pending` for over 10 minutes (process died) → 409 `previous_attempt_unknown`: never re-executed blindly | `src/modules/common.ts`, migration 0021 |
| Session start | **Reserve, then dispatch**: the session row is inserted as `requested` first. Database indexes enforce one session per driver that occupies a charger, and one per connector. A connector conflict is recorded as a failed session; nothing is sent to the charger. The dispatch outcome is written with a conditional update. A dispatch exception is recorded as failed ("start not confirmed"), not retried | `src/modules/charging.ts` |
| Unconfirmed starts | Engine tick fails `requested` reservations older than 2 minutes as "start not confirmed by the charger (outcome unknown; not retried)" and audits them | `src/services/charging.ts` (`failUnconfirmedStarts`) |
| Stop | Claimed with `UPDATE … SET stop_requested_at WHERE stop_requested_at IS NULL AND state=… RETURNING`: exactly one request, on any instance, sends `remoteStop`. A rejected or failed stop releases the claim; it is never retried automatically | `src/modules/charging.ts` |
| Engine | `advance()` re-reads the session `FOR UPDATE` and applies simulated events in the same transaction. A session left `finishing` (process died) is finalised on the next tick | `src/services/charging.ts` |
| CSMS (R-01) | Each frame is processed in one transaction holding `pg_advisory_xact_lock(hashtext('tropos.csms:<source>:<station>'))`. Events are applied inside a savepoint so a failing event still records the frame. The in-process chain is kept as a cheap first layer. **R-01 is resolved for multiple API instances on one PostgreSQL database** | `src/services/csms.ts` |
| Financial backstops | Unique indexes: one payment per session; one `charge` ledger entry per session; one `topup` ledger entry per payment | migration 0021 |
| Finishing vs active | `DRIVER_BUSY_STATES` (requested … suspended) is used for "one session per driver". `finishing` no longer blocks a new start | `src/services/charging.ts`, migration 0021 |

**Unchanged and documented:**
- Finalisation was already exactly-once (row lock, plus a `state='finishing'` guard) and keeps wallet debit, payment and receipt in one transaction.
- External providers are not claimed to be exactly-once. An ambiguous outcome is recorded as such for an operator.

**Not changed:**
- Idle fees are published in tariffs but not billed: `priceSession(..., idleMinutes = 0)`. Billing them needs plug-out time from the charger, which the simulator does not provide. This is to be shown to drivers (workstream 6) and is listed as technical debt.

### Tests
- New `test/concurrency.test.ts` (8, with two instances on PostgreSQL):
  - top-up key race;
  - payload mismatch race;
  - failed-then-retried key;
  - one driver racing starts;
  - two drivers racing for one connector;
  - concurrent stops (one payment, one debit);
  - concurrent polls on two instances (one payment, one debit);
  - unconfirmed start recovery.
- New `test/csms-multi-instance.test.ts` (2, PostgreSQL only):
  - split burst and redeliveries give one transaction row;
  - StopTransaction delivered to both instances bills once.
- Existing tests unchanged.
- **Results:** Core API 339/339 on PostgreSQL 16 with RLS (two instances) and on PGlite (2 PostgreSQL-only tests skipped there).

## 2 · Security and access integrity (P0)

**Method:** targeted tests for every workflow in the brief, reusing the existing isolation suites:

| Suite | Covers |
|---|---|
| `isolation-matrix` | Cross-organisation isolation |
| `security` | API and RLS tenant isolation, consent, government privacy |
| `security-review` | Log redaction, privileged tables, rate-limit spoofing |
| `reports-privacy` | Suppression and territory scope |
| `driver-vehicles` | Vehicle ownership |
| `config` | Production fail-closed: OIDC, upload scanner, seeding, secrets |

**New** `test/security-audit.test.ts` (8):
- A driver gets 404 or 403 for another driver's session, receipt, stop, refund request and payment status, and they never appear in its own lists or ledger.
- Drivers cannot list tenant sessions.
- Harbour Foods and Coral Cove cannot read each other's energy site, report, documents or work orders.
- A technician sees only granted sites and no money.
- A deactivated user's existing token fails on the next request.
- An ended fleet assignment removes the vehicle and blocks charging with it.
- Errors carry no stack, SQL or paths.
- **RLS on personal vehicles.**

**Finding (fixed):** the `vehicles` RLS policy let any member of the shared public driver tenant read every personal vehicle row. The API filtered correctly (Phase 5.4), but the database did not. Migration `0022_vehicle_privacy.sql`:
- personal vehicles are visible to their owner only;
- fleet vehicles keep tenant visibility;
- an assigned driver keeps access only while `valid_from <= now() < valid_to`.

The test fails without the migration on PostgreSQL (verified) and passes with it.

**No other weakness found.** This is internal testing only; an independent penetration test remains an external launch requirement.

## 3 · Financial accuracy and local reporting periods (P1)

**Findings**

| Severity | Finding |
|---|---|
| High | **Drivers could not read their own payment records.** `payments` and `refunds` had tenant-only RLS, and a charging payment belongs to the operator's tenant. `GET /v1/sessions?scope=mine` therefore returned no payment status or receipt number for drivers, so "unpaid" never showed in History. Fixed by migration `0023_payer_read.sql` (read-only, payer's own rows); tested both ways |
| High | The Driver's monthly and per-vehicle spend was computed client-side from the first 50 sessions, summed across currencies, and treated unpaid as spent |
| High | Every report period used UTC days (`T00:00:00Z`). In Grenada an evening charge after 20:00 counted on the next day or month: energy, fleet costs, operator and host reports, accounting export, energy exports and client reports |

**Changes**
- `GET /v1/me/spending?period=YYYY[-MM[-DD]]&timeZone=` (default `America/Grenada`), built from the session and payment records:
  - per currency, never combined;
  - `personal` (wallet or card), with captured, unpaid, refunded and net amounts;
  - `fleet` (billed to a fleet account) kept separate;
  - per-vehicle rows;
  - explicit period with UTC bounds and zone.
- `GET /v1/sessions` adds cursor paging (`before`, `nextBefore`; limit up to 500).
- Shared `domain/periods.ts`: `localPeriod`, `localMidnightUtc`, `zoneOffsetMinutes`, `localDate`. These are DST-safe and unit-tested, including the New York 23-hour day.
- Core `localRange` / `localStart` / `localEndOfToday` / `localMonthStart` replace UTC midnights in:
  - `energy.ts` (site endpoints use the **site's** zone; the portfolio uses `timeZone`, default Grenada);
  - `energy-services.ts` and `energy-import.ts` (site zone);
  - `fleet.ts`, `reports.ts`, `accounting.ts`, `assets.ts`, `planning.ts` (Grenada default).

  Responses state the period: Energy site `reportPeriod` and portfolio `period`, each with zone and basis.
- **Driver:**
  - Home and History use the server summary, with the main currency first;
  - other currencies are shown separately ("+ Bds$ 96.00"), and unpaid and fleet-billed counts as notes;
  - "—" with a message when the summary is unavailable;
  - Garage shows per-vehicle spend per currency;
  - History has "Show earlier sessions" (cursor paging).

**Tests**
- Core `spending.test.ts` (6):
  - 74 fixture sessions (more than 50), XCD and BBD, failed payments, a partial refund, fleet-billed sessions, and a 22:30 local session on 31 Oct that UTC would put in November;
  - isolation;
  - invalid input;
  - full paging;
  - payer-read policy both ways.
- `local-periods.test.ts` (3): the hourly series starts at local midnight, the portfolio states its zone, an invalid zone gets 400.
- Shared `periods.test.ts` (4).
- Driver unit tests: month and vehicle views (Driver 44).
- **Results:** `npm run check` pass (Core 354 + 2 PostgreSQL-only); Driver browser tests 36/36.

**Not changed:** host and operator report **windows** remain caller-chosen dates, now interpreted locally. Sites outside Grenada in a portfolio report keep their own zone, shown in each site's `timezone`.

## 4 · Energy readiness (P1)

**Per-metric provenance (resolves the documented "row-level provenance" limitation).** Migration `0024_channel_provenance.sql` adds `energy_intervals.channel_provenance` (JSONB): per channel, a source that differs from the row's own.
- **CSV import:** where the row outranks the import (for example vendor-reported generation), channels the row does not hold are filled from the file and labelled `csv_import`. Channels it holds are never touched. The import reports `mergedChannels`. When the import replaces the row, the overlay is reset.
- **Connector (vendor) writes:** when a connector outranks an imported row, the channels that row already held keep their own provenance in the overlay.
- **Readers:** the energy summary provenance per channel uses `coalesce(channel_provenance->channel, row)`. The interval CSV export adds a `channel_provenance` column (e.g. `consumption=measured/good/csv_import`).
- The precedence rule itself is unchanged. Missing data is still `null` and never zero.

**Operations workflow fixes**
- A work order's `alarmId` must belong to the same site or charger (it was unchecked). Without this, a foreign alarm could be linked and then cleared by closing the work order.
- `GET /v1/work-orders?assignedTo=me` gives a technician their own queue.
- Already present and now covered end to end: assignment eligibility, findings required to close, closure clears the alarm and returns the device to service, and the client sees the closed order.

**Energy app**
- The stale-telemetry time is shown in the site's local time (it said "UTC" next to "times in <zone>").
- The chart's accessible label states its local time zone.

**Already in place from earlier phases and re-verified by the existing tests:**
- import validation and duplicate detection (per source and site);
- corrections (an import can correct an earlier import);
- stale and missing warnings;
- planned facility without telemetry;
- client reports and sign-off.

## 5 · Cross-platform workflows (P1)

New `test/cross-platform.test.ts` (7), all through the API the apps use:

| # | Workflow | Checked |
|---|---|---|
| 1 | Driver completes a session | Operations' tenant list shows the same energy, gross and receipt; the driver's own list shows payment status and receipt |
| 2 | Charging payment | Session gross = payment amount = −ledger debit, one currency, net + tax = gross; the receipt HTML carries the receipt number, tariff version and amount; `/v1/me/spending` includes it |
| 3–5 | Energy alarm → work order | Assigned technician sees it in `assignedTo=me`; closing without findings is refused; closing with findings clears the alarm and puts the device in service; the client sees it closed; a foreign alarm id is refused; an ineligible assignee is refused |
| 6 | Fleet assignment in Operations | The vehicle appears in Driver with its assignment; ending it removes it |
| 7 | Access change | Deactivation blocks the next request; reactivation restores access |

**Results:**
- Core API 362 + 2 PostgreSQL-only;
- PostgreSQL run of the new and changed suites;
- Energy browser tests 16/16.

## 6 · User-experience polish (P2)

**Driver**
- **Favourites are saved to the account.** Migration `0025_driver_favourites.sql` adds a table private to its owner under RLS. `GET/POST /v1/me/favourites` accepts only sites the caller can see, up to 100. Toggling is optimistic and reverted on failure. The Map list has a "★ Favourites" filter with an empty state.
- **Notification navigation:** a charging notification opens that session's receipt, or the live session while it is still open. Other kinds are not tappable (no target screen).
- History paging and the spending summary were done in workstream 3.
- **Idle fee:** shown as "not billed in the beta" on Scan, because idle fees are not metered yet.
- Favourite buttons have names and selected state.

**Operations and Core**
- Dispute decisions are claimed with `UPDATE … WHERE decision IS NULL RETURNING` before any refund is issued. A second, concurrent decision gets 409.
  - The concurrency test passes with the new code.
  - It **also passed against the old code** in this environment (the race window was not hit), so this is a defensive fix, not a reproduced defect.
- The refund notification uses the payment's currency (it was hard-coded "EC$").
- Already present and verified: charger commands have a confirmation step; refunds are a two-step choice-then-commit with a busy guard; user deactivation and subscription changes ask for confirmation.

**Energy:** stale time and chart label in local time (workstream 4).

**Tests**
- Core: favourites (isolation, visibility, auth) in `driver-services.test.ts`; concurrent dispute decisions in `concurrency.test.ts`.
- Browser `driver-ui.spec.ts`: favourites survive a reload and appear in the filter; a notification opens its receipt.
- **Results:** Driver browser tests 6/6 in that file; PostgreSQL 34/34 for the changed suites.

## 7 · Experience Centre and demonstrations

- **Experience Centre** (`apps/operations/public/start.html`, development only): new **Ecosystem journeys**:
  - solar site onboarding and data import (mixed-source provenance);
  - fault detection and maintenance response (manager → technician → client);
  - organisations, users and ecosystem reporting.

  Together with the guided and Driver journeys, every one of the nine demonstrations in the brief has a linked path through the real apps.
- **`docs/demo-guide.md`:** launch instructions, what to say first (simulated, not a tax invoice, network data only), a table mapping each of the nine demonstrations to its journey and what it proves, and resilience demonstrations.
- **Screenshots:** `docs/screenshots/phase5.5/` (8):
  - Experience Centre journeys;
  - Energy data import, maintenance, performance in local time, technician view;
  - Driver Home month summary, History, Map favourites filter.
- **Found while capturing:** Driver "Last charged yesterday" counted 24-hour blocks. A session at 23:56 on 30 Nov (Grenada) showed "yesterday" on 2 Dec. It now uses local calendar days (unit test).
- **Tests:** Experience Centre link tests (Operations e2e) pass. The demo smoke test runs in workstream 8.

## 8 · Acceptance run (3 Dec 2026, this sandbox)

All runs used this branch, local PostgreSQL 16 (port 55432) and synthetic data. Nothing contacted a charger, payment provider or inverter portal.

| Check | Command | Result |
|---|---|---|
| Repository gate | `npm run check` | Pass. Core 364 + 2 skipped (PostgreSQL-only), Driver 45, shared 28, API client 4; typecheck, lint, openapi contract, privileged-path inventory |
| Core on real PostgreSQL (RLS, two instances) | `TEST_DATABASE_URL=… npx vitest run --no-file-parallelism` | **366/366** (49 files, 95 s), including the CSMS multi-instance tests |
| Browser (Operations, Energy, Driver demo and live) | `npm run e2e:prepare && npx playwright test --trace off` | **77/77** (2.8 min) |
| Upgrade migration | Phase 5.4 commit `e3576ae`: `db:migrate` + seed (0001–0020, 420 sessions, 420 payments, 13,440 intervals); then this branch's `db:migrate` | 0021–0025 applied; row counts unchanged; the four new unique indexes exist; existing idempotency rows became `completed`; `channel_provenance` is `{}` on existing rows; a second run reports "schema up to date" |
| Backup and restore drill | `node scripts/backup-drill.mjs <upgraded db> <empty db>` | Pass. Database and uploaded files restored; counts and money totals match; 53 RLS tables; application-role grants intact; 3/3 documents verified by checksum |
| Production-profile start-up | `node scripts/profile-smoke.mjs <empty db>` | Pass. Nothing simulated; charging, payments and wallets off (503); Energy live; dev sign-in absent |
| Staging profile | `STAGING_SMOKE_DATABASE_URL=… node scripts/staging-smoke.mjs` | Pass. Config guards, migrations, admin bootstrap → invitation → OIDC sign-in with MFA (mock IdP), synthetic data absent, dev routes hidden |
| Demo | `npm run demo:smoke` | Pass. 4 apps up; all Experience Centre links resolve (39 Operations roles, 7 personas) |
| Native configuration | `node scripts/verify-native-config.mjs` | Pass. 4 Android permissions (camera, internet, notifications, vibrate), 0 prebuild warnings; generation only, no APK/IPA built |
| Clean install | Fresh `git clone` of `bcfad8a`, `npm ci`, `npm run check` | Pass in 3 min 20 s (all suites as above; `npm audit --omit=dev --audit-level=high` passes: 3 moderate, 0 high or critical) |

### Load test against the previous baseline

The command was `node scripts/load-test.mjs http://127.0.0.1:4000 30 25`, with one local API instance on the upgraded PostgreSQL database. The per-account rate limits were raised for the run (`RATE_LIMIT_PER_MIN`, `RATE_LIMIT_PER_USER_PER_MIN`). With the default limits, the single test accounts receive 429s within seconds, which is the intended abuse protection. Phase 5.4 code was run on the same machine and database for a like-for-like baseline. The documented 377 req/s came from a different session and machine.

| Run | Throughput | Errors | p95 `/v1/sites` | p95 energy portfolio |
|---|---|---|---|---|
| Phase 5.4 (`e3576ae`), same machine and database | 358 req/s | 0 | 68 ms | 183 ms |
| Phase 5.5 before fix (two runs) | 314 / 311 req/s | 0 | 76 ms | 204–208 ms |
| **Phase 5.5 after fix** | **338 req/s** | **0** | **73 ms** | **204 ms** |

- **Regression found and fixed.** The new local-period helpers (`packages/shared/src/domain/periods.ts`) built new `Intl.DateTimeFormat` objects on every call, about 320 µs per period calculation. Because the server is single-threaded, every endpoint slowed. Formatters are now cached per zone (≤ 500 zones), about 30 µs per call (11×). The CSV importer's private copy of the offset calculation, about 300 µs per row, now uses the shared cached helper; this also removes a duplicate.
- **Remaining ~6%** is in the Energy aggregations: per-channel provenance (0024) adds a JSONB lookup per row and channel. This is the measured cost of reporting each channel's source honestly. If it matters at scale, a follow-up can materialise it in the hourly rollups.
- **Not a capacity claim.** This is one process on a shared sandbox. Production capacity has to be measured on the target infrastructure (`docs/50-performance.md` §3).

### Upgrade note for operators (migration 0021)

0021 creates unique indexes:

- one active session per driver;
- one payment per session;
- one charge debit per session;
- one top-up credit per payment.

If an existing database already violates one of these (possible only through the pre-5.5 races this phase fixed), the migration fails and rolls back; nothing is half-applied. Run this before upgrading; each query must return no rows:

```sql
SELECT user_id FROM charging_sessions WHERE state IN ('requested','authorising','handshake','charging','suspended') GROUP BY 1 HAVING count(*) > 1;
SELECT session_id FROM payments WHERE session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
SELECT session_id FROM ledger_entries WHERE kind = 'charge' AND session_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
SELECT payment_id FROM ledger_entries WHERE kind = 'topup' AND payment_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
```

Any rows found need a finance or support decision (which record stands) before the upgrade. They are not deleted automatically.

### Not executed here (and why)

- **Docker image build and container smoke:** the Docker daemon is not available in this sandbox (`/var/run/docker.sock` absent). The CI job "Docker image build + container smoke test" is the evidence; see the PR checks.
- **Staging on real hosting, an independent penetration test, device builds (EAS), and load tests on target infrastructure** need owner-provisioned services and are outside this sandbox.

## How to resume
- Local PostgreSQL 16 for RLS tests:

  ```
  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -l /var/lib/postgresql/pg.log -o '-p 55432 -k /tmp' -w start"
  ```

  (remove a stale `postmaster.pid` first if needed). Then run `TEST_DATABASE_URL=postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test npx vitest run --no-file-parallelism` in `services/core-api`.
- Before each commit: `git add -A && npm run check`, then read the result.
- Browser tests: `npm run e2e:prepare && npx playwright test --trace off`. Stop any running `npm run demo` first (ports).
