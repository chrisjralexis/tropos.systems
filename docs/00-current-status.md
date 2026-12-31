# Tropos Systems: current status (authoritative)

**This is the one place that states where the ecosystem stands.** Phase reports and older readiness documents record history; where they disagree with this page, this page wins.

**Last updated:** 31 December 2026, after Stage 5.1 and 6A.

**Today in five sentences.** Tropos works from end to end with synthetic data, on one computer and in the automatic checks. No server exists, no customer has an account, and no file of a real portal has been read. No person outside the development
has examined it: every review so far was made by an AI. The next step is a private staging, and the first three decisions for it are the owner's ([122](122-owner-decisions.md)). No tag was made since `v1.0.0-rc.4`, and no platform was deployed.

**The last stages, all on `main`:**

| Stage | What it did | Record |
|---|---|---|
| 1 | Units, forecasts, batteries and missing readings can no longer make a wrong figure in an issued report | [record](qa/stage1-defensible-figures.md) |
| 2, 3 | Tropos answers questions from its own records, in Energy and Field together, then one in each other product. It only reads; no outside AI is active | [119](119-shared-intelligence.md), [120](120-intelligence-of-every-product.md) |
| 4 | Fourteen days of a solar review were rehearsed on a running system, with a loss and a recovery in the middle. The rehearsal of the software is complete; acceptance on a server and a pilot are not begun | [121](121-pilot-review-rehearsal.md) |
| 5 | All of it was examined again by roles that had not built it: recovery, every product, the first day of a developer, the screens. What they found is corrected | [121 §7](121-pilot-review-rehearsal.md#7--how-far-the-rehearsal-can-be-believed), [products](qa/stage5-regression.md), [screens](qa/stage5-end-user-review.md), [staging](107-staging-readiness.md) |
| 5.1 | What is not known no longer counts as zero, in charging, fleets, reports and tariffs. One form makes one visit. A restored system stays closed until a person has accepted it | [missing data](qa/c9-calculation-verification.md#5-missing-information-review-of-31-december-2026), [recovery](58-operations-runbook.md#3--restore-procedure) |
| 6A | Private staging prepared: two commands that check and rehearse it, a guide for Microsoft Entra ID, a watch over the server. Three months of two invented customers. The candidate `1.0.0-rc.5` put together for the owner's approval | [staging](107-staging-readiness.md), [simulation](pilot/simulation-outcome.md), [approval package](../release/approval-v1.0.0-rc.5.md) |

What happened before, phase by phase: [history](00-history.md).

**Where the code is:**
1. **Release candidate `v1.0.0-rc.1`** — immutable tag at `2392b27` on `main` (C.9R/C.9V content). Not deployed.
2. **Release candidate `v1.0.0-rc.2`** — immutable tag at `609fed3` on `main`, made by the owner on 22 December 2026 after every check passed on that commit ([release readiness §11](qa/c10.2-release-readiness.md#11-nomination-22-december-2026), OA-C102-02). Never deployed, and not to be deployed: it has serious errors that are corrected since.
3. **Release candidate `v1.0.0-rc.3`** — immutable tag at `12a39fd` on `main`, made by the owner on 23 December 2026 after every check passed on that commit ([notes](../release/notes/v1.0.0-rc.3.md), [release readiness §15](qa/c10.2-release-readiness.md#15-nomination-of-100-rc3), OA-C107-01). It is rc.2 plus C.10.3C to C.10.7. Never deployed, and not to be deployed: the Node.js in its image is behind a security release, and some figures and imports are wrong ([why](../release/notes/v1.0.0-rc.4.md#why-not-rc3)).
4. **Release candidate `v1.0.0-rc.4`** — immutable tag at `a1ce372` on `main`, made by the owner on 23 December 2026 after every check passed on that commit ([notes](../release/notes/v1.0.0-rc.4.md), [release readiness §16](qa/c10.2-release-readiness.md#16-nomination-of-100-rc4), OA-C108A-02). For private staging only. No image is published and nothing is deployed. It is rc.3 plus C.10.8 and C.10.8A ([CHANGELOG](../CHANGELOG.md)). Schema head `0096_closed_facility_rollback_guard.sql` (81 migrations). rc.3 runs on it, with its errors; rc.2 is refused once a facility has been closed ([42](42-deployment.md#from-100-rc4-back-to-100-rc3)). **No image can be published at present:** one high finding in Debian's `libc6` has no correction (OA-C105-01). Every pull request was merged with all eight checks passing. [What each merge since `rc.1` contained, and how `main`'s own runs went](00-history.md#merges-from-rc1-to-rc4).
5. **Version `1.0.0-rc.5`** — set on `main`, **not tagged**: the tag is the owner's decision ([notes](../release/notes/v1.0.0-rc.5.md), [release readiness §17](qa/c10.2-release-readiness.md#17-nomination-of-100-rc5), OA-C11A-01). It is rc.4 plus everything on `main` since: C.10.9 to C.11I and the five stages above.
6. **Staging and commercial releases** — none exist. What is done and what is missing: [staging readiness](107-staging-readiness.md).

**What exists on the internet, last looked at on 28 December 2026.** Two sets of files. **No customer platform:** neither has an account, a database or a customer's data.

| | State | Where, which revision | Evidence |
|---|---|---|---|
| 1 · Corporate website, <https://tropos.systems> | **Online** since 24 December 2026 ([106](106-website-publication-runbook.md)) | Netlify, by hand. `a9fd3e0` (C.11H) | The independent audit of 28 December: `version.json` names this revision, the pages answer. **The result of the check from outside for it is not recorded** (24 December: 33 of 36) |
| 2 · Public demonstration, <https://demo.tropos.systems>: Experience Centre, and Energy to try with invented data | **Online** since 25 December 2026, published by the owner ([115](115-public-demonstration.md)) | Cloudflare Pages, by hand, project `tropos-demo`. `a9fd3e0` (C.11H) | The owner's word of 25 December, the DNS record, and an observation of 26 December. **The result of the check is not recorded yet** |
| 3 · Demonstration of all applications (`npm run demo`) | On a developer's own computer only, never on the internet | The revision checked out | Runs in every release check |
| 4 · Private staging | **Not deployed:** no server, no account ([107](107-staging-readiness.md)) | | |
| 5 · Production, for customers | **Does not exist** | | |
| Version `1.0.0-rc.5` | Prepared on `main`; **no tag**, no published image | | [approval package](../release/approval-v1.0.0-rc.5.md), [release readiness §17](qa/c10.2-release-readiness.md#17-nomination-of-100-rc5) |

The computers on which Tropos is developed by Claude cannot open these addresses. Whoever looks next, runs both checks and writes the date, the revision and the result into this table:

```bash
node apps/website/scripts/check-site.mjs https://tropos.systems --www www.tropos.systems
node tools/public-demo/check.mjs https://demo.tropos.systems
```

**Which code a demonstration is running:** `npm run demo` prints the git revision and every component version. The API reports it at `http://localhost:4000/v1/meta` as `"build"`; the Experience Centre shows it at the top.

## Products

| Product | What works (tested) | Simulated or not connected | Not built |
|---|---|---|---|
| **Tropos Core** (API, PostgreSQL with RLS) | Tenancy and RLS; **database TLS required in staging and production (C.9.0)**; **resolved deployment configuration validated in CI (C.9.0)**; invitations (organisations and Transition) with renewal; roles; audit; entitlements; jobs with retry and failure view; **transactional message outbox** (encrypted invitation links, retries, rate limits, admin view); server-side OIDC sign-in through the web servers, tested in a browser with a mock IdP; backup and restore verified; container images; OpenAPI contract and privileged-path inventory enforced by tests | Development sign-in in the demo. A production identity provider is not selected. **C.9.4:** document uploads are idempotent (Idempotency-Key). E-mail provider **off**: an **SMTP reference adapter (C.9.0)** exists, tested against a fake server only | A chosen e-mail provider, bounce webhook (doc 77) |
| **Tropos Operations** | **First tariff of a site published from the UI (C.9.0)**; platform AI controls (budgets, removal, usage resolution); invitation acceptance in the browser (C.7.5); messages panel for platform administrators; charging network, sessions, tariffs, disputes and refunds (simulated payments); support cases with assignment, history, resolution and stale-update protection; charger maintenance from alarm to closed work order; fleet (vehicles, CSV import, assignments, readiness); organisation onboarding, subscriptions, users and roles; **C.10.1:** a fleet overview that starts with the vehicles needing a person; **C.10.3C:** live screens start without the prototype's values (tested on every screen), amounts in the recorded currency, support replies that reach the driver; platform console (approvals, incidents, jobs); reporting consent; Getting started checklist; **C.10.6:** the portfolio of an organisation, an audit log that Core filters and pages | Chargers (simulator; CSMS frames ingested); payments (sandbox). **C.9.4:** saved, versioned advisory fleet plans with accept/reject and audit (advice only) | Host revenue-share onboarding |
| **Tropos Energy** | **C.9.6.3:** controlled report lifecycle with two-person approval and customer acknowledgement; portfolio maintenance and due-date view. Monitoring, analytics with KPIs checked against [cases worked out by hand](samples/energy/reference/README.md); **one rule for every figure, and a source for each channel, since C.11A** (before that, an import could change the stated origin, and chart and headline could differ), **Energy Copilot card (C.9.0, demo model)**, reports with sign-off, work orders with an enforced lifecycle, inspections, documents, **reporting consent for Energy-only customers (C.7.4)**, accessibility at all swept widths; **C.10.6:** closing and reopening a facility by two people, acceptance of replaced equipment, a maintenance plan can be stopped | Vendor connectors built read-only and off (Huawei; SolarEdge, Victron, Fronius simulated). **C.9.4:** commissioning checklist and two-person operational acceptance | Weather-adjusted performance; live connector verification (pilot P1, [91](91-pilot-packages.md)); Solis, Sungrow, Growatt, Sigenergy planned |
| **Tropos Driver** (Expo; web build tested) | Charging journeys, wallet, map, garage, notifications, interruption messaging; **C.9.4:** charging summary with honest provenance (SIMULATED, missing readings and unpriced sessions shown), manual home-charging log; **C.10.3C:** reports with the operator's answer, wallet activity | Payments, OEM telematics | Native device testing and store builds; referrals; car-derived analytics; connected home chargers |
| **Tropos Transition** | Submissions with validation; review, approval and publication by different people; MRV indicators with a verification matrix; NDC tracker; **C.10.3C:** dashboards of four synthetic countries and a comparison of two to four, from published and shared data only; jurisdiction onboarding; institutional invitations **with an identity provider for brand-new users, renewal and e-mail (C.7.2–C.7.3)**; commercial contributions (disabled by default) | Synthetic demonstration jurisdictions only. **C.9.4:** fiscal-year conventions (calendar default, publisher-recorded) and electricity-system lifecycle | Network losses and demand indicators; an institution's approved methodology |
| **Tropos Intelligence** | AI gateway: budgets, reservations, alerts, emergency switch, metadata-only metering; **C.9.0 fixes AI-01–AI-06**; **Anthropic adapter (off)** tested against a mock server; **C.10:** the model only chooses among statements Tropos wrote ([ADR-0011](adr/0011-ai-chooses-tropos-writes.md)), with a blocking [evaluation on synthetic data](105-intelligence-evaluation.md); **C.10.6:** an answer stands under its own question and names what has no value | In-process mock model (demo only). No real model has been evaluated | Any approved external AI use (OA-16, OA-17, OA-31); engineering review of the statements (OA-C10-01); per-model settlement for fallbacks |
| **Tropos Field** (C.9F.1, C.9EF; alpha) | Visits under work orders with an enforced lifecycle; customer-approved, expiring service delegations; Field Mobile (installable web app) with offline work packages, operation-based sync (applied / duplicate / conflict / rejected / quarantined, never last-write-wins), observations, measurements with instrument calibration evidence, evidence upload with scanning, time entries (no rates or pay); supervisor review in Energy, **with visits planned, assigned and reviewed by name and with their evidence (C.10.1)**; Edge diagnostic sessions inside visits; **C.10.6:** hours without a connection and their decision, a register of instruments with certificates | Development sign-in only in the demo | Native build (C.9F.2 decision after the employee trial, docs/99); background sync; validated secure device storage |
| **Tropos Edge** (C.9E.1, C.9EF; laboratory alpha) | Gateway identity (Ed25519, typed-fingerprint approval, signed requests, replay protection); read-only agent (writes refused in code); bounded store-and-forward with reported data loss, forgotten only when Tropos Core's receipt names it (C.10.2); telemetry protocol 1 (idempotent); Edge & connectivity in Energy; descriptive before/after diagnostics; controlled "Edge diagnostic summary" report; **C.10.6:** an alert when a gateway's health reports are refused or stop arriving | Equipment is the **synthetic simulator** only; one synthetic profile | Any real equipment profile or physical interoperability (bench tests docs/100); signed packages and updates (C.9E.4); merge into energy intervals |
| **Corporate website** | **C.10.6:** ten kinds of page for seven products and what they share, with a status for every capability; real pictures of the demonstration with [recorded origin](../apps/website/assets/PROVENANCE.md); no script, cookie or form. **C.11F:** rewritten for its readers ([editorial guide](handbook/17-editorial-guide.md)), cards that open as a whole, pictures that enlarge, an example in six stages, and four addresses for enquiries. A preview build that search engines must not list, and a publication build for `tropos.systems` ([106](106-website-publication-runbook.md)). **Online on `tropos.systems` since 24 December 2026** ([106](106-website-publication-runbook.md)) | Delivery of email to the four published addresses is for the owner to test ([106 §11](106-website-publication-runbook.md#11--the-addresses-for-enquiries)) | Review of the legal texts (OA-15), a written permission for the domain (OA-09) |
| **Cross-product reporting** | Consent, aggregation with disclosure control (C.6.0; revisions frozen by default, consent revalidation and response metadata controls in C.7.1), review, interfaces (C.6.3, Energy C.7.4) | **Disabled by default; production refuses it** | An approved disclosure policy; a revision policy; legal agreements |

## How ready: seven different questions

A yes to one of them is not a yes to the next. No percentages: they would hide what nobody has tried.

| Question | Answer on 31 December 2026 | What it rests on |
|---|---|---|
| **Is the software correct?** | No known serious error is open. It is not proven free of errors | Tests, reference cases worked out by hand, and reviews by AI in different roles. **Each review so far found errors that the ones before had missed:** the last one 31, one of them serious in access ([record](qa/stage5-regression.md)). No engineer has checked the figures |
| **Can it be demonstrated?** | Yes, with synthetic data. Energy also publicly, on <https://demo.tropos.systems> ([115](115-public-demonstration.md)) | `npm run demo`; journey A shows the first offering from end to end; every screen at five widths |
| **Is the software ready for a private staging?** | Yes, as a **new candidate** with the corrections. rc.4 does not have them, `1.0.0-rc.5` does; it has no tag yet | Rehearsed from the empty server to the recovery on one computer and in CI |
| **Is there an infrastructure?** | **No.** No server, no account, no published image; the domain is registered | [107](107-staging-readiness.md): 0 of 10 steps |
| **Has somebody independent examined it?** | **No person has.** Every review was made by an AI | [109](109-independent-assessment-packages.md): seven packages, none carried out |
| **Is it ready for a real customer?** | **No** | Needs an accepted staging, an engineer's check, agreement and privacy notice, a provider for e-mail (nobody can be invited without it), a trial of Field |
| **Can it be sold?** | **No** | Needs a pilot that succeeded, a penetration test, contracts, support |

## External dependencies outstanding

1. A production identity provider, with MFA for privileged roles.
2. Owner-controlled hosting, with backups verified in that environment.
3. An independent penetration test.
4. Privacy, data-protection and legal approvals, including any commercial-to-government data sharing.
5. Institutional approval of reporting methodology and disclosure policy.
6. Real charger (CSMS), inverter and vehicle integrations, under authorised test plans.
7. Payment provider selection and verification.
8. Native mobile builds and device testing (Expo v57 review).
9. Operational ownership and incident response.
10. Customer pilot acceptance testing.

## Where to look

| Need | Document |
|---|---|
| Start developing | [handbook/README.md](handbook/README.md) |
| Run a demonstration | [demo-guide.md](demo-guide.md) |
| What only the owner can decide; what remains, by who can do it | [122](122-owner-decisions.md), [part 5](122-owner-decisions.md#5--everything-that-remains-by-who-can-do-it) |
| Set up private staging | [110](110-private-staging-one-page.md); what is missing: [107](107-staging-readiness.md) |
| Take Tropos over as a developer | [111](111-developer-takeover-package.md) |
| Prepare a pilot with two facilities | [kit](pilot/two-facility-kit.md), [108](108-first-pilot-review-package.md) |
| What an outside professional should examine | [109](109-independent-assessment-packages.md) |
| Open defects and their history | [qa/consolidated-defect-register.md](qa/consolidated-defect-register.md) |
| Remaining work with estimates | [qa/remaining-developer-work.md](qa/remaining-developer-work.md) |
| Progress by phase and how to resume | [qa/development-progress.md](qa/development-progress.md) |
| Staging budget, identity and e-mail, integration activation | [93](93-infrastructure-schedule-and-budget.md), [94](94-identity-and-email-activation.md), [95](95-integration-activation-register.md) |
| Owner actions (single register) | [qa/owner-action-register.md](qa/owner-action-register.md) |
| Owner's domain and hosting guide | [90-owner-domain-and-hosting-guide.md](90-owner-domain-and-hosting-guide.md) |
| Pilot packages (all products) | [91-pilot-packages.md](91-pilot-packages.md) |
| Roadmap with dependencies | [89-roadmap-c9-to-e.md](89-roadmap-c9-to-e.md#dependency-graph-c90) |
| E-mail and messages | [77-transactional-communications.md](77-transactional-communications.md) |
| Cross-product reporting methodology | [75-cross-product-reporting.md](75-cross-product-reporting.md) |
| Pilot pathways | [76-pilot-pathways.md](76-pilot-pathways.md) |
| Integrations and their verification level | [82-api-guide-and-integration-register.md](82-api-guide-and-integration-register.md) (supersedes 54) |

**Historical documents** besides the [history](00-history.md), superseded and kept for the record:
- `63-feature-readiness.md` and `65-phase6-roadmap.md` (Phase 6);
- `54-integration-register.md` (use 82);
- the "Readiness summary" of `qa/c7-pilot-readiness-matrix.md` (use the [C.9.0 product assessment](qa/phase-c9-report.md#3-product-by-product-assessment));
- the phase reports.

Use this page, the remaining-work register and the owner action register instead.
