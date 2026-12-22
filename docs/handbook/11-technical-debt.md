# 11 · Technical debt and outstanding development

Each item names the risk, a suggested approach and an estimate in human-engineer hours (indicative, ±40 %). The **product** backlog by stage, with costs, is in [docs/65](../65-phase6-roadmap.md); feature readiness with evidence is in [docs/63](../63-feature-readiness.md).

## 11.1 · Code structure

| Item | Risk | Approach | Hours |
|---|---|---|---|
| `apps/operations/src/OpsApp.tsx` (about 1,470 lines): one class component that holds role switching, live loading, toasts, exports, provenance and the design-template bindings | Changes collide; a regression in one screen's bindings is easy to miss | Continue the Phase 5.3–6.3 pattern:<ul><li>move each connected view's mapping from `live.ts` `applyLive` into `model/<view>.ts` with unit tests;</li><li>then move CSV export and provenance into `model/`;</li><li>keep `Template.tsx` (the design port) unchanged.</li></ul>Add a view-model test **before** moving each piece. Never split it mechanically | 24–40 |
| `apps/driver/src/state/AppState.tsx` (about 1,100 lines): one context for every screen, with both demo and live paths | Re-render cost; demo and live logic interleaved | Split into contexts per domain (session, wallet, garage, account), each with the same demo/live interface. `liveMapping.ts` already holds the pure mapping | 24–40 |
| `services/core-api/src/modules/transition.ts` (about 870 lines) | Large but cohesive; handlers repeat jurisdiction checks | Split by area (analytics, governance, submissions, reports) into files under `modules/transition/`. The data access is already in `services/transition-data.ts` | 8–12 |
| `apps/transition/src/TransitionApp.tsx` (about 680 lines) | Sections in one file | One file per section; `state.ts` and `analytics.tsx` are already separate | 6–10 |
| Operations design samples (`Template.tsx` defaults) contain two sample fleets that are not reconciled (van numbers and EV-001…) | Confusing in demo mode only; live mode never shows samples (tested on every screen since C.10.3C) | Reconcile the samples when the fleet screens are next touched | 2–4 |

## 11.2 · Behaviour and data

| Item | Risk | Approach | Hours |
|---|---|---|---|
| ~~Display time zone fixed to Grenada in Operations (P-2)~~ **Resolved in Phase 6.6 (D66-10)**: `/v1/me` carries each organisation's zone and Operations formats every time in it. Driver still formats in the device's zone, which is correct for a driver | — | — | 0 |
| Remaining UTC dates: daily provider reconciliation, subscription dates, Energy and maintenance date defaults (Phase 6.4 §D) | Off by one day near midnight | Provider settlement day and billing zone are REAP decisions (D-13); defaults can use `localDate` | 4–8 |
| Wallet top-up reconciliation: role `finance_reconciler` exists and is tested (Phase 6.4), held by nobody (P-1, R-49) | No one can resolve a top-up with an unknown outcome until it is granted | REAP decision (D-5), then grant it to named people | 1–2 |
| The reconciliation provider lookup is a simulation | Cases cannot be resolved against real settlement data | Implement `lookup` for the chosen provider (§8.3) | with the provider integration |
| Transition small-count suppression and translations | Needed if institutions ask for sub-national or bilingual output | After the workshop (docs/71) | 16–40 |
| Payments, CSMS, vendor and telematics integrations | All simulated or contract-tested only | [08-integrations.md §8.2](08-integrations.md) | see docs/65 |

| ~~Driver showed `under_review` only via the payment-status endpoint~~ **Resolved in Phase 6.6 (D66-01…03)**: `payments.under_review_since` (migration 0036) is read by every view; receipts are refused while under review | — | — | 0 |
| Export coverage: Phase 6.6 (D66-09) made the grid export its live profile and **disables** Export, with the reason, on the 9 screens that have no live table | Less export coverage; never wrong data and no dead-end button | Add live tables for those screens when they gain list data | 8–16 |
| Payment exception-case assumptions (webhook vs settlement; "not found" lag) are unverified with a real provider | A provider may behave differently | Verify with the chosen provider's documentation and sandbox before go-live | with the provider integration |

## 11.3 · Tooling and documentation

| Item | Risk | Approach | Hours |
|---|---|---|---|
| Mermaid diagrams have a structural check in CI (Phase 6.4), not a render | A subtle syntax error could still show as a broken diagram on GitHub | Optional CI step that renders the diagrams with `mermaid` in Chromium | 2–3 |
| OpenAPI: the money paths (sessions, wallet, checkout, webhooks, refunds, reconciliation) have schemas validated against real responses (Phase 6.4); other areas have summaries and parameters only | Client generation gives untyped bodies outside the money paths; `live.ts` still has 84 `any` | Extend area by area with `openapi-schemas.test.ts`; then type `live.ts` from them | 8–16 |
| 3 moderate advisories in Expo build tooling (`minimatch` 10.x via `@expo/fingerprint`; the `glob` copy was updated to 11.0.10 in Phase 6.4) | Build-time only; npm's only fix is a downgrade to Expo 52 (not taken) | Re-check on each Expo 57 patch (docs/66 §4) | — |
| Historical documents (`docs/01–30`, phase reports) restate facts that are now out of date | A reader may follow an old instruction | Marked *Historical* in [docs/README.md](../README.md); the handbook is authoritative. Delete nothing (audit trail) | — |

## 11.4 · Outstanding development requirements (summary)

What is still needed before each stage. Detail and costs are in docs/65; decisions are in [13-launch-prerequisites.md](13-launch-prerequisites.md).

1. **Energy pilot (first production use):**
   - a provider account and the managed services (§9.1);
   - the backup drill on that provider;
   - the identity-provider tenant;
   - pilot clients with data agreements;
   - CSV onboarding (ready).
   - Huawei only after commissioning and the parallel validation.
2. **Operations pilot:**
   - a payment provider integration and reconciliation lookup;
   - the top-up role (P-1);
   - CitrineOS staging with the HIL bench.
3. **Driver closed beta:**
   - app-store accounts and EAS builds;
   - a licensed map and routing provider;
   - push notifications;
   - the payment provider;
   - real chargers through the CSMS.
4. **Transition Grenada pilot:**
   - the workshop and data agreements;
   - definitions approved by the institutions;
   - a hosting decision for government data;
   - small-count suppression and translations if requested.
