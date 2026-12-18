> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 6.1 completion report: institutional data integrity, pilot hardening and architecture consolidation

3 December 2026 · branch `feature/tropos-phase6.1-integrity` · draft PR #12, stacked on #11. Nothing is merged; `main` is untouched.

## 1. Executive summary

Phase 6.1 was a hardening phase. Most of the work went into making Tropos Transition trustworthy as an institutional data system. There were two concerns:
- whether published data really cannot change;
- whether the national figures are true to their inputs.

Every finding was reproduced as a failing test before it was fixed. Each finding listed under "Database" was reproduced as the non-superuser application role, under PostgreSQL row-level security.

**Database findings (migration 0028):**
- Rows could still be added to a published dataset.
- Approved metadata could be edited.
- A dataset could be inserted already marked "published".
- The workflow could be bypassed with direct SQL.
- A fake approval could be written into the decision history.
- Rows could be attached to another country's dataset or electricity system.
- A contributor could act for another agency and read its unpublished submissions.
- A dataset marked real could contain simulated rows.

**National-indicator findings:**
- With solar data and no fossil row, the renewable share showed **100 %**.
- Unavailable imports were treated as zero.
- A missing island was ignored for storage.
- Duplicate and national-plus-island rows were added together.
- The "generation share" included imports.
- Diesel-only emissions were labelled power-sector emissions.

All of these are fixed. Coverage is now declared explicitly, and an incomplete input makes an indicator unavailable instead of producing a figure.

**New features:**
- Monthly reporting periods.
- NDC targets compared only with indicators in the same unit.
- A hashed, immutable release manifest written at each publication, so an issued report can be reproduced.

**Also fixed:**
- **Transition app:**
  - Sign-in no longer falls back to the demonstration accounts when the API cannot confirm the sign-in mode.
  - A late answer can no longer overwrite a newer selection.
- **Operations:**
  - Today's revenue and the 14-day revenue chart added amounts in different currencies.
  - A refused charger command was shown as "timeout".
- **Energy:** outside demo, synthetic facilities were added into a real client portfolio's totals.
- **Payments:** a payment whose provider outcome was unknown never appeared in the daily reconciliation.

**Not changed:** nothing is provisioned, connected to equipment or payments, or claimed to be official.

## 2. Repository state

