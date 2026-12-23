# C.10.8 · Private staging assurance and the first pilot: report

23 December 2026. Start: `main` at `83c7e112`, the commit after `v1.0.0-rc.3` was recorded. End: `main` at the merge of the pull request with this report. `v1.0.0-rc.3` stays where it is, on `12a39fd`.

**Nothing was published, deployed, bought, signed or connected. All data is invented.** The work was done and checked by the same developer process; nobody else has validated it.

## 1. In short

**What is different now.** The unchanged staging files run with their real settings on one machine: encrypted database, storage and sign-in, reverse proxy, scanner, gateway. Twelve failures were made on purpose, and the whole system was brought back on a new database server and an empty bucket. Two invented customers went from the contract to the accepted report. All of this repeats with every change.

**What it showed.** 28 defects, all corrected. The ones that would have hurt most:

- a short failure of the database signed people out of the web applications, and two open tabs could end every session of a person;
- the restore script stopped on a **new** database server, the case it was made for;
- when the worker or the database stopped, nobody was told;
- `1,5` in a file was imported as 15 kWh, and a planned facility showed production;
- Energy called every reading synthetic, also those of a real customer.

**What it did not change.** There is no staging system. 0 of 19 acceptance tests have been done on a hosted one. There is no customer, contract or approved text. Three things stand in the way, and none of them is software: accounts and a budget, the next release candidate, and decisions with counsel.

