> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 6 · Progress checkpoint

- **Branch:** `feature/tropos-phase6-pilot-transition`, from RC-1 `15e89c5` (Phase 5.5 head, draft PR #10).
- **Draft PR:** see §PR below.
- **Main:** untouched; nothing merged, retargeted or force-pushed.

**Session priority (per brief):** Phase 6A (infrastructure and Energy pilot), then the foundations of Phase 6T (Tropos Transition). Phases 6B and 6C are prepared, not activated.

## Workstreams

| # | Workstream | Completion criteria | Status |
|---|---|---|---|
| 1 | Release consolidation | Ancestry and CI verified; migration preflight script tested on real data; rollback compatibility documented; dependency advisories triaged; RC checklist (docs/66) | **Done** |
| 2 | Infrastructure and deployment readiness | Provider decision matrix; staging and `energy_production` env templates; safe verification scripts for real-account services; fail-safe config tests; deploy and rollback workflow | **Done** (in code; nothing provisioned) |
| 3 | Data-integrity findings | Each finding reproduced by a failing test before the fix; institutional reports exclude synthetic data; no hard-coded provenance; no silent factor fallback; missing never zero; ambiguous money and charger outcomes never auto-retried | **Done** |
| 4 | Energy pilot | Owner onboarding workflow end to end; warranty records; revision history; monthly client report; acknowledgement and dispute; 4-week pilot programme document | **Done** |
| 5 | REAP St Andrew facility and Huawei | Facility recorded as planned (not commissioned), separate from synthetic assets; connector review (quota, backfill, rotation, failure monitoring); 14-day ±2 % validation plan; SmartLogger alternative | **Done** (in code; nothing connected) |
| 6 | Operations architecture | First extractions from `OpsApp.tsx` behind tests; CitrineOS hardware-in-the-loop suite prepared (not run) | **Started** (first extraction + HIL verifier; refactor continues) |
| 7 | Driver preparation | Native readiness review; TestFlight and Android internal-testing procedure | **Done** (procedure; no build possible without REAP accounts) |
| 8 | Tropos Transition MVP | `transition_mrv` capability (off by default); `/v1/transition` API (country dashboard, register, NDC targets, CSV submissions, review → publish workflow, approved reports); jurisdiction isolation with negative tests; `apps/transition` | **Done** (MVP on synthetic data) |
| 9 | Experience Centre | Four platforms plus Core administration; five guided journeys; `npm run demo` and demo smoke pass | **Done in code** (smoke run in the acceptance pass) |
| 10 | Handover, report, PR | Architecture, costs, risks, Transition specification, Grenada pilot concept, CARICOM roadmap; completion report; CI green | **Done** (CI on PR #11) |

## 1 · Release consolidation: done

**Baseline (3 Dec 2026):**
- Core 366/366 on PostgreSQL 16 with RLS;
- CI green on `15e89c5` in all four jobs;
- migrations 0001–0025;
- `npm audit`: 3 moderate (build-time Expo tooling), 0 high or critical.

**Delivered:**
- `scripts/upgrade-preflight.mjs` (`npm run db:preflight -- <url>`): read-only, exit code 1 on conflicts.
- `docs/66-release-candidate.md`: RC-1 definition, release strategy, upgrade and recovery, rollback compatibility of 0021–0025, dependency decision, reviewer checklist.

**Evidence:** preflight on a Phase 5.4 database with an injected duplicate:
- the preflight reported FAIL and exited 1;
- the migration failed and rolled back completely;
- after the duplicate was resolved, the preflight passed and the upgrade applied 0021–0025;
- the preflight then reported the check as enforced (SKIP).

## 2 · Infrastructure and deployment readiness: done in code (nothing provisioned)

**Delivered:**
- **`cli.mjs verify` (`services/core-api/src/ops/verify-env.ts`):** runs inside the deployed image, using the environment's own settings, and never prints secrets. Checks:
  - database: PostgreSQL ≥ 16, application role not superuser or BYPASSRLS, TLS, RLS tables, no pending migrations;
  - OIDC: discovery issuer match, JWKS keys; MFA enrolment flagged for manual IdP confirmation, never claimed;
  - S3: one probe object written, read back and deleted;
  - ClamAV: the EICAR test string is detected and clean data passes;
  - error-reporting and alert destinations (`--send-test-alert` sends one alert);
  - public URL: `/healthz`, `/readyz`, HTTPS, HSTS, certificate expiry.

  Staging and production treat gaps as FAIL (exit 1); demo only warns.
- **`deploy/staging.env.example`:** private staging template. It uses the `AWS_*` key names the API actually reads; the compose file had masked that.
- **`deploy/deploy-workflow.example.yml`:** manual, approval-gated sequence (backup → preflight → migrate → roll out → verify). Deliberately **not** in `.github/workflows`.
- **`docs/67-deployment-runbook.md`:** topology, cloud-provider decision matrix (cost, region and residency, complexity, Caribbean expansion), required services with how each fails safely, first and repeat deployment, rollback, backup schedule and drills.

**Evidence:**
- `test/verify-env.test.ts` (4) passes on PGlite and PostgreSQL;
- the bundled `node dist/cli.mjs verify` ran against local PostgreSQL 16: role, RLS on 53 tables, 25 migrations and storage round-trip all PASS.

**Not done (needs REAP accounts):**
- provisioning;
- a real IdP, bucket, ClamAV, alert channel or TLS certificate;
- the provider restore drill;
- running `verify` against a real environment.

## 4–5 · Energy pilot; REAP St Andrew facility and Huawei: done (nothing connected)

**Audit first.** These existed before Phase 6 and were re-verified by their suites, so they were not rebuilt:
- organisation registration;
- sites and equipment;
- CSV import with corrections and audit;
- alarms → work orders;
- inspections;
- warranty claims;
- maintenance plans;
- monthly reports with acknowledgement and dispute;
- Huawei session, quota, rate limits, discovery, suspect values, credential rotation and failure alerts.

**Gaps found and filled:**

| Gap | Change | Evidence |
|---|---|---|
| No guided onboarding for an owner | `GET /v1/energy/sites/:id/onboarding`: 12 steps derived from records, from owner account through maintenance plan. Placeholder serials never count. Planned sites mark data steps "not yet". Energy app **Onboarding card** on the site overview | `energy-pilot.test` (3, with cross-tenant negative); Energy e2e |
| Synthetic and real records indistinguishable | Migration **0026**: `record_kind` (client / project / synthetic), `ac_kw`, `location_precision`. API-created sites are always `client`. The site subtitle shows "synthetic demo asset" or "REAP project record" | `energy-pilot.test` |
| The REAP facility fixture was wrong (St. David, 260 kWp, inverters "to be selected", invented commissioning date 2027-06-30) | Corrected to the brief: St. Andrew, 223.2 kWp DC / 200 kW AC, 4 × SUN2000-50KTL-M3, SmartLogger3000A, meter TBC. Placeholder serials, approximate location, **no commissioning date (planned)**, no connection | `energy-pilot.test`; `energy.test` assertion corrected (it pinned the invented date); Energy e2e updated |
| **Outages longer than one vendor window left permanent gaps; no historical backfill** | The poll window walks forward from the cursor (one window per poll, within quota). An empty past window advances; an unparseable one does not. `POST /v1/energy/connections/:id/backfill` (energy.write, ≤ 3 years, audited). `dataThrough` shown on connections | `energy-pilot.test` (3: contiguous 70-day walk, empty-window advance with no zeros, permissions) |
| Site creation could not record AC capacity or survey status | `acKw`, `locationPrecision` on create; update accepts `acKw`, surveyed `lat`/`lng` (sets surveyed) and `commissionedOn` | `energy-pilot.test` |

**Documents:**
- `docs/68-energy-pilot-programme.md`: 4-week plan, 8 acceptance criteria, baseline measurements, 4 user-testing scripts, support procedure;
- `docs/56` Phase 6 update.

The 14-day ±2 % parallel validation and the SmartLogger gateway alternative were already specified in docs/56. They remain **not performed and not built**: Huawei's official specification, credentials and the Modbus definitions are needed first.

**Privileged paths:**
- `integrations.ts` 6 → 8 (backfill zone read and cursor move, after `siteAllowed`);
- new `energy-onboarding.ts` 1 (owner count only).

**Results:**
- `npm run check`: Core 393 + 2;
- Energy e2e 16/16;
- 9 Energy-related suites on PostgreSQL: 63/63.

## 6 · Operations architecture: started

- **First extraction behind tests:** pure view-model helpers moved from `live.ts` to `apps/operations/src/model/format.ts`, with unit tests (`tests/format.test.ts`, run by `tsx --test` in the Operations test script).
- **Defect found during extraction:**
  - the operator dashboard's **Revenue MTD** and the revenue waterfall summed site amounts with a helper that turned a missing (mixed-currency) amount into 0;
  - totals were silently understated and shown under one currency.

  New `sumMoney()` never adds across currencies or counts a missing amount. An incomplete total shows "—" with the reason.
- **`OpsApp.tsx` (1,455 lines)** is not yet split. The next extractions, each behind component or unit tests, are:
  1. session and charger view models;
  2. finance and reconciliation;
  3. support;
  4. platform administration.
- **CitrineOS hardware-in-the-loop:** the protocol (docs/48 §5) now has an executable **verifier**, `scripts/hil-verify.mjs`:
  - it is read-only and never sends a command;
  - it requires `HIL_AUTHORISATION_REF` and refuses production;
  - it checks each phase's pass criteria from the records (frames applied, no energy mismatch, priced once, recovered sessions, commands settled) and writes evidence to `docs/evidence/hil/`.

  Run locally against synthetic data, it correctly reports the phases with no evidence as FAIL. **No physical charger has been tested.**
- OCPP 1.6J and 2.0.1 support is unchanged (CitrineOS adapter); no new charging backend was introduced.

## 7 · Driver preparation: done (procedure)

- `docs/70-driver-native-testing.md`:
  - readiness review across 11 areas, with evidence;
  - prerequisites (Apple, Google and Expo accounts owned by REAP);
  - build and distribution commands;
  - device matrix and an 8-step script;
  - exit criteria for the closed beta.
- **Fixed:** the EAS `development` profile pointed the emulator at the CitrineOS lab port (8787) instead of Core (4000).
- **Not done:** native builds and device tests. They need REAP's accounts. Location and push stay off.

## 8 · Tropos Transition MVP: done (synthetic data)

**Part 1 (Core):**
- migration 0027;
- the `transition_mrv` capability;
- the shared methodology register, indicators and validation;
- `/v1/transition` (11 routes);
- tests: shared 9, API 14, on PGlite and PostgreSQL.

**Part 2 (app):**
- `apps/transition` (port 5176), with the dashboard, register, NDC, submissions, review queue, methodology, reports and regional sections;
- a production server with a strict CSP, built in the image and in CI;
- demo and smoke integration;
- Experience Centre card and journeys;
- e2e: 3 tests, including axe.

**Specification, Grenada pilot concept, CARICOM roadmap and interoperability assessment:** `docs/69-tropos-transition.md`.

**Bug found while testing:** a nested transaction in the decision handler deadlocked on PGlite's single connection. The handler now reuses the open transaction. A related issue: `FOR UPDATE` needs the UPDATE policy, so roles are checked before the row is locked.

## 3 · Data-integrity findings: done

Every finding was reproduced by a failing test before the fix: 12 in `test/report-integrity.test.ts` and 3 in `test/ambiguous-outcomes.test.ts`.

| # | Finding (independent evaluation) | Reproduced | Fix |
|---|---|---|---|
| 1 | Portfolio vs site reporting periods | Same site, same dates: **1,442.5 kWh in the portfolio vs 1,548.0 kWh on its page** (site in another zone) | Each site is summed over the requested dates in its own zone in both views. `period` still states the dates and the zone that resolved them |
| 2 | Mixed simulated and measured data shown as reported or measured in institutional reports | National: `utilisation.source='measured'` for all-simulated sessions. Solar: `bool_and` labelled a mix "reported". Emissions report: `energy` "measured", `renewable` "reported" | Weakest-input labelling (`sourceOf`). Any synthetic input → `simulated` |
| 3 | Synthetic data in official reports | Simulated records were counted in every profile | `REPORTS_INCLUDE_SYNTHETIC`: on only in demo/test; off by default in staging and production; **production refuses on**. When off, synthetic records are excluded and counted (`excludedSyntheticSessions`/`Intervals`). Every institutional report carries `dataBasis { synthetic, containsSynthetic, official, reasons[] }` |
| 4 | Hard-coded provenance labels | `simulated: true` on every portfolio response; `source: 'measured'` on every site; "simulated chargers in this build" in emissions and grid text | All derived from the data |
| 5 | Fallback emission factors | Unknown territory factor → Grenada's factor used silently | `territoryFactor()` returns null; avoided emissions become `unavailable` with the reason. A factor still at status `verify` makes the report non-official, with the reason stated |
| 6 | Missing data as zero | Site without data: `avoidedKgCo2: 0`, specific yield 0; PR and underperformance computed on 0; the portfolio summed missing as 0 | Null when there is no generation; portfolio totals over reporting sites only, with `generationSitesReporting` / `avoidedSitesReporting`. Shared DTO made nullable; Energy tiles show "—" and "n of m sites reporting" |
| 7 | Financial idempotency across external side effects | **Card-paid session captured 9 times** after a provider timeout (capture ran inside the DB transaction; each tick retried). Top-up: a timeout released the idempotency key, so the same key could capture again | Payment intent recorded **before** the provider call. Session capture moved **outside** the transaction. Unknown outcome → payment stays `authorised` (no receipt, no wallet credit), alert, never re-captured. New error `outcome_unknown` (HTTP 502) keeps the idempotency claim, so the same key is never re-executed |
| 8 | Uncertain charger command outcomes | A dispatch exception released the key; a same-key retry sent a second `hard_reset` | Exception → command recorded `timeout` ("outcome unknown — not retried"), request completed, retry replays. Unanswered `submitted` commands were already timed out by the `commands.timeout` job (unchanged) |

**Assertion corrected (not weakened):** `planning.test.ts` asserted the emissions `energy` row is `'measured'` while every seeded session is simulated. That assertion encoded defect 2. It now asserts `'simulated'` plus `dataBasis { containsSynthetic: true, official: false }`.

**Privileged paths:**
- `modules/charging.ts` 13 → 15 (top-up attempt record, unknown-outcome audit; the caller's own payment);
- `services/charging.ts` 4 → 5 (card capture intent).

**Results:**
- `npm run check` pass: Core 381 + 2 PostgreSQL-only;
- the 14 changed or related suites pass on PostgreSQL 16 (99 tests).

## 10 · Acceptance run and handover (3 Dec 2026)

- **Core:** 409/409 on PostgreSQL 16; the Transition file 15/15 after the last test was added. PGlite: 408 + 2 PostgreSQL-only.
- **Browser:** Playwright 80/80.
- **Upgrade and drills:**
  - upgrade from RC-1 to 0026–0027, with the preflight;
  - backup drill (60 RLS tables);
  - production-profile and staging smoke;
  - demo smoke (5 apps, Transition personas).
- **Screenshots:** `docs/screenshots/phase6/`.
- **Documents:** handover (62), readiness (63), risks (64), roadmap and costs (65), demo guide, and `docs/phase6-completion-report.md`.
- **Known after upgrade:** a demo database upgraded from RC-1 keeps the old placeholder facility as `client`. Reseed demo databases.

## External dependencies (cannot be completed in code)

- REAP accounts: hosting, managed PostgreSQL, object storage, IdP, secret manager, alerting, error reporting, Apple and Google developer accounts.
- Huawei FusionSolar API credentials (read-only) and REAP facility commissioning data.
- Counsel (privacy notice, client agreements); accountant (tax invoices); penetration-test vendor.
- For Tropos Transition: any government, utility or regulator data agreement. Until one exists, all Transition data is synthetic and labelled.

## How to resume

- Start PostgreSQL:

  ```
  rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -l /var/lib/postgresql/pg.log -o '-p 55432 -k /tmp' -w start"
  ```

- Gate: `git add -A && npm run check`.
- Core on PostgreSQL: `cd services/core-api && TEST_DATABASE_URL=postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test npx vitest run --no-file-parallelism`.
- Browser tests: `npm run e2e:prepare && npx playwright test --trace off`.
- **Next action:** WS6 continued: extract session and charger view models from `apps/operations/src/OpsApp.tsx` and `live.ts` behind tests. Then Transition monthly series and uncertainty. Run `cli.mjs verify` once staging exists.
