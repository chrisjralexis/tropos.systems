# Claude Code handover — Phases A, B, C.1 and C.2

## Approval boundary

**Prepared for review, not pushed. Do not begin Phase C.3 or implement remediation
as part of this consolidation. No merge, force-push, app publication or deployment
is authorised.** The public repository is `chrisjralexis/troposEVapp`.

Read this document together with:

- [File and original-commit inventory](qa-consolidation-inventory.md).
- [Sanitised evidence summary](phase-c1-c2-evidence-summary.json).
- [Phase A/B environment and proxy assessment](replit-environment-assessment.md).
- [C.1 assessment](phase-c1-core-energy.md) and [defects](phase-c1-defects.md).
- [C.2 assessment](phase-c2-operations.md) and [defects](phase-c2-defects.md).

## Exact references and integration target

| Reference | Value |
|---|---|
| Verified upstream development branch | `origin/feature/tropos-phase6.7-public-data` |
| Exact upstream baseline | `6c85ae994cae441fcee36bcf19463268f9665dfd` |
| Final assessed application/source checkpoint | `d4848e9fddd743b252e5c89991856e61b3b4884a` |
| Retained local investigation branch | `feature/tropos-replit-experience-qa` |
| Proposed clean publication branch | `handoff/tropos-replit-qa-consolidated` |
| Proposed remote ref | `refs/heads/handoff/tropos-replit-qa-consolidated` |

GitHub's repository/branch/pull-request API was read during consolidation. The
repository is public. The development branch still pointed at the exact baseline;
its existing PR targets the preceding Phase 6.6 branch. `main` is not the
development integration target for this handover. No remote QA/publication branch
with the proposed name existed at that check. Unpushed Claude work is not visible.

**Do not push the retained investigation branch.** Its intermediate history
contains workspace-only asset records and private preview entry links.
Deleting these only at the tip would still publish the historical objects.
The separate publication ref therefore has one consolidated commit, parented
directly to the verified public baseline, with private metadata excluded.
The original branch/history is retained locally, not rewritten.

The exact publication commit, tree and local consolidation checkpoint are issued
in the approval receipt delivered with this handover. A commit cannot contain
its own SHA; the receipt is deliberately outside that commit. The checkpoint
`d4848e9…` identifies the assessed application, not a promise that its private
history will be fetchable from GitHub. Claude must use the **approved publication
SHA**, not cherry-pick the seven retained investigation commits.

The investigation branch currently tracks the old development remote branch.
Never use a bare `git push`, `git push --all` or an implicit `HEAD` refspec here.

## What is preserved

- Four products: Operations, Energy, Driver web and Transition; shared Core API.
- Existing Experience Centre, real service availability checks, product versions,
  commit/dirty indicators, role links and return navigation.
- Shared BFF/API proxy validation and redirect refusal in built servers and Vite.
- Four Energy UI/validation corrections and five Operations corrections below.
- All C.1/C.2 fixtures, HTTP runners, browser/arithmetic/unit regressions and reports.
- Five approved mappings: Operations **3000→80**, Energy **5174→3001**,
  Core **4000→3002**, Driver **8081→3003**, Transition **5176→4200**.
  Test **5175 remains local-only**, without an external mapping.
- Private-only operating requirements. Private preview and forwarding preferences
  are workspace/user settings, **not portable Git settings**.

The owner confirmed Private preview enabled and automatic forwarding set to Never.
Unauthenticated browser denial was independently observed in C.1 and C.2; the
selected editor settings themselves were not independently inspected. Those
settings were not changed in C.2.1. Do not infer that cloning this repository
creates private access control. Verify it before running development personas.

C.2.1 changes documentation/publication hygiene only. Application, Core, proxy,
test, fixture, dependency, workflow and port-configuration blobs are compared
against the final assessed checkpoint rather than rerunning the expensive suites.
The running private demo is left on the assessed application checkpoint; a newer
documentation/publication commit is not falsely represented as a runtime restart.

## Fixed findings and retained regressions

`AB-*` identifiers below are consolidation aliases for previously unnumbered
Phase A/B findings, not newly discovered defects.

