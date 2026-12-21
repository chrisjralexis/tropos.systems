# C.9I · Ecosystem integration, Experience Centre and local assurance — implementation report

**Branch:** `feature/c9i-ecosystem-experience`, from `main` `e4678c9`. Phase work was done locally on 20 December 2026
and triggered no GitHub Actions run. With the owner's approval the branch was pushed and pull request #35 opened on
21 December 2026. Merged on 21 December 2026 as `38220b6` after
all eight required jobs passed on `65961b0` (run 50901284921). §5 keeps local and GitHub results apart. All organisations, people, equipment and
readings are synthetic.

## 1. Baseline assessment (verified 20 Dec 2026)

| Item | Expected | Verified |
|---|---|---|
| `main` | `e4678c90e5098c88a37214528655d486e595bada` | identical (`git rev-parse origin/main`) |
| Ecosystem release | `1.0.0-rc.1` | `release/compatibility.json`: 1.0.0-rc.1, release-candidate |
| Release tag | `v1.0.0-rc.1` | present, at `2392b27` |
| Latest migration | `0081_edge_diagnostic_sessions.sql` | head 0081, 72 migrations |
| Required CI jobs | 8 | 8 in `release/required-checks.json` (the live `main` ruleset lists 7 until S10) |
| Latest planning milestone | C.9H | docs/99–101 on `main` |
| Open PR | — | #33 (PostgreSQL job limit) with checks refused for billing |

**What is where:**

| Category | Content |
|---|---|
| Implemented and CI-verified on `main` | Everything through C.9H: Energy, Operations, Driver (web build), Transition, Intelligence gateway, Core; Field (C.9F.1), Edge (C.9E.1), Field–Edge integration (C.9EF); each merged with all required checks green on GitHub |
| Implemented and locally tested only | The C.9I changes on this branch (§2) |
| Simulated integrations | Chargers (OCPP simulator), payments (sandbox), vehicle telematics, inverter vendor feeds, the AI model (in-process mock), **Edge equipment (synthetic Modbus simulator)** |
| Genuinely outstanding | Staging (never provisioned); physical Edge equipment and bench tests; native Driver and Field builds; live connectors; external AI; employee trial; any customer use. See §7 |

## 2. What was implemented

| Area | Change | Files |
|---|---|---|
| Experience Centre launcher | Field Mobile (:5177) built and started; Edge laboratory (simulator, demonstration gateway enrolled with its own key and approved by fingerprint, mapped, agent running; local uplink relay with a loopback control listener); journey fixtures through the API; Edge ports checked for conflicts; component versions and revision printed; only its own processes stopped; temporary Edge data removed on stop | `scripts/demo.mjs`, `scripts/demo-edge.mjs` (new), `scripts/demo-journeys.mjs` (new), `package.json` (`demo:edge`) |
| Experience Centre page | Field, Edge and Intelligence cards; five guided journeys A–E with persona deep links; C.9I build note; Field and Edge status pills | `apps/operations/public/start.html`, `apps/operations/public/start.js`, `tools/demo-status.mjs` |
| Smoke test | Field personas, Field server, journey fixtures and Edge laboratory telemetry are now checked by `npm run demo:smoke` | `scripts/demo.mjs` |
| Field Mobile | Experience Centre persona links (development sign-in, allow-listed); "Submit for review" disabled with an explanation while an Edge diagnostic session is open (server rule unchanged) | `apps/field/src/FieldApp.tsx` |
| Energy | Development deep links also accept the synthetic service manager and field supervisor (sign-in list unchanged) | `apps/energy/src/EnergyApp.tsx` |
| Browser test | Combined Field–Edge journey with the real agent and simulator (closes C.9EF limitation 5) | `tests/e2e/c9i-field-edge.spec.ts` (new) |
| Tests updated for intended behaviour | Status endpoint lists Field Mobile and reports the Edge laboratory state; portal shows them | `apps/operations/tests/server.test.mjs`, `scripts/tests/demo-status-ui.test.mjs` |
| Replit | Field Mobile exposed (5177 → 8000) | `.replit`, `docs/handbook/04-local-setup.md` |
| Documentation | Status, README, handbook, journeys (docs/102), local QA procedure, staging preparation, roadmap, owner actions, CHANGELOG, screenshots | `docs/…` |

