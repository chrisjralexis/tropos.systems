# 109 · Independent assessments: what to hand over (C.10.8)

> **None of these assessments has taken place.** The packages were prepared by the people who wrote the software. What they tried themselves is preparation, not an independent result. Nobody was asked, no device was bought, nothing was sent.

For each: what is examined, what has to be ready, who can do it, what to hand over, when it is passed, when to stop. The same form for findings and the same rule for a second test hold for all ([§8](#8--findings-and-second-test)).

| # | Assessment | Can start | Needs money | Register |
|---|---|---|---|---|
| 1 | [Developer takeover](#1--a-new-developer) | **Now** | A developer's time | OA-C104-01 |
| 2 | [Penetration test](#2--penetration-test) | After staging | Yes | OA-21 |
| 3 | [Accessibility](#3--accessibility-review) | **Now**, on the demonstration; again on staging | Yes, unless somebody is available | OA-28 |
| 4 | [Driver and Field on real devices](#4--driver-and-field-on-real-telephones) | Field after staging, in the browser; Driver after the build accounts | Accounts, telephones | OA-35, OA-C9H-01 |
| 5 | [Energy engineering](#5--energy-calculations-and-reports) | **Now** | The engineering lead's time | OA-C10-01, OA-C963-01 |
| 6 | [Edge on a bench](#6--edge-on-a-bench) | After the decision on laboratory and devices | Yes | OA-C9H-02, 03 |
| 7 | [Acceptance by a pilot customer](#7--acceptance-by-a-pilot-customer) | After staging and the agreement | — | OA-C9R-03, OA-20 |

Three can start without staging: 1, 3 and 5.

## 1 · A new developer

| | |
|---|---|
| **Question** | Can somebody who has never seen Tropos start it, change it and release it, with the repository alone? |
| **Scope** | The [first day](handbook/12-onboarding.md), one small change with a test up to an approved pull request, one rehearsal of the staging stack, one restore |
| **Before** | Read access to the repository. Nothing by word of mouth |
| **Who** | TypeScript and SQL for three years or more, Docker; no part in Tropos so far |
| **Environment** | The person's own computer (Windows, macOS or Linux), Node 22.13 or later, Docker. No secret is needed |
| **Hand over** | The link to the repository and this page, nothing else |
| **Record** | Start and end of every step; every question that the documents did not answer; every command that failed |
| **Passed** | Demonstration runs in under two hours; the small change passes `npm run check` on the first day; the rehearsal ends `VERIFIED`; at most three questions needed a person |
| **Stop** | After two hours without progress at one step: note it, get help, go on |

Tasks to choose from: a new column in a table of Energy with its test; a new warning of the CSV check; one more described answer in `openapi.yaml`.

```sh
npm ci && npm run check
node scripts/staging-rehearsal.mjs up --image <a locally built image> && node scripts/staging-rehearsal.mjs recover && node scripts/staging-rehearsal.mjs down
```

## 2 · Penetration test

| | |
|---|---|
| **Question** | Can somebody with or without an account see or change what they may not? |
| **Scope** | The [list](qa/c8-security-disclosure-assurance.md#5-penetration-test-scope-and-checklist-for-an-independent-tester), and what was added since: Field synchronisation, gateway enrolment and signatures, closing of facilities, report sealing, CSV import, session sharing between tabs |
| **Not in scope** | Denial of service, social engineering, the companies that host, any real equipment, production |
| **Before** | Staging accepted; a written permission of REAP and of the host; synthetic data only; a backup taken; one contact who answers |
| **Who** | A company or person with evidence of web and API tests (for example OSCP, CREST or comparable), independent of the developers. A pure scan is not enough |
| **Environment** | Staging. Two organisations, one account per role in each. The address of the tester is let through the access control |
| **Hand over** | [Architecture](handbook/02-architecture.md), [API](api/openapi.yaml), [security and roles](handbook/06-security.md), the accounts by a safe way. The source is public |
| **Record** | Report with severity (CVSS 3.1 or 4.0), steps to repeat, requests and answers. Sent encrypted, **not** as a GitHub issue |
| **Passed** | No critical or high finding open; each medium one has a date or a written decision of the owner; second test done |
| **Stop** | Real data appears; another system is reached; staging stops answering. Tell the contact at once |

Start with what matters most: reading a report, a document or an interval of the other organisation; a technician seeing money; an approval by the person who prepared; a reading in the name of a gateway.

## 3 · Accessibility review

| | |
|---|---|
| **Question** | Can people who use a screen reader, only a keyboard, magnification or a switch do the main tasks? |
| **Scope** | The [script](qa/c9.1-accessibility-test-package.md) for Energy, Operations, Transition and Driver, plus Field: today's work, one checklist, one photograph, sending; and the website |
| **Before** | Nothing: the demonstration is enough (`npm run demo`) |
| **Who** | Somebody who works with WCAG 2.2 and assistive technology; at least one tester who uses a screen reader every day |
| **Environment** | NVDA with Firefox, JAWS or Narrator with Edge or Chrome, VoiceOver on macOS and iOS, TalkBack on Android; widths 320 and 1280; 200 % and 400 % zoom |
| **Hand over** | This page, the script, the addresses, the names of the demonstration accounts |
| **Record** | Per finding: page, step, criterion, what was heard or seen, what was expected, a recording if possible |
| **Passed** | Every main task can be finished with each combination; no finding of level A open; AA findings have a date |
| **Stop** | A task cannot be finished: note it, take the next one |

Checked automatically so far: rules of axe on the main pages, focus order, names, widths from 320. That finds only a part. **It is not a statement of conformance.**

## 4 · Driver and Field on real telephones

| | |
|---|---|
| **Question** | Do they work outside, on ordinary telephones, with bad reception? |
| **Scope** | Field: the [scenarios S1 to S6 and S8 of the trial](99-c9h-field-employee-trial.md#6-scenarios-each-run-at-least-once-per-technician) without employees first. Driver: the [device script](70-driver-native-testing.md) |
| **Before** | Staging with sign-in. Driver: accounts at Expo, Apple and Google, the address of staging in `eas.json`. Field runs in the browser and needs no store |
| **Who** | Two people who did not build it; one of them with experience on site |
| **Environment** | An older and a new iPhone; a new Android, and a cheap one with little memory. Sunlight, gloves, aeroplane mode, a place with one bar of reception |
| **Hand over** | Test accounts, invented facilities, printed QR codes of test chargers and equipment |
| **Record** | Device, system version, scenario, time, what happened; for Field also what was sent twice or not at all (it must be nothing) |
| **Passed** | No work lost in ten interruptions; no blocker; battery and storage recorded; every photograph arrives once |
| **Stop** | Work is lost, or somebody else's work is visible |

Trying it with employees is another step. It needs an information sheet and a decision (OA-C9H-01).

## 5 · Energy calculations and reports

| | |
|---|---|
| **Question** | Are the figures, their names and the sentences in reports right for REAP's customers? |
| **Scope** | (a) the [hand cases](qa/c9-calculation-verification.md) of every indicator; (b) one monthly report of the [synthetic pilot](qa/c10.8-synthetic-pilot.md) recalculated from the CSV; (c) the reference yield and the emission factor; (c2) what counts as an outage of an inverter: major and critical alarms, 06:00 to 18:00, overlapping ones once, nothing without a source of alarms ([53 §4a](53-energy-data.md)); (c3) solar energy, the building and the battery: the rule and each of its limits ([53 §2a](53-energy-data.md), [Stage 1](qa/stage1-defensible-figures.md)), above all whether nothing at all should be said for a battery that the sun charges; (d) the [sentences of the assistant](qa/c10-engineering-review-worksheet.md); (e) the checklists of commissioning and of replaced equipment |
| **Before** | Nothing. No account is needed: a calculation sheet is enough |
| **Who** | An electrical or energy engineer with experience of PV yields, who did not write the software |
| **Environment** | Spreadsheet; the demonstration for the screens |
| **Hand over** | [Definitions](14-energy.md), the CSV files (`PILOT_OUT=<folder> npx vitest run test/c108-pilot-rehearsal.test.ts` in `services/core-api` writes them), the report |
| **Record** | For each indicator: own value, value of Tropos, difference, right or wrong, remark |
| **Passed** | Differences only by rounding; each definition accepted or replaced; the emission factor has a source and a date; every sentence kept, changed or removed; signed by the engineer |
| **Stop** | A figure is wrong by more than rounding: no report leaves REAP until it is explained |

## 6 · Edge on a bench

| | |
|---|---|
| **Question** | Does the gateway read a real inverter and a real meter correctly, and never write? |
| **Scope** | The [programme of the laboratory](100-c9h-edge-laboratory-plan.md#4-test-programme) |
| **Before** | The maker's official register description; decisions L1 to L6; a room, protection and a responsible electrician; one gateway ([specification](101-c9h-edge-procurement-specification.md)) |
| **Who** | An electrician for everything on the electrical side; a developer for the gateway |
| **Environment** | Bench, without connection to a customer and without the public grid where the plan says so |
| **Hand over** | Gateway with a signed build, the register table made from the maker's document, the comparison sheet |
| **Record** | Reading of the gateway beside the device's display or a calibrated meter, with date and number of the calibration; a recording of the bus that shows no write command |
| **Passed** | Differences within the tolerance that the maker states; no write command in the recording; no reading lost in the interruptions of the programme |
| **Stop** | The [rules](100-c9h-edge-laboratory-plan.md#7-stop-rules) of the laboratory; any effect on the device |

Tropos has no register tables of makers. They are taken from the official document or not at all.

## 7 · Acceptance by a pilot customer

| | |
|---|---|
| **Question** | Is the service right and useful for the customer? |
| **Scope** | [Criteria A1 to A7](108-first-pilot-review-package.md#11--acceptance) |
| **Before** | Staging accepted, agreement signed, decisions made, people named |
| **Who** | The customer; REAP's pilot engineer. The developers do not judge |
| **Environment** | The environment agreed for the pilot, with the customer's own facility |
| **Hand over** | Invitation, one page of explanation, contact |
| **Record** | The table of part 11, the comparison of 14 days, two reports with the customer's answer |
| **Passed** | All seven criteria |
| **Stop** | As in part 11 |

## 8 · Findings and second test

One row per finding. Security findings go to the owner in private; everything else can be an issue without names or real data.

| Field | Content |
|---|---|
| Number, date, assessment, version (the commit) | |
| Where, and the steps to see it again | |
| What happened · what was expected, and where that is written | |
| Severity | **Blocking**: loss of data, foreign data, danger, wrong figure to a customer · **Serious**: a main task is impossible · **Medium**: possible with a detour · **Small** |
| Evidence | Picture, recording, request (without a password or token) |
| Answer of REAP, person responsible, date | |
| Second test: version, date, who, result | |

1. The correction gets a test that fails without it, where that is possible.
2. **The person who found it** tests again, on the corrected version, and also what lies next to it.
3. Only then is the finding closed. "Cannot be seen again" without a cause stays open.
4. If something is accepted instead of corrected, the owner writes down why and until when.

The assessor writes a page at the end: what was examined, what was not, the open findings, a clear opinion, name and date. REAP keeps it with its own records. This repository notes only that the assessment took place, for which version, and what remains open.