| ID | Correction / expected behaviour | Relevant files and verification |
|---|---|---|
| AB-SEC-01 | Refuse authority/path escape before attaching credentials; reject malformed targets; never follow API or BFF session redirects | `tools/bff.mjs`, `tools/vite-api-proxy.mjs`, three web Vite configs; `scripts/tests/proxy-origin.test.mjs` historically 24 reported tests |
| AB-ENV-01 | Ignore platform instruction directories in docs traversal without suppressing real project-link failures | `scripts/check-docs.mjs`, `scripts/tests/check-docs.test.mjs` |
| AB-ACCESS-01 | Preserve real portal links/status and sandbox-only status endpoint, not a replacement gateway | `apps/operations/public/start.*`, `apps/operations/server.mjs`, `tools/demo-status.mjs`, server/status tests |
| AB-ENV-02 | Preserve five mappings and prevent the extra test listener from being externally forwarded | `.replit`, `scripts/tests/replit-ports.test.mjs`; persistence was observed after the owner changed forwarding preference |
| APP-01 | Retain separate AC and DC capacities in create/edit/display | `apps/energy/src/EnergyApp.tsx`, `Template.tsx`; C.1 browser distinct-capacity case |
| APP-02 | Loading, successful empty data and failure/retry remain distinct and resource-bound | `apps/energy/src/EnergyExtras.tsx`, `Inspections.tsx`; outage/retry and resource-race cases |
| APP-03 | Reject invalid capacities, coordinates and reference yield before submission | Energy form files above; browser validation case; server validation retained |
| APP-04 | Retain and display battery energy capacity separately from rated power | Energy equipment form/register; explicitly fictional battery bench regression |
| C2-UI-01 | Reject the entire invalid tariff input, e.g. `9.87invalid`, rather than publishing 987 cents | Operations `src/model/finance.ts`, `src/live.ts`; parser units and actual Core-backed browser case |
| C2-UI-02 | Missing net/tax or inconsistent component currencies never become complete financial totals | Operations finance model/tests; null/unavailable totals |
| C2-UI-03 | Map Core `site_owner`, not nonexistent `site_host`, to the host console | Operations `src/model/roles.ts`, `tests/roles.test.ts`; shared Core role-key typing |
| C2-UI-04 | First load and company switching use the selected role-appropriate tenant, not both companies' budgets under one header | Operations live/role models; two-company browser and initial-company unit cases |
| C2-UI-05 | Unknown provider settlement balance is “—”, not the prototype's invented 8,240 | Operations live overlay; fresh-customer Revenue, responsive, export and money-refresh checks |

The old portal test label was updated to the existing “Open Tropos Driver” label
without removing its destination assertion. Test-harness setup failures were not
reclassified as product defects. Prototype visuals and planned-site equipment
restrictions were preserved.

## Open Core findings: reproduction, source and acceptance

Use the two existing HTTP runners below. Their `expected`/`observed` results
deliberately produce exit **2** while known issues remain; exit **1** means a
harness/setup failure. A passing ordinary suite does not cancel these findings.

### Commercial entitlement boundaries

| IDs / source | Reproduction and expected versus observed | Acceptance |
|---|---|---|
| COMM-01; `modules/assets.ts`, `modules/saas.ts` | C.1: Energy subscription allows 5 assets; register the sixth via `POST /v1/energy/sites/:id/devices`. Expected 409; observed 201. Evidence `licensed-asset-limit`. | Atomic authoritative asset allowance, including concurrent attempts and alternative creation paths; no retroactive deletion. |
| COMM-02 / C2-LIC-02; `modules/identity.ts`, `modules/saas.ts` | Accept a distinct user over the licensed allowance at `POST /v1/invitations/accept`. Expected refusal; observed 201 in both phases. Evidence `licensed-user-limit` / `licensed-user-overflow`. | Define active/invited/distinct-user accounting, guard acceptance and other grant paths atomically, retain existing users/history. |
| COMM-03; `modules/assets.ts`, `packages/shared/src/entitlements.ts` | Replace Energy subscription with fleet-only plan and spare site units; `POST /v1/energy/sites` still returns 201. Expected product refusal, independently of role/quantity. Evidence `product-specific-entitlement`. | Existing entitlement machinery enforces approved product eligibility on the mutation; product metadata/roles alone are insufficient. |
| C2-LIC-01; `modules/network.ts`, `modules/saas.ts` | Against 5 site units create a sixth owned charging site at `POST /v1/sites`. Expected 409; observed 201. Evidence `licensed-sixth-site`. | Enforce site quantity at the authoritative transaction, with concurrency and tenant negatives. |
| C2-LIC-03; network/saas modules and shared entitlements | Change the public-network customer to fleet-only plan with spare charger units; `POST /v1/sites/:id/chargers` still accepts a new public-network charger (201, expected feature refusal). Evidence `fleet-plan-charging-feature`. | Agree module contract; guard new unlicensed public-network operation without banning legitimate private fleet-depot charging. Preserve active charging/history. |

