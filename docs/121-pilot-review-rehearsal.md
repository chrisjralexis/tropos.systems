# 121 · Fourteen days of a solar review, rehearsed

**30 December 2026 (Stage 4). Everything is invented: customer, people, facility, weather, meter and faults. This accepts nothing, and it is not a pilot.**

The review that REAP would sell was walked through on a running system, from the first file to the corrected report and the closed order. In the middle the system was lost and brought
back from its backup. `scripts/review-rehearsal.mjs` does it on real PostgreSQL, with the API and the worker as separate programs and a login without special rights. It writes a record, and counts what
people have to do. The earlier rehearsal ([C.10.8](qa/c10.8-synthetic-pilot.md)) covered more customers and two months, but on an embedded database and without a loss.

```bash
node scripts/review-rehearsal.mjs <empty local database> <second empty local database> [--out <new folder>]   # addresses of the schema owner
```

It refuses a database on another computer, one that holds anything, and a folder that holds anything.

## 1 · What happened

50 kWp, 220 kWh expected a day. For seven days the plant gives 97 % of that, then 62 %. Two hours of the fifth day are missing in the file, and on the eleventh the customer's portal is down.

| Step | What had to be true | Result |
|---|---|---|
| Intake | Nobody confirms their own statement about the date of service | as expected |
| Readings | A forecast is refused; a day that is in two files counts once; two missing hours stay missing | 2,413.0 kWh, as worked out beforehand |
| Comparison with a meter | 12 of 14 days within 2 %; the other two need the explanation of a person | met only with both explanations |
| Finding | "62 % of the 1,540 kWh expected", with what is not known | shown; the technician reads it without any amount |
| First report | Prepared by one person, approved by another, disputed by the customer | as expected |
| **Loss** | Every row, right and rule of the backup is there again; the issued report is the same to the last character | as expected; two records from after the backup were lost |
| Failed job | Listed, named without the text of the error, run again after the cause was removed | as expected |
| On site | Sent twice, recorded once; a record from after the end of the access is applied nowhere; the technician does not check the own record | as expected |
| Correction | The two hours arrive; a second revision says 2,448.6 kWh; the first one still says 2,413.0 | as expected |
| Follow-up | The work is "completed", the recovery "not known" | as expected |
| Strangers | 70 requests of six people of other organisations and of a platform administrator | 70 refused |
| Trail | Report, access and finding step by step in the audit log, across the loss; its seals hold | as expected |

53 checks as expected, 0 not. The expected values were worked out in the script from the invented weather, not read from Tropos.

## 2 · Loss and recovery

| | Measured | What it does not say |
|---|---|---|
| Backup of database and files | 0.6 s | Nothing about real amounts of data |
| From the loss to the first answer | 4.4 s: database 3.0 s, files 0.1 s, start 1.3 s | A program did it, without a person who notices, decides and looks up the way |
| A job that had failed | done 4.7 s after it was started again | |
| Lost | 2 records of a technician | In operation: all since the last backup. **How often one is made is the decision D10** ([108](108-first-pilot-review-package.md)) |

One machine, with other tests running at the same time. The targets of [58 §2](58-operations-runbook.md) are still proposals; the drill on staging measures them.

**A phone does not send again what the lost server had confirmed.** The technician has to enter it a second time, and only the technician knows it when the old database cannot be read. The
[procedure](58-operations-runbook.md#3--restore-procedure) says so now.

## 3 · What people have to do

Counted once for one facility and one review with every trouble above. A *decision* carries the name of a person, in the audit log or in the record of the comparison.

| Role | Enters | Files | Reads | Decides |
|---|---|---|---|---|
| Energy manager at REAP | 4 | 6 | 4 | 4 |
| Owner at the customer | – | 1 | 2 | 6 |
| Technician | 9 | – | – | 1 |
| Service manager, field supervisor | 4 | – | 1 | 2 |
| Second reviewer | – | – | 2 | 2 |
| Engineer | – | – | – | 2 |
| Setting up: REAP and customer administrators | 5 | – | – | – |
| Operator, platform administrator | 3 | – | 3 | 2 |
| **All** | **25** | **7** | **12** | **19** |

**Minutes are not known.** They are the basis of a price, and only real people can show them; the pilot asks for them ([108 §12](108-first-pilot-review-package.md#12--feedback-and-evaluation)).

- 23 of the 63 follow from the troubles: 8 from the correction, 7 from the loss (2 of them entered again), 6 from the access that ended by mistake, 2 from the failed job.
- Without them, the review needs four people at the least: who prepares, who approves, who goes to the site and who decides at the customer. REAP needs the first three.
- An access that ended is not revived. A new one needs a new visit. That is intended, and it surprises.

## 4 · What a professional has to examine

The rehearsal shows that the procedure holds. It does not show that a result is right.

| Who | What | Where the evidence is |
|---|---|---|
| Engineer | The rules behind the figures: expected energy, seven days, the marks (90 % of the expected yield, 95 % of the daylight), the causes and checks that a technician reads | [119 §4](119-shared-intelligence.md#4--the-output-check), [Stage 1](qa/stage1-defensible-figures.md), OA-S1-01, OA-S2-01 |
| Engineer | Whether 2 % against the meter is the right measure, and which explanation of a day is acceptable | [109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports) |
| Independent security tester | Rights, tenant isolation and the recovery, on staging | [109](109-independent-assessment-packages.md), OA-21 |
| Person who will operate it | The same recovery by hand, with real amounts of data and the real provider | [58 §3](58-operations-runbook.md#3--restore-procedure), OA-37 |
| Counsel | What a service company may see, who answers for personal data, how long records are kept | OA-S2-02, D7, D11 |

## 5 · What stays open, and separate

These are not engineering, and nothing above answers them:

- **Authority to process data:** no agreement is signed and no facility may be connected ([108 §3](108-first-pilot-review-package.md#3--permission-to-connect-a-facility)).
- **Commercial discovery and willingness to pay:** no customer has been asked with this procedure in front of them.
- **Independent decisions** of an engineer, a security tester and counsel: none has been made.
- **Real pilot or public deployment:** not authorised.

Also not rehearsed: a real portal and its files, a real phone (the records were sent by the program), a loss during a payment or a charging session, two losses in a row, and the seven days after the work that a recovery needs. The
judgement of a recovery is tested with a moved clock ([119 §4](119-shared-intelligence.md#4--the-output-check)). Accessibility is tested in the browser suite, and the takeover by a developer was rehearsed in
[C.11E](qa/phase-c11e-report.md); neither was done again here.

## 6 · What the rehearsal found

| | Now |
|---|---|
| The restore procedure did not say what happens to work that phones had already sent | corrected ([58 §3](58-operations-runbook.md#3--restore-procedure)) |
| The backup of files stops with an error on an installation where no file was ever stored | Unchanged: it is loud, and no customer starts without the letter of the connection |
| A question about background work answers with an error when one of its tables cannot be read | Unchanged: an honest error is better than half a list |

No defect of the product was found on this way. That is weak evidence: the way was built by the author of the product.
