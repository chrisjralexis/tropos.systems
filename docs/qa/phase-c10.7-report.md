# C.10.7 · Quality assurance, regression hardening and refinement: report

23 December 2026. For REAP and for developers. A record of its date: the present state is in [00 · Current status](../00-current-status.md).

## Morning briefing

**What was achieved.** Everything built in C.10.5 and C.10.6 was tried again with the intention to break it. 41 defects were found, reproduced and corrected, 13 of them serious; most could not be seen on a normal day. All corrections are on `main`, each with a test that fails without it. The slowest pages of a large organisation are up to 90 times faster.

**What remains.** Nothing that software alone can close before a staging system: real connections, two screens for later (N10, N13), older screens on the design system ([list](remaining-developer-work.md)).

**What needs your attention**, in this order:

| # | Decision | Why now |
|---|---|---|
| 1 | Nominate `1.0.0-rc.3` for private staging (OA-C105-02) | rc.2 has at least six of the 13 serious errors listed here (O2, D1, D5, A2, C1, C2). It should not be deployed |
| 2 | The finding in `libc6`: wait for Debian, or an exception with an end date (OA-C105-01) | It stops every image, rc.2 and rc.3 alike |
| 3 | A second administrator for the repository (OA-C9V-02) | One person holds all access |
| 4 | The rules for closing a facility, for replaced equipment, and five sentences of reports (OA-C106-01) | Before the first pilot facility |

**Next milestone:** rc.3, then a private staging system. Both wait for decisions 1 and 2, and for a host.

**This is work by the developer, tested by the developer.** No customer, no real equipment, no real money, no independent person has used it.

## 1. Start, end and pull requests

Start: `main` at `2ea1e58`. End: `114c7f1`.

