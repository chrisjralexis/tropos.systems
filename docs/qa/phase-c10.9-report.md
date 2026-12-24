# C.10.9: last technical refinement, preparation of a private staging, and handover to a professional developer

23 December 2026. **Developer-verified, with synthetic data.** Nothing was tagged, published, deployed, bought, registered or connected. No outside person has checked this phase.

> **Corrected on 24 December 2026.** An [independent audit](c11a-audit-register.md) of the commit that brought this page found three high errors in Energy and Field. Three statements below were too strong when they were written and are marked with †. What holds today: [status](../00-current-status.md), [report of C.11A](phase-c11a-report.md).

## 1. Answer

**The software is not what holds up a private staging.† The recommendation is in two parts:**

| | |
|---|---|
| **Go** | for the preparation: budget, accounts, and a professional developer. The job, the order of the steps and the check for each result are written down: [111](../111-developer-takeover-package.md) |
| **No-go** | for a deployment today. There is no server, no account and no person who will run it, and the image has an open finding (`CVE-2026-146838`) that nobody but Debian or the owner can settle |

It becomes a go when the lines 1 to 10 of [111 §6](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order) are done. **It would be a go for private staging with invented data only.** Real customers need lines 11 to 22 and the [pilot package](../108-first-pilot-review-package.md).

| | |
|---|---|
| Start | `b080ecd` on `main`, eight of eight checks; the tag `v1.0.0-rc.4` on `a1ce372`, unchanged |
| End | The commit on `main` that brought this page. Pull requests: #88 (record of the tag), #89, #90 and #91 |
| Version | Still `1.0.0-rc.4`. The corrections below come **after** the tag and belong to a next candidate |
| Database | No migration: 81, head `0096` |

## 2. What was done

