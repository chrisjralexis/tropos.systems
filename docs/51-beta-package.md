> **Historical (Phase 4).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the pilot and beta programme (docs/60)](60-beta-programme.md) in the [developer handbook](handbook/README.md).

# 51 · Closed-beta package (Phase 4)

> **Status (Phase 5 reconciliation):** this document gives instructions for tests that are still to be run.
> **None of the manual or device tests described here have been performed**, and no external tester has
> taken part. Automated results are the only test evidence so far (docs/phase5-completion-report.md §14).
> The beta phases are kept separate in docs/60-beta-programme.md.

This complements `docs/27-beta-handbook.md` (participants, onboarding, accessibility procedure, exit criteria).

**Preconditions before inviting any external tester:**
- The items marked **Before beta** in `docs/28-launch-checklist.md` are done: staging on REAP-owned infrastructure, a managed identity provider with MFA for staff, privacy notice reviewed, and DPA position confirmed.
- Until then, testers use the **fictional `@example.invalid` accounts** on a sandbox or staging environment with synthetic data.
- **No real personal, vehicle, energy or payment data** is used.

## 1 · Accounts (sandbox / staging)

| Role | Account | Organisation | Scope |
|---|---|---|---|
| Driver | `driver.demo@example.invalid` | public | own vehicles, wallet, sessions |
| Fleet manager | `fleet.manager@example.invalid` | GoG fleet (sample) | fleet vehicles, schedules, budgets |
| Organisation admin | `org.admin@example.invalid` | GoG fleet (sample) | users, departments, approving support access |
| Charge operator | `operator@example.invalid` | REAP | chargers, sessions, refunds, tariffs, reconciliation |
| Site host | `host@example.invalid` | Coral Cove (fictional) | host statement (small-count suppressed) |
| Energy asset manager | `energy.manager@example.invalid` | REAP + clients | portfolio, inspections, warranty, reports |
| Energy client | `facilities@example.invalid` | Harbour Foods (fictional) | own sites, read-only |
| O&M technician | `technician@example.invalid` | Harbour Foods | one site; work orders, inspections, no money |
| Ministry analyst | `ministry@example.invalid` | Ministry (sample) | national aggregates only |
| Platform admins (two) | `admin@` and `admin2@example.invalid` | Tropos | platform scope; two-person decisions |

## 2 · Test cases per role

Each case passes only when the **expected result** is observed **and** nothing is shown that the role should not see.

| ID | Role | Steps | Expected |
|---|---|---|---|
| DRV-01 | Driver | Find a station → Station → Directions → back, back | Each back returns to the previous screen. Android system back behaves the same. |
| DRV-02 | Driver | Start a session, leave Session with back, return to Home | Charging continues. Session is reachable from Home. Stop only by an explicit action. |
| DRV-03 | Driver | Stop → receipt | Price equals energy × tariff incl. VAT. Receipt says "not a tax invoice". |
| DRV-04 | Driver | Privacy → export my data | Export prepared. A sixth export in a day is refused. |
| FLT-01 | Fleet manager | Change a departure; review readiness | Readiness shows freshness. Stale telemetry is marked. |
| FLT-02 | Fleet manager | Departments & budget | Spend per department. No other organisation's data. |
| ORG-01 | Org admin | Invite a driver; approve a Tropos support-access request | Invitation single-use. Grant time-boxed and visible. |
| OPS-01 | Operator | Chargers: hard reset (simulator) | Command lifecycle submitted → completed. Audit entry present. |
| OPS-02 | Operator | Refund a dispute | Refund once (idempotent). Ledger and journal reflect it. |
| OPS-03 | Operator | Payment reconciliation for yesterday | Matched count and exceptions. Nothing auto-corrected. |
| OPS-04 | Operator | Tariff version | Driver sees the new price. Old sessions keep their version. |
| HST-01 | Site host | Site performance for a quiet month | Sessions and energy shown as `<5` when suppressed. Host share still shown. |
| NRG-01 | Asset manager | Portfolio → site → Performance indicators | Each figure shows provenance. PR is "Not available" without measured irradiance. |
| NRG-02 | Asset manager | Record thermography at 500 W/m², add a finding, raise work order | Validity note shown. Work order due date matches severity. |
| NRG-03 | Technician | Complete the work order; close the finding with a photo | Evidence uploaded and scanned. Finding resolved. |
| NRG-04 | Asset manager | Accept a minor risk; close the inspection | Allowed for minor. Refused for critical. Close only when nothing is open. |
| NRG-05 | Asset manager | Warranty claim → submitted → approved → replaced | New device in the register. Old device decommissioned. History kept. |
| NRG-06 | Asset manager | Open Annual review, Maintenance, Inspection reports; schedule annual | Branded HTML. Data-basis chip. Recommendations with why, data, assumptions, limitations and implications. Email delivery disabled. |
| NRG-07 | Energy client | Same site | Read-only. Savings shown only to roles with reporting rights. |
| NRG-08 | Technician | Try another site's URL | Not found. |
| MIN-01 | Ministry | National overview, decarbonisation report | Aggregates only, small counts suppressed. No names, plates or emails. |
| ADM-01 | Platform admin | Approvals: request support access; second admin approves | Self-approval refused. Grant expires within 8 h. Customer sees it. |
| ADM-02 | Platform admin | Incidents: open S4, mitigate, resolve; Verify audit chain | Timeline kept. Chain verified. |
| ADM-03 | Platform admin | Territories → GD → History; request activation of a planned territory | Readiness blockers listed. Activation needs a second admin. |
| ADM-04 | Platform admin | Integrations & jobs | Vendor connections and dead/waiting jobs. No credentials shown. |
| SEC-01 | Any | Open another organisation's resource by URL or id | 404 or 403. Never data. |

