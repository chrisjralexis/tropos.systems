# C.9R · First live Tropos Energy pilot pack (C.9A preparation)

**Status: prepared, not started.** No customer has been contacted, onboarded or sent anything; no manufacturer
integration is active; no price is validated. Everything here waits for Gate P ([owner decisions](owner-action-register.md)).
Earlier references: [C.9A plan](c9a-live-energy-pilot-plan.md), [87 live pilot package](../87-live-energy-pilot-package.md),
[91 pilot packages](../91-pilot-packages.md), [95 integration activation register](../95-integration-activation-register.md).

**Decisions, agreement outline, consent form, data schedule, leaving: [108](../108-first-pilot-review-package.md)** (C.10.8, draft).

## 1. Scope (F1)

Two or three **operating** installations owned by consenting customers: read-only monitoring, historical import where
available, existing engineering records, maintenance and inspection workflows, controlled customer reporting,
structured feedback. **Entry criteria:** Gates C (staging accepted) and P decisions made; customer consent and pilot
agreement signed (OA-15, OA-20); named REAP engineer and support contact; approval matrix (OA-C963-01) and retention
policy (OA-C963-02) approved. **Exit criteria:** §6 protocol passed for every site; at least one monthly report
reviewed, issued and acknowledged in Tropos; no unresolved security incident; feedback recorded.

## 2. Reference project protection (F2)

The **REAP Conference** installation (Conference, St. Andrew, Grenada; 200 kW AC; 223.2 kWp DC; 4 × Huawei
SUN2000-50KTL-M3; SmartLogger3000A) is **planned, not operational**. Tropos keeps it permanently registered as planned:
no generation, revenue or commissioning is attributed to it. The pilot does **not** depend on it. Commissioning
demonstrations use the separate fictional facility `esite_sample_fictional`.

## 3. Customer onboarding record (F3)

| Section | Fields | Where in Tropos |
|---|---|---|
| Customer | Legal name, organisation, billing contact (outside Tropos) | Organisation (tenant) |
| Authorised contacts | Names, roles, e-mail; who may see financial figures (full vs restricted reports) | Invitations; roles `energy_owner` / restricted |
| Installation | Name, address/parish, coordinates, timezone, segment | Energy site |
| Capacity | DC kWp, AC kW, storage kWh | Site and devices |
| Equipment inventory | Each inverter, logger, meter, battery: manufacturer, model, **serial** (one record per unit) | Devices |
| Commissioning history | Commissioning record or legacy attestation with evidence (scanned) | Setup & commissioning |
| Monitoring platform | Vendor portal, account owner, plant id | Integration connection (off until authorised) |
| Metering | Revenue meter, CT ratios, export meter | Devices; notes |
| Tariff assumptions | Tariff, source, date | Site tariff (with source) |
| Data access | Customer's written permission; read-only scope | Reporting consent; integration record |
| Historical data | Period available, format (portal export CSV) | CSV import (§5) |
| Reporting | Report kinds, frequency, recipients | Report schedules (drafts only) |
| Maintenance and inspection | Responsibilities, warranty requirements, inspection frequency | Maintenance plans, work orders |
| Customer consent | Signed pilot agreement (outside Tropos) and in-product consent | Consent screen |
| Incident escalation | Customer contact, REAP contact | Outside Tropos (incident list) |
| Commercial feedback | §9 interview | Outside Tropos |

## 4. Huawei FusionSolar northbound readiness (F4)

Built: a read-only adapter tested against contract fixtures only. **Never tested against a live account.**

| Topic | Requirement |
|---|---|
| Vendor access | Northbound API account requested by the plant owner (or installer) from Huawei; terms accepted by the owner |
| Account | A dedicated read-only northbound user per customer; not the customer's personal login |
| Plant mapping | Plant code ↔ Tropos site (`scope_ref`) recorded and checked against capacity |
| Device mapping | Inverter serials in the portal ↔ Tropos device serials |
| Interval | 5- or 15-minute energy; Tropos stores 15-minute intervals |
| Timezone | Plant timezone recorded; local calendar used for days |
| Rate limits | Vendor daily call quota; the poller backs off (exponential, max 6 h) and stops for the day when rate-limited |
| Credential storage | Not stored in the database: the connection holds a reference `env://NAME`, read from the environment's secret store (Dokploy) at call time; never logged. Supports a primary and a next credential for rotation |
| Error handling | Auth failure stops polling until an operator re-enables; failures counted; stale data alert after 3 missed intervals |
| Completeness | Missing intervals stay missing (never zero); vendor values never overwrite measured connector data of higher rank |
| Revocation | Delete the connection; revoke the northbound user in the portal |
| Kill switch | `ENERGY_CONNECTORS=off` stops every connector at once |
| Reconciliation | Daily comparison with the portal (§6) |
| Activation | Only after OA-20 and the activation checklist in [95](../95-integration-activation-register.md); `ALLOW_UNVERIFIED_CONNECTORS` stays off in production |

## 5. CSV fallback (F5) — verified

