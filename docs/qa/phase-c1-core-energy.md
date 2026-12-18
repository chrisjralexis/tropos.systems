# Phase C.1 — Core and Energy functional QA

## Scope and status

Assessment started on 6 December 2026. This is an incremental functional
assessment, not a commercial-readiness certification. Preserve the existing
interfaces and architecture. Use synthetic accounts and data only; do not
connect equipment, accept payments, purchase services, publish, or merge main.

Core security and commercial enforcement defects must have reproducible evidence
for Claude Code. Compatible frontend/application fixes may be made here with
regression coverage. Do not introduce a replacement backend architecture.

## Committed baseline

- QA branch: `feature/tropos-replit-experience-qa`.
- Baseline commit: `810beb97d38c0aa6771366e770289967c2c26c12`.
- Restarted the existing isolated demo against that commit.
- Runtime `/demo/status` reported `810beb97d38c`, `dirty: false`, on
  `2026-12-06T15:32:54.323Z`.
- Operations, Energy, Driver, Transition and Core API all reported available.
- No changes to the Experience Centre or application interfaces were needed.

## Preview access control

The owner previously confirmed **Networking → Private preview** was enabled.
The setting itself was not independently inspected or changed.

An external browser initially reached the portal, but its supposedly fresh
context already contained a preview-access cookie. That observation was withdrawn
as evidence of unauthenticated access. The demo was stopped as a precaution.
No public-exposure conclusion is supported by that initial result.

After clearing cookies in that disposable context without reading cookie values,
a fresh navigation to `/start.html` redirected to Replit's login page. The page
stated **"Log in to access a private app"** and did not show Tropos content.
This independently verifies refusal of an unauthenticated browser request.
No numeric HTTP denial status was captured; evidence is the redirect and login
page. The demo was stopped during this gate check.

## Synthetic customer scenario

Represent the proposed REAP facility as **planned, not commissioned and not
connected to live telemetry**: 200 kW AC / 223.2 kWp DC, four Huawei
SUN2000-50KTL-M3 inverters and a SmartLogger3000A.

Any numerical exercise must use explicitly synthetic input and distinguish a
hypothetical operating scenario from the proposed facility's actual status.
Do not invent live generation or commissioning evidence.

## Tropos Core functional assessment

The dedicated runner uses **actual HTTP requests**, not just Hono's in-process
`app.request`. It binds an ephemeral loopback port, creates an isolated synthetic
database, explicitly enables entitlement enforcement, and does not inherit
`DATABASE_URL`. Credentials and invitation/session tokens stay in memory and are
not included in the evidence JSON.

Evidence: `generated-artifacts/phase-c1-http.json`: **55 checks: 50 passed,
3 reproduced commercial enforcement issues, 1 data-provenance issue,
1 policy review**. Exit status **2**
deliberately indicates outstanding expectations, not a clean pass.

| Area | Evidence and conclusion |
| --- | --- |
| Authentication | Unauthenticated requests and malformed bearer tokens refused; synthetic logins exercised. |
| Sessions | Session start and positive access, rotating refresh and positive rotated access, refresh-token reuse revocation, logout and post-logout denial exercised. |
| Organisation switching | An authorised manager switched between Coral and Harbour subscriptions; each response selected the requested tenant. A forged REAP selection was refused. |
| Tenant isolation | New customer could read its own site; an unrelated customer received 404. Cross-tenant invitations and customer access to platform organisation administration were refused. |
| Organisation/user administration | Created a new customer organisation and accepted its admin invitation; reused invitation refused; invited an Energy manager; deactivated and reactivated that account, verifying denial while inactive. |
| Subscription assignment | Customer self-assignment refused; platform administrator assigned a synthetic annual Energy subscription. No prices, purchase or payment were created. |
| Licensed quantities | A second site was refused at the site limit. A sixth device was accepted against five licensed assets, and a third user was accepted against two licensed users: both outstanding. |
| Product entitlement | A new Energy site was accepted after replacing Energy with the fleet-only subscription, despite enforcing quantity limits: outstanding. |
| Trial expiry | Advanced the injected clock two days after starting a one-day trial, without modifying subscription dates in SQL. New-site creation still returned 201. Existing policy avoids automatic suspension; commercial approval of this behaviour remains necessary. |
| Synthetic KPI provenance | An independent HTTP check and visual report review found synthetic generation labelled measured inside a report whose cover correctly says synthetic. Outstanding Core data-classification defect; not masked with a frontend-only label. |
| API errors | Invalid/missing authentication, malformed JSON, unknown route, duplicate/used invitation and forbidden actions returned explicit errors. This is not a fuzzing or load test. |
| Persistence/recovery | Created records through HTTP; closed the API/database; reopened file-backed PGlite without reseeding; the site remained readable. This is a fresh application/database instance **in the same Node process**, not a host crash, hard kill, backup restore or multi-process recovery test. |

