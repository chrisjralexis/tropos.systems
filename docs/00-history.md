# How Tropos got here, phase by phase

**History. Nothing here says how things are today:** that is on [the status page](00-current-status.md). These paragraphs stood there until 30 December 2026. They are kept as they were written, newest first, so an older one
may contradict a newer one, for example about percentages, a private repository or the branch `release/1.0`.

## As it was summed up on 30 December 2026

**Last updated:** 30 December 2026. **Stage 1 corrected four findings about issued figures: units, forecasts, batteries and missing readings** ([record](qa/stage1-defensible-figures.md)). It is on `main` (#121); the public demonstration shows the figures of before. **Stage 2 lets Energy and Field share one finding, from the readings to the site and back** ([119](119-shared-intelligence.md)): on `main` as well (#122), on synthetic data, with external AI off. **Stage 3 gives each of the other five products one read-only question of that kind** ([120](120-intelligence-of-every-product.md)): on `main` (#123). **Stage 4 rehearsed a fourteen-day solar review on a running system, with a loss and a recovery in the middle** ([121](121-pilot-review-rehearsal.md)): on `main` (#124). **Stage 5 examines all of it again.** Its first result: a recovery that a role with its own scenarios tried to deceive, and corrections to the tools that had believed too much ([121 §7](121-pilot-review-rehearsal.md#7--how-far-the-rehearsal-can-be-believed)). The rehearsal of the software is complete; private staging and a pilot are not begun. **C.11I corrected what a second independent audit found: the origin of imported readings, the availability of inverters, and hours that depended on the time zone of the computer** ([register](qa/c11i-audit-register.md)). Before it, **C.11H integrated an independent debugging exercise (Energy imports and hourly values) and corrected what goes wrong when Tropos runs for months: plans, schedules and equipment that outlive people and interruptions** ([report](qa/phase-c11h-report.md)). Before it, **C.11G** gave the website the line "Energy and mobility intelligence" and a public page for partners and investors ([report](qa/phase-c11g-report.md), [118](118-partner-information-room.md)). Neither the website of C.11G nor that of C.11H is reported as uploaded. No version, tag or deployment was made.

## C.11C in one paragraph

No new product. Every product was used through its interface with invented people and synthetic data, and figures were recalculated apart from Tropos: no difference. Sixteen faults were found and corrected; the serious ones were that a
person's copy given in parts could join two states, that invitations did not follow every later decision about access, and that a technician whose work was sent back did not see why. Four small points stay, with the reason.
Tested by its developers; no person outside the development has tried it, and more testing by the same hands would find little. Next is the server, a developer, and people with real telephones and files.

## C.11B in one paragraph

No new product. The first customer was rehearsed in the screens with invented people: seventeen steps, from the organisation to the farewell. What stood in the way was corrected; the most serious
errors were that a photograph from a telephone carried the place where it was taken, and that in production the first administrator of an organisation would have got no invitation. An organisation can take all
its records along (built, off until REAP decides), and Energy and Field show a privacy notice (a draft). The update from rc.4 was tried with records that rc.4 had made: no figure in kilowatt-hours and no issued report changed.
These corrections are on `main`, not in rc.4. Developer-verified; no customer and no person outside the development has tried it.

## C.11A in one paragraph

No new product. An independent audit by an automated reviewer reported nine findings, three of them high: an import could change the stated origin of a figure, chart and headline could
differ, and a customer's approval made in the evening began the day after. All nine could be reproduced. Seven are resolved, two in part (the database set-up has not been tried with a
provider, the large files stay large). Beside them about twenty more errors were found and corrected. The website's statements were corrected, and it names the first service. Developer-verified; no person outside the development has validated it.

## C.10.9 in one paragraph

