# Phase C.9.0 report: ecosystem refinement, product excellence, release engineering and deployment readiness

**Branch:** `release/1.0` (from the C.8 head `71a0f07`). **Pull request:** #26, draft, `release/1.0` → `main`. **Version:** 1.0.0-rc.1.

**Not done, by design:**
- nothing merged, tagged, published or deployed;
- no domain, infrastructure or paid service bought or switched on;
- no real e-mail sent;
- no AI provider called;
- no equipment or payment connected;
- repository visibility unchanged.

**Passing CI is not production readiness.** The readiness gates are in [00-current-status](../00-current-status.md).

## 1. Summary

C.9.0 turned the stacked phase branches into one release candidate and audited the whole ecosystem.

- **Confirmed defects were fixed**, not just recommended: 19 findings, each with a regression test.
  - Seven were high-severity:
    - AI gateway: AI-01, AI-02, AI-03;
    - deployment: DEP-01, DEP-02, DEP-03;
    - Energy provenance: KPI-01.
  - Seven confirmed findings remain open. Each is either low-impact or blocked by an owner decision or an external dependency.
- **The products were refined without redesign:**
  - Energy KPIs are verified against hand calculations, and simulated results are no longer labelled "calculated".
  - The Energy Copilot now has a UI.
  - Operations can price a new site.
  - Misleading messages were removed in Operations and Transition.
- **Release engineering:**
  - `release/1.0`, version 1.0.0-rc.1, the manifest, the SBOM and licence inventory;
  - an inactive, approval-gated image publication workflow;
  - all six CI jobs proposed as required checks;
  - CODEOWNERS proposal.
- **Deployment readiness:**
  - the resolved compose configuration is validated in CI;
  - database TLS is required in staging and production, and verified in CI;
  - an owner-friendly domain and hosting guide.
- **Adapters, both off:** Anthropic (mock HTTP) and SMTP (fake server).
- **Corporate website:** static, accurate, unpublished.
- **Documentation:**
  - pilot packages for every product;
  - commercial scenario framework;
  - updated registers and a dependency-based roadmap;
  - the status page brought up to date: it said C.7, and competing sources are now marked superseded.

## 2. Deliverables

