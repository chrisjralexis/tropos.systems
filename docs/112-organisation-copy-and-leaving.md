# 112 · The copy of an organisation's records, and what happens when a customer leaves (C.11B)

**DRAFT — NOT APPROVED** wherever this page says what a customer receives, who may ask for it, or what is kept. Those are decisions of REAP and counsel (D11 in [108](108-first-pilot-review-package.md#2--decisions), OA-C11B-01, OA-C963-02). What the software does is built and tested with invented organisations.

| | State |
|---|---|
| One copy of everything an organisation has in Energy and Field | **Built, off.** `ORGANISATION_EXPORT=synthetic` turns it on for invented organisations; production refuses to start with it |
| List of what is open and what stays when a customer leaves | Built: numbers for a platform administrator |
| Removal of an organisation | **Not built, on purpose.** [Proposal](#5--a-proposal-for-deletion-later) |

It is not the copy that a person gets of their own data (`POST /v1/me/export`, [19 §3b](19-privacy.md)). That one follows the person; this one belongs to the organisation and has no names in it.

## 1 · Who can have it

A person of the organisation whose role has the right `organisation.export` **and covers every facility**. Today that is the role *Energy owner* without a limit to single facilities. Not REAP's staff, not a platform administrator, not through support access. Whether the organisation's administrator should have it as well, and whether a second person must agree, is not decided.

In Tropos Energy: **Privacy**, then *The records of your organisation*. Over the API: `POST /v1/organisation/export` with `{"organisationId":"ten_…"}`.

At most five copies a day for an organisation, one at a time. Each is written to the audit log when it starts and when it is finished, refused or broken off, and it is a security event.

## 2 · What is in the file

One ZIP file:

| | |
|---|---|
| `README.txt` | For a person: what it is, from when, whether it is complete, what is not in it |
| `data/*.csv` | A table for each kind of record: facilities, equipment, commissioning and its corrections, closing, alarms, maintenance plans, work orders with what the readings showed when one was ordered for low output and which service company was shown it, inspections and findings, warranty claims, approvals for service companies, visits with their steps, notes, measurements and checklists, reports with their revisions, notices and answers; and `energy.csv` with every interval, the source and quality of each value |
| `documents/` | Files of facilities, equipment, work, inspections and visits |
| `reports/` | Every report that was issued to the customer, also replaced and withdrawn ones, exactly as issued |
| `manifest.json` | For a computer: version of the format (`tropos.organisation-export`, 1), version of Tropos and of the database, the moment, records, size and SHA-256 of each file, what could not be given, and what is not in it |

An empty cell means *not known*; it is never a zero. Times are in UTC.

**Not in it,** each named in the file with the reason: names, addresses and accounts of people (a record says *which company* did something); working times and position of technicians; drafts of reports and the discussion about them; deleted documents; instruments of the service company; raw readings of gateways and portals; keys and settings; the audit log; charging, vehicles and payments. Where a number can be given, it is.

**Whose records?** A record is in the copy when it is stored as the organisation's own and the organisation can already see it in Tropos. That is a technical rule, not a judgement about ownership: a visit carried out by a service company is in it, what that company recorded about its employees is not.

## 3 · What can be relied on

| Question | Answer |
|---|---|
| **From which moment?** | One. All tables are read inside one read-only transaction with a fixed view of the database (`REPEATABLE READ`). What somebody writes during the download is not in it, and nothing is there half. Tested on PostgreSQL while others write |
| **Files too?** | A stored file is never changed in place, so the moment of the table holds for it. A file that has disappeared from the storage since is named as missing |
| **Is anything cut off?** | No list has a limit. The number written is compared with the number stored; if they differ there is no file |
| **The connection breaks** | The table of contents of a ZIP file is written last. Without it no program opens the file, and Tropos Energy does not save it. The web server cuts the connection instead of ending it normally |
| **A document is missing or damaged** | It is named under `problems`, `complete` is `false` and `README.txt` begins with NOT COMPLETE. Its place is never filled with something else |
| **Size** | Written while it is read. 900,000 readings (25 years of one facility) took 15 seconds and about 130 MB of memory on a computer of the development. Nobody who takes it slowly holds a connection for ever: after 50 seconds without reading, it ends |
| **Twice at the same time** | The second is refused. Two copies of the same state have the same content |

**Check a copy** without Tropos, for example for the customer or an assessor: `node scripts/check-organisation-copy.mjs <file.zip>`. It needs Node.js and no package, and compares every file with the manifest.

**Limit:** the manifest is not signed. It shows that a file is whole and unchanged since it was made only to somebody who trusts where it came from.

## 4 · A customer leaves: the rehearsal

The order matters: the copy comes **before** the last access ends, because afterwards nobody can ask for it. `GET /v1/platform/organisations/{id}/offboarding` gives a platform administrator what is still open. It changes nothing.

| # | Step | With | Who |
|---|---|---|---|
| 1 | The customer says so in writing; the last day is agreed | Outside Tropos | REAP, customer |
| 2 | See what is open | The list above | Platform administrator |
| 3 | Finish or cancel visits and work orders; issue or withdraw reports; stop reports that are made by themselves | Energy | REAP |
| 4 | Revoke the approvals for service companies | Energy, Field work | Customer |
| 5 | Revoke gateways; switch off connections, and close the account at the manufacturer | Energy, Edge & connectivity | REAP, customer |
| 6 | Revoke open invitations | Operations | REAP |
| 7 | **Make the copy, check it, hand it over, and have it confirmed** | §2, §3 | Customer |
| 8 | Remove the roles of every person, the customer's last. Open sessions end at once | Operations | REAP |
| 9 | Look at the list again: everything under *to end* is 0. Write down what is kept, and why | The list above | Platform administrator |

**What stays:** energy readings, issued reports, documents, work, visits, entries of money and the audit log. They are evidence for both sides. For how long is OA-C963-02 and counsel's.

"Closing a facility" means that a plant stopped working. It is not a step here.

**Rehearsed** with an invented customer in `services/core-api/test/c11b-leaving.test.ts`: steps 2 to 9 without gateways, on every CI run. Afterwards nobody of the customer or of the service company gets in, every record is still there and the copy is whole. It has never been done with a customer.

## 5 · A proposal for deletion, later

**DRAFT. Nothing of it is built, and nothing may be built before REAP and counsel have decided.**

| Kind of record | Proposal | To decide |
|---|---|---|
| Names and accounts of the customer's people | Anonymise after the agreed time, as for a single person ([19](19-privacy.md)) | When; who approves (D8) |
| Raw readings of gateways and portals | Delete first | Period |
| Energy readings | Keep while issued reports rest on them, then daily totals only | Period; may REAP use them without a name? |
| Issued reports, evidence, work | Keep for the agreed period, then delete with the files | Period; warranty and liability |
| Money | Keep as the law asks | Accountant |
| Audit log | Keep, without contents | Period |

It would need: a request by one person and approval by another, a waiting time in which it can be stopped, a copy that was confirmed, a list of what would go before anything goes, and a record of what went. Backups hold deleted data until they expire; the period of the backups is part of the answer.

## 6 · In the code

| Part | Where |
|---|---|
| What is in the copy, and what is not | `services/core-api/src/services/organisation-export.ts` (`LISTS`, `NOT_INCLUDED`). A test fails when a new table with energy or field records is in neither |
| Rights, limits, stream | `services/core-api/src/modules/organisation-export.ts` |
| The ZIP file | `services/core-api/src/services/zip.ts` |
| One moment | `db.snapshot` in `services/core-api/src/db/db.ts` |
| Passing it on piece by piece | `tools/bff.mjs` |
| Page | `apps/energy/src/OrganisationCopy.tsx` |
| Tests | `c11b-organisation-copy`, `c11b-leaving`; `scripts/tests/c11b-copy-proxy.test.mjs`; `tests/e2e/c11b-privacy-and-copy.spec.ts` |

**To turn it on for real customers,** after the decision: change what is in `LISTS` and `NOT_INCLUDED` if REAP decides otherwise, remove the words "draft" and "trial", add the value `on` to `ORGANISATION_EXPORT` and let production accept it. About one to two days with its tests.
