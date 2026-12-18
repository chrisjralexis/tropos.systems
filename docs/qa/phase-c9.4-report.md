# Phase C.9.4 report: product excellence, platform maturity, repository governance

**Branch:** `release/1.0` · **Version:** 1.0.0-rc.1 · **Baseline:** `ae7fc90` (CI run 48417418563, 6/6) ·
**Migrations:** 0001–0058 (five new, all additive with `schema_compat` rows) · **Draft PR:** #26.

**Not done in this phase, by design or by rule:**
- no cloud deployment;
- no merge into `main`, no tag, no publication;
- no history rewrite or force-push;
- no visibility change;
- no live equipment, payments, e-mail or AI;
- no device testing.

Engineering completion here is **not** a claim of cloud or commercial readiness (§6).

## 1. What was built

| Area | Delivered (code + tests) | Evidence |
|---|---|---|
| Driver | Charging-summary provenance fix (missing readings and prices never zero; SIMULATED tag; refunds separate; partial month); manual home-charging log; sign-out privacy fix | [improvement register §1](c9.4-product-improvement-register.md#1-tropos-driver) |
| Operations | Persisted, versioned advisory fleet plans (B21) with decisions, audit and RLS; no charger control | [§2](c9.4-product-improvement-register.md#2-tropos-operations) |
| Energy | Commissioning checklist and two-person operational acceptance; replaced devices labelled; idempotent uploads in the UI | [§3](c9.4-product-improvement-register.md#3-tropos-energy) |
| Transition | Versioned fiscal-year conventions (publisher-recorded, calendar default); derived fiscal-year views; system commissioning and retirement with history kept; period-aware national boundaries | [§4](c9.4-product-improvement-register.md#4-tropos-transition) |
| Core | Idempotent document uploads (CORE-C93-01) | [§5](c9.4-product-improvement-register.md#5-tropos-core-and-administration) |
| Intelligence (≈5%) | Unit-aware claim check and a 16-case evaluation set | [§6](c9.4-product-improvement-register.md#6-intelligence-supporting-about-5-of-the-phase) |
| Release security | OS-patch provenance manifest (.deb hashes, Release date), md5 and dependency checks, release-mode verification in CI; HAProxy-aware rolling restart; fresh third-party scans; Alpine rehearsal database | [security and infrastructure](c9.4-security-and-infrastructure.md) |
| Governance | Attribution inventory; attribution switched off for future commits and PRs; `CONTRIBUTING.md`; 51 generic tool references replaced; release-history options with a disposable squash demonstration (identical tree); owner decision OA-41 | [repository governance](c9.4-repository-governance.md) |
| Owner testing | Experience Centre "New in this build"; persona acceptance package; six screenshots | [acceptance package](c9.4-owner-acceptance-package.md), [`screenshots/c94`](../screenshots/c94/) |
| Website | Four capability lines updated to match the release (no redesign, still unpublished) | `apps/website/src/content.mjs` |

## 2. Defects found and fixed during the phase

| Id | Severity | Finding | Fix |
|---|---|---|---|
| DRV-C94-01 | High (data honesty) | Charging summary coalesced missing meter readings and prices to zero | `8b310ee` |
| DRV-C94-02 | High (data honesty) | Sandbox sessions tagged MEASURED | `8b310ee` |
| DRV-C94-06 | Medium (privacy) | Charging summary not cleared on sign-out | `9401e52` |
| AI-C94-01 | Medium | Claim check matched numbers without units | `b9b63de` |
| REL-C94-01 | Medium | Rolling restart trusted local readiness, not HAProxy's routing state | `9610ddf` |
| OPS-C94-02 | Low | Fleet schedule acceptance used an internal HTTP self-request | `0f72746` |
| EN-C94-02 | Low | Decommissioned devices listed as current | `c9ac328` |
| CI-C94-01 | Low (process) | Privileged-path inventory not updated in `c1637b9` (one Transition audit write) | `c9ac328`; the CI run on `c1637b9` was cancelled by the next push and never reported it |

## 3. Capability assessment (recalculated from implemented software)

**Method.** For each product, every capability the product needs for a controlled pilot is listed below. The figure is
the share **built and tested in this repository**. Designs, documents, simulations and items that wait for an external
provider count as **not done**. This is a different measure from earlier phases' qualitative labels, so the figures are
not comparable with any earlier percentage.

| Product | Capabilities counted | Built and tested | % | Not done (why) |
|---|---|---|---|---|
| Core | tenancy and RLS; invitations; roles and audit; entitlements; jobs; message outbox; documents with scanning and idempotency; backup and restore; two replicas and rolling update; schema-compatible migrations; production identity provider; e-mail provider | 10 of 12 | **83 %** | IdP and e-mail provider (OA-13, OA-19) |
| Energy | portfolio and KPIs; data import; alarms and work orders; inspections and documents; reports with sign-off; onboarding; commissioning and acceptance; reporting consent; Copilot (demo model); live vendor connection; weather-adjusted analytics; further brands | 8 of 12 | **67 %** | live connector (pilot), weather adjustment, brands (B18), Copilot on a real model (OA-16) |
| Operations | tariffs and receipts; refunds, disputes and reconciliation; support cases; maintenance from alarm; fleet vehicles, import and assignments; saved advisory plans; onboarding and subscriptions; platform console; real chargers (OCPP); real payments; host revenue share | 8 of 11 | **73 %** | chargers (A3), payments (A2), revenue share (OA-36) |
| Driver | map and compatibility; charging journey and interruption; wallet and receipts; garage; notifications; charging summary; home log; privacy export and erasure; native device builds; real payments; telematics; help content | 8 of 12 | **67 %** | device builds (A8, OA-35), payments (A2), telematics (B5), help content (B8) |
| Transition | submission and validation; review and publication; indicators and NDC; regional comparison; onboarding and invitations; fiscal years; system lifecycle; public-data profile; institutional agreement and methodology approval; losses and demand indicators | 8 of 10 | **80 %** | methodology approval (OA-22), losses and demand (B13) |
| Intelligence | gateway, budgets and metering; revocation; claim checking with evaluation set; external provider in use; per-model settlement | 3 of 5 | **60 %** | provider approval (OA-16/17/31), settlement (B19) |

Cross-product reporting stays disabled. The website is built and unpublished (OA-26).

## 4. Release-readiness and operational state

| Gate | State |
|---|---|
| Internal demonstration | **Ready**. C.9.4 features are reachable from the Experience Centre |
| Release candidate | **Approval-ready, not approved**. Gate B order unchanged, plus OA-41 (history) |
| Repository governance | **Prepared**. Attribution off for the future; history proposal awaiting OA-41; repository still **public** (OA-03) |
| Controlled closed beta | **Not yet**: IdP, e-mail, hosting, penetration test, manual accessibility review, incident ownership |
| Operational deployment | **Not yet**: no hosting (Gate C) |
| Commercial readiness | **Not yet**: no payment provider, prices, agreements or verified integrations |

## 5. Verification

The final commit, CI run, per-job results and local test counts are in §8, after the last commit of the phase.

## 6. Blockers and next actions

- **Owner, now (no cost):**
  - OA-38: browser acceptance with the [C.9.4 package](c9.4-owner-acceptance-package.md);
  - OA-03: make the repository private;
  - OA-41: choose the release-history option (recommended: squash-merge after OA-03 and OA-01).
- **Gate B:** OA-25 → OA-06 → review → OA-01 (squash per OA-41) → OA-07 → OA-24 / OA-40.
- **Gate C:** accounts, OA-39, then OA-37.
- **Owner decision OA-42 (new):** whether Tropos should maintain derived ClamAV and Traefik images to remove Alpine
  findings ahead of upstream, or wait and rescan at VM build.
- **Open engineering:**
  - object-store orphan reconciliation (CORE-C94-01-R, 0.5 d);
  - weather-adjusted Energy analytics (C.10);
  - semantic claim checks (B23 remainder);
  - device testing (A8, after OA-35).

## 7. Where everything is

| Deliverable | Document |
|---|---|
| 1 Report and checkpoint | this page, [checkpoint](phase-c9.4-checkpoint.md) |
| 2–4, 6–10 Product register, implementation, UI evidence, Energy, fleet plans, Driver and native, Transition, uploads | [c9.4-product-improvement-register.md](c9.4-product-improvement-register.md) |
| 5 Screenshots | [`docs/screenshots/c94/`](../screenshots/c94/) |
| 11 Security and vulnerability assessment | [c9.4-security-and-infrastructure.md](c9.4-security-and-infrastructure.md) |
| 12–13 Governance inventory and history proposal | [c9.4-repository-governance.md](c9.4-repository-governance.md) |
| 14 Owner acceptance package | [c9.4-owner-acceptance-package.md](c9.4-owner-acceptance-package.md) |
| 15 Integration register | [95 §6](../95-integration-activation-register.md) |
| 16 Commercial and pilot roadmap | [89 C.9.4 update](../89-roadmap-c9-to-e.md), [commercial readiness register](c9.4-commercial-readiness-register.md) |
| 17 Remaining developer work | [remaining-developer-work.md](remaining-developer-work.md) |
| 18 Capability-based readiness | §3–4 above; [current status](../00-current-status.md) |
| 19 Owner action register | [owner-action-register.md](owner-action-register.md) |
| 20 Final commit, PR and CI | §8 |

## 8. Final verification

**Local `npm run check` (final tree): exit 0.**
- Core API 909 passed and 8 skipped (845 at C.9.3; the C.9.4 suites add the rest).
- Shared 143; scripts 72; Driver 63; API client 10.
- Operations, Energy, Transition and website: all passed with 0 failures.

**Browser e2e (local, against fresh builds):** Driver 13/13, Operations 39/39, Energy 25/25, Transition 22/22.

**Containers (local):** HAProxy configuration valid; two-replica rolling restart through HAProxy's own status; Alpine
rehearsal database with all migrations and a non-superuser owner.

**CI during the phase:**
- `0f72746` (run 48441995464): 6/6 passed.
- The Docker jobs on `9610ddf` passed with the new OS-patch manifest checked in release mode.
- `b9b63de`: PostgreSQL RLS, PGlite, browser e2e and both Docker jobs passed.
- Runs on `8ecac33`, `c1637b9`, `d1310da` and `9610ddf` were cancelled by later pushes (concurrency), not failed.

**CI for the final commit** is recorded in the PR #26 description, because a commit cannot cite its own run.

**Not done:** no cloud deployment or acceptance; no device testing; no publication, tag, merge, history rewrite or
visibility change.
