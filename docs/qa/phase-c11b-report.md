# C.11B: the first customer, from the contract to the farewell, and what comes before staging

24 December 2026. **Developer-verified, with synthetic data.** Nothing was tagged, published, deployed, bought, registered or connected.

## In short

| | |
|---|---|
| **Private staging with synthetic data** | **Go to prepare it,** with a new candidate. **No-go today:** no server, no account, no published image, one open finding in Debian |
| **Pilot with a real customer** | **No-go** |
| **Website** | **No-go today,** ready for the decision of REAP and counsel |
| **Commercial sale** | **No-go** |

Implemented is not approved, and tested by its authors is not validated. Where a rule is missing, the software is off or does the strictest thing.

## 1. Commits

| | |
|---|---|
| Start | `4e28cd0f7df81c6b514ed2a2ff7a8f4da914c61d` |
| #97 the copy of an organisation's records, leaving, a draft notice | `3861adff5dc34ad7a21420f63028e187c9e8b8e1` |
| #98 the first customer; photographs without a place | `fee87b7d7c3c638bfd404679d5175f8d6e844848` |
| End | The commit on `main` that brought this page. **On `fee87b7` one of the eight checks failed,** for the reason in part 3, point 5; it was not repeated until it passed, but corrected |
| Version | Still `1.0.0-rc.4`. Its tag on `a1ce372` was not touched |
| Database | One migration: 82, head `0097`. It adds a table |

## 2. C.11A is closed

All eight checks and both native builds passed on `4e28cd0`. Each of the nine findings has a result in the [register](c11a-audit-register.md): seven resolved, two in part, none open. The auditor's seven tests and the 42 tests of C.11A passed again on PostgreSQL 16. No test and no limit had been weakened.

## 3. What was built

| | |
|---|---|
| **One file with everything an organisation has** (B61) | Energy and Field, documents, issued reports, a checksum for each file. As of one moment, without a limit, and a download that broke off cannot be opened. **Off**; production refuses it ([112](../112-organisation-copy-and-leaving.md)) |
| **A customer leaves** | What is open and what stays, as numbers. The way was rehearsed. Nothing is deleted, and there is no function that does |
| **A privacy notice for Energy and Field** (B65) | Page, versions, acknowledgement. **The text is a draft;** in production nobody can acknowledge it |
| **The first customer's seventeen steps** | Walked in the screens as eight people, and corrected where somebody would have needed help ([113](../113-first-customer-journey.md)) |
| ***Waiting for you*** | What only this person can decide: an approval, a finished job, a report, a review, a date |
| **Photographs without a place** | Tropos Field takes the position out on the telephone ([19 §3d](../19-privacy.md)) |
| **Requests in the API document** | Every body that Energy, Field and what belongs to them read is described. A test fails when code and document differ |
| **From rc.4 to the next candidate** | Rehearsed with records that rc.4 made; the check before an update names readings whose origin cannot be proved ([114](../114-upgrade-from-rc4.md)) |
| **Experience Centre** | Journey A goes from the customer's facility to the accepted report |

**Errors found on the way and corrected.** The most serious first:

1. A photograph taken with a telephone carried the place where it was taken, and the customer could read it. Tropos Field says that it does not follow where people are.
2. In production, the first administrator of a new organisation would have got no invitation: the link was neither shown nor sent.
3. Nobody could invite the owner of a solar system in the screens: the form had the roles of a fleet only.
4. Customers and reviewers were not told that something waited for them.
5. A browser that went away while it was sending something could stop the web server of an application, and with it everybody who used it. Docker started it again. It was older than rc.1, and a check on `main` found it after #98 (`fee87b7`, cross-browser). Corrected in this pull request, with a test for each web server.
6. The bodies of 49 requests of the first offering were not in the API document, and eleven that were there said less than the code asks for.

## 4. Evidence

Numbers without another source are from the development computer. Each can be repeated from the repository.

