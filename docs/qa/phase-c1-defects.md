# Phase C.1 defect register and Claude Code handoff

Environment: isolated synthetic PGlite, `AUTH_MODE=dev`, quantity checks in
`ENTITLEMENT_MODE=enforce`, actual HTTP over a loopback port. No production data,
payments, equipment or external services.

Reproduce Core issues with:

```sh
env -u DATABASE_URL -u TEST_DATABASE_URL -u PGLITE_DIR \
  node_modules/.bin/tsx scripts/qa/phase-c1-core.mts
```

The runner returns **exit 2** for reproduced outstanding expectations and writes
`generated-artifacts/phase-c1-http.json`. It does not modify backend architecture
or silently turn known failures into passing assertions.

## Outstanding Core issues for Claude Code

### COMM-01 — High — equipment asset quantity bypass

- **Reproduction:** create the synthetic Energy customer and manager; platform
  admin assigns `energy_per_site` with `limits: {site: 1, asset: 5, user: 2}`.
  Create one site and five devices: four 50 kW inverters plus the logger.
  Send a sixth `POST /v1/energy/sites/:id/devices` for a synthetic 10 kWh battery.
- **Expected:** 409 licensed-limit refusal, with no sixth asset created.
- **Observed:** 201; the sixth device is registered despite enforcement mode.
- **Resolution:** not changed here; backend commercial enforcement handoff.
  Inspect existing asset-creation paths and reuse the existing atomic entitlement
  machinery inside their transactions rather than introducing another system.
- **Verification:** independently reproduced over actual HTTP; evidence key
  `licensed-asset-limit`. Existing site-limit rejection still passes.

### COMM-02 — High — licensed user quantity bypass

- **Reproduction:** with the same subscription licensing two users, accept the
  customer admin and Energy manager invitations. Invite a third distinct
  synthetic user and call `POST /v1/invitations/accept`.
- **Expected:** licensed-user refusal, without creating a third licensed member.
  If the approved contract places the refusal at invitation creation instead,
  enforce and document that boundary consistently.
- **Observed:** invitation and acceptance succeed; acceptance returns 201.
- **Resolution:** not changed here. Claude should inspect invitation acceptance
  and direct membership creation, distinguishing a new distinct user from an
  additional role for an already licensed user. Reuse atomic tenant/user limits.
- **Verification:** actual HTTP evidence key `licensed-user-limit`.
  Every alternative membership-grant route was not separately exercised.

### COMM-03 — High — quantity entitlement does not enforce Energy product

- **Reproduction:** replace the new customer's Energy subscription with
  `fleet_per_vehicle`, no Energy bundle, and enough site units to avoid a
  quantity-limit failure. Keep the existing Energy-manager role and organisation
  product metadata. Submit a new Energy site.
- **Expected:** product-entitlement refusal (403/409/422 according to the approved
  contract) independently of role and quantity permission.
- **Observed:** `POST /v1/energy/sites` returns 201.
- **Resolution:** not changed here. Agree the product-entitlement contract and
  enforce it server-side using existing catalogue/capability machinery. Do not
  conflate an organisation's product flags or role with its paid entitlement.
- **Verification:** actual HTTP key `product-specific-entitlement`.
  This proves a commercial boundary gap for this creation path, not cross-tenant
  data access or unrestricted access to every product endpoint.

### POLICY-01 — Medium — expired trial permits new assets

- **Reproduction:** assign an Energy one-day trial with spare site units.
  Advance the test clock two days, reauthenticate and submit another site.
  Do not change trial dates directly in SQL.
- **Expected:** commercial-owner-approved policy for expired-trial creation.
- **Observed:** 201. The existing policy intentionally alerts without automatic
  suspension; no claim is made that a different commercial policy was agreed.
- **Resolution:** policy decision required before release. If new creation must
  stop, distinguish that from suspension or loss of access to historical records.
- **Verification:** actual HTTP key `expired-trial-policy`, marked **review**,
  not incorrectly reported as a confirmed security vulnerability.

### DATA-01 — High — synthetic KPI values labelled measured

- **Reproduction:** seeded Coral synthetic operating-site fixture, not the
  proposed REAP facility. Request
  `GET /v1/energy/sites/esite_coral_resort/performance?from=2026-11-20&to=2026-12-06`
  as the synthetic Energy manager. Open its client HTML report.
- **Expected:** synthetic readings are not individually labelled measured;
  API KPI provenance, report rows and overall data-basis warning agree.
