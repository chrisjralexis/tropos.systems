# Phase C.2 — Operations functional QA

## Decision

**Private synthetic QA only. Not approved for commercial operation or publication.**
Five compatible Operations defects were corrected. Four Core/API expectations remain
unmet, fleet onboarding is incomplete, and trial-expiry policy needs an owner decision.
See [the defect register and Claude Code handoff](phase-c2-defects.md).

This assessment distinguishes an exercised function from a passing acceptance criterion.
Opening every screen does not establish correctness of every value or control.

## Environment and access

- Branch: `feature/tropos-replit-experience-qa`; no main edits, merge, push or deployment.
- Cleanup checkpoint: `ea12d6fa06fd92333216126e5e9a94bd13cac701`.
  It removed only test port 5175's external mapping. The final implementation
  checkpoint is the Git HEAD accompanying this report, not the cleanup checkpoint.
- The owner confirmed **Private preview enabled** and user-wide **Forward Opened
  Ports Automatically → Never**. Neither selected editor setting is directly
  inspectable by the agent; no claim of independently reading either toggle.
- Independently clearing all cookies in a disposable external browser context
  produced Replit's **“Log in to access a private app”** page, with no Tropos
  content. A context carrying preview-access cookies is not an unauthenticated test.
  Private-access screenshots remain local-only and are excluded from the public handover.
- The five approved mappings were preserved: Operations 3000→80, Energy
  5174→3001, Transition 5176→4200, Driver 8081→3003 and Core 4000→3002.
  Test 5175 is local-only. Browser-test service startup did not reintroduce forwarding.
- The clean running cleanup baseline matched `ea12d6fa06fd`; all five services
  reported available. Final post-checkpoint runtime evidence is recorded separately
  in `generated-artifacts/phase-c2-final-runtime.json`.
- Functional browser tests use real local HTTP services and system Chromium.
  They are **not new independent tests of each external Replit product link**.
  The external gate check above is separate. Earlier Phase B link evidence is
  retained, not represented as fresh C.2 evidence.
- Only synthetic, isolated PGlite fixtures and simulated payment/charger adapters
  were used. External database variables were explicitly excluded. No real
  customer, equipment, bank, email delivery or identity-provider connection was used.
  The ordinary private demo remains a development profile, not hardened production.

## Changes and before/after evidence

| Defect | Observed before | Compatible correction | Regression |
|---|---|---|---|
| Tariff input | `9.87invalid` published as EC$9.87 | Validate the entire decimal input; reject trailing text, exponents and excess decimal places | Actual Core-backed browser rejection; decimal/comma/zero/boundary unit cases |
| Partial revenue totals | One site missing net or tax still produced a supposedly complete partial total | Missing components and inconsistent component currencies make financial totals unavailable | Reproduced two failing cases; all revenue tests now pass |
| Host membership | Core's actual `site_owner` role was absent from the UI mapping, which instead named nonexistent `site_host` | Map `site_owner` to host; constrain mapping keys to Core's shared role type | Reproduced missing role; host, disabled-capability and unknown-role tests |
| Initial organisation context | A member of two organisations saw both departments and budgets under one company's header | Choose a membership for the current console role and explicitly scope initial data requests, as when switching; keep platform administration global | New two-organisation browser regression and role-aware initial-company unit cases |
| Invented settlement balance | Live Revenue retained the design prototype's `8,240` “settlements due” value, even though no provider balance aggregate was supplied | Show unavailable “—”; do not infer a provider settlement balance from charging sales | Fresh charging-customer Revenue check and responsive screenshots |

No entitlement engine, payment implementation, server route or visual redesign was
introduced. The old portal regression's “Open Driver” selector was corrected to
the existing approved **“Open Tropos Driver”** label; the destination assertion
was retained. Initial test-harness mistakes are not counted as product defects.

## Three customer journeys

### Charging network

Created a distinct tenant, owner and accepted operator/driver/site-owner
invitations, with a five-site/ten-charger licence. Created five fictional sites,
different tariffs, AC/DC connectors, and ten simulator-backed commissioned
chargers. A separate browser fixture also created and displayed its own five
sites and ten chargers without using the original operator's register.

The actual HTTP journey started, replayed and stopped a simulated paid charging
session, checked simulated provenance, XCD pricing and receipt/payment state,
requested a refund, created/replied to a support case, read reports, and exported
a host statement. Existing browser regressions exercised tariff publication,
dispute refund, settlement reconciliation and unknown-payment review.

Negative probes intentionally exposed an extra site and later registrations
that should have been rejected. They are not part of the valid five/ten baseline.
All probe data was confined to the disposable fixture; historical data was not
deleted to enforce a licence.

