# C.11A: what an independent audit found, and what was done

24 December 2026. **Developer-verified, with synthetic data.** Nothing was tagged, published, deployed, bought, registered or connected.

## In short

| | |
|---|---|
| **Findings** | Nine, all reproduced. **Seven resolved, two resolved in part** ([register](c11a-audit-register.md)) |
| **Private staging** | **Go to prepare it**, with a new candidate. **No-go today:** no server, no account, no published image, one open finding in Debian |
| **Pilot with a real customer** | **No-go** |
| **Website** | **No-go today**, ready for REAP's and counsel's decision |
| **Commercial sale** | **No-go** |

## 1. Commits

| | |
|---|---|
| Audited, and start | `ed8abbfd0ab3667bd923406daae6e3230318b558` |
| End | The commit on `main` that brought this page |
| Version | Still `1.0.0-rc.4`; its tag on `a1ce372` was not touched. **rc.4 does not have these corrections** |
| Database | No migration: 81, head `0096` |

## 2. The findings

H01, H02, H03, M01, M02, M03 and M05: **RESOLVED**. M04 and L01: **PARTIALLY RESOLVED**. None open, none blocked, none that could not be reproduced. What was changed and what shows it: [register](c11a-audit-register.md).

## 3. Before the correction

On `ed8abbf`, five of the auditor's seven tests failed; the other two show things that were right. For each finding a test of our own was written first and seen to fail:

| Finding | Seen on `ed8abbf` |
|---|---|
| H01, H02, M01, M02, M03 | The auditor's tests, on PostgreSQL 16 and on the embedded database |
| H03 | The whole way from request to review, in a browser on Grenada's clock at 22:30. Eight of nine new tests failed |
| M04 | The set-up file, run by an administrator without superuser rights as a provider gives them: creating the database failed, the file went on and ended with "success" |
| M05 | 17 of 60 combinations of page and width under the contrast that is asked for, with the movement at its beginning |
| L01 | Sizes as the audit gives them |

## 4. After the correction