No new product. Of the four small findings left open, three are corrected; requests about personal data stay to read only until REAP has decided. 27 more defects
were found and corrected. The most important one was in the first offering: a report for a customer whose data comes from a file called the readings "received telemetry" and "measured".
A person can download the copy of their own data in Energy and Field too. 218 of 369 operations of the API describe their answer. For a professional developer there is
[one package](111-developer-takeover-package.md): the job, the way to private staging in order, hours, results that can be checked, the first 30 days. **Recommended: go for the preparation of a
private staging, no-go for a deployment today** ([report](qa/phase-c10.9-report.md)). These corrections are on `main`, after the tag of rc.4. Developer-verified; nobody else has validated it.

## C.10.8A in one paragraph

No new product. An independent assessment by an automated reviewer (Codex) reported eight findings in imports, fleet and the pilot
comparison. All were real, all are corrected, and so are eight more that lay beside them. The most important one was not in an import: a
plant that gave 60 % of what it should was shown as 20 % above it, when its portal writes no rows at night. The way to a private staging
stands on one page and was followed once with real containers ([110](110-private-staging-one-page.md)). `main` carries `1.0.0-rc.4`
([report](qa/phase-c10.8a-report.md)). Developer-verified; no person outside the development has validated it.

## C.10.8 in one paragraph

No new product. The staging files run with their real settings on one machine, twelve failures were made on purpose, and the system
came back on a new database server and an empty bucket; CI repeats it. Two invented customers went from the contract to the accepted
report. 28 defects were corrected, among them sign-outs after a short failure, a restore that stopped on a new server, silence when the
worker stopped, and readings of a real customer that Energy would have called synthetic. `main` has 81 migrations (`0096`: a version that shows a closed facility as
operating is refused). For the owner: what a first pilot has to decide ([108](108-first-pilot-review-package.md), draft, not approved), and
seven assessments by others ([109](109-independent-assessment-packages.md), none has taken place). **There is no staging system and no
customer** ([report](qa/phase-c10.8-report.md)). Developer-verified; nobody else has validated it.

## C.10.7 in one paragraph

No new product. What C.10.5 and C.10.6 built was tried again with the intention to break it: 41 defects, 13 of them serious, each
corrected with a test. Figures and records now keep their meaning when a facility closes, equipment is replaced or a gateway was
silent; open work is never cut from a list; the evidence for invoices measures whole days; only the customer can say that the customer
accepted a job, and of two decisions at the same moment one is kept; what an operator types about a station is text on a driver's map. The slowest answers for a large organisation are up
to 90 times faster with the same figures. Every operation of the API is tested without a sign-in, by a driver, and with broken input ([report](qa/phase-c10.7-report.md)).
Developer-verified; nobody else has validated it.

## C.10.6 in one paragraph

Every action in the seven products was listed and tried: [what works, with what, and what was wrong](qa/c10.6-capability-and-defects.md).
All applications now move between screens in one way, keep the reader's place on the way back, and never show one organisation's
figures under another's name. New: two people close or reopen a facility; replaced equipment has its own acceptance; technicians
record hours, and instruments have certificates; an operator is alerted when a gateway's reports are refused or stop; Operations
has the portfolio of an organisation. The website is rebuilt for seven products and prepared for `tropos.systems`, not published
([106](106-website-publication-runbook.md)). [Report](qa/phase-c10.6-report.md), [what the owner can try](qa/c10.6-owner-testing-guide.md).
Developer-verified; nobody else has validated it.

## C.10.5 in one paragraph

No new product. A gateway whose storage is damaged twice reports both, and Energy shows why Tropos Core refused a report. In
Transition a share fills its part of 0 to 100 %. The developer tasks were tried on Windows and macOS and corrected; two commands had done nothing there and reported success.
The answers of the Edge interface are described and tested. An rc.2 database with data was upgraded and taken back both ways
([report](qa/phase-c10.5-report.md)). Developer-verified; nobody else has validated it.

## C.10.4 in one paragraph

