# Phase C.9.1 report: release engineering, operational excellence, secure deployment and pilot enablement

**Branch:** `release/1.0` · **PR:** #26 (draft, → `main`) · **Baseline:** `e9a5723` · **Checkpoint:** [phase-c9.1-checkpoint.md](phase-c9.1-checkpoint.md)

**Bottom line.** Gate A (independent engineering) is complete. The release is **prepared but not approved** (Gate B).
Live staging is **blocked**: REAP has not given approval or accounts (Gate C). **Nothing has been merged, tagged,
published, deployed or bought, no e-mail has been sent, and no paid service has been connected.** Passing CI is
**not** a claim of production readiness. The hardened stack was rehearsed end to end on a developer machine. It has
not run in a cloud environment.

## 1. Deliverables and their classification

Classifications used:

* **Verified**: completed and verified;
* **Implemented**: implemented, not externally verified;
* **Rehearsed**: rehearsed locally;
* **Awaiting approval**: awaiting the owner's approval;
* **Awaiting credentials**;
* **Blocked**;
* **Deferred**.

| # | Deliverable | Classification | Evidence |
|---|---|---|---|
| 1 | Gate model and prioritised plan | **Verified** | [checkpoint](phase-c9.1-checkpoint.md) |
| 2 | Release workflow: pinned SHAs and digests, CI-check verification for the exact commit, tag validation (optional signatures), never overwrite, dry run by default | **Implemented** (inactive by design) | `deploy/publish-image-workflow.example.yml`; `scripts/release-checks.mjs` + tests; [79 §10](../79-release-manifest-and-consolidation.md) |
| 3 | Independent release dry run with image SBOM and scan | **Rehearsed**. It blocks on 9 OS findings, as intended | `scripts/release-dry-run.sh`; [79 §10](../79-release-manifest-and-consolidation.md) |
| 4 | Vulnerability handling with no silent waivers; proposed exceptions with owner and expiry | **Awaiting approval** (OA-32) | [proposal](../security/c9.1-vulnerability-exception-proposal.md); empty `deploy/trivyignore.yaml` |
| 5 | Exact merge and release sequence | **Awaiting approval** (OA-01, OA-07, OA-24) | [79 §10](../79-release-manifest-and-consolidation.md) |
| 6 | Deployment security overrides pinned (scanner, auth, rehearsal, storage, entitlements, ports, proxy trust) | **Verified** (tests + CI) | `config.ts`, `check-deploy.mjs`, `config.test.ts`, `check-deploy.test.mjs` |
| 7 | Managed PostgreSQL TLS proven by negative tests; role privileges | **Verified** in CI (throwaway CA) · **Awaiting credentials** for the real provider | `scripts/db-tls-assurance.mjs` |
| 8 | Hardened container topology; staging runs only a digest; local-build path | **Rehearsed** | `compose.staging*.yml`; [rehearsal](c9.1-deployment-rehearsal.md) §1 |
| 9 | Infrastructure package, official pricing, measured 4/8 sizing, four budget scenarios | **Implemented** (prices to confirm at purchase) | [93](../93-infrastructure-schedule-and-budget.md) |
| 10 | Website refinement, domain structure, static deploy package (`noindex`, no enquiries) | **Implemented**. Not deployed; publication needs OA-26 | `apps/website` (privacy page, Caddyfile headers), [81](../81-domains-dns-and-website.md) |
| 11 | Identity provider recommendation, configuration, first-administrator onboarding | **Awaiting credentials** (OA-13) | [94](../94-identity-and-email-activation.md) §1–4 |
| 12 | SMTP ambiguity evaluation; HTTP adapter decision | **Deferred** (justified only with an idempotent provider; OA-19) | [94 §5](../94-identity-and-email-activation.md) |
| 13 | Ecosystem refinement (Energy journey, console reactivation, website, accessibility) | **Verified** | `c91-energy-journey`, `c91-platform-accounts`, e2e `c91-*` |
| 14 | Keyboard journeys and manual accessibility package | Automated: **Verified** · Manual review: **Awaiting approval** (OA-28) | [package](c9.1-accessibility-test-package.md); A11Y-C91-01 fixed |
| 15 | Synthetic load test (median, p95, errors, CPU, memory, DB connections, queue), development distinguished from cloud | **Rehearsed** (local only) | [rehearsal §4](c9.1-deployment-rehearsal.md) |
| 16 | Review of the 7 open C.9.0 findings | **Verified** | [defect register](consolidated-defect-register.md) (C.9.1 section) |
| 17 | Integration activation framework (states and per-provider definitions) | **Implemented** | [95](../95-integration-activation-register.md) |
| 18 | AI assurance (call ordering, fail-closed cost, free-text rule, circuit breaker) | **Verified** (mock HTTP; no billable call) | `c91-ai-assurance.test.ts`; [84 §3](../84-ai-governance.md) |
| 19 | Rehearsal and recovery: install, migrate, bootstrap, auth, onboarding, health, isolation, jobs, upload scanning, backup, restore, restart, upgrade, rollback | **Rehearsed** (one defect found and fixed: RB-01) | [rehearsal](c9.1-deployment-rehearsal.md) |
| 20 | Live staging | **Blocked** (Gate C: approval and accounts) | Owner execution guide §6 below |

## 2. Changes (commits on `release/1.0`)

