# 49 · SaaS commercial structure (no prices, no billing)

**Rule:** Tropos holds **no prices** and runs **no recurring billing**. Commercial terms live in REAP's
agreements. A subscription stores only references to them: `agreement_ref` and `price_ref`. Recurring
billing waits for an approved payment provider and approved commercial terms (docs/21).

| Concept | Implementation |
|---|---|
| Plans | `PLANS` in `packages/shared/src/entitlements.ts`: products, features and billing model (per charger, per vehicle, per site, subscription, transaction fee). `internal` cannot be sold. Catalogue: `GET /v1/plans/catalogue`. |
| Bundles | `subscriptions.bundle`, a list of extra plans. Features are the union. |
| Subscriptions | One current subscription per organisation (`trial`, `active`, `past_due` or `cancelled`). Replacing one cancels the previous and keeps it as history. Changes are made by platform admins only and are audited. |
| Billing periods | Monthly, quarterly, annual or per agreement. Tropos tracks the current period dates only. |
| Trials | 1–90 days. A trial that has ended raises an alert for REAP to convert or cancel. There is **no automatic cut-off**. |
| Enterprise agreements | `agreement_ref` plus `billing_period = agreement`. |
| Per-unit access | Licensed quantities per unit: site, charger, vehicle, asset, user. Each licence row is an explicit number or explicitly `unlimited`. See **Entitlement policy** below. |
| Usage | The daily job `saas.usage` writes `usage_snapshots` per tenant: sites, chargers, vehicles, assets, users, sessions and energy kWh. Days are the organisation's local days. What it has is counted on the day; sessions and energy are measured for the days that are over, and the last 35 days are completed after a pause (C.10.7: before that a day was measured in its first minute). This is evidence for REAP's invoicing, not an invoice. Over-limit usage raises an alert. A session without both meter readings is in the number of sessions and not in the energy, with an alert (`saas.usage_unmetered…`); a day on which no session was measured has no figure of energy. |
| Suspension | Not a subscription status. Suspending access is the two-person `tenant_suspend` approval (docs/41, platform console). Non-payment therefore never locks a customer out without a second person deciding. |
| Visibility | Organisation: `GET /v1/subscription`. Platform: `GET /v1/platform/subscriptions`. RLS keeps subscriptions per tenant. |

**Remaining before commercial launch (estimates):**
- Usage export per billing period for REAP's invoicing (CSV): about 4 h.
- An enforcement policy for vehicles, assets and users (soft or hard), once REAP decides: about 4 h.
- ~~Admin UI for subscriptions in the platform console~~: done in Phase 5 (Operations → Subscriptions; e2e workflow 10).
- Recurring billing, only after provider and terms are approved: 40–80 h.


## Entitlement policy (Phase 5; replaces the implicit "no subscription or no limit means unlimited")

**When adding one more site or charger** (`decideEntitlement`, `services/core-api/src/modules/saas.ts`), the
rules are checked in this order:

| Check | Result |
|---|---|
| 1. Organisation `billing_class = internal` (REAP's own; set by migration and seed) | Allowed: explicitly unlimited |
| 2. No current subscription | `no_subscription` |
| 3. Subscription `past_due` and today is after period end + `ENTITLEMENT_GRACE_DAYS` (default 14; **REAP to approve**) | `past_due_grace_ended` |
| 4. Unit not in the subscription | `not_licensed` |
| 5. Unit `unlimited` | Allowed |
| 6. Quantity reached | `limit_reached` |

**Modes** (`ENTITLEMENT_MODE`):
- `enforce` refuses with 409 and the reason. It is the default in production.
- `report` allows the creation and raises an alert. It is the default in sandbox, demo and staging, so beta data entry is not blocked while subscriptions are being set up.

**Concurrency:** the decision runs inside the creating transaction, under a transaction-scoped advisory lock per
organisation and unit. Concurrent creations cannot exceed a licence. Tested with 5 parallel creations against
2 free places, on PGlite and PostgreSQL 16.

**What the policy never does:** it never disables or hides existing sites, chargers, data or reports, and never
blocks safety-related operation. Non-payment affects **only the addition of new licensed units**. Suspension
remains the two-person `tenant_suspend` approval.

**Decision for REAP:** the grace period, and whether vehicles, assets and users should also be enforced at
creation. Today they are measured and alerted only.
