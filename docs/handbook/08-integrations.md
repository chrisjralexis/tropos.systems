# 8 · External integrations

**Nothing in this repository is connected to a real charger, inverter, vehicle, payment provider or identity provider.**
- Every integration below is **simulated**, **built and contract-tested against a synthetic counterpart**, or **planned**.
- The verification level of each one is recorded in the integration register (`packages/shared/src/integration-register.ts`; generated table in [docs/57 §3](../57-reference.md)). Who has to approve which step before it is switched on: [docs/95](../95-integration-activation-register.md).
- **Production refuses any integration below "Approved for production".**
- A live connection needs a written, authorised integration-test plan ([docs/06](../06-integrations.md)). Never enable one to "see if it works".

## 8.1 · Status summary

| Integration | Current status | Code | Detail |
|---|---|---|---|
| **Huawei FusionSolar** (northbound API) — the REAP facility | Synthetic contract tested | `integrations/energy/huawei.ts`, `test/huawei.test.ts` | [docs/45](../45-huawei-fusionsolar.md), [docs/56](../56-huawei-pilot-plan.md) |
| Huawei SmartLogger (Modbus TCP, local) | Planned: the read-only gateway exists ([Edge](products/edge.md)); there is no profile, because the manufacturer's document for the firmware is missing | — | docs/45 §1 |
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
| Edge gateway (Modbus TCP, read only) | Laboratory alpha against a synthetic simulator | `services/edge-agent`, `modules/edge.ts` | [Edge](products/edge.md) |
| Public statistics, solar resource, public chargers | World Bank: snapshot checked and loadable. NASA POWER and Open Charge Map: built, no live data retrieved | `services/public-data*.ts` | [public-data](../public-data/README.md) |
| AI provider | Built against a mock server; off | `services/ai-anthropic.ts` | [Intelligence](products/intelligence.md) |
| E-mail | SMTP adapter tested against a pretend server; off | `services/messages.ts` | [docs/94](../94-identity-and-email-activation.md) |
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

## 8.3 · Building and testing an integration

You can write and test an adapter completely without an account, a device or a network. What you may **not** do without the
steps of §8.2 is connect it.

**The same five things every time:**

1. **Read the manufacturer's document** for the version in use. Put its name, version and date in the header of the adapter. No document, no adapter: never guess an address, a field or a unit.
2. **Implement the interface** beside the existing ones in `services/core-api/src/integrations/`. If the interface does not fit, change the interface, not the rules of the product.
3. **Take the network as a parameter** (`fetchImpl`, `fetch`), so that a test can stand in for the other side. Record nothing from a real account in the repository; write the answers by hand from the document.
4. **Pass the contract test** of its kind, then write tests for what is special about this provider.
5. **Register it honestly:** an entry in `packages/shared/src/integration-register.ts` with level, evidence and what is missing; then `npm run docs:generate`. The level decides where it may run.

**What every contract test asks:** is it read-only where it must be? Does a refused password, a limit or a lost connection get its own
name, without the password in the message? Is something unreadable an error and not a zero? Is a lost answer *unknown* and not
*done*?

### Inverter and monitoring platforms (cloud)

| | |
|---|---|
| **Interface** | `ReadOnlyConnector` in `integrations/energy/connectors.ts` (`fetchWindow`, `normalise`); payload to intervals in `vendors.ts` |
| **Copy from** | `solarEdge`: simplest. `huawei.ts`: session, limits per interface, several devices |
| **Add it to** | `CONNECTORS` and `ADAPTERS`. The contract tests then run for it by themselves |
| **Tests** | `connectors-contract.test.ts`, `vendors.test.ts`; model for a complete one: `huawei.test.ts` (synthetic server), `integrations.test.ts` (polling, limits, a second password, other organisations) |
| **Mind** | Local time or UTC? Power or energy? Counter or amount per period? A missing value is `null`. Stay below the daily limit |
| **Settings** | `ENERGY_CONNECTORS` (off), base address, the **name** of the secret in the connection (`env://NAME`), never the secret |

### An equipment profile (Edge)

