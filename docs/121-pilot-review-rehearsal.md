# 121 · Fourteen days of a solar review, rehearsed

**30 December 2026 (Stage 4; examined again and extended in Stage 5; repeated with recovery mode in Stage 5.1, 31 December 2026). Everything is invented: customer, people, facility, weather, meter and faults. This accepts nothing, and it is not a pilot.**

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
| Readings | A forecast is refused; an import whose program is killed leaves nothing behind; a day that is in two files counts once; two missing hours stay missing | 2,413.0 kWh, as worked out beforehand |
| Comparison with a meter | 12 of 14 days within 2 %; the other two need the explanation of a person, whose name stands in the record | met only with both explanations |
| Finding | "62 % of the 1,540 kWh expected", with what is not known | shown; the technician reads it without any amount |
| First report | Prepared by one person, approved by another; says that it knows 99.4 % of the quarter hours, and that day five is not whole | as expected; disputed by the customer |
| Equipment | An inverter is exchanged under warranty; the facility remembers which one replaced which, also after the recovery | as expected |
| **Loss** | Nothing of the old system runs any more. Every row of the backup is there again, with the triggers, rules, columns, indexes, functions and rights; the issued report is the same to the last character, in every edition | as expected; two records from after the backup were lost, and both are on the list of what is missing |
| **Closed at first** (Stage 5.1) | The copy lets nobody in but a platform administrator: not who was signed in, not who signs in now, not who had left. A worker that is started too early sends nothing and adds no work | as expected |
| **What came back** | Somebody whose access ended between the backup and the loss has it again in the copy. The list names it first, and the platform administrator ends it once more | as expected |
| **The acceptance** (Stage 5.1) | The list made twice is the same, with the same reference. The copy does not open with a point left out, without the list, or with "nothing found" where the old database could not be read. Opened, the decision stands in the audit log with all eight answers; the session of before the loss gets 401 and cannot be renewed | as expected |
| Waiting work | An invitation that waited at the backup is sent once by the copy; what was finished is not done again; a worker that is killed in the middle of a job is followed by another one when its time is over | as expected; the invitation had been sent before the loss as well, so it went out twice |
| Failed job | Broken on purpose. Listed, named without the text of the error, run again after the cause was removed | as expected |
| On site | Sent twice, stored once; what the phone still held is refused until the visit has begun again; a record, a measurement and a step of the visit from after the end of the access change nothing; a new access does not revive the old visit | as expected |
| Correction | The two hours arrive; a second revision says 2,448.6 kWh; the first one still says 2,413.0; the customer reads why. Then twelve older days in one file, and two values that a later file corrects: neither report changes | as expected |
| Follow-up | What was found on both visits is read before the order is closed. The work is "completed", the recovery "not known" | as expected |
| Strangers | 84 requests of six people of other organisations and of a platform administrator, for 12 addresses that the energy manager can open | 84 refused |
| Trail | Report, access and finding step by step in the audit log, across the loss; its seals hold, and an altered entry breaks them | as expected |

106 checks as expected, 0 not (94 before Stage 5.1), with server and programs of PostgreSQL 16.16. The expected values were worked out in the script from the invented weather, not read from Tropos. What is stored, and who decided, is read in the database and not from the answer of the product.

## 2 · Loss and recovery

