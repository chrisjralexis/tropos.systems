# Phase C.6 checkpoint (living document)

**Branch:** `feature/tropos-c6-correctness`, from `7678b33` (the C.5 tip, PR #22, CI run 47740282770 green). I checked the baseline: there were no intervening commits on the C.5 branch or on `main`.
**Started:** 7 December 2026.

| # | Microphase | State | Evidence |
|---|---|---|---|
| C.6.0 | Cross-product reporting remediation (defects A, B, C; consent; concurrency) | **done** | Below |
| C.6.1 | Operations workflows in the browser | **done** | Below |
| C.6.2 | Transition institutional onboarding and invitations | **done** | Below |
| C.6.3 | Cross-product reporting interfaces | **done** (Operations and Transition; Energy-only customers: see limits) | Below |
| C.6.4 | Commercial pilot readiness | **done** | Below |
| C.6.5 | UI/UX polish and comprehensive QA | **done** | `phase-c6-report.md` §4 |
| Docs | Handover, current status, demo guide, report, PR | **done** | `00-current-status.md`, `phase-c6-report.md` |

## C.6.0 evidence

**Reproduced on the C.5 code** (`test/c6-reporting-defects.test.ts`, run before the fix):

| Defect | Result on the C.5 code |
|---|---|
| A | Failed. `{ value: 71.166, records: 8 }` was released for 4 distinct sites (8 site-months), against a 5-site threshold |
| B | Reproduced with 8 synthetic sessions moved to the restricted site `gog-parliament`. The C.5 query had no `access` filter, so they were counted |
| C | Failed. A separate monthly query returned the secondary-suppressed month (200 instead of 400). The annual total in the fixture is 420, matching the independent evidence |

**Fixes:**
- **A:** records are distinct keys over the whole cell (sites once per year).
- **B:** `s.access = 'public'` in the operations aggregation, and the indicator definitions and scope say "public".
- **C:**
  - fixed annual grid (monthly requests get 400);
  - an append-only release ledger, so every preview and submission is checked against earlier releases;
  - sticky suppression;
  - revision differencing rules;
  - complementary suppression until the hidden group is safe;
  - minimum organisations raised to 3, and a dominance rule of 75 % (demonstration defaults).

**Consent and concurrency:**
- Expiry (`expires_at`).
- Idempotent concurrent grants.
- Submission and revocation serialised (`FOR SHARE` / `FOR UPDATE`).
- An advisory lock per grid.
- Coverage no longer discloses how many other organisations hold data; the excluded-record count is banded.

A further bug in my own fix was found and corrected before commit: charging energy (MWh) counted the whole year as one record. A regression test checks it against an independent MWh sum.

**Tests:**

| Suite | PGlite | PostgreSQL |
|---|---|---|
| `c6-reporting-defects` | 3 | 3 |
| `disclosure` (pure) | 6 | — |
| `c5-cross-product` (revised) | 13 | 13 |
| `c6-consent-concurrency` | 4 + 3 skipped | 7, including the races |

`npm run check`: Core 645 passed, 5 skipped.

**Migration:** `0047_contribution_disclosure.sql`.

## C.6.1 evidence

**Support:**
- Case panel under the inbox: assign, reassign and unassign from a narrowly scoped staff list (`GET /v1/support/cases/{id}/assignees`, which returns names and ids of the case organisation's support staff only).
- History, with staff ids shown as names.
- Resolve and reopen.
- Stale updates: `expectedAssigneeUserId` and `expectedState` give a 409, the assignment update is conditional on the assignee it read, and the screen reloads and says so.
- A resolved case takes no reply until it is reopened.
- The inbox Owner column shows the real assignee.

**Failed jobs:** a System health panel for platform administrators only. It shows attempts, the limit and the redacted error, with a confirm step before a retry. Operators have no screen, and the API returns 403.

**Maintenance:**
- `GET /v1/chargers/alarms` (RLS and site scope).
- A Chargers → Charger maintenance panel: alarm → work order → technician (notified) → schedule → start → close with findings (alarm cleared) → cancel with confirmation.

**Charging interruption:**
- Operations shows "CHARGER LOST · AWAITING READING" (tone: bad) instead of "IN PROGRESS". `sessionCounts` counts interrupted sessions separately.
- The Driver message states that no estimate is ever billed and that stopping from the app is not possible meanwhile (text only; no visual change).
- Whether a resumed transaction returns to "charging" is a policy decision (DEC-C5-02); it is not implemented.

**Tests:**

| Suite | Result |
|---|---|
| Core API (`c5-journeys`: assignee list, stale assign and reply, resolved reply, charger alarms, notification) | Pass |
| Operations unit tests | 45 |
| e2e `c6-operations.spec.ts` | 3 |
| e2e `operations.spec.ts` and the QA sweep | 48, no regressions |
| `npm run check` | Core 647 passed, 5 skipped |

## C.6.2 evidence

**What was built:**
- Migration `0048_transition_invitations.sql`: hashed single-use tokens, one pending invitation per person, jurisdiction and role, and no app-role grant.
- Routes: create (with `dryRun`), list and revoke (platform administrators only), plus public acceptance by token.

**Rules enforced:**
- Acceptance locks the row and re-checks expiry and revocation.
- In OIDC deployments, the invited e-mail must be verified.
- A platform administrator cannot accept, and nobody can invite themselves.
- The agency must belong to the jurisdiction.
- Sandbox addresses only in dev.
- Separation of duties is checked at invitation and again at acceptance (0044 trigger).
- Acceptance creates a Transition-only account, with no commercial membership.

**UI:**
- Onboarding → **Invite a person**, the invitation list, and revoke with confirmation.
- An acceptance screen at `/?invite=<token>`.

**Tests:**

| Suite | Result |
|---|---|
| `c6-transition-invitations.test.ts` | 5 tests on PGlite and PostgreSQL: authority, concurrent single use, expiry, revocation, separation of duties at both points, isolation, application role denied |
| e2e `transition.spec.ts` C.6.2 | Invite, accept in a fresh browser, one jurisdiction only, link refused on reuse, list shows accepted |
| Transition e2e overall | 20 passed |

## C.6.3 evidence (started only after C.6.0 passed)

**Operations → Users & access → "Reporting to institutions"** (organisation administrators only):
- Purpose and scope, per-indicator Share and Stop sharing (with confirmation), and an optional end date.
- "Your figures": a new endpoint, `GET /v1/ecosystem/own-preview`, shows the organisation's own monthly figures only. It is never shown to institutions and is not written to the ledger.
- "Where your data was used", with states.

**Transition → "Commercial contributions"** (contributors, reviewers and publishers; never viewers; shown only where the feature is on, via `contributionsEnabled` in `/v1/transition/me`):
- Explanation; a preview by indicator and year, with released and withheld months, reasons, definition, scope, quality, disclosure policy and provenance; submit.
- A queue and detail view with history; review, accept and return (with a reason) by role.
- Labelled throughout as **not official statistics, never published by Tropos**, with a synthetic flag.

**Feature status:** still disabled by default. Only the e2e API (test profile) runs with it on.

**Limits:**
- Energy-only customers (no Operations organisation administrator in the fixtures) can use the same API, but the Energy app has no consent screen yet.
- The organisation's "submission" is its consent; the institution prepares and submits the aggregate (design decision, docs/75).

**Tests:**
- API: own-preview (scoping, 403 for others, 400 for months, no ledger rows).
- e2e `c6-reporting.spec.ts` (2 tests): sharing in Operations; preview, submit, review and accept in Transition by three people; "used in" shown to the organisation; axe finds no serious or critical issues on either screen; unauthorised people get no screens and API refusals.
- QA sweep: 186 visits, 0 findings. Transition e2e: 20 passed.

## C.6.4 evidence

- **`c6-pilot-pathways.test.ts`** (3 tests, enforce mode). Each pathway runs:

  organisation → entitlement → administrator accepted → worker invited → privilege limits → first assets → dashboard → first workflow → integration availability.

  | Pathway | First workflow tested |
  |---|---|
  | EV fleet operator | CSV import, readiness, assignment visible to the driver |
  | Charging network operator | Site created as *planned*; a site beyond the licence is refused with a licence message; other organisations refused |
  | Renewable installer or asset manager | Energy site registered, overview opened, commissioning work order raised; connectors off and read-only |

  Government and regional pathways are covered by the C.5.2 and C.6.2 suites.
- **Operations → Users & access → "Getting started"** (organisation administrators): a checklist built from `/v1/subscription` usage and entitlement, plus an integration availability list from `/v1/integrations/register`. It states that prices and terms are held in the REAP agreement. Covered by an e2e test.
- **`docs/76-pilot-pathways.md`:** the five pathways, common steps with evidence, decision points (none decided) and the pilot administrator checklist.
