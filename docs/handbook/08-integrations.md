# 8 · External integrations

**Nothing in this repository is connected to a real charger, inverter, vehicle, payment provider or identity provider.**
- Every integration below is **simulated**, **built and contract-tested against a synthetic counterpart**, or **planned**.
- The verification level of each one is recorded in the integration register (`packages/shared/src/integration-register.ts`; generated table in [docs/57 §3](../57-reference.md)).
- **Production refuses any integration below "Approved for production".**
- A live connection needs a written, authorised integration-test plan ([docs/06](../06-integrations.md)). Never enable one to "see if it works".

## 8.1 · Status summary

| Integration | Current status | Code | Detail |
|---|---|---|---|
| **Huawei FusionSolar** (northbound API) — the REAP facility | Synthetic contract tested | `integrations/energy/huawei.ts`, `test/huawei.test.ts` | [docs/45](../45-huawei-fusionsolar.md), [docs/56](../56-huawei-pilot-plan.md) |
| Huawei SmartLogger (Modbus TCP, local) | Planned | — | docs/45 §1 |
| SolarEdge Monitoring API | Implemented to the public specification; not verified on a live account | `integrations/energy/connectors.ts`, `services/energy-connectors.ts` | [docs/22](../22-vendor-integrations.md) |
| Victron VRM, Fronius (local), SunSpec Modbus | Simulated adapters through the common normaliser | `integrations/energy/vendors.ts` | docs/22, [docs/46](../46-energy-vendor-roadmap.md) |
| Deye / Sunsynk | Planned (official API programme unconfirmed) | simulated only | docs/46 |
| **CSV import** (any manufacturer) | **Approved for production** (Tropos-owned) | `modules/energy-import.ts` | [docs/53](../53-energy-data.md), [docs/73](../73-energy-pilot-onboarding.md) |
| **CitrineOS CSMS / OCPP 1.6J and 2.0.1** | Built to the CitrineOS source; ingestion tested with synthetic frames; never connected to a charger | `integrations/charging/citrineos.ts`, `ocpp.ts`, `services/csms.ts` | [docs/24](../24-ocpp-csms.md), [docs/48](../48-csms-integration.md) |
| Charger simulator | Simulation (demo, tests) | `integrations/charging/simulator.ts` | ADR-0005 |
| **Payments** (WiPay, PowerTranz / First Atlantic Commerce, bank gateways) | Planned: provider-neutral contract and sandbox simulator only | `integrations/payments/types.ts`, `sandbox.ts`, `modules/payments.ts`, `modules/recon-cases.ts` | [docs/21](../21-payments.md) |
| Vehicle telematics | Planned: simulated OEM adapter; consent model implemented | `integrations/vehicle/types.ts`, `consents` | [docs/23](../23-telematics.md) |
| **Identity provider** (OIDC + PKCE) | Contract tested against a mock identity provider in CI (staging and container smoke tests) | `auth/principal.ts`, `packages/api-client/src/auth.ts`, `tools/bff.mjs` | [docs/20](../20-environments.md) |
| Object storage (S3-compatible) | Implemented; local directory in development; S3 path untested against a real bucket | `storage/objects.ts`, `storage/scanner.ts` (ClamAV) | `.env.example` |
| Maps and routing (Driver) | Configuration only: no tile or routing provider is licensed; without one the map shows pins on a plain background and no route | `apps/driver/src/config/mapProviders.ts` | [docs/55](../55-driver-maps-offline.md) |
| Push notifications | In-app history implemented; push via Expo's push service only when `EXPO_ACCESS_TOKEN` is set (not configured) | `modules/driver.ts`, `notifications`, `push_tokens` | — |
| Error reports and alerts | Webhook endpoints configurable (`ERROR_REPORT_URL`, `ALERT_WEBHOOK_URL`); none configured | `obs/`, `services/monitor.ts` | [docs/58](../58-operations-runbook.md) |

## 8.2 · Moving from simulation to a verified integration (applies to all)

1. **Authorisation.** REAP approves a written integration-test plan naming the system, the account, read or write scope, the test window, the people involved and the rollback ([docs/06](../06-integrations.md)).
2. **Credentials.**
   - Store them only in the deployment's secret store.
   - Tropos references them by name (for example `secretRef env://NAME`).
   - Never put them in `.env.example`, the repository or `EXPO_PUBLIC_*`.
3. **Specification.** Obtain the vendor's current official documentation for the installed firmware or API version. Update the adapter and its synthetic contract test to match.
4. **Staging run, read-only first.**
   - Run read-only in staging against one consented account or site, for the period the register names (for example a two-week parallel run, or ±2 % parallel validation for Huawei, docs/56).
   - Compare against the vendor's own portal or meter.
