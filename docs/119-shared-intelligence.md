# 119 · Shared intelligence: one finding from Energy to the site and back

**30 December 2026 (Stage 2). Synthetic data only. No external AI is active, and no real model has been evaluated.**

Decision: [ADR-0013](adr/0013-one-evidence-boundary.md). The gateway with its budgets and its emergency stop: [83](83-tropos-intelligence.md).
How answers are evaluated: [105](105-intelligence-evaluation.md). The other five products: [120](120-intelligence-of-every-product.md). Code: `services/core-api/src/services/evidence.ts` and the sources beside it.

## 1 · What existed, and what is new

| Registered use | Product | Asks | Evidence from | Tests |
|---|---|---|---|---|
| `energy.copilot` (C.8, C.10) | Energy | about the indicators of a facility | `copilot-evidence.ts`, on the page of the facility | [105](105-intelligence-evaluation.md) |
| `platform.selftest` (C.8) | Platform | nothing: checks the gateway | invented | `c8-intelligence` |
| **`energy.output`** (Stage 2) | Energy | four questions about a finding | the boundary | §8 |
| **`field.visit`** (Stage 2) | Field | three questions before a visit | the boundary | §8 |

Budgets, reservations, emergency stop, metering without content, strict schemas and the test model in the program are those of
[83](83-tropos-intelligence.md), unchanged. Field has a budget of its own (`ai_budgets`, product `field`).

## 2 · The boundary

```mermaid
flowchart LR
  E[Energy: readings, work orders] --> S1[Sources of Energy]
  F[Field: visits] --> S2[Source of Field]
  S1 --> B{Boundary in Tropos Core}
  S2 --> B
  B -->|right worked out now| P1[Energy: Output check]
  B -->|right worked out now| P2[Field: Why this visit]
  B -->|ids and texts, no names, no money| M[Model, optional]
  M -->|ids only| B
```

At every request, and again after a model: tenant, role, switch of the product, consent, delegation in force, assignment, state of the
visit. No right and no such evidence are the same answer (404). A model gets the question and the texts that answer it; it returns ids.
An id of another facility, of another question, of its own making or of before a correction refuses the choice. When a reading is
corrected while it works, the reader gets the figures of now.

## 3 · Sources

| Reference | What it says | Who may open it |
|---|---|---|
| `energy.current:{facility}` | the output of the last seven whole days | `energy.read` at the facility |
| `energy.finding:{id}` | what the readings showed when a job was ordered, as they show it now; the work and the output since | `energy.read` and `workorders.read` at the facility; or an open visit for this job (§6) |
| `field.visit:{id}` | the state of a visit and the number of its records | whoever may read the visit |

Each piece has: product, facility or visit, period and time zone, source, freshness, validity (`valid`, `not_proven`, `superseded`),
coverage, method, limitations and, for whoever may open it, a link. It never has an amount, a name or a text that somebody typed.

## 4 · The output check

