# Development progress (continuity record)

**Read first:** `development-programme.md` (the brief), then this file, `consolidated-defect-register.md` and `remaining-developer-work.md`.

## Current position

| | |
|---|---|
| Branch | `release/1.0` (draft consolidation PR #26 → `main`), version 1.0.0-rc.1 |
| Based on | `71a0f07` (C.8 head, PR #25) |
| Last completed | **C.9.3 (engineering)**: see `phase-c9.3-report.md` and `phase-c9.3-checkpoint.md` (C.9.2: `phase-c9.2-report.md`) |
| Authoritative current status | [`docs/00-current-status.md`](../00-current-status.md) |
| Next action | Owner: OA-38 (browser acceptance) and OA-03 (make the repository private), then Gate B in the [79 §12–13](../79-release-manifest-and-consolidation.md#13-c93-changes-to-the-release-process) order, then Gate C accounts and the [C.9.3 deployment plan](c9.3-deployment-execution-plan.md). See the [owner register](owner-action-register.md#what-is-still-to-decide-in-order-of-importance) |

## Checkpoint C.9.3 (9 December 2026)

| Step | Result | Commit |
|---|---|---|
| Baseline | C.9.2 head `26c31bd` verified (CI run 48359967555, 6/6) | — |
| A14 and REL-C92-04 | Patch stage (CI: glibc deb13u6, 0 findings); start-up lock fixed | `5f5ad25`, `714e694` |
| A15 | Two replicas, HAProxy, rolling restart (rehearsed) | `e95d195` |
| Readiness integrity | Every migration and its checksum | `aad46a8` |
| Owner testing | Demo isolation, guide, checklist, fresh-clone verification | `e6dfd37` |
| Driver and AI | Charging summary; requester access revocation | `6dc0f3e`, `b9575b7` |
| REL-C93-01 | Release workflow without artifact exposure | `981db8a` |
| Docs and registers | Report, evidence, plans, registers | final C.9.3 commits |

## Checkpoint C.9.2 (9 December 2026)

| Step | Result | Commit |
|---|---|---|
| Baseline | C.9.1 head `7889433` verified (CI run 48299993588, 6/6 jobs) | — |
| C.9.2.1/.2 Image and supply chain | Distroless runtime, `verify-image`, check-identity gate, exceptions and SBOM checks, promotion workflow | `5acc9ed` |
| C.9.2.3/.4 Deployment and DR | CA secret, edge-mode validation, 0053 `schema_compat`, DR and rollback rehearsals | `791e01d` |
| C.9.2.5–.8 Product, website, AI, performance | Website redesign; ADM-C92-01/02; REL-C92-03 drain; AI-C92-01/02; mixed load | `a86d10a` |
| C.9.2.5/.7/.9 and deliverables | AI-C92-03; Driver native validation; report, evidence, plans, registers | final C.9.2 commit |

## Checkpoint C.9.1 (9 December 2026)

| Step | Result | Commit |
|---|---|---|
| Baseline | C.9.0 head `e9a5723` verified (CI run 48249626695, 6/6 jobs) | — |
| C.9.1.10 AI assurance | AI-07, AI-08 fixed; free-text rule | `f8b506c` |
| C.9.1.2/.3 Release and deployment security | DEP-04, DEP-05; pinned workflow, CI gate, dry run; DB TLS negative tests | `94223bd`, `6b6d5d2` |
| C.9.1.7 Refinement | Energy journey (C91-ENG-02); console reactivation (C91-OPS-01) | `0490418`, `4ffe3c3` |
| C.9.1.11 Rehearsal | Full local rehearsal; RB-01 fixed; CI-04 fixed | `664c43a` |
| C.9.1.8 Accessibility and docs | Keyboard journeys, A11Y-C91-01; documents 93–95; registers; report | final C.9.1 commit |

## Checkpoint C.9.0 (9 December 2026)

| Step | Result | Commit |
|---|---|---|
| Baseline | C.8 head `71a0f07` verified (CI run 48209151940, 6/6 jobs); `release/1.0` created; draft PR #26 to `main` | — |
| C.9.0.9A | AI gateway findings AI-01 … AI-06 reproduced and fixed | `2419241` |
| C.9.0.9B | Resolved-deployment validation; rehearsal guard; database TLS required (DEP-01 … DEP-03) | `d198b8b` |
| C.9.0.3/.4/.6/.10C | KPI provenance and reference cases; Copilot UI; first tariff; honest messages | `306335b` |
| C.9.0.10A/.13 | Anthropic and SMTP adapters (off, mock-tested) | `26ca707` |
| C.9.0.14 | Corporate website (static, unpublished) | `0cf6dd7` |
| CI follow-up | TLS in the CI production smoke; validator without dependencies | `7006ef0` |
| C.9.0.7/.12/.18 | Performance tier X; image workflow; RC version; licence fix; regression tests; deliverable documents | final commits |


## Checkpoint C.7 (7 December 2026)

| Microphase | Outcome |
|---|---|
| C.7.0 | Baseline verified (`ff438bf`, CI 47819191611 green); checkpoint created |
| C.7.1 | Disclosure remediation: C7-01 revision control (frozen default, assessed mode), C7-05 consent revalidation, C7-06 metadata and linked indicators |
| C.7.2 | Institutional onboarding with an IdP (C7-02/03/04) and server-side OIDC for all web apps (C7-07); mock OIDC browser journey in CI |
| C.7.3 | Transactional messages: outbox, encrypted secrets, templates, retries, rate limits, admin view; provider off |
| C.7.4 | Energy-only reporting consent screen |
| C.7.5 | Identity and journey review: organisation invitation screen (C7-08), deep-link return (C7-09), accessibility fix (C7-10) |
| C.7.6–C.7.7 | Staging setup guide; pilot readiness matrix and integration acceptance packages |
| C.7.8 | Full regression verification; report; PR |

## Checkpoint C.9.4 (10 December 2026)

* Commits `8b310ee` … (see the [C.9.4 report](phase-c9.4-report.md)); migrations 0054–0058; conventional commit messages without tool attribution.
* Built: Driver provenance and home log; fleet advisory plans; Energy commissioning; Transition fiscal years and lifecycle; idempotent uploads; unit-aware AI claim check; OS-patch provenance; HAProxy-aware rolling restart; governance package.
* Resume: [checkpoint](phase-c9.4-checkpoint.md).

## Checkpoint C.6 (7 December 2026)

| Microphase | Outcome | Commit |
|---|---|---|
| C.6.0 | Cross-product reporting defects A (distinct contributors), B (restricted sites) and C (differencing) reproduced and fixed; release ledger; consent expiry; locking for submission against revocation; PostgreSQL race tests | `b2a3b7b` |
| C.6.1 | Operations: support case panel (assign, stale-update 409, history, resolve), failed-jobs panel, charger maintenance (alarm → work order → close), interruption wording | `181c888` |
| C.6.2 | Transition institutional invitations (single use, expiry, revocation, separation of duties, Transition-only accounts) | `7fe4ad4` |
| C.6.3 | Reporting interfaces: Operations "Reporting to institutions"; Transition "Commercial contributions" | `834790d` |
| C.6.4 | Three commercial pilot pathways tested end to end; "Getting started" checklist; pilot pathways document | `6caec10` |
| C.6.5 | QA, dependency review, documentation consolidation, report | final commits |

## Checkpoint C.5 (7 December 2026)

| Microphase | Outcome | Commit |
|---|---|---|
| C.5.0–C.5.1 | Baseline; Energy accessibility A11Y-768-01/02 fixed | `e32585f` |
| C.5.2 | Transition onboarding API and UI (ONB-01) | `99f8b57` |
| C.5.3 | Docker container smoke with Transition enabled (CI) | `cee4d1a` |
| C.5.4 | Workflow journeys A–D; JRN-A-01, JRN-B-01, JRN-C-01, JRN-D-01 fixed | `decb0f2` |
| C.5.5 | Cross-product reporting slice (later corrected in C.6.0) | `a9a2ac0` |
| C.5.6–C.5.7 | Polish, QA, report (`phase-c5-report.md`), PR #22 | `1371883` … `7678b33` |

## Checkpoint C.4 (6–7 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| C.4.0 | CI-292 fragile assertion replaced by a structural detector. C4-PD-01 (restricted values in admin diagnostics) reproduced and fixed | `946d778` |
| C.4.1 | MRV-01, MRV-02 and MRV-03 reproduced and fixed | `17f6079` |
| C.4.2 | Methodology verification matrix (13 hand-calculated cases; mutation-checked); NDC baseline caveat | `a83ec25` |
| C.4.3 | Institutional journey and negative tests; GOV-01 (64 KB limit) reproduced and fixed; onboarding checklist | `5f4081f` |
| C.4.4 | Restricted public data checked for every product's users and routes; licensing review (no status changed; licence pages unreachable) | `1a04074` |
| C.4.5 | A11Y-768-03 and UX-C4-01 fixed; Transition sweep 0 findings at 8 widths and 5 roles | `c1d1295` |
| C.4.6 | SAFE-01/02 reproduced on PostgreSQL and fixed; `email_verified` fails closed; Transition staging profile and smoke | `c35a28b` |

**Checks at `c35a28b`:**
- `npm run check`: Core 603 + 2 skipped, shared 120, api-client 9, Driver 53.
- PostgreSQL 16: 604 + 1 skipped.
- Staging smoke (including Transition): pass.
- Backup → restore → verify: pass.
- Runners: C.1 55/0/1 and C.2 137/0/1.
- `npm audit`: 3 moderate (Expo toolchain, carried).

- Full browser suite (Chromium): 180 passed, 4 skipped, 0 failed.

CI results are recorded in the PR and in the report.

## Checkpoint C.3 (6 December 2026)

| Microphase | Result | Commit |
|---|---|---|
| C.3A | CI fixes (DRV-01, Docker, e2e); FLT-01/02/03; **INV-01 and INV-02 (High, security)** reproduced and fixed | `f64a352` |
| C.3B–E | Charging eligibility tests; DRV-02 analytics provenance; A11Y-C3-01/02; sweep extended to 17 Driver screens at 5 widths; inventory, native readiness and report | next commit |

**Exact results:**
- `npm run check`: Core 583 + 2 skipped, shared 99, api-client 9, Driver 53.
- PostgreSQL: 581 + 1 skipped (full suite), plus C.3 files 21/21.
- Browser: 178 passed, 4 skipped.
- Driver sweep at 320–768: 0 findings.
- Runners: C.1 55/0/1 and C.2 137/0/1.

Details are in the report, section 8.

## How to resume

1. `git fetch origin feature/tropos-c6-correctness && git checkout feature/tropos-c6-correctness && npm ci`.
2. Start PostgreSQL for RLS runs, if available. In the cloud sessions:
   ```
   # only if it is NOT running (removing the pid file of a running server shuts it down):
   rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
   su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -o '-p 55432 -k /tmp' -w start"
   ```
   Test URL: `postgres://tropos_owner:devpass@127.0.0.1:55432/tropos_test`.
3. Baseline: `npm run check`; both runners (exit 0 expected now); `CI=1 npx playwright test` after `npm run e2e:prepare`.
4. Continue from `phase-c6-report.md` §11 (recommended next phase), and update this file at each checkpoint.
