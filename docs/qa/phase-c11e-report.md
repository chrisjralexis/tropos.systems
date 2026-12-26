# C.11E: operational readiness, demonstration assurance, foundations for MRV

26 December 2026. **Tested by its developers, with invented people and synthetic data.** Nothing was tagged, published, deployed, bought, connected or sent to anybody. Findings with evidence: [the register](c11e-register.md).

## A. Verdict

- **Where it began.** Eight green checks, nothing open. A public demonstration that nobody but its developers had examined, a way to staging that nobody had walked from an empty folder since the last changes, and an idea about MRV for programmes.
- **What was done.** Twelve corrections, six of them in the software. The way to staging walked from a fresh copy, with a restore, twelve failures, an update from rc.4 and the way back. The pilot repeated and recalculated with another program. A decision, a specification and a tested calculation for MRV of programmes, without a product.
- **What is better, and can be shown.** A customer is asked once about a report. A label says where readings come from. A warranty claim cannot point to another facility. A stranger's first command works. Each of the nineteen acceptance tests has a name beside it.
- **What is not.** No server, no real file, telephone, identity provider, customer or outside tester. That is where the work is now. Another month of testing here would move little.
- **Can another developer take over more easily?** Yes, a little: the first obstacle is gone, and what is missing stands in one table. Whether it is easy, only a developer who has never seen Tropos can say. None has tried.

## B. GitHub

| | |
|---|---|
| Start | `dd9444eda9cc81255ec323e031a1f58c07514e2e` |
| #109 demonstration, labels, what is online | `29a820b` |
| #110 claims, dates, the way to staging | `905c0e7` |
| Last | The commit on `main` that brought this page |
| Open pull requests, unmerged work | None |
| Checks | All eight on the exact commit of each pull request. **Two runs of #109 failed, each for a reason that was found.** Browser tests: a new label had also changed "telemetry not available" of a planned facility; the label was corrected, the test not touched. Staging rehearsal: E-21, a fault that shows itself in 1 of 100 attempts; corrected, not repeated until green |
| Releases | Tags rc.1 to rc.4, unchanged. `1.0.0-rc.5` set, not tagged. No image published |
| Database, API | No migration. The answer to a report says `mine`; a repeated warranty claim answers 200; a mistyped year 400 with words that name the date |
| Online | [One table](../00-current-status.md). **Not verified from here:** the network of this environment refuses these addresses |

## C. Defects

All in the [register](c11e-register.md) with cause, correction and test. No P0.

| | Severity | Where | In one line | Remaining risk |
|---|---|---|---|---|
| E-15 | P1 | Documents | The first command to staging named a tag that does not exist | Similar traps are found by the first outsider |
| E-18 | P1 | Images | `libc6` without a correction for Debian 13; BusyBox in three images of others | **Open.** Blocks the publication of the image. The owner decides |
| E-01 | P2 | Energy | "Accept" and "Dispute" again after the answer | None known. Core had refused it always |
| E-02, E-03 | P2 | Energy, demonstration | "Telemetry live", "measured" for what was neither | Words in older documents |
| E-08 | P2 | Core | A warranty claim could name another facility's finding | None known; all other references were read |
| E-21 | P2 | Edge | A batch that is too large was sometimes answered "later" instead of "smaller" | A body above 1 MiB is still cut off at once, on purpose |
| E-05, E-16, E-17 | P2 | Documents | Contradictions about what is online and tagged; no list for S1 to S19 | They age. The dates are on them |
| E-23 | P3 | Energy | Once, Back returned 76 pixels away from the place; not seen again in 24 attempts | **Open, not explained with certainty** |
| E-04, E-06, E-09, E-10 | P3 | Demonstration, website, Core | "Your account" where there is none; which revision is online; the same claim twice; the year 0026 | — |

## D. Tests

Counted once each. "CI" is the last complete run before this page.

