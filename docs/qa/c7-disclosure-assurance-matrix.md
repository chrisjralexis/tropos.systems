# C.7 disclosure assurance matrix (cross-product reporting)

**Scope:** commercial-to-institution contributions (`docs/75-cross-product-reporting.md`). The feature stays **disabled by default and is refused in production**. Nothing is published, and no contribution enters official statistics. All data below is synthetic.

**This is not formal statistical disclosure certification.** It is an engineering test matrix of attacks that were tried and refused. The thresholds (5 records, 3 organisations, 75 % dominance) are demonstration defaults (DEC-C5-01).

Each attacker below is an institutional user who sees every response and can subtract one release from another. "Frozen" and "Assessed" are the two revision modes (`CONTRIBUTION_REVISIONS`); frozen is the default.

## 1. C7-01: changes attributable to few organisations

**Reproduced on the C.6 code (commit `ff438bf`)** with the pure function, before any change:

| Scenario | First release | Second release (C.6) | What the attacker learned |
|---|---|---|---|
| A | 30 (a 10, b 10, c 10) | **published 35** | a added exactly 5 sessions |
| B | 80 (a, b, c, d: 20 each) | **published 86** | a and b together added 6 |
| C | 80 | **published 92** (a +10, b +1, c +1) | a added about 10 |

**Root cause.** `decideRelease` compared only the overall organisation set and the size of the change in the total's record count (≥ 5 records was enough). It never asked *who* made the change, so a change by one or two organisations was treated as safe.

**Fix.** The difference between two releases is treated as a release of its own (`services/core-api/src/services/disclosure.ts`, rule 5). Frozen mode refuses any release that would show a different figure. Assessed mode requires the change to meet the thresholds itself, using a per-organisation snapshot that is kept in the ledger and never returned.

| # | Attack | Indicator type | Frozen | Assessed | Test |
|---|---|---|---|---|---|
| 1 | Scenario A: 30 → 35, all from a | sessions | withheld | withheld | `c7-disclosure-adversarial` "scenario A" |
| 2 | Scenario B: +6 from two organisations (also +60) | sessions | withheld | withheld | "scenario B" |
| 3 | Scenario C: three change, one has ~90 % of the change | sessions | withheld | withheld | "scenario C" |
| 4 | Deletion by one organisation | sessions | withheld | withheld | "deletions" |
| 5 | One organisation moves sessions between months (year unchanged) | sessions | both months hidden | both months hidden | "additions and deletions that cancel" |
| 6 | Meter correction by one organisation, same session count | MWh (session records) | withheld | withheld | "charging energy (MWh)" |
| 7 | One organisation adds 5 sites | generation (distinct sites) | withheld | withheld | "energy generation" |
| 8 | One site's value corrected | generation | withheld | withheld | "energy generation" |
| 9 | An existing site reports in a new month | generation | withheld | withheld | "energy generation" |
| 10 | A new month added by two organisations | sessions | withheld | withheld | "monthly cells" |
| 11 | Third release differs from the second (and first) by one organisation | sessions | withheld | withheld | "multiple historical releases" |
| 12 | Exact repeat of released figures | any | released (identical) | released (identical) | "a repeat of exactly the released figures" |
| 13 | Broad, even change: three new organisations, 20 each | sessions | **withheld** | released | "frozen and assessed differ" |
| 14 | Small changes spread over hidden months | sessions | n/a | hidden months' combined change checked | "complementary" |
| 15 | Earlier release from before C.7 (no snapshot) | any | withheld | withheld (treated as frozen) | "pre-C.7 ledger entry" |
| 16 | The C.6 test case that had allowed +6 from two organisations | sessions | withheld | withheld | `disclosure.test.ts` "revisions" (tightened) |

**Remaining risk.**
- In assessed mode, releases are checked pairwise against every earlier one. Linear combinations of three or more releases are not analysed. This is a reason frozen is the default.
- Frozen mode means a year released early cannot be revised. The operational advice is to prepare closed years only.

## 2. C7-05: consent ends during institutional review

**Reproduced on the C.6 code:** consent expired at T; the reviewer's `review` at T returned **200** and the contribution advanced (`c7-consent-review` failed 6 of 6 before the fix).

