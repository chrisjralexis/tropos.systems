# 24 · OCPP strategy and CSMS build-vs-buy

**Status:** no physical charger is connected. The charging simulator (`sim.ocpp16`) implements the
`ChargingAdapter` contract and is used by all tests until physical charger testing is approved.
**Phase 4:** the CSMS-independent integration layer and a CitrineOS adapter built to its source are in
place — see `docs/48-csms-integration.md` (offline reconciliation: built; HIL protocol: written).

## Recommendation

**Do not build a custom OCPP CSMS.** Run an established CSMS and integrate Tropos with it through the
`ChargingAdapter` boundary. Preferred: **LF Energy CitrineOS** (Apache-2.0; OCPP 2.0.1, plus 1.6 support
announced in 2025 — confirm against the chosen chargers). Alternatives: a managed CPMS with an API and
contractual data-export rights, or SteVe for OCPP 1.6-only fleets (confirm licence). Decide after REAP
identifies charger makes, models and firmware.

| Option | For | Against |
|---|---|---|
| Custom CSMS | Full control | OCPP 1.6J + 2.0.1 edge cases, certification, security profiles, firmware quirks — months of work and ongoing interop testing |
| CitrineOS (self-hosted) | Open licence, 2.0.1-native, REAP owns data | Must be hosted and operated; maturity to verify with the real chargers |
| Managed CPMS | Fastest; vendor handles interop | Per-charger fees; lock-in; data ownership must be contracted |

## Integration contract (what Tropos needs from the CSMS)

| Concern | OCPP 1.6J | OCPP 2.0.1 | Tropos today |
|---|---|---|---|
| Charger registration | BootNotification | BootNotification + device model | `POST /v1/sites/:id/chargers`, commissioning lifecycle |
| Heartbeats / connectivity | Heartbeat | Heartbeat | `last_seen_at`, staleness → connectors shown offline |
| Connector status | StatusNotification | StatusNotification | `connectors.status` + observed time |
| Start / stop | RemoteStart/StopTransaction | RequestStart/StopTransaction | adapter `remoteStart/remoteStop`, idempotent session API |
| Meter values | MeterValues (Energy.Active.Import.Register) | TransactionEvent meterValue | `session_meter_values`, integer Wh, stop ≥ start |
| Remote commands | Reset, UnlockConnector, ChangeAvailability | equivalents | `charger_commands` lifecycle (requested → accepted/rejected/timeout), audited, operator-only |
| Session recovery | StopTransaction with stored transaction data after reconnect | TransactionEvent offline flag / seqNo | late/offline end completes `interrupted` sessions at CSMS meter values; without a reading at the start or after it, or with one below the start, the session stays `interrupted`, nothing is charged and the transaction is held for review; unmatched and energy-mismatch transactions held for review (docs/48) |
| Security | Security profiles 1–3 (TLS, client certs) | same | Required: profile 2+ (TLS + basic auth) minimum; profile 3 preferred |

## Plan

1. REAP lists installed/planned charger models and firmware.
2. Stand up CitrineOS in staging with the OCPP simulator; implement a `ChargingAdapter` for its API.
3. Build the offline-transaction reconciliation job against simulated disconnects.
4. Bench-test one physical charger under the controlled integration-testing plan; read-only status
   first, remote start/stop only after written approval.
