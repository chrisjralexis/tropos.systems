# Phase 6.5 progress: data integrity, pilot safety, maintainability and release hardening

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.5-pilot-safety`, from `adc7d21` (Phase 6.4 head; CI runs #202/#203 green) |
| **Draft PR** | to be opened against `feature/tropos-phase6.4-release-hardening` (stack: #1 … #15) |
| **Resuming** | start at the first checklist item not marked **Done**; every batch ends with a commit |

## Baseline (5 Dec 2026, verified)

| Item | State |
|---|---|
| Phase 6.4 head | `adc7d213219b9410afbba1bd97add2324e89fedc`; PR #15 open, draft, base `feature/tropos-phase6.3-handover` |
| Newer work | none on any branch; PRs #1–#15 open and in draft |
| CI | runs #202 (push) and #203 (PR) green on `adc7d21` |
| Tests at that commit (run in Phase 6.4 on the same code) | PostgreSQL 481/481 · browser 97/97 (CI mode) · PGlite 479 + 2 skipped |

## Prioritised checklist

| # | Pri | Item | Status |
|---|---|---|---|
| 1 | P0 | Operations: emissions per-period availability; no samples; no sample export; nullable plans; live export provenance | **Done** (batch 1) |
| 2 | P0 | Operations: session-wide expiry, late responses, actions paused while refreshing | **Done** (batch 1) |
| 3 | P0 | Energy: out-of-order loads, site/account switching, logout, metadata failure fail-safe | **Done** (batch 2) |
| 4 | P0 | Core: late/contradictory payment events — controlled resolution path | **Done** (batch 3) |
| 5 | P1 | Transition: system/utility completeness vs twelve months; empty periods | **Done** (batch 4) |
| 6 | P1 | Secret scanner reliability (child-process failures, merges, filenames, allowlist) | **Done** (batch 5) |
| 7 | P1 | Energy pilot: Conference site configuration, adapter contract, acceptance checklist | **Done** (batch 6) |
| 8 | P1 | Driver review (session, payment status, simulated labelling); native build commands | **Done** (batch 7) |
| 9 | P2 | Cross-ecosystem data flows doc; demo reset; release plan; docs; report | **Done** (batch 8; report in batch 9) |

## 1–2. Operations data integrity and session security: done

**Defects confirmed in the code (before any change) and fixed:**

| Defect | Evidence | Fix |
|---|---|---|
| All four emissions periods shared one availability key (`settle('emissions', …)`); when the selected period failed, `if (r)` skipped the mapping and the **design's sample rows and sample submissions** stayed on screen | `live.ts` (Phase 6.4 code) | Key per period (`emissions.m`, `.q3`, `.y`, `.b`); a failed period shows "could not be loaded — not zero", no rows, no sample submissions; export refused; "Generate report" retries; the load time is shown with each period that loaded |
| In live mode, **Export CSV on 17 connected screens fell back to the design export**, downloading sample figures as a file that looked like Tropos Core data (for example emissions, grid, overviews, schedule, depot, energy) | `OpsApp.tsx` `designCsv()` fallback | Live tables for 7 more screens from the values on screen; every other screen refuses to export in live mode; every live export ends with a provenance line (source, profile, organisation, account, load time) and a status line when not current |
| `(d.plans as any[]).map` crashed the platform console when `/v1/plans` failed | `live.ts` | Empty list plus `plansUnavailable`; the notice names "plans" |
| A 401 cleared only the failing role. With one cookie session for every role (staging/production), **other roles' protected data stayed in memory and was shown again on switching back**, and a held answer could still be applied | browser test against the old code: operator data reappeared | `afterLoadFailure` (model/live-state.ts): 401 = session-wide clear, every role `unauthorised`, `LatestOnly.invalidateAll()` so late answers are discarded; 403 stays role-scoped |
| Refunds, charger commands, tariff publishing and replies stayed enabled while an explicit reload was running | `OpsApp.tsx` mapped `refreshing` to `current` | Paused while refreshing as well as stale |

**Tests (executed):**
- unit `apps/operations/tests/live-state.test.ts` (+3): session-wide expiry, role-scoped 403, `invalidateAll`;
- browser `operations.spec.ts` (+4, "Phase 6.5"): failed emissions period; live export provenance and refusal; unavailable plans; session expiry with a held late answer. **Run against the old code: the emissions, export and expiry tests fail; on the new code all pass.**
- Operations browser suite: 34/34.

## 3. Energy asynchronous data integrity: done

**Defects confirmed and fixed** (`apps/energy/src`):

| Defect | Fix |
|---|---|
| `useLoad` applied every answer, so a slow answer for the previously selected site overwrote the site now selected | `load.ts`: `RequestGate` (latest request wins) |
| While a new site, period or account loaded, the **previous** data stayed on screen (`{ ...s, loading: true }`) | Data is keyed (token + site + period) and shown only for the current key |
| Device registration used the **loaded** site's id, so with the defect above a device could be registered on the previous site | Explicit guard: site mutations run only when the loaded site is the site in the address bar |
| Form drafts (selected device, dates) carried over to another site or account | Cleared on site or account change |
| `useJson` kept the previous path's list while loading the next | Cleared on path change |
| Report acknowledgements: no cancellation, so a late answer could set the previous site's report digest | `RequestGate`; failed acknowledgements are shown as unavailable, not as none |
| **A failed `/v1/meta` request made the app assume development sign-in** (`mode: 'dev'`, profile `demo`): in staging or production, demo accounts would have been offered | "Tropos Core cannot be reached" with Retry; demo accounts only when the API says `authMode: dev` |
| Any error from `/v1/me` (including a network error) signed the person out | Only 401/403 end the session |

**Tests (executed):**
- unit `apps/energy/tests/load.test.ts` (3; the Energy `npm test` now runs TypeScript tests too);
- browser `energy.spec.ts` (+3, "Phase 6.5"): late answer for the previous site; sign-out and sign-in as another account with a held load; metadata failure.
- **All three fail on the previous code and pass on the new code.** Energy browser suite: 19/19.

## 4. Late and contradictory payment events: done

**Confirmed gap.** Phase 6.4 held a capture reported after a payment was recorded failed or declined as `needs_review`. It alerted and wrote a discrepancy on the payment's (already resolved) case, but **there was no way to settle it**:
- a case could only be opened for `authorised` payments;
- resolving required `authorised`.

So money the provider may hold had no controlled path. Two further defects:
- that discrepancy entry was **attributed to a person** (whoever had opened or resolved the earlier case), although the webhook wrote it;
- the payer saw "failed" while the outcome was in dispute.

**Smallest coherent change: an exception case, reusing the reconciliation workflow.**

| Rule | How |
|---|---|
| Visible | `/v1/payments/unconfirmed` lists exceptions (`exception: late_capture_after_failure`, `recordedStatus`, the late event) |
| Customer status accurate | `/v1/payments/{id}/status` returns `under_review`, not `failed`, until settled |
| Opened by a person | An exception case may be opened for a failed or declined payment with an unresolved late capture (a needs_review capture after its last resolved case) |
| Independently verified | The late webhook alone cannot settle it: evidence must be a settlement report or a portal record |
| "Not found" is not enough | A signed capture exists, so only the provider's explicit decline (or capture) decides. Conflicting evidence needs escalation (existing rule) |
| Separation of duties | Four eyes (existing): the resolver is not the evidence recorder |
| Applied once, no duplicate credit | Correction `failed/declined → captured` under the row lock, conditional on the status the case was opened for; wallet credit once (unique ledger backstop, migration 0021); a repeated webhook is a duplicate; no second case can be opened |
| Original record preserved | The earlier status stays in the audit trail (`payment.failed`, `payment.contradiction`) and the correction is audited separately (`payment.correction.late_capture`, from/to, evidence id). The case history is append-only |
| Attribution | Migration **0035**: `payment_recon_events.actor_system`; exactly one of person or system per event. Webhook entries are `webhook:<provider>:<event id>`; the API shows `actor: "system: …"` |

**Provider-specific assumptions (documented, not verified against a real provider):**
- a signed webhook is authentic but may be replayed late or emitted in error, so it is evidence of a claim, not proof of settlement;
- a "not found" lookup may reflect settlement lag, so it settles an unknown outcome only in the ordinary case and never a reported capture.

Each real provider must be checked against these assumptions before go-live (docs/06).

**Migration 0035.**
- **Why:** honest attribution.
- **Upgrade:** additive. Existing rows already satisfy the constraint. Tested on PGlite and PostgreSQL 16.
- **Application rollback:** safe (older code always writes a person).
- **Migration rollback:** not supported once system rows exist; restore from backup.

**Tests:** `recon-cases.test.ts` (+4), written first and failing before the change:
- the exception is listed, the payer sees "under review", and a case can be opened;
- the webhook alone is refused, four eyes holds, and the credit is applied once (repeat webhook, second case and second credit all refused);
- "not found" is refused and an explicit decline closes the exception;
- system attribution.

Results: PGlite and PostgreSQL 16 (recon, payments, accounting, schemas): 28/28.

**Not changed:** the Driver shows a session's payment status from the session record; `under_review` is not yet shown there (recorded as debt).

## 5. Transition reporting completeness: done

**Confirmed.** A year with twelve published monthly generation datasets got the basis `derived_12_months`, labelled "Complete year (twelve monthly datasets)", and could become the default "latest complete year", **even if one electricity system or utility had not reported in some months**. The national indicators for that year were already unavailable (no partial sums: `derivePeriod` refuses incomplete series), so no figure was wrong. The label and the default were.

**Fix.**
- `twelveMonthCoverage` (shared): every month must declare every generation technology for every system (a value, a confirmed zero, or "not applicable").
- Otherwise the year is `months_incomplete`. The notes name each month and system. It is never a complete year, and never the default.
- Labelled in the Transition app and documented in docs/72.

**Already correct and re-checked:**
- an empty period is "No published data for <year>";
- no complete month gives "No month of <year> has complete coverage…" (Phase 6.3);
- year to date stops at the last complete month;
- `annual_other` (Phase 6.4).

**Tests (executed):**
- shared `transition.test.ts` (+3): complete; one utility missing one month; a system that never reported; an undeclared technology;
- core `transition-completeness.test.ts`: the seeded 2025 months are complete for the real systems, and a system with no data makes the year `months_incomplete`.

## 6. Secret scanner reliability: done

**Defects confirmed and fixed** (`scripts/check-secrets.mjs`):

| Defect | Effect before | Fix |
|---|---|---|
| History mode ignored git's exit status and stderr | A failed `git log` (not a repository, broken clone) produced "0 commits, 0 findings" and **exit 0** | Exit status and stderr checked; failure or zero commits is exit 2, "not a clean result" |
| Merge commits had no diff (`git log -p` default) | Content added while resolving a merge was **never scanned** | `--diff-merges=first-parent` |
| Paths were quoted by git (`core.quotepath`) | Files with spaces or non-ASCII names were **silently skipped**: in history the path was not recognised; in the normal scan `statSync` failed and the file was treated as deleted | `ls-files -z`; `core.quotepath=false`; C-quoted diff paths decoded; a missing file is reported as skipped, never silently ignored |
| Allowlist not validated | A broad (`**`) or stale entry would silently exempt future files | Entries must name one file (wildcard only in the file name), have a reason, and match a tracked file |

**Tests** (`scripts/tests/check-secrets.test.mjs`, +4; all four failed on the previous scanner):
- an unusual file name (normal and history);
- a merge-resolution secret;
- git failure;
- a broad or stale allowlist.

Values are never printed.

**Real repository (executed):**
- normal scan: 616 files clean;
- history scan: 140 commits on all refs, 12 of 12 accepted findings matched, **no new finding**;
- no credential found.

**Established tools.** GitHub secret scanning and push protection are free for public repositories, but they are owner settings (checklist in docs/security/history-scan.md). A gitleaks CI step would add a third-party action to the supply chain; it is recommended for REAP's decision rather than added here.

## 7. Energy pilot readiness: done

- **Facility specification:** `REAP_CONFERENCE_PILOT` (shared):
  - Conference, St Andrew; 200 kW AC / 223.2 kWp DC; 4 × SUN2000-50KTL-M3; SmartLogger3000A; 400/230 V, three-phase, 50 Hz; America/Grenada; XCD;
  - planned, **not commissioned, not connected**.
  - The fixture record is renamed to include Conference and is tested against the specification: capacity, 4 × 50 kW = 200 kW, DC/AC 1.116, placeholder serials, no telemetry.
- **Connector contract** (`connectors-contract.test.ts`, 9 tests), applied to every read-only connector:
  - no write or command method;
  - no "verified_live" claim;
  - credential never echoed in errors;
  - malformed data rejected, never read as zero;
  - zero and missing kept distinct.

  The existing connectors already conform; the contract binds future manufacturers.
- **KPI defects fixed** (shared `computePerformance`), tests written first and failing:
  - `plant_availability` divided by *reported* daylight intervals, so half a day of data showed 100 %. It now needs ≥95 % daylight coverage.
  - `inverter_availability` came from fault alarms alone, so inverters with **no telemetry** showed 100 %. It is now unavailable without daylight telemetry.
  - Specific yield, PR (needs measured irradiance for every interval), expected generation and losses (estimated) were re-checked; they were already guarded.
- **Pilot pathway and acceptance checklist:** [docs/74](74-energy-pilot-acceptance.md).
  - Eight steps, each marked implemented/tested, procedure, or not tested live.
  - Checklist rows across all twelve areas in the brief, each with an owner and the evidence required.

## 8. Driver reliability: done

**Reviewed and already sound:**
- tokens in SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`; memory only on web);
- sign-out clears account data and the offline site copy;
- duplicate-tap guards on start, stop and top-up;
- session recovery after reload;
- QR fallback;
- SANDBOX labelling of simulated payments.

