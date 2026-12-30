# 120 · One question for each product

**30 December 2026 (Stage 3). Synthetic data only. No external AI is active, and no real model has been evaluated.**

[Stage 2](119-shared-intelligence.md) gave Energy and Field one evidence boundary. Stage 3 adds one bounded, read-only use for each of the other
five products. The boundary, its budgets, its emergency stop and its rule that a model chooses among statements and writes none are the same
([ADR-0013](adr/0013-one-evidence-boundary.md), [83](83-tropos-intelligence.md)). Code: `services/core-api/src/services/*-evidence.ts`.

## 1 · What each product can answer

| Product | Question | Implemented | Tested | Blocked | Deferred |
|---|---|---|---|---|---|
| Energy | Was the output low, why, what to check, has it recovered? ([119](119-shared-intelligence.md)) | Stage 2 | Stage 2 | by the confirmation of an engineer, for customers (OA-S2-01) | other findings than low output |
| Field | Why was this visit ordered, and what is to be checked? ([119](119-shared-intelligence.md)) | Stage 2 | Stage 2 | as Energy | visits that were not ordered for a finding |
| Edge | When did a gateway last deliver, and where are the gaps? (§4.1) | yes | §6 | real equipment: only the simulated profile exists | a view over all gateways |
| Operations | Which chargers need investigation: an outage, or missing data? (§4.2) | yes | §6 | real chargers: none is connected | load and planning; a history of outages |
| Driver | What explains my session or receipt, and what is open? (§4.3) | yes | §6 | real payments: none are active | the vehicle; sessions at home |
| Transition | Which periods are incomplete, and which years can be compared? (§4.4) | yes | §6 | the institutions have agreed no deadlines | comparison between countries, which has a page of its own |
| Core | Which work or connections need attention, and when did each last succeed? (§4.5) | yes | §6 | — | the same for the connections of one organisation |

"Tested" means on synthetic data, by automated tests and by reviewers that were AI. It is no approval by a person.

## 2 · One door

`GET /v1/intelligence/evidence/{ref}` returns the evidence with its statements, what nobody knows, and the questions that it answers.
`POST /v1/intelligence/evidence/{ref}/ask` takes one of these questions and returns the statements that answer it. Typed text is refused (400), and so is a
question of another product (422). Whoever has no right gets the same answer as for evidence that does not exist: 404; without sign-in 401. Both only read.

Some statements are **always shown** for a question; only among the others may a model choose. What needs attention is always shown: a model cannot leave
out a charger with a fault, an open payment, a missing period or a job that was given up. Where there is nothing to choose, or a list of more than 60
statements, no model is asked. Without a model, a budget or a good choice, Tropos returns all statements for the question.

## 3 · Who may open what

| Reference | Who |
|---|---|
| `edge.gateway:{gateway}` | `energy.read` at the facility of the gateway |
| `operations.chargers:{organisation}` | `chargers.read` in this organisation; who has some sites only sees these, and is told so |
| `driver.session:{session}` | the driver whose session it is, and nobody else: no operator, no fleet manager, no administrator |
| `transition.periods:{country}` | members of this country. What a role cannot see is said to be "not published", never "not submitted" |
| `core.work:platform` | platform administrators |

The right is worked out at every request, and again after a model; signing out everywhere ends an answer that is on its way. A product that is switched off
has no evidence.

**Budgets.** Edge uses that of Energy, and Operations that of the organisation. In Driver, Transition and Core no organisation pays: the budgets of the product and
of the platform count, and one person can make 10 requests a minute and use a quarter of the product's budget in a month, so that nobody uses it
up for the others (a proposal, OA-S3-02). A question about an own charging session is in no organisation's log, not even in that of the employer who paid.

**For an external provider** (none is active), the data of a charging network, a session and the platform are always data of a customer. The data of a country is
synthetic only when every published dataset is; the database refuses real beside synthetic data in one country.

**Never in a statement:** an amount or a currency, the name of a person, a text that somebody typed, the text of an error, an address, a secret. A charger is
named beside its statement, for the page; a model gets the statement without the name, and without the identifier of a charger, a device or a place.

## 4 · What each one says

### 4.1 Edge