| Part of the brief | Result |
|---|---|
| Reconcile documents and repository | Record of the rc.4 tag; no approval was inferred from a tag or a setting |
| The four small findings of C.10.8A | Three corrected. Requests about personal data stay to read only, as asked |
| Quality review with synthetic scenarios | Every screen of Energy, Operations and Transition with one answer failing at a time; refused saves; double clicks; file imports; the pilot package read as if a customer came next week. [27 more defects](#3-defects-found-and-corrected) |
| Interface | Older pages of Energy and Operations; every screen at eight widths from 320 to 1920 px |
| API document | 218 of 369 operations describe their answer (137 before), each checked by a test: sign-in, people, organisations, administration and the whole of Energy and Field |
| For a new developer | A [map of every source file, about 430](../handbook/reference/codebase-map.md), generated and checked; the [takeover package](../111-developer-takeover-package.md) with 13 parts |
| Containers | Asked again for corrections. [None exists](../security/c10.8-container-review.md#5-looked-at-again-23-december-2026-evening-c109). Nothing suppressed |
| Staging rehearsal | Repeated in CI on every pull request, with one correction of the rehearsal itself ([§4](#4-test-evidence)). Not repeated by hand: no change touches the deployment |
| Website | Built and rehearsed again with the real server configuration. [Record](../106-website-publication-runbook.md#9--what-was-tried). Not published |
| First pilot | [Seven gaps](../108-first-pilot-review-package.md#14--what-was-still-missing-review-of-23-december-2026-c109) named; [first steps](../pilot/first-steps.md) for a customer and a technician, a draft |

## 3. Defects found and corrected

**The most important one was in the first offering.** A monthly report for a customer whose data comes from a file said "RECEIVED TELEMETRY" and that the site integration had delivered it. Energy Copilot said "Measured". A test even asked for that. Now a report says that a file or a portal supplied the readings, and *measured* means that a meter or a device delivered them.

| Group | Defects | Test |
|---|---:|---|
| **Where a figure comes from:** the case above; a customer's real inverter called "SIMULATED"; the explanation of "measured" said "synthetic here" | 3 | `energy-import`, `site-status` |
| **A failure that looked like "nothing there":** equipment, warranty claims, received data, adapters, solar resource, names of evidence; in Operations licence plans, departments, integrations | 9 | `c109-refinements` (browser) |
| **A refused save lost the text or looked saved:** inspection, finding, warranty claim, maintenance plan; the text of an incident | 5 | `c109-refinements` (browser) |
| **Pages:** a column of the facility list outside the page; a form of twelve checks in a third of it; setup steps marked as open that are not needed yet, with times in UTC; cards that touched or differed in width; a line cut on a phone; the name of a database field in a sentence | 6 | `c109-refinements` (browser), sweep of all screens |
| **Privacy and access:** a person's copy of their data had nothing of Tropos Field in it; Energy and Field had no button for that copy; stored errors were shown to administrators with addresses and keys; an organisation that does not exist had "no members" instead of "not found" | 4 | `c109-answers`, `c109-my-data` (browser) |
| **The three small findings of C.10.8A:** nights without readings are explained; the notes on observations can be read in Transition; a certificate can be chosen again | 3 | `c109-refinements`, `c108a-page-and-report`, `submission-rows` |

Checked and **not** a defect: pressing a save button twice does not save twice.

## 4. Test evidence

| | Result |
|---|---|
| Core on PostgreSQL 16 | 1,464 passed, 7 skipped, in CI (#90) and on the development computer |
| Core on PGlite | 1,433 passed, 38 skipped (they need PostgreSQL) |
| Chromium, whole suite | 393, and 4 for sign-in with an identity provider, in CI (#90). With the three new tests of the last pull request 396, on the development computer |
| Firefox, WebKit, emulated telephones | 86, in CI. None had to be repeated |
| Every screen, five applications, 320 to 1920 px | 984 visits, no finding |
| Documents, API, versions, secrets, scripts, libraries, applications | 22 checks, all passed |
| Tenant isolation, sign-in, broken input | Part of the Core suite; no new endpoint |
| Staging files with their real settings, twelve failures, recovery on a new server | In CI on every pull request |
| Android, iOS | Both compile in CI, unsigned |

**The scenarios of the brief, each with invented data**

| Scenario | What happens | Tests, for example |
|---|---|---|
| Interrupted connection | A page names the part that is missing and tries again. Field keeps every record and sends it once | `failure-matrix`, `c109-refinements`, `field-offline` |
| Malformed import | The whole file is refused, with line and reason. Nothing is written | `energy-import`, `c108a-files`, `c108a-refused-values` |
| The same thing sent twice | Applied once: files, uploads, payments, visits, decisions | `c107-at-once`, `c94-upload-idempotency`, `field-offline` |
| Stale readings | The page says up to when there are readings; a silent gateway raises an alert | `site-status`, `edge-monitor`, `c108-energy` |
| Permissions | Every operation is tried without a sign-in and as a driver, and the data of another customer is refused | `isolation-matrix`, `c107-doors`, `c109-answers` |
| Time zones | Days belong to the facility, also when clocks change † (M01: the import did it, the chart did not) | `timezones`, `local-periods`, `energy-import` |
| A closed facility | History stays, nothing new starts, figures cover the days in service | `c107-closed-facility`, `c106-lifecycle` |
| A failed upload | The file stays on the phone, or in the form, and can be sent again | `submit`, `field-phone`, `c109-refinements` |
| Measured, reported, estimated, simulated, missing | Each figure says which it is † (H01: an import could change it) | `c22-provenance`, `energy-import`, `c9-kpi-reference` |

**What failed on the way.** The first CI run of #89 stopped at three browser tests. All three were caused by the change itself: the facility list fitted the page to the last pixel on the development computer and was 10 px too wide in CI, and two older tests described the former list. The list has room to spare now, and a test measures the room. The whole browser suite should have been run before the push; it was from then on.
On `main` after #89 the rehearsal of a recovery failed once: a new PostgreSQL container answers for a tenth of a second while it is only setting itself up, and our script took that for ready. Measured, reproduced and corrected: every wait asks in a way that the set-up cannot answer (`database-wait`). Only then was the job repeated. The product was not involved; the instructions for a real server are not either.
A Driver test failed on the development computer because an old build of the Driver was used there; with a new one all 32 Driver tests pass.
The secret scanner refused a made-up key in a new test; the value was replaced before it left the computer. No test was skipped, no limit raised, no finding suppressed.

**Not tested by anybody:** a hosted system (0 of 19 acceptance tests), a real portal's file, real telephones, a screen reader, real equipment, a real identity provider.

## 5. How far each product is

Levels, not percentages: a percentage would hide what has never been tried.

| Product | Level | What is missing for the next one |
|---|---|---|
| **Core** | Release candidate | A hosted system; a real provider for sign-in, database and storage |
| **Energy** | Release candidate | An engineer's check of the figures; the file of a real portal |
| **Field** | Alpha | Technicians on site with their telephones |
| **Edge** | Laboratory alpha | A bench with a real inverter and meter |
| **Operations** | Simulated | A real charger, a payment provider |
| **Driver** | Simulated | Accounts, real telephones, a store |
| **Transition** | Demonstration | An institution and its methods |
| **Intelligence** | Off | A provider, a contract, an engineer's review of the sentences |
| **Experience Centre** | In use for demonstrations | — |
| **Website** | Ready for a decision | Domain, and the owner's yes to its text |

## 6. What stays open in the software

- Older screens of Operations and Energy repeat styles in place (B27), one class holds most of Operations. Slower to change, not wrong.
- 151 operations of the API do not describe their answer: charging, fleet, Transition, public data, administration of storage and AI. Of the first offering only three are among them: one answers with a stored file, two only refuse.
- No export of everything a customer has, no removal of an organisation (B61). No privacy notice in Energy and Field (B65): it waits for an approved text.
- Web servers run once each (B62): about five seconds without service at an update.
- Three moderate findings in Expo's build tools, not in what is delivered (C9-SEC-01). Firefox in CI (B42): 82 completed jobs without the fault.

[The whole list](remaining-developer-work.md), [technical debt](../handbook/11-technical-debt.md).

## 7. Private staging: how ready

| | |
|---|---|
| **Done, on one computer and in CI** | The staging files with their real settings, two API copies, encrypted database, storage, scanner, sign-in with a stand-in; twelve failures; recovery on a new server and an empty bucket; the way back to rc.3 |
| **Not done, because it needs accounts** | Everything on a real server: [0 of 10 infrastructure steps, 0 of 9 checks](../107-staging-readiness.md) |
| **Which version** | `v1.0.0-rc.4` can be used with invented data. Better: when the server is ready and `libc6` is decided, one new candidate with this phase in it. A new tag before that has no use |

## 8. The professional developer

One experienced full-stack engineer (TypeScript, PostgreSQL with row-level security, Linux and containers, OpenID Connect), and a deputy. [Skills, questions for the interview](../111-developer-takeover-package.md#9-who-can-do-this), [first 30 days](../111-developer-takeover-package.md#10-the-first-30-days), [what a contract can ask for](../111-developer-takeover-package.md#8-what-a-contract-can-ask-for) (draft).

| Work left | Engineer-hours |
|---|---:|
| Take over | 32–40 |
| Private staging | 80–152 |
| First Energy pilot | 40–112 |
| Before customers pay | 104–184 |
| **Together** | **256–488** |

Judgements, not offers; made without a real server. After staging is accepted they should be made again. Not in it: charging with real hardware, payments, stores, connections to manufacturers, Edge on site ([111 §7](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours)).

## 9. What only the owner can approve

| # | Decision | Register |
|---:|---|---|
| 1 | Staging budget, and the professional developer | OA-14, OA-C109-01 |
| 2 | Domain, server, database, storage, identity provider, in REAP's name | OA-09 to OA-13 |
| 3 | `libc6`: wait for Debian, or an exception with an end date. Debian does not treat it as urgent, so waiting can take weeks | OA-C105-01 |
| 4 | HAProxy and ClamAV: wait, or images of our own | OA-42 |
| 5 | A next candidate and its tag; then the publication of the image, privately | OA-24, OA-40 |
| 6 | Who may reach staging, who answers an alert | OA-39, OA-27 |
| 7 | With the responsible engineer: seven points about closing, testing and the words in reports; the daytime rule | OA-C106-01, OA-C108A-01 |
| 8 | With counsel: agreement, privacy notice, periods, who approves an erasure | OA-15, OA-C963-02, OA-C108-02 |
| 9 | The website: text, domain, day | OA-26 |

The full order: [owner register](owner-action-register.md).

## 10. Risks and limits

- **Nobody outside the development has checked** the calculations, the security or the ease of use. The last outside look, by an automated reviewer, found eight errors; this phase found 27 more. There will be others.
- Knowledge sits in documents, not in a person. Until somebody has done the first day alone, nobody knows whether they are enough (OA-C104-01).
- Everything ran on one computer and in CI. A provider's database, storage or sign-in can behave in another way.
- The review of the images could not read Debian's own page, only what others quote from it.
- One GitHub account can lock REAP out of everything (OA-C9V-02).

## 11. What AI can still do at low cost, and what it cannot

| AI, with a person who reads the result | Only a qualified person |
|---|---|
| The remaining 151 API answers; older screens on the design system, a few at a time | Decide on a risk, sign a contract, approve a report |
| Corrections after a real import, a penetration test or an accessibility review, each with a test | The engineer's check of the calculations and sentences |
| Monthly updates with the full tests, prepared as pull requests | Accounts, secrets, server, and the answer to an alert at night |
| Drafts for counsel and customers | Law, privacy, insurance; the penetration test; the screen reader; the bench with real equipment; training of people |
| Export of everything a customer has, once REAP has decided what belongs in it (B61) | Whether customers want this, and what they pay for it |

**More development by AI alone no longer brings Tropos closer to a customer.** What is missing is a server, a person and decisions.

## 12. Next phase

**C.11, private staging, led by the professional developer.** In this order: budget and accounts (owner), takeover test (developer), decision on `libc6`, next candidate, lines 11 to 21 of [111 §6](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order). At the same time, without staging: the engineer's check of the calculations, and counsel's review of [108](../108-first-pilot-review-package.md).

**Go for that preparation. No-go for a deployment today, and for any customer's data before staging is accepted.** Eight green checks are the condition for a merge. They are not a certificate, not an acceptance and not proof of production readiness.