**Defects confirmed and fixed:**

| Defect | Fix |
|---|---|
| When the API answered 401 and the refresh token was rejected, the app stayed "signed in": wallet, sessions and vehicles stayed on screen with only an error message | `onSessionExpired` (data/live.ts): a rejected refresh clears every account datum and the offline site copy and returns to sign-in |
| The session holder (api-client) **deleted the stored session on any refresh error, including no network**, so an offline driver was effectively signed out by a dropped connection | Only a rejected refresh clears the session; a network failure or timeout (status 0) keeps it and is rethrown |

**Tests (executed):**
- api-client `auth.test.ts` (+1: network failure keeps the session; a rejection clears it);
- driver `session-expiry.test.ts` (rejected refresh signals expiry; a network failure does not);
- Driver unit 46/46; Driver browser suites 38/38.

**Remaining:** a session's payment status in the Driver comes from the session record, so `under_review` (batch 3) is shown only by the payment status endpoint (debt).

**Native builds:**
- not possible in this environment (no Xcode, Android SDK or EAS credentials);
- `npm run verify:native` (configuration generation) ran in Phase 6.4;
- the commands, prerequisites and acceptance criteria for a developer are in docs/70;
- **no native validation is claimed.**

## 9. P2: documentation, demonstration and release preparation: done