| | Result |
|---|---|
| The auditor's seven tests | All pass on the last commit of this phase |
| [21 cases worked out by hand](../samples/energy/reference/README.md) | Each asked for in five places; one answer |
| **Faults made on purpose** in the corrected files | 13: 11 were caught by tests, 2 change nothing that anybody can see. The old set-up file fails its check, the old styles fail the contrast test |
| Core on PostgreSQL 16 | 1,503 passed, 7 skipped (CI, #95) |
| Core on the embedded database | 1,472 passed, 38 skipped, which need PostgreSQL (CI, #95) |
| Chromium, the whole suite | 410 passed, and 4 for sign-in with an identity provider (CI, #95) |
| Firefox, WebKit, emulated telephones | 90 passed (CI, #95) |
| Every screen of Energy, Field, Operations, Driver and Transition at 320, 390, 768, 1024 and 1440 px | 615 visits, no finding |
| Types, secrets, documents, API document, versions, libraries, applications, website | 22 checks, all passed |
| Data of another organisation | Every operation asked with its name and with real identifiers, in CI; 12,740 requests more, by hand. Nothing opened |
| Staging on one computer, from the empty database to the recovery on a new server | Up in 26 seconds; 15 of 19 acceptance tests passed, 4 need a real host; 149 tables compared equal after the recovery |
| Migration and the way back | In CI on every pull request; no migration in this phase |
| Website, publication and preview | All five steps of the rehearsal; 37 files, 1.9 MB |
| First day of a new developer, from an empty folder | `npm ci` 14 seconds, the demonstration ready after 22, `npm run check` passed (1,472 API tests on the embedded database), the Energy browser tests 29 of 29 |

**Could not be run, and why:** anything on a hosted system (0 of 19 acceptance tests; no account); real telephones, real equipment, a real portal's file, a real identity provider (none available); a screen reader (needs a person). There is no formatter or linter in this repository, so none was run; types, unused names and the rules above are checked instead.

**What failed on the way.** In the first CI run of #93 one Firefox test had to be repeated by the test program, which our CI counts as a failure. The cause was real: the tabs of Field work jumped by their own height while the facilities loaded, and the click went beside them. It is corrected, with a test. One Driver test lost a race on the development computer; it waited for the wrong thing and was corrected. One sweep failed because a source file was edited while it ran. On `main` after #94 one browser test that had passed was reported as failed: the page was still asking for something in the background when the test ended. Six files of tests had this gap; it is closed (#96), and a check refuses a new one. The product was not involved. No check was weakened, no limit raised, no failed job repeated without its cause.

## 5. Pull requests

| Pull request | Content | Merged as |
|---|---|---|
| [#92](https://github.com/chrisjralexis/troposEVapp/pull/92) | Energy: H01, H02, M01, M02, reference cases | `3f2b464` |
| [#93](https://github.com/chrisjralexis/troposEVapp/pull/93) | Field H03, copy of one's own data M03 | `6c3cf3e` |
| [#94](https://github.com/chrisjralexis/troposEVapp/pull/94) | Deployment M04, security evidence | `eb2be6b` |
| [#95](https://github.com/chrisjralexis/troposEVapp/pull/95) | Website M05, statements, first service | `0e09054` |
| [#96](https://github.com/chrisjralexis/troposEVapp/pull/96) | This report, register, status and handover documents | The commit of this page |

Each was merged with all eight required checks passed on exactly that commit, and `main` was looked at after each merge before the next one.

## 6. New tests that stay

`c11a-channel-merge`, `c11a-energy-reference` (21 cases, national total), `c11a-field-together`, `c11a-own-export`, `own-copy`, foreign tenants and foreign identifiers in `c107-doors`, `managed-db-check` and `c11a-deployment`; in the browser the evening approval through to the review, the steady tabs, Back, the copy of one's own data, the contrast of the website in motion at four widths, and a test that refuses statements that are too strong.

## 7. More errors, found beside the findings

About twenty, all corrected: [list](c11a-audit-register.md#what-was-found-beside-the-findings). The most important: a month without data counted as 0 in the annual review; eight kinds of record were missing from the copy of a person's data; our own rehearsal hid the error of the database set-up, because it had more rights than a provider gives.

## 8. The products

Levels, not percentages. "Next" is what no more programming here can replace.

| Product | Level | Changed in this phase | Next |
|---|---|---|---|
| **Core** | Candidate for private staging | Copy of one's own data; more doors tried | A hosted system |
| **Energy** | Candidate for private staging, after corrections of its figures | One rule for every figure, a source for each channel | An engineer's check; the file of a real portal |
| **Field** | Alpha | Approvals in the evening; planning page | Technicians with their telephones |
| **Edge** | Laboratory alpha | — | A bench with real equipment |
| **Operations** | Simulated | — | A charger, a payment provider |
| **Driver** | Simulated | One test | Accounts, telephones, a store |
| **Transition** | Demonstration | National generation counts facilities in service only | An institution and its method |
| **Intelligence** | Off | — | A provider and an engineer's review |
| **Experience Centre** | For demonstrations | — | — |
| **Website** | Ready for a decision, not published | Movement, statements, the first service | REAP, counsel, domain |

## 9. Security and dependencies

| | |
|---|---|
| Isolation of organisations, sign-in, roles, uploads | Tried again; nothing found. That is not a penetration test |
| **Tropos image** | **One high finding without a correction for Debian 13:** `CVE-2026-146838` in `libc6`. It needs a character set that the image does not have, which every build now checks. **Not accepted and not suppressed** |
| HAProxy, ClamAV | `CVE-2026-124747` in BusyBox; no upstream image has the correction |
| Packages of the server | None |
| Build tools of the Driver | Three moderate, in no product |

What REAP has to decide, with a recommendation (wait now): [one page](../security/c11a-release-security-decision.md). A green CI is not a permission to publish: the publication has its own stricter gate, and it refuses this image.

## 10. Website

Built, rehearsed and corrected; **not published**. Address, sitemap, texts for sharing, icon, headers, links, pictures and the refusal of search engines in a preview are checked by tests. Missing: [six answers of the owner](../106-website-publication-runbook.md#0--for-the-owner-one-page), among them who holds the domain, counsel's view on the privacy page and the name, and whether the first service is described as REAP wants it.

## 11. Private staging

| | |
|---|---|
| Software | Ready as a new candidate |
| Instructions | [One page](../110-private-staging-one-page.md), tried on one computer from beginning to end with the rights a provider gives |
| Infrastructure | **0 of 10 steps.** Nothing exists |
| **To activate it, in order** | 22 lines, with who does them and when they are done: [111 §6](../111-developer-takeover-package.md#6-the-way-to-private-staging-in-order) |

## 12. Takeover by a developer

The [package](../111-developer-takeover-package.md) is up to date, also on what the audit taught ([testing](../handbook/05-development.md#5--testing-strategy), [rules for figures](../standards/DATA-STANDARDS.md#rules-that-keep-a-figure-honest-c11a), [large files](../handbook/11-technical-debt.md#114--the-large-files-after-the-audit-c11a)). The first day was gone through from an empty folder with the documented commands only (§4), **by the AI that knows the project**. It shows that the commands work, not that a person understands the pages. That test is OA-C104-01.

## 13. What the owner decides

| # | Decision | Register |
|---:|---|---|
| 1 | Budget for staging, and the developer | OA-14, OA-C109-01 |
| 2 | Accounts in REAP's name: domain, server, database, storage, identity provider | OA-09 to OA-13 |
| 3 | A new candidate, `1.0.0-rc.5` | OA-C11A-01 |
| 4 | `libc6` and BusyBox: wait, or accept with an end date | OA-C105-01, OA-42 |
| 5 | Publish an image, privately | OA-24, OA-40 |
| 6 | Name and content of the first service; the website | OA-C11A-02, OA-26 |
| 7 | With counsel: agreement, privacy notices, periods | OA-15, OA-C963-02, OA-C108-02 |

[All, in order](owner-action-register.md).

## 14. What needs a specialist

| Who | What | Before |
|---|---|---|
| Electrical engineer | Methods, expected generation, wording of reports; can start today with the 21 cases | Pilot |
| Security tester | Application and hosted system | Pilot, once staging runs |
| Accessibility specialist | Keyboard, screen reader, low vision | Commercial use |
| Counsel | Agreement, privacy, retention, the website's text | Pilot, publication |
| Technicians | Field on their own telephones | Pilot |

The [packages](../109-independent-assessment-packages.md) are ready. **No person has examined Tropos independently so far**; both outside reviews were made by automated reviewers.

## 15. Effort that is left

| Work | Engineer-hours | With 25 to 30 % reserve |
|---|---:|---:|
| Take over | 32–40 | 40–52 |
| Private staging | 80–152 | 100–198 |
| First Energy pilot | 40–112 | 50–146 |
| Before customers pay | 104–184 | 130–239 |
| **Together** | **256–488** | **320–635** |

**Plan with the right column.** The audit advises the reserve, and this phase supports it: nine findings became about thirty corrections. Judgements, not offers; without waiting, specialists, hardware and hosting.

## 16. Release candidate

**Recommended: `1.0.0-rc.5`, from `main` as it is after this phase,** because rc.4 has wrong figures and late approvals. **Not now, but when the server is ordered and `libc6` is decided:** the image could not be published before, and a tag can never be moved. Way: a pull request that sets the version (compatibility manifest, API contract, notes, changelog), eight checks, REAP's approval of one named commit, REAP's tag ([96](../96-release-governance-and-procedure.md)). Until then nobody should deploy rc.4.

What differs for somebody who comes from rc.4: no migration. Reports have a new renderer (2.8): one that was approved and not yet issued goes back for review. Figures of facilities with mixed files, doubtful readings, changed clocks or a planned date can change, to the right ones. The copy of one's own data has more in it and a second path for its parts. The way back to rc.4 loses no record and brings its errors back.

## 17. Go or no-go

| | Decision | What changes it |
|---|---|---|
| **Private staging, invented data** | **Go to prepare. No-go to deploy today** | Developer, accounts, rc.5, the decision on `libc6` |
| **Pilot with a real customer** | **No-go** | Accepted staging, the engineer's check, agreement and privacy notice, a trial of Field, a tested restore on the host |
| **Publication of the website** | **No-go today** | Domain confirmed, counsel, REAP's yes to the text and the first service. No programming |
| **Commercial sale** | **No-go** | A pilot that succeeded, a penetration test without open high findings, contracts, support |

**This phase ends here.** Private staging (C.11B) was not begun.