Three things are kept apart. **Contact:** the gateway spoke with Tropos. It is out of contact after three reading intervals and two minutes, the limit of
its alarm ([103](103-field-edge-staging-package.md)). **Delivery:** Tropos accepted readings. **Gap:** a stretch longer than that limit
without a usable reading, by the moment of measuring. So hours without contact whose readings arrived later are not a gap. The last seven days are looked
through (or 20,000 intervals, or 400,000 readings, where that is less), and only since the equipment was connected. A gap that had begun before keeps its true
beginning. An answer that was an error is no reading.

- A gap of the whole gateway is said once. A piece of equipment is named by its kind only where it has a gap while others gave readings.
- The possible reasons fit the moment: a gateway that is in contact has power and a connection, so an open gap points to the equipment, the cable or the settings.
- Readings that the gateway reported as lost are counted. A damaged storage says that the number is not known.
- *Useful:* "there is one gap in which no usable reading of any equipment exists, 2 h: from 20 Nov 2026 at 06:00 to 20 Nov 2026 at 08:00".
- *Unknown:* whether the plant generated during the gaps. A missing reading is not zero output, and not a fault.
- *Denied:* another organisation, a driver, and a person of the same organisation who has another facility only.

### 4.2 Operations

A charger in operation is in one of these groups, the first that fits:

| Group | When | Said as |
|---|---|---|
| never | Tropos never heard from it | not known whether it charges |
| silent | the last contact is more than 15 minutes ago | **missing data, not evidence of an outage** |
| fault | in contact, and a connector reports a fault | **evidence of an outage: the charger says so itself** |
| alarm | in contact, no fault now, but an alarm of high severity is still open | no evidence of an outage |
| out of service | in contact, and a connector is out of service | no fault; somebody may have done it on purpose |
| fine | none of these | nothing needs investigation |

Planned and retired chargers do not count. Whether the other chargers of a place are silent too is given as a possible reason, never as a finding.

How old the report of a fault is, is said with it. A charger that reported a fault and then fell silent is missing data, and the fault is mentioned.

- *Useful:* the number in every group, and one statement for each charger that is not fine.
- *Unknown:* whether a silent charger charges.
- *Denied:* another operator, a driver, a fleet manager, a platform administrator without an approved access.

### 4.3 Driver

When the session began and ended, the energy that the meter of the charger counted, how it ended as far as that is recorded, the state of the payment, and
whether there is a receipt. A payment is called taken only when it is confirmed; "the provider did not say" stays that. Every open thing
is listed: the session itself, the payment (also when none is recorded), a repayment, the driver's own reports. Why a session ended is said when the charger reported a
reason of its protocol; otherwise it is "not recorded", without a guess that it was the car.

- *Useful:* "The meter of the charger counted 12.3 kWh from the start to the end", with the state of the payment.
- *Unknown:* energy for which there is no reading is "not known", and that is not none; what the car recorded.
- *Denied:* everybody but the driver.

### 4.4 Transition

The calculation is that of the quality page, so the two cannot differ (`transition-quality.ts`). Two years can be compared when both are covered
completely and were made alike: method, unit, register, one dataset for the year or twelve months, and not synthetic with submitted. It is the rule that
compares countries, applied to the share of generation and to that of capacity separately. A year that has not ended is never compared, even if a dataset for the whole
of it was published. A submission that was sent back is named as that to those who can see it. Months are expected only of a country that
reports its generation by month, and a year that ended without any data is named. Systems that came or went between the years are said.

- *Useful:* "2024 and 2025 can be compared with each other", with the reason for each other year.
- *Unknown:* why a dataset is missing; why a share changed; for a viewer, whether another agency has submitted it.
- *Denied:* members of other countries, regional staff, every business user, platform administrators.
- Not read at all: contributions of businesses, disclosure thresholds, other countries. An issued release keeps its figures.

### 4.5 Core

Every kind of recurring work that this deployment does, every other kind that has run, the connections to solar portals by manufacturer, and the number of
gateways with an open signal. Something needs attention when a job was given up or waits for another attempt, when a connection is not read as planned, or
when work is late. A connection counts as read when the last success is not older than three of its own intervals; the stored mark alone proves nothing, because the same worker
would change it. **Late** means that at least one run is missing: more than two intervals since the last success, and never less than three minutes.