The existing isolated baseline also passed **151 tests across 15 files**, covering
Core/organisation/security/subscription and Energy behaviour. These supplement,
rather than replace, the HTTP checks. PGlite results do not certify PostgreSQL
row-level security or multi-instance concurrency.

### Existing proxy security fix

Reviewed the shared API proxy and Vite middleware without changing them. Target
validation runs before body forwarding or credential attachment: it refuses
authority-like paths, backslashes/control characters, foreign origins, embedded
credentials and unsupported upstream protocols. Both API forwarding and BFF
session exchange refuse redirects. The built servers and Vite use the same
proxy policy. Existing proxy-origin/redirect and BFF regressions were retained;
the repository's 38 script checks passed. This focused review is not a fresh
dependency audit, SAST run or penetration test. Earlier install-advisory
limitations remain in the [environment assessment](replit-environment-assessment.md).

### Reproduce the Core evidence

```sh
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c1-core.mts
```

The runner creates and removes only its own temporary synthetic database/object
directories under `generated-artifacts/`. It never resets an attached database.
See [the defect register and Claude handoff](phase-c1-defects.md).

## Tropos Energy functional assessment

The existing **24 Energy browser journeys passed** before remediation. They
exercised the actual app and Core service, including a production-style Energy
server for report sign-off; selected failure cases intentionally intercept a
request to reproduce outages or race conditions.

| Requested area | Evidence and limits |
| --- | --- |
| Portfolio/monitoring | Portfolio and site views, provenance, missing telemetry, planned-site states, performance/time-resolution changes and account/site transitions exercised. |
| Site creation/onboarding | New customer/site created through HTTP; derived onboarding checklist read. Additional browser regression covers planned site registration with both DC and AC capacity. |
| Equipment/inverters/batteries | Registered four 50 kW Huawei inverters and the logger through HTTP for the new planned site. The excess-device test registered a synthetic 10 kWh battery and exposed the quota bypass. Additional browser regression covers battery capacity on a separate fictional test bench, not the proposed plant; it does not connect equipment. |
| CSV import | Existing browser journeys checked, imported and rejected invalid CSV, including check invalidation after settings changed. The proposed-facility trace used **dry-run only** and wrote zero telemetry. |
| Generation/consumption/calculations | Existing API/domain coverage plus two new independent arithmetic tests; known values and missing-channel cases are specified below. |
| Completeness/freshness | Existing Energy integrity coverage checks channel gaps, provenance, daylight/time-zone treatment, missing telemetry and planned-site suppression; browser views expose freshness/provenance. No live-feed timing was tested. |
| Alarms/maintenance/work orders | Existing browser journeys raised and closed work orders, linked corrective work to alarms and confirmed completed maintenance. New-customer HTTP trace created a preventive plan and advanced a synthetic tabletop work order through scheduled/in-progress/done. |
| Technical inspections/findings | Existing browser recorded thermography, flagged low irradiance, added a finding and accepted minor risk. New customer also created an explicitly synthetic electrical inspection and finding through HTTP. |
| Warranties | Existing API coverage exercises claims, lifecycle rules and replacement. Browser coverage opens the warranty/document section; the new regression specifically tests list failure and retry, not every warranty action from the UI. |
| Client reports | Existing browser opened reports with methodology and exercised sign-off/dispute/supersession through the built server. New customer obtained a monthly-period planned-site report and scheduled a monthly report. Manual screenshot review additionally caught synthetic KPI rows incorrectly labelled measured; DATA-01 remains outstanding. |
| Documents | Browser uploaded/downloaded files and refused mismatched file content. New customer uploaded and downloaded identical synthetic planning-document bytes over HTTP. |
| Solar intelligence | Existing browser tests verify licence-based withholding, modelled labelling, gaps and user-supplied estimation. Cleared modelled-data responses were fixtures, not evidence of a live external data-provider integration. |
| Customer permissions | Existing technician site restriction/no-financial-figures journey, account-switch isolation, Core cross-tenant negatives and new customer/manager permissions exercised. Not an exhaustive role-by-endpoint matrix. |
| Responsive/accessibility | Existing tablet deep-link/back-navigation and serious/critical accessibility checks passed. New 390×844 phone and 768×1024 tablet checks exercised site forms, planned-site documents and a separate fictional battery form, with no page-level horizontal overflow. Browser emulation is not a physical device test. |