**Assistance:** platform API tenant/subscription creation, API invitation acceptance,
development sign-in and stored synthetic test-token setup. This is not a
production OIDC or public signup test. Host contract/agreement provisioning and
real provider/equipment commissioning are not demonstrated self-service.

### Enterprise fleet

Created a separate tenant, subscription, three departments with independent XCD
budgets, six accepted drivers and assignments. There is no fleet-vehicle creation
endpoint: `POST /v1/fleet/vehicles` returned 404. **Exactly twenty vehicles were
therefore inserted directly into the owned test database**, clearly labelled as
developer assistance. This did not test a fleet import, create UI or vehicle quota.

The resulting twenty-vehicle readiness returned no fabricated SoC for disconnected
telemetry; assignments, budgets, department totals and reporting endpoints were
exercised. An advisory schedule with unknown SoC was correctly refused. Existing
browser cases covered stale telemetry, departure editing and accepting a viable
reference advisory plan without claiming automatic equipment control.

The fresh customer's browser confirmed an empty real register and no Add/Register
vehicle control rather than pretending the twenty database-inserted vehicles
were self-service. A separate browser case exercised organisation switching and
the removal of the previous organisation's department/budget data.

**Assistance/integrations:** the vehicle database seed, tenant/subscription/invite
APIs and synthetic sign-in. Real telematics, bulk onboarding and a complete
nonzero new-customer charging-cost lifecycle remain unproved.

### Institution

Created an independently subscribed institutional tenant and accepted analyst
invitation. Browser and API checks exercised national/decarbonisation/grid
aggregates. Actual API requests denied payment records, private fleet readiness,
accounting journals and platform users. Cross-tenant mutation probes were denied.
Existing browser checks covered small-count suppression and missing utility data.

**Assistance:** platform-granted analyst membership, tenant/subscription/invitation
APIs and synthetic sign-in. This is not evidence of production SSO, PostgreSQL
RLS or a real institution's legal data-access approval.
The private demo's persona picker can deliberately sign in as other synthetic
people; it is not a production role selector. Institution API denials used the
analyst's token, not a different demo persona's credentials.

**Genuinely self-service end-to-end: 0/3 scenarios.** The charging and institutional
scenarios are API-assisted; the fleet additionally requires database assistance.
Admin-managed onboarding may be a deliberate business model, but it must not be
described as unassisted customer signup.

## Financial and licence findings

Independent synthetic pricing example: 12.345 kWh × 175 cents → 2160 cents;
two billable idle minutes × 25 → 50; plus 100 session cents → **2310 gross**.
At the deliberately synthetic 12.5% inclusive rate: **2053 net + 257 tax**.
Free pricing, invalid meter direction/fractional Wh, partial data and mixed
currencies were also exercised. This is arithmetic evidence, **not tax compliance**.

The new invited driver's hosted-checkout simulation returned captured while the
wallet API still returned zero after a 2000-cent capture. **Developer-only SQL
inspection found 2000 XCD cents stored in `ten_public` and exactly one top-up
entry.** The demonstrated defect is an unreadable/inconsistent wallet balance,
not proof that the credit was never stored. Duplicate completion did not change
the resulting visible balance; failed payment added no visible credit.

| Licence gate in isolated enforce mode | Result |
|---|---|
| Eleventh charger against ten-unit licence | Rejected |
| Three concurrent requests for final charger slot | One success, two rejections; PGlite only |
| Sixth site against five-site licence | Incorrectly accepted |
| Accepted user above reduced user allowance | Incorrectly accepted |
| New public-network charger after fleet-only plan change | Incorrectly accepted against current feature definitions |
| Vehicle twenty-one through customer create API | Not testable: creation workflow absent |
| Expired trial | Still accepts; policy decision, not asserted suspension requirement |
| Cross-tenant/RBAC mutation restrictions | Tested denials |
| Subscription change preserves historical assets | Read remained available; no destructive enforcement |

There was no real multi-process PostgreSQL concurrency test. Plan enforcement
must preserve active charging and history; fixing new-registration guards must
not retrospectively delete assets. Private fleet-depot charging is not equated
with a public charging-network feature.

## Functional coverage and readiness

Coverage checklist: **E** = purposeful functional exercise, including a negative
result or observed missing workflow; **N** = not exercised end-to-end. An E is not
a claim that every subcondition passed.

