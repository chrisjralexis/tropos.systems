> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 6.1 progress: institutional data integrity, pilot hardening and architecture consolidation

- **Branch:** `feature/tropos-phase6.1-integrity`, created from `feature/tropos-phase6-pilot-transition` at `f627591` (draft PR #11). Nothing is merged; `main` is untouched.
- **Resume:** read this file, then `git log --oneline f627591..HEAD`. Start PostgreSQL 16 (README, "Local PostgreSQL") and run the suites named in each workstream.

## 0. Starting state (verified 3 Dec 2026)

- `f627591` is the head of the Phase 6 branch, and CI passed on both of its runs (4 jobs each).
- **Browser test count, 80 locally vs 79 in CI.** It's the same 80 tests in both places:
  - CI run 47051079488: 80 passed.
  - CI run 47051084971: 79 passed and **1 flaky**. `transition.spec.ts:11` failed once and passed on retry.
  - Cause: a strict-mode locator. `getByRole('note').filter({hasText: 'Synthetic demonstration data'})` matched the page banner and, once the dashboard data arrived, the data-basis note as well. So the test failed whenever the data loaded before the assertion ran.
  - Fixed: the test now targets the banner itself (`.banner[role=note]`). No assertion was weakened.

## Workstreams

| # | Workstream (brief §) | Completion criteria | Status | Checkpoint |
|---|---|---|---|---|
| 1 | Transition database integrity (§3) | Each defect reproduced as a failing test under the app role, then fixed in a new migration. PostgreSQL 16 and PGlite green | **Done** | `14f4c05` |
| 2 | Indicator coverage and methodology register (§4–5) | The 10 mandatory scenarios are tests; a coverage structure for every indicator; supply share separate from generation share; draft/approved/retired versions | **Done** | `2bf31db` |
| 3 | Periods, NDC, release manifest (§6–8) | Strict periods; stock vs flow; NDC validation and progress; reproducible manifest; concurrency tests | **Done** | `2bf31db` |
| 4 | Transition UI hardening (§9) | No stale responses; authentication fails closed; coverage and version shown | **Done** | `2bf31db` |
| 5 | Operations extraction (§10) | Session and charger view models extracted, with tests | **Done** (first extraction) | `e02e06b` |
| 6 | Energy, Core and Driver regressions (§11–12) | Targeted regressions run and recorded | **Done** | `e02e06b` |
| 7 | Experience Centre, screenshots, acceptance, report, PR (§13–16) | Journeys updated; screenshots; acceptance run; report; draft PR #12 | **Done** | final commit |

## 1. Transition database integrity (§3): done

**Reproduced.** All tests are in `services/core-api/test/transition-integrity.test.ts`. They run as the non-superuser `tropos_app` role under RLS, through `db.tx`, and not only through the API. Against migration 0027, 10 of the 12 initial cases failed:

| Finding | Reproduction (app role unless stated) |
|---|---|
| Rows could be inserted into published datasets | Observation, project and NDC rows inserted into `tds_gd_gen_2025`, `tds_gd_proj_2025` and `tds_gd_ndc_2025` |
| Approved metadata was editable | A publisher changed `title`, `evidence_ref`, `validation`, `agency_id`, `supersedes_id` and `created_at` on a published dataset |
| Deletion was possible on the owner path; decisions were editable | The owner deleted observations and rewrote `transition_reviews` |
| A dataset could be inserted already published | Inserted with state `published` or `approved`, a forged version, a forged supersession or another series key |
| The workflow could be bypassed | A reviewer set `published` directly; a publisher approved an unreviewed dataset; a release was withdrawn with no replacement |
| Fake decisions could be recorded | A viewer inserted an "approved by publisher" record |
| Rows could cross jurisdictions | A GD row went into an XA dataset; an XA system was used in a GD dataset (FK checks ignore RLS) |
| A contributor could act for another agency | A dataset was inserted for the ministry by a utility contributor, for XA, and with another user as submitter |
| Visibility was not limited by agency | A statistics-office contributor could see the utility's unpublished revision |
| Synthetic flags were inconsistent | A submission marked real was accepted with `simulated` rows. Real and synthetic data could share a jurisdiction |

**Fixed in `database/migrations/0028_transition_integrity.sql`** (0027 is not edited):

- **Composite foreign keys.** Every observation, project, NDC and review row must share its dataset's jurisdiction. Every referenced system and agency must belong to that same jurisdiction.
- **Dataset trigger:**
  - Insert only as `submitted`, with the next version and no supersession.
  - Every column except `state` and `supersedes_id` is immutable, in every state.
  - Only the permitted transitions are allowed.
  - Publication is refused if a newer version is already published (stale publication).
  - A revision must name the release it supersedes.
  - A release can be superseded only by an approved newer version.
  - Deletion is refused for every role.
- **Commit-time constraint trigger:** every state reached has a matching decision record, and a superseded release has a published successor.
- **Child-row trigger:**
  - Rows are insert-only, and only while their dataset is `submitted`.
  - Under the app role, only the submitter can insert them.
  - The kind and metric must match the dataset.
  - The row's period must equal the dataset's period (one granularity per dataset).
  - No `simulated` rows in a non-synthetic dataset.
- **Decision history:** append-only. Each entry must match the transition that actually happened, and under the app role it must be the actor's own entry, with a role the actor holds.
- **Role rules under the app role:**
  - a reviewer reviews;
  - a reviewer or a publisher returns;
  - a publisher approves, publishes and supersedes;
  - nobody decides on their own submission;
  - **the reviewer of a dataset cannot also approve it** (four eyes).
- **RLS:**
  - Unpublished submissions are visible to national reviewers and publishers, and to contributors **of the submitting agency only**.
  - A contributor inserts only as themselves, for their own agency, in state `submitted`.
  - `DELETE` and `TRUNCATE` are revoked explicitly.
- **Demonstration jurisdictions.** A new `transition_jurisdictions.demonstration` flag, set by the owner and not by the submitter. The database requires `dataset.synthetic = jurisdiction.demonstration`. Synthetic data therefore cannot enter a real jurisdiction's release, and data in a demonstration jurisdiction cannot be labelled real.
- **Upgrade guard.** The migration refuses to run, rather than guess, if existing data already breaks these rules.

**API changes (`services/core-api/src/modules/transition.ts`):**
- Submission follows the database state machine (submitted → rows → validated).
- Synthetic must match the jurisdiction (409).
- Simulated rows in a real submission fail validation (422).
- Publication locks the whole series in version order, then refuses stale versions.
- Approving after reviewing is refused.
- Database rule violations become 409 or 403, not 500.

**Found while testing, fixed:** concurrent publication on PostgreSQL deadlocked. Each request locked its own row and then the series. The series is now locked first, in version order. The test passed 3 times in a row on PostgreSQL 16.

**Fixtures:**
- Three contributors were added: regulator, statistics office and ministry data officers. Each demo dataset is now submitted by a contributor of its own agency; previously the utility officer submitted the regulator's and ministry's datasets.
- The seed walks the same state machine.

**Evidence:**
- `transition-integrity` has 17 tests, including 4 concurrency tests: simultaneous submissions, competing publication, stale publication, and reviewer-then-approver.
- These 17 plus `transition` (15) pass on PGlite, and on PostgreSQL 16 three times in a row.
- One probe found no leak: Transition accounts see no sessions, payments, wallets, Energy sites or intervals, vehicles or private charging sites. Public charging sites and tenant names are readable by design, because the public charger map uses them.

## 2. Indicator coverage and methodology register (§4–5): done

**Defects confirmed in the Phase 6 engine** (`packages/shared/src/domain/transition.ts`):

| Defect | Effect |
|---|---|
| A system counted as "covered" once it had any generation row | Solar data with no fossil row produced a **100 % renewable share** (scenario 1) |
| Imports were in the generation-share denominator | It was really a supply share under the wrong name |
| Unavailable imports were skipped with a note | They were effectively zero (scenario 4) |
| Storage was summed over whichever systems reported | One missing island understated national storage (scenario 8) |
| `power_sector_co2` was diesel-only | Diesel-only emissions were presented as power-sector emissions (scenario 9) |
| Duplicate rows were summed | A utility and a developer reporting the same plant were double counted (scenario 6) |
| All EV rows were summed | A national total plus island rows were double counted (scenario 10) |

**New engine:**
- **Explicit coverage declarations.** Every observation row has `coverage` = `complete`, `partial` or `not_applicable`. Each selected system must declare every generation technology, as one of:
  - a value;
  - a confirmed `0`;
  - `not_applicable`, which declares that the technology does not exist there;
  - `unavailable`.

  Nothing is required for a technology that does not exist, but its absence must be declared. Imports and exports are declared the same way; an isolated system declares them `not_applicable`.
- **Coverage structure on every indicator** (`IndicatorValue.coverage`):
  - level: complete, partial or unavailable;
  - per system: missing, partial, not applicable and confirmed-zero technologies;
  - `verified` (every input independently verified) and `estimated`;
  - `issues`.
- **Partial coverage.** Totals are shown as a lower bound (status `partial`). Shares are not calculated from partial data.
- **"All technologies" total.** It is used only to check the per-technology rows:
  - if they agree within 1 %, they are confirmed;
  - if the technology rows are short, coverage is partial;
  - if the technology rows exceed the total, the indicator is unavailable.
- **EV stock.** The national registry row (empty `system_id`) is used when every system is selected; island rows are used for a subset. The two are never added together.
- **Battery discharge** is still excluded.

**Methodology register:**
- Each version carries numerator, denominator, unit, boundary, technologies, a coverage rule, quantity type (flow, stock, or a ratio of either) and status (`draft`, `approved` or `retired`), plus `approvedBy` (null for every version).
- New definitions:
  - `re_generation_share@2.0`: generation only;
  - `re_supply_share@1.0`: generation plus imports, with imports counted as non-renewable;
  - `fossil_generation_share@2.0`;
  - `electricity_supplied@1.0`: generation + imports − exports, explicitly not measured demand;
  - `diesel_generation_co2@1.0`;
  - `power_sector_co2@2.0`: complete only when every generating fossil technology has fuel data and a factor;
  - `ev_stock@2.0`.
- Every replaced 1.0 definition is kept as **retired**, with `supersededBy`.
- **No definition is labelled approved.**
- The factor register (`TRANSITION_FACTORS`) holds `diesel_ipcc2006_v1` (2.68 kg CO₂/l), status **unverified**. Every emissions result carries the factor's id and status.

**Evidence:** shared `transition` tests: 25, including the 10 mandatory scenarios as named tests.

## 3. Periods, NDC and release manifest (§6–8): done

**Periods:**
- `YYYY` or `YYYY-MM`, with the month checked as 01–12 in the validator, the API (zod) and the database (CHECK on datasets and observations, migration 0028).
- A row's period must equal its dataset's period, so a dataset has exactly one granularity.
- Annual figures come from the annual dataset if one is published. Otherwise `deriveAnnual()` builds them from monthly datasets:
  - flows are summed only when all 12 months are present;
  - stocks (capacity, storage, EV stock) take the December level and are never summed.
- Annual and monthly data are never added together; the API notes which was used.
- The dashboard, report, NDC tracker and regional comparison all use the same `periodInputs()`.

**NDC:**
- New fields: `baseline_value` and `target_direction`.
- Validation:
  - whole years from 1990 to 2100;
  - percentages of at most 100;
  - the unit must equal the linked indicator's unit;
  - a linked target needs a direction and a value;
  - `ev_stock` targets are transport targets;
  - no duplicate codes per NDC version.
- The database enforces the year, percentage and uniqueness rules too (migration 0029).
- Progress shows:
  - the latest *comparable* observation, meaning the latest year whose indicator is calculated with complete coverage, with the later unavailable year noted;
  - the baseline, observed or declared in the NDC (which one is stated);
  - the gap, progress %, coverage, method version and status;
  - **the indicator's provenance next to the target's provenance**.
- The declared implementation status is shown separately as "declared, not calculated".

**Release manifest:**
- New table `transition_releases`, written in the publication transaction. It is immutable (trigger) and readable only by members, through RLS.
- The manifest records:
  - the dataset and a SHA-256 of its rows;
  - every published input for the period, with its version and row hash;
  - period notes;
  - the method register version, methods and statuses;
  - factor versions and statuses;
  - the indicators as calculated at publication;
  - the decision history;
  - three separate publication statements: published through Tropos, approved by the institution's designated officer, **official statistic: false**.
- The SHA-256 of the canonical JSON is stored beside it. `GET /v1/transition/releases/:datasetId` returns the manifest with `verified` (whether it still matches its hash); other jurisdictions get 404.
- Each report-card dataset names its manifest hash.
- **Concurrency tests:** simultaneous submissions, competing publication and stale-version publication are in `transition-integrity` (WS1).

**Upgrade:**
- `scripts/upgrade-preflight.mjs` now checks the conditions 0028 and 0029 refuse.
- **Drill:** a database migrated and seeded with the Phase 6 code (`f627591`, in its own worktree) passed preflight and upgraded through 0028 and 0029 on PostgreSQL 16. Demonstration flags were derived and every existing row became `coverage = complete`.
- Upgraded demonstration databases should be reseeded: old rows declare nothing as not applicable, so most national indicators correctly show as unavailable.

## 4. Transition interface (§9): done

**Defects fixed:**
- **Authentication failed open.** If `/v1/meta` could not be read, the app offered the demonstration sign-in accounts. Now `resolveAuth()` fails closed:
  - no sign-in is offered, only a retry;
  - a misconfigured OIDC setup says so;
  - a stored development token is discarded outside development mode.
- **Stale responses.** `useLoad` let a late answer for a previous country, period or account overwrite a newer one, and showed the previous selection's figures while loading. Now a latest-request guard (`createLatest()`) discards late answers, and data is cleared when the selection changes. The period selector stays usable while loading.
- **Previous account shown after an Experience Centre link.** A deep link (`?as=`) rendered with the previous account's stored token until the new sign-in finished. The previous session is now dropped first. *This race was found because a browser test acted as the reviewer when it meant the publisher.*
- **"Nothing here." during loading.** Dataset tables showed the empty state while loading. They now show "Loading…" and any error. *This was the cause of a rare browser-test failure, about 1 in 35 runs: the test saw the empty state and skipped its steps.*
- **The "Electricity supply" tile showed nothing,** because its indicator had been renamed. The methodology table keyed rows by indicator only, so retired versions collided.

**Improved:**
- Coverage badges (COMPLETE, PARTIAL, INCOMPLETE) with the reason in words.
- `≥` on partial totals.
- Method links into the register, which highlights the version.
- A factor table, and retired versions with their replacement.
- An annual and monthly period selector, with period notes and the datasets used (kind, period, version, register).
- The three publication statements on every page.
- NDC columns for comparable value, gap, progress and declared status.
- Workflow messages that show the new state and the manifest hash.
- Period validation on Reports and Regional.
- Submission templates with the `coverage` column and guidance.

**Evidence:**
- `apps/transition/tests/state.test.ts` (4).
- Transition e2e grew from 3 to 8 tests:
  - sign-in fails closed;
  - a slow answer for an earlier period never replaces the period chosen since;
  - incomplete 2023 data shows as unavailable with reasons, with an axe check;
  - NDC comparability;
  - supersession with a manifest.
- Six consecutive clean runs after the loading-state fix.

## 5. Operations extraction (§10): first extraction done

- **`apps/operations/src/model/sessions.ts`** (typed `OperatorSession`):
  - `paymentLabel`, which shows PAID only when the payment is captured; an unconfirmed card outcome stays AUTHORISED;
  - `sessionRow`, which keeps the cost with its own currency;
  - `todayTotals`, `revenueByDay` and `sessionCounts`.
- **`apps/operations/src/model/chargers.ts`** (typed `OperatorCharger`): `chargerStatus`, `statusFamily`, `fleetCounts` (utilisation is null rather than 0) and `maxPowerKw`.
- **`commandPhaseAfterError`.** A definite 4xx refusal shows as **rejected**. A timeout, network error or 5xx shows as **unknown**, never resent.
- `live.ts` uses these modules for the operator KPIs, charger table, command modal and sessions table. Roles, screens, routes and permissions are unchanged; finance and reconciliation were not started.

**Defects fixed by the extraction:**
- **REVENUE TODAY and the 14-day revenue bars added sessions across currencies.** This was the same class of defect as R-29, which Phase 6 fixed only for month-to-date. Now one currency is used per figure, and mixed totals show "—" with a note.
- **A refused command (for example 403) showed as "timeout".** It now shows as rejected. Real timeouts show as unknown, with a "not resent" note.

**Evidence:** `apps/operations/tests/view-models.test.ts` (8); Operations e2e (full suite).

## 6. Energy, Core and Driver regressions (§11–12): done

**Energy** (each check is mapped to a test):

| Check | Test |
|---|---|
| Portfolio and site totals reconcile over the same dates | `report-integrity` (other-time-zone site) |
| Missing measurements stay unavailable | `report-integrity` (site without data), `energy-integrity` |
| Planned projects show no telemetry | `energy-pilot`, `energy-integrity` (planned facility) |
| Backfill keeps interval integrity | `energy-pilot` (contiguous windows, outage stays missing) |
| Mixed currencies stay separate | `regional-money`, Operations `format` and `view-models` |
| Avoided emissions keep factor provenance | `report-integrity` (unknown territory factor, "verify" factor) |
| **Synthetic facilities are not totalled in a real client portfolio** | **New, `report-integrity` §11** |

The synthetic-facilities check was a **confirmed defect**. With `REPORTS_INCLUDE_SYNTHETIC=off` (a non-demo deployment), the Energy portfolio added synthetic facilities' simulated output to the portfolio totals. Now synthetic sites are listed but excluded from totals outside demo/test, and `excludedSyntheticSites` counts them; the Energy tile shows the count.

**Remaining code-side blockers for the four-week Energy pilot:** none that block starting with CSV imports. The blockers are accounts, agreements and the Huawei verification (docs/68).

**Core and Driver:**
- Targeted runs of `ambiguous-outcomes`, `payments`, `financial-integrity` and `accounting` all pass.
- **Confirmed gap, fixed:** a payment whose provider outcome is unknown (left `authorised`, no receipt) **did not appear in the daily reconciliation at all**, so nothing surfaced it for review. `reconcile()` now lists it under `unconfirmed`, with the action to take. The day is not balanced while any remain, and nothing is retried.
- Still true:
  - duplicate captures stay prevented;
  - a provider timeout never produces a receipt;
  - unknown charger outcomes show as unknown;
  - live charging and payments stay off;
  - `verify-native-config` passes in `npm run check`.
- **Needs a real provider, so not verifiable here:**
  - matching an unconfirmed payment to the provider's record by our reference (the sandbox settlement has no merchant reference);
  - applying the provider's late webhook when the provider reference was lost;
  - a "resolved by operator" decision endpoint.

  These are documented for Phase 6.2 together with the provider choice.

## 7. Experience Centre, acceptance and handover: done

- **Experience Centre:** the Transition journeys cover all five §13 demonstrations: incomplete 2023 data, submission to publication, supersession with a manifest, NDC comparability, and regional opt-in. The dashboard accepts `?period=` in links.
- **Screenshots:** 10, in `docs/screenshots/phase6.1/`.
- **Engine wording:** a system with no data at all is now reported as "no … data reported", rather than as a list of every undeclared technology.
- **Acceptance:** see the completion report §8. All suites pass, including Playwright (85/85), PostgreSQL 16 (429/429), the upgrade drill, the backup drill, the profile and staging smokes, and the demo smoke.
- **Docs updated:** 63, 64, 69 §2a, the README index, and `docs/phase6.1-completion-report.md`.

## Next action

Phase 6.2, item 1: extract Operations finance and reconciliation from `OpsApp.tsx` and `live.ts`, behind tests.
