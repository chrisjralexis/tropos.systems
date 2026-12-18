# 74 · Tropos Energy: first-pilot pathway and acceptance checklist (Phase 6.5)

**Scope.** The first controlled Tropos Energy pilot, in two parts:
- REAP's own planned facility at **Conference, St Andrew**;
- one to three existing REAP clients (docs/68).

**Status (5 Dec 2026):** a plan. Nothing here is commissioned, connected or deployed.

**Related documents:**
- docs/68: programme and weekly plan;
- docs/73: onboarding by segment;
- docs/56: Huawei integration plan;
- docs/58 and docs/67: operations and deployment runbooks.

**How to read the checklist.**
- Every box is **evidence-based**: tick it only when the evidence named in the row exists.
- "Owner" is who does it:
  - **REAP** is the business;
  - **Eng** is the developer;
  - **Client** is the pilot client.

## 1 · The REAP facility (specification, not telemetry)

The specification is in `packages/shared/src/fixtures/reap-pilot.ts` (`REAP_CONFERENCE_PILOT`). The record `esite_reap_200kwac` is tested against it (`energy-pilot.test.ts`).

| Item | Value | Status |
|---|---|---|
| Location | Conference, St Andrew, Grenada | Coordinates approximate (parish) until surveyed |
| Capacity | 200 kW AC; 223.2 kWp DC (DC/AC ratio 1.116) | As described by REAP |
| Inverters | 4 × Huawei SUN2000-50KTL-M3 (50 kW AC each) | Serials are placeholders (`PLANNED-…`) |
| Data logger | Huawei SmartLogger3000A | Exact variant to confirm |
| Grid | 400/230 V, three-phase, 50 Hz | Connection agreement to confirm |
| Time zone · currency | America/Grenada · XCD | Configured |
| Lifecycle | **planned**: not commissioned, no telemetry, every adapter `none` | Tested: no KPIs are calculated for a planned site |

**To confirm before the pilot (REAP, from the as-built documents):**
- inverter and logger serials;
- revenue/export meter and CT ratio;
- module make and string layout;
- surveyed coordinates;
- commissioning date;
- FusionSolar plant code (after commissioning only).

## 2 · Pilot pathway

| Step | What | How in Tropos | Evidence | Today |
|---|---|---|---|---|
| 1 | Manual site onboarding | Energy → New site (or edit the planned record); onboarding card lists what is missing | Onboarding checklist complete | **Implemented, tested** (`energy-pilot`) |
| 2 | Equipment registration | Equipment tab: kind, manufacturer, model, serial, rating, warranty; serials unique per manufacturer | Register matches the as-built list | **Implemented, tested** |
| 3 | CSV generation imports | Data tab: check, then import; aliases accepted; line-numbered errors; nothing written on error | Import report kept with the source file | **Implemented, tested** (`energy-import`) |
| 4 | Independent data validation | Compare imported totals with the inverter or logger display and the meter for 3 sample days; record differences | Signed comparison sheet (±2 % target, docs/56) | **Procedure**: needs REAP staff |
| 5 | Maintenance tracking | Alarms → work orders → findings → customer confirmation; plans and assignments | One work order taken to closure | **Implemented, tested** |
| 6 | Client report generation | Reports tab: monthly report with provenance and methodology; acknowledgement or dispute | Client acknowledges a monthly report | **Implemented, tested** |
| 7 | Read-only Huawei integration | `huawei.fusionsolar` connector (read-only, hourly); credential in a secret manager | Integration-test plan approved; 7 days matched against the logger | **Implemented to unconfirmed vendor material (`pending_official_spec`); NOT tested live** |
| 8 | Monitoring reconciliation | Daily comparison of connector totals with logger and meter; gaps shown as missing, never zero | Reconciliation log for 4 weeks | **Procedure**; the comparison is manual |

**Manufacturer independence.**
- Energy uses one adapter contract for every manufacturer: 13 simulated adapters, and 2 read-only connectors (SolarEdge, Huawei).
- Every connector is held to one test contract (`connectors-contract.test.ts`):
  - read operations only;
  - no claim of live verification;
  - errors never echo the credential;
  - malformed data is rejected, not read as zero;
  - zero stays zero and missing stays missing.

## 3 · Acceptance checklist

| Area | Check | Owner | Evidence |
|---|---|---|---|
| **Site setup** | Site record has surveyed coordinates, AC/DC capacity, time zone, tariffs confirmed (`tariffs_confirmed`) | REAP, Eng | Screenshot of the site record; tariffs source |
| | Planned facility switched to operating only on the commissioning date | REAP | Commissioning certificate |
| **Equipment verification** | Every inverter, logger and meter registered with real serials and warranty dates | REAP | As-built list matches the register |
| **Data import** | At least 3 months of history imported (clients) or 14 days (REAP facility after commissioning) | Eng | Import reports, no unresolved errors |
| **Data integrity** | Imported totals within ±2 % of the logger or meter for 3 sample days | REAP | Comparison sheet |
| | Missing intervals shown as gaps; availability shown only with ≥95 % daylight coverage (Phase 6.5) | Eng | Data tab and KPI notes |
| | No synthetic data in a pilot organisation (records are `client` or `project`, not `synthetic`) | Eng | API `recordKind` check |
| **User permissions** | Each person has the narrowest role (manager, technician, client read-only); MFA for managers | REAP | Users and access list |
| | Cross-organisation access refused (automated isolation tests pass on the release) | Eng | CI run |
| **Maintenance workflows** | Alarm → work order → findings → customer confirmation done once end to end | REAP, Client | Work order history |
| **Reports** | A monthly report generated, reviewed by REAP, acknowledged or disputed by the client | REAP, Client | Acknowledgement record with report digest |
| | Savings shown as estimates until tariffs are confirmed; avoided emissions labelled non-official | Eng | Report text |
| **Backup and restoration** | Restore drill passed on the chosen provider (database and documents) | Eng | `scripts/backup-drill.mjs` output on that provider |
| **Incident handling** | Contacts, severity levels and response times agreed; one tabletop exercise | REAP, Eng | docs/58 §5 filled in |
| **Client acceptance** | Client signs the pilot terms and data agreement; names an owner contact | REAP, Client | Signed agreement |
| **Monitoring and support** | Uptime and error alerts reach a named person; support hours published | REAP, Eng | Alert test; support page |
| **Live integration validation** | Read-only credential issued by the owner; 7 days of connector data within ±2 % of the logger; quota respected; failure and recovery observed once | REAP, Eng | Integration-test report (docs/56) |

**The pilot is accepted** when every row has its evidence and the docs/68 §3 criteria hold.

**Not production-ready until then.** Today, Tropos Energy is implemented and tested with synthetic and imported data. No live vendor integration has been validated, and nothing is deployed.
