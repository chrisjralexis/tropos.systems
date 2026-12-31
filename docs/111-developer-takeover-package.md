# 111 · Takeover package for a professional developer (C.10.9, C.11A, C.11B)

24 December 2026. For REAP, to appoint somebody; for that person, to begin. It brings the pieces together and links to the one place where each is kept.

> **What this is not.** Nothing is deployed, nobody has been asked, nothing was bought. Hours are planning figures of the developer, not offers. Parts [8](#8-what-a-contract-can-ask-for) and [11](#11-who-maintains-what) are **DRAFT — NOT APPROVED**: the owner and counsel decide.
> Prices, budgets and proposals are not here, because the repository is public.

| I am… | Read |
|---|---|
| the owner | [1](#1-tropos-in-one-page), [6](#6-the-way-to-private-staging-in-order), [7](#7-remaining-work-in-engineer-hours), [8](#8-what-a-contract-can-ask-for), [9](#9-who-can-do-this), [11](#11-who-maintains-what) |
| the new developer | [2](#2-architecture-and-map), [3](#3-how-far-each-product-is), [4](#4-known-limits), [5](#5-procedures-one-table), [10](#10-the-first-30-days) |
| an assessor | [3](#3-how-far-each-product-is), [12](#12-security-who-is-responsible-for-what), [109](109-independent-assessment-packages.md) |

## 1. Tropos in one page

**What it is.** One platform by REAP (Renewable Energy Asset Performance Ltd., Grenada) for solar and storage assets, work on site, electric charging and national energy data. One API and one PostgreSQL database, five web applications, one mobile application, one gateway program.

**What REAP can offer first.** Tropos Energy and Tropos Field for one to three solar systems that are already running: readings from a file of the manufacturer's portal, performance with the source of every figure, visits and checklists, and monthly reports that a second person approves.

**State.** `v1.0.0-rc.4` is tagged for a **private staging**. An independent audit then found errors in Energy and Field; they are corrected on `main` ([register](qa/c11a-audit-register.md)), **not in rc.4**. `1.0.0-rc.5` has them; its tag waits for the owner. It has never run outside a computer of the developers or of CI. No real customer, device, payment or identity provider has been connected.

**What stands in the way.** Of the known errors in the first offering none is open. That is not the same as "no errors": two outside reviews found some that every test had missed, the [beta test of C.11C](qa/c11c-beta-register.md) found three more serious ones, and nobody has tried Tropos with a real file, a real telephone or a real host. Beside that: an account for each service, a new candidate, a decision about one open finding in Debian (`CVE-2026-146838`), and people who examine what its authors cannot examine themselves.

**Technology.** TypeScript everywhere. Node.js 22 with Hono and zod; PostgreSQL 16 with row-level security; React 19 with Vite; Expo 57 for iOS and Android; one container image without a shell; GitHub Actions. Why each: [handbook 1 §1.3](handbook/01-overview.md#13--technology-stack), decisions in [ADRs](adr/).

## 2. Architecture and map

| Question | Page |
|---|---|
| How the parts fit, and why | [Architecture](handbook/02-architecture.md), [diagrams](handbook/03-diagrams.md) |
| Which folder holds what | [Overview §1.2](handbook/01-overview.md#12--repository-structure) |
| What each source file is for, with the routes of each module | [Codebase map](handbook/reference/codebase-map.md), generated and checked |
| Which screen calls which path | [Client → API map](handbook/reference/client-api-map.md) |
| Every table and column; every setting, role and capability | [Data dictionary](handbook/reference/schema.md), [reference](57-reference.md) |
| What the API answers | [`openapi.yaml`](api/openapi.yaml): for Energy, Field and what belongs to them, every request and answer that carries data is described, and every test holds the code against it; 230 of 381 operations altogether |
| **Only the first offering: what belongs to it, where the rules are, which test protects what** | [Part 2a](#2a-the-first-offering-from-the-inside) |
| One guide for each product | [Handbook, products](handbook/README.md#products) |

Three ideas explain most of the code: **the database refuses what the API should have refused** (row-level security, triggers); **a missing value is missing** and is never shown as zero; **one person prepares, another decides** (reports, commissioning, closing, refunds, support access).

## 2a. The first offering, from the inside

One page to read before touching Energy or Field. Everything else in the repository may wait.

| Question | Answer |
|---|---|
| **What belongs to it** | `apps/energy`, `apps/field`, the part of `apps/operations` that creates organisations and invites people, `services/core-api`, `packages/shared`, `packages/ui-web`. **Not:** Driver, Transition, Edge, Intelligence, charging, payments, live connections to manufacturers |
| **The way of a customer** | Seventeen steps, who does each, where: [113](113-first-customer-journey.md) |
| **Where energy is calculated** | Which reading counts, and the origin of each channel: `services/core-api/src/services/energy-basis.ts`, the only place. Figures from it: `modules/energy.ts` (page, chart), `services/energy-report*.ts` (report). Formulas and factors: `packages/shared/src/domain`. Meaning of each figure: [data standard](standards/DATA-STANDARDS.md) |
| **How the origin of a reading is kept** | `energy_intervals` has source, quality and provider for the row, and `channel_provenance` for a channel that came from elsewhere. An import changes only the columns it has. A stronger origin is not replaced by a weaker one (`packages/shared/src/domain/data-precedence.ts`). What rc.4 left behind: [114 §3](114-upgrade-from-rc4.md#3--readings-whose-origin-cannot-be-proved) |
| **How customers are kept apart** | Row-level security in PostgreSQL. `db.tx(ctxFor(p), …)` sets the organisations of the caller for one transaction; the login of the server has no right to pass it. `db.sys()` passes it, is counted in [a list](security/privileged-paths.json), and each use checks the right first. Another customer's identifier gets 404 |
| **How REAP may work at a customer's facility** | A *service delegation*: REAP asks for facilities, activities and a period, the customer approves. A visit needs role, delegation and assignment, checked again when the work arrives. Days are days in Grenada. `modules/field-edge.ts`, `modules/field.ts` |
| **What a person and an organisation can take along** | A person: `services/own-export.ts`. An organisation: `services/organisation-export.ts`, off until REAP decides ([112](112-organisation-copy-and-leaving.md)). The notice is a draft: `packages/shared/src/privacy-notice.ts`. Photographs without a place: `apps/field/src/photo-position.ts` |
| **Which rules nobody has approved** | Sentences of reports, forms and checklists of Field, periods of retention, who may approve, the tariff and the emission factor for customers, the privacy notice, who may take the copy of an organisation: [owner register](qa/owner-action-register.md). In the software they are drafts, off, or the strictest choice. **Do not decide them while programming** |

**Which test protects which step.** `npx vitest run <name>` in `services/core-api`; `npx playwright test <file> --trace off` in the root.

| Step | Core | Browser |
|---|---|---|
| Organisation, people, invitations, access ended | `phase2-core`, `c7-messages`, `oidc`, `c92-admin-concurrency` | `operations.spec.ts` |
| Import and origin | `energy-import`, `c11a-channel-merge` | `energy.spec.ts` |
| Every figure, asked for in five places | `c11a-energy-reference` | `c101-live-figures.spec.ts` |
| Service date, commissioning, closing | `c961-commissioning-*`, `c106-energy-lifecycle`, `c107-closed-facility` | `c106-lifecycle.spec.ts` |
| Jobs and the customer's answer | `energy-services`, `c9r-maintenance-*` | `energy.spec.ts` |
| Delegation, visit, offline, review | `c9f1-field-visits`, `c11a-field-together` | `field.spec.ts`, `field-offline.spec.ts`, `field-phone.spec.ts` |
| Reports | `c962-*`, `c963-report-hardening` | `c7-energy-reporting.spec.ts` |
| One customer never sees another | `security-audit`, `isolation-matrix`, `c107-doors` (every operation with the identifiers of another customer) | — |
| Copies, privacy, leaving | `c11a-own-export`, `c11b-organisation-copy`, `c11b-leaving`, `c11b-privacy-notice` | `c11b-privacy-and-copy.spec.ts` |
| Requests and answers as in the document | every test, by the harness; `c11b-requests` | — |
| **All of it, one customer after the other** | `c108-pilot-rehearsal` | `c11b-first-customer.spec.ts` |

## 3. How far each product is

*Tested* means automatic tests and synthetic data, by the people who wrote it. It is not a test by others.

| Product | What works | Never tried | Level |
|---|---|---|---|
| **Core** | Isolation of organisations, sign-in, documents with malware scan, jobs, audit log with seal | Real identity provider, real storage and database provider, real load | Release candidate |
| **Energy** | Import, performance with one rule for every figure ([reference cases](samples/energy/reference/README.md)), alarms, work, inspections, commissioning, controlled reports, closing | A customer's real file; an engineer's check of the figures; a live connection | Release candidate |
| **Field** | Visits offline and online, evidence, measurements, review, working time | A technician on a roof, a real telephone | Alpha |
| **Edge** | Enrolment by fingerprint, signed readings, losses that are counted | Any real device or gateway | Laboratory alpha |
| **Operations** | Sessions, refunds, disputes, reconciliation, fleet, administration | A real charger, a real payment | Simulated |
| **Driver** | Every journey in the web version; both native builds compile | A real telephone, a store | Simulated |
| **Transition** | Submission, review by three people, publication, comparison of countries | An institution, an approved method | Demonstration |
| **Intelligence** | Explains figures with sentences that Tropos wrote | A real model: external AI is off | Off |
| **Website**, public demonstration | Both online, static, without accounts or data of customers ([00](00-current-status.md)) | A review by counsel | Online |

**Evidence on every pull request:** eight required checks ([inventory](../release/required-checks.json)): about 1,500 tests of the API on PostgreSQL 16 and nearly as many on the embedded database, about 400 browser tests in Chromium, 86 across Firefox, WebKit and emulated telephones, the image started and attacked with a test virus, a whole staging stack taken down, restored and compared.
**Numbers are not quality:** the last outside review ([C.10.8A](qa/phase-c10.8a-report.md)) found eight errors, although every test had passed. C.10.9 found more of the same kind ([report](qa/phase-c10.9-report.md#3-defects-found-and-corrected)), and an independent audit after it nine findings, three of them high ([register](qa/c11a-audit-register.md)). Expect the next reviewer to find something too.

## 4. Known limits

| Limit | Consequence | Where |
|---|---|---|
| `CVE-2026-146838` in Debian's `libc6`, no correction for Debian 13 | The image cannot be published until Debian corrects it or the owner accepts it in writing | [Review](security/c10.8-container-review.md), OA-C105-01 |
| BusyBox in HAProxy and ClamAV | Images of our own are prepared; the owner decides | OA-42 |
| Firefox sometimes never answers in the CI browser test | A repeat of that one job | B42 |
| Older screens of Operations repeat styles in place | Slower changes there | B27 |
| One class holds most of Operations, one context most of the Driver | The same | [Technical debt](handbook/11-technical-debt.md) |
| The copy of everything a customer has is switched off; an organisation cannot be removed | Decisions before the first contract ends | B61, [112](112-organisation-copy-and-leaving.md) |
| Without a provider for e-mail nobody can be invited in production: a link is only sent, never shown | The first real customer waits for it | A4, OA-19 |
| Readings that rc.4 may have relabelled cannot be corrected by a program | Only if rc.4 is ever used with real files | [114 §3](114-upgrade-from-rc4.md#3--readings-whose-origin-cannot-be-proved) |
| The privacy notice in Energy and Field is a draft that nobody can acknowledge in production | Needs the text that counsel approves | B65, [108 §6](108-first-pilot-review-package.md#6--privacy-notice-statement-by-statement) |
| The web servers run once each | About five seconds of interruption at an update | B62 |
| Periods of retention, approval of reports, support hours are not decided | The software does the strictest thing, or nothing | [Owner register](qa/owner-action-register.md) |

All of them: [open work](qa/remaining-developer-work.md), [risks](64-risk-register.md).

## 5. Procedures, one table

| To do this | Command or page |
|---|---|
| Begin on macOS, Windows or Linux | `node scripts/preflight.mjs`, `npm ci`, `npm run demo` · [setup](handbook/04-local-setup.md), what was tried where: [table](handbook/04-local-setup.md#what-has-been-tried-on-which-system) |
| It does not start | [Setup, table of messages](handbook/04-local-setup.md#if-tropos-does-not-start), then [troubleshooting](handbook/10-troubleshooting.md) |
| Everything that a change must pass | `npm run check`; browser: `npm run e2e:prepare && npx playwright test --trace off` · [workflow](handbook/05-development.md) |
| Change the database | A new file in `database/migrations`, never an applied one · [§7.6](handbook/07-database.md#76--migrations) |
| Release a version | [96](96-release-governance-and-procedure.md); versions [97](97-versioning-and-release-policy.md). Tag and publication need the owner |
| See a whole staging on one computer | [110 §0](110-private-staging-one-page.md): `npm run rehearse:staging`, with `-- --without-docker` where Docker does not run; or step by step: build the image, then `node scripts/staging-rehearsal.mjs up --image <it>`, `accept`, `recover`, `faults`, `down` |
| Deploy the first time, update, go back | [110](110-private-staging-one-page.md); from rc.4, and when not to go back: [114](114-upgrade-from-rc4.md); older versions: [42](42-deployment.md) |
| Back up and restore | `scripts/backup-nightly.sh` (both, to a second provider, read back), `scripts/restore-check.sh`; single parts: `scripts/db-backup.sh`, `scripts/objects-backup.sh`, `scripts/db-restore.sh`, `scripts/objects-restore.sh` · [58 §3](58-operations-runbook.md#3--restore-procedure) |
| Something fails while it runs | [58 §7](58-operations-runbook.md#7--when-a-part-fails) |
| Work with people and access | [Technical ownership](handbook/16-technical-ownership.md) |

**A local rehearsal is not an acceptance.** `staging-rehearsal.mjs` uses stand-ins for the identity provider, the storage and the certificates. It shows that the software and the instructions are right. That the hosted system is right is shown only there, with the same S1 to S19 against the real address.

## 6. The way to private staging, in order

**O** owner · **D** developer · **I** somebody independent. A line can start when everything in *Needs* is done. Lines with the same *Needs* can go in parallel.

| # | Step | Who | Needs | Done when | Reference |
|---|---|---|---|---|---|
| 1 | Name a second administrator of GitHub; confirm secret scanning | O | — | Two people can get in | OA-C9V-02, OA-03 |
| 2 | Decide who hosts, and approve the budget | O | — | Written approval | OA-14, [93](93-infrastructure-schedule-and-budget.md) |
| 3 | Appoint the developer; contract with confidentiality and rights in the work | O | 2 | Signed; access as contributor | [16 §3](handbook/16-technical-ownership.md#3--when-a-developer-starts) |
| 4 | First day and first small change, without help | D | 3 | [109 §1](109-independent-assessment-packages.md#1--a-new-developer) passed | [Onboarding](handbook/12-onboarding.md) |
| 5 | ☑ The domain is registered and the owner can change its records. Open: the written right of REAP to use it | O | — | Written | OA-09, [90](90-owner-domain-and-hosting-guide.md) |
| 6 | Open the accounts: server, PostgreSQL 16, storage, second storage, identity provider, alerts | O | 2 | Two administrators each, second factor on | OA-10 to OA-13, OA-27 |
| 7 | Decide on `libc6`: wait, or accept with an end date in the source | O | — | Entry in the register; if accepted, in `deploy/trivyignore.yaml` of a **new** candidate | OA-C105-01 |
| 8 | Decide on HAProxy and ClamAV | O | — | The same | OA-42, OA-C9R-01 |
| 9 | Scan every image again on the day; name the candidate | D | 7, 8 | Record of the scan; if anything changed, a new candidate with the owner's tag | [96](96-release-governance-and-procedure.md) |
| 10 | GitHub environments `release` and `staging` with approvers; publish the image, private | O, D | 9 | Digest in the record of the release | OA-24, OA-40, OA-08 |
| 11 | Server: updates, keys only, ports 80 and 443; access limited to named people | D | 6 | From outside only 80 and 443 answer | [110 §1](110-private-staging-one-page.md#1-infrastructure), OA-39 |
| 12 | PostgreSQL: owner and runtime logins with `deploy/managed-db-setup.sql`, `verify-full` | D | 6 | The set-up ends with "roles and database are ready"; `scripts/db-tls-assurance.mjs` passes | [110 §4](110-private-staging-one-page.md#4-first-deployment) |
| 13 | Storage: private, versions kept, encryption accepted; second storage | D | 6 | The four conditions of [78 §1](78-staging-setup-guide.md#1-infrastructure-requirements) shown | OA-C961-02 |
| 14 | Identity provider: one application, exact addresses, `email_verified`, second factor in `amr` | D | 5, 6 | Administrator without a second factor is refused | [94](94-identity-and-email-activation.md) |
| 15 | Names lead to the server; certificates | D | 5, 11 | The browser shows a valid certificate | [110](110-private-staging-one-page.md) |
| 16 | Settings and secrets on the server only | D | 10 to 14 | `check-deploy.mjs` has no refusal | [110 §3](110-private-staging-one-page.md#3-configuration) |
| 17 | Migration, start, first administrator | D | 15, 16 | `/api/readyz` "ready"; `verify` passes | [110 §4](110-private-staging-one-page.md#4-first-deployment) |
| 18 | Alerts reach a person; a missed backup is noticed | D, O | 17 | The named person confirms a test alert | OA-27 |
| 19 | Daily copies to the second storage; **restore into a new database and bucket** | D | 17 | `cli.mjs verify` and `documents-verify` on the restored copy; time written down | [58 §3](58-operations-runbook.md#3--restore-procedure) |
| 20 | Acceptance S1 to S19 with invented organisations | D | 17 to 19 | Record of `staging-acceptance.mjs`, no failure | [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests) |
| 21 | Accept private staging | O | 20 | Signed | OA-37 |
| 22 | Penetration test, accessibility, real telephones | I | 21 | [109](109-independent-assessment-packages.md) §2 to §4 | OA-21, OA-28, OA-35 |

Without waiting for staging, today: the engineer's check of the calculations (**I**, [109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports)), the review of the drafts by counsel ([108](108-first-pilot-review-package.md)), and lines 1 to 8.

## 7. Remaining work, in engineer-hours

Eight hours are one engineer-day of the [register](qa/remaining-developer-work.md). For an experienced engineer who knows TypeScript, PostgreSQL and containers. Waiting for accounts, decisions, stores and assessors is not in it.

| | Work | Hours |
|---|---|---:|
| **T** | **Take over:** first week, one change released, one rehearsal and one restore | 32–40 |
| **S1** | Server, containers, names, certificates, access (lines 11, 15 to 17) | 18–34 |
| **S2** | PostgreSQL, storage, second copy, restore (12, 13, 19). The scripts exist and were rehearsed; the provider's side does not | 16–32 |
| **S3** | Sign-in with the real provider, second factor, invitations, removal of a person (14) | 16–32 |
| **S4** | Release and publication of the image, scans (9, 10) | 6–12 |
| **S5** | Watching, alerts, acceptance S1 to S19, corrections (18, 20) | 18–32 |
| | *Private staging, S1 to S5* | ***74–142*** |
| **P1** | E-mail for invitations: provider, records in DNS, returned messages (A4) | 8–24 |
| **P2** | First customer: organisation, facilities, files of the portal, fourteen days beside it, two reports, help | 24–48 |
| **P3** | What engineer, counsel and owner decide: sentences, periods, who approves (B36 to B38, N10) | 8–40 |
| | *First Energy pilot, P1 to P3* | ***40–112*** |
| **A1** | Corrections after the penetration test (A7) | 40–80 |
| **A2** | Corrections after the accessibility review (A11, A20) | 24–40 |
| **A3** | Field on real telephones, corrections | 16–24 |
| **A4** | Turn on the copy of an organisation's records after the decision, with the changes that counsel asks for (B61) | 8–16 |
| | *Before customers pay* | ***88–160*** |
| | **All together, without charging, Driver in stores, live connections and Edge** | **234–454** |
| | **To plan with: 25 to 30 % more**, for what the audit's kind of finding, a provider's peculiarities and learning will cost | **293–590** |

**What C.11A and C.11B took off the list.** The copy of everything an organisation has, with its test (16 to 24 hours of A4). The set-up of the database that works without a superuser, the nightly copy to a second provider and
the check of a restore (4 to 8 hours of S2). Not taken off, although something was built: the privacy notice (B65), because its text is missing, and the first customer (P2), because a rehearsal does not replace one.
**C.11E took off 2 hours:** the domain exists and the owner has changed its records three times (S1). A first command that could not work, and wrong lines in 107 and in this table, are corrected; that saves a bad first hour and is not counted. **Nothing else became smaller,** because no server, provider, person or real file was added.
**What was added.** Removing an organisation for good was hidden in A4 and is work of its own: 24 to 40 hours, before the first contract ends, after REAP's rule. It is not in the sum.

**What these hours do not contain.** Each has its own budget and its own calendar:

| | What | Who offers it | Where it is described |
|---|---|---|---|
| Fees of specialists | Penetration test, accessibility review, counsel (privacy, contract), engineer who signs for calculations and reports | Independent; at least two offers each | [109](109-independent-assessment-packages.md), [108](108-first-pilot-review-package.md) |
| Hosting and accounts | Server, PostgreSQL, two storages, identity provider, e-mail, watching, domain | Providers, monthly | [93](93-infrastructure-schedule-and-budget.md) |
| The pilot itself | Fourteen days beside the portal, then two monthly reports: **ten to twelve weeks of calendar time**, whatever is programmed. REAP's own people: administrator, manager, second reviewer, technician, supervisor | REAP and the customer | [113](113-first-customer-journey.md), [108](108-first-pilot-review-package.md) |

Later and separate: Driver on telephones and in stores 40–80 plus accounts (A8, A21, B22); one manufacturer connection 40–80 each (B18); payments 80–120 (A2); real chargers 80–160 plus hardware (A3); older screens on the design system 120–200 (B27); Edge on a bench 40–80 plus hardware.

These figures are judgements. The first four weeks will show whether they hold; after line 20 they should be made again from what was needed.

## 8. What a contract can ask for

**DRAFT — NOT APPROVED.** For the owner and counsel. Each result can be checked without trusting anybody's word.

| # | Result | Accepted when |
|---|---|---|
| R1 | **Takeover** | [109 §1](109-independent-assessment-packages.md#1--a-new-developer) passed from the repository alone; one correction merged with eight green checks; a written list of what the documents did not answer, and those documents corrected |
| R2 | **Private staging** | Lines 11 to 20 of part 6 done; record of S1 to S19 without a failure on the published digest; nothing that is secret in the repository, a ticket or a message |
| R3 | **Recovery shown** | Database and files restored into new places from the second storage; every table and file compared equal; the time needed is written down and within the target the owner set (D10) |
| R4 | **Watching** | A stopped worker, a stopped database and a missed backup each reached the named person within ten minutes, shown once |
| R5 | **Handover of access** | Every account belongs to REAP, two administrators each; the private list of [16 §2](handbook/16-technical-ownership.md#2--for-every-account-record-privately) is filled in; the developer's own rights are listed |
| R6 | **First pilot facility** | Fourteen days compared with the portal: at least twelve days within 2 %, each other day explained in writing ([synthetic run](qa/c10.8-synthetic-pilot.md)); one report prepared, approved by REAP's engineer, issued and answered |
| R7 | **Corrections after assessments** | No critical or high finding open; each has a test that failed before; the assessor has tried again |
| R8 | **Each month** | Part 11, with dates and results on one page |

**To write into it:** rights in the work belong to REAP; the rules of [`AGENTS.md`](../AGENTS.md) and [CONTRIBUTING](../CONTRIBUTING.md) hold; no check is weakened and no finding accepted without the owner; no real data in the repository; no purchase in the developer's name; access ends on the last day.

## 9. Who can do this

**One experienced full-stack engineer.** Until staging is accepted, one month of full-time work or two months at half time; then one to two days a month plus projects. Somebody else must be able to step in: a deputy who has done R1.

| | Needed | Helpful |
|---|---|---|
| Must | TypeScript and Node.js in production, three years or more; PostgreSQL, including roles, row-level security and restoring; Linux, Docker, TLS, DNS; OpenID Connect; tests as a habit | GitHub Actions; S3; React |
| For Energy | Reads a performance ratio and a load curve, and asks an engineer when in doubt | Solar monitoring portals |
| Later | Expo and store releases (Driver); Modbus and industrial networks (Edge); OCPP (chargers) | — |

**To ask in the interview:** "Show us a restore you did, and what went wrong." "How does a query see one customer only, if the programmer forgets the condition?" "This day has 40 of 96 readings. What do you show?" The answers Tropos gives: [58 §3](58-operations-runbook.md#3--restore-procedure), [security](handbook/06-security.md), [data standard](standards/DATA-STANDARDS.md).

**Not the developer's work, and not to be asked of them:** legal texts, approval of engineering reports, the penetration test, the accessibility review, accepting a risk.

## 10. The first 30 days

This plan is for full time, and only if every account exists by day 10. At half time it is a plan for 60 days.

| Days | Developer | Owner, at the same time |
|---|---|---|
| 1–5 | [First week, day by day](handbook/12-onboarding.md#122--first-week): everything runs, the first customer's way walked by hand, one small change merged, one rehearsal of staging, one restore. **R1** | Lines 1, 2, 5 and 6. The accounts take longest |
| 6–10 | Scan of all images. A written view on `libc6`, HAProxy and ClamAV with a recommendation. The questions the documents left open, corrected there | Lines 7 and 8 |
| 11–15 | Server, database, storage, names (lines 11 to 13, 15) | Environments and approvers (line 10) |
| 16–20 | Identity provider, settings, first start (14, 16, 17) | Names the person who gets alerts, and a deputy |
| 21–25 | Alerts, copies, restore, S1 to S19 (18 to 20). **R2 to R4** | Tries the [twelve things](qa/c10.6-owner-testing-guide.md) on staging |
| 26–30 | List of what was found, hours needed against part 7, plan of the next month. **R5** | Accepts or sends back (line 21); orders the assessments (22) |

If an account is missing on day 11, the developer goes on with [work that waits for nobody](handbook/15-developer-pathway.md#priority-1--can-start-today-small-useful), not with a substitute account of their own.

## 11. Who maintains what

**DRAFT — NOT APPROVED.** What has to happen when it runs, whoever does it.

| How often | What | Who | Hours |
|---|---|---|---:|
| Every working day | Look at alerts and failed jobs | Developer; REAP looks at the figures of the customers | 0.1 |
| Every week | Security messages of GitHub, Node.js, Debian, the providers; seal of the audit log | Developer | 0.5–1 |
| Every month | Update of dependencies and images with a small release; restore into a new database; test alert | Developer | 8–16 |
| Every three months | Who has access; change of secrets that are due ([register](qa/c9r-staging-runbook.md#9-secrets-and-access-register-c6)); versions near their end | Owner and developer | 2–4 |
| Every year | Penetration test; contracts; the way back to a restore with another person at the keyboard | Owner, independent | — |
| When it happens | An incident: [58 §7](58-operations-runbook.md#7--when-a-part-fails), and the owner speaks with customers | Both | — |

Dates to know: Node.js 22 is maintained until April 2027 and PostgreSQL 16 until November 2028, according to their projects; Expo 57 is one version behind.

## 12. Security: who is responsible for what

| Area | In the software, tested | Developer | Owner | Independent |
|---|---|---|---|---|
| Isolation of customers | Row-level security and checks in the API; a test for every new path | Keeps the tests, reviews `db.sys()` ([list](security/privileged-paths.json)) | — | Penetration test |
| Sign-in | Second factor required for privileged roles; sessions end at once | Configures the provider | Chooses it; owns it; emergency account | Penetration test |
| Rights inside an organisation | 18 roles ([matrix](57-reference.md)); two persons for what matters | Gives none by himself | Decides who holds which | — |
| Support access to customer data | At most eight hours, second person, visible to the customer | Uses it only for a case | Approves, or names who does | — |
| Uploads | Locked until the scanner has answered | Watches the scanner | — | Penetration test |
| Secrets | Refused if weak or missing; never written to logs | Server's store; changes them | Knows who holds what | — |
| Images and packages | Scanned in CI; publication refused with an open finding | Updates; proposes | **Alone accepts a risk**, in writing, with an end date | — |
| Copies and recovery | Tools that compare every table and file | Runs and proves them | Sets what may be lost and how long it may take | Watches one restore |
| Audit log | Append only, sealed | Checks the seal | Keeps the period | — |
| Personal data | Copy for the person; erasing is off | Applies the rule | Rule, notice, contact (with counsel) | Counsel |
| Equipment | Read only; no function to write exists | Keeps it so | — | Bench test of Edge |

More: [security model](handbook/06-security.md), [what to do with a finding](../SECURITY.md).

## 13. What must be examined by others

Seven packages are ready in [109](109-independent-assessment-packages.md), each with scope, who can do it, what to hand over and when it is passed: takeover, penetration test, accessibility, real telephones, energy calculations, Edge on a bench, acceptance by a customer. **None has taken place.** Three can start today without staging: takeover, accessibility, energy calculations.

This software and these documents were written with much help from AI. An AI can prepare every one of these packages. It cannot be the independent person in any of them.