**Root cause.** Revocation withdrew open contributions, but expiry is a moment in time with no event. The decision endpoint checked only state and roles, so a lapsed consent was never re-examined after submission.

**Fix.** `withdrawLapsed` runs in the same transaction as every list, detail and decision. It locks the relied-on consents `FOR SHARE`, in the same order revocation uses (consent first, then contribution). It withdraws any open contribution with a consent that is revoked or whose `expires_at` ≤ now. It writes a system event naming expiry or revocation, plus an audit record. The decision is then refused with 409.

| # | Case | Result | Test |
|---|---|---|---|
| 1 | Review 1 ms before expiry | Readable; still submitted | "exact boundary" |
| 2 | Review at the exact expiry instant | 409; withdrawn; figures no longer shown | "exact boundary" |
| 3 | Reviewed in time, accepted after expiry | 409; withdrawn | "acceptance is refused" |
| 4 | Institution lists contributions after expiry | Shown as withdrawn; none left open with an inactive consent | "the list withdraws" |
| 5 | Organisation grants consent again | Withdrawn ones stay withdrawn; a new version must be submitted | "re-granting consent" |
| 6 | Revocation after acceptance | Accepted contribution unchanged, figures kept, `consentEndedSinceAcceptance: true`; database refuses changes | "accepted history is immutable" |
| 7 | Expiry versus revocation | Different system notes | "recorded differently" |
| 8 | Acceptance racing revocation (PostgreSQL, 5 iterations) | Never accepted after a revocation; final state accepted or withdrawn | "C7-05 races" |
| 9 | Submission racing revocation (C.6) | Unchanged, still passes | `c6-consent-concurrency` |

**Open institutional decision DEC-C7-03:** what an institution may do with an **accepted** contribution after a contributing organisation's consent ends (keep, annotate, stop using). Tropos keeps the history and states the fact; it does not decide.

## 3. C7-06: metadata disclosure

| # | Channel | C.6 behaviour | C.7 behaviour | Test |
|---|---|---|---|---|
| 1 | Status | `no_consent`, `no_data`, `suppressed` and `withheld_revision` were distinct, revealing that consent was given or withdrawn, or that data changed | One status, `withheld` | `c7-metadata-disclosure` "all look the same" |
| 2 | Reasons | Named the rule, e.g. "the organisations differ … by fewer than 3" | One generic sentence; the cause goes to the audit trail only | Same test, plus the C.5 revision test |
| 3 | No-data versus suppressed cells in a withheld year | Showed which months one or two organisations were active | All 12 cells `suppressed` | "all look the same" |
| 4 | Excluded-records band | Returned even for withheld years; exact count when ≥ 5 | Band only, only for a released year, and only if it matches every earlier release | "excluded-records band" |
| 5 | Coverage (organisation count) | Released years only | Unchanged; bound by the organisation-set rule | C.6 tests |
| 6 | Linked indicators (sessions and MWh share session records) | MWh released with records = sessions − 2 after a change by one organisation (**reproduced**: the test fails when linked checks are disabled) | Linked releases constrain records, organisations and hidden months; one lock for both | "linked indicators" (API and pure) |
| 7 | Repeated previews | Each recorded in the ledger | Unchanged; frozen mode makes repeats identical | Adversarial #12 |
| 8 | Historical contributions | Stored payloads were in the ledger | Unchanged; pre-C.7 entries treated as frozen | Adversarial #15 |
| 9 | Organisation identifiers | Never present | Asserted again on released responses (no `ten_`, `usr_`, snapshot or internal fields) | "never carries organisation identifiers" |
| 10 | Zero months in a released year | `no_data` | Unchanged and documented: hiding them would not help, because hidden months are recoverable as total minus visible | Methodology §4 |

## 4. Mandatory restrictions (re-verified)

- `CROSS_PRODUCT_REPORTING` defaults to `off`, and production refuses `on` (`c5-cross-product` first test).
- `CONTRIBUTION_REVISIONS` defaults to `frozen`.
- Nothing is published, and no Transition dataset is created from a contribution (the C.5 test asserts no `transition_datasets` row).
- The application role cannot read consents, contributions or the ledger (RLS test).