| | Number | Where |
|---|--:|---|
| Core API, PostgreSQL 16, not as superuser | 1,560, and 7 skipped | CI |
| Core API again on the embedded database | 1,526, and 41 skipped | CI; **the same tests**, a few only on one of the two |
| Shared rules, among them **27 for the MRV reference** | 213 | CI |
| Other packages and applications, website 22, scripts 203 | 666, and 4 skipped | CI |
| Browser, Chromium; among them the public demonstration 15, long names 4 | 443 and 4 with an identity provider | CI |
| Browser, Firefox, WebKit, emulated telephones | 90 | CI |
| Accessibility | inside the browser tests: every screen at several widths, the demonstration at six. No serious finding | CI |
| Containers: image, scanner, Transition, restart of two API copies | 3 jobs | CI |
| Staging on one machine, fresh copy | 15 of 19 acceptance tests; the other four by `recover`, `faults`, `roll`; 12 of 12 failures; update from rc.4 (1,292 requests, none failed while the API changed) and back (1,290, none) | 26 December |
| **Hosted acceptance** | **0 of 19** | NOT RUN |
| Screens looked at for long names and enlarged text | 21 at six sizes | 26 December |

While the web servers are exchanged, about five seconds are not answered (69 requests): known, B62.
**Not run:** a real host, identity provider, telephone, gateway, charger, payment (REQUIRES INFRASTRUCTURE); penetration test, screen reader by a person, an engineer's check, counsel (REQUIRES SPECIALIST); the checks of the two sites from outside (REQUIRES OWNER); comparison with the ISA document (BLOCKED).

## E. How mature

**The method, so that nobody has to believe a number.**