| | Result |
|---|---|
| Core on PostgreSQL 16 | 1,528 passed, 7 skipped (CI, #98) |
| Core on the embedded database | 1,496 passed, 39 skipped, which need PostgreSQL (CI, #98) |
| Chromium, the whole suite | 418 passed, and 4 for sign-in with an identity provider (CI, #98) |
| Firefox, WebKit, emulated telephones | 90 passed (CI, #98) |
| The seventeen steps | One browser test, half a minute: `c11b-first-customer.spec.ts`. The generation shown is compared with a sum worked out apart from Tropos |
| The copy of an organisation | 14 tests with two organisations; opened with two other programs; 900,000 readings in 15 seconds |
| Photographs | Seven tests; three formats read with another program: the same pixels, no place |

**Skipped tests, and why:** 7 on PostgreSQL need a running malware scanner (another job of CI does them) or measure speed; 39 on the embedded database need real roles or a second connection; 5 browser tests compare pictures and run only when asked for, or need a longer list than the demonstration has.
**Could not be run:** anything hosted (0 of 19 acceptance tests; no account); a real telephone, portal file, identity provider or e-mail (none available); a screen reader (needs a person).

## 5. B61 and B65: built, not approved

| | In the software | Not decided, by whom |
|---|---|---|
| **B61** copy | Built, tested, off by default, refused in production | What is in it, who may ask, whether it is signed or encrypted: REAP and counsel (OA-C11B-01) |
| **B61** removal | **Not built,** on purpose | Periods, exceptions, who approves: D11, OA-C963-02 |
| **B65** notice | Page, versions and acknowledgement built | The text, and whether it has to be read first: counsel (D7, OA-15) |

**Neighbouring points of privacy, looked at one by one:**

| | Result |
|---|---|
| A person's own copy is complete | A test fails when a table with people is neither in it nor on the list with a reason |
| One organisation's copy holds nothing of another | Searched in every file of both copies |
| Personal data in the evidence of Field | **An error: the place in photographs. Corrected.** Faces cannot be recognised by software; the notice and the page for technicians say what to do |
| Access ends at once | Sessions, tokens and copies of a person who was removed are refused; tested with both ways of sign-in |
| Documents | Another customer's document gets "not found", also with its real identifier |
| Copies are recorded | Who, when, which organisation, and how it ended: finished, failed, broken off, refused. Not the contents |
| Error messages | Those of the new functions were read one by one: no name, no address, nothing of another organisation, and no message of a storage or database |

## 6. The first customer

All seventeen steps can be done in the screens, without a developer. Eleven obstacles were removed ([list](../113-first-customer-journey.md#2--what-stood-in-the-way-and-what-was-changed)). At least five people are needed, because nobody approves their own work.
**This is not an acceptance.** Its authors walked it. A customer has not.

## 7. Update and recovery

| | Result |
|---|---|
| rc.4 → this version, with records made by rc.4 | 17,399 readings and all issued reports the same; 71 questions asked before and after. No kilowatt-hour differs; the word beside some figures does, as intended ([114](../114-upgrade-from-rc4.md)) |
| The old error in the origin of readings | 960 readings had it, and the check names exactly these. **What their origin was cannot be found out,** so nothing is changed |
| Back to rc.4 | All 71 answers as before. Its errors come back: not advised |
| Staging on one computer: rc.4 runs, then the update | Six updates and restarts under load, about 1,300 requests each: **no request to the API failed.** The web servers were away for five to six seconds, as known (B62). In the first run the measuring script counted these seconds in the wrong place, because its clock began too early on a busy computer; corrected |
| Acceptance tests there | **As a rehearsal,** 19 of 19 at the end; the four that look inside the server need the recovery, the faults and the update first. **As an acceptance: 0 of 19,** because nothing is hosted |
| Nightly copy to a second storage | Six files, read back and equal |
| Restore into a new database | 150 tables and 4,557 rows the same by content, 59 files with their checksums |
| Recovery on a new server | 8.9 seconds; customers get the same answers |
| A night that fails, a copy that is damaged | Both were noticed, and an alert was received |
| Parts that fail on purpose | Twelve, all as intended: database, API copy, worker, scanner, storage, identity provider, a migration that breaks off, an update without its migration, two migrations at once, an upload sent twice |
| Field work and a gateway from end to end | 89 checks passed |

**Not shown by this:** a provider's database, its network, its limits, and a person who does it for the first time.

## 8. Security and release

- **Image:** one high finding, `CVE-2026-146838` in Debian's `libc6`, without a correction. Scanned again today. **It blocks the publication of any image.** No exception was made and no limit changed ([one page to decide on](../security/c11a-release-security-decision.md)).
- **HAProxy and ClamAV:** unchanged, `CVE-2026-124747` in BusyBox (OA-42).
- **Libraries:** unchanged since C.11A. None known in the server; three moderate ones in the tools that build the Driver.
- **Checks:** eight are required, as in [`required-checks.json`](../../release/required-checks.json). None was changed.

## 9. Website

Built and rehearsed, **not published**. It names REAP as the company, Tropos Systems as its software, Energy and Field as the first offering, and gives every capability its state. One sentence had become wrong and was corrected: Energy and Field show a draft notice now.
Publication build, preview build and two mistakes made on purpose: all five steps as expected, 18 tests. What is missing: [six answers of the owner](../106-website-publication-runbook.md#0--for-the-owner-one-page) and counsel's review.

## 10. A professional developer

The [takeover package](../111-developer-takeover-package.md) has a new [part 2a](../111-developer-takeover-package.md#2a-the-first-offering-from-the-inside): what belongs to the first offering, where energy is calculated, how origin and isolation work, which rules nobody approved, and which test protects which step. The [first week](../handbook/12-onboarding.md#122--first-week) is five tasks with a result each.
**Not tested with a stranger:** whether somebody who does not know Tropos can take over from it is R1 of the contract, and nobody has tried.

## 11. Hours

**236 to 456 engineer-hours** (256 to 488 before); **with a reserve of 25 to 30 %, 295 to 595.** Private staging 76–144, first pilot 40–112, before customers pay 88–160, taking over 32–40 ([table](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours)).
Not in it: fees of specialists, hosting, the ten to twelve weeks of a pilot, and 24 to 40 hours for removing an organisation, which had been hidden in another line.

## 12. Decisions of the owner

| | Decision | When |
|---|---|---|
| 1 | Host and budget; the accounts (OA-14, OA-10 to OA-13, OA-27) | First. Everything else waits for it |
| 2 | A developer and a deputy (OA-C109-01) | With 1 |
| 3 | `1.0.0-rc.5`: the pull request with the version, then the tag (OA-C11A-01) | When the server is ordered |
| 4 | `libc6`: wait, or accept in writing with an end date (OA-C105-01); HAProxy and ClamAV (OA-42) | With 3 |
| 5 | The provider for e-mail (OA-19). **Without it no real customer can be invited** | Before the pilot |
| 6 | What a customer receives in the copy, and who may ask (OA-C11B-01) | Before the first contract ends |
| 7 | The privacy notice, agreement and terms, with counsel (OA-15, D7); whether time and device may stay in photographs | Before the pilot |
| 8 | Who approves reports, and their sentences (OA-C106-01 and what follows) | Before the pilot |
| 9 | Periods of retention, and who approves that something is deleted (D11, OA-C963-02, OA-C108-02) | Before the first contract ends |
| 10 | The website and the name of the service (OA-26, OA-C11A-02) | Any time |

## 13. Specialists

An engineer for the calculations and reports; counsel for privacy, agreement and terms; a penetration test; an accessibility review with people who use a screen reader; technicians with real telephones. [Seven packages](../109-independent-assessment-packages.md) are ready. **None has taken place.** The engineer and counsel need no server and can begin now.

## 14. The next candidate

`1.0.0-rc.5` is free: no tag has that name. A pull request of its own sets the version and brings the release notes. **It is open and not merged:** setting the version is REAP's decision (OA-C11A-01), the tag is a second one, the publication of an image a third.

## 15. What can only go on with others

1. REAP orders a server and opens the accounts.
2. A developer takes over (R1) and brings up the private staging, lines 9 to 20 of the [way](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order).
3. An engineer checks the figures; counsel reads the drafts.
4. Somebody at REAP walks the seventeen steps with a real telephone and a real file of one of REAP's own systems, without a customer.

What a program can show without these has been shown. More development would not bring the first customer nearer.
