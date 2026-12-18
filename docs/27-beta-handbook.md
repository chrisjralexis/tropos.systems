> **Historical (Phase 3).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the pilot and beta programme (docs/60, docs/68)](60-beta-programme.md) in the [developer handbook](handbook/README.md).

# 27 · Closed-beta testing handbook

> **Status (Phase 5 reconciliation):** this document gives instructions for tests that are still to be run.
> **None of the manual or device tests described here have been performed**, and no external tester has
> taken part. Automated results are the only test evidence so far (docs/phase5-completion-report.md §14).
> The beta phases are kept separate in docs/60-beta-programme.md.

**The closed beta must not start until release gate C is met** (`docs/17-release-gates.md`): managed
IdP configured, privacy notice approved, independent penetration test done, staging hosted on REAP
accounts with tested backups, and named operational owners. This handbook is ready for that moment.

## Who takes part

| Cohort | App | Size | What they test |
|---|---|---|---|
| Individual EV drivers | Driver (Android internal track / TestFlight) | 10–20 | Sign-in, find and scan chargers, charge (simulated chargers, sandbox wallet), receipts, support, privacy controls |
| Fleet managers + fleet drivers (one government, one enterprise fleet) | Operations, Driver | 2 orgs × 3–5 | Assignments, departure readiness, charging schedule, costs by department |
| Charging operators (REAP Charge) | Operations | 2–3 | Tariffs, disputes/refunds, reconciliation, host statements, alerts |
| Site host (one) | Operations | 1–2 | Host statement, EV vs solar balance |
| Solar asset owner + REAP asset manager + technician | Energy | 3–5 | Portfolio, documents, maintenance plans, alarms → work orders, reports |
| Government analyst | Operations | 1–2 | National, decarbonisation and grid reports (aggregates) |

All chargers, payments and vehicle data are **simulated** in the beta; testers must be told this in
the invitation, and every screen labels it.

## Onboarding a tester

1. Platform admin creates the organisation (`Operations › Admin › Onboard`) — this issues an org-admin
   invitation. Org admins invite their own staff with roles.
2. The tester signs in with the IdP (MFA for admins and operators), accepts the invitation, and
   acknowledges the privacy notice.
3. Driver testers install from the internal track / TestFlight link (build from `eas.json` profiles
   `beta-internal` / `beta-testflight`).

## Test scripts

Use workflows 1–10 (`docs/16-interoperability.md`) as scripted sessions, one per week, plus free use.
Each script ends with a short survey: task completed? anything confusing? anything that looked like
real data but wasn't?

## Mobile accessibility procedure (manual, per release)

1. VoiceOver (iOS) and TalkBack (Android): sign in, find a station, scan by typed code, start/stop,
   open a receipt, change notification preferences. Every control must be announced with a role and
   label; focus order follows the screen.
2. Largest system font: no clipped text on Home, Station, Session, Receipt, Privacy.
3. Reduced motion: scanning animation and transitions respect it.
4. Contrast spot-check of the amber/teal labels against WCAG AA.
Record results in `docs/evidence/` with device, OS and app build number.

## Reporting issues and incidents

* In-app: Driver › Report an issue (routes to the operator queue) — for product feedback.
* Crashes are reported automatically (redacted).
* Security or privacy concern: the incident contact REAP names before launch (procedure:
  `docs/19-privacy.md §6`). Severity S1 (data exposure or money) is answered within 4 hours.

## Exit criteria for the closed beta

* No open S1/S2 issues; crash-free sessions ≥ 99%.
* All ten workflows completed by the relevant cohort at least twice without assistance.
* Reconciliation balanced every day of the beta.
* Accessibility procedure passed on one iOS and one Android device.
* Tester survey: ≥ 80% "would use with real chargers and payments".
