# 23 · Vehicle telematics and eligibility

**Status:** contract and simulator only. No telematics provider is contracted. Vehicles without a
verified data source are **manual** and never show a battery level.

## Contract (`services/core-api/src/integrations/vehicle/types.ts`)

Read-only `TelematicsProvider` (`capabilities`, `latest`). There are no commands. Channels:

| Channel | Scope | Stored as |
|---|---|---|
| Battery state of charge | `soc` | `soc_pct` (0–100, else null) |
| Range | `range` | `range_km` |
| Charging status, plugged in | `charge_state` | `charging`, `plugged_in` |
| Odometer | `odometer` | `odometer_km` |
| Vehicle availability | `charge_state` or `location` | `available` |
| Telemetry timestamp | always | `observed_at` = the vehicle's own time; future (>5 min) or >7-day-old readings refused |
| Location (optional) | `location` | coarsened to ~1 km; only with its own scope |

`toStoredTelemetry()` drops anything the consent does not cover and turns impossible values into
null. Unreported values are never estimated, defaulted or carried forward. Revoking consent erases
the vehicle's telemetry (implemented in Phase 2). Freshness labels: live / stale / no recent data.

## Eligibility and integration assessment procedure (vehicles used in Grenada)

1. **Collect:** make, model, year, VIN, build market (from VIN/import papers), whether the
   manufacturer's app works in Grenada, OBD-II port presence, private or fleet.
2. **Triage** with `assessEligibility()`: `eligible_oem`, `eligible_obd`, `needs_vin_check`, `manual_only`.
   Many vehicles in Grenada are used imports (e.g. from Japan) whose connected services are region-locked.
3. **VIN test** (with the owner's written consent): run the aggregator's or OEM's compatibility check;
   record which channels actually return data.
4. **Field test:** 7 days of readings vs. the dashboard (SoC within ±3 points, timestamps current).
5. **Decision:** record channels confirmed; anything unconfirmed stays null in the product.
6. **Review** annually or after OEM service changes.

Candidate sources to evaluate: OEM aggregators (e.g. Smartcar, Enode) for regional coverage; fleet
OBD-II telematics (e.g. Geotab, Teltonika) for government/fleet vehicles. All need Grenada coverage
confirmed with real VINs.