| Area | Seven planned audit items, in order |
|---|---|
| Administration | E organisations/users/invites; E roles; E organisation switch; E subscriptions; E feature/quantity checks; E platform/audit; E trial-expiry observation |
| Fleet | E absent create path + assisted register; E assignments; E readiness/freshness; E advisory planning; E departments/budgets; E reference costs/exports; **N bulk onboarding** |
| Charging | E sites; E chargers/connectors/commissioning; E status/tariffs; E sessions/meter/stop; **N interruption/reconnect journey; N maintenance lifecycle; N new host-contract onboarding** |
| Finance | E independent XCD arithmetic; E capture/wallet mismatch; E failed/duplicate payments; E receipts/status; E refunds/disputes; E reconciliation/accounting; E host-statement access/export and money audit |
| Support | E cases/replies/history; **N affirmative case-assignment journey**; E incidents; E integration/job visibility; **N failed-job retry journey**; E restricted support/four-eyes; E refund-support interaction |
| Reporting/access | E today/MTD labels; E revenue/refund consistency; E known-vs-unknown energy/fleet fields; E synthetic/source labels; E financial/privacy restrictions; E historical access/concurrent charger guard; **N customer vehicle-quota boundary** |

- **Functional execution estimate: 35/42 areas = 83%**, not a 100% full-brief claim.
  Some broad areas use existing reference fixtures. New-customer nonzero fleet
  costing and every possible screen field have not been independently reconciled.
- **Licence-compliance lab readiness: 4/9 gates = 44%** from the table above:
  charger limit, local concurrency guard, RBAC and historical preservation.
  Untested vehicle limit, unresolved trial policy and failed guards count as zero.
- **Commercial-readiness proxy: 5/12 gates = 42%.** Met only in this lab:
  protected preview, repeatable UI checks, synthetic network happy path,
  restricted institutional view and independent pricing arithmetic. Unmet:
  genuine fleet onboarding, readable new-driver wallet credit, complete licence
  guards, end-to-end unassisted/approved customer access, real integration
  qualification, PostgreSQL/RLS/concurrency evidence, and complete operational
  recovery/maintenance support. These are unweighted evidence gates, not a
  statistical probability or a claim about business completion.

## Test record and reproducibility

- Operations: **44/44 unit tests**, including role-aware initial company selection;
  three independent shared pricing examples passed.
- Initial selected browser run: **50 passed / 1 stale-selector failure**.
  The corrected full run subsequently passed **52/52**, with no retries or skips.
  The successful initial run included all six C.1 Energy regression cases,
  three fresh customer scenarios, tariff rejection, phone/tablet Axe checks,
  and 36 role/screen navigation combinations across 35 distinct screens.
- HTTP audit: latest complete run **131 passed / 4 issues / 1 blocked / 1 policy
  review**, 137 checks. Exit 2 is expected for observed unmet expectations,
  not reported as a green test suite. The completed diagnostic rerun had no
  harness failure and confirmed the persisted/public-wallet visibility mismatch.
- Full repository `npm run check`: **passed**; Core **549 passed / 2
  PostgreSQL-dependent skips**, shared **99 passed**, script checks **39 passed**.
  The initial run
  caught a missing nullable `effectiveTo` in the new test tariff; corrected
  without changing the pricing engine. Subsequent UI-only organisation/default
  refinements were rechecked with the Operations type/build/unit commands and the
  full 52-case browser suite. Final visual review also removed the unsupported
  settlement balance; its focused Revenue/money/export/responsive checks are
  recorded separately, rather than claiming the earlier full run measured that
  last display correction.
- Final settlement-display review: **5/5 focused browser checks passed** (fresh
  charging customer, Revenue at phone/tablet widths, money-action refresh and live
  export). Operations typecheck, build and **44/44** units passed again.
- Generated evidence is ignored by Git: `phase-c2-http.json`,
  `phase-c2-browser-initial.json`, `phase-c2-browser.json`,
  `phase-c2-browser-full.json`, `phase-c2-check.log`, baseline/final runtime JSON
  and labelled PNG screenshots under `generated-artifacts/`.
  The self-contained screenshot gallery is `generated-artifacts/phase-c2-evidence.html`
  and is delivered alongside these reports.

Commands, with the normal demo stopped while test servers occupy its ports:

```sh
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR npm run check
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c2-operations.mts
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  PLAYWRIGHT_EXECUTABLE_PATH=/repl/tools/bin/chromium \
  DRIVER_DEMO_DIR=apps/driver/dist-demo-live DRIVER_LIVE_DIR=apps/driver/dist-demo-live \
  node_modules/.bin/playwright test --config=playwright.phase-c2.config.ts
```

The browser suite reuses the existing Driver web build; no new native binary or
store release was built. Browser results validate synthetic development access,
not real identity-provider sign-in or delivery of customer invitations.

## Next phase

Phase C.3 Driver QA may proceed **privately with synthetic accounts only** to
characterise the customer experience. Carry the wallet-visible-balance blocker
into that plan and obtain Core fixes before accepting real payments or claiming
commercial readiness. Resolve the Core licence/provenance handoff as well.
Do not publish, connect equipment, send real invitations or deploy on this evidence.