5. **Evidence and register.** Record the evidence and raise the level in `packages/shared/src/integration-register.ts`, then run `npm run docs:generate`. Get review sign-off.
6. **Enable.** Switch the capability to `live` in the target deployment only, then monitor (freshness alerts, quota, error rates).
7. **Writes** (charger commands, payments) **come last**, behind their own approval. **Equipment control stays disabled.**

## 8.3 · Per-integration notes

### Huawei FusionSolar (REAP 200 kW AC / 223.2 kWp DC facility, planned)

| | |
|---|---|
| **Capabilities** | Read-only plant and device data (power, energy, alarms) through the northbound API, normalised to 15-minute intervals |
| **Configuration** | API host, northbound account, plant code, quota. All are secret references, none set |
| **Credentials needed** | A northbound API account created by the plant owner in FusionSolar |
| **Prerequisites** | The facility is commissioned; the *SmartPVMS Northbound Interface Reference* for the account's version; REAP authorisation |
| **Limitations** | Built from public sources; field names and limits are unverified. The facility is a planned project record with no telemetry |
| **Acceptance** | Parallel validation within ±2 % against the FusionSolar portal over the agreed period (docs/56). Gaps are shown as gaps; quota is respected |

### CitrineOS / OCPP

| | |
|---|---|
| **Capabilities** | Ingest OCPP-J frames mirrored by CitrineOS. Every frame is stored with its outcome; status, transactions and meter values are mapped to Tropos sessions; redelivery and out-of-order frames are handled; offline recovery |
| **Configuration** | CitrineOS endpoint and the message API credentials (none set) |
| **Prerequisites** | A staging CitrineOS instance; one authorised charger on a hardware-in-the-loop bench (HIL protocol, docs/48) |
| **Limitations** | Tropos sends nothing to chargers on this path. Remote start and stop go through the CSMS only after a separate approval |
| **Acceptance** | The HIL protocol in docs/48: start, stop, offline, redelivery and energy reconciliation cases pass on the bench |

### Payments

| | |
|---|---|
| **Capabilities** | Hosted checkout for wallet top-ups (card data stays with the provider); capture and refund through the outbox; signed webhooks; daily reconciliation; reconciliation cases for unknown outcomes; disputes |
| **Configuration** | Provider, merchant id, webhook secret (`PAYMENT_WEBHOOK_SECRET`) |
| **Prerequisites** | Choose a provider (WiPay, PowerTranz/FAC or a bank gateway); a sandbox merchant account; the official API documentation. The WiPay site was blocked from the development environment |
| **Limitations** | The sandbox `lookup` used by reconciliation cases is a simulation. Real settlement resolution needs the provider's verified lookup and settlement-report API. Who reconciles top-ups is an open decision (proposal P-1, `docs/phase6.3-progress.md`) |
| **Acceptance** | Provider sandbox: authorise, capture, refund, webhook replay and signature failure, settlement report matched, an unknown outcome resolved through a case; then a small live pilot with REAP's own card |

### Vehicle telematics

| | |
|---|---|
| **Capabilities** | State of charge and odometer under consent, for fleet readiness |
| **Prerequisites** | A VIN study of the target fleet; choice of an OEM or aggregator API; a data-processing agreement |
| **Limitations** | Simulated adapter only; no provider chosen |
| **Acceptance** | Readings for consented vehicles only; revocation stops collection immediately; freshness shown |

### Identity provider

| | |
|---|---|
| **Configuration** | `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID`; the redirect URIs of each app |
| **Prerequisites** | REAP's identity-provider tenant (for example Entra ID, Auth0 or Supabase Auth), with MFA for privileged roles |
| **Acceptance** | The staging smoke test against the real tenant: sign-in, refresh rotation, sign-out everywhere, MFA claim enforced for operators and administrators |

### Object storage, maps and notifications

| Integration | What it needs | Acceptance |
|---|---|---|
| Object storage | A private S3-compatible bucket (versioning on), access keys in the secret store, ClamAV reachable (`UPLOAD_SCANNER=clamav`) | Upload, scan, download and the backup drill's document check pass |
| Maps and routing | A tile provider REAP has a licence for, and a self-hosted or contracted OSRM-compatible router | Attribution shown; routes and arrival times only from the service; offline behaviour as in docs/55 |
| Push notifications | An Expo access token (or direct APNs/FCM), with REAP as the sender | Delivery to opted-in devices only; the in-app history always holds the message |
