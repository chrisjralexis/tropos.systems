# Phase C.5: Ecosystem integration, institutional readiness and engineering polish

**Branch:** `feature/tropos-c5-ecosystem`
**Starting commit:** `472ee2b` (the C.4 tip, PR #21, CI run #303 green)
**Ending commit:** the C.5.7 report commit on top of `1371883` (see the PR).
**Dates:** 7 December 2026
**Living checkpoint:** `phase-c5-checkpoint.md`

**What this phase did not do:**
- It did not merge any pull request, force-push, or modify `main`.
- It did not deploy anything publicly or provision paid infrastructure.
- It enabled no live integration, and no commercial-to-government reporting.

**Status of what was built:**
- Cross-product reporting exists only as a disabled-by-default, tested slice.
- The jurisdictions used in tests and fixtures are labelled demonstration or test configurations. None represents an institutional approval, mandate or reporting boundary.

## 1. Summary

| Microphase | Outcome |
|---|---|
| C.5.0 Baseline | Branched from the verified C.4 head. Baseline `npm run check` passes: Core 603 + 2 skipped, shared 120, api-client 9, Driver 53 |
| C.5.1 Energy accessibility | **A11Y-768-01/02 fixed.** Calendar day targets were 7.3, 9.6 and 21.9 px at 320, 390 and 768 px; they are now at least 24 px, with one Tab stop and arrow keys. The equipment table's scroll region is focusable. Energy sweep: 0 findings |
| C.5.2 Transition onboarding (ONB-01) | **Closed.** 11 platform-admin-only routes, plus dry run, idempotency, audit, history-protecting triggers, separation of duties in real jurisdictions, and refusal of self-grants and of institutional roles for platform administrators. Minimal Onboarding UI |
| C.5.3 Docker smoke with Transition | New CI job `docker-transition`. **Passed remotely** (run 47732942273 on `cee4d1a`). Docker is not available in this session, so it was not run locally and no local result is claimed |
| C.5.4 Workflow journeys (C2-QA-01) | Journeys A–D plus a review of the bulk import. **4 defects found and fixed** (JRN-A-01, JRN-B-01, JRN-C-01, JRN-D-01). Evidence matrix |
| C.5.5 Cross-product reporting | Tested vertical slice, **disabled by default** and refused in production. Per-indicator consent, institutional authority, aggregation with record and organisation thresholds and secondary suppression, and review by different people. Never published |
| C.5.6 Polish | `csms.stale` now also interrupts silent sessions; the support queue shows the assignee; generated documentation is current |
| C.5.7 QA and report | See section 7 |

## 2. Commits

| Commit | Microphase |
|---|---|
| `e32585f` | C.5.0–C.5.1: checkpoint; Energy accessibility |
| `99f8b57` | C.5.2: Transition onboarding API and UI |
| `cee4d1a` | C.5.3: container smoke with Transition enabled (CI job) |
| `decb0f2` | C.5.4: workflow journeys A–D, with defects fixed |
| `a9a2ac0` | C.5.5: cross-product reporting slice, disabled by default |
| `1371883` | C.5.6: interrupt sessions of transactions silent for 6 h |
| (final) | C.5.7: report, defect register, readiness |

**Files changed:** 49 files, +2,325/−65 lines up to `1371883`, before this report.
- **Source:**
  - Core: `config.ts`, `http/app.ts`, and the modules `admin`, `assets`, `ecosystem-reporting` (new), `maintenance`, `support`, `transition-admin` (new) and `transition`;
  - the services `aggregate` and `csms`;
  - the shared package: `domain/contributions.ts` (new) and `domain/energy.ts`;
  - the apps: Energy `Template.tsx` and `template.css`; Transition `TransitionApp.tsx` and `onboarding.tsx` (new);
  - migrations 0044–0046.
- **Tests:**
  - new: `c5-transition-onboarding`, `c5-journeys`, `c5-cross-product`;
  - extended: `csms`, `c22-fleet-onboarding`, `transition`, e2e `energy` and `transition`.
- **Deployment:** `deploy/compose.smoke-transition.yml`, `scripts/container-smoke.mjs`, `scripts/staging-smoke.mjs`, and the CI job `docker-transition`.

## 3. Functionality added

### Transition onboarding (C.5.2)

The API is `/v1/transition/admin/*`, for platform administrators only. It covers listing and reading jurisdictions with software readiness checks, and creating or updating jurisdictions, agencies, systems, roles and regional analysts. Every write supports `?dryRun=1` and is audited.

Rules, enforced in the API and, for history, in the database (migration 0044):
- The demonstration status of a jurisdiction is fixed once it holds data.
- A system's boundary is fixed once observations refer to it. Only unused systems can be removed.
- In a real jurisdiction, one person holds at most one of contributor, reviewer and publisher.
- Nobody grants themselves a role, and platform administrators cannot hold institutional roles.
- Regional agencies are created only through the regional-analyst route.

The Transition app has an **Onboarding** section, visible only to platform administrators, with Check (dry run) and Apply buttons.

### Workflow journeys (C.5.4)

| Area | Change |
|---|---|
| Charging interruption | A CSMS `closed` connection event interrupts the charging or suspended sessions on that charger. Since C.5.6, a transaction silent for 6 h does too. The session completes later at the CSMS meter values, and is never priced from an estimate |
| Work orders | A lifecycle in `@tropos/shared` (`WORK_ORDER_TRANSITIONS`). Invalid moves get 409; done and cancelled are terminal; a repeated submit is a no-op; a closed order is not reassigned |
| Support cases | `POST /v1/support/cases/{id}/assign`: assign, reassign or unassign. The assignee must handle support in the case's organisation. A resolved case is fixed. Audited (`assigned`, `reassigned`, `unassigned`). The reporter does not see staff assignment events. The queue shows the assignee |
| Background jobs | `GET /v1/system/jobs?state=dead`, for platform administrators only, with redacted errors and no payloads. Retry validates the id |

### Cross-product reporting (C.5.5)

See `docs/75-cross-product-reporting.md`.

## 4. Defects found and fixed

| ID | Severity | Found by | Fix |
|---|---|---|---|
| A11Y-768-01 | Medium | C.4 sweep; C.5 also found 7–10 px targets at phone widths, hidden because axe ran only at the widest width | 24 px minimum; one Tab stop with arrow keys |
| A11Y-768-02 | Medium | C.4 sweep | The scrolling element is the focusable, labelled region |
| ONB-01 | Gap | C.4 | Onboarding API and UI |
| JRN-A-01 | High (data integrity) | Journey A | Nothing set a session to `interrupted`. The recovery path existed, but its entry state was only ever set by a test's SQL |
| JRN-B-01 | High (data integrity) | Journey B | Work-order states were unchecked. A done order could be reopened (clearing `completed_at`), a cancelled order closed (clearing its alarm), and a closed order reassigned |
| JRN-C-01 | Medium | Journey C | No explicit case assignment: the first replier became the assignee implicitly, with no checks and no audit |
| JRN-D-01 | Medium | Journey D | Failed jobs were visible only as counts. A non-numeric job id on retry reached the database |
| C2-QA-01 | Gap | C.2 | Closed at API level. Browser journeys for case assignment and job failures remain (no UI yet) |

The full register is in `consolidated-defect-register.md`.

## 5. API and database changes

- **Migrations:**
  - `0044_transition_admin` (triggers and `created_by`/`granted_by`);
  - `0045_case_assignment` (`assigned` case events);
  - `0046_cross_product_contributions` (consents, contributions and events; no grant to the application role; CHECK constraints and an immutability trigger).

  No applied migration was edited.
- **New routes, all in `docs/api/openapi.yaml`:**
  - 11 Transition onboarding routes;
  - `POST /v1/support/cases/{id}/assign`;
  - `GET /v1/system/jobs`;
  - `GET`/`POST /v1/ecosystem/consents` and `/revoke`;
  - `POST /v1/transition/jurisdictions/{code}/contributions/preview`;
  - `GET`/`POST /v1/transition/jurisdictions/{code}/contributions`;
  - `GET /v1/transition/contributions/{id}` and `/decision`.
- **Changed behaviour:**
  - `/v1/transition/me` answers a platform administrator with 200 and `platformAdmin: true` (data routes still refuse them);
  - `/v1/work-orders/{id}/state` returns `changed`, and 409 on an invalid transition;
  - `/v1/work-orders/{id}/assign` returns 409 for done or cancelled orders.
- **Configuration:** `CROSS_PRODUCT_REPORTING` (default `off`; production refuses `on`).
- **Privileged paths:** new or updated entries for `transition-admin.ts`, `support.ts`, `admin.ts` and `ecosystem-reporting.ts`. Every one is reviewed in `docs/security/privileged-paths.json`, which a test enforces.

## 6. Security and privacy

- **Onboarding.** No ordinary organisation administrator can create jurisdictions or assign institutional roles. Self-escalation is refused in the API and by triggers. Institutional invitations were **not** built, because a safe design needs the identity-provider decision (DEC-C4-01). No insecure substitute was created: a person needs an existing Tropos account first.
- **Cross-product reporting:**
  - The receiving institution gets aggregates only. Thresholds are 5 records and 2 organisations, with secondary suppression.
  - Organisation, site, session, driver, vehicle, customer and payment identifiers never appear in the institution's payload; a test checks this.
  - The tables have no grant to the application role, and a test checks this on PostgreSQL.
  - Consent belongs to the organisation's administrator, never to a platform administrator.
  - Revocation withdraws contributions under review.
  - Synthetic data is never counted for a real jurisdiction.
- **Known limits.** There is no dominance rule. With two organisations, each can subtract its own figure from a published cell and learn the other's. Differencing across versions or overlapping consent sets is not controlled. These are documented with options, and must be decided before any real use.
- **Jobs.** The failure list redacts e-mail addresses and phone numbers and never returns payloads.
- **Support.** Staff assignment events are hidden from the reporter.
- **Secrets.** The scan of tracked files and of the history (208 commits) is clean. `npm audit` shows 3 moderate advisories, unchanged from C.4; no dependency was added.

## 7. Test evidence (local unless stated; 7 December 2026)

| Check | Result |
|---|---|
| `git add -A && npm run check` (secrets, scripts, generated docs, typecheck, unit tests) | Pass. Core **633 passed, 2 skipped** (PGlite); shared 120; api-client 9; Driver 53; scripts 40; Energy and Operations app tests pass |
| Core on PostgreSQL 16 (RLS, non-superuser) | **634 passed, 1 skipped** (the PGlite-only restore test) |
| C.5 suites on PostgreSQL: journeys, CSMS, fleet import, cross-platform, acknowledgement, ops-infra, onboarding, cross-product | Pass (53 + 14 tests) |
| C.1 / C.2 evidence runners | 55 pass + 1 review / 137 pass + 1 review. Same as C.4; the reviews are the owner decisions POLICY-01/02 |
| Staging smoke on a fresh PostgreSQL database (with the Transition phase) | All checks pass |
| Backup → restore → verify drill (database and files) | Verified. Row counts and money totals match; 71 tables with RLS; application-role privileges intact; 3 documents checked |
| Browser suite (Chromium) `CI=1 npx playwright test` | **183 passed, 4 skipped, 0 failed** (skips by their own conditions) |
| Energy QA sweep at 8 widths (C.5.1) | 0 findings |
| Transition e2e, including C.5.2 onboarding | 19 passed |
| Docker container smoke, with and without Transition; cross-browser (Firefox, WebKit, mobile) | **CI only.** `docker-transition` passed on `cee4d1a` (run 47732942273). The final commit's run is recorded in the PR |
| Secret scan of history; `npm audit` | Clean; 3 moderate advisories (unchanged) |

**CI note:** the first CI run of the report commit (`e491e38`) failed the browser job on the new C.5.1 test. That test measured the day strip while the overview re-rendered through "Loading", so it found no days: 0 Tab stops, and the width check passed vacuously. It was reproduced locally (1 failure in 5 runs). The test now waits for the strip to settle and requires the day list to be non-empty, a stricter check. It then passed 10 runs out of 10. The application behaviour was correct throughout.

**Not executed here:** Docker (unavailable in this session), real identity providers, real CSMS or payment providers, and native devices.

## 8. Developer experience

- `deploy/README.md` documents the Transition container smoke and its variables.
- The evidence matrix (`c5-workflow-evidence-matrix.md`) maps each journey to its tests.
- The privileged-path inventory explains every new privileged call.
- The onboarding checklist now has an API/UI column, so it is clear what still needs a developer.
- `suppressGroups` takes a predicate, so the national report and contributions share one suppression rule.

## 9. Decisions, external dependencies and limitations

**Decisions made in this phase (reversible):**
- Contributions are kept apart from Transition MRV data and never feed national indicators.
- "Accepted" means accepted as an input, not published.
- Consent belongs to `org_admin`.
- The minimum is 2 organisations.
- An interrupted session stays interrupted until the transaction ends.

**Decisions required from REAP:**
- **DEC-C5-01:** whether to approve any real use of cross-product reporting (a legal agreement and data-protection review first). Also decide the dominance rule, the minimum number of organisations (2 or 3), and consent expiry.
- **DEC-C5-02:** whether a resumed OCPP transaction after a communications gap should return the session to `charging`. Today it stays `interrupted` until the transaction ends.
- **DEC-C5-03:** who in a customer organisation may consent to reporting (today: its administrator).
- **Carried:** DEC-C4-01..04 (identity provider, three-person publication rule, pilot jurisdiction, methodology approval).

**External dependencies:**
- institutional agreements and mandates;
- an identity provider (blocks Transition invitations);
- real CSMS, payment and telematics providers;
- licence confirmations for public data;
- the Expo v57 documentation (unreachable here).

**Limitations:**
- Cross-product reporting has no UI yet.
- Case assignment has no Operations control yet.
- Job failures have no console view yet.
- The browser journeys for those three are therefore not covered.

## 10. Commercial readiness by product (not a launch decision)

Passing automated tests does not make any product production-ready or closed-beta-ready. The table states what the software supports and what blocks each step.

| Product | Software state after C.5 | Suitable next step | Blocking items |
|---|---|---|---|
| **Core** | Tenant isolation, RLS, privileged-path inventory, audit, backups verified; journeys A–D at API level | Supports the steps below | Production identity provider; managed PostgreSQL and hosting decision; on-call and incident process |
| **Operations** | Charging, sessions, payments (simulated), fleet with bulk import, maintenance lifecycle, case assignment (API), job visibility (API) | **Supervised pilot with one operator**, on a staging profile with a simulated or sandbox payment provider | Verified CSMS (CitrineOS live test plan), payment-provider integration and settlement test, UI for case assignment and job failures |
| **Energy** | Monitoring, reports, work orders with an enforced lifecycle; accessibility issues closed | **Supervised pilot with existing clients**, read-only vendor connectors once credentials are authorised | Huawei/SolarEdge live verification (docs/56), client onboarding agreements |
| **Driver** | Charging journeys, wallet, map; interruption visible and not stoppable | Internal testing on devices | Native device testing (docs/70), Expo v57 review, app-store accounts, a real payment provider |
| **Transition** | Onboarding without SQL, separation of duties, MRV integrity (C.4), contributions slice disabled | **Supervised institutional pilot with demonstration or pilot data** | A mandate and agreements, identity provider and Transition invitations, methodology approval, confirmed boundaries, data-protection review |
| **Cross-product reporting** | A tested slice, off | **None** until DEC-C5-01 | Legal basis, dominance rule, UI, institutional agreement |

## 11. Remaining developer work (C.5 changes)

| Item | Estimate (engineer-days) | Assumptions |
|---|---|---|
| Transition invitations (Transition-only people) | 2–3 | After DEC-C4-01; reuses the C.3 invitation security |
| Fiscal-year reporting convention | 2–4 | Per jurisdiction; affects periods, templates and reports |
| Retiring a used electricity system | 1–2 | Retired flag; history unchanged |
| Cross-product reporting UI (Transition preview and review; consent settings in Operations and Energy) | 3–5 | Existing design system; no new dependencies |
| Dominance rule and per-jurisdiction thresholds | 1–2 | After DEC-C5-01 and a statistics-office decision |
| Operations UI for case assignment and job failures | 2–3 | Existing console patterns |
| Browser journeys for the above | 1–2 | After the UI |
| Resumed-transaction handling after a communications gap | 1–2 | After DEC-C5-02 |

These estimates are for one engineer familiar with the codebase. They include tests and documentation, and exclude institutional or provider lead times.

## 12. Recommended C.6 / Phase D scope

1. **Identity and invitations:** decide DEC-C4-01, then build Transition invitations and the production identity-provider integration.
2. **UI for the C.5 APIs:** case assignment, job failures, and contribution preview and review, with browser journeys.
3. **Provider verification under an authorised test plan:** CitrineOS against a test charger, a payment-provider sandbox and settlement reconciliation, and a read-only Huawei connector. No live control.
4. **Pilot readiness for one operator, one Energy client and one institution:** hosting decision, monitoring and alerting, an incident runbook, restore rehearsal in the target environment, and a data-protection review.
5. **Cross-product reporting:** only after DEC-C5-01. Add a dominance rule, the UI, and the agreement template.

## 13. Pull request

A draft PR stacked on `feature/tropos-c4-transition-assurance` (#21). Nothing is merged; `main` is untouched.