Automated coverage of these flows: 243 API tests, 33 browser e2e tests and the axe accessibility checks.
Manual testing confirms them on real devices and browsers.

## 3 · Session checklist (each tester, each session)

1. Note the build shown in the app footer and on `/readyz` (`build`).
2. Use only the assigned role and environment.
3. Do not enter real personal data or card numbers. Card flows are sandbox only.
4. Record start and end time.
5. For every unexpected result, file a bug (§4) with screenshots that contain no real data.

## 4 · Bug report form

Use `.github/ISSUE_TEMPLATE/beta-bug.yml`, or the same fields by email to the beta coordinator:
- environment and build
- role and account
- steps to reproduce
- expected result
- actual result
- severity (§5)
- screenshots or recording
- correlation id (shown in error messages and the `x-correlation-id` header)

## 5 · Severity, response and escalation

| Severity | Definition | Examples | First response | Target fix |
|---|---|---|---|---|
| **S1** | Data exposure across organisations, money wrong or lost, safety, or audit integrity | Wrong tenant data visible; double charge; audit chain fails | 1 h, any time; incident opened in the console | Hotfix or feature disabled the same day |
| **S2** | Core journey blocked for a role, no workaround | Cannot start or stop charging; reports fail for all sites | 4 working hours | 2 working days |
| **S3** | Degraded journey or wrong non-financial figure, with a workaround | One chart wrong; filter ignored | 1 working day | Next release |
| **S4** | Cosmetic, wording or minor accessibility | Typo; contrast (see audit A-25) | 3 working days | Backlog |

**Escalation path:**
1. Beta coordinator (REAP).
2. Engineering on call.
3. REAP technical lead.
4. For S1: REAP management, and the data-protection contact if personal data is involved (`docs/19-privacy.md`).

S1/S2 are opened as incidents in **Platform console → Incidents & security** so their timeline is kept.

## 6 · Acceptance criteria for leaving the closed beta

All of the following:
- every case in §2 passed on the release build;
- no open S1/S2;
- S3 has a dated plan;
- accessibility procedure (docs/27) done on Android and iOS devices;
- staging restore drill done (`scripts/db-*.sh`);
- audit chain verifies;
- reconciliation balanced for every beta day;
- REAP sign-off recorded.

## 7 · Support

- **Channels:** the beta coordinator's email and the in-app "Report an issue" flow. Driver issues go to the operator's Support inbox, linked to the session.
- **Hours:** working hours, with S1 at any time.
- **Data:** support staff see a driver's data only through the operator's own scope. Tropos staff need an approved, time-boxed support grant.