Tested (`services/core-api/test/energy-import.test.ts`): valid 15-minute and hourly files; **duplicate intervals**
rejected; **missing** cells stored as missing, not zero; **invalid timestamps** and misaligned rows rejected with line
numbers; **negative** interval values rejected; cumulative registers differenced, a drop treated as a reset (missing);
**unexpected or unit-suffixed headers** (e.g. `generation_wh`) reported as ignored, never converted; since C.10.8 also refused: a comma that can be read in two ways, a day or hour that does not exist, a time in the future, more than the panels can produce; site timezone or
explicit offsets honoured; **a file with any bad row writes nothing**; **repeated uploads** change nothing;
changed values are recorded as corrections, never duplicates; connector-measured intervals never overwritten; provenance `csv_import`, `reported`
(15-minute) or `calculated` (hourly split). Other organisations cannot import; technicians cannot import.

**Owner instructions:** export daily or 15-minute energy (kWh) from the vendor portal; keep the header
`timestamp,generation_kwh` (optional `consumption_kwh`, `grid_import_kwh`, `grid_export_kwh`, `battery_charge_kwh`,
`battery_discharge_kwh`, `poa_irradiation`); timestamps in the site's local time or with an offset; leave unknown
values **empty**. Energy → site → Data & integrations → Import: press **Check file** first, read the report, then
press **Import**. Example (synthetic): [sample-synthetic-15min-generation.csv](../pilot/sample-synthetic-15min-generation.csv).

## 6. Fourteen-day validation protocol (F6)

Unchanged acceptance: 14 consecutive days of parallel monitoring; daily generation within **2 %** of the reference
portal or every material difference explained; no duplicate intervals; no fabricated readings; missing data
distinguished from zero; correct local calendar; provenance shown; engineering review; customer feedback recorded; no
security incident. Record: [fourteen-day-reconciliation-template.csv](../pilot/fourteen-day-reconciliation-template.csv)
(site, date, Tropos kWh, portal kWh, absolute and percentage difference, completeness, exceptions, explanation,
reviewer, resolution). The template contains no results.
`scripts/pilot-reconcile.mjs` fills it from two files; the whole procedure was [rehearsed with synthetic customers](c10.8-synthetic-pilot.md) (C.10.8).

## 7. Pilot deliverables (F7)

| # | Deliverable | Produced with |
|---|---|---|
| 1 | Asset onboarding record | §3 |
| 2 | Equipment inventory | Devices (one record per unit) |
| 3 | Initial data-quality assessment | Data quality view; import report |
| 4 | Historical monitoring reconciliation | CSV import + §6 record |
| 5 | Fourteen-day parallel-monitoring record | §6 template |
| 6 | Engineering attention register | Portfolio attention queue |
| 7 | Maintenance and inspection register | Maintenance workspace; inspections |
| 8 | Monthly performance report | Controlled report draft |
| 9 | Controlled review and issuance | Two-person approval per the approved matrix |
| 10 | Customer acknowledgement | In Tropos (explicit accept or dispute) |
| 11 | Pilot acceptance record | Signed by the customer and REAP (outside Tropos) |
| 12 | Commercial feedback summary | §9 |

No real report is issued during synthetic testing; schedules only create drafts.

## 8. Proposed offerings and unit economics (G1, G2)

Proposed, **not approved** packages; prices are not set:

| Offering | Contents | Revenue type |
|---|---|---|
| **Tropos Energy Monitor** | Monitoring, performance visibility, data quality, engineering attention, customer dashboard, basic history | Software subscription (ARR) |
| **Tropos Energy Asset Management** | Monitor + engineering review, maintenance coordination, controlled reporting, support, periodic assessment | Subscription + recurring managed services (separate lines) |
| **REAP Engineering and Asset Assurance** | UAV and thermal inspections, diagnostics, commissioning assessments, corrective-action verification, investigations | Professional services (per job), never ARR |

Assumptions register: [unit-economics-assumptions.csv](../pilot/unit-economics-assumptions.csv) (volumes, prices,
hours, costs, formulas for ARR, services revenue, gross margin and break-even; every value blank for REAP). One-off
installation revenue is never counted as ARR. Infrastructure cost scenarios: [runbook §7](c9r-staging-runbook.md#7-infrastructure-budget-scenarios-c4--usd-per-month-infrastructure-only-before-tax).

**Positioning (G3), without superiority claims:** Caribbean-oriented distributed energy management; multi-manufacturer
potential (one adapter built, others planned); engineering service delivery by REAP's field team; controlled,
two-person reporting; maintenance and inspection management; renewable assets and charging on one platform;
institutional governance capability. The pilot is meant to show which of these customers value.

## 9. Customer discovery guide (G4) — for the owner's conversations; no contact made

1. Which monitoring platform do you use today, and who looks at it, how often?
2. What frustrates you about it (missing data, alarms, access, reports)?
3. Which technical reports do you need, for whom (management, financier, insurer), and how often?
4. Who maintains the system today, under what arrangement?
5. What do your equipment warranties require (inspections, records)?
6. Which inspections do you need (visual, thermal, electrical), and how often?
7. Which financial figures matter to you (savings, export income), and who may see them?
8. What concerns do you have about sharing data access with REAP?
9. How would you like support to work (hours, channels, response expectations)?
10. Would you pay for monitoring alone? For managed engineering services? What would make either worth it?
11. What would your procurement or approval process for this look like?

Record answers outside Tropos; summarise in deliverable 12.
