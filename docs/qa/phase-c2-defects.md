# Phase C.2 defect register and Core handoff

## Fixed compatible Operations defects

| ID | Severity | Reproduction and cause | Resolution/evidence |
|---|---|---|---|
| C2-UI-01 | High | Enter `9.87invalid` as tariff. `parseFloat` accepted its numeric prefix and published 987 cents. | Entire-input decimal parser; invalid text/exponents/excess precision rejected, explicit zero preserved. Actual browser + unit regressions. |
| C2-UI-02 | High | Aggregate one valid site with another missing net or tax. Gross completeness alone allowed partial net/tax totals to look complete. | Require all components and matching currencies; unavailable totals remain null/“—”. Two reproduced failing tests, plus currency regression. |
| C2-UI-03 | High | A Core `site_owner` membership produced no host role outside the all-roles demo picker. Mapping used nonexistent `site_host`. | Correct mapping, shared Core role-key type and pure membership/capability regressions. Real production OIDC login remains untested. |
| C2-UI-04 | High | A two-organisation owner initially saw both department budgets beneath one selected organisation's header. The first data client was unscoped even though the UI named a company. | Explicit role-aware initial tenant context; preserve global platform administration. Regression checks A→B switching and removes A's department/budget from B. |
| C2-UI-05 | High | Visual review found a live “settlements due” card retaining the design prototype's hardcoded `8,240`; Core supplied no such aggregate. | Live value becomes unavailable “—”, not zero or an invented sales-derived settlement. Prototype mode remains unchanged. Fresh customer Revenue regression. |

The portal browser failure at the old “Open Driver” label was test drift, not a
fourth product defect. Its actual “Open Tropos Driver” destination assertion was
preserved. No legitimate test was disabled or converted to a fabricated response.

## Open Core/API defects — prepared for Claude Code

No production Core architecture or payment logic was changed for these findings.
The repro runner owns its isolated synthetic database, forces entitlement enforce
mode, refuses foreign HTTP targets and refuses financial tests without the
simulated payment capability. Run:

```sh
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c2-operations.mts
```

Expected current exit: **2**, with four observed issues, one missing workflow and
one policy review; not a successful commercial acceptance result. Credentials
remain in memory and are not serialized to the evidence report.

### C2-FIN-01 — captured payment, unreadable/zero new-driver wallet — HIGH

1. Create the independent C.2 charging tenant and accept a new `fleet_driver`
   invitation; use its synthetic development sign-in.
2. GET its wallet: zero.
3. Create a hosted-checkout simulation for 2000 XCD cents, with an idempotency key.
4. Submit the sandbox captured notification.
5. GET payment status: captured. GET wallet: still zero.
6. Replay completion: resulting wallet balance remains unchanged. Failed
   checkout produces no additional visible credit.

The first **readable** credit is the failed expectation; do not describe this as
duplicate-credit creation or lost funds. Developer-only SQL in the owned fixture
found **2000 XCD cents stored in a `ten_public` wallet and exactly one top-up
ledger entry**, while the invited user's wallet API returned zero.
Investigate wallet tenant/context visibility, invited-user onboarding and the
public-wallet tenant association. The capture handler already contains wallet
INSERT/UPDATE logic. Do not “fix” this by crediting again, giving broad access to
all public wallets or adding an authentication bypass.

Acceptance for the Core owner: the newly invited driver's legitimate capture
must yield exactly one readable credit, with consistent receipt, status, balance
and ledger. Replays must not credit twice; failed/mismatched payments must not
credit. Add invited-driver/public-wallet negative and cross-user/tenant tests on
PGlite **and real PostgreSQL**. If the role is not allowed this payment flow,
reject it before capture rather than claiming success with an unusable wallet.
No real funds or payment connection were involved.

### C2-LIC-01 — site allowance not enforced — HIGH

With site limit 5, create five sites, then POST a sixth legitimate owned site:
**201**, expected 409. Test ID `licensed-sixth-site`. The charger quantity guard
does not establish site-quantity enforcement. Add the equivalent shared
entitlement guard and concurrency coverage at the authoritative mutation.

### C2-LIC-02 — invitation acceptance exceeds user allowance — HIGH

Reduce the subscription's user allowance below current/next accepted membership,
then create and accept an additional invitation. Acceptance returns **201**,
expected 409. Test ID `licensed-user-overflow`. This confirms the earlier C.1
user-quota concern. Define invited-vs-active accounting explicitly and enforce
atomically at acceptance; do not remove existing users or historical audits.

### C2-LIC-03 — new public-network registration ignores plan feature — HIGH

Change the synthetic public-network operator to `fleet_per_vehicle`, with spare
charger quantity but without the catalogued public charging-network feature.
A new charger at its public network site is still accepted: **201**, expected
403 against current feature definitions. Test ID `fleet-plan-charging-feature`.

Clarify the authoritative feature matrix with the Core owner. Do **not** turn
this into a blanket prohibition on legitimate private fleet-depot charging.
Preserve active charging and historical assets on downgrade; guard only the
relevant new, unlicensed operation. This is an Operations-module repro in
addition to, not a replacement for, C.1's cross-product entitlement finding.

## Workflow gaps / unresolved decisions

| ID | Result | Consequence / required owner action |
|---|---|---|
| C2-WF-01 | Fleet-vehicle create endpoint returns 404; no create/import UI demonstrated | Twenty-vehicle scenario needed explicit database seeding. No honest self-service or vehicle-quota boundary claim. Scope a Core fleet onboarding/import contract before frontend implementation. |
| C2-POL-01 | Expired trial continues accepting new registration | Existing policy alerts without automatic suspension. Decide whether/which new mutations should be denied; do not assume interruption of active equipment or deletion of history is acceptable. |
| C2-WF-02 | New host agreement provisioning not demonstrated | Read-only statements/CSV and seeded host UI do not prove new customer contract setup or share configuration. |
| C2-QA-01 | No affirmative bulk-import, interruption/reconnect, maintenance, case-assignment or failed-job-retry journey | Keep these as explicit functional gaps, not passing controls inferred from screen presence or a healthy job list. |

## Retained C.1 handoff and non-findings

The [C.1 register](phase-c1-defects.md) remains authoritative and unchanged:
asset quota bypass, user acceptance quota, cross-product feature permissions,
misleading measured/synthetic KPI provenance, and trial policy need Core attention.
The four C.1 Energy frontend corrections and explicit planned-equipment guard
were retained; commissioning prerequisites were not bypassed.

Charger-limit and three-request final-slot checks passed in embedded PGlite.
That is not PostgreSQL race-condition/RLS proof. No private institution could
use the tested payment/fleet/accounting/platform routes; application-layer
denial is not a substitute for the two PostgreSQL-dependent tests.

No real equipment failures, payment provider disputes/settlements, invitation
delivery, customer data, production SSO, device-native Driver flows, app-store
release or production tax/accounting qualification were tested.