**The next candidate is needed.** The Node.js in the image of rc.3 is behind a security release of 9 December. The publication refuses such an image now. Recommendation: `1.0.0-rc.4` ([§6](#6-the-next-candidate)).

## 2. Pull requests

| # | What | Merge |
|---|---|---|
| [#78](https://github.com/chrisjralexis/troposEVapp/pull/78) | Security of the images, and a release that refuses an old Node.js | `7bd8114` |
| [#79](https://github.com/chrisjralexis/troposEVapp/pull/79) | Staging rehearsed with its real settings; one command for the acceptance | `8a5854c` |
| [#80](https://github.com/chrisjralexis/troposEVapp/pull/80) | Failures, recovery, the way back to rc.2 | `33f7055` |
| [#81](https://github.com/chrisjralexis/troposEVapp/pull/81) | The first pilot with invented customers; the import | `c830595` |
| [#82](https://github.com/chrisjralexis/troposEVapp/pull/82) | Privacy requests; the API of the first offering | `f7bb0f2` |
| [#83](https://github.com/chrisjralexis/troposEVapp/pull/83) | First-pilot package, website rehearsal, assessment packages | `08238af` |
| This one | Report and registers | — |

Each passed all eight required checks on the exact commit that was merged. No check was changed, no test removed, no screenshot baseline changed. Tests that existed before were changed only where the behaviour was changed on purpose: a stolen cookie (#80), two values of the import (#81), erasing data (#82, now switched on for that test).

## 3. Defects

| Where | Number | The important ones |
|---|---:|---|
| Images (#78) | 2 | Node.js 22.23.5 behind a security release, **reported by no scanner**; the image could not be built when its base was already up to date |
| Settings and alerts (#79) | 4 | An alert that could not be delivered was lost without a word; `verify --url` took a web page for the readiness of the API; storage that refuses the request for encryption made every upload fail |
| Failures and recovery (#80) | 8 | Sign-outs, restore on a new server, silence when the worker stopped, requests that waited without an end, web servers killed in the middle of their requests |
| Import, Energy, reports (#81) | 10 | A comma that multiplied by ten; days that do not exist; readings of the year 2036; production of a planned facility |
| Screens and administration (#82) | 4 | "Synthetic data" above real readings; advice about a connection that does not exist; one administrator could erase a person's data for good, although REAP has not decided who may |

Tables with cause and correction are in the pull requests and in the [record of the pilot](c10.8-synthetic-pilot.md#3-what-the-rehearsal-found).

## 4. The images

[Review](../security/c10.8-container-review.md) of 23 December, Trivy 0.76.2, high and critical. Nothing was suppressed or accepted.

| Image | Now | Open |
|---|---|---|
| Tropos | Node.js 22.24.0. Server and gateway packages: no finding | `CVE-2026-146838` in Debian's `libc6`, without a correction. **It blocks the publication** (OA-C105-01) |
| HAProxy | 3.2.29 | BusyBox `CVE-2026-124747`, three entries. A corrected image is built and tried in CI: 0 findings. REAP decides whether to use it (OA-42) |
| ClamAV | 1.5.5, the newest | The same |
| Traefik | Comes with Dokploy | The same. Look again when the server is made |

A scanner reads lists of packages, and the Node.js of our base image is in none. `scripts/base-image-digests.mjs` asks nodejs.org now, and a release is refused when the image is behind.

## 5. The staging rehearsal

**One machine, invented data, stand-ins for the companies outside.** It replaces no hosted test.

| | Result |
|---|---|
| Settings | The preflight accepts them; it refuses missing, contradictory, unsafe and placeholder values |
| Start from nothing | 80 migrations in 3 s; first administrator by invitation |
| **Both API copies restarted under load** | Exact rc.3: 1,314 requests, **0 failed**. Update to the image with the newer Node.js: 1,313, 0 failed |
| Gateway and field visit through the reverse proxy | 89 of 89 checks |
| **Twelve failures** | All as expected. A stopped worker is reported after 72 s |
| **Recovery** | Backup 2 s. New database server and empty bucket: ready 10 s after the start; 149 tables the same by content, every file by its hash. A database of this size is small; the time at a provider will be another |
| Update of the web servers | About 5 s without an answer, 8 before. The API has none |
| rc.2 after a facility was closed | Refused by the database since `0096`, until the owner decides (OA-C107-02). Shown with the real image |

**Acceptance tests S1 to S19** ([80 §10](../80-dokploy-staging-package.md#10-staging-acceptance-tests)):

| | |
|---|---:|
| Can be rehearsed on one machine | 19 |
| **Done on a hosted staging system** | **0** |
| Reported by the tool in a rehearsal | `BLOCKED`, whatever the substitute did |

What a rehearsal cannot show: a real identity provider with two-step sign-in, the provider's backup, real certificates and names, load on the real server, an alert that reaches a person.

## 6. The next candidate

Recommendation: **ask for `1.0.0-rc.4`** once this report is on `main` (OA-C108-01). The tag needs its own approval, as before.

| Since rc.3 | Why it matters for staging |
|---|---|
| Node.js 22.24.0, HAProxy 3.2.29 | rc.3 cannot be published |
| Sessions, alerts, restore, limits for waiting (#79, #80) | These errors would have been met in the first weeks |
| `0096`, additive; 81 migrations | rc.3 runs on the new schema; the way back stays open |
| Import and planned facilities (#81) | The first thing a pilot does |
| Erasure off (#82) | One administrator could erase a person's data, and nobody can undo that |
| Real readings no longer called synthetic (#82) | The first customer would have seen it on the first page |

Not in it: a correction of `libc6`. If Debian has none when the server is ready, REAP decides then; an exception would have to be part of the tagged source, which means another candidate. **So the tag can wait until the server exists.** Asking for it earlier does no harm.

## 7. The synthetic pilot

Two customers, a service provider, four facilities, two months. [Record](c10.8-synthetic-pilot.md). **It is not commercial validation.**

| | |
|---|---|
| Fourteen days against an independent reference | 12 within 2 %, two explained by a person. The criterion is 12 |
| Reports | Five, with seven revisions; one disputed and corrected; one replaced after a late file |
| Planned facility | No production, although somebody imported readings |
| Requests for the other customer's data | 30, all refused with 404 |
| The way out | 5,848 intervals taken along with their origin |

## 8. Commercial and legal preparation

[First-pilot package](../108-first-pilot-review-package.md), **DRAFT — NOT APPROVED**: scope, twelve decisions with options and their consequence in the software, consent form, outline of the agreement, data schedule, privacy notice statement by statement, evidence, leaving, support and incidents, responsibility for reports, acceptance, evaluation. Thirteen parts drafted, **none approved**.

Three facts it brings to light: there is no single export of everything a customer has; an organisation cannot be deleted; nobody is named as responsible for personal data.

[Independent assessments](../109-independent-assessment-packages.md): seven packages with scope, conditions, competence, evidence, criteria and stop rules. **None has taken place.** Three can start without staging: a new developer, accessibility, the engineer's check of the calculations.

**Website:** publication and preview rehearsed as one command with the real server configuration; two mistakes made on purpose are noticed. [One page for the owner](../106-website-publication-runbook.md#0--for-the-owner-one-page). Not published.

## 9. API and screens

- **API:** 137 of 369 operations describe their answer (87 of 368 before): the whole first offering. Every answer in every Core test is held against its description. 89 refusals that the document did not name are in it.
- **Privacy requests** (N10): administrators see what waits, since when, and the history of a request. It decides nothing. Erasing is off until REAP has decided (`PRIVACY_ERASURE`).
- **N13** (correct a vehicle, depots, add a charger): not done. It belongs to a charging pilot.
- **Screens:** every screen of the five applications at 320, 390, 430, 640, 768, 1024, 1280 and 1440 px: nothing cut off, no serious finding of the automatic rules.
- **The pages of a pilot with content in them** showed what empty pages do not: "synthetic data" in the header of every deployment; advice to check a connection that a facility with files does not have, with overdue work hidden behind it; a simulation offered where there is none. All corrected. Smaller: a report's status is visible on a phone, times stay on one line, the button for choosing a file looks like the others.
- **Design system** (B27): 77 % of the most used screens, unchanged; 38 % of all files (37 % before). New screens use it. The rest is mostly Operations, 15 to 25 days, one screen at a time.
- **Not a statement of conformity with WCAG.**

## 10. Tests

On the exact commit of #82, the last change of software in this phase:

| | #78, the first | #82 |
|---|---:|---:|
| Core API, PGlite | 1,336 | 1,395 |
| Core API, PostgreSQL 16, as a person without special rights | 1,366 | 1,426 |
| Browser, Chromium | 375 + 4 | 380 + 4 |
| Firefox, WebKit, telephones (emulated) | 86 | 86 |
| Rehearsal of staging in CI | relaxed settings | real settings; 1,314 requests during the restart of both API copies, 0 failed; 89 of 89 checks with gateway and field visit; all 19 acceptance tests, in two jobs; 8 of the 12 failures; recovery on a new server |
| Android and iOS compile; start on Windows | yes | yes |

**Runs that failed on the way:**

| Run | Cause | What was done |
|---|---|---|
| #78, first | The base image was already up to date, and `os-patch.sh` treated "nothing to update" as an error | Corrected, with a test against real packages |
| #80, first | The backup tools wrote files as administrator; an ordinary user could not remove them | They run as the person who starts them |
| #80, second | A test gave a healthy database 50 ms for a whole check; in CI it took 113 | The test uses the real 20 s and a simulated clock only where the database is silent. The failure was reproduced first |

**B42, the first page in Firefox:** 69 completed cross-browser jobs since the newer Playwright, no hang (51 in C.10.7; before it 9 in 200). It is counted again at 100. The three failed jobs among them had other causes, recorded in the reports of C.10.6 and C.10.7.

**Limits.** One developer process. One machine. Small amounts of data. Simulated services outside. No person with a screen reader, no real telephone, no real equipment, no real customer.

## 11. Scorecard

Counted in the same way as in [C.10.7 §11](phase-c10.7-report.md#11-how-ready-is-it). Documents that were written do not raise a number about things that have to exist.

| Question | Before | Now | Counted how |
|---|---:|---:|---|
| **Planned software built** | 93 % | **93 %** | 50 journeys: 42 built, 5 with simulated counterparts (0.7), 3 partly (0.4). Privacy requests stay "partly": they can be seen, not decided |
| **Quality and test evidence** | 4½ of 8 | **7 of 8** | Eight kinds of evidence, below |
| **Handover to a developer** | 85 % | **85 %** | Ten conditions: 8 met, 1 half (API answers), 1 not (an independent first day) |
| **Preparation of staging in software** | 14 of 17 | **17 of 17** | The list in [107 §1](../107-staging-readiness.md#1-software-done); three were added and done in this phase |
| **Private staging itself** | 40 % | **40 %** | Ten conditions: 4 met, since rc.3 has its tag. The other six are accounts and things at a provider, and an image that may be published |
| **Commercial documents prepared** | 6 of 13 | **13 of 13 drafted, 0 approved** | The parts of [108](../108-first-pilot-review-package.md) |
| **Conditions for selling** | under 10 % | **under 10 %** | Nine [prerequisites](../handbook/13-launch-prerequisites.md#1--prerequisites-by-stage) of an Energy pilot: none met, one partly |
| **Energy and Field pilot** | rehearsed in parts | **rehearsed as a whole; 0 of 7 criteria met** | [108 §11](../108-first-pilot-review-package.md#11--acceptance). Only a real pilot meets them |
| **Security** | 1 blocking finding, and 1 that nobody knew of | **1 blocking finding** | `libc6`; the other was Node.js. No independent test (OA-21) |
| **Design system on screens** | 77 % · 37 % | **77 % · 38 %** | `scripts/ds-adoption.mjs`: the most used screens · every file |
| **API answers described** | 24 % (87 of 368) | **37 % (137 of 369)** | `docs/api/openapi.yaml` |

*Quality:* already there: the eight required checks; both databases; three browsers; both native builds. New: recovery with every table compared by content (half before: eight totals); failures made on purpose; the real settings of staging. Still missing: a review by somebody else.

*Commercial documents:* there before: scope, onboarding form, evidence, acceptance, responsibility for reports, evaluation. New: decisions, agreement, data schedule, privacy notice, leaving, support, notice of an incident.

## 12. What depends on others, and what the owner can do

No software is waiting for software. Everything below waits for a person, an account or a contract.

**A. Decisions without cost**

| | Decision | Result |
|---|---|---|
| 1 | A second administrator for GitHub (OA-C9V-02); secret scanning and push protection on (OA-03) | One lost account no longer stops everything |
| 2 | The rule for going back with a closed facility (OA-C107-02) | The database then lets rc.2 through, or never does |
| 3 | Ask for `1.0.0-rc.4` (OA-C108-01) | A candidate that can be published once `libc6` is settled |
| 4 | Let somebody new try the first day (OA-C104-01, [109 §1](../109-independent-assessment-packages.md#1--a-new-developer)) | Takeover becomes a fact and not an estimate |

**B. Accounts and money** (nothing works without them, and they take the longest)

| | | |
|---|---|---|
| 5 | The staging budget (OA-14), then domain, server, PostgreSQL, storage, identity provider (OA-09 to OA-13) | Six conditions of staging depend on them. The [schedule](../93-infrastructure-schedule-and-budget.md) has the estimate |

**C. For a qualified person**

| | | |
|---|---|---|
| 6 | The engineering lead: calculations, sentences, who approves which report ([109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports), OA-C963-01, OA-C10-01) | A report may carry REAP's name |
| 7 | `libc6`, HAProxy, ClamAV when the server is ready (OA-C105-01, OA-42) | The image can be published |

**D. With counsel**

| | | |
|---|---|---|
| 8 | [108 §2](../108-first-pilot-review-package.md#2--decisions): retention, liability, responsibility for data, who approves an erasure; agreement and notice (OA-15, OA-C963-02) | Real customers and real personal data become possible |

**E. Only when staging exists:** publish the image (OA-24, OA-40), S1 to S19 (OA-37), restore at the provider, somebody who answers alerts (OA-27), penetration test (OA-21), Driver on telephones (OA-35), the first customer (OA-20).

## 13. Recommended next phase

**C.10.9: private staging, for real.** It starts with the budget and the accounts (B), not with software. While they are being made: `rc.4`, a new developer's first day, and the engineer's check. If nothing outside can start, more software would add little: the next useful step is a person who uses it.
