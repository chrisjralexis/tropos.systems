# 9 · Integration architecture

Every external system sits behind an interface in `services/core-api/src/integrations/`. Development uses simulators that label their data `simulated` (ADR-0005). The capability register (`packages/shared/src/integrations/vendors.ts`, served at `GET /v1/integrations/vendors`) is an **assessment**: every vendor entry is `verify` until there is an agreement, tested credentials and reviewed terms. Tropos never scrapes portals, reverse-engineers private APIs or bypasses manufacturer controls.

## EV charging

```mermaid
sequenceDiagram
  participant D as Driver app
  participant A as Core API
  participant C as ChargingAdapter
  participant S as CSMS (future)
  participant P as Charge point
  D->>A: POST /v1/sessions (idempotencyKey)
  A->>C: remoteStart(charger, connector)
  C->>S: RequestStartTransaction / RemoteStartTransaction
  S->>P: OCPP over WSS
  P-->>S: StatusNotification, TransactionEvent / StartTransaction, MeterValues
  S-->>A: events → applyEvents() (state machine)
  D->>A: GET /v1/sessions/:id (poll; push later)
  D->>A: POST /v1/sessions/:id/stop
  A->>C: remoteStop → StopTransaction → price (tariff version) → payment
```

| Item | State |
|---|---|
| `ChargingAdapter` interface + `sim.ocpp16` simulator (offline/timeout, faulted, occupied, meter values, stop) | **Implemented & tested** |
| Inbound event path (`applyEvents` with state-machine validation) | Implemented; today the simulator feeds it via `pollEvents` |
| OCPP 1.6J / 2.0.1 transport | **Not implemented** — use an existing CSMS (ADR-0006) |
| OCPI roaming | Future (Phase 5) |
| Offline and reconnect: sessions left `interrupted`, reconciled from the charger's stored transaction log | State exists; reconciliation job not built |
| Metering integrity | Integer Wh, stop ≥ start constraint, priced from meter delta; Eichrecht/MID signed meter values are not supported |

**CSMS shortlist:** LF Energy **CitrineOS** (Apache-2.0, OCPP 2.0.1, plus OCPP 1.6 since its 1.6.0 release in 2025), **SteVe** (OCPP 1.6; confirm licence), or a managed CPMS with an API and data-export rights. Decide after identifying the actual charger make, model and firmware at the pilot sites.

## Renewable energy

| Path | Use | Notes |
|---|---|---|
| Vendor cloud API | Huawei FusionSolar (Northbound, partner), SMA (developer programme), Sungrow iSolarCloud, Solis, Enphase v4, SolarEdge (site key, low quota), Deye Cloud, Victron VRM (open, token) | Polling worker per vendor, normalised to `energy_intervals` + `alarms`; respect rate limits and terms |
| Local Modbus TCP/RTU, SunSpec | Meters, irradiance sensors, inverters without cloud access | Needs an on-site edge gateway; **read-only registers only** |
| Local HTTP / MQTT | Fronius Solar API, Victron GX | LAN or gateway |

The seed models four installations with mixed brands to prove the normalised model. Synthetic data is energy-balanced, deterministic, and has documented fault scenarios. GoodWe, Sigenergy and Sunsynk public API availability is **unconfirmed**; request partner access.

**Energy management tiers:** `monitor` (implemented) → `recommend` (implemented: solar-surplus EV charging window) → supervised control → autonomous. Control tiers are blocked in the schema, RBAC and API, and need separate engineering, safety review, vendor authorisation and utility interconnection rules.

## Vehicles

Interface for OEM aggregators (e.g. Smartcar, Enode) and fleet telematics (e.g. Geotab, Teltonika OBD). **Key risk:** OEM connected services are region-locked, and many vehicles imported to Grenada may not be eligible. Validate with real VINs before promising features. Today: consent model, scopes, revocation with erasure, freshness labels and a simulated feed for one consented vehicle. Manual vehicles never show SoC.

## Payments

See **docs/21-payments.md** (hosted checkout, signed webhooks, reconciliation — simulator only). OCPP/CSMS: **docs/24-ocpp-csms.md**. Vendor connectors: **docs/22-vendor-integrations.md**. Telematics and eligibility: **docs/23-telematics.md**.


`PaymentProvider` interface + `pay.sandbox` (capture/decline/refund). Candidate providers, **all to verify for Grenada merchant onboarding, XCD settlement, tokenisation and refund APIs**: WiPay (Caribbean; Grenada listed by third parties), First Atlantic Commerce / PowerTranz (needs an acquiring bank), local bank merchant services, Stripe (third-party sources conflict on Grenada availability; check Stripe's official country list). Requirements: hosted fields only, signed webhooks, idempotent capture and refund, daily reconciliation against the ledger.

## Controlled integration-testing plan (required before any live connection)

1. Written authorisation from the asset owner; named supervising engineer on site.
2. Dedicated staging environment, separate credentials, `SIMULATION=off` only there.
3. Read-only first (status, meters) for ≥ 2 weeks; compare against the vendor portal.
4. Then commands on **one** lab or pilot charger with a fail-safe local operation, a rollback plan and logged acceptance tests (start/stop, power loss, comms loss, restart recovery, meter validation).
5. Payments in provider test mode until reconciliation is proven.