| | |
|---|---|
| **What it is** | Data, not code: a row in `edge_profiles`, added by a migration, never changed afterwards. A correction is a new version |
| **Copy from** | `synthetic.inverter@1` in migration `0080_edge_gateways.sql`; the schema is `Profile` in `packages/edge-protocol` |
| **Say where it comes from** | `source_document`: manufacturer, title, version, pages; `firmware`: the range the document covers |
| **Tests** | `integration-contracts.test.ts` checks every row in the table. Add registers of your profile to a simulator and run the agent against it, as `services/edge-agent/test/integration.test.ts` does |
| **Order of trust** | `documentation_reviewed` → `bench_tested` ([laboratory plan](../100-c9h-edge-laboratory-plan.md)) → `field_validated` → `approved_commercial`. Each step needs evidence; none can be skipped |
| **Mind** | Word order, sign, scale and the raw values that mean "not available". Reading functions only: writing is refused in code |

### Chargers

| | |
|---|---|
| **Interface** | `ChargingAdapter` in `integrations/charging/types.ts` (orders); events arrive through `services/csms.ts` |
| **Copy from** | `citrineos.ts`, built from the source code of CitrineOS. Tropos does not speak OCPP to a charger itself; a charging back-end does ([ADR-0006](../adr/0006-ocpp-csms.md)) |
| **Try it** | `node scripts/ocpp-sim.mjs` plays a charger; `scripts/hil-verify.mjs` checks a bench test ([docs/48](../48-csms-integration.md)) |
| **Tests** | `integration-contracts.test.ts` (an adapter that gets no answer says `timeout`, never `accepted`), `csms.test.ts` (order, repetition, offline, late end) |
| **Settings** | `CHARGING_ADAPTER`, `CITRINEOS_*`, `CSMS_INGEST_TOKEN_CITRINEOS`, `ALLOW_UNVERIFIED_CSMS` (refused in production) |

### Payment providers

| | |
|---|---|
| **Interface** | `PaymentProvider` in `integrations/payments/types.ts`; its header lists the rules |
| **Copy from** | `sandbox.ts` |
| **Tests** | `paymentProviderContract` in `integration-contracts.test.ts`: call it with your adapter and a stand-in for the provider. Then `payments.test.ts`, `recon-cases.test.ts` |
| **Mind** | Card data never reaches Tropos. Every message is signed and checked before it is read. Amounts are whole cents with a currency. A lost answer is unknown: a person settles it from the provider's evidence |
| **Settings** | `CAP_PAYMENTS=live` is **refused by the present release**. Allowing it is part of the work and needs the owner's decision (D-4) |

### Identity provider

No code is needed for a provider that speaks OpenID Connect. Configure `AUTH_MODE=oidc` and `OIDC_*`, register the addresses of each
application, require a second factor for privileged roles ([docs/94](../94-identity-and-email-activation.md)).

- **Try it without one:** `scripts/mock-idp.mjs` is a small provider for tests; `npm run test:e2e:oidc` signs in through it in a browser.
- **Check the real one:** `node services/core-api/dist/cli.mjs verify` and the [staging guide](../78-staging-setup-guide.md).
- **Mind:** does it send `email` **and** `email_verified`? Which claim says that a second factor was used (`amr`)?

### Vehicle data, public data, AI, e-mail

| Kind | Interface and example | Contract and tests | Special |
|---|---|---|---|
| Vehicle data | `TelematicsProvider`, `integrations/vehicle/types.ts` | `telematics.test.ts` | Only with the driver's consent, only the channels agreed; no commands exist |
| Public data | `packages/shared/src/public-data/`, `services/public-data*.ts` | `public-data*.test.ts` | The licence decides per indicator what may be shown ([register](../public-data/source-register.md)). Not cleared means not shown |
| AI | `AiProvider`, `services/ai-anthropic.ts` | `c9-ai-anthropic.test.ts`, `c10-intelligence-eval.test.ts` | External providers get no customer data. Off until decided ([guide](products/intelligence.md)) |
| E-mail | `services/messages.ts` (SMTP) | `c9-smtp.test.ts` with a pretend server | Off; the outbox keeps the messages |

## 8.4 · What each integration needs before it can be connected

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