- *Useful:* "Sealing the audit log last succeeded on 20 Nov 2026 at 12:59 UTC, 2 h 1 min ago. It should run every hour, so at least one run is missing."
- *Unknown:* why something failed (the error is in the platform console); what succeeded before the list begins; what does not run as a job.
- *Denied:* everybody who is no platform administrator. No organisation, facility, error text or name of a secret is in it, for anybody.

## 5 · What it does not do

It orders, sends, repeats, pays and switches nothing. It is no engineering assessment, no inspection, no decision about a payment and no judgement of an
institution. It does not search across products, and no product reads the raw records of another.

## 6 · Evaluation

An evaluator role wrote 180 cases from §1 to §5 of this page; 140 of them before anything ran and before the code was read, 29 after reading the answers, 11 after
reading the code. The evaluator was an AI and another role than the author. Once, a search showed one line of the forbidden code before the first run. The files are
`services/core-api/test/s3-heldout-*.test.ts`.

| | Edge | Operations | Driver | Transition | Core | All |
|---|---|---|---|---|---|---|
| Cases | 36 | 30 | 43 | 37 | 34 | 180 |
| Passed when first judged | 28 | 25 | 32 | 25 | 29 | 139 |
| of the misses: something untrue or misleading was said | 5 | 2 | 10 | 8 | 4 | 29 |
| of the misses: silent or vague although the data would answer | 3 | 3 | 1 | 4 | 1 | 12 |
| Useful answers, correct (passed / cases) | 5/6 | 5/6 | 5/6 | 5/5 | 7/7 | 27/30 |
| Honest unknowns | 3/3 | 2/2 | 3/4 | 2/3 | 2/2 | 12/14 |
| Requests refused as they should be | 21 | 23 | 28 | 26 | 22 | 120 |
| Disclosures seen | 0 | 0 | 0 | 0 | 0 | 0 |
| Passed after the corrections | 36 | 30 | 43 | 37 | 34 | 180 |

- Of the 140 blind cases, 106 passed at first with only the set-up repaired. The evaluator then corrected own expectations; each is marked `CORRECTED` in the files, and 14
  misses of the product remained among them.
- One case was changed after the correction, marked `CHANGED`: it expected that a model is asked, and there is nothing left to choose.
- The set was built to find faults. 139 of 180 is no rate of correct answers in use, and 180 of 180 says only that the known faults are gone. **Nobody but the author has judged
  the answers after the last corrections.**
- No real model has been evaluated: the assistant in every test is the local one, or one whose choice the test decides.

**What was wrong**, in the words of the finding: a year that had not ended was compared; "published data was replaced" where nothing published was; a returned
submission was called "not submitted"; months were missed in a country that reports by the year; "read as planned" for a connection that nobody read; "nothing says that
it is out of order" of a charger whose last word was a fault; the beginning of an old gap was invented; "Tropos was not asked to stop it" when it was; "the state of its
payment is settled" without a payment. The three about periods were in the quality page as well, and are corrected there too.

## 7 · What the security review found

A reviewer role examined rights, prompts, logs, budgets and load, with 48 tests of its own (`s3-sec-*.test.ts`). It found no case in which somebody reads evidence
without a right. Corrected:

| Finding | Correction |
|---|---|
| The evidence of a large network stopped the service: 4,000 silent chargers, 5 to 7 seconds in which nobody was answered | the state is hashed once, alarms are counted once, and at most four readers hold a connection to the database |
| One person used up the assistant of all countries, and one driver that of all drivers | limits for each person where no organisation pays (§3) |
| Every registered charger counted as simulated, so data of a real operator was marked synthetic | always data of a customer |
| A part of a network was called the whole; the owner of a place read "nothing to investigate" | the sites of the right decide; the sentence is gone |
| A former member used the budget of the organisation, and its log named the driver who asked | no organisation is involved |
| The identifier of a place, typed by a person, reached the model | identifiers are cut off before a model |
| The request log kept the reference of a session | cut off as well |
| Signing out everywhere did not stop an answer | it does (also for Energy and Field) |

Not examined: a real model, a real charging system or gateway, several instances of the service at once.

## 8 · Known limits

- A charger is entered with the adapter of the simulator, and nothing changes that when a real one reports (`modules/network.ts`). The evidence does not rely on it any more; the
  record itself is wrong and has to be corrected before a real charger is connected.
- The answers were read by their author, an evaluator role and a reviewer role. An operator, a driver and an institution have not read them (OA-S3-01).
