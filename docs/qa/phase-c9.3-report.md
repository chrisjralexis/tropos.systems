# Phase C.9.3 report: private cloud deployment, operational reliability, ecosystem refinement and owner acceptance

**Branch:** `release/1.0` · **PR:** #26 (draft, → `main`) · **Baseline:** `26c31bd` · **Checkpoint:** [phase-c9.3-checkpoint.md](phase-c9.3-checkpoint.md)

**Bottom line.**

* **The independent engineering work of C.9.3 is complete.**
* The last release blocker (A14) is resolved without an exception: the CI-built image scans with **0** findings.
* The release workflow no longer risks exposing the proprietary image.
* The API runs as **two replicas** behind a private health-checking balancer, with zero-error rolling restarts (rehearsed).
* The C.9.2 restart 401s were traced to their cause and fixed.
* Readiness now verifies migration integrity.
* Christopher can test the whole ecosystem from a fresh clone with `npm ci && npm run demo`. It is isolated from any real credentials.

**What has *not* happened:**

* **No cloud deployment.** Gate C needs REAP's accounts and approval.
* No merge, tag or publication (Gate B).
* No spending, live integration, e-mail or external AI.

Engineering completion is **not** staging acceptance. Staging is accepted only when REAP signs the acceptance record after a real deployment (OA-37).

## 1. Deliverables and their classification

Classifications:

* **Verified**: tests and/or CI;
* **Implemented**: not externally verified;
* **Rehearsed**: locally;
* **Awaiting approval**;
* **Awaiting credentials**;
* **Blocked**;
* **Deferred**.

