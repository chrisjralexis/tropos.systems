# C.11C: beta test of the whole platform, corrections, stabilisation

24 December 2026. **Tested by its developers, with invented people and synthetic data.** Nothing was tagged, published, deployed, bought or connected.
Every finding with cause, correction and test: [the register](c11c-beta-register.md).

## A. In short

| | |
|---|---|
| **What was found** | 16 faults: none that stops the platform or shows data to strangers, 3 serious (P1), 6 in the way (P2), 7 small (P3). **All 16 are corrected.** Four small points are left as they are, with the reason |
| **The most serious for daily work** | A technician whose work was sent back did not see why, and could not go on at the first attempt |
| **The figures** | Energy, Operations and Transition were recalculated with separate programs: **no difference** |
| **Private staging** | Go to prepare it. **No-go today:** no server, no account, no tag, one open finding in Debian |
| **Pilot with a real customer, sale** | **No-go** |

More testing by the same hands finds less and less. What is missing now is somebody else: an engineer, counsel, a technician with a telephone, a developer who does not know Tropos.

## B. Commits

| | |
|---|---|
| Start | `342f123e0a416963052b5f250181ee9efd50dc67`, version `1.0.0-rc.5`, no tag. All of C.11A and C.11B is in it; eleven checks were green |
| #101 integrity | `2cd84c4e3771790822fafa10635dd0abc84000e6` |
| #102 use and appearance | `767cbd841e96841577093ee6a8542d017d266593` |
| End | The commit on `main` that brought this page |
| Database | No migration: 82, head `0097` |
| API | One more documented answer (409 while a copy is given in parts). Nothing removed, nothing newly required |

## C. What was tried

