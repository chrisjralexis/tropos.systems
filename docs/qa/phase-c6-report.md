# Phase C.6: ecosystem correctness, workflow completion, commercial pilot readiness and developer handover

| | |
|---|---|
| Branch | `feature/tropos-c6-correctness` |
| Starting commit | `7678b33` (C.5 tip, PR #22, CI green). Verified on 7 December 2026: no newer commits on the C.5 branch or on `main` |
| Ending commit | The report commit after `6dfd580`; see the PR |
| Checkpoint | `phase-c6-checkpoint.md` (evidence per microphase) |

**What this phase did not do:**
- It did not merge anything, force-push, or modify `main`.
- It deployed nothing, activated no paid service, and connected no external integration.
- Cross-product reporting **stays disabled by default and is refused in production**.
- No statistical disclosure certification is claimed. The thresholds are labelled demonstration defaults.

## 1. Work per microphase

| Microphase | Outcome | Commit |
|---|---|---|
| **C.6.0** Reporting remediation (done first, as required) | The three independently reported defects were reproduced on the C.5 code and fixed. A pure disclosure-control module and an append-only release ledger were added. Consent now expires, concurrent grants are idempotent, and submission and revocation are serialised by row locks. Coverage metadata no longer discloses non-consenting organisations. One further bug in the fix was found and corrected before commit | `b2a3b7b` |
| **C.6.1** Operations workflows | Support case panel: scoped staff list, assign, reassign and unassign with stale-update 409, history, resolve and reopen. Failed-jobs panel for platform administrators, with a confirm step. Charger maintenance from alarm to a closed work order, with the technician notified. Interruption wording in Operations and Driver | `181c888` |
| **C.6.2** Transition institutional onboarding | Invitations for Transition-only people: single use, 7-day expiry, revocation, OIDC e-mail binding, separation of duties at invitation and at acceptance, never for platform administrators. Onboarding UI and acceptance screen | `7fe4ad4` |
| **C.6.3** Reporting interfaces (started only after C.6.0 passed) | Operations "Reporting to institutions": consent per indicator, own figures only, where the data was used. Transition "Commercial contributions": preview with withheld months and reasons, submit, queue, review, accept and return. Labelled as not official statistics | `834790d` |
| **C.6.4** Commercial pilot readiness | Three commercial pathways tested end to end. "Getting started" checklist for organisation administrators. `docs/76-pilot-pathways.md` covers five pathways and the decision points | `6caec10` |
| **C.6.5** QA and handover | Full suites (section 4); dependency review; `docs/00-current-status.md` as the single authoritative status; the demo prints and exposes its code revision; registers reconciled | `6dfd580` and the report commit |

## 2. Files and components affected

**50 files, +2,396 / −398 lines** (up to `6dfd580`, before this report).

| Area | Files |
|---|---|
| **Core** | `modules/ecosystem-reporting.ts` (rewritten aggregation; ledger; own-preview), `services/disclosure.ts` (new), `modules/support.ts` (assignees, stale checks), `modules/maintenance.ts` (charger alarms, notification), `modules/transition-admin.ts` (invitations), `modules/transition.ts` (`contributionsEnabled`) |
| **Database** | `0047_contribution_disclosure.sql` (consent expiry, release ledger), `0048_transition_invitations.sql` |
| **Shared** | `domain/contributions.ts`: thresholds 5 / 3 / 75 %, public-site scope, method `tropos.contrib.v2` |
| **Operations** | `Workflows.tsx` (new: case panel, job failures, charger maintenance, reporting consent, getting started), `live.ts`, `Template.tsx`, `model/cases.ts`, `model/sessions.ts`, exports in `PlatformConsole.tsx` |
| **Transition** | `contributions.tsx` (new), `onboarding.tsx` (invitations, acceptance), `TransitionApp.tsx` |
| **Driver** | Interruption text only (`SessionScreen.tsx`) |
| **Tests** | 6 new Core suites, 2 new e2e specs, extended suites. `playwright.config.ts` turns the feature on for the e2e API only (test profile) |
| **Docs** | `00-current-status.md`, `75-cross-product-reporting.md` (methodology), `76-pilot-pathways.md`, demo guide, checkpoint, registers, onboarding checklist, OpenAPI, privileged-path inventory |

## 3. Evidence for each independently reported defect

| Defect | Reproduction on the C.5 code | Fix | Regression evidence |
|---|---|---|---|
| **A**: distinct contributors | `c6-reporting-defects` A failed: `{ value: 71.166, records: 8 }` released for **4 distinct sites** (8 site-months) against a 5-site threshold, matching the reported 71.166 MWh | Records are distinct keys over the whole cell (one site counts once per year), computed from month × organisation × site rows | Test A, checked against an independent SQL count of distinct sites; `disclosure.test.ts` (4 sites → withheld; a 5th site → released); generation in Grenada is withheld (4 sites) |
| **B**: restricted charging | Eight synthetic sessions moved to the restricted site `gog-parliament` were counted by the C.5 query, which had no `access` filter (the reported 231 vs 223 pattern) | Operations indicators count `sites.access = 'public'` only; definitions and scope say "public"; there is no private-charging indicator | Test B: released total = independent public-only count; all − public = 8; also checked for charging energy (MWh) |
| **C**: statistical differencing | The fixture's annual total is **420**, as in the report. A separate monthly request for the suppressed month returned 200 with its value | Fixed annual grid (a monthly request gets 400); release ledger over previews and submissions; sticky suppression; revision rules (organisation-set changes of 1–2, total changes under 5 records → withheld); complementary suppression until the hidden group is safe | Test C (monthly 400; hidden ≥ 2; not reconstructable); `disclosure.test.ts` with the reported 420 / 354 / 62 / 4 numbers; revision test through the API |

**Further C.6.0 findings:**

| ID | Finding |
|---|---|
| RPT-D | Submission racing revocation. Fixed with row locks; PostgreSQL race test, 6 iterations |
| RPT-E | Coverage disclosed how many non-consenting organisations hold data. Fixed |
| RPT-F | My first fix counted charging MWh as one record per year. Caught by a test and fixed before commit |

## 4. Test results (local, 7 December 2026; commands as run)

| Command | Result |
|---|---|
| `git add -A && npm run check` (secrets, scripts, generated docs, typecheck, all unit tests) | Pass. Core **656 passed, 5 skipped** (PGlite); shared 120; api-client 9; Driver 53; scripts 40; Operations 45; Energy pass |
| `TEST_DATABASE_URL=… npx vitest run` (Core on PostgreSQL 16, RLS, non-superuser) | **660 passed, 1 skipped** (the PGlite-only restore test). Includes the C.6.0 race tests |
| `CI=1 npx playwright test` (Chromium, after `npm run e2e:prepare`) | **190 passed, 4 skipped (by their own conditions), 0 failed** |
| `CI=1 npx playwright test tests/e2e/qa-sweep.spec.ts` | 186 screen visits, **0 findings** |
| C.6 e2e (`c6-operations`, `c6-reporting`, C.6.2 in `transition.spec`) | 4 + 2 + 1, passed; axe finds no serious or critical issues on the new reporting screens |
| `tsx scripts/qa/phase-c1-core.mts` / `phase-c2-operations.mts` | 55 pass + 1 review / 137 pass + 1 review (unchanged; owner decisions) |
| `node scripts/staging-smoke.mjs` (fresh PostgreSQL) | All checks pass |
| `node scripts/backup-drill.mjs` | Verified: counts and money match; 71 RLS tables; privileges intact; documents checked |
| `npm run check:secrets:history` | Clean |
| `npm audit` | 3 moderate advisories, reviewed below |
| Firefox, WebKit, mobile emulation; both Docker smoke configurations; migrations in containers | **CI** (the PR's run, recorded in the PR) |

**Lint:** the repository has no separate linter. Type checking (strict) and the documentation checks are the static gates.

**Dependency review:** the three advisories are a single chain: `minimatch` 10.2.6 under `@expo/fingerprint` (Expo build tooling). It is not part of any server or browser bundle, and its glob patterns come from project configuration, not from users. npm's only fix is a semver-major Expo change, which is incompatible with this Expo line. I recorded it in the remaining-work register for the next Expo upgrade. Nothing was overridden.

## 5. Remaining defects, risks and limitations

| Area | Item |
|---|---|
| Disclosure control | Demonstration thresholds. No dominance policy approved by a statistics office. The strict revision rule blocks a year after a single organisation joins or leaves. No noise or rounding. Linked indicators (sessions and MWh) are controlled separately. Details: docs/75 §4 |
| Reporting UI | Energy-only customers have no consent screen yet (the API supports them). The organisation's act is consent; the institution prepares and submits |
| Invitations | Invitation tokens are not delivered by e-mail (A4). In production the token is never returned, so delivery must be built before production use |
| Interruption | A resumed transaction stays `interrupted` until it ends (DEC-C5-02) |
| Carried | UX-01 (help content), POLICY-01/02 (owner decisions), host revenue-share onboarding, fiscal-year periods, retiring a used system |

The full register is in `consolidated-defect-register.md` (C.6 section); open items are in `remaining-developer-work.md`.

## 6. Readiness by platform

| Platform | Software completion for a controlled pilot | Explanation |
|---|---|---|
| Core | ~90 % | Remaining: identity provider, message delivery, hosting, observability in the target environment |
| Operations | ~85 % | Browser workflows now cover cases, jobs and maintenance. Remaining: host agreements, live CSMS and payments |
| Energy | ~85 % | Remaining: verified vendor connectors, the consent screen |
| Driver | ~75 % | The web build is well tested. Native builds and device testing are not done |
| Transition | ~85 % | Institutional onboarding is complete in software. Remaining: fiscal year, system retirement, methodology approvals (institutional) |
| Cross-product reporting | ~70 % of a pilot-ready slice | Software works and is tested. Policy, legal basis and the Energy UI are missing; it is disabled |

These percentages are engineering judgements of implemented scope against what a controlled pilot needs. They are not test coverage, and they are not production readiness.

**Readiness gates** (`docs/00-current-status.md`):

| Gate | State |
|---|---|
| Internal demonstration | Ready |
| Software implementation | Substantially complete for a controlled pilot |
| Developer handover | Ready |
| Closed beta | Not yet |
| Operational deployment | Not yet |
| Commercial | Not yet |

## 7. Developer handover assessment

**What makes it ready:**
- **One current-status page.** `docs/00-current-status.md` is authoritative; the Phase 6 pages are marked historical.
- **Generated references.** API, schema and client map, checked by `npm run check`.
- **Enforced inventories.** The privileged-path inventory and the OpenAPI contract are both enforced by tests.
- **Evidence trail.** Per-phase checkpoints with commands and evidence; the progress register has a resume procedure.
- **Verifiable demos.** The demo guide says how to check that a running demo is the latest commit.

**Comments:** C.6 code comments record non-obvious invariants only. Examples: the locking order, why the ledger records previews, why public sites only, and why organisations see only their own figures.

**Estimate:** a professional team should be productive within **2–3 days**. Most of that time goes into the environment, the RLS model and the privileged-path conventions.

## 8. Commercial pilot readiness

| Pathway | State |
|---|---|
| Fleet operator | Ready for a supervised pilot on synthetic or customer-provided data in a staging environment |
| Charging network operator | Same, once a CSMS test plan is authorised: chargers are simulated |
| Renewable installer or asset manager | Ready with manual or imported data; live vendor data needs authorised connector credentials |
| Government department | Onboarding and invitations are complete in software. Institutional agreements and methodology approvals are needed |
| Regional institution | Software is ready; jurisdictions must opt in |

**Blockers for any pilot with real customer data:** identity provider, hosting with verified backups, invitation e-mail delivery, data-processing terms. See `docs/76-pilot-pathways.md`.

## 9. Decisions outstanding (owner and external parties)

| ID | Decision |
|---|---|
| DEC-C5-01 | Real use of cross-product reporting; approved disclosure thresholds and dominance rule; revision and release calendar; legal basis |
| DEC-C5-02 | Resumed OCPP transactions after a communications gap |
| DEC-C5-03 | Who may consent for a customer organisation; default consent duration |
| DEC-C6-01 | Invitation e-mail provider and templates (organisation and Transition) |
| DEC-C6-02 | Pilot customers and their pathways; prices and agreements, held outside Tropos |
| DEC-C4-01..04 (carried) | Identity provider; publication rule; pilot jurisdiction; methodology approval |
| POLICY-01/02 (carried) | Trial expiry and seat policy |

## 10. Testing through a browser

```
git fetch origin feature/tropos-c6-correctness && git checkout feature/tropos-c6-correctness
npm ci
CROSS_PRODUCT_REPORTING=on npm run demo      # prints the code revision; omit the variable to see the default (off)
```

Open http://localhost:3000/start.html (the Experience Centre). Check that `"build"` at http://localhost:4000/v1/meta equals `git log -1 --format=%h`. Then follow `docs/demo-guide.md` → "C.6 demonstrations" (7 journeys, each with its persona). For Replit, see handbook §4.8.

## 11. Recommended next phase (prioritised)

1. **Production identity provider and message delivery** (A1, A4). These unblock invitations in production and the closed beta. 8–13 days.
2. **Owner-controlled staging environment**, with monitoring, verified backup and restore, and a deployment rehearsal (A6). 8–12 days.
3. **Independent penetration test** and remediation (A7). 5–10 days plus the vendor.
4. **One authorised integration test plan.** Recommended: CitrineOS against a test charger, or one inverter vendor read-only (A3 or B5). 10–20 days.
5. **Pilot onboarding with one fleet or Energy customer** on staging, using `docs/76`, followed by customer acceptance.
6. **Cross-product reporting**, only after DEC-C5-01: approved thresholds, a release calendar, the Energy consent screen. 2–4 days of software.

## 12. Remaining engineering effort (revised)

| Block | Engineer-days |
|---|---|
| Required before controlled production (A1–A9) | 58–94, plus vendor and hardware lead times |
| Product completion (B items still open) | 30–50 |
| After decisions only (POLICY, DEC-C5-01/02, WORKFLOW-01) | 5–10 |

**Assumptions:**
- One experienced engineer who knows TypeScript and PostgreSQL.
- Estimates exclude procurement, legal, institutional and vendor lead times.
- Owner decisions arrive in time.
- The architecture is retained.

This is lower than the C.5 estimate by about 8–12 days. That reflects the C.6 work on case assignment, job and maintenance UI, Transition invitations and the reporting interfaces.

## 13. Registers and resumption

**Updated in C.6:**
- `consolidated-defect-register.md` (C.6 section);
- `remaining-developer-work.md`;
- `development-progress.md` (C.5 and C.6 checkpoints, resume procedure);
- `phase-c6-checkpoint.md`;
- `c4-jurisdiction-onboarding-checklist.md`.

**To resume:** follow `development-progress.md` → "How to resume". No test was failing at the end of C.6 locally.
