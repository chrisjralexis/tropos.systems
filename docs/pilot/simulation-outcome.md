# Two facilities, three months: what a simulation of the pilot showed

> **SYNTHETIC. Not a pilot, and no result of a customer.** Both customers, their people, facilities, weather, meters, tariffs and faults are invented. They are not the facilities that REAP has in mind. Nothing here accepts, approves or promises anything.

**31 December 2026 (Stage 6A).** `scripts/pilot-simulation.mjs` plays the [kit for two facilities](two-facility-kit.md) from the onboarding to the review at the end: 1 September to 30 November 2026, 91 days, through the HTTP doors of
Tropos Core on PostgreSQL, with a login without special rights.

```bash
node scripts/pilot-simulation.mjs <owner address of an empty local database named tropos_sim…> [--out <new folder>] [--keep]
```

It refuses a database on another computer, one that holds anything, and one with another name; at the end it empties the database again. It writes a record, and every report as a page. Nothing runs it by itself.
**The clock is invented too:** three months pass in less than a minute, because Core and the database are told the date. Nothing in the product was changed for that.

## 1 · The two facilities

| | A: cold store | B: guest house |
|---|---|---|
| Installed, expected yield | 120 kWp, 4.4 kWh for each kWp and day | 32 kWp, 4.1 kWh, shade in the afternoon |
| Readings | Every 15 minutes, all four meters | Hourly; the export meter is silent for 18 days |
| Tariff (invented) | 1.00 and 0.40 for export; a bill was seen | 1.30, no credit; confirmed only in November |
| What happens | Hours missing, one whole day missing, a third of the output lost for 18 days, repaired | Three hours of standstill |
| The service company may | inspect; repair only after the customer has read the evidence; access **taken back** in November | inspect only, after a wider request was **declined**; access **runs out** |

## 2 · Outcome

| | A | B |
|---|---|---|
| Readings received | 98.72 % | 100 % |
| Whole days, of 91 | 88 | 73: on 18 days the export meter was silent |
| Generation, and share of the expected | 42,405.8 kWh, 89.3 % | 11,295.5 kWh, 94.6 % |
| Savings of the three months | EC$ 38,307.02, estimated | **not stated**: the export is known beside too little of the solar energy |
| Exceptions | 12 | 7 |
| Decisions of people | 44 | 26 |
| Visits done | 2, and one called off | 1 |
| Reports issued | 7, one of them a correction | 5 |
| Reports that were due and issued, with their period stated | all | all |

**119 checks as expected, 0 not.** The script works the expected figures out from the raw values by adding and multiplying, and imports nothing of the product for it.

| Compared | Result |
|---|---|
| 108 figures of nine issued reports (generation, expected yield and deviation, losses, availability, import, export, own use, savings, peak, coverage) | 108 agree. The largest difference is half of the last digit that is printed |
| Whole days in each of these reports | agree |
| 26 weekly checks of the output | 26 agree: 6 below the mark, 1 not known, 19 not below |
| 14 days against an invented reference meter | 13 within 2 %; the day with two missing hours needed the explanation of a person |
| 1,068 requests across the border of an organisation, at six moments | 1,068 refused; no list, report or log of one customer names the other |

## 3 · What it showed

- **A low week was invisible on the first page.** While A gave 65 % for a week, the page of the last 30 days said 91 %, "No action needed" and "Nothing needs attention"; only the output check, further down on *Performance*, said it. The simulation led to the correction: the first pages now name the last seven days when they are low.
- **Three of the six findings were not faults:** a week of cloud at both facilities, and a system that the customer had switched off. Each needed a person who looked at the other facility or asked. **Tropos has no place to record "looked at, nobody is sent"**: these three decisions stand nowhere. During a pilot, write them down beside Tropos.
- **Seven days are a long time.** The fault of A began on a Monday and was visible the next Monday, because the files came weekly. How often a file comes decides how soon a fault is seen.
- **One silent meter costs more than its days:** 18 days without export leave the savings of October and of the whole three months unknown. That is right, and the customer will ask. Look at *What the figures rest on* after each import.
- **A repaired facility can look unrepaired.** After the week of cloud the page says that the recovery "is not so any more". The words are correct; somebody has to explain them.
- **An access that ran out stopped the next visit without a warning beforehand.** B's yearly inspection could not be sent. Since then *Waiting for you* names it fourteen days before, to both sides; no e-mail is sent.

## 4 · Exceptions, and who noticed

| | A | B |
|---|---|---|
| Tropos | two gaps named at the import, the same file twice, late readings after a report, corrected values, low output twice, a week that cannot be judged, records sent twice, fieldwork after the end of the access | a file with semicolons, the silent meter, two low weeks, a visit after the access ran out |
| A person | the customer disputed a report; the supervisor missed a measurement | the unconfirmed tariff; a request for access that was too wide |

## 5 · What was measured, and what is only estimated

**Measured: seconds of one machine.** They say nothing about a server, a network or a person.

| Process | Runs | Mean |
|---|---|---|
| Onboarding of a facility | 2 | 0.36 s |
| Check of a file; import | 32; 32 | 0.01 s; 0.04 s |
| Output check | 26 | 0.07 s |
| Report: prepared, approved, issued | 11 | 0.78 s |
| Correction of an issued report | 1 | 0.36 s |
| Sending fieldwork from the phone | 7 | 0.02 s |

**Counted:** 71 forms, 38 files, 90 things read, 70 decisions and 3 visits for both facilities together. Of the decisions, 66 stand in the audit log with a name, 1 in the record of the comparison and 3 nowhere.

> **ESTIMATED, by nobody who did the work.** With 3–10 minutes for a form or a file, 5–20 for reading, 2–10 for a decision and 2–5 hours for a visit with travel, A would take 13–45 hours in three months and B 8–30. The minutes are assumptions of the author of the script. They are no basis for a price; the pilot measures the real ones ([kit §10](two-facility-kit.md#10--completion-and-lessons)).

## 6 · What it does not show

- **Whether the rules are right.** That a figure follows the rule was checked, not whether 90 %, 95 %, seven days or the reference yield suit a facility in Grenada. An engineer decides that ([109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports)).
- Real files of a portal, real weather, a real telephone, sign-in with a real identity, e-mail, background jobs, a loss of the system ([121](../121-pilot-review-rehearsal.md) has the last two).
- How long people need, whether they understand the pages, and whether a customer wants the service.
- The same author wrote the simulation and its expected values. A second person has not checked them.