| | Measured | What it does not say |
|---|---|---|
| Backup of database and files | 0.7 s | Nothing about real amounts of data |
| From the loss to the first answer | 6.0 s: database 4.5 s, files 0.1 s, start 1.3 s. That answer is for platform administrators only; how long the reconciliation takes, only people can show | A program did it, without a person who notices, decides and looks up the way. The server was the same one, so its roles were still there: a new server needs [58 §3](58-operations-runbook.md#3--restore-procedure) step 1 first |
| A job that had failed | done 4.9 s after it was started again | |
| Lost | 2 records of a technician | In operation: all since the last backup. **How often one is made is the decision D10** ([108](108-first-pilot-review-package.md)) |

One machine. The targets of [58 §2](58-operations-runbook.md) are still proposals; the drill on staging measures them.

**An empty evidence storage, and the drill** (Stage 5.1, same day, same versions). A new installation without a customer and without a file: backup, a copy of 0 files, restored into another database, 151 tables the same, in recovery mode, 0 files restored.
`scripts/backup-drill.mjs`: 3 documents with their files, 151 tables and 16,774 rows the same, 14 differences found, one of each kind; a damaged backup that stopped half-way left a database into which nobody is let.

**Two records were lost, and three need a person.** A phone does not send again what the lost server had confirmed. What it still holds it sends by itself as soon as it is opened, before anybody has entered the lost start of
the visit again, so Core refuses it and a supervisor has to decide. Nothing disappears, but the order matters. The [procedure](58-operations-runbook.md#3--restore-procedure) says so now.

## 3 · What people have to do

Counted once for one facility and one review with every trouble above. A program did it through the API: no screen was opened.

| Role | Enters | Files | Reads | Decides |
|---|---|---|---|---|
| Energy manager at REAP | 12 | 9 | 9 | 5 |
| Owner at the customer | 1 | 1 | 2 | 6 |
| Technician | 11 | – | – | 2 |
| Service manager, field supervisor | 4 | – | 3 | 5 |
| Second reviewer | 2 | – | 2 | 2 |
| Engineer | 1 | – | – | 2 |
| REAP and customer administrators | 8 | – | – | 1 |
| Operator, platform administrator | 3 | – | 4 | 3 |
| **All** | **42** | **10** | **20** | **26** |

**Minutes are not known.** They are the basis of a price, and only real people can show them; the pilot asks for them ([108 §12](108-first-pilot-review-package.md#12--feedback-and-evaluation)).

- **49 of the 98 would not be there without the troubles:** 13 from the access that ended by mistake, 12 from the loss, 10 from the two missing hours, 4 each from the exchanged inverter and from older and corrected readings, 2 each from the failed job and the program that was killed, 1 each from the forecast file and the day without a value of the meter.
- **Of the 26 decisions, 23 stand in the audit log and 2 in the record of the comparison, each with a name.** One stands nowhere in the restored system: an access that was ended just before the loss. That the system was opened again stood nowhere either until Stage 5.1.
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

**No time passed.** The fourteen days are past days, read in within half a minute. What depends on days was not rehearsed: daily and hourly jobs, the 72 hours of a work package, an access that runs
out by its date, and the seven days after the work that a recovery needs. The judgement of a recovery is tested with a moved clock (`services/core-api/test/s2-journey.test.ts`). The seals of the audit log were made with a shorter wait
than in operation.

These are not engineering, and nothing above answers them:

- **Authority to process data:** no agreement is signed and no facility may be connected ([108 §3](108-first-pilot-review-package.md#3--permission-to-connect-a-facility)).
- **Commercial discovery and willingness to pay:** no customer has been asked with this procedure in front of them.
- **Independent decisions** of an engineer, a security tester and counsel: none has been made.
- **Real pilot or public deployment:** not authorised.

Also not rehearsed: real sign-in (the development sign-in was used, and no e-mail was sent), storage in S3, a new server, a real portal and its files, a real phone, a loss during a payment or a charging session, two losses in a row. 80 of the 151 tables were empty in the backup.
Accessibility is tested in the browser suite. **No outside developer has yet tried to take Tropos over**; in [C.11E](qa/phase-c11e-report.md) only the way from a fresh copy was walked.

## 6 · What the rehearsal found

| | Now |
|---|---|
| The restore procedure did not say what happens to work that phones had already sent, or still hold | corrected ([58 §3](58-operations-runbook.md#3--restore-procedure)) |
| A restored copy without its foreign keys, or without the right to call a function, passed as `VERIFIED` | corrected: `scripts/db-manifest.sql` names the rules between tables, indexes, functions and all rights. An older backup does not, and the check says so |
| No test noticed when a supervisor could verify their own visit. The rule itself was in force | a test was added (`services/core-api/test/c9f1-field-visits.test.ts`) |
| **An issued report whose document was lost was written anew when somebody opened it**, with today's status, and nobody was told | corrected: an error for the reader, an alert, and the check of the system fails. The database issues no report without its documents, so one that is not there was lost |
| **`cli verify` passed although the role with which a request works could pass row-level security.** It asked for the login only | corrected: staging and production refuse to start, and `db-verify.sh` asks as well |
| The comparison of a copy said `VERIFIED` although triggers were switched off, a rule or an index of the same name protected nothing, a column had lost NOT NULL or its default, or everybody had a right | corrected; the backup drill makes one difference of each kind in every CI run, 14 in all. The version before let 9 of them through |
| A backup without its manifest was restored with a remark, and a manifest that was cut off passed for an older one | corrected: refused, unless somebody says that the backup is an old one |
| The list of what is missing left out what technicians had recorded, and nothing said that a withdrawn access is in force again in the copy | corrected: the list begins with what was taken back, and [58 §3](58-operations-runbook.md#3--restore-procedure) has the order: old worker off, API alone, take back once more, then the new worker |
| A file that was gone already on the day of the backup was noticed only at the restore | corrected: the copy is compared with the files that the database knows, and somebody is told the same night |
| An installation where no file was ever stored could be backed up only with an error, and an empty copy could not be restored | corrected: both work, and it is said that there was nothing |
| When the storage of the files was away at night, the copy of the database did not reach the other provider either | corrected; the night still counts as failed |
| **A restored copy let everybody in as soon as it was started**, with every access that had been withdrawn since; only the text of the procedure stood against it | corrected in Stage 5.1: recovery mode ([58 §3](58-operations-runbook.md#3--restore-procedure)) |
| The list of what is missing did not put deactivated accounts, ended gateways and an account recovery among what was taken back | corrected in Stage 5.1 |
| A `pg_dump` of PostgreSQL 17 made a backup of a server of 16 without a word, and the restore failed | corrected in Stage 5.1: refused before anything is written |
| A question about background work answers with an error when one of its tables cannot be read | Unchanged: an honest error is better than half a list |

## 7 · How far the rehearsal can be believed

A second AI role, which did not write it, put defects into the product and its tools, one at a time, and ran the rehearsal against each.

| Round | Defects | Noticed by the version of then | By the present one |
|---|---|---|---|
| Stage 4 | 33 | 19 | 32; the last is found by a test of the product |
| Stage 5: another role, which wrote its scenarios down before it read the rehearsal | 53; one had no effect, because other barriers refuse what it allowed | 24 by a check, 7 because something stopped, **21 not at all** | 50 of 52 |

What the first Stage 5 version did not notice was mostly of one kind: the copy held every row, but not everything that keeps the rows right. Rights for everybody, a policy that lets all through, a constraint, index or default that was
gone or weaker, triggers that were switched off, counters that start at 1 again. Also a backup whose manifest or checksum was missing, readings that arrive late and are not written, and a report that is written anew.

**Two are still not noticed by the rehearsal:**

- *A job is worked on twice by its handler.* The rehearsal looks at what comes out, and the outbox lets one message through. A test of the product finds it (`services/core-api/test/c11h-jobs.test.ts`).
- *A policy is opened after the comparison was made.* Nothing compares a second time by itself. `scripts/db-verify.sh` can be run again whenever there is a doubt; `cli verify` asks only whether row-level security is on and has a policy, not what the policy says.

The checks of Stage 5.1 were written together with recovery mode, by the same role, and nobody has put defects into them yet.

**Not verified by either role:** a new server, storage in S3, an older backup in a newer version, amounts of data as in operation, a loss during a payment or a charging session. 80 of the 151 tables were empty, so for them only their structure was compared.

The corrections were made with these defects in sight, so the numbers of the present version say less than those of the first. There will be others.

This is no approval by a person, and the way was built by the author of the product.

## 8 · What is complete, and what is not

| | State |
|---|---|
| **The rehearsal of the software (Stage 4)** | Complete for the synthetic way described here: it succeeds, the recovery was exercised on real PostgreSQL and examined by a role that did not build it, the defects of §6 are corrected and tested |
| **Acceptance of private staging** | Not begun. There is no server ([107](107-staging-readiness.md)). The recovery has to be done there once more by a person |
| **A pilot with a customer** | Not approved. It needs the agreements, the engineer and the people of §4 and §5 |
