# Phase C.4: Tropos Transition technical assurance, MRV integrity and institutional readiness

**Branch:** `feature/tropos-c4-transition-assurance`, stacked on PR #20 (C.3).

**Companion documents:**
- defects: `phase-c4-defects.md`;
- methodology: `c4-methodology-verification-matrix.md`;
- onboarding: `c4-jurisdiction-onboarding-checklist.md`.

**Data.** All data used is synthetic. Nothing here makes Tropos Transition suitable for official national reporting, regulatory submission or commercial production. That needs institutional approval of the methods and real-world validation with the responsible authorities.

## 1. Starting state

- **Start point:** `f49beb5`, the C.3 tip (PR #20).
- **CI run #292 (47701765613):** one failing job. A regex over serialised JSON in `public-data.test.ts` matched an ingestion timestamp.
- **Independent review:** three MRV defects (MRV-01..03) were reported and reproduced here before any change.

## 2. Microphases and commits

| Microphase | What changed | Commit |
|---|---|---|
| C.4.0 | Structural restricted-value detector replaces the regex. **C4-PD-01**: restricted (IEA-derived) values leaked into admin ingestion diagnostics; fixed | `946d778` |
| C.4.1 | **MRV-01** (duplicate system), **MRV-02** (mix coverage), **MRV-03** (regional comparability) fixed in the shared calculators, API and UI | `17f6079` |
| C.4.2 | Methodology verification matrix (13 hand-calculated, mutation-checked cases). NDC declared-baseline caveat (MRV-04) | `a83ec25` |
| C.4.3 | Institutional journey and negative tests. **GOV-01** (64 KB transport limit vs the documented 2 MB) fixed in Core and the web proxy. Onboarding checklist | `5f4081f` |
| C.4.4 | Restricted public data checked for every product's users and routes; licensing review | `1a04074` |
| C.4.5 | **A11Y-768-03** fixed; **UX-C4-01** (submission form overflowed on phones) fixed; sweep extended to contributor and publisher views | `c1d1295` |
| C.4.6b | **DRV-C4-01**: CI's flaky-test gate caught a Driver account load with no retry; reproduced and fixed | `06a35f8` |
| C.4.6 | **SAFE-01/02** (vehicle archive racing a charge start or an assignment, reproduced on PostgreSQL) fixed. `email_verified` fails closed. Transition staging profile, tested by the staging smoke | `c35a28b` |

## 3. Defects reproduced and corrected

10 fixed, all with regression tests:
- CI-292;
- C4-PD-01;
- MRV-01, MRV-02, MRV-03 and MRV-04;
- GOV-01;
- A11Y-768-03 and UX-C4-01;
- SAFE-01 and SAFE-02.

Details, with evidence and commits, are in `phase-c4-defects.md`.

## 4. Methodology verification

All 20 items in the brief are covered by the matrix:
- 13 by hand-calculated unit cases;
- the rest (pipeline capacity, annual vs derived years, revisions and reproducibility) by existing API tests, which the matrix cites.

**Results:**
- Every case passes after the C.4.1 fixes.
- A deliberate mutation (battery counted as renewable) fails 6 cases.

**Recorded limitations (not defects):**
- network losses and customer demand are not calculated;
- behind-the-meter self-consumption is not estimated;
- EV registrations in the period are not modelled;
- emissions are CO₂ only, with an unverified diesel factor and no factor uncertainty;
- a declared NDC baseline cannot be checked for compatibility;
- every method is draft.

**Grenada boundaries.** The main island, Carriacou and Petite Martinique are separate configurable systems. They are synthetic configuration, not confirmed boundaries.

## 5. Security and data-governance concerns remaining

| Concern | State |
|---|---|
| Jurisdiction, agency, system and member onboarding needs developer SQL (ONB-01) | Open; estimate in remaining work |
| A reviewer may later publish a dataset someone else approved (two distinct people are still guaranteed: reviewer ≠ approver, submitter ≠ any decider) | By design; an owner decision if a stricter three-person rule is wanted (DEC-C4-02) |
| Public-data licences: World Bank (three cleared indicators), NASA POWER, Open Charge Map and IEA pages unreachable here | No status changed; sources stay AMBER or restricted |
| Three moderate npm advisories (`minimatch` via the Expo toolchain, build-time) | Carried; no fix without a breaking Expo change |
| `OIDC_EMAIL_VERIFIED=implied` | Only for an approved IdP; the default is fail-closed |

## 6. Transition feature readiness

**Classes:** **Tested** = implemented and independently tested; **Partial** = implemented, partially tested; **Not built** = not implemented.

| Area | Class | Notes |
|---|---|---|
| Indicator calculators (shares, supply, capacity, storage, emissions, EV) | Tested | Matrix and API tests on PGlite and PostgreSQL |
| Coverage, partial subtotals, missing data | Tested | MRV-02 |
| System selection and boundaries | Tested | MRV-01 |
| Monthly, YTD, annual | Tested | |
| Uncertainty | Tested | Submitter-stated bounds only |
| Submission, validation, preview, review, approval, publication, correction, supersession | Tested | C.4.3 journey plus earlier suites |
| Release manifests, evidence packages, reproducibility | Tested | |
| Regional comparison and opt-in | Tested | MRV-03 per-indicator assessment |
| NDC tracker | Partial | Declared-baseline caveat; no real NDC data |
| Public reference data | Partial | Fixture-tested; live hosts unreachable; licence verification external |
| Method approval workflow | Tested | No real approval exists |
| Jurisdiction onboarding | Not built | Developer SQL only (ONB-01) |
| Transition staging profile | Partial | Staging smoke on PostgreSQL. The Docker container smoke covers the image, but not with the profile on |
| Official national reporting | Not claimed | |

## 7. UI/UX and accessibility

- **Widths:** the QA sweep covers every Transition section for the viewer, contributor, reviewer, publisher and regional roles at 320, 375, 390, 430, 768, 1024, 1440 and 1920 px. Result: **0 findings** after the A11Y-768-03 and UX-C4-01 fixes.
- **Coverage labels:**
  - the generation mix labels partial figures "at least …" and lists the missing systems;
  - the regional view states its assessment per indicator;
  - the NDC view notes an unconfirmed declared baseline.
- **Design:** no redesign, no new dependencies.

## 8. Test results (local, 6–7 December 2026)

| Check | Result |
|---|---|
| `git add -A && npm run check` (secret scan, generated docs, typecheck, unit tests) | Pass. Core **603 passed, 2 skipped** (PGlite); shared 120; api-client 9; Driver 53; scripts 40 |
| Core on PostgreSQL 16 (RLS as non-superuser, pooled) | **604 passed, 1 skipped** (the PGlite-only restore test) |
| Staging smoke, PostgreSQL, including the new Transition phase | All checks pass |
| Backup → restore → verify (`scripts/db-*.sh`) | Verified; RLS on 71 tables; privileges intact |
| C.1 / C.2 runners | 55 pass + 1 review / 137 pass + 1 review (owner decisions POLICY-01/02) |
| Transition QA sweep, 8 widths, 5 roles | 0 findings |
| Full browser suite `CI=1 npx playwright test` (Chromium) | **180 passed, 4 skipped, 0 failed** (at `c35a28b`) |
| Firefox, WebKit, mobile emulation; Docker build and container smoke | CI (see the PR) |
| Secret scan (tracked files and history); `npm audit` | Clean; 3 moderate advisories (above) |

**Skipped tests:**
- the PGlite-only restore test on PostgreSQL;
- two Core tests skipped on PGlite by design (PostgreSQL-only);
- four browser tests skipped by their own conditions.

None is counted as passed.

## 9. Ecosystem readiness (summary)

| Product | State after C.4 |
|---|---|
| Core | Security and concurrency hardened: invitations (C.3), vehicle races (C.4) |
| Operations | Unchanged in C.4; regression tests pass |
| Energy | Unchanged in C.4. Its two 768 px axe items (A11Y-768-01/02) remain open for C.5 |
| Driver | Unchanged in C.4; regression tests pass |
| Transition | Ready for a **supervised institutional pilot with synthetic or pilot data**, subject to onboarding by a developer, method approval and the external items below |

## 10. Remaining developer work (C.4 additions)

| Item | Estimate (engineer-days) |
|---|---|
| Transition onboarding admin API and UI with separation-of-duties checks (ONB-01) | 4–7 |
| Transition role invitations | 2–3 |
| Fiscal-year period convention per jurisdiction | 2–4 |
| Network losses and demand indicators (needs metering inputs) | 3–5 after data availability |
| Docker container smoke with the Transition profile enabled | 0.5 |

## 11. Decisions required from REAP

- **DEC-C4-01:** which identity provider is approved, and whether it implies `email_verified`.
- **DEC-C4-02:** whether publication should also be by a different person from the reviewer (a three-person rule).
- **DEC-C4-03:** pilot jurisdiction, institutions and reporting boundaries (checklist A–C).
- **DEC-C4-04:** methodology approval route with the responsible institution; a national diesel factor.

## 12. External dependencies

- Institutional agreements and data-protection review.
- A real identity provider.
- Licence confirmation for the World Bank, NASA POWER, Open Charge Map and IEA. The pages are unreachable from this environment.
- The Expo v57 documentation (for the Driver).

## 13. PR and commits

- **Draft PR:** stacked on #20.
- **Commits:** listed in section 2. The final documentation commit follows.

## 14. Recommended C.5 scope

- **Energy accessibility:** A11Y-768-01/02.
- **Onboarding:** the Transition onboarding admin API.
- **Container smoke:** the Docker smoke with the Transition profile.
- **Workflow journeys still incomplete (C2-QA-01):** charging interruption, maintenance lifecycle, case assignment and job retry.
- **Cross-product reporting path:** design only, below.

### Cross-product reporting path (design note, nothing built)

Energy and Operations data may eventually inform institutional reporting only as **aggregated, consented, published** figures. The mechanism would work like this:
1. **Opt-in:** the commercial tenant (for example a utility-scale solar owner, or a charge-point operator) opts in per indicator.
2. **Aggregation:** an aggregation job computes period totals with small-count suppression, the same rule as the existing government report (interop scenario E).
3. **Submission:** the totals are submitted as a normal **Transition contribution** by an authorised contributor of the agency concerned, through the same validation and review workflow.

There is no direct read path from Transition to commercial tables. The existing tests "Transition accounts see no commercial Energy, Operations or Driver records" and "commercial users cannot read a jurisdiction" keep both directions closed.
