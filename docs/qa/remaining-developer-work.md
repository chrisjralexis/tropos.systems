# Remaining developer work (living register)

Work a professional team still needs to do before controlled production, with indicative effort.

**About the estimates:** they are in engineer-days for an experienced full-stack engineer who knows TypeScript and PostgreSQL. They are planning ranges, not quotes, and exclude procurement, legal and vendor lead times.

**Classification:**
- **Tested:** implemented and independently tested.
- **Partial:** implemented, partially tested.
- **Simulated:** prototype or simulated.
- **Blocked:** blocked externally.
- **Not built:** not implemented.

## A · Required before controlled production

| # | Item | Today | Needs | Estimate |
|---|---|---|---|---|
| A1 | Identity provider (OIDC) with MFA for privileged roles | Partial: **C.7.2**: browser sign-in completed server-side by the BFF (C7-07 fixed); new-user invitation journeys (Transition and organisations) tested in a browser with a mock IdP; no real IdP | Choose and configure the IdP (staging guide §5); register redirect URIs; repeat `npm run test:e2e:oidc`-equivalent checks against it | 3–5 |
| A2 | Payment provider | Simulated: sandbox capture, refunds, reconciliation | Provider agreement; real checkout and webhooks with signature verification; settlement import; PCI scope review; production key handling | 10–15 |
| A3 | Charger connectivity (OCPP via CitrineOS) | Simulated: OCPP simulator and CSMS frame ingestion tested | Real hardware bench tests, firmware matrix, failure recovery on site; commissioning procedure | 10–20, plus hardware |
| A4 | Invitation and notification e-mail/SMS delivery | Partial: **C.7.3** outbox, encrypted secrets, templates, retries, rate limits, admin view; **C.9.0 SMTP reference adapter** (mock-tested, off) | Provider choice (OA-19); an HTTP-API adapter with an idempotency key if the provider offers one; signed bounce/complaint webhook; DNS (SPF/DKIM/DMARC); staging test to REAP inboxes (doc 77 §3) | 1–3 |
| A5 | Trial-expiry and pre-subscription seat policy (POLICY-01/02) | Decision pending | Owner decision; then about 1 day to apply in `decideEntitlement`, plus tests | 1–2 after the decision |
| A6 | Hosting, staging and production | Partial: Docker image and two container smokes in CI; **C.7.6** staging setup guide (`78-staging-setup-guide.md`), Caddy and Dokploy notes, local disposable rehearsal | Provision staging (REAP accounts), run the guide end to end, backup drill in the target environment | 6–10 |
| A7 | Security review and penetration test | Partial: internal reviews, RLS tests, secret scanning | Independent penetration test; fix findings | 5–10, plus vendor |
| A8 | Native apps (Driver) | Partial: web export tested at 5 widths and with Pixel 7 emulation; EAS configuration checked; **C.9.2:** Android and iOS prebuild clean, static native-config validator with a `--release` mode; **no device testing** | Review against the Expo v57 docs; Apple and Google developer accounts, signing, store listings; an iOS development profile (the current one targets the Android emulator); real-device tests of camera QR, push, secure storage, map WebView and deep links (C.3 report §7) | 8–12 |
| A10 | Image publication (C9-DEP-04) | **C.9.2:** promotion model: built once, verified, scanned, SBOM-checked, smoke-tested and rehearsed, then the same archive is published after approval. Check identity is verified (workflow id, repository, SHA, attempt). Inactive | Owner approval (OA-24); refresh the distroless digest (A14); first dry run on the tag | 0.5 |
| A12 | Smaller runtime image (SEC-C91-01 option B, REL-C91-02) | **Done in C.9.2:** distroless Debian 13, server-only closure of 27 packages, 1.05 GB → 320 MB, 9 → 1 HIGH ([evidence](c9.2-runtime-image-and-release-evidence.md)) | — | — |
| A14 | glibc CVE-2026-136270 in the runtime | **Done in C.9.3**: build-time Debian security overlay; CI scan 0 findings. Refresh `RUNTIME_IMAGE` when distroless is rebuilt (routine) | — | — |
| A15 | Two API replicas with a rolling update | **Done in C.9.3** (rehearsed locally: 0 errors across two rolls) | Repeat on staging (C.9.3 plan step 12) | 0.5 (staging drill) |
| A16 | REL-C92-04 (401s on restart) | **Done in C.9.3**: cause reproduced and fixed | Confirm with the real IdP on staging | — |
| A17 | CORE-C93-01: idempotency key for document uploads | **Done in C.9.4** (`8ecac33`) | — | — |
| A19 | Object-store orphan reconciliation (CORE-C94-01-R) | **Done in C.9.5**: `POST /v1/admin/storage/orphans` (platform admin, dry run by default, explicit confirmation, referenced/recent/unrecognised objects protected, re-check before delete, audited). Not yet scheduled as a periodic job; an admin runs it | — | — |
| A18 | Update Dokploy and Traefik, and choose a current ClamAV digest at VM build (EXT-C93-01) | Findings recorded; **C.9.4 rescan**: Traefik 3.8.1 removes 31 of 38; ClamAV and Traefik keep 7 Alpine findings each (OA-42) | Deployment step, with scans recorded in acceptance | 0.25 |
| A13 | Staging acceptance on the real VM | **C.9.1:** full local rehearsal ([evidence](c9.1-deployment-rehearsal.md)); **C.9.2:** CA as a secret, edge-mode consistency, coordinated DR rehearsal, schema-compatibility policy ([evidence](c9.2-deployment-and-recovery-evidence.md)); execution plan [C.9.3](c9.3-deployment-execution-plan.md) | Run the same checks against staging; re-measure capacity; rollback by digest | 1–2 after Gate C |
| A11 | Manual accessibility review (C9-A11Y-01) | Automated sweep at 9 widths, 0 findings; **C.9.1** keyboard task journeys (A11Y-C91-01 fixed) and a manual script ([package](c9.1-accessibility-test-package.md)) | Screen-reader and keyboard walkthrough of pilot screens; fix findings | 3–5, plus reviewer |
| A9 | Identity-provider e-mail claims | Core requires the invited, verified e-mail at acceptance (C.3 INV-02) | Confirm the chosen IdP sends `email` and `email_verified` (or issues only verified addresses) | 0.5 (part of A1) |