- **Development** is the mean of six marks out of ten: complete, reliable, usable, data right, tested, maintainable. Seven is the most without an outsider. The marks are those of [C.11C](phase-c11c-report.md#k-how-mature); they rise only for something built and tried, not for documents.
- **Production** counts ten facts, each 10 %: required checks pass · no open high finding in what would be published · deployment, update and restore rehearsed · accepted on a real host · real sign-in · restored at the provider · alerts reach a named person · tested by an outside security company · tried with its real counterpart (file, telephone, gateway, charger, institution) · thirty days of operation.
- **Commercial** counts ten: offer described · something a prospect can try · a way to reach REAP · price · contract · privacy notice · figures or methods approved by a professional · accepted hosting · a pilot that succeeded · support with a name. A price that exists privately was not seen and does not count.

| | Development | Production | Commercial | Data right | Confidence in tests | Maintainable | What it waits for |
|---|--:|--:|--:|---|---|---|---|
| Core | 70 % | 20 % | — | High in rehearsal | High | Good | A host |
| Energy | 68 % | 20 % | 20 % | High; no engineer has checked | High | Fair: large files | An engineer; a customer's file |
| Field | 62 % | 20 % | 10 % | High | Medium: emulated | Fair | Real telephones |
| Operations | 63 % | 20 % | 0 % | High, invented money | High | Fair | A charger, a payment provider |
| Driver | 58 % | 10 % | 0 % | Medium | Medium | Weak: one large context | Telephones, stores |
| Transition | 65 % | 20 % | 0 % | High; methods are drafts | High | Fair | An institution |
| Edge | 55 % | 20 % | 0 % | High on a simulator | Medium | Good | A device |
| Intelligence | 57 % | 10 % | 0 % | High by design | High | Good | A decision on a real model |
| Corporate website | 70 % | 50 % of the 6 that apply | — | — | High | Good | A way to reach REAP |
| Public demonstration | 68 % | 33 % of the 6 that apply | — | High, invented | High | Good | The check from outside; visitors |
| MRV of programmes | 0 % | 0 % | 0 % | — | One calculation | — | Specialist, institution, decision |

| Overall | | How it was counted |
|---|--:|---|
| Architecture | 70 % | Core's mark; never under real load |
| Software that exists, first offering | 67 % | Mean of Core, Energy, Field |
| Handover | 75 % | 6 of 8: runs from a fresh copy, checks, staging rehearsed, order of work, hours, map of the code. **Missing:** somebody who did it, two administrators for each account |
| Private staging | 11 % | 4 of 36 open lines of [107](../107-staging-readiness.md) parts 2 to 5; the software is not counted, because it was done before |
| First pilot of Energy and Field | 0 % | 0 of 6: staging, engineer, agreement with privacy, e-mail, telephones, a customer |
| Commercial launch | 20 % | Energy, above |
| MRV for institutions, operation in several countries | 0 % | Proposals |

**Nothing rose because of this phase,** except that the demonstration is new and the website is online. Corrections of faults that nobody knew keep a mark honest; they do not lift it.

## F. What a developer costs

Engineer-hours, [table](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours).

| | Before | Now | |
|---|--:|--:|---|
| Taking over | 32–40 | 32–40 | A bad first hour less, not counted |
| Private staging | 76–144 | **74–142** | The domain exists, and the owner changes its records |
| First pilot | 40–112 | 40–112 | Nothing real was added |
| Corrections before customers pay | 88–160 | 88–160 | Those come from others' findings |
| **Together** | **236–456** | **234–454** | With 25 to 30 % reserve 293–590 |

- **Taken off:** 2 hours. **Added:** none. **Not on the list, and corrected here:** twelve faults; they cost nothing later, but nobody had counted them.
- **Not hours:** hosting ([93](../93-infrastructure-schedule-and-budget.md)); fees for penetration test, accessibility, engineer, counsel ([109](../109-independent-assessment-packages.md)); decisions.
- MRV of programmes has no estimate: without the document and a specialist it would be invented.

## G. MRV of programmes

[116](../116-programme-mrv.md), [ADR-0012](../adr/0012-programme-mrv-in-transition.md).

- **Exists and is reused:** countries, institutions, review by three people, versions with a sealed manifest, a register of methods, coverage, consent, comparison, evidence, audit, offline work.
- **To refine:** kinds of data, periods, verification, factors, exports.
- **New:** programme, project, site, land; seasons; verification from outside; milestones; surveys; languages.
- **Specialists:** agronomist, climate accountant, cold-chain and mini-grid engineers, social scientist, privacy adviser, counsel.
- **The calculation shows** that 11 of 10 hectares are 110 %, not the mean of 150 %, and that gaps, contradictions, shared land, repeated files, corrections and rounding can be handled without guessing. Four faults were put into it on purpose; each was noticed. **It does not show** that the definition is right, that anybody approves it, or that a product exists.
- **First module, when the time comes:** solar irrigation, one season.
- **Largest risks:** a contract that takes the platform instead of the work; sovereignty that is promised and cannot be operated in many countries; a number without an approved method.
- **BLOCKED:** the ISA document could not be opened. No section is cited, no requirement guessed, and **no conformity is claimed**.

## H. What only the owner can do

1. **Send the result of the two checks** ([commands](../00-current-status.md)). Five minutes.
2. **Developer, budget, host.** They start everything in the table of the nineteen tests. OA-C109-01, OA-14.
3. **Who receives an alert**, and the deputy. OA-27.
4. **An engineer who checks the figures.** Needs no server and can start now. [109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports)
5. **A way to reach REAP** on the website. [106 §11](../106-website-publication-runbook.md#11--the-addresses-for-enquiries)
6. When a server is ordered: **`libc6`, and the tag.** OA-C105-01, OA-C11A-01
7. If MRV of programmes is to go on: **the document as a file, and counsel on rights.** [117 §5](../117-intellectual-property-inventory.md#5--what-reap-should-settle-first)

Everything else is ordinary technical work.

## I. What next

**C.12: private staging with a developer.** It begins when points 2 and 3 are decided, and ends with nineteen of nineteen on a real host. Beside it, without waiting: the engineer's check, and conversations with three or four owners of solar facilities who have opened the demonstration.
Not next: another product, another redesign, MRV of programmes.

| | | Condition |
|---|---|---|
| Public demonstrations | **Go** | The check from outside is sent and good |
| Private staging, synthetic | **Go to prepare. No-go today** | Budget, host, developer, `libc6`, tag |
| First real solar facility | **No-go** | Accepted staging, engineer, agreement and privacy notice, e-mail, Field on real telephones |
| Transition to try in the browser | **Go to build, small,** when somebody asks for it | The way of [115 §8](../115-public-demonstration.md#8--another-product-to-try): invented countries, not Grenada's name beside invented figures |
| MRV of programmes | **No-go** | The document, a specialist, an institution, ADR-0012 accepted |
| Sale | **No-go** | A pilot that succeeded, penetration test, contract, support |