| | Start | End |
|---|---|---|
| Branch | `feature/tropos-phase6-pilot-transition` | `feature/tropos-phase6.1-integrity` |
| Head | `f627591` (PR #11; CI green) | see §14 |
| Migrations | 0001–0027 | 0001–0029 |
| Core API tests | 410 (PostgreSQL) | 429 (PostgreSQL) |
| Shared package tests | 37 | 53 |
| Browser tests | 80 | 85 |

**Browser tests, 80 vs 79.** CI on `f627591` ran the same 80 tests. On one of its two runs, 79 passed first time and 1 was **flaky** (passed on retry).
- The cause was a locator that matched two "note" elements once data loaded.
- The test now targets the banner itself. No assertion was weakened.

## 3. Confirmed defects and fixes

| # | Area | Defect (reproduced) | Fix | Test |
|---|---|---|---|---|
| 1 | Transition DB | Rows insertable into approved, published and superseded datasets | Insert-only child rows, allowed only while the dataset is `submitted`, only by the submitter | `transition-integrity` A |
| 2 | Transition DB | Approved metadata (title, agency, evidence, validation, supersession, timestamp) editable | Every column except state and supersession is immutable in every state | A |
| 3 | Transition DB | Dataset insertable as published, with a forged version or series | Insert only as `submitted`, next version, derived series key | A |
| 4 | Transition DB | Reviewer could publish directly; unreviewed data could be approved; a release could be withdrawn with no successor | State-machine trigger with a role per step; superseding needs an approved successor; commit-time check | A |
| 5 | Transition DB | Fake decisions recordable; owner could edit or delete history | Append-only history that must match the actual transition and actor | A |
| 6 | Transition DB | Cross-jurisdiction rows and systems (FK checks ignore RLS) | Composite jurisdiction foreign keys | B |
| 7 | Transition DB | Submitting for another agency; other agencies' drafts visible | Agency-level insert and visibility (RLS) | B |
| 8 | Transition DB | Real-labelled data with simulated rows; real and synthetic data in one jurisdiction | Demonstration jurisdictions only (DB and API); validator check | C |
| 9 | Transition API | Concurrent publication **deadlocked** on PostgreSQL (found by the new concurrency test) | Lock the series first, in version order; refuse stale versions | concurrency |
| 10 | Indicators | Solar without fossil gave 100 % renewable; and 6 more scenarios (see §4) | Explicit coverage declarations | shared `transition` |
| 11 | Indicators | Generation share included imports; diesel CO₂ labelled power sector | New definitions; old ones retired | shared |
| 12 | Transition UI | Sign-in failed **open** to demonstration accounts | `resolveAuth()` fails closed | `state.test`, e2e |
| 13 | Transition UI | Late responses overwrote newer selections; old figures shown while loading | Latest-request guard; data cleared on change | e2e |
| 14 | Transition UI | Deep link showed the previous account until sign-in finished | Previous session dropped first | e2e |
| 15 | Transition UI | "Nothing here." shown while loading. This was the root cause of a rare browser-test failure (about 1 in 35 runs), caught with its page snapshot | Loading and error states | e2e |
| 16 | Operations | Revenue today and the 14-day bars added currencies together | Per-currency sums | `view-models` |
| 17 | Operations | A refused command (4xx) was shown as "timeout" | Rejected vs unknown (never resent) | `view-models` |
| 18 | Energy | Outside demo, synthetic facilities were totalled in a real portfolio | Excluded and counted | `report-integrity` §11 |
| 19 | Payments | Unconfirmed outcomes absent from the daily reconciliation | Listed for review; day unbalanced | `ambiguous-outcomes` |

## 4. Transition methodology improvements

**Coverage.** Each system declares every generation technology, imports and exports as one of:
- a value;
- a confirmed `0`;
- `not_applicable`;
- `unavailable`;
- `partial`.

Every indicator carries a coverage structure:
- a level: complete, partial or unavailable;
- per system: what is missing, partial, not applicable or a confirmed zero;
- whether inputs are verified or estimated.

**The ten mandatory scenarios are named tests:**
1. Solar without fossil.
2. Unknown or partial distributed PV.
3. A missing island.
4. Imports unavailable versus confirmed zero.
5. An "all technologies" total, used only as a check (agree, short, over).
6. Duplicate reporting.
7. Battery discharge.
8. Storage missing for one system.
9. Diesel-only versus power-sector emissions.
10. National plus island EV stock.

**Methodology register** (`TRANSITION_METHODS`):
- Each version has numerator, denominator, unit, boundary, technologies, coverage rule, quantity type, status and `approvedBy`.
- New definitions:
  - generation share 2.0, generation only;
  - supply share 1.0, with imports counted as non-renewable;
  - fossil share 2.0;
  - electricity supplied, which is not measured demand;
  - diesel CO₂ 1.0;
  - power-sector CO₂ 2.0, complete only when every generating fossil technology has fuel data and a factor;
  - EV stock 2.0.
- The 1.0 definitions are **retired, not deleted**.
- **No definition is approved.** The diesel factor (`diesel_ipcc2006_v1`) is **unverified**, and every result that uses it says so.

**Periods:**
- Formats are `YYYY` or `YYYY-MM`, with months checked in the validator, the API and the database.
- Each dataset has one granularity.
- An annual figure is derived from months only when all twelve are present: flows are summed; stocks use the December value and are never summed.
- Annual and monthly data are never added together.

**NDC targets:**
- Units must match the linked indicator.
- Percentages are capped at 100.
- Years must be whole years from 1990 to 2100.
- A linked target needs a direction and a value.
- Duplicate target codes are refused.
- Progress shows:
  - the latest comparable value (complete coverage);
  - the baseline, observed or declared, and which;
  - the gap and progress %;
  - the method version and coverage;
  - **both provenances**.
- The implementation status is shown as "declared, not calculated".

**Release integrity:**
- Each publication writes a manifest containing:
  - inputs with row hashes;
  - method and factor versions;
  - outputs as issued;
  - decisions;
  - three separate statements: *published through Tropos*, *approved by the institution's designated officer*, *official statistic: no*.
- The manifest is immutable and stored with a SHA-256 hash, so later changes to methods cannot silently alter an issued report.
- `GET /v1/transition/releases/:datasetId` returns the manifest and checks it against its hash.

## 5. Database and jurisdiction security

Migration 0028 (0027 is untouched) adds:
- composite foreign keys for jurisdiction;
- dataset and row guard triggers;
- an append-only decision history;
- a commit-time history and successor check;
- agency-level RLS;
- explicit `DELETE` and `TRUNCATE` revocation;
- demonstration jurisdictions;
- an upgrade guard that refuses to run on inconsistent data.

Migration 0029 adds coverage, national registry rows, NDC constraints and immutable release manifests.

Rules are enforced in two layers:
- **Structural rules** apply to every role, the owner included.
- **Who-may-act rules** apply to the application role.

The database owner can still disable triggers. That access must stay restricted to migrations (R-46).

**Upgrade drill:** a database built and seeded by the Phase 6 code (`f627591`) passed the extended `db:preflight` and upgraded through 0028 and 0029 on PostgreSQL 16.

## 6. Operations architecture

`model/sessions.ts` and `model/chargers.ts` are typed view models, with 8 tests. `live.ts` now uses them for:
- the operator KPIs;
- the chargers table;
- the command modal;
- the sessions table.

Roles, screens, routes and permissions are unchanged. Finance and reconciliation are the next extraction; they were not started.

## 7. Energy and Driver regression results

**Energy:** every check in the brief (§11) maps to a test (docs/phase6.1-progress.md §6). One defect was found and fixed (#18).

**Pilot blockers:** none in the code for starting with CSV imports. The blockers are accounts, agreements and the Huawei verification.

**Core and Driver:**
- Duplicate captures are still prevented, and a timeout still gives no receipt.
- Unknown outcomes are now visible in reconciliation (#19) and in Operations (#17).
- Live charging and payments are off.
- `verify-native-config` passes.

**Needs a real provider:** matching an unconfirmed payment to the provider's record by our reference, and a "resolved by operator" decision.

## 8. Test evidence (3 Dec 2026)

| Suite | Result |
|---|---|
| `npm run check` (secrets, vendored assets, reference docs, types, every workspace's tests) | Pass |
| Core API on PostgreSQL 16 (non-superuser app role), all files | **429 / 429** |
| Core API on PGlite | 427 + 2 PostgreSQL-only skipped |
| Transition suites on PostgreSQL 16, 3 consecutive runs | 33 / 33 each |
| Shared package | 53 (25 Transition) |
| Transition app unit / Operations unit | 4 + 3 / 14 + 10 |
| Playwright (Chromium, axe on Transition pages) | **85 / 85** (full suite, one run) |
| Transition spec, consecutive clean runs after the last fix | 6 / 6 |
| Upgrade from `f627591` via preflight → 0028–0029 | Pass |
| Backup drill (database and files restored and verified) | Pass |
| Profile smoke / staging smoke | Pass / pass |
| Demo smoke (5 apps; Experience Centre links resolve) | Pass |

## 9. Updated risk register

R-35 to R-43 are closed or mitigated, R-34 is partly mitigated, and R-44 to R-46 are new (docs/64).

The main open items are:
- the burden of coverage declarations on submitters (R-44);
- upgraded data losing indicators until it is resubmitted (R-45);
- the database owner's privilege (R-46);
- all the external dependencies from Phase 6.

## 10. Deployment readiness

| Use | Status |
|---|---|
| Internal review of the release candidate | Ready (code) |
| Energy pilot with CSV imports | Code-ready. Needs hosting, IdP, agreements |
| Transition with real institutions | **Not ready.** Needs a data agreement, a hosting decision, approval of definitions by the authority, and verification of the factor |
| Official government reporting | **Not claimed, not ready** |
| Closed beta with charging or payments | Not ready (penetration test, provider, devices) |

## 11. Remaining external dependencies

These are unchanged from Phase 6:
- hosting and IdP accounts;
- pilot clients and their agreements;
- the Huawei account;
- a charger for the HIL test;
- a payment provider;
- Apple, Google and Expo accounts;
- the penetration test;
- counsel and the accountant.

New in Phase 6.1:
- a declaration template agreed with the utility;
- ministry approval of the indicator definitions;
- verification of the diesel factor;
- a government decision on data hosting.

## 12. Phase 6.2 recommendations

1. Extract Operations finance and reconciliation, behind tests.
2. Build a reconciliation workflow for unconfirmed payments once a provider is chosen (match by reference; operator decision with audit).
3. Add Transition monthly views (a series chart) and uncertainty fields. The data model is ready.
4. Record genuine institutional method approvals with evidence, in a per-jurisdiction approval record.
5. Add a public release page per manifest, only after institutions agree to it.
6. Run a coverage-declaration template workshop with the utility; add CSV templates to the docs.

## 13. Screenshots and demonstration

`docs/screenshots/phase6.1/`:
- `01` sign-in fails closed;
- `02` dashboard with coverage;
- `03` 2023 unavailable;
- `04` NDC progress;
- `05` methodology versions;
- `06` published with manifest;
- `07` superseded release kept;
- `08` report card with manifests;
- `09` regional comparison, opted-in only;
- `10` Experience Centre journeys.

**Demonstration:** run `npm run demo`, open the Experience Centre and use the *Energy transition journeys*:
1. **Incomplete data, 2023:** national indicators are unavailable, with the reason.
2. **Submission reviewed and published:**
   - the utility data officer submits;
   - the regulator analyst reviews;
   - the ministry director approves and publishes.
3. **A correction supersedes the earlier release:** publish the 2025 revision; version 1 stays readable as superseded, and Reports shows the manifest hash.
4. **NDC tracker:** targets linked to comparable indicators.
5. **Regional analyst:** only countries that opted in, and only published data.

Everything is synthetic and runs only where `transition_mrv` is enabled (demo or sandbox).

## 14. Commits and PR

| Commit | Workstream |
|---|---|
| `14f4c05` | WS1: Transition database integrity |
| `2bf31db` | WS2–4: coverage, register, periods, NDC, manifests, interface |
| `e02e06b` | WS5–6: Operations view models; Energy and payment regressions |
| final commit | WS7: Experience Centre, screenshots, docs, this report |

Draft PR **#12** → base `feature/tropos-phase6-pilot-transition` (#11).

**Resume:** see docs/phase6.1-progress.md. The next action is Phase 6.2 item 1.