| # | Deliverable | Classification | Evidence |
|---|---|---|---|
| 1 | Report and checkpoint | — | this document; [checkpoint](phase-c9.3-checkpoint.md) |
| 2 | Runtime vulnerability evidence (A14) and other-container assessment | **Verified** (CI scan: 0) | [evidence §1–3](c9.3-runtime-and-release-evidence.md) |
| 3 | Approval-ready release-publication package | **Implemented** (workflow inactive) · **Awaiting approval** | [79 §12–13](../79-release-manifest-and-consolidation.md#13-c93-changes-to-the-release-process) |
| 4 | Private artifact and registry assurance (REL-C93-01) | **Implemented**; **awaiting** OA-03, OA-40 | [evidence §4](c9.3-runtime-and-release-evidence.md#4-release-publication-and-intellectual-property-protection-c932) |
| 5 | Two-replica deployment configuration | **Verified** (`check-deploy`, resolved configurations in CI) and **Rehearsed** | `deploy/compose.staging.yml`; `scripts/rolling-restart.sh` |
| 6 | Rolling restart and authentication-continuity evidence | **Rehearsed** and **Verified** (tests) | [redundancy and auth evidence](c9.3-redundancy-and-auth-evidence.md) |
| 7 | Schema compatibility matrix | **Implemented**; readiness integrity **Verified** | [matrix](c9.3-schema-compatibility-matrix.md) |
| 8 | Cloud deployment configuration | **Implemented**; **Awaiting credentials** | [C.9.3 plan](c9.3-deployment-execution-plan.md) (incl. §5); `deploy/staging.env.example` |
| 9 | Owner browser-testing guide | **Verified** (fresh-clone launch) | [guide](c9.3-owner-browser-testing-guide.md) |
| 10 | Updated Experience Centre | **Verified** (demo smoke: 63 links) | `apps/operations/public/start.html`; [screenshots](../screenshots/c93/) |
| 11 | Product-by-product refinement report | — | [report](c9.3-product-refinement-report.md) |
| 12 | Driver native-build preparation | **Verified** (validator) · **Awaiting credentials** (OA-35) · no device tests | [product report §C](c9.3-product-refinement-report.md#c-tropos-driver-targeted) |
| 13 | Website acceptance and publication checklist | **Implemented** · **Awaiting approval** (OA-26) | [checklist](c9.3-website-publication-checklist.md) |
| 14 | External API activation register update | **Implemented** | [95 §4–5](../95-integration-activation-register.md#4-c93-services-for-first-private-staging-exact-requirements) |
| 15 | Staging acceptance and recovery evidence | **Rehearsed** (local: rehearsal checks, rolling, kill, readiness integrity). Cloud: **Blocked** (accounts) | [evidence](c9.3-redundancy-and-auth-evidence.md); C.9.2 DR evidence still applies |
| 16 | Infrastructure and commercial cost model | **Implemented** (official prices from 9 Dec 2026; scenarios as cost categories) | [93 §7–9](../93-infrastructure-schedule-and-budget.md#7-c93-revalidation-two-api-replicas-patched-runtime) |
| 17 | Prioritised owner action register | **Implemented** | [owner actions](owner-action-register.md#what-is-still-to-decide-in-order-of-importance) |
| 18 | Readiness and remaining-work estimates | **Implemented** | §5; [remaining work](remaining-developer-work.md) |
| 19 | Parallel product-development roadmap | **Implemented** | [89](../89-roadmap-c9-to-e.md#c93-update-parallel-product-pathways) |
| 20 | C.9A live Energy pilot execution plan | **Implemented** | [C.9A plan](c9a-live-energy-pilot-plan.md) |

## 2. Changes (commits on `release/1.0`)

| Commit | Content |
|---|---|
| `5f5ad25`, `714e694` | A14: Debian security overlay stage (`deploy/os-patch.sh`), `verify-image --release`; REL-C92-04 fix; `SHUTDOWN_DELAY_MS`; ClamAV pinned; third-party image digests enforced |
| `e95d195` | Two API replicas, HAProxy, rolling-restart script, `DB_POOL_MAX` 6, replica edge-mode check |
| `aad46a8` | Readiness: every shipped migration and its checksum |
| `e6dfd37` | Demo environment isolation; owner guide and checklist; Experience Centre testing box; stale branch instructions corrected |
| `6dc0f3e` | Driver charging summary (`GET /v1/me/charging/summary` and the analytics screen) |
| `b9575b7` | AI in-flight revocation of the requester's own access |
| `981db8a` | Release workflow: no image archive in artifact storage; package-privacy checks |
| *(final commits)* | Documentation, registers, plans |

**Migrations:** none added (0001–0053).

**Endpoints:** one added, `GET /v1/me/charging/summary`. It is the caller's own data only. It has an OpenAPI entry, and tests show another user and an operator cannot see the caller's sessions, plus the 401 and 400 cases.

## 3. Release security (C.9.3.1–2)

* **Upstream:** every distroless Node.js 22 Debian 13 tag, and the official Debian images, still carried glibc deb13u5. Debian has deb13u6.
* **Fix:** a pinned Debian 13 stage resolves security updates for the base's own packages through apt (signature-verified, `--error-on=any`) and overlays only the newer packages. It adds nothing.
* **CI result:** glibc `2.41-12+deb13u6`; Trivy: Debian 13.8 **0**, every npm target **0**.
* `deploy/trivyignore.yaml` stays empty.
* **Other containers:** reported separately: ClamAV 7, Traefik 38, postgres:16 rehearsal only, HAProxy 0.
* **IP protection:** the public repository plus image-archive artifacts was a latent exposure. It is fixed, and the repository's visibility is now the owner's top no-cost action (OA-03).

## 4. Reliability and authentication (C.9.3.3–5)

* **Planned rolling restarts:** 0 errors in 44,959 mixed requests across two full rolls.
* **Unplanned SIGKILL:** only the 6 in-flight requests failed.
* **No duplicate writes:** 3,119 uploads produced 3,119 documents.
* **REL-C92-04:** the 401s were genuine "account disabled" answers caused by an over-broad start-up lock on rehearsal accounts. It is fixed and tested; no token rule was weakened.
* **Readiness:** a database failure during authentication is a 5xx, never a 401. Readiness also refuses gaps and edited migrations.

Details: [evidence](c9.3-redundancy-and-auth-evidence.md), [matrix](c9.3-schema-compatibility-matrix.md).

## 5. Readiness matrix (end of C.9.3)

| Area | Software | Rehearsed locally | In a cloud environment | Blocking item |
|---|---|---|---|---|
| Release image | **Ready** (0 findings in CI) | Yes | No | OA-24, OA-40 |
| Release process | Ready (inactive) | Gate run against real CI data | No | OA-25 → OA-06 → review → OA-01 → OA-07 → OA-24 |
| Staging deployment (two replicas) | Ready | Yes (rolling and kill drills) | No | Gate C accounts, OA-39 |
| Recovery | Ready | Yes (C.9.2 DR; readiness integrity) | No | C.9.3 plan steps 11–12 |
| Owner browser testing | **Ready** | Fresh-clone verified | n/a | OA-38 (owner's own test) |
| Energy pilot | Ready | Synthetic | No | C.9.3 acceptance; OA-15, OA-20 |
| Operations (charging) | Simulated | Simulator | No | D.1 prerequisites, OA-36 |
| Driver | Web tested; measured analytics; native configuration validated | Web | No device tests | OA-35 |
| Transition | Ready for a synthetic pilot; fiscal year and retirement designed | Synthetic | No | OA-22, DEC-C92-02 |
| Intelligence | Gateway hardened; provider off | Mock | No | OA-16, OA-17, OA-31 |
| Website | Ready, unpublished | Preview | No | OA-26 (with OA-09, OA-15) |
| Production | — | — | — | All of the above, plus OA-21 |

**Remaining engineering** ([register](remaining-developer-work.md)):

* staging execution: 8.5–14.5 engineer-days;
* C.9A: 6–10;
* small items: A17 0.5, A18 0.25;
* product completion as listed (B items).

## 6. Blockers and next actions

1. **Now, at no cost:**
   * OA-38: Christopher runs the owner checklist in the browser.
   * OA-03: make the repository private.
2. **Gate B:** OA-25 → OA-06 (with a tag ruleset) → review → OA-01 → OA-07 → OA-24 (with OA-40).
3. **Gate C:** accounts (OA-09 to OA-14, OA-33, OA-39, OA-27). Then execute the [C.9.3 plan](c9.3-deployment-execution-plan.md) and sign the acceptance (OA-37).
4. **In parallel:**
   * OA-35 Driver build inputs;
   * OA-36 host revenue-share decision;
   * OA-15 counsel;
   * payment provider selection.

## 7. Where everything is

* **Evidence:**
  * [runtime and release](c9.3-runtime-and-release-evidence.md);
  * [redundancy and authentication](c9.3-redundancy-and-auth-evidence.md);
  * [compatibility matrix](c9.3-schema-compatibility-matrix.md).
* **Owner:**
  * [browser-testing guide](c9.3-owner-browser-testing-guide.md);
  * [acceptance checklist](c9.3-owner-acceptance-checklist.md);
  * [owner actions](owner-action-register.md).
* **Plans:**
  * [C.9.3 deployment](c9.3-deployment-execution-plan.md);
  * [C.9A pilot](c9a-live-energy-pilot-plan.md);
  * [roadmap](../89-roadmap-c9-to-e.md);
  * [costs](../93-infrastructure-schedule-and-budget.md).
* **Product:**
  * [refinement report](c9.3-product-refinement-report.md);
  * [website checklist](c9.3-website-publication-checklist.md);
  * [integrations](../95-integration-activation-register.md).
* **Registers:**
  * [defects](consolidated-defect-register.md#c93-defects-and-findings-deployment-readiness-reliability-owner-testing);
  * [remaining work](remaining-developer-work.md);
  * [current status](../00-current-status.md).

## 8. Final verification

**Local `npm run check` (final tree):** exit 0. Core API 845 passed and 8 skipped; shared 143; scripts 72; Driver 59; API client 10; the Operations, Energy, Transition and website suites all passed with 0 failures. The Driver e2e file was rerun locally against a freshly built live export: 12/12 passed.

**Intermediate CI failures, recorded honestly.** CI run 48411500856 (the documentation commit `a71f91c`) failed three jobs. Both were caused by this phase's own changes, and neither was a product defect:

- **Browser e2e (DRV-02).** The live-build analytics test used a substring match for "NOT AVAILABLE IN THE BETA". The new deferral text also contains those words, so the match became ambiguous (a strict-mode violation). It also asserted that no MEASURED tag appears on the screen. That is now wrong, because the server-computed charging summary is measured data.
  - The match is now exact.
  - The test now allows exactly one MEASURED tag, and only inside the "Your charging · last 12 months" panel.
  - Everything else must still be SAMPLE, and there are still no ESTIMATED tags.
  - The assertion is narrower in scope but not weaker.
- **Both Docker smoke jobs.** The readiness waits in CI polled replica A directly on port 4000. The smoke test then signed in through Operations, which goes through `api-lb`, before HAProxy had marked any replica UP (`rise 2`, `inter 1s`). The sign-in, cookie-refresh and console checks failed. The worker check failed after them because it needs the access token from that sign-in: its health calls returned 401 without one. The same code had passed on `981db8a`, so this was a timing race.
  - Every wait now also requires `http://127.0.0.1:4010/readyz` through the load balancer.
  - This covers `ci.yml` (both jobs), `scripts/dr-rehearsal.sh` and `deploy/publish-image-workflow.example.yml`.

**CI for the fix commit:** the run and its per-job results are recorded in the PR #26 description, because a commit cannot cite its own CI run.

**Not done in this phase:** no cloud deployment and no cloud acceptance; no physical-device testing; no publication of images, tags or artifacts; no merge.