**Migrations:** none in this part; 0082 in the closure work (§10). **Versions:** unchanged (no component's released surface changed). **Release tags:** none created
or moved.

## 3. Defects found and fixed in this phase

| Id | Found by | Defect | Fix |
|---|---|---|---|
| C9I-01 | New browser journey | Energy's development deep links accepted only five personas, so Experience Centre links for the field supervisor and service manager could not sign in | Separate deep-link allow-list (development only); sign-in screen unchanged |
| C9I-02 | `npm run demo:smoke` | With Field personas, journey fixtures and the Edge laboratory, the demonstration exceeded the default 20 sign-ins per minute (HTTP 429) | The demo's Core API process allows 300 (the API accepts more than 60 only in development and test, as the browser-test configuration already does) |
| C9I-03 | Review of offline behaviour | A submission queued while a diagnostic session was open was rejected only after sync, a confusing result on a phone | Submission disabled with an explanation while a known session is open; the server still refuses it (tested) |
| C9I-04 | Full browser run | The first version of the new journey used the shared Harbour Foods fixtures that other suites assert (latest readings, issued reports, site count) and made three of them fail when run after it | The journey runs at the fictional Coral Cove Resort's second inverter; all suites pass in sequence |

## 4. Field and Edge review

**Field (human-facing).** The lifecycle, offline queue with per-operation outcomes, sync attention page, conflicts and
quarantine, assignment changes, supervisor review, instrument calibration evidence and label-reference identification
were re-exercised through Journeys B and C and the browser tests. Change made: the open-session guard (C9I-03). Not
changed and recorded for later: evidence upload progress is shown as queued/sent, not as a percentage; Field Mobile is
outside the Design System adoption measure's scope (`scripts/ds-adoption.mjs` scans the four older apps only).

**Edge (machine-facing).** Gateway administration, approval by fingerprint, equipment communication, freshness,
versioned profiles (one synthetic), store-and-forward, duplicate prevention, data-loss visibility, connectivity loss and
revocation were exercised through the Edge laboratory and the browser journey. Observed in the outage rehearsal: during a
45-second uplink loss the gateway still read "online" in Energy, because connectivity is judged against a threshold of
several poll intervals; readings taken during the loss arrived once afterwards (2 → 7 readings, all distinct). No
equipment command, remote control, firmware or scanning capability exists or was added. Edge remains positioned as
machine connectivity, not an employee application.

**Design System.** Measured with the existing method (`node scripts/ds-adoption.mjs e4678c9`): priority screens 72 %
(185 DS / 71 legacy) before and after; comprehensive inventory 25 % (473 / 1 416) before and after. C.9I added no
hand-built controls and converted none. Outstanding screens are those listed in docs/qa/c9.6.1-report.md §5 (Operations
console panels, Transition application, Energy extras, inspections and reporting).

## 5. Local testing and CI equivalence

Code under test: branch head `7511cf3` plus the Operations test update committed immediately after; later commits change documentation only (no re-run needed, per the procedure §3). Statuses per the
[local QA procedure](c9i-local-qa-procedure.md).

| Required job / check | Status | Evidence |
|---|---|---|
| 1 · Secrets, types, unit & API tests (PGlite) | Passed locally (after one fix) | `npm run check`: first run failed one test (`apps/operations/tests/server.test.mjs` expected the old status app list); updated for the intended change, then the Operations tests re-run and passed (16 + 49). Script tests 103 passed. Web builds, native-config check, SBOM and licence inventory (539 packages, 0 flagged) and `npm audit --audit-level=high` (0 high, 6 moderate) passed |
| 2 · Core API tests (PGlite) | Passed locally | 1 118 passed, 37 skipped (inside `npm run check`) |
| 3 · API tests on PostgreSQL 16 (RLS as non-superuser) | Passed locally (tests); backup drills not run | 1 148 passed, 7 skipped on PostgreSQL 16 with a non-superuser owner. The job's backup and restore drills were not run locally |
| 4 · Docker image build + container smoke test | Blocked by environment | The image build's OS-patch stage could not resolve `deb.debian.org` |
| 5 · Malware scanner rehearsal (ClamAV) | Blocked by environment | The container jobs could not be run here; the scanner image was not started |
| 6 · Docker container smoke with Transition | Blocked by environment | Uses the same image build as job 4 |
| 7 · Browser end-to-end (Chromium) | Passed locally | 219 passed, 4 skipped, 0 failed (8.6 min, retries 0) |
| 8 · Cross-browser smoke | Partly passed locally; partly blocked | mobile-chromium: 9 passed. Firefox and WebKit are not installed here |
| `npm run demo:smoke` | Passed locally | all apps healthy; 51 Operations roles, 16 Energy/Driver personas, 5 Transition, 2 Field personas, 4 API links, Driver, Edge laboratory telemetry |
| Combined Field–Edge journey (new) | Passed locally | `tests/e2e/c9i-field-edge.spec.ts`, retries 0, passed in two consecutive runs and inside the full suite |
| Edge outage rehearsal in the running demonstration | Passed locally | uplink offline 45 s → readings buffered → online → delivered once (2 → 7, all distinct) |
| Visual baselines (opt-in, not a CI job) | Failed locally (stale baselines; not regenerated) | 2 differences: Energy sign-in (baseline predates the engineering reviewer account) and the Experience Centre (changed intentionally). See C9I-V1 |
| Physical equipment interoperability | **Requires independent or physical validation** | docs/100 laboratory plan |

**GitHub CI on pull request #35** (commit `3b72b30`, run 50891639038, 21 December 2026): 7 of 8 jobs passed.

| Job | GitHub result |
|---|---|
| 1 · Secrets, types, unit & API tests | Passed |
| 2 · Core API tests (PGlite) | Passed (1 118 passed, 37 skipped) |
| 3 · PostgreSQL 16 | Passed (1 148 passed, 7 skipped) |
| 4 · Docker image build + smoke | Passed |
| 5 · Malware scanner rehearsal | **Failed:** loaded signatures 8.58 days old, limit 7 (CI-CLAM-01) |
| 6 · Docker smoke with Transition | Passed |
| 7 · Browser end-to-end | Passed (219 passed, 4 skipped, including the new Field–Edge journey) |
| 8 · Cross-browser (Firefox, WebKit, mobile) | Passed (36 passed) |

CI-CLAM-01 is not caused by C.9I. The pinned image contains signatures of 13 December; the updater fetched newer ones
before clamd was listening, so clamd was not told to reload. The same job failed on #33 for the same reason, and passes on
#34 (merged 21 December 2026), which waits for fresh loaded signatures and keeps the 7-day limit.

## 6. Screenshots (actual running applications, synthetic data)

| File | Shows |
|---|---|
| `docs/screenshots/c9i/experience-centre-top.png` | Experience Centre header with versions, revision and service status, including Field Mobile and the Edge laboratory |
| `docs/screenshots/c9i/experience-centre-journeys.png` | Guided journeys A–E |
| `docs/screenshots/c9i/field-mobile-my-visits.png` | Field Mobile (Pixel 7 emulation): the assigned journey visit |
| `docs/screenshots/c9i/field-mobile-diagnostic-session-running.png` | A diagnostic session with before → after lines; submit disabled while open |
| `docs/screenshots/c9i/energy-field-review-with-diagnostics.png` | Supervisor review queue with the Edge diagnostics summary |
| `docs/screenshots/c9i/energy-diagnostic-summary-in-review.png` | Controlled Edge diagnostic summary submitted for review by a second person |
| `docs/screenshots/c9i/energy-edge-laboratory-gateway.png` | Edge & connectivity: the laboratory gateway with separate facts |
| `docs/screenshots/c9i/energy-edge-connectivity-after-revocation.png` | A revoked gateway in Edge & connectivity |

## 7. Defect and dependency register (prioritised)

| Priority | Id | Item | Type | Owner / next step |
|---|---|---|---|---|
| — | OA-C9I-01 | GitHub Actions capacity (was P0) | Resolved 21 Dec 2026 | — |
| — | CI-CLAM-01 | Scanner readiness accepted a clamd still serving the image's old signatures (was P0; already on `main`) | Resolved 21 Dec 2026 | #34 merged (`c57cfa9`) |
| P0 | S10 | "Core API tests (PGlite)" not in the live `main` ruleset | Dependency | Owner |
| P1 | ST-01, ST-02 | Field Mobile and Edge ingestion absent from the staging package | Gap | Infrastructure PR after approval (OA-C9I-03) |
| — | PR #33 | PostgreSQL job ran 13.7 of 15 minutes (was P1) | Resolved 21 Dec 2026 | Limit of 25 minutes merged with #34 |
| P1 | C9I-T1 | Browser suites share one database and assume pristine fixtures (C9I-04); new suites must avoid counted fixtures | Test design risk | Convention recorded here; consider per-suite fixtures later |
| P2 | ST-03 to ST-06 | Proxy limits, Edge sizing, Edge monitoring, staging acceptance scenarios | Gap | With staging |
| P2 | C9I-D1 | Field Mobile not covered by the Design System adoption measure | Measurement gap | Extend `ds-adoption.mjs` scope in a later phase |
| P2 | C9I-U1 | Evidence upload shows queued/sent, not progress | UX | Later Field iteration |
| P2 | XB-1 | Firefox and WebKit not runnable locally (not installed) | Environment | CI job 8 |
| — | C9I-V1 | Opt-in visual baselines (was P2) | Resolved 21 Dec 2026 (§10) | — |
| P2 | C9I-K1 | Container, ClamAV and Transition-container jobs not runnable here (build cannot reach Debian mirrors) | Environment | CI jobs 4–6 |
| P3 | CI-C9R-01 | Firefox first-navigation timeout (accepted residual, B42) | Accepted risk | Re-open only on new evidence |
| — | OA-C9H-01..03 | Employee trial, laboratory, procurement decisions | Dependency | Owner |
| — | OA-09..14, OA-C9V-06 | Staging provider choices and runtime login | Dependency | Owner |

## 8. Readiness (development vs operational vs commercial)

| Product | Development maturity | Operational readiness | Commercial readiness |
|---|---|---|---|
| Energy | Release-candidate quality, broad tests | Not in use; no staging | No prices, contracts or customers |
| Field | Alpha, tested end to end synthetically | Not used by staff; trial planned (docs/99) | Not applicable yet |
| Edge | Laboratory alpha, synthetic only | No physical device; laboratory not funded | None |
| Operations, Driver | Release-candidate quality (Driver web build; native untested on devices) | Not in use | None |
| Transition | Release-candidate quality | No institution onboarded | None |
| Intelligence | Gateway built; mock model only | External AI off | None |

The updated roadmap and the shortest path to first operational use are in
[docs/89 § C.9I update](../89-roadmap-c9-to-e.md#c9i-update-the-shortest-credible-path-to-reaps-first-operational-use).
Staging preparation and the owner checklist: [c9i-staging-preparation.md](c9i-staging-preparation.md).

## 9. Commits and recovery

| # | Commit | Subject |
|---|---|---|
| 1 | `2a4a73c` | feat: Experience Centre with Field Mobile, Edge laboratory and guided journeys A-E (C.9I) |
| 2 | `03b9ea9` | test: combined Field-Edge browser journey; Field submit guard while a diagnostic session is open; Energy deep links for field roles (C.9I) |
| 3 | `7511cf3` | docs: reconcile status, README and handbook with main; C.9I journeys, staging preparation, roadmap and owner actions |
| 4 | `3d04b49` | test: status endpoint lists Field Mobile and the Edge laboratory; docs: C.9I report, local QA procedure, prepared PR description |
| 5 | (this commit) | docs: C.9I report commit list and recovery bundle |

Recovery bundle: `tropos-c9i-ecosystem-experience.bundle` (sent with this report). It holds only the commits above and
needs the base commit `e4678c9`, so `git clone <bundle>` does not work; fetch it into an existing clone of the repository:
`git bundle verify <bundle>`, then
`git fetch <bundle> feature/c9i-ecosystem-experience:feature/c9i-ecosystem-experience`. The branch is also on GitHub since
21 December 2026.

## 10. Closure work, 21 December 2026

Done under the [owner's standing development mandate](owner-standing-development-mandate.md).

| Finding | Cause | Correction |
|---|---|---|
| Job 1 failed on `63957de`: 13 high advisories | One new advisory, `plist` < 5.0.1, reached through Expo's iOS project generation; no shipped code uses it | Scoped npm override to 5.0.1; Expo and React Native versions unchanged; the native check now generates and inspects iOS as well as Android. 6 moderate advisories remain (`css-what`, `minimatch`; build tooling and static SVG), no compatible upstream fix yet |
| Job 7 failed on `63957de`: one flaky keyboard journey | The test pressed Tab before the portfolio table had loaded | The test waits for a row. Its Transition counterpart passed only by catching the sign-in heading; the signed-in application had no top-level heading, which is corrected |
| Field and Edge integrity | See the [reconciliation](c9i-assurance-reconciliation.md) | 22 corrections with regression tests; migration 0082 |
| Visual baselines (C9I-V1) | Inspected: the reviewer account and the Experience Centre link (Energy); the new introduction (Experience Centre) | Both intended; updated. The Experience Centre baseline no longer depends on the commit shown on the page. Its out-of-date "unpublished" wording was corrected |

The CI result of the merged commit is on pull request #35.

## 11. Pull request

Opened as #35 on 21 December 2026 from the prepared description in [c9i-pr-description.md](c9i-pr-description.md).
Merging needs all required checks and the owner's approval.
