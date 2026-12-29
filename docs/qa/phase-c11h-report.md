# C.11H · Independent findings, a beta test over time, and pilot readiness

28 December 2026. Baseline `c3ab883` (main, `1.0.0-rc.5`, no tag). An independent debugging exercise by Codex was reviewed and integrated; every product was tested again, this time with a question that earlier rounds had left out: **what happens when Tropos runs for months?** Synthetic data only. No version, tag, image or deployment was made.

## 1. Starting point

| | |
|---|---|
| Main at the start | `c3ab883`, all checks green, no open pull request, nothing uncommitted |
| Versions | Ecosystem `1.0.0-rc.5` (prepared, not tagged); last tag `v1.0.0-rc.4` |
| Changes since the independent review | None: its base was the head of main |
| On the internet | Website and public demonstration. The last revision that was reported from outside is older than the files handed over ([status](../00-current-status.md)). Tropos' developers cannot reach either address |
| Result | #116 (Energy), #117 (applications), and the pull request of this report (website, documents) |

## 2. The independent handoff

Two patches, a script and a description. Its tests were run against unchanged main first: nine failed, as described. Its first correction stands in the history under the name of its author (`2852228` and the first website commit).

| | Finding | Verdict | What the review changed |
|---|---|---|---|
| DBG-01 | Absent timestamps were not mentioned | **Accepted** | The message names whole days and the longest gap, and says when every gap is overnight. Otherwise a portal without rows at night looks faulty at every import |
| DBG-02 | Files without usable readings were accepted | **Accepted** | Added: a file in which no cell is filled says so. It stays allowed, because a record of a gap is a record |
| DBG-03 | An hour changed when it was divided | **Accepted.** 750 of 1,000 synthetic hours were wrong on main, 0 after | 5,000 more hours with one to six decimals. Register readings are rounded before they are subtracted, so that the parts add up to last minus first |
| DBG-04 | The same in both Huawei paths | **Accepted** | See H-01 to H-03: more was wrong there |
| DBG-05 | File and settings could be changed during a check | **Accepted.** No wrong import was possible: the server binds the token to file, settings and facility | — |
| DBG-06 | React warned about a row | **Accepted as supplied** | Every application was then used at random in development builds, where such warnings show |
| DBG-07 | Words on the website went beyond the facts | **Accepted, reworded.** "Would use" weakened a sentence that can simply say *proposed*. A true statement about the software (who can open a customer's records) was taken out by the patch and is back, more exact | |
| DBG-08 | The privacy page spoke for the host as well | **Accepted, more exact:** the host's script is delivered, and the page's policy instructs the browser not to run it ([106 §10](../106-website-publication-runbook.md#10--what-the-live-site-showed-and-netlifys-own-script)) | |

**Rejected:** none of the findings.

## 3. Defects found and corrected

P1: wrong figure, wrong person, or something lost. P2: misleading or fragile. All with a test that fails without the correction, unless stated.

| | Where | | What happened | Why | Now |
|---|---|---|---|---|---|
| H-01 | Energy | P1 | Quarters made from Huawei's hours were stored as *reported* | The connector copied three fields and dropped the mark; a comment beside the write said the opposite | *Calculated*, also in the simulation. The connector cannot be enabled, so no real reading is affected |
| H-02 | Energy, formats of manufacturers | P2 | A blank text became zero. Power read once in a quarter counted as a third of it | `Number('')` is 0; samples were added without counting them | Missing |
| H-03 | Energy, formats | P2 | A register read after a gap put all the energy of the gap into one interval | The rule of the file import was not applied there | No interval has it |
| H-04 | Energy | P1 | Self-consumption of −25 %, and savings on energy that the panels did not give | More export than generation (a battery charged from the grid, a meter) was not thought of | Not known, by one rule for page, indicators and report |
| H-05 | Energy | P2 | An import could remove an earlier reading without a word | An empty cell in a filled row replaces it, by design | The check says how many |
| H-06 | Energy | P1 | Preventive work was assigned to a person whose account was closed | The plan's technician was never looked at again | Open, for a supervisor; the log says why |
| H-07 | Energy | P1 | Plans went on for equipment that had been exchanged | The same | They follow the exchange, or end |
| H-08 | Energy | P1 | One failing plan stopped the plans of every customer | One transaction for all | One each, with an alert |
| H-09 | Energy | P1 | After an interruption of months, only the last month got its report draft | The period was taken from today, not from the day that was due | Every missed period |
| H-10 | Energy | P2 | Work of a person who had lost access looked assigned | Only the name was shown | Named; counts as unassigned |
| H-11 | Energy | P1 | Equipment marked as taken out was still counted in availability, and could come back without being counted against the plan | No last day was written | Last day; checked return; exchanged equipment stays out |
| H-12 | Energy | P2 | The audit log did not say what a capacity or a tariff had been | Names of fields only | Values before and after |
| H-13 | Energy | P2 | Two people editing one facility: the second put back what the first had corrected | The form sent every field | Only what was changed |
| H-14 | Core | P2 | A background job could be started twice | Twenty are claimed together; the lease of the last could end before it began | Checked and renewed at each start |
| H-15 | Core | P2 | A day without a worker was never reconciled (invented payments) | Only "yesterday" was looked at | Up to seven days back |
| H-16 | Driver, web | P2 | Icons were not hidden from screen readers | Two native properties mean nothing in a browser | Hidden; phones unchanged |
| H-17 | Build tools | — | An advisory for `node-forge` was raised to high during this work, and the audit step of CI failed | New advisories | 1.5.0, compared with the previous package first ([66 §4](../66-release-candidate.md#4--dependency-review)) |

**Candid.** H-06 to H-11 would have met the first customer within months. Six earlier rounds, all by the same developer, had not found them: they tested what people do, and not what happens when nobody does anything. H-01 stood under a test whose title said "reported intervals"; nobody asked whether that was right. An older test (`phase2-energy`) even demanded the wrong origin for simulated hours; its expectation was changed with the reason beside it. It failed in CI and not before, because a last small change was pushed without the whole suite. Two more errors of this round were caught by looking again: a run of random clicks that seemed clean had tested the browser's error page, and was thrown away; and a warning in Maintenance would never have appeared, because the page counts for itself.

## 4. Tests

| | Passed | Not passed | Where |
|---|---:|---|---|
| Tests of the API on PostgreSQL 16; on the embedded database | 1,592; 1,558 | none failed; the skipped ones need the other database or a scanner, which have their own jobs | CI, #117 |
| Browser: Chromium; Firefox, WebKit and emulated telephones | 463, and 4 with an identity provider; 122 | none | CI, #117 |
| Every screen at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px: overflow, cut-off text, small text, console, failed requests, accessibility rules | 48 | none | One computer |
| New tests against the uncorrected code | 34 of 36 **fail there**, as they should; two are guards that pass in both | — | One computer |
| Random use in development builds, twelve roles | about 2,500 actions in Energy, Operations, Field and Transition, 1,350 in Driver | One real warning (H-16) | One computer |
| Hours divided into quarters | 6,000 synthetic hours, none changed | none | One computer |
| Staging on one machine, image of `09e7e34` | 15 of 19 acceptance tests; the other four by the commands below | none | One computer |
| Failures provoked | 12 of 12 as expected | none | The same |
| Recovery on a new server | 150 tables, rows, rights and files equal; usable after 11.4 s | none | The same |
| Update while people work | 1,313 requests, none failed | none | The same |
| Links of the website | 1,095 in 16 pages, none broken | none | One computer |
| Android and iOS | compile, unsigned | none | CI |

**Not done:** a real telephone, gateway, charger, inverter, payment, identity provider or host; a file of a real portal; the two sites from outside; a screen reader used by a person; anything by a person who did not write Tropos. Emulated telephones are not telephones. Browser "WebKit" is not Safari on an iPhone.

### The six journeys

| | | How |
|---|---|---|
| A · Performance to report | Works from end to end | `c11b-first-customer.spec.ts`, seventeen steps in the screens; `c108-pilot-rehearsal` |
| B · Missing information | Works; an issued report keeps its figures when a later file corrects the readings | `c11h` tests of the import; `c108-pilot-rehearsal` step 7; `c962-*` |
| C · Equipment and closing | **H-07, H-11, H-12 found here** | `c11h-equipment-and-edits`, `c106-energy-lifecycle`, `c107-closed-facility` |
| D · Two people at once | **H-13 found here** | `c107-at-once`, `c11a-field-together` |
| E · Interruptions | **H-08, H-09, H-14, H-15 found here** | `c11h-jobs`, `field-offline.spec.ts`, `failure-matrix.spec.ts`, the staging failures |
| F · Customers apart | No crossing | `isolation-matrix`, `c107-doors`; each new door has its own negative test |

**Connections that do not exist,** on purpose or not yet: an underperforming facility does not raise a job by itself (a person decides); a visit that has been started cannot change hands (B73); a change of capacity applies to the past as well (B72); a gateway goes on for equipment that was exchanged until a person moves its assignment (B76, laboratory only).

## 5. How mature

The method is that of [C.11E §E](phase-c11e-report.md#e-how-mature): marks out of ten by the developers, seven at most without an outsider; production and commercial count ten facts each. **Nothing moves.** Corrected errors keep a mark honest and do not lift it. Looking back, the marks for *reliable* of Core and Energy were too high while H-06 to H-15 stood.

| | Complete | Engineering | Tests | Usable | Deployment | Commercial | What it waits for |
|---|--:|--:|--:|--:|--:|--:|---|
| Core | 70 % | 70 % | 70 % | — | 20 % | — | A host |
| Energy | 70 % | 65 % | 70 % | 70 % | 20 % | 20 % | An engineer; a customer's file |
| Field | 60 % | 60 % | 60 % | 60 % | 20 % | 10 % | Real telephones |
| Operations | 60 % | 60 % | 70 % | 60 % | 20 % | 0 % | A charger, a payment provider |
| Driver | 60 % | 55 % | 60 % | 60 % | 10 % | 0 % | Telephones, stores |
| Transition | 60 % | 60 % | 70 % | 70 % | 20 % | 0 % | An institution, approved methods |
| Edge | 40 % | 60 % | 60 % | 50 % | 20 % | 0 % | A device |
| Intelligence | 30 % | 65 % | 70 % | 50 % | 10 % | 0 % | A decision on a real model |
| Corporate website | 70 % | 70 % | 70 % | 70 % | online | — | The next upload; counsel |
| Public demonstration | 70 % | 70 % | 70 % | 70 % | online | — | The same |
| Private staging | — | — | 15 of 19 on one machine | — | **0 of 19 hosted** | — | Accounts, a budget, `libc6`, a developer |

*Engineering* is the mean of reliable and maintainable.

## 6. Private staging, sorted

| | |
|---|---|
| **A · Done and repeated on one computer, today** | Image, start in 38 s, 15 acceptance tests, 12 failures, recovery, update without interruption; the instructions of [110 §0](../110-private-staging-one-page.md#0-see-it-once-before-any-account-exists) followed word for word |
| **B · Built, waiting for infrastructure** | Settings check, database roles, certificates, alerts, nightly copies, the nineteen tests against a real address ([107](../107-staging-readiness.md)) |
| **C · Owner** | Budget and host, identity provider, who answers an incident, the tag, `libc6`, HAProxy and ClamAV, publication of the private image |
| **D · A specialist who did not write it** | Penetration test, engineer for the calculations, counsel, accessibility |
| **E · Costs money** | Server, database, two storages, the specialists, the developer ([93](../93-infrastructure-schedule-and-budget.md)) |

The scan of the image today: one high finding, `CVE-2026-146838` in Debian's `libc6`, still without a correction. It blocks the publication, as before. No exception was made.

## 7. Before a pilot with two facilities

| | |
|---|---|
| **Software** | An anonymised file of the portal, tried by a developer. **Tropos reads energy in kWh for 15 or 60 minutes, or a register. Many portals give power every five minutes; such a file is refused** (B74). E-mail for invitations (A4) |
| **Hosting** | Staging accepted, then a system for the pilot with copies that were restored once |
| **Engineering** | A qualified engineer checks the calculations and the first report ([109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports)). Capacity, reference yield and meters of each facility written down before the first import |
| **Customer** | Written permission of the owner of each facility for these readings, this purpose and this period |
| **Privacy and contract** | Agreement, privacy notice approved by counsel (B65), who is responsible for what |
| **Security** | An independent look before the first real reading, at least at sign-in, separation of customers and uploads |
| **Owner** | Who prepares and who approves a report; who answers; when it ends |

## 8. A professional developer

**234 to 454 hours, unchanged,** with a reserve 293 to 590 ([111 §7](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours)). Independent review and taking over 32–40; private staging 74–142, of which infrastructure 34–66; first pilot 40–112; corrections after security and accessibility reviews 64–120, inside the 88–160 before customers pay. Files with power every five minutes would add 8 to 16, once a real file shows that they are needed.

What this phase saves cannot be taken off the list, because nobody knew the errors: a developer would have met them with a customer watching. What makes the work easier: every claim above has a test with a name, the scheduler is in small functions, and the staging instructions worked again without a correction.

## 9. Decisions of the owner

1. Upload the website and the demonstration that go with this commit, and send the output of the two checks. **Nothing is published by merging.**
2. The budget and the accounts for a private staging, and a developer for it.
3. `libc6`: wait, or accept with an end date. The tag waits for it.
4. An engineer who checks the calculations. This needs no server and can begin now.
5. One anonymised export of the portal, with the permission of its owner.

## 10. What next

**Private staging with a professional developer; at the same time the engineer's check and one anonymised file.** Each of them can find what this kind of testing cannot. Another round of testing by the same developer would find something again, as this one did, but less each time, and nothing about a real server, a real file or a real telephone. Not yet: gateways, payments, MRV of programmes.