Preparation for a developer who takes over; no new product. The handbook describes today's system and has a guide for every
product; every document is classified as current, generated, plan or historical. A review of the whole code corrected what was
small and certain, and recorded the rest ([11](handbook/11-technical-debt.md)). Contract tests hold every future payment, charging
and equipment adapter to the same rules. The first day was rehearsed in fresh copies, with the times and what went wrong
([report](qa/phase-c10.4-report.md)). **An automated rehearsal does not replace a person who tries it for the first time.**

## C.10.3C in one paragraph

Operations no longer starts a live screen from the design prototype, so a missing value cannot look real. The amounts, the
energy flow, commands and disputes that said something untrue were corrected, and an operator's reply now reaches the driver
([report](qa/phase-c10.3c-report.md)). A signed-in driver no longer sees values of the design demo, a finished payment is never
shown as failed, and reports can be followed to their answer. Transition shows Grenada, Barbados, Saint Lucia and Jamaica with
invented data, and compares two to four of them: only what each country published and shares, with the reason wherever a value is
missing, and without a ranking. The scorecard is in the report; nobody outside the project has validated any of it.

## C.10.3A in one paragraph

Energy, Field and Edge were used as five different people would. Five things that could mislead were corrected: a report that
called a month with silent days complete; a site that showed 31 days as 30; "No action needed" above waiting work; a gateway
out of contact whose equipment still "answered"; and a visit whose typed findings were lost on submission
([report and scorecard](qa/phase-c10.3a-report.md)). Developer-verified; nobody else has validated it.

## C.10.2 in one paragraph