## B · Product completion

| # | Item | Today | Estimate |
|---|---|---|---|
| B1 | Host agreement and revenue-share onboarding (C2-WF-02) | Not built (statements exist). **C.9.2: needs a policy decision first** (DEC-C92-01: basis, period, disputes, tax) | 4–6 after the decision |
| B2 | Planned-site nameplate registration (WORKFLOW-01) | Decision pending; guard kept | 2–3 after the decision |
| B3 | Transition commercial catalogue entry | Not in catalogue (owner decision; no prices) | 1–2 after the decision |
| B4 | Live public data: NASA POWER, Open Charge Map | Blocked: hosts unreachable, no OCM key; adapters fixture-tested | 3–5 once reachable, plus licence reviews |
| B5 | OEM telematics | Simulated provider only | 10+ per OEM programme |
| B8 | Driver help and contact content (UX-01) | Not built; owner to supply channel and hours | 0.5 after content |
| B9 | Accessibility at 768 px in Energy (A11Y-768-01/02); Transition's A11Y-768-03 fixed in C.4 | **Done in C.5.1** | — |
| B10 | Transition onboarding admin API and UI for jurisdictions, agencies, systems and members (ONB-01) | **Done in C.5.2** (invitations C.6.2); fiscal year and system retirement remain | see B12, B15 |
| B11 | Transition role invitations | **Done in C.6.2** (delivery by e-mail: A4) | — |
| B12 | Fiscal-year reporting convention per jurisdiction | **Done in C.9.4** (`c1637b9`): versioned, publisher-recorded, derived views | — |
| B13 | Network losses and demand indicators | Not built: needs metering inputs | 3–5 after data availability |
| B14 | Docker container smoke with the Transition profile enabled | **Done in C.5.3** (CI job `docker-transition`) | — |
| B6 | Charging interruption/reconnect, maintenance lifecycle, case assignment and failed-job-retry journeys end to end (C2-QA-01) | **Done**: API (C.5.4) and browser (C.6.1) | — |
| B15 | Retiring a used electricity system (Transition) | **Done in C.9.4** (`c1637b9`): lifecycle dates, database trigger, period-aware boundaries | — |
| B16 | Cross-product reporting: approved disclosure policy, revision policy, more indicators, Energy-app consent screen | Tested slice, disabled (C.6.0, C.6.3); see docs/75 | 2–4 software after the decisions |
| B18 | Energy integrations beyond Huawei and CSV: SolarEdge, Victron, Fronius/SunSpec live; Solis, Sungrow, Growatt, Sigenergy | Specification-reviewed, simulated or planned (C.9.0 register §3) | 5–10 per brand after documentation and an account |
| B19 | AI: per-model settlement and approved fallbacks (C9-AI-01); evaluation set for the Copilot | Single model, no fallback. C.9.2 added evidence-figure validation, rate preflight and in-flight revocation | 3–5 |
| B20 | Indexes for fleet vehicles and AI usage at larger scale (C9-PERF-01) | Sequential scans, fast at tier X | 0.5 when needed |
| B21 | Persisted advisory fleet charging plan (OPS-C93-01): versioned snapshots, acceptance and audit; never controls chargers | **Done in C.9.4** (`0f72746`) | — |
| B22 | Driver development-client build profile (`expo-dev-client`) and first internal builds | Validator passes; release mode waits for OA-35 | 1–2 after OA-35 |
| B23 | Copilot structured claims (bind each figure to its cited reference's label and unit) and an evaluation set | **Partly done in C.9.4** (`b9b63de`): unit-aware figure check and a 16-case evaluation set. Semantic claims ("doubled", "below expected") not checked | 1–2 (C.10) |
| B7 | Driver per-person analytics | **C.9.3** charging summary; **C.9.4** provenance fix and manual home-charging log. Referrals and car-derived figures not built | 2–4 |
| B17 | Resumed OCPP transaction after a communications gap (DEC-C5-02) | Interrupted until the transaction ends | 1–2 after the decision |
| B24 | Energy weather-adjusted performance (expected vs actual with irradiance or satellite data) | Not built: expected yield uses a fixed reference yield | 3–5 (C.10) |
| B25 | Closing and reopening a facility in Energy | **Done in C.10.6** (`0093`, [Energy](../handbook/products/energy.md)); the policy wording is a proposal (OA-C106-01) | — |
| B26 | Energy commissioning: attach evidence per item in the UI | **Done in C.9.5**: grouped checklist with notes and evidence from the facility's documents; reviewer workspace; history | — |

## C · Programme phases

C.5 to C.9.4 (engineering) are complete (see `development-progress.md`). The order of the remaining work, with its dependencies, is in the [roadmap](../89-roadmap-c9-to-e.md#dependency-graph-c90).

## Totals (C.9.0)

| Group | Engineering estimate | Mostly waiting on |
|---|---|---|
| A, required before controlled production (A1–A11) | about 50–85 engineer-days, plus hardware and vendors | owner accounts and decisions (OA-09 … OA-21) |
| B, open product-completion items | about 30–52 engineer-days, plus 5–10 per additional energy brand (B18) and 10+ per telematics programme (B5) | owner decisions and vendor documentation |
| Pilot-specific start-up work | see [91](../91-pilot-packages.md#effort-to-make-each-pilot-startable-engineering-excluding-owner-lead-times) | |

These are planning ranges, not quotes. Most of the elapsed time will be owner and vendor lead time, not engineering.

## Totals and split (C.9.2)

**Shared** work serves every product: Core, deployment, identity, e-mail, security, release. **Product-specific** work serves one product.

| Group | Shared (engineer-days) | Product-specific (engineer-days) |
|---|---|---|
| A, required before controlled production | **About 22–41:**<br>• A1 identity 3–5<br>• A4 e-mail 1–3<br>• A6/A13 hosting and acceptance 7–12<br>• A7 penetration-test fixes 5–10<br>• A10/A14 release 0.75<br>• A15 replicas 1–2<br>• A16 0.5–1<br>• A11 accessibility 3–5<br>• A5 policy 1–2 | **About 28–47:**<br>• A2 payments 10–15 (Operations/Driver)<br>• A3 chargers 10–20 (Operations)<br>• A8 native apps 8–12 (Driver) |
| B, product completion | **About 4–7:**<br>• B16 cross-product reporting 2–4<br>• B20 indexes 0.5<br>• B19 AI part, shared gateway 1–2 | **About 28–48**, plus 5–10 per extra energy brand and 10+ per OEM programme:<br>• Energy: B18 per brand 5–10; B2 2–3<br>• Operations: B1 4–6; B17 1–2<br>• Driver: B7 6–10; B8 0.5; B5 per OEM 10+<br>• Transition: B12 2–4; B13 3–5; B15 1–2; B3 1–2<br>• Intelligence: B19 Copilot evaluation 2–3 |

The critical path to the **first live Energy pilot** needs only:
* the shared A items for staging (A1, A4, A6/A13, A10/A14);
* Energy start-up work ([91](../91-pilot-packages.md)).

That is about **15–30 engineer-days**: 12–21 shared, plus the Energy start-up. The product-specific Operations and Driver items (payments, chargers, native) can run **in parallel** after staging acceptance.

## C.9.5 changes and totals

Closed in C.9.5: **F1 commissioning bypass** (release-relevant, fixed with database enforcement), **A19** orphan
reconciliation, **B26** commissioning evidence UI, Driver home-charging truncation (500-row cap; totals over loaded
rows), Operations SOC-guarantee wording, Transition raw technology identifiers.

New or reopened:

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Adopt Design System 2.0 components on the remaining Energy, Operations and Transition screens (the shell, tables, forms and charts still use inline styles that match the tokens) | Partial: commissioning, setup summary, fleet plan detail and the showcase use the components | 6–10, incremental |
| B28 | Driver analytics reporting-period selector (home charging has one; the measured charging summary is fixed at 12 months) | Not built | 1–2 |
| B29 | A daily look for files without a record, that only reports | **Done in C.10.6**, off by default (`STORAGE_RECONCILE_SCHEDULE`); switching it on is OA-C106-03 | — |
| B30 | Energy reports: sample report gallery and report preview in the Reports tab | Not built | 1–2 |
| A20 | Manual accessibility review with a screen-reader user and keyboard-only walk-through of the 11 journeys | Not done (automated axe sweep is clean on the changed screens) | 2–3 plus reviewer |
| A21 | Physical-device testing of Driver (iOS and Android, large text, reduced motion, offline) | Not done; depends on OA-35 builds | 2–3 |

**Totals after C.9.5.** Group A unchanged at about 22–41 shared engineer-days (A19 closed, A20/A21 added and partly
overlapping A11/A8). Group B about 30–52 (B26 closed; B27–B30 add 8.5–14.5, offset by B21/B26 closed in C.9.4–C.9.5).

**Critical path, recalculated.** Nothing in C.9.5 shortens or lengthens the path to staging: it remains the shared A
items (A1 identity, A4 e-mail, A6/A13 hosting and acceptance, A10/A14 release), about **12–21 engineer-days**, gated by
owner actions OA-03, OA-13, OA-19, OA-25, OA-06, OA-01 and the Gate C accounts. The **first Energy pilot** adds the
Energy start-up work in [91](../91-pilot-packages.md); C.9.5 removed one pilot risk (a facility could previously be
marked operating without acceptance) and added the legacy-attestation path the pilot needs for REAP's existing
facilities. Estimate unchanged at about **15–30 engineer-days** after the owner gates.

## C.9.6 changes and totals

Closed in C.9.6: commissioning integrity findings §15.1–15.4 (migration 0060), safe orphan reconciliation §15.5
(migration 0061, with console), Driver stale responses §15.6, **B28** (Driver analytics period selector), **B30**
(sample report gallery from the engine, plus a document-control block in every report). **B29** is deliberately *not*
built: scheduled destructive reconciliation stays off until REAP approves the procedure; a scheduled *dry run* remains
0.5 day when approved.

Changed or new:

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | **Partial: priority-screen adoption 38 % → 62 % (target 85 % not met).** Remaining: Energy site-detail template (54 legacy patterns), Operations Schedule (26), Transition shell, small Energy panels | 4–7 |
| B31 | Report review states inside Tropos (draft → reviewed → approved → issued with reviewer identity and revision numbers); today the status is stated in the report and approval happens outside | Not built | 3–5 |
| B32 | Commissioning acceptance summary as a report kind | Not built (the record and its history are on screen) | 1–2 |
| B33 | Operations enterprise dashboard and Transition executive dashboard rebuilt on DS 2.0 (stacked headers, chart frames) | Not built in C.9.6 | 5–8 |
| B34 | Overdue/SLA view of work orders across the portfolio (CB-03) | Not built | 2–3 |
| A22 | ClamAV image: wait for an upstream digest or REAP-approved derived image (7 HIGH, all Alpine base) | **Deployment blocker retained** | 0.5 once decided (OA-42) |
| A20, A21 | Manual accessibility review; physical-device Driver testing | Not done | unchanged |

**Totals after C.9.6.** Group A about 22–41 shared engineer-days (A22 small; unchanged otherwise). Group B about
32–55 (B28, B30 closed; B31–B34 add 11–18; B27 reduced). These remain judgement-based estimates.

**Critical path, recalculated.** C.9.6 does not change the path to private staging: the shared A items (A1 identity,
A4 e-mail, A6/A13 hosting and acceptance, A10/A14 release, now with A22) at about **12–21 engineer-days** after the owner
gates. The **first Energy pilot** remains about **15–30 engineer-days** after the gates; C.9.6 removes two pilot risks
(single-person legacy attestation; evidence that had not passed the malware scan) and adds sample customer reports.

## C.9.6.1 changes and totals

Closed in C.9.6.1: release-candidate findings C961-01 to C961-12 ([report](c9.6.1-report.md)): migration 0060 upgrade
(amended, never applied persistently), planned-facility provenance and confirmation re-check (0062), unscanned evidence
outside development, acceptance with failed or untested items, storage object identity and a durable ledger with
inspection-only recovery (0063), Energy return path, Driver chart period, gallery validation, report semantics,
launcher sequencing, and a comprehensive design-system inventory.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | **Partial. Priority screens 62 % → 72 %; comprehensive inventory (every React file) 14 % → 16 %. Target 85 % not met.** Largest remaining: Operations views (≈870 legacy patterns), Energy template (≈250), Driver native screens (≈165), Transition (≈134) | 15–25 (larger than earlier estimates: the narrow measure hid most of it) |
| B33 | Operations and Transition dashboards | **Partial:** operator overview and charging schedule rebuilt on DS 2.0; Transition modularised (1065 → 203 lines in the shell) but its executive dashboard is not rebuilt; fleet and enterprise dashboards unchanged | 4–6 |
| B31, B32, B34 | Report review states; commissioning summary report; work-order SLA view | Unchanged (reserved for C.9.6.2) | 6–10 |
| B35 | Orphan deletion on S3 | Refused until the provider's conditional delete is verified (OA-C961-02) | 0.5 after verification |
| A22 | ClamAV image | **Deployment blocker retained** | unchanged |

**Totals after C.9.6.1.** Group A unchanged (about 22–41). Group B about 40–65, larger than after C.9.6 because B27 is now
measured across every screen. Critical paths unchanged: private staging about 12–21 engineer-days after the owner gates;
first Energy pilot about 15–30, now with OA-C961-01 and OA-C961-03 as owner inputs.

## C.9.6.2 and C.9.6.3 changes and totals

Closed: **B31** (report review states, two-person approval, issue, supersede, withdraw, acknowledgement), **B32**
(commissioning acceptance summary report), **B34** (portfolio maintenance and due-date view, without SLA claims),
C962-01..10 and C963-01..12 ([report](c9.6.3-report.md)). **B33** partly advanced: Transition executive dashboard
reading order done; Operations enterprise and fleet dashboards still unchanged.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | Unchanged (new screens use DS 2.0) | 15–25 |
| B33 | Operations enterprise and fleet dashboards | Partial (Transition done) | 3–5 |
| B35 | Orphan deletion on S3 | Refused until OA-C961-02 | 0.5 after verification |
| B36 | Report approval matrix by report kind and reviewer qualification, once REAP defines it (OA-C963-01) | Not built (any `reports.approve` holder other than the preparer can approve) | 1–2 |
| B37 | Contractual response and resolution targets on work orders, once REAP defines an SLA (OA-C963-03) | Not built (by design) | 2–3 |
| B38 | Retention schedule enforcement and disposal tooling for the approved procedure (OA-C963-02) | Not built (disposal is a reviewed database change) | 1–2 |
| A22 | ClamAV image | **Deployment blocker retained**; candidate digest with 0 HIGH identified, rehearsal pending | 0.5 |
| A20, A21 | Manual accessibility review; physical-device Driver testing | Not done | unchanged |

**Totals after C.9.6.3.** Group A about 22–41 (unchanged). Group B about 35–58 (B31, B32, B34 closed; B36–B38 added,
all waiting on owner policy). Critical paths unchanged: private staging about 12–21 engineer-days after the Gate 2
decisions; first Energy pilot about 15–30 after Gates 2–3, now also needing OA-C963-01 and OA-C963-02.

## C.9R changes and totals

Closed in C.9R ([report](c9r-release-acceptance.md)): RC-01 (custodian-only evidence disposal, 0066), RC-02 (acknowledgement
wording), RC-03 (free-text classification and customer notices, 0067), RC-04 (current status beside unchanged
originals), RC-05/06 (maintenance recurrence per unit; stated windows), RC-07 (database-side filters; envelope
measured), RC-08 (destructive reconciliation off by default), RC-10 (ClamAV rehearsal job; digest adopted). A22
(ClamAV image) is closed in the release branch; staging acceptance is OA-C9R-01.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B36 | Approval-matrix check by report kind and reviewer attribute, with policy version on each approval (after OA-C963-01) | Specified, not built | 1–2 |
| B37 | Contractual SLA targets on work orders (after OA-C963-03) | Not built (by design) | 2–3 |
| B38 | Retention schedule and disposal tooling for the approved procedure (after OA-C963-02) | Database controls built (0065/0066); schedule not built | 1–2 |
| B39 | Acceptance of equipment that replaced other equipment | **Done in C.10.6** (`0093`); which tests are needed is REAP's decision (OA-C106-01) | — |
| B40 | Separate the runtime database login from the schema owner (migrations under a distinct login) | **Closed in C.9V** (0068 `tropos_system`; staging and production refuse the owner; deployment wiring and CI). Staging provisioning is OA-C9V-06 | — |
| B41 | Maintenance view: SQL aggregation and pagination beyond ~50,000 work orders in the window | Envelope documented; not needed for the pilot | 2–3 |
| A22 | ClamAV image | **Closed in the release branch** (rehearsed digest); staging acceptance OA-C9R-01 | — |
| A20, A21 | Manual accessibility review; physical-device Driver testing | Not done | unchanged |

## C.9V changes

Closed: B40 (runtime identity), VG-01 (required-check inventory and gate), VG-06 (versioning and compatibility tooling).
New:

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B42 | CI-C9R-01 Firefox first-navigation timeout: cause not reproduced (first counted as 2 of 51 completed runs; recounted below); diagnostics and a bounded proxy upstream added. Re-assess with the pending-request evidence at the next occurrence | **Accepted by the owner for the internal release candidate** (17 Dec); cross-browser stays required; re-open only on new evidence of a release-integrity problem ([C.9V §3](c9v-release-governance-report.md)). **Third occurrence, 21 Dec 2026** (run 50904868035 on `38220b6`): the first page load of a fresh Firefox tab in Operations waited about ten minutes and passed on the retry. The proxy ends Core calls after 45 s (135 s for uploads), so a stuck Core call does not explain it; the browser or its driver is the likelier cause, not proven. The diagnosis now covers every application in the sweep. **Fourth occurrence, 22 Dec 2026** (run 50968737984 on `71ebed2`): again the first page load of a fresh Firefox tab in Operations. The diagnosis answered: the tab was still at `about:blank` and **no request was pending**, so Firefox had not asked the server for anything. That points to the browser or its driver, not to Tropos. It passed on the retry, and the same content had passed the job on pull request #45. **Recount, 22 Dec 2026**, from every cross-browser log since 6 December: **10 hangs in about 1,720 Firefox tests, in 9 of 200 jobs**, all with the same Firefox build (155.0, Playwright 1.63.0). It is more frequent than recorded before. Four of the ten came within 80 minutes on 22 December: one on `main` (`71ebed2`) and three on pull request #48 (runs 50977600678 and 50980419507). At the earlier rate, three on one pull request are not a coincidence (about 1 in 2,000). The change is not the cause of the last one: it was the first page of the job, in Operations, before any changed page was opened. Why they come together is not known; the test machine or the browser is likelier than Tropos. **Measured, 22 Dec 2026** (run 51069512621: six jobs of 25 minutes, the same six first pages through the test runner and the real servers): Playwright 1.63.0 with Firefox 155 had **29 pages that never opened in about 2,250**; Playwright 1.66.1 with Firefox 162 had **none in 3,599**. At the old rate about 46 were expected. A first measurement with a plain loop (run 51067211926, about 2,900 pages for each version) showed none for either version, so the hang needs the test runner and the real servers. **Playwright is now 1.66.1.** The cause inside the old browser or its driver is not known. Count the hangs again after 50 cross-browser jobs, then close this item or reopen it | 0.5 |
| B43 | C.9F.1 Field foundations (ADR-0009, docs/98) | Planned; after approved consolidation | 25–40 |
| B44 | C.9E.1 Edge foundations (ADR-0010, docs/98) | Planned; after approved consolidation | 20–35 |
| B45 | C.9EF integration (merged, PR #31: docs/qa/c9ef-field-edge-integration-report.md) and C.9H packages (drafts: docs/99, docs/100, docs/101) | Done as drafts; the trial, laboratory and procurement themselves await owner decisions OA-C9H-01 to 03 | — |

## C.10.1 changes

[Report](phase-c10.1-report.md). Closed: B33 for the fleet overview; phone layout, text size and font defects.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | Partial. Priority screens 72 % (unchanged); every React file 25 % → 28 % | 15–25 |
| B33 | Operations dashboards | **Done:** fleet overview in C.10.1, the portfolio of an organisation in C.10.6 | — |
| B46 | The design prototype's values in live Operations | **Closed** in C.10.3C ([report](phase-c10.3c-report.md)): live screens start without samples; a test renders every live screen | — |
| B47 | Operations: load the whole period for charts and totals; only the latest 500 sessions were read | **Closed** after C.10.3C: `GET /v1/reports/sessions-daily` adds up every session of the period | — |
| B48 | Site sections on a phone: **closed** in C.10.3B. The screenshot gallery no longer asks for three reports that do not exist: **closed** in C.10.3C | **Closed** | — |

## C.10.2 changes

[Release readiness](c10.2-release-readiness.md). Closed: the Edge loss acknowledgement; start-up on Windows.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B49 | A refused health report: the agent says why (C.10.3B), and Energy shows Core's reason | **Closed** in C.10.5 | — |
| B50 | Edge agent: a queue damaged again before the first damage was acknowledged | **Closed** in C.10.5: each damage is its own incident | — |
| B51 | Windows and macOS: the developer tasks were tried and corrected in C.10.5 ([table](../handbook/04-local-setup.md#what-has-been-tried-on-which-system)). Left: Ctrl+C on Windows, the rest of the Core and browser tests there, and a person at an ordinary desktop | Mostly closed | 0.5, with that computer |
| B52 | HAProxy and ClamAV with updated packages, if upstream does not publish them before staging (OA-42). A trial in C.10.5 removed every high finding with one line for each image ([report](phase-c10.5-report.md#7-security-and-container-images)); a registry, the rehearsals and regular rebuilding are the work | Waiting for a decision | 1–2 |

## C.10.3A changes

[Report](phase-c10.3a-report.md). Closed: the site page's 31-day total, reports that called a period with silent days complete,
Edge facts shown as present while a gateway is out of contact, work lost when a visit is submitted.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B53 | Days without data in the charts of a facility's page | **Closed** in C.10.3B ([report](phase-c10.3b-report.md)) | — |
| B54 | One attention list for the portfolio and Maintenance | **Closed** in C.10.3B ([report](phase-c10.3b-report.md)) | — |
| B55 | Wording inside reports | **Closed** in C.10.3B: approved by the owner on 22 December 2026 ([report](phase-c10.3b-report.md)) | — |
| B56 | API document: descriptions cut off at a comma | **Closed** in C.10.3B ([report](phase-c10.3b-report.md)) | — |

## C.10.3C changes

[Report](phase-c10.3c-report.md). Closed: B46, B48.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B57 | Currency of support cases and disputes in the API (`GET /v1/support/cases`), for an operator that charges in more than one | **Closed** in C.10.4: a case answers with the currency of its payment | — |
| B58 | Transition: an emission factor for heavy fuel oil and other fuels, so that a country that burns them has power-sector CO₂ | Not built. An institution has to choose the factor; until then the figure is unavailable, with the reason | 0.5 after the decision |
| B27 | Design System 2.0 on remaining screens | Partial. Every React file 28 % → 30 % (Transition 0 % → 34 %, Driver 7 % → 12 %) | 15–25 |
| B42 | Firefox first page | 75 completed cross-browser jobs with the newer Playwright (23 December 2026, from the logs of every run since #52), no hang; before it 9 of 200. At the old rate, 75 jobs without a hang would still happen once in thirty times, so it is counted again at 100 | — |

## C.10.4 changes

[Report](phase-c10.4-report.md). Closed: B47, B57. **In which order to work:** [handbook 15](../handbook/15-developer-pathway.md).

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| A23 | A developer who has never seen Tropos does the [first day](../handbook/12-onboarding.md) without help, and writes down where the handbook was not enough | Not done. The automated rehearsals prepare for it and do not replace it | 1, plus corrections |

## C.10.5 changes

[Report](phase-c10.5-report.md). Closed: B49, B50. Mostly closed: B51. Not from the register: the scale of the bars in Transition, refusals of large files that got lost, checks that did nothing and reported success, the
advisories of 22 December.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B59 | Edge monitor: a signal when health reports are refused or stop arriving | **Done in C.10.6** (`0092`, [monitoring](../103-field-edge-staging-package.md#5-monitoring)) | — |

## C.10.6 changes

[Report](phase-c10.6-report.md), [capabilities and defects](c10.6-capability-and-defects.md). Closed: B25, B29, B33, B39, B59 and the defects N1 to N9, N11, N12, N14 to N22, N25 to N34.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | Partial. Priority screens 72 % → 74 %; every React file 31 % → 35 % (Energy 65 %, Transition 35 %, Operations 19 %, Driver 12 %). One screen at a time, when it is changed for another reason | 15–25 |
| N10 | Screens to decide requests about personal data, and for retention periods | API only | 1.5, before real personal data |
| N13 | Screens to correct a vehicle, for depots and department budgets, and to register a charger | API only | 3, before a charging pilot |
| N23 | Screen for a manufacturer connection | API only | 2, with the first pilot account |
| N24 | Accounting journal and billing statements | API only | 1, with the payment provider |
| — | Answers of the remaining 281 operations in the API document | 87 of 368 described; next are the reports, commissioning and connections of `/v1/energy` ([steps](../handbook/05-development.md#describing-the-answers-of-an-area)) | Not estimated in days: small for each area |

## C.10.7 changes

[Report](phase-c10.7-report.md). 41 defects found and corrected, none of them from this register. No new product.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B27 | Design System 2.0 on remaining screens | Partial. Priority screens 74 % → 77 %; every React file 35 % → 37 % (Energy 71 %, Transition 35 %, Operations 19 %, Driver 12 %) | 15–25 |
| B60 | Energy: daily totals kept beside the 15-minute readings. The portfolio of 120 facilities takes half a second and grows with the readings of the period ([measured](../50-performance.md#5--one-large-organisation-through-the-api-c107)) | Not needed for a pilot | 3, beyond a few hundred facilities |
| N10, N13 | Left out on purpose: a screen that erases a person's data needs REAP's rule first (OA-C963-02); N13 is not a small correction | As above | As above |

## C.10.8 changes

[Report](phase-c10.8-report.md). 28 defects found and corrected, none of them from this register. No new product.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| N10 | Requests about personal data | **Seen, not decided:** a page for administrators that reads only. Erasing is off (`PRIVACY_ERASURE`) until REAP has decided who approves it (OA-C108-02). Then: buttons, a second person if wanted, a time limit | 1–2, after the decision |
| N13 | Screens to correct a vehicle, for depots and department budgets, and to register a charger | Unchanged; belongs to a charging pilot | 3 |
| B27 | Design System 2.0 on remaining screens | Partial. Priority screens 77 % (unchanged); every React file 37 % → 38 % | 15–25 |
| — | Answers in the API document | 223 of 374 operations since C.11B (218 of 369 before), and every request body of Energy, Field and what belongs to them. **What is left belongs to products that are not in the first offering**. Next: what `live.ts` of Operations reads, then Transition | Small for each area |
| B61 | One export of everything a customer has (energy, reports, documents, equipment, work), and the removal of an organisation at the end of a contract | Not built: files one by one, and a task in the database ([108 §8](../108-first-pilot-review-package.md#8--leaving-the-pilot)) | 3–5, before the first contract ends; the rule is REAP's (D11) |
| B62 | The web servers of the applications run once each: an update interrupts them for about 5 seconds | Accepted for a private staging. A second copy of each removes it | 1–2, before a promised availability |
| B63 | Two API copies may both send the alert that the worker has stopped | Accepted: twice is better than never | — |
| B64 | The browser jobs of CI depend on the speed of Ubuntu's package server | **Done, 23 December 2026** (after C.10.8A). 8 of 204 installations needed 3 to 28 minutes instead of 35 seconds: one connection at 50 to 250 kB/s that never failed, so apt never changed the mirror. `scripts/ci-browsers.sh` limits the download to two minutes and goes on at the runner's next mirror, then ends with the cause. Tried with real apt and a server slowed down on purpose. Not taken: a cache of the packages (still needs apt when Ubuntu updates one, and can be out of date) and Playwright's container image (another system and user for every browser test, and one more image to keep current) | — |

**Totals after C.9R.** Group A about 21–40 (A22 closed). Group B about 38–63 (B36–B41 mostly waiting on owner policy).
Critical paths: private staging about 10–19 engineer-days after the Gate C decisions (scanner no longer a blocker);
first Energy pilot about 15–30 after Gates C and P.

## C.10.9 changes

[Report](phase-c10.9-report.md). Of the four small findings that C.10.8A left open, three are corrected; requests about personal data stay to read only, as the owner asked. 27 more defects were found and corrected.

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B42 | Firefox first page | 82 completed cross-browser jobs with the newer Playwright, no hang; before it 9 of 200. Counted again at 100 | — |
| B65 | Energy and Field show no privacy notice; Tropos Driver does. The version and the acknowledgement exist in the API (`/v1/me/privacy`) | Not built: it waits for a text that counsel has approved (D7) | 0.5–1, before the first customer |
| B66 | No file of a real portal has ever been imported | Cannot be done before a customer allows it ([108 §14](../108-first-pilot-review-package.md#14--what-was-still-missing-review-of-23-december-2026-c109)) | 0.5 for each kind of portal |
| B67 | Short instructions for a customer and for a technician | [Draft](../pilot/first-steps.md); names and telephone numbers are REAP's | — |
| — | The same work in engineer-hours, for a contract: private staging 76–144, first Energy pilot 40–112, before customers pay 88–160, takeover 32–40 (C.11B) | [111 §7](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours) | — |

## C.11A changes

[Register of the audit](c11a-audit-register.md), [report](phase-c11a-report.md). Nothing was added to this list by the audit that is still open, except:

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| B68 | The set-up of the database, the nightly copies and the check of a restore have never met a provider's PostgreSQL or bucket | Rehearsed on one computer; repeat in staging (lines 12, 13 and 19 of [111 §6](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order)) | in S2 |
| B69 | `apps/field/src/FieldApp.tsx` holds three screens | Divide it when Field changes after the first trial ([why not now](../handbook/11-technical-debt.md#114--the-large-files-after-the-audit-c11a)) | 1–2 |
| B65 | Privacy notice in Energy and Field | Still waits for the text of counsel. The website no longer says that every application has one | 0.5–1 |
| — | Hours with a reserve of 25 to 30 %, as the audit advises | **320–635** in place of 256–488 | — |

## C.11B changes

| ID | Item | State | Effort (engineer-days) |
|---|---|---|---|
| **B61** | One copy of everything an organisation has; leaving | **The copy is built, tested and off** ([112](../112-organisation-copy-and-leaving.md)). Leaving is rehearsed without deleting. **Open, for REAP and counsel:** what is in it, who may ask (OA-C11B-01); what is deleted and when (D11, OA-C963-02) | 1–2 to turn the copy on after the decision; deletion 3–5 after its own |
| **B65** | Privacy notice in Energy and Field | **The page, versions and acknowledgement are built;** the text is a draft and is marked as one. A draft cannot be acknowledged in production. **Open:** the approved text, and whether it has to be read first (D7, OA-15) | 0.5 after the text |
| B70 | A file that somebody uploads in Tropos Energy, or that another program sends, keeps the place in a photograph | Tropos Field removes it on the telephone ([19 §3d](../19-privacy.md)). For the others counsel says first whether it has to go: an inspection may need it | 0.5–1 |
| B71 | Readings that rc.4 may have relabelled | Named by the check before an update, not corrected ([114 §3](../114-upgrade-from-rc4.md#3--readings-whose-origin-cannot-be-proved)). rc.4 has never had real files | — |
| B72 | Capacity, reference yield and tariffs of a facility have one value for all time | A change applies to past periods too. Issued reports keep their figures, the audit log keeps both values and the form says so (C.11H). A history with dates is needed before a facility in the pilot is extended | 3–5 |
| B73 | A visit that has been started cannot change hands | It is cancelled and made again; what was recorded stays. Decide after the first field trial | 1–2 |
| B74 | Files with power (kW) every five minutes | Refused, with the reason. Build it when a real, permitted file shows the format ([report](phase-c11h-report.md#7-before-a-pilot-with-two-facilities)) | 1–2 |
| B75 | Work on chargers whose technician lost access | Energy names it (C.11H); the list of Operations does not. **A good first task** | 0.5 |
| B76 | A gateway's assignment stays with equipment that was exchanged | Until a person moves it, readings of the new device at the same address are recorded for the old one. Read in the code on 28 December 2026, not tried. **Before the first real gateway.** To decide: end the assignment with the exchange, or ask the person who records it | 1 |
| B77 | No connector brings alarms of the equipment into Tropos | The Huawei client can read them; nothing stores them. Until then the availability of inverters is "—" for every real facility ([53 §4a](../53-energy-data.md)). Store each alarm once, and from when to when they were read. Only after a real, permitted connection | 2–4 |
| B78 | Every charger is entered with the adapter of the simulator, and nothing changes that when a real one reports | `modules/network.ts`, `services/csms.ts`. No decision about data rests on it since Stage 3 ([120 §8](../120-intelligence-of-every-product.md#8--known-limits)), but the record is wrong. Set the adapter when a charging system reports the charger for the first time, before a real one is connected |
| B79 | Fleet costs counted a completed session without a price as 0 | **Closed** in Stage 5.1: complete, partly known, not known, more than one currency and a genuine zero are told apart in the vehicle, the department, the statement, the total, the screens and the download (`services/session-money.ts`) | — |
| B80 | A deactivated driver could still be assigned to a vehicle | **Closed** in Stage 5.1: refused inside the transaction that assigns; what the driver already has stays on record and the vehicle asks for another one | — |
| B81 | A comment on a report is recorded twice when its answer is lost and the person sends it again | Harmless, but it stands in the review history for good. Visits, work orders, service delegations, inspections, findings, maintenance plans, report schedules and instruments are protected since Stage 5.1 (`createOnce`, `oncePerForm`). Comments share the transaction of all steps of a report (`change` in `modules/energy-reports.ts`), which would have to take the key | 0.5–1 |
| B82 | A page that is reloaded after a lost answer has a new key | The form is empty then and the list of visits shows what was recorded. Keys of `createOnce` are never removed; whoever adds a clean-up must keep them longer than any client can retry | — |
| B83 | The programs of PostgreSQL got the address with its password on their command line | **Closed** in Stage 6A: `scripts/backup-tools.sh` takes the password out of the address and hands it over in the environment, for that one program only. Tried on PostgreSQL 16 with a password full of special characters; during a whole backup and restore no command line had it | — |
| B84 | Giving an account back to its owner has no button in Operations | The interface of the API exists (`POST /v1/users/{id}/recover`, for an administrator of every organisation the person belongs to); a developer has to send the request. **Before the first customer** | 1 |
| B85 | Somebody who is blocked only at the sign-in service keeps a session of Tropos until it ends | At most 30 days, 7 where the setting for staff is followed ([94 §6](../94-identity-and-email-activation.md#6-microsoft-entra-id)). **Until then: deactivate the person in Tropos too; that works at once.** Ask the provider again when a session is renewed | 1–2 |
| B86 | "Looked at, nobody was sent" can be written down nowhere | Found in the three simulated months: a finding that was judged harmless looks like one that nobody saw ([outcome](../pilot/simulation-outcome.md)) | 1 |
| B87 | Nobody was told before the access of a service company ends | **Closed** in Stage 6A: *Waiting for you* names it to both sides, fourteen days before (or in the last quarter of a shorter access), until a longer one is asked for. **Not** by e-mail | — |
| B88 | A missing meter reading of a charging session cannot be entered | Since Stage 5.1 nothing is charged then and a person decides, but only by a refund or outside Tropos. Needs a rule who may enter it. Before real charging | 1–2 |
| B89 | Times in the commissioning and the diagnostic summary are in UTC | They say so. The report of a facility uses its own clock | 0.5 |
| B90 | Node.js 22 is maintained until April 2027 | The image, CI, the first day and the gateway agent have to move to the next version with long support. **Before production, and in any case before April 2027.** Everything has to be tested again | 2–3 |
| — | Hours | **234–454, with a reserve 293–590** ([111 §7](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours)). B84 to B90 (52 to 76 hours) are new since then and stand beside it. Removing an organisation (24–40) stands beside it | — |

## D · Technical debt (known)

Kept in one place since C.10.4: [handbook 11 · Technical debt](../handbook/11-technical-debt.md), with evidence, a way out and
the advisories of the build tools (C9-SEC-01). One intended behaviour that looks like debt: outside production, entitlements are
reported and not enforced; staging runs `ENTITLEMENT_MODE=enforce`.