Eight products and the website, in thirteen roles, at 320, 390, 768, 1024, 1440 and 1920 px. The [register, part 2](c11c-beta-register.md#2-what-was-tried-product-by-product) names each attempt.

**What was run on the development computer:**

| | Result |
|---|---|
| `npm run check`: secrets, versions, types, documents, tests of all parts | all 22 parts passed |
| Core on PostgreSQL 16 | 1,555 passed, 7 skipped (scanner, speed) |
| Chromium, the whole suite | 421 passed, 5 skipped (4 compare pictures, 1 needs a longer list than the demonstration has); one new test had a fault of its own, was corrected and passed six times |
| Demonstration: Core, database and invented data, five web applications, Driver in the browser, Edge with its simulator | started, 19 seconds |
| Fresh copy of the repository, `npm ci`, `preflight`, start of Expo | `npm ci` 20 seconds, *Ready*, six services after 26 seconds, bundles for Android and iOS made; the error with `AppEntry.js` does not come |
| Android and iOS | compiled in CI, not signed; **not started on a telephone** |

**CI on the exact commit of #101** (`cbd5369`): ten checks, all at the first attempt. Core 1,555 passed on PostgreSQL and 1,521 on the embedded database; Chromium 420 and 4 for sign-in with an identity provider; Firefox, WebKit and emulated telephones 90.
**On #102** (`be19391`): ten checks, all at the first attempt. Core the same numbers; Chromium 423 and 4; Firefox, WebKit and emulated telephones 90. **`main` after #101** (`2cd84c4`): all green.

## D. Coverage

| Product | Passed | Corrected, then passed | In part | Not tested |
|---|---|---|---|---|
| Core | isolation, simultaneous requests, imports | own copy, invitations, blanks | — | a provider's database, a real identity provider |
| Energy | calculations, imports, first customer, widths | needless request, line break | — | a real inverter or portal file; an engineer's opinion |
| Field | offline, uploads, two devices | work sent back, double taps | — | real telephones, scanner, a roof |
| Edge | six states, strangers | — | laboratory only | real equipment |
| Intelligence | commands, other customers, limits | unrelated answers | test model only | a real model |
| Operations | figures, roles, widths | icon | — | real chargers, real payments |
| Driver | charge from start to receipt | names for screen readers | browser only | a telephone, a store, a screen reader |
| Transition | four countries, missing values | names | — | an institution, licences of public data |
| Website | pages, statements, both builds | picture on a phone | getting in touch is not open | publication |

## E. Faults by severity

| | Found | Corrected | Left |
|---|---:|---:|---:|
| P0 | 0 | 0 | 0 |
| P1 | 3 | 3 | 0 |
| P2 | 6 | 6 | 0 |
| P3 | 11 | 7 | 4 (R1 to R4) |

## F. Corrections by product

| | #101 | #102 |
|---|---|---|
| Core | 01 to 05 | |
| Field | 06, 07, 08 | 16 |
| Intelligence | 09 | |
| Driver | | 10 |
| Website | | 11 |
| Energy | | 12, 13, 14 |
| Operations | | 13 |
| Transition | | 13, 15 |

## G. Before and after

| | Before | After |
|---|---|---|
| Field: sent back by the supervisor | ![before](../screenshots/c11c/field-sent-back-before.png) | ![after](../screenshots/c11c/field-sent-back-after.png) |
| Website on a phone, 320 px | ![before](../screenshots/c11c/website-phone-before.png) | ![after](../screenshots/c11c/website-phone-after.png) |
| Energy: number and unit | ![before](../screenshots/c11c/energy-unit-before.png) | ![after](../screenshots/c11c/energy-unit-after.png) |

## H. Speed

Measured on the development computer, once each; to compare, not to promise.

| | Before | Now |
|---|---|---|
| Requests of a facility page for an owner | 12, one refused | 11, none refused |
| First pages of seven screens: requests, and time until quiet | | 5 to 13; 0.4 to 0.7 s. Two of them ask one small list twice (Field its visits, Operations the account); harmless |
| Copy of 300,000 own records | could be a mixture | 16 parts, 0.6 to 1.2 s each, 13 s in all. The checksum is the price for one state; an ordinary account needs one part |
| Memory of the page after 140 changes of page | | Energy 3.7 to 4.1 MB, Transition 3.6 to 3.8 MB; elements and listeners the same after every round. No leak |

No slow page was met, so nothing else was changed for speed. Nothing was rebuilt.

## I. Security and integrity

- Other organisations' records were asked for with their real identifiers, by hand and by the tests: refused.
- Three findings concerned access and personal data (01, 02, 03). They are corrected. What could be abused is described nowhere in public; nothing had been deployed.
- Image: not scanned again in this phase; its base and its libraries are those of C.11B, scanned on the same day: `CVE-2026-146838` in `libc6` without a correction. **It blocks the publication of any image** (OA-C105-01). HAProxy and ClamAV: OA-42. Libraries (`npm audit`, today): none known in the server, three moderate ones in the tools that build the Driver.
- No check, limit or test was weakened.

## J. The independent finding

The audit said that a copy of personal data in parts might mix two states. **Confirmed,** in seven ways, one of them with the right number of records. Corrected and tested (01). While looking at it, 02 was found. The auditor has not seen the correction.

## K. How mature

Out of ten, **by the developers' own judgement.** Seven is "would survive a private staging", nine is "has proved itself with customers". No product can have more than seven, because no outsider has used one.

| | Complete | Reliable | Usable | Data right | Tests | Maintainable | Why not more |
|---|--:|--:|--:|--:|--:|--:|---|
| Core | 7 | 7 | — | 7 | 7 | 7 | no hosted run, no penetration test |
| Energy | 7 | 7 | 7 | 7 | 7 | 6 | no engineer has checked it; large files |
| Field | 6 | 6 | 6 | 7 | 6 | 6 | alpha; no real telephone. A serious fault in a main step was found only now |
| Edge | 4 | 5 | 5 | 6 | 6 | 7 | a simulator only |
| Intelligence | 3 | 6 | 5 | 6 | 7 | 7 | no real model |
| Operations | 6 | 6 | 6 | 7 | 7 | 6 | invented chargers and payments |
| Driver | 6 | 6 | 6 | 6 | 6 | 5 | no telephone, no store |
| Transition | 6 | 6 | 7 | 7 | 7 | 6 | no institution; methods not approved |
| Website | 7 | 7 | 7 | — | 7 | 7 | not published; no way to get in touch |

**Self-tested:** all of this. **Checked by somebody else:** two audits by automated reviewers. **By a person outside the development: nothing.**

## L. Private staging

The software is ready to be tried there; the infrastructure does not exist: 0 of 10 steps, 0 of 19 acceptance tests ([107](../107-staging-readiness.md)). `rc.4` should not be deployed. **These corrections come after `1.0.0-rc.5` was set and before it is tagged;** when the tag is made on the newest green commit of `main`, it contains them.

## M. First pilot

**No-go.** It needs an accepted staging, an engineer's check of the figures, agreement and privacy notice, a provider for e-mail, and Field on real telephones. That last point weighs more than before: the fault with the work that was sent back would have met every technician.

## N. Hours of a professional developer

**236 to 456, unchanged;** with a reserve of 25 to 30 %, **295 to 595** ([table](../111-developer-takeover-package.md#7-remaining-work-in-engineer-hours)).
The faults that were corrected here were not on that list, because nobody knew them; so nothing comes off. The names for screen readers in Driver do not count either: Driver is not part of the first offering, for which the sum is made. What is on the list needs a server, an account or a person, and testing here does not shorten it. That a serious fault in Field was found only now speaks for the 16 to 24 hours with real telephones (A3), not against them.

## O. Decisions of the owner

Unchanged: [the ten of C.11B, part 12](phase-c11b-report.md#12-decisions-of-the-owner). First the host and the accounts, with them a developer and a deputy. The tag `v1.0.0-rc.5` waits, as REAP decided, until the server is ordered and `libc6` is decided.
Nothing new has to be decided because of this phase.

## P. What next

1. Order the server and name the developer. That is the way on; nothing else shortens it.
2. Beside it, without a server: the engineer reads the reference cases, counsel reads the drafts, a technician tries Field with a telephone in REAP's own workshop.
3. No further round of testing or new functions before that.
