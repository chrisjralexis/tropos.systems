> **Historical (prototype, November 2026).** Describes the first Operations prototype, not the application in this folder. Current: [product guide](../../../docs/handbook/products/operations.md).

# Prototype UAT and verification

The 18 cases below are extracted from the source. They are proposed manual steps, not passed tests. Record actual result, browser, date and severity. Use sample data only.

| # | Role | View | Expected task | Result |
|---|---|---|---|---|
| 1 | FLEET MANAGER | fleet-overview | On the overview, find the three vehicles that need action before departure. | Not run |
| 2 | FLEET MANAGER | vehicles | Filter vehicles by depot, then by “Needs charge” and “Priority”. Check the count updates. | Not run |
| 3 | FLEET MANAGER | readiness | Select EV-009. Change its departure and its required charge, then pause and resume charging. | Not run |
| 4 | FLEET MANAGER | readiness | Confirm the vehicles with stale telemetry are clearly marked as old readings. | Not run |
| 5 | FLEET MANAGER | schedule | Turn auto-optimise off, then take manual override. Is it clear what happens next? | Not run |
| 6 | FLEET MANAGER | fleet-access | Find out who in the organisation can see vehicle location. | Not run |
| 7 | CHARGE OPERATOR | chargers | Hard reset GND-GA-03 and confirm the charger comes back available. | Not run |
| 8 | CHARGE OPERATOR | chargers | Send a command to GND-AIR-01 (offline). Is the failure explained? | Not run |
| 9 | CHARGE OPERATOR | disputes | Refund CS-4409 in full. Decline CS-4390 with a reason. | Not run |
| 10 | CHARGE OPERATOR | support | Pick SP-2288 and send it a standard reply. | Not run |
| 11 | CHARGE OPERATOR | tariffs | Switch EC$ / USD in the header and check the tariff and revenue figures convert. | Not run |
| 12 | ORGANISATION | departments | Find the department that is over its budget. | Not run |
| 13 | MINISTRY | emissions | Change the reporting period, generate a report and download the workings. | Not run |
| 14 | SITE OWNER | host-site | Export the period statement and open the file. | Not run |
| 15 | TROPOS ADMIN | audit | Filter the audit log to Money, then Charger commands. Your own actions from earlier should appear. | Not run |
| 16 | FLEET DRIVER | notice | Read the full privacy notice and acknowledge it. | Not run |
| 17 | EVERYONE | sessions | Export CSV from any table and open it in a spreadsheet. | Not run |
| 18 | EVERYONE | fleet-overview | Narrow the window to phone width. The section menu should become a scrolling row. | Not run |

## Additional acceptance checks
- Load from fresh Replit/Node environment; no console errors or blocked resources; verify logos/fonts and no external API calls.
- Verify every one of the 27 role screens, navigation, keyboard/Escape, 390px phone layout and 1440px desktop.
- Verify reset, CSV contents and print output. Test ticks persist locally; all other changes are expected to reset.
- Confirm tenant switching is visibly a simulation. Never treat role switching as security.
- Confirm no real financial or charger side effects. Before functional staging, add negative authorization/tenant, idempotency, timing, offline and data integrity tests.

## Test status at handoff
HTTP smoke tests cover root/health, bundled JS/image assets, protected private-file routes, and rejection of mutating method. Browser smoke tests could not be completed in the source preparation environment (Chromium executable unavailable). Run all 18 cases before inviting testers. PDF source is the existing fleet-overview visual baseline.

## Feedback template
Tester ID (not actual name) | role | screen | task ID | expected | actual | severity | browser/device | date | screenshot (no personal data) | status
