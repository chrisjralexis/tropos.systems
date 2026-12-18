# Phase 6.4 progress: reliability, maintainability, public-repository hardening and release-candidate preparation

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.4-release-hardening`, from `79629ad` (verified Phase 6.3 head; CI run #183 green) |
| **Draft PR** | to be opened against `feature/tropos-phase6.3-handover` |
| **Resuming** | start from the first workstream below that is not **Done**; each ends with a commit |

## Verified baseline (5 Dec 2026)

| Item | State |
|---|---|
| Branch head | `feature/tropos-phase6.3-handover` = `79629ade6728eede886af45f241c987c29e3f256`; no newer work on any branch |
| Pull requests | #1–#14 open, in draft, in a linear stack; 124 commits ahead of `main` |
| History | 126 commits reachable from all refs. One branch, `tropos-operations-handoff` (original Operations handoff), is outside the stack and was included in the history scan |
| Tests and schema | 470 PostgreSQL API tests, 92 browser tests, 88 tables, 220 API operations (Phase 6.3 report) |

## Workstreams (in priority order)

| # | Workstream | Status | Checkpoint |
|---|---|---|---|
| A | Public repository security and IP | **Done** | WS-A commit |
| B | Operations data reliability | **Done** | WS-B commit |
| I | Flaky Driver finalisation test, regression stability | **Done** | WS-I commit |
| C | Financial integrity | **Done** | WS-C commit |
| D | Caribbean time zones | **Done** | WS-D commit |
| E | Maintainability | **Done** | WS-E commit |
| F | Transition reporting integrity | **Done** | WS-F commit |
| G | API contracts and documentation checks | **Done** | WS-G commit |
| H | Experience Centre and browser review | **Done** | WS-H commit |
| J | Release documentation, verification suite, report, PR | **Done** | final commit |

## A. Public repository security and IP: done

**Scanner** (`scripts/check-secrets.mjs`, rewritten):
- **Coverage:** every tracked text file, including design references (previously skipped). It runs credential rules (private keys, AWS, Google, Stripe, GitHub, Slack, npm, Expo, JWT, database URLs, secret assignments) and personal-data rules (e-mail addresses on real domains, Caribbean telephone numbers on real exchanges).
- **Skips:** each skipped file is reported with its reason (binaries, the generated lockfile, the vendored Leaflet bundle; `--verbose` lists them). Files over 5 MB are reported, not silently ignored.
- **No values in output:** findings are printed as path:line, rule and a fingerprint, so public CI logs cannot leak them.
- **Narrow, documented exceptions:** `docs/security/scan-allowlist.json` names one path and one rule each; there are 3 fixtures.
- **History mode:** `npm run check:secrets:history` scans every line added in every commit reachable from any ref. Accepted historical findings are listed by fingerprint only. Procedure: `docs/security/history-scan.md`.
- **Tests:** `scripts/tests/check-secrets.test.mjs` plants a credential and contact details in a throwaway repository, checks that they fail the scan and are never printed, and checks that reserved domains pass. It runs in `npm run check` and in CI.

**Findings:**
- **Credentials:** no real credential anywhere in the 126 commits. The only credential-shaped string is a fabricated test token.
- **Personal data:**
  - two telephone numbers on real exchanges in the design prototypes are replaced with fictitious ones;
  - the invented contacts on real domains were replaced in Phase 6.3;
  - both remain in history, and a rewrite needs REAP approval (D-11).
- **Details:** given to the owner privately, not in this repository.

**CI hardening** (`.github/workflows/ci.yml`):
- every third-party action is pinned to a full commit SHA (the same code as the `v4` tags);
- `persist-credentials: false` on every checkout;
- the existing read-only token and the absence of secrets are documented, so pull requests from forks have nothing to steal;
- the scanner tests run in CI.

**Settings:**
- This session cannot read branch protection, secret scanning, code scanning or Actions settings (403).
- Dependabot alerts were confirmed **disabled**, and no rulesets exist.
- An owner checklist is in `docs/security/history-scan.md`.

**Policy and IP:**
- `SECURITY.md` asks for private reporting through GitHub's private vulnerability reporting. REAP must enable it; no e-mail address is invented.
- The README states that the repository is public but **not open source** (`UNLICENSED`); the wording is for REAP to confirm, and no licence was added.
- Licence inventory: 529 production packages, none flagged; 8 declare no licence in their metadata (check before distribution).

## B. Operations data reliability: done

**Defects confirmed in the code and fixed:**

1. **`settle()` turned failed requests into empty lists.** A failed payments, support-case, dispute, tariff or invitation request read as "none" or zero.
   - Now `track()` (`model/datasets.ts`) records availability per dataset and leaves failures `null`.
   - The data notice names what is missing.
   - Revenue, refunds and the failed-payment count show "—" when their inputs are unavailable.
2. **A failed refresh kept the role "live".**
   - The status is now `stale`, shown with the last-updated time, and money, charger and price actions are paused.
   - A 401 or 403 sets `unauthorised` and clears the role's data ("Your access has ended").
3. **Design samples leaked into live mode whenever a list was empty or unavailable.** The guards had no `else`, so the design's sample data stayed on screen. Affected: disputes, support inbox, tariffs, audit log, energy flow, fleet schedule, depots, data-access matrix, driver privacy notice and grid report. Each now clears the samples (`blank()`) and explains why.
4. **Hard-coded identifiers in connected paths.**
   - The tariff screen used a fixed operator (`ten_reap`) and site (`reap-grand-anse`); it now uses the organisation in scope and the person's choice.
   - The Energy view loaded a fixed demonstration site (`esite_coral_resort`) and showed a fixed site name; it now loads the organisation's own energy sites, with a selector.

**Tests:**
- unit: `tests/datasets.test.ts` (5), `tests/live-state.test.ts` (3, including stale, unauthorised and failure states);
- browser (`operations.spec.ts`, Phase 6.4): partial outage, expired access, slow response, Energy site;
- the existing tariff test now picks its site explicitly;
- Operations suite: 29/29.

## I. Flaky Driver finalisation test: done

**Root cause.** Several tests intercept the Driver's session polling and, inside the handler, fetch the real response (`route.fetch()` then `res.json()`).
- The app keeps polling. The `afterEach` hook ended open sessions, and Playwright then closed the page, while such a handler could still be waiting.
- That handler then threw "response has been disposed". Whether it happened depended on poll timing, so it showed up in CI and not locally.

**Fix: teardown order, not timing.** Every affected spec removes its interceptors first, ignoring handlers still in flight (`page.unrouteAll({ behavior: 'ignoreErrors' })`), before ending sessions. This covers `driver-charging`, `driver-discovery` and `transition`. No waits or sleeps were added.

**Flaky tests now fail CI.** CI keeps one retry so that flakiness is detected, and `failOnFlakyTests` fails the run when a test passes only on retry (`playwright.config.ts`).

**Evidence.**
- The finalisation test passed 30/30 single-worker before the change; the race did not reproduce locally.
- After the change: the finalisation and unpaid-completion tests passed 30/30 repeated runs, and the three affected specs passed 29/29.
- A 4-worker repeat run produced unrelated failures from parallel sessions on one shared synthetic account. The suite runs with one worker by design (`workers: 1`).

## C. Financial integrity: done

The reconciliation and webhook paths were reviewed against every scenario in the brief:

| Scenario | Result |
|---|---|
| Incorrect provider reference | Discrepancy; blocks resolution (6.3) |
| Conflicting evidence | Blocks resolution until escalation (6.3) |
| Currency or amount mismatch | Discrepancy (6.2); webhooks hold `amount_mismatch` |
| Duplicate provider events | Webhooks de-duplicated by event id; a different event for an already-applied capture changes nothing |
| **Delayed callback after a decision** | **Defect, fixed (below)** |
| Ambiguous capture or refund outcome | Unknown outcomes stay `authorised` and go to reconciliation; refund failures are alerted; nothing is retried automatically |
| Concurrent decisions | Case and payment rows are locked; **new test:** two permitted people racing, exactly one applies (PostgreSQL, real concurrency) |
| State changes between investigation and approval | **New test:** a capture that arrives after the evidence makes the later "not captured" approval fail with 409, so nothing is overwritten |

**Defect fixed.** A signed `payment.captured` arriving for a payment Tropos had recorded as failed or declined was ignored as `already_applied`. This happens, for example, after a case resolved "not captured", and it is the direction in which the provider may hold the customer's money. Now:
- the payment is **not** applied automatically;
- the event returns `needs_review` and raises an alert;
- it is audited, and recorded as a discrepancy on the payment's reconciliation case.

The earlier test that asserted `already_applied` for this case now asserts `needs_review`. It still asserts that nothing is credited.

**P-1 and R-49: least-privilege reconciliation.** Implemented and tested, but **granted to nobody**:
- a new permission `payments.reconcile` and role `finance_reconciler`, which holds only that permission;
- reconciliation cases and the daily reconciliation now require `payments.reconcile` (charge operators keep it);
- refunds still require `payments.refund`.

The test grants the role on `ten_public` to two synthetic people. They reconcile a wallet top-up with second-person approval, and they cannot:
- refund, read sessions, users or vehicles;
- reach another organisation's payments.

The seed grants it to no one. Who holds it is REAP's decision (D-5). The matrix is regenerated in docs/57.

Real payment processing stays disabled (sandbox provider only).

## D. Caribbean time zones: done

**Model.** Each organisation has a zone (`tenants.timezone`, default America/Grenada) and each territory has one (`territories.timezone`). Shared helpers: `localDate`, `localMonthOf`, `localPeriod` in `packages/shared/src/domain/periods.ts`. Every Caribbean zone Tropos covers is behind UTC (UTC−4 or UTC−5), so the UTC date is ahead of the local date in the evening: from 20:00 in Grenada and from 19:00 in Jamaica.

**Fixed (regression tests written first, failing, then passing):**

| Where | Defect | Now |
|---|---|---|
| Receipt numbers (`services/payments.ts`, `allocateReceipt`) | A payment at 23:30 on 31 December in Grenada was numbered in the next year's sequence | The organisation's local year. Test: `core-api/test/timezones.test.ts`, Grenada and a UTC−5 organisation, both sides of midnight |
| Operations "today", month to date, quarter, year (`live.ts`) | Computed in UTC, so after 20:00 local the month-to-date reports started a day or a month early | `model/periods.ts` (`consolePeriods`), display zone. Tests: `apps/operations/tests/periods.test.ts`, at midnight, month end (31 March), year end and in February of a leap year |
| Operations session day keys (`model/sessions.ts`, fleet bars) | A session ending at 22:00 local counted for the next day | Local day (`localDayOf`, `lastLocalDays`) |
| Transition coverage deadlines and "overdue" (`modules/transition.ts`) | An item due today showed as overdue from 20:00 local | The jurisdiction's own date (`jurisdictionToday`, `territories.timezone`). Test in `timezones.test.ts` |

Run on PGlite and on PostgreSQL 16: `timezones`, `payments` and `recon-cases` (19 tests) pass on both.

**Remaining UTC dates, reviewed and recorded, not changed:**
- **Daily provider reconciliation** (`services/handlers.ts`) reconciles "yesterday" in UTC. The right day is the provider's settlement day, which depends on the provider contract. *Decision for REAP (with the provider).*
- **Subscription dates** (`modules/saas.ts`): start, end and trial dates in UTC. Errors are at most one day, near midnight. *Decision for REAP: the billing zone for subscriptions.*
- **Transition decision dates** ("cannot be in the future") use the UTC date. Because Caribbean zones are behind UTC, a local date is never rejected wrongly.
- **Energy and maintenance date defaults** (`modules/assets.ts`, `maintenance.ts`, `energy.ts`; `apps/energy`): default "from" dates and due dates. Errors are at most one day, in the evening. Recorded as debt (technical-debt register).
- **File names and "printed on" dates**: cosmetic.

**Decisions for REAP (not invented here):**
- **P-2:** whether the Operations display zone follows each organisation's zone (today: Grenada for every organisation; the code takes the zone as a parameter).
- Whether any territory needs a fiscal year or VAT period that is not the calendar year. Nothing is assumed.
- The provider settlement day and the subscription billing zone (above).

## E. Maintainability: done

**Two Operations views refactored, tests first:** Refunds & disputes and the Support inbox.
- `apps/operations/src/model/cases.ts` (new): a typed `SupportCase` and pure functions for references, ages, SLA, KPI counts, refund amounts, the decision request body, evidence text and the support inbox filter.
- `tests/cases.test.ts` (5 tests) was written against the existing behaviour in `live.ts`, then `live.ts` was changed to call the model.
- **Behaviour unchanged:** the Operations browser suite passes 29/29 against a fresh build, including the dispute refund/decline and support reply workflows.
- `any` in `live.ts`: 87 → 84 (cases are now typed). The remaining `any` are the template's untyped design values and Core responses without generated types; typed responses come with the OpenAPI schemas (G) and are recorded as debt.

Also new in D: `model/periods.ts` (tested), which replaced inline date arithmetic in `live.ts` and `model/sessions.ts`.

## F. Transition reporting integrity: done

Every scenario in the brief was checked against the code and an existing or new test:

| Scenario | Evidence (test) | Result |
|---|---|---|
| Incomplete monthly datasets | `core-api/test/transition.test.ts` "monthly points: gaps…, an incomplete month is unavailable nationally" | Holds |
| Missing generation data | `shared/test/transition.test.ts` case 1 (solar present, fossil missing → unavailable, never 100 %) | Holds |
| Partial technology coverage | shared case 2 (distributed PV partial → no share); case 5 (technology rows under the reported total → partial) | Holds |
| Annual capacity beside partial-year generation | `transition-year-basis.test.ts` (nine months + annual capacity = year to date) | Holds |
| **Annual capacity only, no generation** | `transition-year-basis.test.ts` (updated) | **Defect, fixed (below)** |
| Zero generation versus missing | shared "confirmed zero and not applicable are distinguished"; case 4; upload refuses zero-filled gaps; monthly CSV leaves gaps empty | Holds |
| Unavailable reporting periods | governance "overdue… coverage gaps… unavailable indicators"; year to date stops at the last complete month and names the later ones | Holds |
| Revised and superseded datasets | "a revision supersedes the earlier release, which stays readable"; release history re-checks every hash | Holds |
| Methodology comparability | "a release issued with another method version keeps its stored outputs and says so"; regional comparison states method versions | Holds |
| Institutional publication permissions | separation of duties; the reviewer cannot also approve; contributors only for their own agency | Holds |
| Regional sharing and opt-in | "includes only published data of countries that opted in"; "a country's publisher decides its own sharing" | Holds |
| Energy-sector vs economy-wide NDC | "economy-wide targets stay apart"; "NDC progress never infers economy-wide achievement" | Holds |

**Defect fixed.**
- **Before:** a year whose only published data was an annual dataset of another kind (for example year-end capacity), with no generation at all, had the basis `annual_dataset`. The app labelled it "Complete year (annual dataset)", and the data-quality and report defaults counted it as the latest complete year.
- **Now:** its basis is `annual_other`. The label reads "Annual data other than generation (no generation published: not a complete year)", a note says so, and it is never the default complete year. Generation-based indicators were already unavailable for such a year; only the label and the default were misleading.
- Documented in docs/72.

No official statistics or endorsements were added. Synthetic datasets stay labelled and excluded when `REPORTS_INCLUDE_SYNTHETIC=off`.

## G. API contracts and documentation: done

**OpenAPI schemas** (`docs/api/openapi.yaml`, components): `Session`, `SessionState`, `PriceBreakdown`, `StartSessionRequest`, `Wallet`, `LedgerEntry`, `CheckoutRequest`, `Checkout`, `PaymentStatus`, `WebhookOutcome`, `WebhookReceipt`, `RefundRequest`, `Refund`, `ReconCase`, `ReconCaseDetail`, `ReconEvidenceRequest`, `ReconResolveRequest`, `ReconResolution`, `IdempotencyKey`, and a shared `Error` response.
- They are attached to: session start, read and stop; wallet; hosted checkout; payment status; the provider webhook; refunds; and the reconciliation-case list, detail, evidence and resolve operations.
- Each operation states authentication, permission, idempotency, error responses and what an ambiguous outcome looks like.
- **Tested against real responses:** `core-api/test/openapi-schemas.test.ts` drives one session through an ambiguous capture, the reconciliation case, a refund, a wallet top-up and a signed webhook, and validates every response. It also checks that every `$ref` resolves, and that the validator rejects wrong shapes.
- **Corrected while writing:** refund states are those in the database (`requested`, `approved`, `declined`, `processed`); the outbox retries a provider error up to 5 times before marking it failed. The schema says so, and does not claim "never retried".

**Documentation checks** (`scripts/check-docs.mjs`, in `npm run check` and CI):

| Check | Status |
|---|---|
| Relative links | Existing (6.3) |
| Internal anchors | **New.** GitHub slug rules. It found two broken anchors (docs/02, docs/07), now fixed |
| Mermaid | **New, structural:** diagram type, balanced brackets and quotes, subgraph/end pairs. Not a render: no renderer is installed; GitHub renders them |
| Root README `npm run` commands | **New.** They were skipped before because of a path-matching error |
| Generated reference drift | Existing (docs/57, schema, API and client maps) |
| Route ↔ OpenAPI path consistency | Existing contract test; now also schema ↔ response conformance for the money paths |

Regression tests: `scripts/tests/check-docs.test.mjs`.

**Clean clone.** A fresh clone of the pushed branch was installed with `npm ci` and checked with `npm run check`. The result is in the completion report.

## H. Experience Centre and browser review: done

- **Defect fixed:** on a Replit preview, the Experience Centre sent Transition links to port 5176, which `.replit` exposes as 3004. New test: `scripts/tests/replit-ports.test.mjs` keeps `start.js`, `.replit` and the handbook table in step.
- **Added:** Platform administration card links to Tropos Core system health (admin screen), readiness (`/readyz`) and environment (`/v1/meta`).
- **New browser test:** "the Experience Centre reaches all five products; refresh keeps the screen; it works at phone width". It checks:
  - links and ports for every product;
  - Core readiness and metadata answer, and simulation is declared;
  - the System health screen survives a reload;
  - all five cards are visible at 390 px with no sideways scroll.
- **Handbook §4.8a:** reviewing the ecosystem without a developer (local and private Replit), what to check, and how to share privately. It says plainly that `localhost` works only on the computer running the demo.

## J. Release documents and verification: done

- docs/63, 64, 65 and 66; handbook §6.6, 11 and 13; runbook docs/58 §7.
- Verification suite results: [phase6.4-completion-report.md](phase6.4-completion-report.md) §6.
- Phase 6.4 is complete. The next tasks are listed in the report, §16.