- **Observed:** overall `dataBasis` is `synthetic`, while the non-null generation
  KPI's provenance is `measured`. The browser report screenshot likewise shows
  a synthetic cover chip but "Measured" in the Generation source cell.
- **Resolution:** not changed here; Core data-classification handoff for Claude.
  `sitePerformance` derives data basis from interval quality, but passes stored
  interval source into the KPI calculator without that synthetic classification.
  Align the source of truth for API, HTML and CSV rather than merely hiding the
  report label. Check mixed and missing channels too; do not alter numeric
  formulas or describe simulated inputs as physical readings.
- **Verification:** visible in the actual browser client-report screenshot and
  reproduced over actual HTTP, evidence key `synthetic-kpi-provenance`. The
  existing automated tests did not catch the contradiction. It blocks truthful
  customer reporting despite the global synthetic warning.

## Application defects addressed in this branch

| ID / severity | Reproduction / expected | Observed before fix | Resolution | Verification |
| --- | --- | --- | --- | --- |
| APP-01 / Medium | Register or edit a site with distinct DC and AC capacities; retain both. | No AC form field or payload value, although the API supports AC capacity. Browser reproduction failed looking for the AC field. | Added optional AC field, create/update payload and edit initial value; unknown AC remains absent rather than fabricated zero. | New browser regression registers 223.2 kWp / 200 kW AC and checks the planned-site display; final results in assessment. |
| APP-02 / Medium | Fail document, maintenance, inspection, warranty, history or scheduling reads; show failure and retry rather than successful emptiness. | Shared hook swallowed errors as null. Documents/maintenance could say no records; warranty/inspection could remain loading. Browser reproduction of failed document read had no alert/retry. | Distinct resource-bound loading/error/success state and retry controls across hook consumers. No previous resource data can be displayed as the next resource. | New browser outage/recovery tests for documents, warranty and maintenance; existing account/site-race regressions retained. |
| APP-03 / Low | Submit zero/invalid capacity or out-of-range coordinates/reference yield; prevent invalid request in the form. | Numeric fields were text inputs; invalid text/zero reached API validation instead of being caught by the form. | Numeric types, positive capacity bounds, coordinate bounds and reference-yield bounds. API validation remains authoritative. | Browser regression checks zero DC capacity is invalid before successful corrected registration. |
| APP-04 / Medium | Register a battery and retain its energy capacity separately from power rating. | The UI had only rated kW; no capacity input, submission or equipment-list display. | Added optional battery kWh input, numeric validation, payload and register display. | New regression stores/displays 10 kWh on a separate explicitly fictional bench, not the proposed REAP facility. |

### WORKFLOW-01 — Medium — planned nameplate registration requires API assistance

The existing UI deliberately hides Add equipment for uncommissioned sites, and
an existing regression explicitly requires that behaviour. The API does permit
nameplate registration. The proposed-facility journey therefore registered its
four inverters and logger through actual API requests, not through an unassisted
customer UI. This is an outstanding workflow limitation/product decision,
**not silently fixed by removing the planned-site guard**. Preserve the guard
until a restricted planned-nameplate workflow is approved. Battery UI testing
uses a separate small fictional bench with no telemetry, not a commissioned
version of REAP's proposed facility.

## Environment/test setup findings, not product defects

- The initial external privacy check carried a preview-access cookie. It was
  withdrawn, not counted as public exposure. A subsequent cookie-cleared external
  navigation was denied at Replit's private-app login gate.
- New-account browser fixtures initially attempted the OIDC BFF route while
  running the dev-profile Vite app. Corrected fixtures use the actual dev-login
  API and existing session store. Those setup failures are not product defects
  or evidence of a completed production customer sign-in journey.
- Opening the production-style Energy test server on 5175 can make Replit add an
  extra port mapping automatically. The port-consistency check catches that
  workspace change; restore the approved map after testing rather than changing
  the portal, weakening the check or publishing another port.
- A warranty-list outage test requires a site with equipment, because the card
  is intentionally absent otherwise. The fixture was corrected; the missing
  card in an equipment-free site was not counted as a product defect.

## Scope limits

This is not a full security certification, billing implementation or production
acceptance. No real identity-provider onboarding/MFA, real email delivery,
payment, live Huawei feed, commissioned facility, physical maintenance,
PostgreSQL RLS, multi-process restart/concurrency, backup restore, penetration
test, Safari/Firefox or physical-device run was completed here. Existing proxy
origin/redirect security regressions must remain intact.