| Commit | Content |
|---|---|
| `f8b506c` | AI gateway: preflight before any provider call, fail-closed token count, 5xx/529 as unknown, overrun circuit breaker, free-text rule |
| `94223bd` | Deployment security (DEP-04, DEP-05), verified database TLS, release workflow with CI gate and dry run, `check-deploy` checks |
| `0490418` | Energy: new-customer journey to the first acknowledged report; clear no-access state (C91-ENG-02) |
| `4ffe3c3` | Platform console accounts panel: suspend and reactivate with a reason (C91-OPS-01) |
| `6b6d5d2` | Image build fails on an unpatched OS (REL-C91-01); reproducible lockfile SBOM; CI image report |
| `664c43a` | Deployment rehearsal; readiness with a newer schema (RB-01); website privacy page and headers; CI-04 |
| *(final commit)* | Keyboard journeys and A11Y-C91-01; infrastructure, identity and e-mail, and activation documents; registers |

No migration was added or edited. One endpoint was added, `POST /v1/platform/users/:id/reactivate` (platform scope). It has an OpenAPI entry and negative tests: an organisation administrator (not platform staff) gets 403, and an unknown user gets 404.

## 3. Verification

* `npm run check` (secrets scan, types, unit and API tests on PGlite, documentation checks) passed before each commit.
* **Local PostgreSQL 16 with TLS:** the production profile smoke passed, and `db-tls-assurance.mjs` passed: missing CA, untrusted CA and wrong host name are all refused, and the roles do not bypass RLS.
* **Browser:** `c91-keyboard-journeys`, `c91-energy-access`, `c91-console-accounts`, and the existing Energy, keyboard and visual suites passed (Chromium).
* **Rehearsal:** the container smoke passed 15/15. `rehearsal-checks.mjs` passed on the new image, on the rollback image, and after a full restart. Backup and restore matched exactly.
* **CI:** see §7 for the final run. Run 48291625224 (`6b6d5d2`) failed one job, *API tests on PostgreSQL 16*, because the production profile smoke had no S3 credentials (CI-04). It was fixed in `664c43a` and is not hidden.

## 4. Measured capacity (local, not cloud)

The capacity probe reached **620 req/s with 0 errors** (p50 19–55 ms, p95 33–79 ms). Peak usage was API about 1.2 cores and 72 MiB, PostgreSQL about 1.6 cores and 107 MiB, 13 database connections, and the queue was empty.

The whole application stack takes about 1.3 GiB at steady state, about 1 GiB of it ClamAV. A **4 vCPU / 8 GB** VM is therefore sufficient for closed beta and the first pilots. Re-measure on the real VM.

With the rate limits on, 99% of the flood was refused with 429, which is the intended protection.

## 5. Open risks (summary)

* **SEC-C91-01:** 9 unfixed OS findings block publication until OA-32 is decided.
* **C91-DEP-06:** forged forwarding headers are possible on a shared Dokploy network; use a dedicated host (OA-33).
* **C91-DB-01:** role separation on the chosen managed PostgreSQL plan still needs confirming.
* **REL-C91-02:** Driver dependencies are in the runtime image.
* **Previously known:** no manual accessibility review (OA-28); no native Driver builds; Expo moderate advisories; no penetration test (OA-21).

## 6. Owner execution guide (what REAP does next, in order)

1. **Read** this report, the [checkpoint](phase-c9.1-checkpoint.md) and the [prioritised owner register](owner-action-register.md#what-is-still-to-decide-in-order-of-importance).
2. **Gate B:** follow [79 §10](../79-release-manifest-and-consolidation.md) exactly: OA-32, then OA-01, then OA-06 and OA-25, then OA-07, then OA-24 (dry run, then publish), then OA-02. Each step is a separate, explicit approval.
3. **Gate C accounts:** open them in REAP's name, using [93](../93-infrastructure-schedule-and-budget.md) for the bill of materials and budget scenario 2. Choose a **dedicated** VM for Dokploy, managed PostgreSQL 16 (run `deploy/managed-db-setup.sql`), a private versioned bucket, the identity provider ([94](../94-identity-and-email-activation.md)) and Cloudflare DNS. Enter secrets only in the hosting secret store, never in GitHub or documents.
4. **Deploy staging** with [78](../78-staging-setup-guide.md) and [80](../80-dokploy-staging-package.md), using the published digest only.
5. **Staging acceptance:** run `scripts/verify-env.mjs`, `scripts/db-tls-assurance.mjs`, the container smoke and `scripts/rehearsal-checks.mjs` against staging. Then run a backup and restore drill and a rollback (previous digest), re-measure capacity, and bootstrap the first administrator ([94 §4](../94-identity-and-email-activation.md)).
6. **E-mail and integrations** follow [95](../95-integration-activation-register.md). One approved test invitation comes first (OA-34).

## 7. Pilots

| Pilot | Software state | What blocks it |
|---|---|---|
| **C.9A: live Energy pilot** (Huawei, read-only) | Journey from new customer to first acknowledged report tested; connector at *synthetic contract tested* | Staging (Gate C), counsel (OA-15), pilot clients and northbound access (OA-20), the parallel validation in [56 §4](../56-huawei-pilot-plan.md), manual accessibility review (OA-28). REAP's planned Conference 200 kW AC / 223.2 kWp DC facility is a **future** reference project and not an operating data source |
| **C.10: AI pilot** | Gateway assured; external provider off | OA-16, OA-17, OA-31 (the illustrative USD 25–50/month allowance is not approval) |
| **C.11: owner acceptance** | [owner acceptance testing](owner-acceptance-testing.md) and the accessibility package | Staging |
| **Phase D: institutional and regional** | Transition, cross-product reporting (off by default) | Disclosure methodology (OA-22), agreements, regional site validation (C91-REG-01) |

## 8. Final state

* **Branch / commit:** `release/1.0` at the final C.9.1 commit (reported in the PR body).
* **PR:** #26 (draft).
* **CI:** reported in the PR body and the final summary once the run on the final commit has finished.
