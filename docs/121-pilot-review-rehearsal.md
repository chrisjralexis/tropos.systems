# 121 · Fourteen days of a solar review, rehearsed

**30 December 2026 (Stage 4). Everything is invented: customer, people, facility, weather, meter and faults. This accepts nothing, and it is not a pilot.**

The review that REAP would sell was walked through on a running system, from the first file to the corrected report and the closed order. In the middle the system was lost and brought
back from its backup. `scripts/review-rehearsal.mjs` does it on real PostgreSQL, with the API and the worker as separate programs and a login without special rights. It writes a record, and counts what
people have to do. The earlier rehearsal ([C.10.8](qa/c10.8-synthetic-pilot.md)) covered more customers and two months, but had no loss.

```bash
node scripts/review-rehearsal.mjs <empty local database> <second empty local database> [--out <new folder>]   # addresses of the schema owner
```

It refuses a database on another computer, one that holds anything, and a folder that holds anything. It passes none of your settings on to the programs it starts, so an invented backup is never reported as a real one.
It leaves both databases and the folder. Nothing runs it by itself: what follows is the record of one day.

## 1 · What happened

50 kWp, 220 kWh expected a day. For seven days the plant gives 97 % of that, then 62 %. Two hours of the fifth day are missing in the file, and for the eleventh day the reference meter has no value.

| Step | What had to be true | Result |
|---|---|---|
| Intake | The date of service stands on the letter of the connection; nobody confirms their own statement | as expected |
| Readings | A forecast is refused; a day that is in two files counts once; two missing hours stay missing | 2,413.0 kWh, as worked out beforehand |
| Comparison with a meter | 12 of 14 days within 2 %; the other two need the explanation of a person, whose name stands in the record | met only with both explanations |
| Finding | "62 % of the 1,540 kWh expected", with what is not known | shown; the technician reads it without any amount |
| First report | Prepared by one person, approved by another; says that it knows 99.4 % of the quarter hours, and that day five is not whole | as expected; disputed by the customer |
| **Loss** | Every row of the backup is there again, with the rules between tables, the functions and the rights; the issued report is the same to the last character, as a page and as a table | as expected; two records from after the backup were lost |
| Failed job | Broken on purpose. Listed, named without the text of the error, run again after the cause was removed | as expected |
| On site | Sent twice, stored once; what the phone still held is refused until the visit has begun again; a record from after the end of the access is stored nowhere; a new access does not revive the old visit | as expected |
| Correction | The two hours arrive; a second revision says 2,448.6 kWh; the first one still says 2,413.0; the customer reads why | as expected |
| Follow-up | What was found on both visits is read before the order is closed. The work is "completed", the recovery "not known" | as expected |
| Strangers | 84 requests of six people of other organisations and of a platform administrator, for 12 addresses that the energy manager can open | 84 refused |
| Trail | Report, access and finding step by step in the audit log, across the loss; its seals hold, and an altered entry breaks them | as expected |

69 checks as expected, 0 not. The expected values were worked out in the script from the invented weather, not read from Tropos. What is stored, and who decided, is read in the database and not from the answer of the product.

## 2 · Loss and recovery

