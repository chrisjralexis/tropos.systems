> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 6.2 progress: advanced energy intelligence, institutional reporting and financial operations

- **Branch:** `feature/tropos-phase6.2-intelligence`, created from `feature/tropos-phase6.1-integrity` at `1366353`. That commit's CI passed all four jobs (429 PostgreSQL API tests, 85 browser tests).
- **Draft PR:** against the Phase 6.1 branch (#12). Nothing is merged; `main` is untouched.
- **Resume:** read this file, then `git log --oneline 1366353..HEAD`. Start PostgreSQL 16 as in the README.

## Baseline (verified 3 Dec 2026)

- The local head matched `origin/feature/tropos-phase6.1-integrity` (`1366353`), with a clean tree.
- The suites that passed at Phase 6.1 close are the baseline (docs/phase6.1-completion-report.md §8).

## Workstreams

| # | Workstream (brief §) | Completion criteria | Status | Checkpoint |
|---|---|---|---|---|
| 1 | Release-manifest integrity (§3) | Findings reproduced as the app role; every new release has exactly one database-verified manifest; legacy handled explicitly | **Done** | `99dab17` |
| 2 | Monthly analytics (§4) | Series API and charts; complete / YTD / partial distinguished; gaps never zero; stocks never summed | **Done** | `b15ab1c` |
| 3 | Methodology governance and uncertainty, data-quality dashboard (§6–7) | Per-jurisdiction approvals, append-only, separation of duties; uncertainty fields with documented propagation | **Done** | `6b84e22` |
| 4 | Submission templates and wizard (§8) | Per-jurisdiction templates; preview; workshop package | **Done** | `0760e4d` |
| 5 | NDC and project intelligence (§5, §9) | Milestones, actions, policies; project stages and pipeline | **Done** | `381cd13` |
| 6 | Operations finance and reconciliation (§11) | Typed view models; reconciliation case workflow with an immutable history | **Done** | WS6 commit |
| 7 | Reports, Energy and Driver regressions, release docs, advisories (§10, §12–15) | Reports, samples, regressions green, docs reconciled, consolidation plan | **Done** | `d7c6919`, `09b9656`, WS7c |

## 1. Release-manifest integrity (§3): done

**All four findings reproduced** (`services/core-api/test/transition-release.test.ts`, as `tropos_app`):

| Finding | Reproduced as |
|---|---|
| Row hashes were recorded only for inputs of the published kind | A generation release recorded `rowsSha256: null` for its capacity and EV inputs |
| A dataset could be published without a manifest | Direct SQL as the publisher: state → published plus a decision row; it committed |
| A manifest could be forged later | A publisher inserted a manifest for a release that had none |
| A manifest was not checked against the database | Wrong period, another dataset's id and invented row hashes were all accepted; the stored hash was the application's |
| (Check) Newer methods substituted in historical retrieval | Not substituted: retrieval returns stored outputs. The report now also shows the outputs as issued (below) |

**Fixed in `database/migrations/0030_transition_release_integrity.sql`** (0029 is not edited):
- **`transition_rows_sha256()`:** the database computes each dataset's row hash over canonical jsonb.
- **Insert rule:** a manifest can be inserted **only in the transaction that publishes its dataset**. This is checked against the row's `xmin`, so neither the app role nor the owner can add one afterwards.
- **Content checks:**
  - the manifest names this dataset, version, period and jurisdiction;
  - its row hash equals the database's;
  - every input is a published dataset of the jurisdiction at the stated version, with a matching row hash;
  - the inputs include the dataset itself.
- **Stored hash:** the database computes it (`transition_manifest_sha256`) and ignores whatever the caller supplied.
- **Commit-time check:** a published or superseded dataset must have a manifest or be registered as **legacy**.
- **Legacy releases:** `transition_legacy_releases` is filled once by the migration for releases published before manifests existed, and is fixed afterwards. No manifest is reconstructed for them.

**Builder** (`services/core-api/src/services/transition-data.ts`, shared by the API and the seed), manifest schema `/2`. Each manifest records:
- every contributing dataset, with its row hash, evidence reference, source statement, synthetic flag and decision history;
- the electricity-system boundaries;
- method versions and factor versions;
- per-jurisdiction method approvals (filled in by WS3);
- the outputs with coverage detail, factor and uncertainty.

The seed now writes real manifests for its published fixtures.

**Reproduction and method versions:**
- `GET /v1/transition/releases/:id` re-checks the hash in the database and rebuilds the outputs from the recorded inputs, returning `reproduced`, `differs`, `inputs_changed`, `methods_changed` or `no_indicators`.
- When the methods have changed since issue, the stored outputs are authoritative and are **never recalculated with newer methods**.
- Legacy releases return `legacy: true` with the reason.
- The report card has `asIssued`: the latest release's outputs, each with its method, `sameMethod` and the live value.

**Evidence:**
- `transition-release` (7 tests) passes on PGlite and PostgreSQL 16; `transition` and `transition-integrity` still pass.
- **Upgrade drill:** a database built and seeded by `1366353` passed preflight, then 0030 registered its 10 published releases as legacy and created no manifests.

## 2. Monthly analytics (§4): done

**Shared** (`packages/shared/src/domain/transition.ts`):
- `derivePeriod(monthly, year, throughMonth)` covers January to the given month. Flows are summed only when every month is present; stocks take the last month's level and are never summed.
- `deriveAnnual` is the twelve-month case of `derivePeriod`.
- `monthRange` lists the months between two labels.

**API:** `GET /v1/transition/jurisdictions/:code/series?granularity=monthly|annual&from&to&systems&bySystem=1`.
- **Monthly view.** Each month is computed from that month's published datasets.
  - A month without data has `hasData: false`, a reason, and every indicator `null`.
  - Points also carry same-month-previous-year values and a per-system renewable share.
- **Annual view.** Each year has a `basis`:
  - `annual_dataset` or `derived_12_months` (a complete year);
  - `year_to_date`, which runs through the **last month whose coverage is complete**. Later incomplete months are named in the notes. The year is compared only with the same months of the previous year (`ytdComparison`).
- Every point carries each indicator's value, unit, status, coverage, method, input status and reason.
- **Dashboard.** It now defaults to the latest *complete* year; previously it would have defaulted to 2026, a part-year. The annual trend never plots a year-to-date figure as a year.

**Synthetic monthly fixtures** (`TRANSITION_MONTHLY_DATASETS`):
- Grenada, January 2025 to October 2026. The 2025 months sum exactly to the published 2025 annual figures.
- **October 2026 is deliberately incomplete:** Petite Martinique did not report.
- Capacity is reported at quarter ends only. The months in between are gaps and are never carried forward.

**App: "Monthly analytics":**
- Filters: monthly or annual view, from/to, and boundary (national or a single system).
- Six charts, each with a table view and gaps drawn as hatched markers, never zero:
  - renewable share;
  - generation by source;
  - electricity supplied;
  - capacity level;
  - storage level;
  - diesel CO₂ (factor unverified).
- A year-on-year and per-system table.
- An annual table labelling complete years versus year to date.

**Outdated text fixed:** the dashboard's annual trend still described the generation share as "% of net generation plus imports", which was the retired 1.0 definition.

**Evidence:**
- `transition` grew to 20 tests (4 new: gaps, monthly sum equals annual, levels never summed, year-to-date and dashboard default, year-on-year and by-system, plus negatives). They pass on PGlite and PostgreSQL.
- The Transition e2e spec has 9 tests (new: analytics, with axe).

## 3. Methodology governance, uncertainty and data quality (§6–7): done

**Governance** (migration 0031). Global definitions stay in the code register. **Approval is a per-jurisdiction fact**, recorded in two tables:
- `transition_method_decisions`: method or factor, version, approved or withdrawn, institution, reference, evidence, decision date, effective period, applicability, limitations, supersession, and a `synthetic` flag.
- `transition_method_confirmations`.

Both tables are append-only for every role. The rules:
- A decision is **proposed** by a reviewer or publisher and takes effect only when **confirmed by a different publisher** of the same jurisdiction. This is enforced in the API and in the database as the app role.
- Decisions in a demonstration jurisdiction must be synthetic, and only there.
- Retired definitions cannot be newly approved.
- Grenada's synthetic approvals (`re_generation_share@2.0`, `re_capacity_share@1.0`, labelled `SYNTHETIC-APPROVAL-…`) do **not** apply to Island A.

Where approvals show:
- dashboard tiles show "Approved here: …" or "Definition not approved in this jurisdiction";
- release manifests record the *confirmed* approvals in force;
- the old "no definition approved" wording now says that approval is recorded per jurisdiction.

**API:**
- `GET /jurisdictions/:code/methods`
- `POST /jurisdictions/:code/method-decisions`
- `POST /method-decisions/:id/confirm`

**Uncertainty.**
- Observations take optional, submitter-stated fields:
  - `lower`/`upper` or `uncertainty_pct` (one or the other);
  - `confidence`, `estimation_method`, `source_reliability`, `verification`;
  - `missing_reason` (unavailable values only);
  - `coverage_pct` (partial rows only).
- The CSV, the validator and database CHECK constraints all enforce these rules.
- **Propagation:** worst-case interval arithmetic.
  - Sums add bounds.
  - Shares take the extreme combinations.
  - **No independence is assumed**, so the intervals are conservative.
  - A confirmed zero is exact.
  - If any contributing value has no stated uncertainty, the result is **"not quantified"** and no interval is invented.
  - Emissions intervals cover fuel measurement only; the factor's own uncertainty is stated as not quantified.
- Confidence is the weakest one stated.
- The 2026 synthetic months carry stated uncertainty (metered diesel ±1 %, distributed solar ±15 %, …).
- **Hash stability:** 0030's row hash covers whole rows. 0031 replaces it so that the new columns are excluded **when null**. **Drill:** a database seeded at `b15ab1c` had 36 releases; after 0031, all 36 still verified (0 row-hash mismatches, 0 manifest-hash mismatches).

**Data quality:** `GET /jurisdictions/:code/quality` and the "Data quality" screen. It shows:
- expected datasets against **illustrative** deadlines (annual data by 31 March; the register and NDC by 30 June; monthly data 45 days after the month), with overdue ones flagged;
- datasets awaiting review, visible only to roles that may see drafts (viewers see "not published");
- coverage gaps by period;
- approval status of definitions and factors;
- revisions;
- unavailable indicators for the latest complete year;
- the share of values with stated uncertainty.

**Evidence:**
- `transition-governance` (6 tests, including direct SQL as the app role);
- shared `transition` (29 tests, 4 new for uncertainty);
- 50 Transition tests on PostgreSQL 16;
- an e2e test for data quality and approvals (with axe).
- `privileged-paths.json` is updated for the 2 new audit writes.

## 4. Submission templates and wizard (§8): done

**Templates.** `GET /jurisdictions/:code/templates/:scope` provides `generation`, `imports_exports`, `capacity`, `ev`, `projects` and `ndc` templates.
- Each lists **every** system × technology for that jurisdiction; for Grenada that is mainland, Carriacou and Petite Martinique.
- Value, `data_status` and `coverage` are left **blank**, so nothing is pre-declared not applicable.
- A previous release's not-applicable declaration appears only as a hint in the note column.
- The EV template offers a national-total row, with a warning not to also report by island.

**Preview.** `POST /submissions/preview` validates without storing anything. It returns:
- row-level issues, each with correction guidance (blank rows, duplicates, value versus zero versus not applicable, granularity, unknown systems);
- the version the submission would create, and the release it would supersede on publication;
- a provenance check (demonstration jurisdiction versus real);
- an indicator coverage preview.

**Wizard.** The app's submission screen is now five numbered steps: choose → template → paste or upload → check → submit.

**Workshop package.** docs/71 covers who submits what, illustrative deadlines, the coverage rules, the uncertainty fields, the workshop questions, and what Tropos does not do.

**Evidence:**
- `transition-governance` (+2 tests: template shape, nothing pre-declared, template → preview round trip, duplicate guidance, nothing stored, roles);
- a wizard e2e test (template download, check, guidance, axe);
- the Transition spec passes 11/11.

## 5. NDC, policy and project intelligence (§5, §9): done

**Migration 0032:**
- **New dataset kind `policy`.** Its rows go in `transition_policy_items` and are one of six types: milestone, action, deadline, policy (versioned), projection (scenario), contribution. They follow the same workflow, immutability, RLS, row guard and manifest hashing as every other dataset.
- **Project stages:** proposed → feasibility → approved → procurement → under construction → commissioned → operational → decommissioned. `planned` is kept for older records.
- **New project fields:** `responsible_org`, `planned_commissioning`, `milestones`.
- **Row hashes stay stable:** new project columns are excluded from the hash when null.

**Validation:**
- Milestones and projections must use their target's unit (checked against the published NDC tracker); percentages are capped at 100.
- A projection must name its scenario.
- Each record type declares only its own statuses (*declared, not calculated*).
- Contributions keep their own unit (for example MW).
- Commissioning years are allowed only for installed projects; planned dates only for pipeline projects.

**Project register:**
- Stage summary.
- Installed, pipeline and decommissioned totals, never added together.
- A **pipeline scenario**, labelled "SCENARIO — not installed capacity". It starts from the latest complete year's operational capacity and adds approved, procurement and under-construction renewable projects in their planned year, with fossil capacity held constant. It is shown against the capacity target (E-2).
- Each project's milestones.

**NDC workspace.** Targets are grouped as energy and transport versus economy-wide and other. Per target it shows:
- the observed trajectory: complete years, plus year to date labelled and **not comparable**;
- interim milestones and projections;
- actions and contributions.

The latest *comparable* value comes from complete years only. Policies (versioned), deadlines (with overdue flag) and actions are listed separately, with a statement distinguishing observations, projections and declared status.

**Fixtures:** a synthetic policy dataset and refined project stages, all labelled "illustrative example — synthetic".

**Evidence:** `transition-governance` (+3 tests); the register/NDC e2e test (with axe); the Transition spec passes 12/12.

## 6. Operations finance and reconciliation (§11): done

**Defects confirmed first (regression tests added before the fixes):**
- **Mixed currencies:** the Operations revenue waterfall and the disputes "Refunded MTD" figure added refunds across currencies.
- **Mixed tax bases:** VAT-inclusive refunds were subtracted from ex-VAT net revenue. The waterfall now has separate, labelled lines: net charging revenue (ex-VAT), refunds processed (VAT-inclusive) and gross after refunds (VAT-inclusive). Each currency is reported on its own.
- **No resolution route for unknown outcomes:** a payment left `authorised` after a lost provider answer had no way to be resolved.

**Typed view models.** `apps/operations/src/model/finance.ts` provides `revenueSummary`, `reconExceptions` (with a "What to do" hint for each exception), `caseEventText` and `resolutionHint`. 5 unit tests.

**Reconciliation cases.** Migration `0033`, `src/modules/recon-cases.ts`, and 8 endpoints documented in OpenAPI.
- **Identify:** lists payments with an unknown outcome. One open case per payment.
- **Search:** queries the provider by our references (payment id and session id). This is simulated through the sandbox provider's `lookup`. A provider without a verified lookup returns 409.
- **Record evidence:** accepted only from the provider (settlement report, portal record or signed webhook), never from an operator's statement. Amount and currency are compared with the payment, and any mismatch is recorded as a discrepancy.
- **Escalate:** an open case can be escalated to the provider.
- **Resolve:** allowed only when there is evidence, no discrepancy, and the evidence status matches the resolution. It must be done by someone other than the person who recorded the evidence, and the payment must still be `authorised`. A resolution is applied once: either a capture with a receipt (a top-up also credits the wallet once), or a failure. Nothing is re-captured, re-credited or re-sent.
- **Audit history:** the case history is append-only. Case state changes are limited to open → escalated → resolved, and a resolved case is final. These rules are enforced by database triggers. Reads use row-level security (RLS); writes go through the reviewed privileged path (`docs/security/privileged-paths.json`: 8 calls).

**UI.** In the Operations console, the Payment reconciliation section adds "Payments with an unknown outcome" and "Reconciliation cases", with a case panel.

**Demo seed.** One synthetic `ten_reap` sandbox payment is left `authorised`, with no provider reference.

**Tests.**
- `recon-cases.test.ts` (4, on PGlite and PostgreSQL) covers the happy path, four eyes, discrepancy blocking, operator assertion refused, applied once, cross-tenant 404/403 and the append-only history.
- The Operations e2e test "an unknown payment outcome goes through a reconciliation case; the evidence recorder cannot resolve it" passes.

**Owner decision needed: top-ups on the public tenant.** Wallet top-ups belong to `ten_public`, but no seeded role holds `payments.refund` there, not even the platform administrator. The test therefore grants a finance membership explicitly. Who reconciles driver top-ups in production is an owner decision.

**External dependency.** Real settlement resolution needs a verified payment provider with a documented lookup and settlement-report API. The sandbox lookup is a simulation.

## 7a. Reports and exports (§10): done

See `docs/72-transition-reporting.md`.

**Downloads** (every one jurisdiction-scoped, audited and ending with its data basis and disclaimer):
- monthly national report (CSV, gaps marked);
- annual series (CSV, by basis);
- data-quality report (CSV);
- project pipeline report (CSV, installed and pipeline never added together);
- methodology and evidence package (JSON, with full release manifests);
- release history (current and superseded releases, hashes re-checked by the database; legacy releases marked) and a manifest download for each release.

**Report card:** a print layout.

**Regional comparison:** a compatibility statement covering boundary, period basis, method versions and comparable/issues.

**Public release page:** designed but disabled. No route exists, and the preconditions are documented.

**CCREEE/ICAT/ETF:** an indicative mapping, explicitly not reviewed by any of these bodies.

**Tests:**
- `transition-reports.test.ts` (5, on PGlite and PostgreSQL), including 404s for other countries and commercial users and 401 without sign-in on every export;
- a new e2e reports journey (the Transition e2e suite is now 13 of 13).

## 7b–c. Energy pilot, regressions, release docs, acceptance: done

- **Energy:** docs/73 (onboarding by segment) and `docs/samples/energy/` (3 synthetic files, tested by `energy-samples`). The REAP facility is still planned.
- **Driver:** unit tests 45/45 and all Driver browser specs pass.
- **Docs:** 63, 64, 65, 66 (§6: PRs #1–#13 ancestry verified, consolidation plan, advisories re-checked) and 69 (§2b, §3, §7).
- **Acceptance:** PostgreSQL 463/463; Playwright 91/91; backup drill, profile, staging and demo smokes all pass; upgrade drill from Phase 6.1 through 0033 passes.
- **Report:** `docs/phase6.2-completion-report.md`.