Core module paths above are under `services/core-api/src/`. Reuse the existing
`assertWithinLimit`/catalogue/transaction architecture. Do not create a competing
licence engine, conflate roles with subscription rights, or interrupt active
equipment as a side effect of downgrade enforcement. Existing charger-limit and
three-request final-slot checks passed in PGlite; real PostgreSQL races are unproved.

### DATA-01 — misleading measured/synthetic provenance

- Source: `services/core-api/src/modules/energy-services.ts`, particularly
  `sitePerformance`; follow its shared KPI calculator and HTML/CSV consumers.
- Reproduce: C.1 `synthetic-kpi-provenance`, or synthetic operating-site
  `GET /v1/energy/sites/esite_coral_resort/performance?from=2026-11-20&to=2026-12-06`.
- Expected: KPI provenance, report cells and overall data basis agree that
  synthetic inputs are not physical measured readings.
- Observed: overall synthetic report with a non-null Generation KPI labelled
  measured. A cover warning does not correct the contradictory row.
- Acceptance: one authoritative classification across API, HTML and CSV, with
  mixed/missing/estimated/synthetic cases. Do not alter physical formulae or hide
  the problem using frontend-only relabelling.

### C2-FIN-01 — captured credit exists but the driver's API shows zero

- Sources: `modules/payments.ts` (checkout, capture and status),
  `modules/charging.ts` (wallet read), `db/db.ts` and existing row-security policy.
- Reproduce with the C.2 new `fleet_driver` invitation; GET `/v1/wallet`,
  POST `/v1/wallet/topups/checkout` for **2000 XCD cents**, then the simulator-only
  POST `/v1/payments/sandbox/complete` with captured outcome.
- Observed: GET `/v1/payments/:id/status` says captured; wallet API still says zero.
  Developer-only SQL in the owned fixture finds **2000 cents in `ten_public` and
  exactly one top-up ledger entry**. Duplicate completion adds no visible credit;
  failed capture adds none.
- Expected/acceptance: exactly one legitimate, readable owner credit, consistent
  status/receipt/ledger/balance; no cross-user/tenant exposure. Confirm PGlite and
  approved PostgreSQL behaviour. If the role is ineligible, refuse before capture.
  Do not credit twice, grant broad public-wallet access or add an auth workaround.
  This is not evidence of real funds lost or of an actual provider connection.

### Policies and workflow gaps

| IDs | Remaining decision / limitation |
|---|---|
| POLICY-01 / C2-POL-01 | One-day trial, advance injected clock two days, reauthenticate: new registration still returns 201. Existing policy alerts without automatic suspension. Approve mutation policy before changing it; preserve active sessions and history. |
| WORKFLOW-01 | Planned Energy site equipment UI is intentionally hidden. Restricted planned-nameplate onboarding needs product approval; do not remove the existing guard to force a passing scenario. |
| C2-WF-01 | `POST /v1/fleet/vehicles` is absent (404); no customer create/import path demonstrated. Twenty vehicles needed explicit owned-database seeding; vehicle quota boundary therefore unproved. |
| C2-WF-02 | New host agreement/share provisioning was not demonstrated; statement read/export is not contract onboarding. |
| C2-QA-01 | No completed bulk import, charging interruption/reconnect, maintenance lifecycle, affirmative case assignment or failed-job-retry journey. |

## Reproduction commands and fixture safeguards

Use Node 22+, the existing lockfile and the protected synthetic environment.
No real integrations or production database. Read `AGENTS.md`; no Driver changes
are requested. Never disable or replace the proxy, tenant or planned-site guards.

```sh
npm ci
npm run check:secrets
node --test scripts/tests/proxy-origin.test.mjs scripts/tests/replit-ports.test.mjs

env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c1-core.mts
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c2-operations.mts
```

The shared fixture binds loopback on an ephemeral port, rejects foreign targets,
generates credentials in memory and owns/removes only its temporary PGlite/object
directories. C.2 refuses financial tests without the simulated payment capability.
Its twenty-vehicle seed and wallet SQL diagnostic are explicitly **developer
assistance**, not customer/API self-service. Do not serialize raw auth responses.

For browser regressions, stop the normal demo first because the configured
servers use its ports; retain Private preview and forwarding Never. These
commands are future reproduction instructions, not C.2.1 executions:

