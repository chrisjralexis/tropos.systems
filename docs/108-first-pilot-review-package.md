# 108 · First pilot: package for review (C.10.8)

> **DRAFT — NOT APPROVED.** Every page here is written for the owner, counsel and the responsible engineer to read, change and decide. Nothing was
> approved, signed or sent. No customer was contacted. It is not legal advice, and no compliance with any law is claimed.

**Keep out of this repository, which is public:** the names of customers, signed copies, prices, contract terms, telephone numbers and the answers of a customer. Fill in the forms in REAP's own document store and refer to them by a number.

This page brings together what was spread over several documents. Where they say more, it links to them: [pilot pack](qa/c9r-energy-pilot-pack.md), [week by week](68-energy-pilot-programme.md), [policy drafts](qa/c9r-owner-policies-draft.md), [privacy](19-privacy.md), [evidence](security/evidence-retention.md).

| Part | Who has to review it |
|---|---|
| [1 Scope](#1--scope) · [2 Decisions](#2--decisions) · [9 Support](#9--support-and-incidents) · [11 Acceptance](#11--acceptance) · [12 Feedback](#12--feedback-and-evaluation) | Owner |
| [3 Onboarding](#3--permission-to-connect-a-facility) · [4 Agreement](#4--pilot-agreement-outline) · [5 Data](#5--data-schedule) · [6 Privacy notice](#6--privacy-notice-statement-by-statement) · [7 Evidence](#7--how-long-evidence-is-kept) · [8 Leaving](#8--leaving-the-pilot) | Counsel, then owner |
| [10 Reports](#10--who-answers-for-a-report) | Responsible engineer, then owner |

## 1 · Scope

One to three solar facilities that are already running, of one or more customers, for a time to be decided. Tropos **reads** and shows; it controls nothing.

| Included | Excluded |
|---|---|
| Energy: portfolio, performance with the source of every figure, alarms, work orders, inspections, documents | Control of inverters, batteries or loads |
| Data by CSV file from the manufacturer's portal | A live connection, until the manufacturer's account is authorised and tested ([95](95-integration-activation-register.md)) |
| Monthly reports: prepared, approved by another person, issued, accepted or disputed by the customer | Certificates, statutory inspections, approval by a utility |
| Field: visits and checklists on REAP's own telephones | Field as an application from a store |
| Edge gateway: **optional**, only after the laboratory test ([100](100-c9h-edge-laboratory-plan.md)) | A gateway at a customer before that test |
| Savings, only with a tariff the customer has confirmed, called an estimate | Guaranteed savings or yield; payments and invoices in Tropos; external AI |

The REAP Conference facility is **planned**. It is not part of the pilot and shows no production ([why](74-energy-pilot-acceptance.md)).

## 2 · Decisions

Tropos does not decide any of these. "Today" is what the software does if nothing is decided.

| # | Decision | Options | What it means for the software | Blocks |
|---|---|---|---|---|
| D1 | How long reports, evidence and personal data are kept (OA-C963-02) | (a) the life of the system plus a number of years; (b) a fixed number of years; (c) different periods per kind | Today: evidence and issued reports are kept without an end; personal data has proposed periods that are applied daily. Another period for personal data is a setting. An end for evidence is new work | Agreement, privacy notice |
| D2 | Who may approve which report, and with what qualification (OA-C963-01) | (a) any second person with the permission; (b) named people; (c) a qualification per kind of report | Today: (a). For (b), give the permission only to those people. (c) is new work, 1–2 days ([B36](qa/c9r-owner-policies-draft.md#1-professional-report-approval-matrix-rc-09-oa-c963-01)) | The first report to a customer |
| D3 | Liability and insurance | Counsel proposes | None. Reports already say what they are based on | Agreement |
| D4 | Price of the pilot, and what follows it (OA-18) | (a) free for a fixed time; (b) a fixed sum; (c) the later price, reduced | None for (a) and (b). Tropos holds no prices and sends no invoices | Agreement |
| D5 | Promised times: answer, attendance, availability (OA-C963-03) | (a) none in the pilot; (b) an answer within working hours; (c) targets per severity | Today: (a). Tropos measures when an alarm was seen and work finished; it does not measure attendance | Agreement, [part 9](#9--support-and-incidents) |
| D6 | How a customer consents, and to what | (a) in the agreement only; (b) in the agreement and in Tropos | Today: the use of data beyond the customer's own service has a consent of its own in Tropos and is off | Onboarding |
| D7 | Who is responsible for personal data: REAP, the customer, or both; who is REAP's contact (OA-15) | Counsel proposes | The notice must name them. The text of the notice has a version; a new text is shown again to everybody | Privacy notice, agreement |
| D8 | Who approves that a person's data is erased for good, and when it may be refused | (a) one administrator; (b) two people; (c) one person after counsel | From C.10.8 on: erasing is off (`PRIVACY_ERASURE`); administrators see the requests. (a) is a setting; (b) is new work | Real personal data |
| D9 | Rules of commissioning and of closing a facility (OA-C961-03, OA-C106-01) | [Drafts](qa/c9r-owner-policies-draft.md#2-commissioning-acceptance-policy-oa-c961-03) | Today: strict. Every item with evidence, two people | Customers with a new or closed facility |
| D10 | How much data may be lost and how long a recovery may take ([proposal](58-operations-runbook.md)) | (a) the proposal; (b) stricter, at a higher cost | The frequency of backups and the provider's plan | Agreement, staging |
| D11 | What a customer receives when leaving, and when REAP's copy is deleted (OA-C11B-01) | (a) files on request; (b) one complete copy | Today (a). **(b) is built and switched off** ([112](112-organisation-copy-and-leaving.md)): REAP decides what is in it and who may ask. Deletion is not built | Agreement |
| D12 | Start, length and end of the pilot; who may stop it (OA-C9R-03) | (a) 14 days in parallel and two monthly reports, about three months; (b) longer | None | Start |

## 3 · Permission to connect a facility

*Form, one per facility. DRAFT — NOT APPROVED.*

| Field | Answer |
|---|---|
| Customer (number in REAP's register) · person who may sign | |
| Facility: address, owner of the building, owner of the system, if different | |
| Installed power (kWp), inverters with serial numbers, meters, batteries | |
| In operation since · which document shows it | |
| Time zone and first day of the billing period | |
| Source of the data: portal, who holds the account, how it is exported | |
| Who may see the facility: name, role, with or without money figures | |
| May REAP use the data for anything beyond the service? | ☐ No ☐ Yes, for: |
| May REAP's technicians enter and photograph the facility? Limits | |
| Existing contracts that touch it: maintenance, warranty, finance, insurance | |
| I have the right to give this permission. I can take it back at any time | Name, date, signature |

REAP checks before the first import: the power matches the documents; the time zone matches the portal; the start of operation is recorded with a second person. The working lists for this and for every later step: [kit for two facilities](pilot/two-facility-kit.md).

## 4 · Pilot agreement: outline

*For counsel to write. The right column is what the software supports, so that nothing is promised that it cannot do.*

| Clause | Points to settle | Fact about Tropos |
|---|---|---|
| Parties and purpose | A trial of a service, not a sale of equipment | The software is a release candidate |
| What REAP does | [Part 1](#1--scope); [part 9](#9--support-and-incidents) | — |
| What the customer does | Exports or allows access to its data; names one contact; tells REAP of changes to the system | A wrong installed power or time zone gives wrong figures |
| No control | REAP does not switch or set anything through Tropos | No function for it is enabled |
| What the figures are | For information. Not a bill, not a certificate, not a guarantee of yield | Every figure shows its source; a gap is a gap, never zero |
| Reports | [Part 10](#10--who-answers-for-a-report) | Two people; an issued report cannot be changed, only replaced by a new one that says so |
| Money | D4 | — |
| Data | [Part 5](#5--data-schedule); D1, D6, D7, D11 | — |
| Confidentiality | Both sides; screenshots for REAP's marketing only with written permission | — |
| Liability, insurance, law, disputes | D3, counsel | — |
| Duration and end | D12; each side can stop | [Part 8](#8--leaving-the-pilot) |

## 5 · Data schedule

| Data | From | For | Who sees it | Leaves Tropos? |
|---|---|---|---|---|
| Energy per 15 minutes | Portal export or gateway | Performance, reports | The customer's people; REAP's energy managers, engineers and analysts; technicians at their facilities, without money | No |
| Facility, equipment, documents, photographs | Customer, technicians | Maintenance, evidence | The same | No |
| Tariff and estimated savings | Customer | Estimates | Only roles with the permission for money figures: the customer's owner and administrator, REAP's energy managers | No |
| Names and e-mail addresses of users | Customer | Sign-in, who did what | The person; administrators | To the identity provider |
| Visits, notes, photographs and working times of technicians | REAP's technicians | Maintenance, evidence, REAP's own records | Records: the customer and REAP. Working times: the technician and the supervisor, never the customer | No |
| Actions of users | Tropos | Security, evidence | People with audit permission | No |

Other companies that process data: **none is chosen yet.** To enter before signing: server, database, storage, identity provider, monitoring, e-mail; each with its country. Exchange with Transition (figures for institutions) and external AI are off.

A comparison with an average of other customers would be a new use. It does not exist and would need its own consent.

## 6 · Privacy notice, statement by statement

For counsel. The notice is version `tropos-privacy-2026-11-draft` and says that it is a draft. **Tropos Driver shows it.** Energy and Field have a notice of their own since C.11B, `tropos-work-privacy-2026-12-draft`, for people who work with Tropos. It is marked as a draft, names what is not decided in the place where the answer will be, and cannot be acknowledged in production (B65). Until a text is approved, REAP hands the notice out on paper.

| The notice has to say | What Tropos does today | Open |
|---|---|---|
| Who is responsible, and a contact | Not named | D7 |
| Which data, and why | [Inventory](19-privacy.md#1--data-inventory) | Is the table complete for an Energy customer? |
| On which legal ground | The inventory has **proposals** only | Counsel |
| Who receives it, in which country | No provider is chosen | After the provider |
| How long | Proposed periods | D1 |
| How to see one's data | A person downloads a copy at once: *Download my data*, in Energy and Field since C.10.9 | — |
| How to correct it | Name, telephone and language by the person; the rest by an administrator | — |
| How to have it erased | A person asks; an administrator sees it. Nothing is erased until D8 is decided | D8 |
| What stays after erasure | Payments, issued reports, evidence and the audit log, without the name where possible | Counsel: is this the right line? |
| Technicians: photographs and times of work | No position of a person is followed. A photograph may show people | A sentence for employees and visitors |
| Complaints | Not named | Which authority, counsel |

## 7 · How long evidence is kept

The records and what protects them: [evidence retention](security/evidence-retention.md). To decide are the periods (D1), who may allow a disposal, and how a request is written down. **Until then everything that counts as evidence is kept**, and no automatic deletion touches it.

## 8 · Leaving the pilot

| # | Step | Who | In Tropos today |
|---|---|---|---|
| 1 | The customer says so in writing; REAP confirms the last day | Both | Outside Tropos |
| 2 | Give the customer its data: energy, issued reports, documents, equipment, work and visits | REAP | **One file with all of it is ready and switched off until D11 is decided** ([112](112-organisation-copy-and-leaving.md)). Until then: energy per facility, at most 400 days in one file; reports and documents one by one |
| 3 | Switch off the connection, and have the customer close the account at the manufacturer | REAP, customer | Yes, per connection |
| 4 | Take away the access of the customer's people, and of technicians | REAP | Yes, per person; open sessions end at once |
| 5 | Take back or switch off a gateway | REAP | Yes: the gateway is revoked and refused from then on |
| 6 | Delete what may be deleted, after the agreed time | REAP | An organisation cannot be deleted in Tropos. Uploaded documents that are not evidence can. The rest is a database task that has not been written |
| 7 | Confirm in writing what was given, deleted and kept, and why | REAP | Outside Tropos |

"Closing a facility" in Tropos means that a system stopped working. It is not the end of a customer relationship: do not use it for step 4.

## 9 · Support and incidents

| Question | REAP decides | Software |
|---|---|---|
| First contact for a customer, and a deputy (OA-C9R-02) | | — |
| Hours, days off, how to reach support | | Tropos shows no telephone number and no promised time, because none is set |
| Who looks at the alarms, how often | Proposal: every working day | List of what needs attention; alerts to one address |
| Who corrects a wrong figure | Proposal: the engineer, with a new import | The change is recorded; a report that is out of date says so |
| Who tells a customer about an incident, and how fast | Counsel: are there legal times? | [Runbook](58-operations-runbook.md) |

*Text for a notice about an incident. DRAFT — NOT APPROVED.*

> On [date, time, time zone] we noticed [what happened, in one sentence]. It concerned [which facilities or data]. [We know / We do not know yet] whether other people saw your data. We have [what was done]. Please [what the customer should do, or "you do not need to do anything"]. We will write again on [date] or sooner. Questions: [name, contact].

Send what is known. Do not write a cause before it is established, and do not say that nothing was seen by others unless the audit log shows it.

## 10 · Who answers for a report

| Step | Person | What the signature means | What it does not mean |
|---|---|---|---|
| Prepares | Analyst or engineer | The data was read and the gaps were explained | — |
| Approves | Another engineer | The report was read as it will be sent | A professional certificate |
| Issues | Per D2 | It may leave REAP | Approval by a utility or an authority |
| Receives | The customer | Seen: accepted, or disputed with a reason | Acceptance of a bill |

Tropos makes sure that preparing and approving are done by two people, that the approval belongs to exactly the version that was read, and that an issued report stays as it is. **Tropos cannot know whether a person is qualified.** Which work needs a licensed engineer in Grenada is a question for REAP's engineering lead and counsel.

## 11 · Acceptance

Entry, all of them: staging accepted (OA-37); agreement signed; decisions D1–D8 made; people named (OA-C9R-02); independent security test considered (OA-21).

| # | Criterion | Measured with | Result | Date, who |
|---|---|---|---|---|
| A1 | Daily energy within 2 % of the portal on at least 12 of 14 days; every larger difference explained | [`pilot-reconcile.mjs`](qa/c10.8-synthetic-pilot.md) | | |
| A2 | History imported, with its source visible | Import report | | |
| A3 | A gap of a day is shown as a gap, reported, and closed afterwards | One deliberate gap | | |
| A4 | Two monthly reports accepted by the customer, or every dispute settled | Tropos | | |
| A5 | One piece of work from alarm to confirmed completion, with a technician on site | Tropos | | |
| A6 | Nobody saw another customer's data | Acceptance test S12 on staging; audit log | | |
| A7 | The owner of a facility finds yesterday's production and the report without help | Scripts B and D of [68](68-energy-pilot-programme.md) | | |

Stop at once: a figure shown as measured that was not; data of another customer visible; a reading written over by a worse one; any unplanned effect on equipment.

A rehearsal with invented customers has taken place ([record](qa/c10.8-synthetic-pilot.md)). **It accepts nothing above.**

Signature of the customer · signature of REAP · date · what stays open: ______

## 12 · Feedback and evaluation

Ask in the first and in the last week, and write the answers down outside Tropos: minutes a month spent on looking after the system; how a fault was noticed last time and how long it took; trust in the figures from 1 to 5; which screens were used; what was missing; would the customer pay, for what, and why not.

REAP adds: hours spent per customer and month (import, checks, reports, support), faults found by Tropos before the customer noticed them, wrong alarms. These numbers are the basis for a price (OA-30) and stay out of this repository.

## 13 · In which order

1. Owner: D4, D12 and who is asked, so that counsel knows the case.
2. Counsel: D1, D3, D6, D7, D8, D11 and the agreement.
3. Engineering lead: D2, D9, and the sentences in reports.
4. Owner: D5, D10, names for part 9.
5. After staging is accepted: first customer, part 3.

## 14 · What was still missing (review of 23 December 2026, C.10.9)

The package was read again as if a customer came next week. **Corrected in the software:** a report of a customer with file imports called the readings "received telemetry"; it says now that a file or a portal supplied them. People in Energy and Field could not get the copy of their own data.
**Written:** [first steps for a customer and for a technician](pilot/first-steps.md), a draft.

What is left needs REAP. No answer is suggested where the matter is a policy.

| # | Gap | Who | Until when |
|---|---|---|---|
| G1 | **No file of a real portal has ever been imported.** The two sample formats are our own. Expect half a day for each kind of portal, before the fourteen days begin | REAP: which portals. Developer: a trial with the first authorised file, on the accepted staging or production, never in the repository | Before the first import |
| G2 | **Nobody has confirmed the calculations.** Three points are listed for the engineer: the daytime rule for incomplete days (OA-C108A-01), the sentences in reports (OA-C106-01), the reference yield ([109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports)) | Responsible engineer | Before the first report to a customer |
| G3 | **Order of the two trials.** Is Field tried with REAP's own people ([99](99-c9h-field-employee-trial.md)) before a technician uses it at a customer's facility? Criterion A5 needs a technician on site | Owner (OA-C9H-01) | Before the first visit |
| G4 | **Field has no criterion of its own.** Proposal: *A8, every visit recorded without a connection arrives complete and once* (scenarios S1 to S5 of [99 §6](99-c9h-field-employee-trial.md#6-scenarios-each-run-at-least-once-per-technician)) | Owner (OA-C9R-03) | With D12 |
| G5 | **How long working times and notes of employees are kept.** They have no period, so they are kept | Counsel (D1) | Before an employee uses Field with their real name |
| G6 | **Who exports the file, and on which day.** Without a file, a facility simply stops at a date. Tropos asks for the next file; nobody is named to bring it | REAP and customer, in the agreement | Before week 1 |
| G7 | **Two different sets of criteria.** [68 §3](68-energy-pilot-programme.md#3--acceptance-criteria-all-must-hold-to-call-the-pilot-successful) is older. [Part 11](#11--acceptance) counts | — | Settled here |

**What REAP's people can do today, without staging and without a decision:** two or three colleagues follow the [owner's guide](qa/c10.6-owner-testing-guide.md) on their own computers, with invented data, and write down where they stopped. That is no employee trial: it says something about the screens, nothing about work on site.