| Pull request | Content | Checked commit, run | On `main`, run |
|---|---|---|---|
| [#71](https://github.com/chrisjralexis/troposEVapp/pull/71) | Life of a facility, Field, Edge | `9908425`, [51257402022](https://github.com/chrisjralexis/troposEVapp/actions/runs/51257402022) | `ef87892`, [51261618508](https://github.com/chrisjralexis/troposEVapp/actions/runs/51261618508) |
| [#72](https://github.com/chrisjralexis/troposEVapp/pull/72) | Operations, Driver, Transition, usage evidence | `41876fc`, [51263345228](https://github.com/chrisjralexis/troposEVapp/actions/runs/51263345228) | `753872f`, [51267838705](https://github.com/chrisjralexis/troposEVapp/actions/runs/51267838705) |
| [#73](https://github.com/chrisjralexis/troposEVapp/pull/73) | Keyboard, clear failures, map, website | `bd114f2`, [51280257223](https://github.com/chrisjralexis/troposEVapp/actions/runs/51280257223) | `5550d1e`, [51284059423](https://github.com/chrisjralexis/troposEVapp/actions/runs/51284059423) |
| [#74](https://github.com/chrisjralexis/troposEVapp/pull/74) | Word of the customer, speed, API document, doors of the API | `3974f20`, [51284340679](https://github.com/chrisjralexis/troposEVapp/actions/runs/51284340679) | `cfd743d`, [51288317152](https://github.com/chrisjralexis/troposEVapp/actions/runs/51288317152) |
| [#75](https://github.com/chrisjralexis/troposEVapp/pull/75) | Report, status, registers | `29cf4e6`, [51289037034](https://github.com/chrisjralexis/troposEVapp/actions/runs/51289037034) | `114c7f1`, [51293357929](https://github.com/chrisjralexis/troposEVapp/actions/runs/51293357929) |

On each of these commits all eight required checks passed, and both native builds where software changed (#71 to #74). No protection was bypassed, and no check was changed.

## 2. Defects

Every one was reproduced first. "Test" names the file that holds it; they are in `services/core-api/test`, `tests/e2e`, or beside the product.

### High

| # | What was wrong | Cause → correction | Test |
|---|---|---|---|
| L1 | Closing a facility took it out of the totals of the months in which it operated | The state of today was applied to the past → the state at the end of the period | `c107-closed-facility` |
| L2 | The report of the first or last month called days before and after missing data ("52 % complete") | Expected readings for the whole month → for the days in service | `c107-closed-facility` |
| L3 | After an exchange, the past availability of inverters rose | Only the present equipment was counted → that of the period | `c107-closed-facility` |
| L6 | Capacity, tariffs and commissioning of a closed facility could be changed | Guards covered new work only → the database refuses all of it (`0094`) | `c107-closed-facility` |
| F1 | A reading sent later was described by the calibration certificate of the day it arrived | Only the present certificate was kept → each is kept, the one of the reading applies (`0095`) | `c9f1-field-visits` |
| E3 | After a stop of Tropos Core every gateway was "silent"; a loss reported meanwhile was never announced | The monitor did not know that it had not been watching → it does | `edge-monitor` |
| O1 | The daily evidence for invoices recorded almost nothing | Each day was measured in its first minute → when it is over, by the local day; up to 35 days are filled in | `c107-days` |
| O2 | An open job, alarm, case or approval older than the newest 200 disappeared | A list was cut by date → open ones first, and the screen says when there is more | `c107-open-work` |
| D1 | After a declined card, a top-up of the same amount was refused until the application was restarted | The old request was repeated → a refusal ends it; a lost answer does not | `c107-driver.spec` |
| D5 | What an operator types for a station was HTML on the map: one address could take the map from every driver, and run a script in the map's frame | Text was not treated as text → it is, in the page and in its script | `map-text`, `driver-discovery.spec` |
| A2 | The technician who did a job could record that the customer accepted it | Reading was enough → a role of the customer, as for a report. The owner of a site is one too; they were told "not found" | `acknowledgement` |
| C1 | When two people decided at the same moment, the later one won and both were thanked: a finished job became cancelled, a finding got two jobs, a warranty claim two new devices, an inspection closed over a new finding, a decision about work from the field was lost | What was judged was not looked at again before writing → the row is locked and looked at again; the second person is told | `c107-at-once` (on PostgreSQL) |
| C2 | The risk of a finding could be accepted after it was resolved, which replaced the evidence of the repair | No look at its state → refused | `c107-at-once` |

### Medium and low

| Product | Medium | Low |
|---|---|---|
| Energy | A reading accepted after the last day in the place of a missing one (L5). An alarm offered a second job and did not show that it was seen (O6). A report, a commissioning or a preview that lost the connection failed without a word (UX1) | A report for a time after closing (L4). The list of equipment said "simulated" for every device (E6) |
| Field | An instrument out of use refused earlier readings (F3). A list that was not complete did not say so (F6) | Hours in the future (F2). Hours of an older visit not shown (F4). Hours of one person that overlap are now visible (F5) |
| Edge | False alerts in the first minutes after an outage (E1) and after a renewed key (E2) | "Data loss is over" (E5) |
| Operations | "Failed payments" of the latest 200 only (O3). One double click made two records (O4). The charger list took 1.5 seconds with 200 chargers (P1, [§6](#6-speed)) | A list that could not be loaded read as "none" (O5). Two tariffs of a site called current; drivers paid the right one (T2) |
| Driver | An older answer put an earlier balance back (D2). Stations in one place could not be told apart on the map (D6) | The same sessions added twice (D3). A receipt without a price (D4) |
| All web applications | With the keyboard, what has the focus stood under the bar at the top, about 95 times on 40 screens (A1) | Between 20:00 and midnight, tomorrow counted as today (T1) |
| Core | — | A zero byte in a request, or an unknown time zone, was answered as a fault of Core and raised an alert (S1) |
| Website | — | Behind Caddy: an error page without security headers (W1), a missing file kept as missing (W2). Descriptions cut (W3) |

Tests: `c107-*` in both folders, `edge-monitor`, `c9f1-field-visits`, `keyboard.spec`, `driver-discovery.spec`, and the website's own.

One suspected defect (L7) was withdrawn: nobody could ever have seen it.

**In rc.2 as well,** read in its source: O2, D1, D5, A2, C1 and C2 of the serious ones. The others concern functions that came after it, such as closing a facility, or were not looked up there.

**Looked at and in order:** refunds, reports, commissioning and top-ups at the same moment; Transition when the country is changed quickly; Intelligence answers that arrive after another question or facility was chosen; signing out while a charge runs.

## 3. Tests

| Suite | Passed | Failed |
|---|---|---|
| Core API, embedded database, on `3974f20` | 1,336 | 0 |
| Core API, PostgreSQL 16 with separate roles | 1,366 | 0 |
| Browser, Chromium | 375, and 4 for sign-in with an identity provider | 0 |
| Browser, Firefox, WebKit, two emulated phones | 86 | 0 |
| Whole browser suite with its files in the opposite order | 375 | 0 |
| Every screen at 320, 360, 390, 430, 640, 768, 1024 and 1280 px | All | 0 |
| Developer commands on Windows and macOS ([51280360194](https://github.com/chrisjralexis/troposEVapp/actions/runs/51280360194), on `b162be5` of #74) | Both | 0 |

**Not run in a suite:** 7 tests on PostgreSQL (five for the virus scanner, which run in a job of their own; one for the embedded database; one measurement of scale, on request only). 37 on the embedded database, most of which need PostgreSQL.

**Order.** The mandate asked about tests that change what others use. The suite was first run in the opposite order on 23 December: seven tests failed. Five depended on one overdue job that another test closed; it makes its own now. One showed the map defect D6. One expected something that a correction had changed.

**Runs that failed on the way, and why.** None was simply started again.

| Run | Cause | What was done |
|---|---|---|
| #72, first | A test asked for a request that the console no longer makes, because the figure now comes from the report (O3) | The test names the report |
| #73, third | The new map test went on before the application had answered a tap | It waits for the answer. The state of a job had also moved before its title; that test now finds the job by its row |
| #73, fourth | A mistake of this phase: the space kept free under the bar at the top moved the place that Back returns to, in the newest WebKit (Safari's engine) only, by its own 76 pixels | The space belongs to the controls now, not to the page. Measured again: nothing hidden on 40 screens in Chromium, and tried in a WebKit on the development machine; the newest WebKit in CI confirmed it |

No test was removed, no time limit or number of repeats was raised, no screenshot baseline was changed.

**B42, the first page in Firefox:** 51 completed cross-browser jobs since the newer Playwright, no hang. Before it there were 9 in 200; at that rate 51 without a hang would still happen once in ten times, so it is counted again at 100.

## 4. What each product can do

50 journeys, counted from the [matrix](c10.6-capability-and-defects.md#2--capability-and-journey-matrix). C.10.7 corrected journeys and added none.

| Product | Journeys | Built and tested | With simulated counterparts | Partly built |
|---|---:|---:|---:|---:|
| Core and administration | 7 | 6 | — | 1 (requests about personal data, N10) |
| Energy | 10 | 9 | 1 (manufacturers) | — |
| Field | 8 | 8 | — | — |
| Edge | 4 | 1 | 3 (gateway equipment) | — |
| Operations | 10 | 8 | — | 2 (correct a vehicle, add a charger, N13) |
| Driver | 4 | 4 (charging and payment are simulated) | — | — |
| Transition | 4 | 4 (invented data) | — | — |
| Intelligence and website | 3 | 2 | 1 (the model) | — |
| **Together** | **50** | **42** | **5** | **3** |

Not built, and in no journey: weather-adjusted yield (B24), approval by kind of report (B36), and the rest of the [register](remaining-developer-work.md).

N10 and N13 stay open on purpose. A screen that erases a person's data for good needs REAP's rule on who decides and when; N13 is about three days and not a correction.

## 5. Screens and accessibility

- Alarms, jobs and maintenance plans of a facility use the design system, in one place instead of two. Design system: 74 % → 77 % of the priority screens, 35 % → 37 % of all files, Energy 65 % → 71 % (`scripts/ds-adoption.mjs`).
- 640 and 320 px are what a 1280 px screen shows at 200 % and 400 % zoom. Landscape was tried at 844 × 390.
- Automatic rules of WCAG 2.0 to 2.2, A and AA: no serious or critical finding. The focus under the bar (2.4.11) was found by a script of our own; the automatic rules do not see it.
- **Not a statement of conformity.** Not done: a person with a screen reader, a real phone, enlarged text in the native application.

![A facility on a phone: alarms and what can be done about them, before in two lists and now in one](../screenshots/c107/energy-maintenance-before-after.png)

## 6. Speed

One synthetic organisation with 120 facilities, 200 chargers and 20,000 sessions. Both versions were asked in turn, and every answer was compared: the figures are the same. [Method, causes and all 23 answers](../50-performance.md#5--one-large-organisation-through-the-api-c107).

| Answer | Before | After |
|---|---:|---:|
| Operations: chargers | 1,509 ms | 17 ms |
| Energy: performance of a facility | 490 ms | 30 ms |
| Energy: preview of a report | 487 ms | 53 ms |
| Energy: portfolio | 1,333 ms | 497 ms |

Scripts, compressed: Operations 191 → 192 kB, Energy 141, Transition 107, Field 79, website none. Start: Tropos Core 16 seconds in development, the four web applications one second each, Expo 7 seconds for the page and 14 for its first bundle. These are times of one container, not of a server with users.

## 7. API document

87 of 368 operations have a described answer (57 before): work orders, maintenance, inspections, findings, warranty, and the reading side of Energy. The test harness now holds every answer of every Core test against its description. That showed 45 fields and one payment state missing from older descriptions; they are there now.

## 8. Website

Built for publication and served by Caddy on the development machine with a local certificate. `check-site.mjs` from outside: all expected. 816 links to 29 addresses, none broken. Three small corrections (W1 to W3). **Not published; no domain, record, form or contact detail was made or changed.** The [runbook](../106-website-publication-runbook.md) matches what the build makes. What the owner does before publication: OA-09, OA-15, OA-26.

## 9. Security

| Subject | Result |
|---|---|
| **Tropos image** (Trivy in CI, 23 December, high and critical) | One: `CVE-2026-146838`, `libc6`, no correction from Debian. It blocks publication, as intended. Nothing was suppressed or accepted |
| HAProxy, ClamAV, Traefik | `CVE-2026-124747` in BusyBox, three entries each; corrected by Alpine, in no published image. Not part of our image (OA-42) |
| Dependencies | Server and gateway: none. Whole repository: three moderate in Expo's build tools (C9-SEC-01) |
| Secrets | None in the files, none new in 559 commits |
| **Every operation without a sign-in** | 401, except 26 that need none by decision (reference data, sign-in itself, machines with a signature or token), listed in a test |
| **Every operation as a driver** | Answers about public things and about themselves only; listed in a test |
| **Every operation with broken input** | About 43,000 requests by eleven accounts of different roles: wrong types, dates, limits, identifiers, quotes, a zero byte. Two kinds of server error, both corrected (S1). A smaller version runs with every change |
| Found here | D5 (map), A2 (word of the customer). Every other change was read again: each asks for a role or a permission to write. Three report operations looked at the request before the sign-in; corrected |

No payment provider, AI provider, manufacturer or equipment was connected. No image was published.

## 10. From rc.2 to now, and back

PostgreSQL 16, a database filled by rc.2: 144 tables, 16,238 rows. Two migrations are new in C.10.7, `0094` and `0095`, both additive; the head is `0095`, 80 in total.

| Way | Result |
|---|---|
| Forward, six migrations | 0.8 seconds. Every value of every earlier column unchanged |
| rc.2 on the new schema | Ready; answers its requests; 30 reports identical to those of the new version |
| Back to rc.2 after the new version has closed a facility | Ready. **It shows the closed facility as operating.** The database still refuses new work and readings there; rc.2 answers with an unspecific error. rc.2 is therefore not a safe rollback without a decision ([42](../42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)) |
| Back with the backup from before | Same rows and values; rc.2 runs on it |

## 11. How ready is it?

Four numbers, because one would mislead. Each is a count that anybody can repeat, not a feeling.

| Question | Estimate | Counted how | What it does not say |
|---|---:|---|---|
| **Is the planned software built?** | 93 % | The 50 journeys: built 1, with simulated counterparts 0.7, partly 0.4 | We listed the journeys and we test them. Unknown defects are not in it: this phase found 41 in software that had passed its tests |
| **Can another developer take over?** | 85 % | Ten conditions; 8 met, 1 half, 1 not (below) | A person who has never seen it has not tried (OA-C104-01) |
| **Can it go to a private staging system?** | 35 % | Ten conditions; 3 met, 1 half (below) | Most of the rest are accounts and decisions, days rather than months |
| **Can it be sold as a service?** | under 10 % | The nine [prerequisites of an Energy pilot](../handbook/13-launch-prerequisites.md#1--prerequisites-by-stage); none met, one partly | Good software does not move this number. Contracts, hosting, privacy, legal texts and an independent review do |

- **Take over:** met: clean start on Linux; the developer commands on Windows and macOS; handbook and a guide for each product; reproducible tests in any order; register of debt; migrations rehearsed; no secrets; ownership and access described; one status page. Half: answers of the API (87 of 368). Not: a first day by an independent person.
- **Staging:** met: code on `main` with every check; configuration validated in CI; upgrade, return and restore rehearsed. Half: a release candidate (rc.2 is tagged, rc.3 is recommended). Not: an image without a blocking finding, host, managed database, storage, identity provider, name and certificate.

## 12. What remains

| Kind | What | Effort |
|---|---|---|
| Real connections | Sign-in, payment, charging back-end, manufacturers | Weeks each, after a contract |
| Design system | Older screens, mostly Operations | 15 to 25 days, step by step |
| Screens | N10, N13 | 4.5 days, before a charging pilot |
| API document | 281 answers | Small for each area |
| Checks outside | Real phones, bench test, restore drill at the host, screen reader, penetration test | Not ours to estimate |

Full list: [remaining work](remaining-developer-work.md). Every owner decision: [register](owner-action-register.md).