### Independent calculation checks

These are **pure synthetic arithmetic fixtures**, not telemetry imported to the
proposed plant. A 223.2 kWp numerical example has 48 daylight quarters each with
10 kWh generated, 8 consumed and 2 exported, plus 48 night quarters each with
4 kWh consumed/imported. Assumed irradiation totals 5 kWh/m²; no real irradiation
measurement or output is asserted.

| Quantity | Independently calculated expectation |
| --- | --- |
| Generation / consumption | 480 / 576 kWh; balanced with 192 imported and 96 exported |
| Specific yield | 480 ÷ 223.2 = 2.15 kWh/kWp after display rounding |
| Performance ratio | (480 ÷ 223.2) ÷ 5 × 100 = 43.01%, based on the assumed inputs |
| Self-consumption | (480 − 96) ÷ 480 × 100 = 80% |
| Savings | 384 × 80 + 96 × 20 = 32,640 minor currency units, not 32,640 major units |
| Peak demand / completeness | 8 kWh ÷ 0.25 h = 32 kW / 100% |

Both new arithmetic tests passed. They also verify that missing irradiation
withholds performance ratio, missing export withholds savings/self-consumption,
an independent import channel remains available, and estimated inputs are not
labelled measured. The numerical tariffs are assumptions, not customer rates or
verified financial savings.

## Commercial customer journey

The trace used a **new isolated synthetic solar-owning organisation**, not merely
the existing portfolio manager. The proposed-site record remained uncommissioned.

1. **Purchase/agreement:** no self-service purchase or real payment. Tropos plans
   contain no prices; a platform administrator manually assigns the subscription
   with a fictional agreement reference. An external commercial agreement and
   approved invoicing process are still required.
2. **Organisation/account:** created the organisation, accepted its admin
   invitation and invited/accepted an Energy manager through actual APIs.
   Developer fixture setup was required: custom accounts are absent from the
   fixed dev-persona picker. Browser fixtures use real dev-login and the existing
   browser token store; this does **not** verify production OIDC/email onboarding.
3. **Site:** created the planned 200 kW AC / 223.2 kWp DC facility, without a
   commissioning date. AC entry was missing from the original UI and was added.
4. **Equipment:** registered four Huawei SUN2000-50KTL-M3 inverters and a
   SmartLogger3000A using explicit planned/synthetic placeholder serials. No live
   telemetry adapter was connected. The UI intentionally hides Add equipment for
   planned sites; that existing guard and its regression were preserved. Planned
   equipment registration therefore remains API/developer-assisted, pending a
   product decision about allowing a restricted nameplate workflow.
5. **Data/monitoring:** validated a synthetic CSV in dry-run mode, with zero
   writes. Commissioning evidence, as-built serials, an authorised provider
   integration and actual measurements are prerequisites for truthful live
   monitoring. Existing synthetic operating-site tests cover actual CSV writes;
   the proposed facility was **not** made operational to satisfy a test.
6. **Maintenance/inspection:** created a preventive plan, synthetic tabletop work
   order and electrical inspection/finding. These are explicitly test records,
   not evidence of actual field work or plant faults.
7. **Documents/reporting:** uploaded/downloaded a synthetic planning note,
   obtained an HTML client report for a monthly-period selection and scheduled
   monthly reporting. The period was 1–6 December, not a verified complete month.
   Scheduled document generation/delivery over time was not waited for; email
   delivery is disabled, and no report was sent externally.