| | Measured | What it does not say |
|---|---|---|
| Backup of database and files | 0.5 s | Nothing about real amounts of data |
| From the loss to the first answer | 3.0 s: database 2.1 s, files 0.1 s, start 0.8 s | A program did it, without a person who notices, decides and looks up the way. The server was the same one, so its roles were still there: a new server needs [58 §3](58-operations-runbook.md#3--restore-procedure) step 1 first |
| A job that had failed | done 4.9 s after it was started again | |
| Lost | 2 records of a technician | In operation: all since the last backup. **How often one is made is the decision D10** ([108](108-first-pilot-review-package.md)) |

One machine. The targets of [58 §2](58-operations-runbook.md) are still proposals; the drill on staging measures them.

**Two records were lost, and three need a person.** A phone does not send again what the lost server had confirmed. What it still holds it sends by itself as soon as it is opened, before anybody has entered the lost start of
the visit again, so Core refuses it and a supervisor has to decide. Nothing disappears, but the order matters. The [procedure](58-operations-runbook.md#3--restore-procedure) says so now.

## 3 · What people have to do

Counted once for one facility and one review with every trouble above. A program did it through the API: no screen was opened.

| Role | Enters | Files | Reads | Decides |
|---|---|---|---|---|
| Energy manager at REAP | 7 | 6 | 6 | 5 |
| Owner at the customer | 1 | 1 | 2 | 6 |
| Technician | 11 | – | – | 2 |
| Service manager, field supervisor | 4 | – | 3 | 3 |
| Second reviewer | 1 | – | 2 | 2 |
| Engineer | 1 | – | – | 2 |
| Setting up: REAP and customer administrators | 6 | – | – | – |
| Operator, platform administrator | 3 | – | 3 | 2 |
| **All** | **34** | **7** | **16** | **22** |

**Minutes are not known.** They are the basis of a price, and only real people can show them; the pilot asks for them ([108 §12](108-first-pilot-review-package.md#12--feedback-and-evaluation)).

- **35 of the 79 would not be there without the troubles:** 11 from the access that ended by mistake, 10 from the two missing hours, 10 from the loss, 2 from the failed job, 1 each from the forecast file and the day without a value of the meter.
- **Of the 22 decisions, 19 stand in the audit log and 2 in the record of the comparison, each with a name.** One stands nowhere: that the restored system was opened again. Step 7 of the [procedure](58-operations-runbook.md#3--restore-procedure) has it written down by hand.
- Four people are the least, by reading and not by trying: who prepares, who approves, who goes to the site, and who decides at the customer. REAP needs the first three. The rehearsal used more.
- An access that ended is not revived. A new one needs a new visit, and the old one has to be called off by a person. That is intended, and it surprises.

## 4 · What a professional has to examine

The rehearsal shows that the procedure holds. It does not show that a result is right.

| Who | What | Where the evidence is |
|---|---|---|
| Engineer | The rules behind the figures: expected energy, seven days, the marks (90 % of the expected yield, 95 % of the daylight), the causes and checks that a technician reads | [119 §4](119-shared-intelligence.md#4--the-output-check), [Stage 1](qa/stage1-defensible-figures.md), OA-S1-01, OA-S2-01 |
| Engineer | Whether 2 % against the meter is the right measure, and which explanation of a day is acceptable | [109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports) |
| Independent security tester | Rights, tenant isolation and the recovery, on staging | [109](109-independent-assessment-packages.md), OA-21 |
| Person who will operate it | The same recovery by hand, on a new server, with real amounts of data and the real provider | [58 §3](58-operations-runbook.md#3--restore-procedure), OA-37 |
| Counsel | What a service company may see, who answers for personal data, how long records are kept | OA-S2-02, D7, D11 |

## 5 · What stays open, and separate

**No time passed.** The fourteen days are past days, read in within half a minute. What depends on days was not rehearsed: daily and hourly jobs, readings that arrive late, the 72 hours of a work package, an access that runs
out by its date, and the seven days after the work that a recovery needs. The judgement of a recovery is tested with a moved clock (`services/core-api/test/s2-journey.test.ts`). The seals of the audit log were made with a shorter wait
than in operation.

These are not engineering, and nothing above answers them:

- **Authority to process data:** no agreement is signed and no facility may be connected ([108 §3](108-first-pilot-review-package.md#3--permission-to-connect-a-facility)).
- **Commercial discovery and willingness to pay:** no customer has been asked with this procedure in front of them.
- **Independent decisions** of an engineer, a security tester and counsel: none has been made.
- **Real pilot or public deployment:** not authorised.

Also not rehearsed: real sign-in (the development sign-in was used, and no e-mail was sent), storage in S3, a new server, a real portal and its files, a real phone, a loss during a payment or a charging session, two losses in a row.
Accessibility is tested in the browser suite. **No outside developer has yet tried to take Tropos over**; in [C.11E](qa/phase-c11e-report.md) only the way from a fresh copy was walked.

## 6 · What the rehearsal found

| | Now |
|---|---|
| The restore procedure did not say what happens to work that phones had already sent, or still hold | corrected ([58 §3](58-operations-runbook.md#3--restore-procedure)) |
| A restored copy without its foreign keys, or without the right to call a function, passed as `VERIFIED` | corrected: `scripts/db-manifest.sql` names the rules between tables, indexes, functions and all rights. An older backup does not, and the check says so |
| No test noticed when a supervisor could verify their own visit. The rule itself was in force | a test was added (`services/core-api/test/c9f1-field-visits.test.ts`) |
| The backup of files stops with an error on an installation where no file was ever stored | Unchanged: it is loud |
| A question about background work answers with an error when one of its tables cannot be read | Unchanged: an honest error is better than half a list |

## 7 · How far the rehearsal can be believed

A second AI role, which did not write it, put 33 defects into the product and its tools, one at a time, and ran the rehearsal against each. **The first version noticed 19.** Fourteen passed unseen, among them a restore that lost all 424 foreign
keys, a record stored twice, a page of an issued report that changed, and seals that were never made: too many checks believed what the product said about itself. They now read the database. **The present version notices 32 of the same 33**; the last one, a supervisor who verifies their own visit,
is found by a test of the product.

The corrections were made with these 33 in sight, so eight new defects were tried, chosen by the author. Seven were noticed at once. The eighth, a repeated job that only claimed to have run, was not, and is now. There will be others.

This is no approval by a person, and the way was built by the author of the product.