| # | Deliverable | Where |
|---|---|---|
| 1 | Report | this document |
| 2 | Product assessment | §3 |
| 3 | Refinement and defect register | [c9-refinement-register.md](c9-refinement-register.md); summary in [consolidated-defect-register.md](consolidated-defect-register.md#c9-defects-ecosystem-refinement) |
| 4 | Product-by-product summary | §3 |
| 5 | UI/UX and accessibility assessment | [c9-ux-accessibility-assessment.md](c9-ux-accessibility-assessment.md) |
| 6 | Visual regression evidence | `docs/screenshots/c9/` (21 images); method in the UX assessment §4 |
| 7 | Calculation verification matrix | [c9-calculation-verification.md](c9-calculation-verification.md) |
| 8 | Backend performance assessment | [50-performance.md, tier X](../50-performance.md#tier-x-phase-c90-the-briefs-scale-targets); §5 |
| 9 | Security and AI assurance report | [c9-security-ai-assurance.md](c9-security-ai-assurance.md) |
| 10 | API and integration register | [82](../82-api-guide-and-integration-register.md); code: `packages/shared/src/integration-register.ts` |
| 11 | Release-candidate manifest | [79](../79-release-manifest-and-consolidation.md); release notes [92](../92-release-notes-1.0.0-rc.1.md) |
| 12 | Draft consolidation PR | #26 (`release/1.0` → `main`) |
| 13 | Deployment package | `deploy/` (compose files, env example, managed-DB setup, validator, inactive image workflow); [80](../80-dokploy-staging-package.md), [78](../78-staging-setup-guide.md) |
| 14 | Owner domain and hosting guide | [90](../90-owner-domain-and-hosting-guide.md) |
| 15 | Website | `apps/website` (not published) |
| 16 | Pilot packages | [91](../91-pilot-packages.md) |
| 17 | Commercial framework and cost model | [88 §6](../88-commercial-guide-and-cost-model.md#6-scenario-framework-c9016) |
| 18 | Owner action register | [owner-action-register.md](owner-action-register.md) (OA-01 … OA-31) |
| 19 | Remaining effort | [remaining-developer-work.md](remaining-developer-work.md#totals-c90) |
| 20 | Dependency-based roadmap | [89](../89-roadmap-c9-to-e.md#dependency-graph-c90) |

## 3. Product-by-product assessment

**How to read the percentages.** Each product has a **denominator**: the list of capabilities named below, taken from:
- its pilot package ([91](../91-pilot-packages.md)) for the "pilot scope";
- plus the open items for that product in [remaining-developer-work](remaining-developer-work.md) for the "full 1.0 scope".

Each capability is counted under two separate measures:
- **Software:** implemented and tested in this repository, against synthetic data, simulators or mocks.
- **External validation:** proven with real equipment, real providers, real users or an independent party.

A capability that works only against a simulator counts as **not** implemented when the simulator stands in for the capability itself, such as live payments.

| Product | Pilot-scope capabilities (denominator) | Software | Full 1.0 scope adds | Software, full scope | External validation |
|---|---|---|---|---|---|
| **Core platform** | tenancy and RLS; roles, invitations, audit; OIDC sign-in; message outbox and e-mail adapter; jobs; entitlements; backup and restore; container image and CI; deployment validation; image publication (10) | **9 / 10** (90 %): image publication exists only as an inactive example | real IdP and e-mail provider configured (2) | 9 / 12 (75 %) | **0 / 12**: no owner environment, no real IdP, restore drill not yet run on the target host |
| **Energy** | portfolio and site views; KPI engine (hand-verified); alarms → work orders; inspections; documents with scanning; reports with sign-off; reporting consent; CSV import; Huawei connector (synthetic contract); Copilot (10) | **10 / 10** (100 % of the pilot scope) | live-verified Huawei; SolarEdge, Victron, Fronius live; Solis, Sungrow, Growatt, Sigenergy; SmartLogger/Modbus (5 groups) | 10 / 15 (67 %) | **0 / 15**: no real site connected; no engineer sign-off of reference yield |
| **Operations** (charging and fleet) | site and charger register; tariffs (incl. first tariff); session lifecycle with interruption; disputes and refunds; reconciliation; support cases; maintenance; fleet vehicles and CSV; readiness; organisation onboarding; CSMS connection; payment provider (12) | **10 / 12** (83 %): CSMS and payments are simulated | host revenue share; depot scheduler; telematics; resumed OCPP transactions (4) | 10 / 16 (63 %) | **0 / 16**: no real charger, payment or fleet customer |
| **Driver** | map; charger detail; start and stop; wallet; history and receipts; garage; notifications; privacy; native builds; real payments (10) | **8 / 10** (80 %): native builds not made; payments sandbox only | personal analytics and home charging; help content (2) | 8 / 12 (67 %) | **0 / 12**: no device tests, no beta users |
| **Transition** | jurisdiction onboarding; institutional invitations (OIDC); submissions with validation; four-eyes review and publication; MRV indicators (verified); NDC tracker; public-data profile; regional comparison (8) | **8 / 8** (100 % of the pilot scope) | fiscal years; system retirement; network-loss indicators; approved cross-product reporting (4) | 8 / 12 (67 %) | **0 / 12**: no institution has used it; methodology not approved |
| **Intelligence** | gateway budgets and reservations; emergency switch; metadata-only metering; Copilot API; Copilot UI; external provider adapter; evaluation set (7) | **6 / 7** (86 %): no evaluation set | per-model settlement and fallbacks; per-user limits; forecasting (3) | 6 / 10 (60 %) | **0 / 10**: no real provider call; no user evaluation |
| **Corporate website** | content pages with status labels; build and tests; publication build (3) | **3 / 3** | — | 3 / 3 | **0 / 3**: counsel review and publication pending |

**Reading across the table:**
- The software is close to complete **for controlled pilots**: 54 of 60 pilot-scope capabilities.
- The full 1.0 scope is about **two-thirds** done: 54 of 80.
- **External validation is zero everywhere.** That is the honest position before any staging environment, pilot or independent test. It can change only through the owner actions and pilots, not through more code in this repository.

## 4. Workstream results

| Workstream | Result |
|---|---|
| C.9.0.1 Audit and register | 26 findings recorded: 19 fixed with tests, 7 open with reasons ([register](c9-refinement-register.md)) |
| C.9.0.2 UI/UX at 9 widths | 93 screens × 9 widths = 837 visits, 0 findings (re-run on the final code); 21 screenshots; workflow walkthrough fixes |
| C.9.0.3 Energy | KPI-01, KPI-02, PORT-01 fixed; 23 hand-calculated reference and edge cases; multi-brand classification (none live-verified) |
| C.9.0.4 Operations | First tariff from the UI (C9-OPS-01); honest fleet-plan message (C9-OPS-02) |
| C.9.0.5 Driver | Swept at 9 widths, no findings; no code change needed; native work blocked (C9-DRV-01) |
| C.9.0.6 Transition | Revocation confirmation and inline errors (TRN-01) |
| C.9.0.7 Backend and load | Tier X: 1,000 energy sites, 1,000 chargers, 10,000 vehicles and drivers. Every hot query ≤ 5.7 ms; 10 and 100 sites and 100 chargers covered by tiers S and M (§5) |
| C.9.0.8 Unified administration | Platform console now covers AI budgets (remove), usage resolution and the UTC-month label, alongside approvals, incidents, jobs and messages |
| C.9.0.9 Security | AI-01 … AI-06; DEP-01 … DEP-03; disclosure and outbox suites unchanged and passing; penetration-test scope extended |
| C.9.0.10 Intelligence | Anthropic adapter (off, 13 mock-HTTP tests); Copilot UI; COP-01; roadmap updated (83, 85) |
| C.9.0.11 Cross-product integration | Cross-product reporting unchanged and still off by default (production refuses it); integration register unified (82 + code register) |
| C.9.0.12 Release candidate | `release/1.0`, PR #26, 1.0.0-rc.1, manifest, SBOM (CycloneDX, 535 components), licences (0 flagged), inactive image workflow, required checks, CODEOWNERS proposal |
| C.9.0.13 Deployment and API | Resolved-config validation, TLS enforcement, SMTP adapter, provider register, owner guide |
| C.9.0.14 Website | 11 static pages; no forms, scripts or trackers; `noindex` by default |
| C.9.0.15 Pilots | P1 … P7 with prerequisites, success measures and stop conditions |
| C.9.0.16 Commercial | Revenue categories R1–R8 kept separate; cost categories C1–C13; seven scenarios with no invented prices |
| C.9.0.17 QA | Full check, e2e, PostgreSQL suite and container smokes; three new browser regression tests |
| C.9.0.18 Documentation | Status page brought up to date; single owner action register; superseded documents marked |

**Effort balance** (approximate share of the phase's engineering work):

| Area | Share |
|---|---|
| Workflows and products (Energy, Operations, Transition, pilots) | about 25 % |
| UI/UX (sweep, walkthrough, Copilot UI, website) | about 20 % |
| Backend and security (gateway findings, TLS, validation) | about 20 % |
| Deployment (validator, CI, guide, image workflow) | about 15 % |
| AI adapter | about 10 % |
| Commercial and documentation | about 10 % |

AI did not dominate. The AI-gateway fixes are counted as security work.

## 5. Backend performance

- Tier X seeds 50 tenants with 1,000 energy sites, 1,000 chargers, 10,000 drivers, 10,000 vehicles, 100,000 sessions and payments, 672,000 intervals and 500,000 OCPP messages.
- All 15 hot queries run in 0.01–5.66 ms. The slowest is portfolio aggregation for one tenant over 7 days.
- Two new queries use sequential scans that are still about 1 ms (C9-PERF-01).
- These are single-query timings on a development container. HTTP throughput measurements are in [50 §2](../50-performance.md#2--http-measurements-same-container-postgresql-standard-seed). Measurements on the target host remain a staging task ([50 §3](../50-performance.md#3--scenarios-still-to-measure-on-target-infrastructure)).

## 6. Test results

| Suite | Result |
|---|---|
| `npm run check` | Core API: 790 passed, 8 skipped (PGlite). Shared: 143. Operations: 61. Driver: 53. Scripts: 49 (including 9 deployment-validator tests). API client: 10. Transition: 7. Website: 7. Energy: 6. Secret scan, typecheck and documentation checks pass |
| New C.9.0 tests | `c9-ai-gateway` (8), `c9-ai-anthropic` (13), `c9-smtp` (7), `c9-kpi-reference` (23), config TLS tests, `check-deploy` (9), website (7), Copilot e2e (2), website e2e, first-tariff, fleet-plan and revocation e2e (3) |
| QA sweep, 9 widths | 837 visits, 0 findings |
| CI on `release/1.0` | The six jobs. The final run's result is recorded in PR #26. At `7006ef0`, 5 of 6 passed and the licence check failed; that is fixed in the following commit |

## 7. Outstanding defects and external blockers

**Open defects** (register §2):

| ID | Severity | Status |
|---|---|---|
| C9-A11Y-01 | Medium | Blocked: manual review (OA-28) |
| C9-DRV-01 | Medium | Blocked: native builds; Expo v57 documentation and accounts |
| C9-DEP-04 | Medium | Blocked: image workflow activation (OA-24) |
| C9-PERF-01 | Low | Open: deferred until scale |
| C9-SEC-01 | Low | Open: Expo advisories |
| C9-AI-01 | Low | Open: no AI fallback |
| C9-MAIL-01 | Low | Open: SMTP ambiguity |

**External blockers:** each is an owner action in the [register](owner-action-register.md).
- merge, tag and protection (OA-01, OA-06, OA-07, OA-25);
- domain, hosting, database, storage, identity and e-mail (OA-09 … OA-14, OA-19);
- incident ownership (OA-27);
- pilot agreements and vendor access (OA-15, OA-20, OA-29);
- penetration test (OA-21);
- AI approvals (OA-16, OA-17, OA-31);
- prices (OA-18, OA-30);
- disclosure methodology (OA-22);
- repository visibility and licence (OA-03, OA-04).

## 8. Constraints honoured

- Product identities and visuals were preserved; there was no redesign and no restart of the architecture.
- No completed functionality was removed.
- Nothing was purchased, published, merged, tagged or made public.
- No paid AI call, real e-mail, live equipment, real payment or institutional data sharing.
- No prices, customers, partners or agreements were invented. Synthetic and mocked integrations are labelled as such everywhere.
- No assertion was weakened, and no security control was removed. One energy-services test now expects `simulated` instead of `calculated` for avoided emissions on simulated data. That makes it stricter: it is the KPI-01 fix.

## 9. Recommended next phase

**C.9.1: owner decisions and private staging.** Software work is no longer the bottleneck. In order:

1. **Owner:** review PR #26. Approve the merge (OA-01), branch protection and CODEOWNERS (OA-06, OA-25), and the tag (OA-07).
2. **Owner:** choose and buy the staging building blocks with the [owner's guide](../90-owner-domain-and-hosting-guide.md) (OA-09 … OA-14, OA-19), and name the incident owner (OA-27).
3. **Engineering** (about 8–12 engineer-days):
   - activate the image workflow (OA-24);
   - deploy staging from the image digest;
   - run staging acceptance S1–S12 and the restore drill on the managed database;
   - measure HTTP performance on the target host.
4. **In parallel:**
   - manual accessibility review (OA-28);
   - native Driver builds (C9-DRV-01);
   - payment provider selection.
5. **Then C.9A:** the live Energy pilot P1 (needs OA-15 and OA-20).