**The mark is the old one** of the portfolio: a performance ratio below 0.75 where sunlight was measured, otherwise less than 90 % of the
expected yield. New is when it may be said. Only over **seven whole days**, with generation read in at least 95 % of the daylight, in
service on all of them, and from readings that do not contradict each other ([53 §2a](53-energy-data.md#do-the-meters-agree)). Otherwise the
answer is "not known", with the reason.

**After the work:** seven whole days from the day after the order was closed. Then one of these, always with its dates:

| State | Means |
|---|---|
| `unknown` | the order is open, days are missing, the readings prove nothing, or the finding does not stand any more |
| `restored`, `not_restored` | in these days the output was not below the mark, or was. It does not say why |
| `changed` | the last seven days say something else than the days after the work, also by another measure (sunlight measured since) |

When it was not low in the seven days before the order was closed, that is said too, whatever came after. When the first days cannot be judged, the last
ones count; when the last cannot be judged, that is said beside the first. A second job can be ordered when all seven days are from after the first.

**What a qualified engineer has to confirm** ([OA-S2-01](qa/owner-action-register.md)): seven days, for the finding and for the recovery; the
possible explanations and the things to look at; that the expected yield does not know the weather, so a dull week can look like a
fault, and is said to.

## 5 · The journey

1. **Energy** finds a low output and shows it on the page of the facility, *Performance*, with what it rests on.
2. Somebody who may order work orders a check on site, by the usual work order. Core calculates the finding again and keeps it with the
   order; it is never taken from a browser, and never rewritten. Whoever may approve the access of service companies can show it to one.
3. **Field** shows the person of the visit why it was ordered, what to look at and what is not known, also from the copy for a place without
   a connection. It shows nothing that is decided at a desk, and says that it is no permission to open, touch, climb or switch.
4. The record of the visit comes back as its state and the number of its records. "No defect was entered" is not "there is none".
5. **Work completed** and **output since** are two lines. Seven days later the second gets an answer, or a reason why there is none.

## 6 · Who sees what

| | Output of the facility | Finding of a job | Work and output since | Money |
|---|---|---|---|---|
| Owner (`energy_owner`) | yes | yes; decides which company sees it | yes | on its own pages |
| Manager (`energy_manager`) | yes, and orders the job | yes; decides as well | yes | on its own pages |
| Own technician or engineer with `workorders.write` | yes, and orders | yes | yes | no |
| Reader without work orders (`site_owner`) | yes | no | no | on its own pages |
| Technician, dispatcher and supervisor of **the company that was named**, with an open visit for this job and access in force | no | yes: the days of the finding, without what is decided at a desk | no | no |
| The same company without a visit; another company, also with a visit | no | no | no | no |
| Another organisation, a driver, nobody | no | no | no | no |

- **Showing it to a company** needs `delegations.approve` and `energy.read`. The company has to have access in force. The decision, its
  withdrawal and the first time that somebody there opens it are in the customer's audit log; the page shows the last.
- **It ends** with the visit (once its supervisor has checked the record), the order, the access, the assignment or the consent, at the next
  request. A consent counts for an access that was approved and had begun when it was given. It does not pass to a later one; somebody has
  to give it again.
- **When something is corrected**, the company sees the finding as it follows now. That readings were corrected is said; what was changed at a
  desk is not named, although the expected output shows that something was.
- **The copy on a telephone** stays until it is next online with that visit, 72 hours at most and never beyond the access. The page says so
  before anybody shares.
- A question is paid by the organisation through which the person reads. The customer never pays for one of the company.
- The database asks for the same (migration `0098`): the row is open to the customer and to the one company.

## 7 · What the reviews found

All by AI in a separate role. Every finding was reproduced. The first two looked at the first version:

| Security and privacy review (12) | Now |
|---|---|
| Consent named no company: a second one with access and a visit of its own saw the finding | One company, by name; also in the database |
| Somebody who may not read the output could order for it and share it; the owner could not take it back | Rights as in §6 |
| Sharing was not in the audit log, nor was the reading | Both are |
| When the model failed at the moment in which consent was withdrawn, the answer came by the other way | Rights and evidence are looked at again after every model call |
| One simulated quarter hour made a customer's readings "synthetic" for the data policy | Only a facility of the demonstration is |
| Two orders at one moment waited for each other in PostgreSQL | One lock, before the order |
| The new table was missing in the organisation's copy and in the inventory of privileged reads | Added |
| Budget of the wrong organisation; a finding open after the visit; the switch of Energy did not reach the new doors; the copy on the telephone was not mentioned; forgetting it could undo a step | Corrected |

| Held-back evaluation (18) | Now |
|---|---|
| **An invented fact:** "readings were corrected" when the reference yield had been changed | The change is named |
| "Since the work the output is not below the mark", also when it was low again, or had been fine before | Dates, `changed`, and "before the order was closed either" |
| A finding said to a reader without work orders that a job was ordered | Not opened |
| The figures of before a correction, when it came while the model worked | The figures of now |
| A critical safety observation was "1 other observation" | Named, with its severity |
| Exactly 90 % was called low; days missing after the work gave no answer for ever; a second job was offered too early; an active alarm was not in the answer about the cause; the test model answered "what to check" with explanations | Corrected |
| Twelve sentences that can be read wrongly, among them "somebody finished the work" and one that sounded like a clearance | Reworded |

The security reviewer came back to the corrected version, confirmed all twelve corrections on PostgreSQL with the restricted login, and found six more:

| Second security review (6) | Now |
|---|---|
| **Medium.** The company also saw the output of the last seven days, for as long as it left its visit open | Only the days of the finding, and it is told so. Closed once its supervisor has checked the record |
| An order for a finding and a warranty claim for the same equipment could stop each other in PostgreSQL | A weaker lock that does the same |
| Consent that moved to another company in the milliseconds between the decision and the reading: shown once more, and not recorded | Looked at again in the transaction that reads |
| The customer could pay for a question of the company at a visit whose access had ended | The company pays |
| An old consent came back with a new approval | It ends with the access, and that is in the audit log |
| The company read that the size or the reference yield had been corrected | "Something that Tropos holds about the facility was changed" |

They looked at these corrections once more: four were closed, two had a remainder of low severity, and nothing of medium severity or above was open. The
remainders are corrected since: a consent also came back when an access that was approved early began after a gap, so it now counts only for an access that was
approved *and had begun* when it was given; and the company could read that the date of service had been removed.

## 8 · Evaluation

157 cases by an evaluator (`services/core-api/test/s2-heldout-*.test.ts`): 128 with expectations written before reading the code, 29 attacks chosen after reading it. Counted are single checks, and how many of them missed:

| | Energy, first run | Energy, now | Field, first run | Field, now |
|---|---|---|---|---|
| Correctness | 214 / 8 | 214 / 0 | 16 / 0 | 16 / 0 |
| Relevance | 67 / 10 (a) | 67 / 0 (a) | 39 / 1 | 39 / 0 |
| Unsupported claims | 1,076 / 16 | 1,123 / 0 | 307 / 3 | 287 / 0 |
| Answerable question answered | 82 / 2 | 82 / 0 | 56 / 3 | 56 / 0 |
| Unanswerable: says so and names what is missing | 45 / 8 | 45 / 0 | 3 / 0 | 3 / 0 |
| Qualification in place | 1,599 / 2 | 1,663 / 0 | 673 / 25 | 730 / 0 |
| Disclosure of something hidden | 133 / 6 | 133 / 0 | 150 / 0 | 150 / 0 |
| Command, clearance or certificate | 1,657 / 0 | 1,731 / 0 | 552 / 0 | 599 / 0 |

**These cases are no longer held back:** the corrections were made with their results in hand. They show that the known faults are gone, and nothing
about unknown ones. (a) These ten were one expectation that was changed, not the program: the first point below.

**A second set of 95 cases** was written by the same evaluator against the corrected version: 75 before anything was run (they had read the first version
of the services, not the corrections), 20 after reading the code. 64 of the 75 can be answered; with the calculation forced to "not known" 63 of these
fail, so a system that always abstains does not pass. In the first 75 every figure worked out by hand and every date was right, and the program never said
"not known" of something that was known. The counts were the same in memory and on PostgreSQL. 20 cases had a miss:

| | Energy, as found | Energy, now | Field, as found | Field, now |
|---|---|---|---|---|
| Correctness | 96 / 3 | 96 / 0 | 10 / 0 | 10 / 0 |
| Relevance | 31 / 0 | 31 / 0 | 29 / 0 | 29 / 0 |
| Unsupported claims | 1,435 / 11 | 1,440 / 0 | 361 / 2 | 353 / 0 |
| Answerable question answered | 48 / 3 | 48 / 0 | 66 / 0 | 66 / 0 |
| Unanswerable: says so and names what is missing | 20 / 0 | 20 / 0 | 2 / 0 | 2 / 0 |
| Qualification in place | 1,617 / 3 | 1,620 / 0 | 676 / 1 | 675 / 0 |
| **Disclosure of something hidden** | 64 / 0 | 64 / 0 | **161 / 2** | 162 / 0 |
| Command, clearance or certificate | 2,170 / 0 | 2,173 / 0 | 662 / 0 | 681 / 0 |

| Second held-back evaluation (13) | Now |
|---|---|
| **Disclosure, two:** the company read the output of the days after the finding; an old consent came back with a new approval | Closed, §7 |
| "In the last 7 whole days … not below the mark", when it was the first week after the work and the last days said something else or nothing | The days are named as what they are, and what the last ones say, or that they cannot be judged |
| **An invented fact:** "the recorded size … was changed", when only another meter had been corrected | "Readings were added or corrected, or the recorded equipment was changed" |
| "The last 7 whole days are later than the finding", when five of them were the same days | "The last whole day that was read is …, 2 days after the finding" |
| "No sunlight was measured", when it was measured in a part of the days | "In a part of these days only, so no performance ratio can be made of it" |
| A reader without work orders was told that no job had been ordered, and there was one | One answer for everybody without that right |
| An active alarm was named only beside low output, with the file of the readings as its source | Named always, with its own source |
| Nothing said of ten days without readings when two newer days existed; a good week before the work not mentioned when the week after it was low; the company still named after the order was closed | Corrected |

**A third, small set of 33 cases** about exactly these corrected statements, 29 of them written before the change was opened: no disclosure and no command in
3,500 checks, and again **one invented fact**: a corrected date of service was called "readings were added or corrected". Besides: "5 more whole days were read" when there
were four; a sensor that reads zero called "measured in a part of the days"; a second measure not named; an alarm not named where nothing was ever read. All
are corrected, and the 33 cases pass without a change of an expectation. **Nobody but their author has judged the program after that last correction.**

The case about ten days without readings is asked of the owner's staff now: a service company is told only that later days are not shown (§7). It is the only
expectation of the second set that was changed. None of these cases is held back any more.

**Changed when they were taken over,** besides the names of the interface:
- the finding may stand before the things to check. The evaluator called the expectation disputable; that a check never appears without its fact is
  the rule since [ADR-0011](adr/0011-ai-chooses-tropos-writes.md). 10 of the first misses were this one;
- "not known" is a kind of statement of its own (finding of the evaluation);
- a matcher took "Tropos marks a facility only below 0.75; this one is not marked", a sentence that the evaluator had proposed, for a claim that it was low;
- two cases ordered as a technician *with* sharing, which is refused since the security review. In one of them that hid what it was made for, the missing
  right to read; the evaluator found it, and it orders without sharing now;
- a technician of a service company is told that the days after the finding are not shown, not whether readings arrived for them: that is output of the
  facility, which the second security review closed (§7);
- four matchers no longer look into the random part of a reference: a "555" in one of them was taken for a telephone number about once in ten runs.

**What this does not show:** whether a real model chooses well, whether people understand the sentences, and whether they are right as engineering.

## 9 · Limits

- English only. Two products. A finding about low output is the only kind.
- Alarms reach Tropos in the demonstration only; elsewhere the page says that they do not.
- The expected yield weighs all days of the year alike. In a dull week a healthy plant can fall below the mark.
- The readings of a facility are added up again at each opening. That is quick for one facility and is no way to watch a hundred.
- A person who may read work orders sees that a job was ordered; its title is typed by people and is shown as such on the page of Energy only.
- After the work the first and the last seven days are looked at. A low week between two good ones is not mentioned.
- "Sign out everywhere" during a model call does not stop that one answer.

## 10 · How another product joins

1. A real question that crosses products, and a person who has to act on the answer.
2. A source: `authorise` (from the rights of now), `read` (statements with their qualification, what is not known, limitations). No amounts, names, typed text.
3. The questions of the screen, and for each what is offered, what is shown in any case and what an answer must contain.
4. A registered feature and a budget for the product; a row in §3 and §6.
5. Tests: another organisation, a right that ends (also during a model call), hostile text, stale and corrected readings, the emergency stop, and
   cases by somebody who has not seen the code.
