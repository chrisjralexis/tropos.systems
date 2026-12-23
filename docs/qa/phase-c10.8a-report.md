# C.10.8A: findings of an independent assessment, and readiness for 1.0.0-rc.4

23 December 2026. Two pull requests: #85 with the corrections, and the one with this page, which sets the version `1.0.0-rc.4`.
**Developer-verified, with synthetic data. No tag, image, server, expense or real equipment.**

## 1. Answer

**The software is ready to be nominated as `1.0.0-rc.4` for private staging, and as nothing more.** The tag is the owner's decision (OA-C108A-02).
**No image can be published, and that does not depend on this version:** `CVE-2026-146838` in Debian's `libc6` has no correction (OA-C105-01).

| | |
|---|---|
| Assessed state | `c15881a` on `main`, the end of C.10.8 |
| Findings of the independent assessment | 8, all real, all corrected |
| Defects found beside them | 8, all corrected |
| Known defects left open | 0 serious, 4 small ([§4](#4-what-stays-open)) |
| Commit and CI of the candidate | [Readiness §16](c10.2-release-readiness.md#16-nomination-of-100-rc4) |

"Independent" means here: an automated reviewer of another maker (Codex), at the owner's request. **It is not a review by a person** and replaces none of the seven assessments in [109](../109-independent-assessment-packages.md).

## 2. What was wrong

### The eight findings of the assessment

With the supplied tests on unchanged source, 11 Core tests and 3 script tests failed. The supplied change was read line by line; its first commit names its author.

| # | Finding | Where |
|---:|---|---|
| 1 | A decimal comma without quotes lost its fraction (`1,5` became 1); `1"2"` became 12; a quotation mark that nobody closed was accepted | All imports |
| 2 | Of two columns with the same meaning, the first was taken without a word | Energy |
| 3 | An hour that exists twice was guessed; parts of a second were cut off; an impossible offset was accepted | Energy |
| 4 | Readings exported as missing or doubtful came back as good ones | Energy |
| 5 | The check accepted a number that the database cannot hold | Energy |
| 6 | The two days of a clock change, with 23 and 25 hours, never counted as complete | Energy |
| 7 | A row with too many cells became a vehicle, and so did a battery size written as `0x20` | Fleet |
| 8 | The pilot comparison could pass with no day at all or with an unlimited tolerance, and took repeated intervals as evidence | `scripts/pilot-reconcile.mjs` |

**Two rules of the supplied change were not taken as they were.** It refused a row that ends before its empty cells; spreadsheets write such rows, so our own export would have been refused after being saved again.
And it left open what happens when the channels of one row have different provenance; that was a defect, and is corrected.

### Found beside them

| Defect | How it was found | Test |
|---|---|---|
| **A weak plant looked healthy.** A portal that writes no rows at night halved the expected generation: 60 % of it stood at +20 % | The same plant, recorded in four ways | `c108a-page-and-report`, `c9-kpi-reference` |
| **The page and the report disagreed:** performance ratio 48 % and 80 % for one healthy plant | The same | `c108a-page-and-report` |
| Estimated and calculated values came back as reported; doubtful consumption beside good generation came back as good | An export imported again, channel by channel | `energy-import` |
| Transition had a lenient reader of its own: an open quotation mark in a note swallowed the rows after it, and the check said "ok". The note itself was never stored | The files of the assessment given to every import | `transition`, `c4-governance` |
| After a refused file, the corrected one could not be chosen again | In the browser, all three imports | `c108a-files` (browser) |
| 29 operations answered "internal error" to a mistake that a person can correct | Every request of the Core tests sent again with damaged values, about 12,900 | `c108a-refused-values` |
| "The last 30 days" of an export followed the reader's calendar, not the facility's; the form of a vehicle did not say why its button stays off | In the browser | `c108a-files` (browser) |
| Staging: `staging.env`, with every secret in it, was not ignored by git; two sign-in addresses in the runbook were wrong; the first administrator got a token that nothing explained | The guide followed with real containers | `check-secrets`, `oidc` |

No `staging.env` was ever committed.

**One figure is computed in another way, and an engineer has to confirm it** (OA-C108A-01): a partly recorded day counts by its intervals between 06:00 and 18:00. Complete days are the same as before.

## 3. What was tested

| | Result |
|---|---|
| Core on PostgreSQL 16 | 1,450 passed, 7 skipped, in CI and on the development computer |
| Core on PGlite | 1,419 passed, 38 skipped (they need PostgreSQL) |
| Browsers, in CI | Chromium 386, and 4 for sign-in with an identity provider; Firefox, WebKit and phone emulation 86. None had to be repeated |
| Shared libraries, applications, 21 checks of documents, API, versions and secrets | All passed |
| Tenant isolation, sign-in and every operation with broken input | Part of the Core suite; no new endpoint |
| Android and iOS | Both bundles exported, native settings checked; both compile in CI, unsigned |
| Staging files with their real settings, twelve failures, recovery on a new server | In CI, on every pull request |
| Upgrade of rc.3 with data, and back | 147 tables, 16,658 rows, 0.5 seconds: every earlier value unchanged. Both versions run on the result, also after a facility was closed. 24 of 30 reports are identical; six, all of one facility with a gap of six hours by day, expect 1,040 kWh instead of 1,049, as intended |
| Buttons pressed twice in Energy and Operations | 42 actions that send something: none sent twice, every refusal shown |

**What failed and why.** Four Core tests failed once on the development computer, because their files were changed while they ran; they passed afterwards. In CI nothing failed.
No limit was raised, no test skipped and no finding suppressed. Two older tests were corrected, because they had confirmed the errors above ([#85](https://github.com/chrisjralexis/troposEVapp/pull/85)).

**Not tested by anybody:** a hosted staging system (0 of 19 acceptance tests), real phones, a screen reader, real equipment, a real identity provider.

## 4. What stays open

**Defects that are known and small**

| | Effect |
|---|---|
| Data completeness of a portal without rows at night | It says about 50 %. True, but it can look like a gap |
| Notes of observations in Transition | Stored now, and visible through the API only |
| Certificate of an instrument, in Energy | A file that was changed under the same name can be chosen again only after closing the form. Found by reading the code |
| Requests about personal data | To read only. Erasing waits for REAP's rule (OA-C108-02) |

**Security findings**, looked at again on 23 December 2026

| Finding | Status | Who |
|---|---|---|
| `CVE-2026-146838`, `libc6`, high, in the Tropos image | Found again in CI's scan of this code; the newest `libc6` of Debian 13 (2.41-12+deb13u6) has it. No corrected version. Blocks every publication | Debian, or the owner (OA-C105-01) |
| `CVE-2026-124747`, BusyBox, high, in HAProxy, ClamAV and Traefik | The pinned images are the newest. None has Alpine's correction | The owner (OA-42) |
| Node.js in the image | 22.24.0, current | — |
| npm | Server and gateway: none. Build tools of Expo: three moderate | C9-SEC-01 |
| Firefox, first page now and then slow in tests | Accepted by the owner (B42) | Not seen in 75 completed jobs since the newer test browser |

**Risks**

- No person outside the development has checked the calculations, the security or the ease of use ([109](../109-independent-assessment-packages.md)).
- Everything was tried on one machine. A provider's database, storage and identity provider can behave in another way.

## 5. Prerequisites of a staging system: what changed

Nothing new has to be bought. One page has the whole way: [110](../110-private-staging-one-page.md).

- Two settings since rc.3, both with safe defaults: `S3_SERVER_SIDE_ENCRYPTION` and `PRIVACY_ERASURE`.
- The sign-in addresses to register with the identity provider are corrected ([94](../94-identity-and-email-activation.md)).
- The first administrator opens a link instead of typing a token.
- 81 migrations; head `0096`.

Still missing, all of it with the owner: budget, server, database, storage, identity provider, domain, and a decision about `libc6` ([107](../107-staging-readiness.md)).

## 6. Next

1. The owner approves the tag `v1.0.0-rc.4` on the exact commit, or waits until a server exists. Waiting costs nothing.
2. The owner decides on the staging budget (OA-14). Everything else on the way to a staging system waits for it.
3. A developer who does not know Tropos follows [110](../110-private-staging-one-page.md) and notes every place that is not enough (OA-C104-01).
