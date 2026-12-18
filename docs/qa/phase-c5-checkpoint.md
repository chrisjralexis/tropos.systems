# Phase C.5 checkpoint (living document)

**Branch:** `feature/tropos-c5-ecosystem`, from `472ee2b` (C.4 tip, PR #21, CI run #303 green).
**Started:** 7 December 2026. Updated at every microphase commit.

## Checklist and acceptance criteria

| # | Microphase | Acceptance criteria | State |
|---|---|---|---|
| C.5.0 | Baseline | Branch created from the verified C.4 head; `npm run check` baseline recorded; this checklist | **done**: baseline `npm run check` passes (Core 603 + 2 skipped, shared 120, api-client 9, Driver 53) |
| C.5.1 | Energy accessibility | A11Y-768-01/02 fixed in the shared components. Energy QA sweep: 0 findings at 320–1920 px with 768 as the axe width. No regression in Operations or Transition | **done** |
| C.5.2 | Transition onboarding (ONB-01) | Platform-admin-only API for jurisdictions, agencies, systems, memberships and regional analysts. Dry run, idempotent, transactional, audited. Refuses self-escalation and changes that alter published history. Cross-tenant and negative tests. OpenAPI entries. Minimal UI | **done** |
| C.5.3 | Transition Docker smoke | Isolated compose override and container-smoke phase with Transition enabled; CI job; remote result recorded (not claimed locally) | **done**: CI run 47732942273 on `cee4d1a`, job "Docker container smoke with Tropos Transition enabled" **success** |
| C.5.4 | Workflow journeys | Charging interruption and reconnection, maintenance lifecycle, case assignment, failed-job retry: valid and invalid transitions, authorisation, persisted state; evidence matrix | **done** |
| C.5.5 | Cross-product reporting | Per-indicator tenant consent, institutional authority, aggregation with small-count and secondary suppression, contribution preview into the Transition workflow, disabled by default; affirmative and negative tests | **done** (API; UI is remaining work) |
| C.5.6 | Polish | Small, tested improvements in touched modules; generated docs current | **done** |
| C.5.7 | Final QA and report | Full suites; CI green on the final commit; `phase-c5-report.md`; readiness assessment; draft PR stacked on #21 | **done** locally; final CI recorded in the PR |

## Continuation notes

- **C.5.1:** Energy sweep 0 findings (200 visits at 320–1920 px). Day targets: 7.3/9.6/21.9 px before at 320/390/768 px; 24 px after; desktop unchanged (30.5/37.7 px). The change is Energy-only (`Template.tsx`, `template.css`), so Operations and Transition are not affected. Screenshots: `docs/screenshots/c5/`.
- **C.5.2:** onboarding API (`/v1/transition/admin/*`, 11 routes), migration 0044 (history-protecting triggers; separation of duties in real jurisdictions; `created_by` and `granted_by`), Onboarding section in Transition (platform administrators only, Check and Apply). `/v1/transition/me` now answers platform administrators with `platformAdmin: true` and no jurisdictions; data routes still refuse them. Tests: `c5-transition-onboarding.test.ts` (8, PGlite and PostgreSQL); e2e C.5.2; staging smoke updated and passing. Open: Transition invitations (an account must exist first).
- **C.5.3:** `deploy/compose.smoke-transition.yml`, a Transition phase in `scripts/container-smoke.mjs`, and CI job `docker-transition`. Docker is not available in this session: the job is verified only by its CI run: run 47732942273 (`cee4d1a`) passed, including the non-root, health, smoke and clean-shutdown steps.
- **C.5.4:** journeys A–D and the bulk-import review (`c5-workflow-evidence-matrix.md`). Four defects found and fixed: JRN-A-01 (no session was ever interrupted on a CSMS disconnect), JRN-B-01 (unchecked work-order transitions), JRN-C-01 (no explicit case assignment; new `POST /v1/support/cases/{id}/assign`, migration 0045), JRN-D-01 (no job failure list; new `GET /v1/system/jobs`; retry id validation). Core 618 + 2 skipped on PGlite; the journey suites (53 tests) also pass on PostgreSQL with RLS. Remaining: Operations UI for case assignment and job failures; interrupting sessions on silent stations (`csms.stale`).
- **C.5.5:** cross-product reporting slice (`docs/75-cross-product-reporting.md`): migration 0046 (consents, contributions, events; no grant to the application role; separation-of-duties CHECKs; immutability trigger), `src/modules/ecosystem-reporting.ts` (7 routes, off unless `CROSS_PRODUCT_REPORTING=on`, refused in production), shared contract `CONTRIBUTION_INDICATORS` (3 indicators), `suppressGroups` gains an organisation-threshold predicate. 14 tests on PGlite and PostgreSQL. Core 632 + 2 skipped. Not built: UI, dominance rule, more indicators; institutional agreement required before any real use.
- **C.5.6:** `csms.stale` now also interrupts the session of a transaction silent for 6 h (closes the journey A limit; test in `csms.test.ts`, placed last because it advances the clock). Operator support queue shows the assignee. Generated docs regenerated.
- **C.5.7:** PostgreSQL 634 passed + 1 skipped; Chromium e2e 183 passed + 4 skipped; C.1/C.2 runners 55+1 / 137+1; staging smoke pass; backup drill verified; secret history clean.