- **Cross-product data flows** (handbook §2.9), verified in code:
  - Energy → Operations (same organisation) exists;
  - Driver → Operations (the operator's own sites) exists;
  - Operations national and emissions reports are aggregated (`reports.aggregate`, small groups suppressed);
  - **Energy → Transition and Operations → Transition do not exist**: Transition uses only agency-submitted datasets;
  - rules for any future flow.
- **Demo reset:** the database is in memory, so restarting `npm run demo` reseeds it (handbook §4.2). Demo identities exist only under `authMode: dev`.
- **Transition methodology for institutional review** (docs/72): indicator table (numerators, denominators, boundaries), what the indicators are not, completeness rules, and eight decisions for institutions (M-1 to M-8).
- **Release plan** (docs/66 §9): PR sequence, owner settings, review, consolidation, tag, staging, migrations, restore drill, rollback rehearsal, security assessment, integration validation, pilot acceptance.
- **Registers:**
  - docs/63, 64 (R-68 to R-77) and 65;
  - handbook 11 (debt) and 13 (D-14, D-15);
  - runbook docs/58 §8 (exception cases);
  - README (migrations 0001–0035).

**Reviewed but not changed in this phase (recorded honestly):**
- **Operations polish** (brief §3D): navigation and Back, refresh, phone and tablet layouts, and keyboard checks are covered by the existing Phase 6.3/6.4 browser tests, which pass. No further targeted defects were found in the time available. Filters, pagination and modal cancellation were not re-audited screen by screen.
- **Large-file refactoring** (brief §10): Phase 6.5 added reusable, tested modules instead of splitting files:
  - `apps/energy/src/load.ts` (keyed latest-wins loader, also used by the report card);
  - `afterLoadFailure` and `LatestOnly.invalidateAll` (Operations);
  - `twelveMonthCoverage` (shared);
  - `refreshOrExpire` (Driver).

  `OpsApp.tsx`, `AppState.tsx` and `transition.ts` remain large (handbook §11.1).

## Verification on the final code (executed)

| Check | Result |
|---|---|
| PostgreSQL 16 full API suite (RLS) | 498/498 |
| Browser, CI mode | 104/104, none flaky |
| `npm run check` (PGlite) | 496 + 2 skipped; shared 60; scripts 10 |
| Upgrade 0034 → 0035 with existing rows | Pass; constraint enforced |
| Backup drill; profile and staging smokes; native config; history scan | Pass; 144 commits, no new finding |
| Docker build and container smoke | CI only |

**Phase 6.5 is complete.** The resume point for the next phase is the completion report, §19.
