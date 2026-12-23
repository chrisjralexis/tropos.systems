# Screen coverage (Phase 6.6)

**Generated from** the exploratory sweep `tests/e2e/qa-sweep.spec.ts`. The screen list comes from the code:
- Operations: `navFor(role)`;
- Energy: the eight site tabs;
- Transition: the sections each account can open;
- Driver: the tab bar and the Account menu.

**What each visit checks**, at 390 px (phone) and 1440 px (desktop):
- no uncaught page error and no console error;
- no failed API request (HTTP ≥ 400 or a network failure), except the documented sign-in probes;
- no horizontal page overflow;
- a visible heading.

**This is automated browser exploration, not manual testing.** Each screen's first view is checked. Forms, dialogs and actions are covered by the workflow tests (`docs/qa/test-results.md`).

**Result (6 Dec 2026, Chromium):** 158 visits, 0 findings. Before the D66-12/13 fixes: 158 visits, 29 findings.

## Operations (role/screen, `?role=&view=`)

35 screens, each at 390 px and 1440 px: 

`operator/op-overview`, `operator/chargers`, `operator/sessions`, `operator/disputes`, `operator/support`, `operator/tariffs`, `operator/revenue`, `operator/reconciliation`, `operator/csms-review`, `fleet/fleet-overview`, `fleet/vehicles`, `fleet/readiness`, `fleet/schedule`, `fleet/fleet-access`, `fleet/depot`, `fleet/costs`, `orgrole/portfolio`, `orgrole/departments`, `orgrole/access`, `ministry/national`, `ministry/emissions`, `ministry/grid`, `host/host-site`, `admin/admin`, `admin/approvals`, `admin/incidents`, `admin/integrations`, `admin/subscriptions`, `admin/territories`, `admin/health`, `admin/privacy`, `admin/audit`, `driver/driver`, `driver/notice`, `energy/energy`

## Experience Centre (`/start.html`)

1 screens, each at 390 px and 1440 px: 

`experience-centre`

## Energy (portfolio, then site/tab)

25 screens, each at 390 px and 1440 px: 

`portfolio`, `esite_coral_resort/overview`, `esite_coral_resort/performance`, `esite_coral_resort/equipment`, `esite_coral_resort/maintenance`, `esite_coral_resort/inspections`, `esite_coral_resort/documents`, `esite_coral_resort/reports`, `esite_coral_resort/data`, `esite_harbour_cold/overview`, `esite_harbour_cold/performance`, `esite_harbour_cold/equipment`, `esite_harbour_cold/maintenance`, `esite_harbour_cold/inspections`, `esite_harbour_cold/documents`, `esite_harbour_cold/reports`, `esite_harbour_cold/data`, `esite_reap_200kwac/overview`, `esite_reap_200kwac/performance`, `esite_reap_200kwac/equipment`, `esite_reap_200kwac/maintenance`, `esite_reap_200kwac/inspections`, `esite_reap_200kwac/documents`, `esite_reap_200kwac/reports`, `esite_reap_200kwac/data`

## Transition (account:section)

10 screens, each at 390 px and 1440 px: 

`transition.viewer:dashboard/GD`, `transition.viewer:analytics/GD`, `transition.viewer:quality/GD`, `transition.viewer:register/GD`, `transition.viewer:ndc/GD`, `transition.viewer:submissions/GD`, `transition.viewer:methodology/GD`, `transition.viewer:reports/GD`, `transition.reviewer:review/GD`, `transition.regional:regional`

## Driver web (live build)

9 screens, each at 390 px and 1440 px: 

`home`, `map`, `history`, `account`, `garage`, `account-2`, `wallet`, `account-3`, `privacy`

## Not covered by the sweep

- **Driver flows reached only by action:** scan, connect, session, complete, receipt, declined, consent, permissions and top-up. They are covered by `driver*.spec.ts` and the Driver unit tests.
- **Native iOS and Android:** no device or simulator runtime is available here. Only the web export is exercised.
- **Firefox and WebKit:** see `docs/qa/test-results.md` for the cross-browser smoke tests.