```sh
npm run build -w tropos-operations
npm run build -w @tropos/energy
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  PLAYWRIGHT_EXECUTABLE_PATH=/repl/tools/bin/chromium \
  DRIVER_DEMO_DIR=apps/driver/dist-demo-live DRIVER_LIVE_DIR=apps/driver/dist-demo-live \
  node_modules/.bin/playwright test --config=playwright.phase-c1.config.ts
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  PLAYWRIGHT_EXECUTABLE_PATH=/repl/tools/bin/chromium \
  DRIVER_DEMO_DIR=apps/driver/dist-demo-live DRIVER_LIVE_DIR=apps/driver/dist-demo-live \
  node_modules/.bin/playwright test --config=playwright.phase-c2.config.ts
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR npm run check
```

The system Chromium path is environment-specific; use an approved installed
browser elsewhere. Cached Driver web output must exist; these commands do not
build/test a native device or certify production OIDC.

## Evidence reused, not rerun in C.2.1

| Assessment | Actual recorded result |
|---|---|
| A/B proxy | 24 reported origin/redirect/built/Vite checks passed after the fix |
| B preview tour | Four products: signed-in browser data, refresh, return navigation and three widths passed; not just internal health probes |
| C.1 focused Core baseline | 151 tests across 15 files passed |
| C.1 HTTP | 55 checks: 50 pass, 4 issues, 1 policy review; exit 2 |
| C.1 Energy browser | 30 pass, zero fail/skip/flaky; includes 24 existing + 6 new |
| C.1 full check | Passed; Core 549 pass / 2 PostgreSQL skips; shared 96 pass |
| C.2 HTTP | 137 checks: 131 pass, 4 issues, 1 blocked workflow, 1 policy review; exit 2 |
| C.2 full browser | 52 pass, zero fail/skip/flaky; role-aware context fixes included |
| C.2 final display refinement | 5 additional focused Revenue/money/export/responsive checks pass |
| C.2 final Operations units | 44 pass; final typecheck/build passed |
| C.2 full repository check | Passed; Core 549 pass / 2 skips; shared 99 pass; script checks 39 pass; subsequent UI-only refinements were revalidated separately |

The HTTP JSON records earlier base commits while QA changes were uncommitted;
do not mislabel them as runs of the later final commit. Raw evidence remains
local; only selected, sanitised facts are included in the evidence summary.

## Limitations and release gates

No real SSO/MFA or invitation delivery; no live equipment/telematics/provider
settlements, real tax qualification, native-device/Safari/Firefox run, host crash,
backup restore, PostgreSQL RLS or multi-process concurrency acceptance.
Phase A installation reported three moderate dependency advisories; these were
not remediated or freshly audited in this consolidation.
The synthetic persistence reopen was in the same Node process.
Institutional API denials do not certify database RLS. The demo persona picker
changes synthetic identities; it is not a production role selector.

C.1/C.2 customer journeys were developer/API assisted; the fleet also needed SQL.
Unassisted end-to-end self-service: **0/3 C.2 scenarios**. C.2's 35/42 (83%)
functional-area coverage is execution coverage, not passing commercial acceptance.
Its 4/9 licence and 5/12 commercial-readiness proxies are explicitly limited
evidence gates. These findings do not authorise commercial use.

## Safe GitHub transfer and Claude Code instructions

Only after the owner approves the exact SHA in the receipt:

1. Recheck GitHub: the proposed remote ref must still be absent; development tip
   and Claude's target branch must be checked for intervening work. Stop and
   reconcile any change. Do not assume access to unpublished Claude work.
2. Push **only** the approved clean ref, without force:

   ```sh
   git push origin \
     refs/heads/handoff/tropos-replit-qa-consolidated:refs/heads/handoff/tropos-replit-qa-consolidated
   ```

3. Do not push the investigation branch, backup refs, tags, `--all` or `--mirror`.
   Do not open/merge a PR or publish an app under this approval implicitly.
4. Give Claude the approved publication SHA and this document. Claude fetches
   that ref, verifies the SHA, creates a separate remediation branch and reviews
   the diff against the exact baseline. Preserve any existing Claude work.
5. Integrate the reviewed patch through the established development/PR chain,
   not directly into main. Avoid duplicate fixes if Claude already addressed one.
6. Resolve wallet visibility, atomic quantity/product guards and truthful
   provenance with authoritative cross-tenant/negative regressions. Obtain trial
   policy approval. Keep the intentional CLI failures until legitimately fixed.
7. Run targeted reproductions, the retained browser regressions and the normal
   check/build gates; document remaining PostgreSQL/integration skips. No real
   payment/equipment validation without a separately authorised plan.

**Stop at the current approval boundary. Phase C.3 remains unstarted.**