**Conclusion:** a useful developer-assisted functional journey was traced.
An unassisted production purchase → customer sign-in → commissioned monitoring
journey was **not** demonstrated. No direct SQL mutation was needed for the new
customer journey; synthetic fixture seeding, test-clock injection, API-driven
setup and browser test-session setup were developer interventions.

## Remediation and readiness

See [the defect register](phase-c1-defects.md) for severity, reproduction, expected
and observed behaviour, resolution and verification.

Compatible application fixes preserve the design and backend architecture:

- AC capacity is entered, submitted and retained in site create/edit forms.
- Numeric site inputs use browser validation consistent with API ranges.
- Data lists distinguish loading, successful empty results and failure, with
  explicit retry controls; stale results cannot replace another resource.
- Battery capacity can be entered, stored and displayed instead of being lost.
  Browser coverage uses a separate fictional bench; the proposed facility
  retains its existing planned-site restrictions.

**Not commercially ready:** three reproduced commercial enforcement gaps and a
synthetic-KPI provenance defect remain.
Trial-expiry policy, production identity onboarding, agreement/invoicing process,
PostgreSQL RLS/concurrency, external integrations and real operational acceptance
also require verification or approval. Passing tests do not remove those gates.

## Close-out verification

- Final Energy browser run: **30 passed, zero failed/skipped/flaky**, Chromium,
  including six new Phase C.1 regressions/responsive checks. Existing planned-site
  restrictions and all 24 original Energy tests remain intact.
- Energy production bundle build passed.
- Independent arithmetic tests: **2 passed**.
- Actual HTTP assessment: **50 passed, 4 issues, 1 policy review**; all new-customer
  document/maintenance/inspection/report steps completed without a harness error.
- Full `npm run check`: **passed**, including documentation/contract checks,
  secret checks, script regressions, all workspace type checks and unit tests.
  Core: **549 passed, 2 skipped**; shared: **96 passed**, including the two new
  arithmetic cases. The PostgreSQL-dependent skips are not claimed as passes.
  The separate HTTP assessment deliberately remains non-zero for its four
  outstanding findings; it is not hidden by the passing existing suite.
- Evidence JSON/logs: `generated-artifacts/phase-c1-browser.json`,
  `phase-c1-browser.log`, `phase-c1-http.json`, `phase-c1-core-baseline.log`,
  `phase-c1-check.log` and `phase-c1-energy-build.log`.
- Phone/tablet screenshots: `generated-artifacts/phase-c1-energy-phone.png` and
  `phase-c1-energy-tablet.png`. Per-workflow screenshots are under
  `generated-artifacts/phase-c1-browser/`. Private-access screenshots remain
  local-only and are excluded from the public handover.
- Browser tests briefly added an automatic 5175 test-port mapping. After the
  test servers exited, that mapping repeatedly reappeared even with no listener.
  Replit's documented per-port exclusion is now explicit: 5175 has `localPort`
  but no `externalPort`. A regression checks this, and the five approved external
  mappings still match the portal and handbook. Neither Private preview nor
  global forwarding preferences was changed. This networking-only follow-up
  leaves the application source and its passing functional tests unchanged.

Final checkpoint references are supplied with the handoff. After committing,
the normal private demo is restarted and its clean commit/health response is
archived as `generated-artifacts/phase-c1-runtime.json`; that is runtime evidence,
not merely the checkout's Git reference. Test customer databases were isolated
and removed, while the normal demo continues to use fresh in-memory synthetic
PGlite. Restarting the normal demo discards its interactive changes.

No publish, merge, purchase, real equipment connection or main-branch change is
authorised by this assessment.

## Recommendation for Phase C.2

Proceed next with **Tropos Operations functional QA in the same private,
synthetic environment**, not a commercial release. Cover charge operations,
fleet/admin workflows, licensed charger/vehicle creation, role/tenant boundaries,
failure handling and responsive behaviour. Give Claude Code the three reproduced
Core commercial enforcement issues now; retest the same HTTP evidence after
their fixes and before any commercial go-live decision. Do not redesign the
ecosystem or replace the backend architecture. Include the additional synthetic
KPI/report provenance defect in that handoff; a global sandbox warning does not
make an incorrect "Measured" row label acceptable.
