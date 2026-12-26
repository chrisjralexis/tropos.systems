# 114 · From 1.0.0-rc.4 to the next candidate, and back (C.11B)

For whoever updates an installation of Tropos that runs `v1.0.0-rc.4`. Today there is none: rc.4 has run only on computers of the developers and of CI, with invented
data. The page says what was tried, what changes for people, and when not to go back.

> **A rehearsal on one computer.** The records were made by the code of the tag `v1.0.0-rc.4` itself, through its own interface, for three invented customers over two months.

## 1 · What was compared

A database made by rc.4 with 17,399 imported readings, a closed, a planned and four operating facilities, reports that were issued, disputed, corrected and accepted, delegations, visits (one still open, with a file),
a warranty case, a person's acknowledgement and a copy of personal data. Then 71 questions, asked as the customers and as REAP: before, after the update, and after going back.

| | Result |
|---|---|
| Migration | One: `0097_privacy_notice_acknowledgements.sql`. It adds a table and carries over which notice a person has read. Under a second |
| Every other table | Unchanged, by the checksum of its contents |
| Issued reports, as CSV and as a document | The same, byte for byte |
| Figures of performance: 47 answers of 71 the same; 24 differ | **No number of kilowatt-hours differs.** What differs is named in part 2 |
| Readings in the export | The same values and origins; one new column, `in_service` |
| The visit that was open | Submitted by the technician and verified by the supervisor afterwards |
| Back to rc.4, on the updated database | It starts, reports `schemaAhead`, and gives all 71 answers as before |
| Again on 26 December 2026, both images, two copies of the API, requests all the time | Update 1,292 requests, back 1,290: none failed while the API changed. About 70 failed each time in the five seconds in which the web servers are exchanged (B62) |

## 2 · What people notice

- A facility whose readings come from a file says **reported**, not "measured".
- Each figure names the origin of its own channel. In rc.4 a facility with calculated consumption could call its generation "calculated".
- The list of facilities says how much of the daylight has readings.
- **A report that was approved and not yet issued cannot be issued.** The page that the approver saw has changed. Withdraw it, begin a corrected revision, and have it approved again. Do this before an update, or tell the people.

## 3 · Readings whose origin cannot be proved

**The error (H01 of the audit).** Until rc.4, a file without a column kept the column's earlier values and gave them **its own** origin. A calculated consumption became "reported" when a file with generation only came after it.

**What can be found.** `node scripts/upgrade-preflight.mjs <database>` names the facility, the days and the number of readings that this *may* have touched: several channels, one origin for all, in days for which a file replaced something.
In the rehearsal it named exactly the 960 readings that were wrong, and none of the facility where the files came in the other order.

**What cannot be found.** The audit log holds that a file came, its checksum, its days, and how many readings it replaced. It does not hold which columns it had. So nobody can tell from the database which of the named readings are
wrong, nor what they were. The value in kilowatt-hours is right in every case; what is in doubt is the word beside it.

**What Tropos does:** nothing by itself. It changes no origin, because it would be a guess. It does not help to import the first file again: the false statement counts as the stronger one and stays.

**What a person can do,** if such readings ever exist: compare the kept files with the checksums in the audit log; then a developer writes a migration for exactly these days, with a second person. Until then the preflight's line belongs into the notes of the facility, and a report over those days says so.

## 4 · The way

1. Issue or withdraw reports that are approved.
2. A copy of database and files, and a restore that was compared: `scripts/backup-nightly.sh`, `scripts/restore-check.sh`. **Without it, do not begin.**
3. `node scripts/upgrade-preflight.mjs <database>`. Keep what it says.
4. New digest in `staging.env`; migration; `scripts/rolling-restart.sh`; the rest. [110 §4](110-private-staging-one-page.md#4-first-deployment)
5. `cli.mjs verify`, `cli.mjs documents-verify`, and the acceptance tests.

## 5 · Back, or forward

Going back to rc.4 works and loses nothing: the new table stays and is not read. But it brings the old errors back:

| After going back | |
|---|---|
| H01 | The next file may give channels a false origin again, **and that stays after the next update** |
| H02, M02 | Page, chart and report may show different figures; a planned facility has generation |
| H03 | An approval given in the evening begins a day later |
| M03 | A person's copy of their own data leaves records out |
| Web servers | One can stop when a browser breaks off a request, and is started again |
| Photographs | A photograph from Tropos Field carries the place again |
| *Waiting for you*, the privacy notice, the copy of an organisation's records | Not there |

**So: go back only when nobody can work,** and then for hours. Import no file and issue no report while rc.4 runs. For a wrong figure or a screen that does not work, go forward with a correction. Issued reports are safe either way: they are kept as they were
issued and never calculated again. Older than rc.4: [42](42-deployment.md#versions-and-rollback).

## 6 · Tests that keep this true

`c11b-upgrade-origin.test.ts` (what the preflight names, and that it changes nothing), `c11a-channel-merge.test.ts` and the [reference cases](samples/energy/reference/README.md) (every channel keeps its origin), `c108-rollback-guard.test.ts`, and the CI job that updates, restarts and restores a staging stack.