Stabilisation, no new product feature. An independent review found that the Edge agent could forget lost readings after an
incomplete answer; it was reproduced and corrected ([docs/98 §4.3](98-field-edge-contracts-and-plan.md)). `npm run demo`
starts on Windows, and Expo started in the wrong folder says so ([handbook §4.2](handbook/04-local-setup.md#windows-powershell)).
A disposable copy of staging was rehearsed in CI. The [release-readiness record](qa/c10.2-release-readiness.md) says what a
second candidate would contain, and recommends waiting for C.10.3A: a customer report could call a period complete when
days were missing. Three third-party images have high findings. A [worksheet](qa/c10-engineering-review-worksheet.md) is ready for REAP's engineering lead; no review has happened.

## C.9I in one paragraph

`npm run demo` now runs every product: Energy, Operations, Driver, Transition, **Field Mobile** (:5177) and an **Edge
laboratory** (synthetic simulator, a gateway enrolled and approved by fingerprint, its read-only agent, and a local uplink
that `npm run demo:edge -- offline|online` switches). The launcher reports versions, revision, port conflicts and health,
prepares journey fixtures through the API (a customer-approved delegation and an assigned visit), and stops only what it
started. The Experience Centre adds Field, Edge and Intelligence cards and guided journeys, six since 22 December 2026 (F Intelligence, with the in-process test model; A asset management, B
service visit with offline conflict, C Edge-assisted diagnostics, D e-mobility, E institutional transition). A combined
Field–Edge Playwright journey with the real agent and simulator now exists. Field Mobile disables submission while a
diagnostic session is open; Energy deep links open Field work as the service manager or field supervisor. Local results
only; see the [C.9I report](qa/c9i-ecosystem-experience-report.md).

## C.9V (Package A) in one paragraph

Release governance and version management, no new product features. Versions are now formal:
- `release/compatibility.json` records the ecosystem and component versions;
- `release/required-checks.json` is the one list of required CI jobs (eight since the Core API PGlite tests got their own job after C.9E.1). The publication gate enforces it, including
  the malware scanner rehearsal that the old gate missed (VG-01);
- `npm run check` and CI verify versions, the lockfile, the schema head, the API contract fingerprint, the changelog,
  Driver build numbers and the inventory (VG-06).

The API and worker now run as a **separate runtime database login** that owns nothing (0068, `tropos_system`). Staging
and production refuse to start as the schema owner (VG-04, B40 closed).

The one current release procedure is [docs/96](96-release-governance-and-procedure.md) (VG-05).

Prepared for the owner, and **nothing executed**:
- the repository protection package (VG-03);
- the branch register (VG-08: every branch is contained in `release/1.0`);
- the approval package.

Field and Edge were designed in C.9V ([ADR-0009](adr/0009-tropos-field.md), [ADR-0010](adr/0010-tropos-edge.md),
[docs/98](98-field-edge-contracts-and-plan.md)) and have since been implemented on `main` (C.9F.1, C.9E.1, C.9EF; see the Products table).

Repository governance (read back 22 Dec): **public** since 21 December, rulesets enforced on `main` (pull requests only, all **eight** required checks, branches up to date, no bypass, no force-push or deletion), historical branches and `v*` tags protected. GitHub secret scanning and Dependabot alerts are free for a public repository and can be switched on by the owner; CI scans meanwhile ([approval package §3](qa/c9v-owner-approval-package.md)).

CI-C9R-01 remains a recorded residual risk, with new diagnostics. Professional report issue stays gated (VG-07).

## C.9R in one paragraph

* **Release candidate 1.0.0-rc.1, prepared for owner acceptance** (not merged, tagged, published or deployed).
* **Security closure:** evidence disposal now needs a database custodian login, a reference, a reason and two people
  (0066; the application role could previously unlock it); report free text classified — internal reasons for staff,
  customer notices for financial viewers, restricted viewers see status only (0067); earlier issued revisions open as
  unchanged originals with their current status; acknowledgement wording states what it records and what it does not;
  destructive orphan deletion off outside development; **ClamAV candidate digest rehearsed in a new CI job** (signatures,
  EICAR, fail-closed, restart) and adopted as the staging default.
* **Maintenance:** recurrence per physical unit; every figure states its time window; facility filters in SQL; measured
  to 1,000 facilities / 20,000 work orders (< 0.3 s locally).
* **Prepared for the owner:** staging runbook, budget scenarios (prices unverified since 9 Dec), secrets register,
  monitoring and incident plan, proposed approval matrix, commissioning, retention and SLA policies, Energy pilot pack
  with reconciliation template and unit-economics assumptions. New owner decisions OA-C9R-01 to 03.
* **Not done:** staging, real IdP, independent penetration test, physical devices, manual accessibility; repository
  still public; capability inventory unchanged.

## C.9.6.3 (and C.9.6.2) in one paragraph

* **Controlled engineering reports (migrations 0064, 0065):** draft → review → approval by a *different* person →
  issue → supersede or withdraw, enforced in the API and the database. Approval is bound to the exact renderings the
  reviewer previewed; customers accept or dispute only the stored document they opened; restricted viewers never see
  financial values or full digests; schedules create drafts only and pause if their preparer loses authority; snapshots
  are consistent; commissioning acceptance summaries are a controlled report kind; evidence relied on by an accepted
  record cannot be deleted or altered, and a reviewed disposal is logged permanently. Approval in software is not
  professional sign-off (OA-C963-01).
* **Product:** Energy portfolio **Maintenance and due-date performance** workspace (overdue, due soon, attention queue,
  filters; no SLA claimed, OA-C963-03); site overview answers "in service" and "generating now" separately; Operations
  labels synthetic figures SIMULATED; Transition executive dashboard reading order; controlled report samples; validated
  gallery (166 screens at `a7cf93e`).
* **Assurance:** storage deletes need 90 s of lease left and recovery waits 2 min after a lapse; populated 0063 → 0065
  upgrade and backup drill verified on PostgreSQL 16; bundle sizes within budget (Energy +5.8 %).
* **Not done:** ClamAV image still a deployment blocker (a 0-HIGH candidate digest is identified but not rehearsed,
  OA-42); S3 deletion refused (OA-C961-02); retention periods, approval matrix and SLA await the owner (OA-C963-01..03);
  no physical-device or manual accessibility testing; capability percentages unchanged.

## C.9.6.1 in one paragraph

* **Release-candidate fixes (migrations 0060 amended, 0062, 0063):** a populated 0059 database now upgrades (0060 had
  never been applied persistently; [evidence](qa/c9.6.1-migration-0060-amendment.md)); a facility registered as planned
  stays so permanently and its legacy attestation can no longer be confirmed; unscanned evidence is final only in
  development and test; acceptance refuses failed or untested items; orphan deletion is bound to the object's identity,
  written to a durable ledger before the store is called, recovered by inspection only, and refused on S3 until the
  provider is verified (OA-C961-02).
* **Product:** Energy site-at-a-glance and filters that survive the return trip; reports that say *not applicable* and
  *not assessed* instead of 0; Operations operator overview and charging schedule rebuilt on Design System 2.0 with a
  scaled revenue chart and table alternatives; Driver chart shows the whole chosen period and keeps design samples in a
  collapsed future section; Transition shell split into modules; website leads with customer questions; launcher offers
  `npm ci` only when dependencies are the sole problem; validated screenshot gallery.
* **Not done:** Design System adoption is 72 % on the 13 priority screens and **16 % across every screen** (new,
  comprehensive measure), far from 85 %; Transition executive dashboard and fleet/enterprise dashboards not rebuilt;
  no physical-device or manual accessibility testing; ClamAV image remains a deployment blocker; capability percentages
  unchanged.

## C.9.6 in one paragraph

* **Integrity (migrations 0060–0061):** a commissioning date is cleared only by a two-person correction and never
  moved; decided commissioning records are immutable; legacy attestations need a second person and cannot be used for
  facilities registered as planned; evidence must pass the malware scan before submission and acceptance; one lock
  order prevents conflicting outcomes (tested on PostgreSQL). Orphaned files are removed only through a stored,
  time-limited review approved by a second platform administrator, with upload claims and per-key re-validation.
* **Product:** Energy portfolio workspace (attention queue with evidence, operating vs planned capacity, filters);
  sample report gallery generated by the engine and a document-control block in every report; storage reconciliation
  console; Driver analytics period selector and stale-response protection; console styles on design tokens.
* **Owner testing:** `node scripts/preflight.mjs` (changes nothing), `start-tropos-demo.command` for macOS,
  `npm run demo -- --open`, Experience Centre "New in C.9.6", [setup guide](qa/c9.6-owner-setup-and-testing-guide.md).
* **Not done:** Design System adoption reached 62 % of priority-screen patterns, not the 85 % target; Operations and
  Transition dashboards were not rebuilt; no physical-device or manual accessibility testing; ClamAV image remains a
  deployment blocker; capability percentages unchanged.

## C.9.4 in one paragraph

* **Product:** five additive migrations (0054–0058).
  * Driver analytics no longer turn unknowns into zeros or call sandbox data measured. Drivers get a manual home-charging log.
  * Operations saves versioned advisory fleet plans (B21).
  * Energy records commissioning with two-person acceptance.
  * Transition supports institution-recorded fiscal years and retired electricity systems without losing history.
  * Core uploads are idempotent.
* **Security and release:** OS-patch provenance manifest checked in CI; HAProxy-aware rolling restart; fresh third-party scans (OA-42).
* **Governance:** optional tool attribution off for future commits and PRs; `CONTRIBUTING.md`; release-history proposal with a verified squash demonstration (OA-41).
* **Capability (built and tested, §3 of the report):** Core 83 %, Transition 80 %, Operations 73 %, Energy 67 %, Driver 67 %, Intelligence 60 %.
* **Still not deployed.** Next: OA-38, OA-03 and OA-41 now; then Gate B.

## C.9.3 in one paragraph

* **Release blocker resolved:** Debian security updates are applied at build time to the distroless base's own packages, so the CI-built image scans with **0** HIGH/CRITICAL findings. No exception was used.
* **IP protection:** the release workflow no longer passes the image archive through public Actions artifacts.
* **Reliability:** two API replicas behind a private HAProxy. Rehearsed: rolling restarts with 0 errors under load; a replica kill affects only in-flight requests.
* **Authentication:** the C.9.2 restart 401s were explained and fixed.
* **Readiness** checks every migration and its checksum.
* **Owner testing:** the demo is isolated from real credentials and verified from a fresh clone. There is an owner browser guide and an acceptance checklist.
* **Driver:** a measured charging summary.
* **AI:** answers are withheld if the requester loses access mid-request.
* **Not deployed: Gate C (accounts) is still pending.** Next: OA-38 (owner test) and OA-03 (make the repository private) now; then Gate B; then the [C.9.3 deployment plan](qa/c9.3-deployment-execution-plan.md).

## C.9.2 in one paragraph

* **Release candidate, approval-ready:**
  * the runtime image is **distroless** (1.05 GB → 320 MB, server-only dependencies, digest-pinned);
  * the nine OS findings that needed an exception decision are **gone**, so OA-32 is superseded and **no exception was approved**;
  * one HIGH (glibc) remains, with an upstream fix: the base-digest refresh is engineering task A14;
  * publication now **promotes the tested image**;
  * the release gate verifies the exact workflow, repository, commit and attempt.
* **Deployment:**
  * the managed-database CA is delivered as a secret;
  * Cloudflare and proxy trust are validated together;
  * a schema-compatibility policy (migration 0053) replaces "any newer schema is fine";
  * graceful drain removes 500s on restart;
  * a coordinated DR rehearsal (database + objects + configuration) restored a destroyed stack, with every hash and the audit chain verified.
* **Product:**
  * admin concurrency fixes;
  * Driver native-configuration validation;
  * three AI controls (evidence figures, rate preflight, in-flight revocation).
* **Website:** rebuilt around real synthetic-demo screenshots.
* **Next:** Gate B in the [79 §12](79-release-manifest-and-consolidation.md#12-exact-merge-and-release-sequence-c92-supersedes-10) order, then the [C.9.3 deployment plan](qa/c9.3-deployment-execution-plan.md).

## C.9.1 in one paragraph

* **Release engineering (prepared, not approved):** the release workflow is pinned and verifies CI for the exact commit, and the dry run has been rehearsed. It currently **blocks** on 9 unfixed Debian OS findings, which await REAP's decision (OA-32).
* **Security and deployment:** the staging security settings can no longer be overridden from the environment, and database TLS is proven by negative tests.
* **Local rehearsal:** the full hardened stack was rehearsed locally: onboarding under enforced entitlements, real ClamAV scanning, tenant isolation, backup and restore, restart, and rollback. The rehearsal found and fixed a rollback defect (RB-01).
* **Capacity:** measured locally: 4 vCPU / 8 GB is enough for closed beta.
* **Owner package:** infrastructure budgets ([93](93-infrastructure-schedule-and-budget.md)), identity and e-mail activation ([94](94-identity-and-email-activation.md)), integration activation ([95](95-integration-activation-register.md)), and a prioritised owner register.
* **Live staging:** not started. It needs REAP's approval and accounts (Gate C).

## Readiness gates (C.9.0 assessment, updated in C.9.4)

| Gate | State | Why |
|---|---|---|
| Internal demonstration | **Ready** | All four apps and the API run from `npm run demo` with synthetic data and labelled personas. Every journey in the demo guide has a browser test |
| Release candidate | **Approval-ready, not approved** | `release/1.0` at 1.0.0-rc.1: patched distroless image (0 HIGH/CRITICAL in CI), release workflow (inactive, no artifact exposure) and exact sequence ([79 §12–13](79-release-manifest-and-consolidation.md#13-c93-changes-to-the-release-process)). Needs OA-25 → OA-06 → review → OA-01 → OA-07 → OA-24 (with OA-40) |
| Software implementation completeness | **Substantially complete for a controlled pilot** | Capability counted per product in the [C.9.4 report §3](qa/phase-c9.4-report.md#3-capability-assessment-recalculated-from-implemented-software) (Core 83 %, Transition 80 %, Operations 73 %, Energy 67 %, Driver 67 %, Intelligence 60 %). Most of what is missing depends on external decisions or providers ([remaining work](qa/remaining-developer-work.md)) |
| Developer handover | **Ready for a professional team** | Handbook; current status (this page); generated API, schema and client references; checkpoint and resume notes; staging setup guide; pilot acceptance packages; tests run locally and in CI |
| Controlled closed beta | **Not yet** | Software for sign-in, invitations and e-mail is in place and tested against mocks. Still blocked by: choosing and configuring a production identity provider, an e-mail provider (OA-19), owner-controlled hosting with a verified backup drill there ([90](90-owner-domain-and-hosting-guide.md)), an independent penetration test (OA-21), a manual accessibility review (OA-28), and named incident ownership (OA-27) |
| Operational deployment | **Not yet** | No owner-controlled hosting, monitoring, on-call or incident ownership |
| Commercial readiness | **Not yet** | No payment provider, prices or agreements; no real charger, inverter or vehicle integration verified; no customer acceptance test |

Passing CI does not change any of these gates.

## Evidence of the older phases

| Need | Document |
|---|---|
| Latest phase report | [qa/phase-c9.4-report.md](qa/phase-c9.4-report.md) (previous: [C.9.3](qa/phase-c9.3-report.md), [C.9.2](qa/phase-c9.2-report.md)) |
| C.9.4 evidence | [products](qa/c9.4-product-improvement-register.md), [security and infrastructure](qa/c9.4-security-and-infrastructure.md), [repository governance](qa/c9.4-repository-governance.md), [commercial readiness](qa/c9.4-commercial-readiness-register.md) |
| Test the platform in your browser (owner) | [C.9.4 acceptance package](qa/c9.4-owner-acceptance-package.md), [C.9.3 guide](qa/c9.3-owner-browser-testing-guide.md), [checklist](qa/c9.3-owner-acceptance-checklist.md) |
| C.9.3 evidence | [runtime and release](qa/c9.3-runtime-and-release-evidence.md), [redundancy and authentication](qa/c9.3-redundancy-and-auth-evidence.md), [schema compatibility](qa/c9.3-schema-compatibility-matrix.md), [products](qa/c9.3-product-refinement-report.md) |
| Live Energy pilot plan (C.9A) | [qa/c9a-live-energy-pilot-plan.md](qa/c9a-live-energy-pilot-plan.md) |
| First deployment plan (C.9.3) | [qa/c9.3-deployment-execution-plan.md](qa/c9.3-deployment-execution-plan.md) |
| Release, deployment and recovery evidence (C.9.2) | [image and release](qa/c9.2-runtime-image-and-release-evidence.md), [deployment and recovery](qa/c9.2-deployment-and-recovery-evidence.md), [performance](qa/c9.2-performance-results.md), [security](qa/c9.2-security-assessment.md) |
| Release candidate, manifest and release notes | [79](79-release-manifest-and-consolidation.md), [92](92-release-notes-1.0.0-rc.1.md) |
| Set up staging | [78-staging-setup-guide.md](78-staging-setup-guide.md) |
| Integration acceptance procedures (C.7) | [qa/c7-pilot-readiness-matrix.md](qa/c7-pilot-readiness-matrix.md) |

## Merges from rc.1 to rc.4

| Pull requests | Content |
|---|---|
| #27 to #29, #31 | Shared Field/Edge foundation, Field C.9F.1, Edge C.9E.1, their integration C.9EF |
| #30, #34 (with #33), #32 | CI split, scanner readiness and PostgreSQL job limit; C.9H planning documents |
| #35 to #37 | Experience Centre C.9I and Field/Edge integrity; staging package; recovery |
| #38 to #41 | Phones: Field, native compiles, demonstration build, Driver permissions; Experience Centre with products first |
| #42 to #44 | Tropos Intelligence C.10; product experience C.10.1 |
| #45 to #48 | Start-up on Windows, Edge loss acknowledgement, release readiness (C.10.2); Energy, Field and Edge (C.10.3A) |
| #49 | Version 1.0.0-rc.2 |
| #50, #51; #52 | C.10.3B; newer test browser |
| #53 to #56 | C.10.3C: Operations, Driver, four countries in Transition, report |
| #57 | Operations totals over the whole period (B47) |
| #58 to #61 | C.10.4: handbook and guides; maintainability; integrations, pathway, ownership; cold-start rehearsal, report and B57 |
| #62 to #65 | C.10.5: Edge; advisories of 22 December; Transition and the API document; Windows and macOS, staging assessment, report |
| #66 to #70 | C.10.6: audit and first corrections; navigation; life of a facility, hours, gateway alerts; Operations, Intelligence and the API document; website and report |
| #71 to #75 | C.10.7: life of a facility, Field, Edge; open work, top-ups, usage evidence; keyboard, map, website; the customer's word, two people at once, speed, the API document; report |
| #76, #77 | Version 1.0.0-rc.3 and the record of its tag |
| #78 to #84 | C.10.8: security of the images; staging rehearsed with its real settings; failures and recovery; the first pilot with invented customers; privacy requests and the API of the first offering; package for the first customer; report |
| #85, #86 | C.10.8A: findings of an independent assessment; version 1.0.0-rc.4 |
| #87, #88 | A slow package server no longer cuts off the browser tests; the record of the tag |

**`main`'s own runs.** All eight checks passed after #36 (`da6286d`), #41 (`7b08d56`), #42 (`99b815c`), #43 (`4af0572`), #44 (`d437a16`),
#46 (`da231e7`), #47 (`edeeee1`), #48 (`d0e5a63`), #49 (`ab3ac23`), #50 (`609fed3`), #51 (`b1a6171`), #52 (`579a25c`; one native build repeated
after its download server failed), #53 (`a56f67d`), #54 (`4801afe`), #55 (`00e226c`), #56 (`bbcac2b`), #57 (`2a9b81b`; one native build repeated after Gradle's plugin server did not answer), #58 (`5398466`), #59 (`068b163`), #61 (`c0d04b0`), #63 (`853db2b`), #62 (`fe0d3a4`), #64 (`18ee99a`), #65 (`e55f107`), #66 (`bb9b4fd`), #67 (`6181e0c`), #68 (`9078b0a`), #69 (`944f9cb`), #70 (`2ea1e58`), #71 (`ef87892`), #72 (`753872f`), #73 (`5550d1e`), #74 (`cfd743d`) #75 (`114c7f1`; one browser job repeated after Ubuntu's package server had needed 18 minutes for the fonts), #76 (`12a39fd`, tagged `v1.0.0-rc.3`), #77 (`83c7e11`), #78 (`7bd8114`), #79 (`8a5854c`), #80 (`33f7055`), #81 (`c830595`), #82 (`f7bb0f2`), #83 (`08238af`), #84 (`c15881a`), #85 (`2d07e1d`), #86 (`a1ce372`, tagged `v1.0.0-rc.4`) and #87 (`b080ecd`). The run after #60 (`a9ca32a`) was cancelled by the next merge. After #35 (`38220b6`) and #45 (`71ebed2`)
one Firefox page load failed and passed on its retry (known risk B42, [register](qa/remaining-developer-work.md)); no product defect was found.
