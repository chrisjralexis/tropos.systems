# Phase C.9.6 report — Product Excellence, Experience Completion and Operational Acceptance

Deliverables 1, 2, 8–13, 17–20, 22–23, 25–26 are in this report; the others are linked in §12. Dates: 12 December 2026.

## 1. Repository and release status (checkpoint)

| Item | Value |
|---|---|
| Branch / PR | `release/1.0` · draft PR [#26](https://github.com/chrisjralexis/troposEVapp/pull/26) (not merged, not tagged, nothing deployed or published) |
| Starting commit | `53e50c93125229d15cf5519b6a0b7de337897b89` (CI run 48510984105, 6/6) — 278 ahead / 0 behind `main`, clean tree |
| Final commit and CI | see the PR #26 description and §11 (recorded after the final push) |
| New migrations | `0060_energy_commissioning_integrity.sql` (breaking: new triggers refuse older write paths), `0061_storage_orphan_reviews.sql` (additive). Each inserts its `schema_compat` row; no applied migration was edited |
| API | 301 documented operations (293 at the C.9.5 baseline: +2 commissioning-correction routes, +1 legacy-attestation decision, +5 orphan-review routes; the orphan dry-run route was repurposed) |
| Version | 1.0.0-rc.1 (unchanged) |

## 2. What was delivered

### Functional integrity and security (work package G) — [assurance](c9.6-assurance.md)
* **§15.1–15.4 commissioning:** all four findings reproduced and fixed at API **and** database level; concurrency tested on
  PostgreSQL 16. One owner policy decision recorded (OA-C96-01).
* **§15.5 storage reconciliation:** reviewed, time-limited, two-person, run-once deletion with upload claims and per-key
  re-validation; console under System health. No automation.
* **§15.6 Driver:** unit-tested request sequencing for home charging and analytics.
* **§15.7 images:** fresh CI scans of the actual digests; ClamAV retained as a deployment blocker; Traefik v3.8 clean.

### Product (work packages B–F)
* **Energy (priority product):** portfolio workspace — attention queue naming its evidence, operating vs planned
  capacity, generation with provenance, mean data completeness, estimated savings labelled as estimates, filters by
  customer, parish, lifecycle and attention persisted in the URL, sortable DS table. Commissioning workspace gains
  pending-attestation confirmation, two-person corrections and per-item evidence scan status. **Reporting:** every
  generated report has a *Document control* block (draft, not reviewed/approved/issued, no signature); a **sample report
  gallery** of five real engine outputs (monthly, annual, O&M, inspection, and the planned REAP facility with no
  generation or revenue).
* **Operations / Core:** storage reconciliation console; console styles bound to design tokens. Enterprise dashboard,
  charger management, fleet and finance screens are **unchanged** from C.9.5 (not rebuilt in C.9.6).
* **Driver:** analytics period selector (3/6/12/24 months), retry on the home-charging log, stale-response protection.
  The charging journey (station → connector → authorising → charging → completion → receipt) was exercised end to end
  in the browser and captured; its screens were not redesigned.
* **Transition:** **no product changes in C.9.6** beyond shared fixes. Executive dashboard and institutional workflow
  refinements are outstanding (B33).
* **Owner experience (H):** `scripts/preflight.mjs` (tested; never installs, accepts licences or stops processes),
  `start-tropos-demo.command` (macOS), `npm run demo -- --open`, SIGHUP-safe shutdown, early Node/dependency checks,
  Experience Centre *New in this build (C.9.6)* with sample reports and limits.
* **Competitive research (A):** [benchmark and register](c9.6-competitive-benchmark.md); three items implemented.

## 3. Navigation and information architecture (deliverable 8)

| Requirement | State |
|---|---|
| Product, organisation, role, period, provenance visible | Unchanged from C.9.5 shells; Energy portfolio states the period and provenance on each figure |
| Overview → detail → back; deep links; reload | Energy: tabs and portfolio filters are in the URL (`#/?att=attention&life=operating`), so Back and reload keep context. Storage console reachable by deep link `/?role=admin&view=health#storage-reconciliation` |
| Return to Experience Centre | Present in Energy, Operations, Driver (Account), Transition; sample-report index links back to Energy |
| No dead ends / unimplemented controls | New screens add no placeholder controls; unavailable actions explain why (e.g. approval needs a second administrator) |
| Not done | Cross-product switcher and organisation switching were not changed; Operations stacked headers remain (B33) |

## 4. Design system, visual quality, accessibility, responsiveness, performance (deliverables 5–7, 17–18)

* **Adoption:** 38 % → **62 %** of recurring patterns on priority screens (target 85 % **not met**) —
  [assessment](c9.6-design-system-adoption.md).
* **Revision labels:** the after captures, the axe results and the sample reports were produced from the working tree
  on top of `a06bda9` just before the C.9.6 product commits (`933f0d1`…`4a09091`) were made, so their manifests say
  `a06bda9`; the code they show is the code in those commits.
* **Gallery:** [docs/screenshots/c96/gallery.html](../screenshots/c96/gallery.html) — 51 screens, before (`a06bda9`,
  UI identical to `53e50c9` except the integrity UI) and after, 1440 and 390 px (768 px captured for overflow checks and
  recorded in the manifests, not kept as images). Driver journey screens are captured once at 390 px because the
  journey changes state. *Driver analytics has no comparable "before"* (its click path failed in the before run).
* **Accessibility (automated):** axe-core with WCAG 2.0/2.1/2.2 A/AA rules on 11 screens × 2 widths: **0 violations**
  after fixing two found during the phase (nested interactive rows and a small target on the new portfolio table).
  [Results](../screenshots/c96/a11y-results.json). This is not a conformance claim; no manual screen-reader review.
* **Responsiveness:** page-level horizontal overflow checked at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px on
  the changed screens: none. The pre-existing 390 px overflow on Energy commissioning was fixed in the shared stylesheet.
* **Performance (gzip JS+CSS per page, like-for-like `vite build`, versus C.9.5's recorded figures at `53e50c9`):**
  Energy 126.9 → 131.4 KiB (+3.6 %); Operations main page 193.2 → 197.2 KiB (+2.1 %); Transition 109.5 → 110.0 KiB
  (+0.5 %). All within the 10 % budget; no new runtime dependency. Fonts excluded (unchanged, self-hosted).

## 5. End-to-end journey register (deliverable 19)

Reconciled with C.9.5: "complete" means exercised in the browser on the current build with its validation, failure
and return paths, not only API tests.

| # | Journey | State | Evidence |
|---|---|---|---|
| 1 | Energy manager portfolio → report | **Complete** (attention → site → maintenance → report) | gallery, report samples, e2e energy specs |
| 2 | Commissioning engineer → submission | **Complete** | c96 tests; e2e energy specs |
| 3 | Asset owner decision → lifecycle | **Complete** | c94/c95/c96 tests; UI |
| 4 | Charging operator → reconciliation | Complete (C.9.5 screens, unchanged) | e2e operations |
| 5 | Fleet manager plan compare → decision | Complete (C.9.5) | e2e, plan-compare tests |
| 6 | Driver discovery → receipt | **Complete** (browser-run, captured) | gallery driver-station…receipt |
| 7 | Driver analytics → home charging edit/delete | **Complete** | e2e driver spec (period switch added) |
| 8 | Institutional contributor → resubmission | Complete (earlier phase; unchanged) | e2e transition |
| 9 | Institutional reviewer → publication | Complete (earlier phase; unchanged) | e2e transition |
| 10 | Platform admin organisation → resolution | Partial: organisation/subscription/incident screens unchanged; storage reconciliation new | console, tests |
| 11 | Owner Experience Centre → return | **Complete** | demo smoke link check |
| 12 | Engineering customer report → export | **Complete** for draft synthetic export; *review/approval inside Tropos not built* (B31) | sample gallery |
| 13 | Fresh checkout → preflight → demo → shutdown | Complete on Linux in this session; **macOS not run here** | preflight tests, demo smoke |

## 6. Product experience assessment by product (deliverables 9, 11, 12, 13, 20)

| Product | Before (C.9.5) | After (C.9.6) | Remaining gap |
|---|---|---|---|
| Energy | Portfolio table without priorities; reports without document status | Attention-first workspace; reports labelled as drafts; sample gallery; commissioning integrity | Site-detail template on DS; weather-normalised analytics (needs data); review states (B31) |
| Operations / Core | Orphan cleanup API only | Reviewed two-person reconciliation console; token-bound console | Enterprise dashboard, charger management, finance not refreshed |
| Driver | Fixed 12-month analytics | Period selector, stale-response safety, retry | Home screen and map not redesigned; native validation (A21) |
| Transition | C.9.5 labels | Unchanged | Executive dashboard, regional comparison presentation (B33) |
| Website / Experience Centre | C.9.5 guide | C.9.6 guide, owner setup, sample reports; website screenshots in the gallery | Website copy not reworked in C.9.6 (screenshots of current site captured; owner decision on positioning, CB-11) |

## 7. Capability inventory (comparable method)

The methodology and denominator are unchanged: **45 of 62 capability groups implemented (including simulated), about
72.6 %** — C.9.6 improved integrity and quality inside existing groups and added no new group. Separately
(judgement-based):

| Dimension | Assessment |
|---|---|
| Software capability implementation | ~72.6 % (unchanged method) |
| UI/UX maturity | Improved on Energy portfolio, commissioning, reports and the storage console; Operations and Transition dashboards unchanged; DS adoption 62 % of priority patterns |
| Integration readiness | Unchanged: all live integrations off; Huawei adapter read-only, awaiting pilot access |
| Security assurance | Strengthened (commissioning, storage); ClamAV image remains a blocker |
| Deployment readiness | Unchanged; gated by owner actions (Gate B/C) |
| Native-device validation | None (browser emulation only) |
| Operational validation | None (synthetic data only) |
| Commercial readiness | Not established; no customer evidence |

## 8. Commercial direction and roadmap (deliverable 22)

* **First offering:** Tropos Energy for C&I solar owners and REAP-managed installations — monitoring with an attention
  queue, monthly/annual engineering reports reviewed and issued by REAP engineers, O&M and inspection records. Price
  software separately from REAP's engineering services, O&M contracts and hardware.
* **Before a pilot:** authorised access to an operating installation (OA-20/OA-38), Huawei read-only verification,
  OA-C96-01 policy, report review states (B31) if REAP wants approval inside Tropos.
* **Let customers decide:** weather-normalised analytics provider (cost), PPA statements (CB-06), inspection mapping depth.
* **Integrate or partner, not build:** irradiance data, thermographic interpretation, photogrammetry, payment processing,
  OCPP hardware certification.
* **Roadmap:** unchanged sequence — release consolidation and private staging (owner gates) → C.9A first live Energy
  pilot → C.10 engineering analytics → C.11 Energy commercialisation → Phase D parallel pilots → Phase E expansion
  ([89](../89-roadmap-c9-to-e.md)).

## 9. Integration activation register (deliverable 23)

No change: no integration was activated, no new provider added. CI now pulls third-party images only to scan them.

## 10. Remaining developer work and critical path (deliverable 25)

See [remaining developer work, C.9.6 section](remaining-developer-work.md). Private staging: about **12–21
engineer-days** after the owner gates (unchanged, plus A22). First Energy pilot: about **15–30 engineer-days** after the
gates. Recommended next phase: owner review of PR #26 and Gate B, then B27/B33 (dashboards and remaining DS adoption)
in parallel with staging preparation.

## 11. Tests and verification performed

| Check | Result |
|---|---|
| `npm run check` (secrets, scripts, generated docs, types, all unit/API suites) | Passed before each commit; final run recorded in the PR description |
| Core API on PGlite | 950 passed / 8 skipped (was 928 at the start) |
| Core API on PostgreSQL 16 (local, RLS non-superuser) | commissioning, storage and upload suites passed (30/30); full PostgreSQL suite runs in CI |
| Driver unit | 77 passed (10 new) |
| Scripts | 76 passed (4 new preflight tests) |
| Energy unit | portfolio attention rules 4/4 |
| Browser | demo started and every Experience Centre link resolved; Driver journey run end to end; gallery 140 captures; axe 0; responsive sweep clean |
| CI | run 48917138622 on `a06bda9`: 5/6 (one e2e assertion on the renamed analytics label — fixed); final run in PR #26 |
| Skipped tests | 8 Core tests remain skipped by design (PostgreSQL-only cases on PGlite and an opt-in external-network test); unchanged |

**Not performed:** physical iOS/Android, macOS launcher run, Replit workspace, manual screen-reader review, Docker
locally (scans ran in CI), primary-source fetches of Metris pages (blocked by the network policy).

## 12. Deliverable index

| # | Deliverable | Where |
|---|---|---|
| 1, 2, 26 | Report, checkpoint, release-candidate manifest | this report §1–§2; [79](../79-release-manifest-and-consolidation.md) unchanged in structure |
| 3, 4 | Benchmark and improvement register | [c9.6-competitive-benchmark.md](c9.6-competitive-benchmark.md) |
| 5, 6 | DS adoption; design language | [c9.6-design-system-adoption.md](c9.6-design-system-adoption.md); [handbook §5](../handbook/14-design-language.md) |
| 7 | Gallery | [screenshots/c96/gallery.html](../screenshots/c96/gallery.html) |
| 8, 9, 11, 12, 13, 20 | Navigation and product assessments | §3, §6 |
| 10 | Generated sample reports | `apps/energy/public/reports/samples/` (served at <http://localhost:5174/reports/samples/index.html>) |
| 14, 15, 16 | Assurance (commissioning, storage, security/infra) | [c9.6-assurance.md](c9.6-assurance.md) |
| 17, 18 | Accessibility/responsive; performance | §4 |
| 19 | Journey register | §5 |
| 21 | Owner setup and testing guide | [c9.6-owner-setup-and-testing-guide.md](c9.6-owner-setup-and-testing-guide.md) |
| 22 | Commercial readiness and roadmap | §8 |
| 23 | Integration activation register | §9 (no change) |
| 24 | Owner action register | [owner-action-register.md](owner-action-register.md) (OA-C96-01…03) |
| 25 | Remaining work and critical path | [remaining-developer-work.md](remaining-developer-work.md) |
| 27 | Owner acceptance package | [c9.6-owner-acceptance-package.md](c9.6-owner-acceptance-package.md) |

**C.9.6 is not declared fully complete:** the integrity, owner-testing, reporting and Energy-portfolio objectives are
met; Design System adoption (62 % vs 85 %), Operations and Transition dashboard work, and manual/native validation remain.
