# 22 · Solar and storage vendor integrations

## Architecture

```
vendor API ──(read-only HTTPS, poll)──► connector.fetchWindow ──► telemetry_raw (sha256 dedupe, kept 395 days)
                                                               └─► adapter.normalise ──► energy_intervals (15-min UTC, kWh, source + quality)
```

* **Read-only by construction.** `ReadOnlyConnector` has no write or command method. Remote energy
  control is blocked in the schema, RBAC and API.
* **Same normalisers for simulated and live data.** The 12 simulated adapters (`vendors.ts`) model each
  vendor's payload shape; a live connector fetches the real payload and reuses that normaliser.
* **Connections** (`integration_connections`, mode `live_readonly`): one vendor source per energy site,
  created **disabled**, enabled with an audited reason. Planned facilities (e.g. the REAP 200 kWac
  facility) cannot be connected before commissioning.
* **Credentials** are referenced, never stored: `secret_ref = env://NAME` (secret manager later).
  Rotation: put the new key in `NAME_NEXT`; when `NAME` is rejected the runner uses `NAME_NEXT` and
  alerts an operator to promote it. Keys never appear in logs, audit, errors or API responses (tested).
* **Polling** (`energy.poll` job, every minute, only when `ENERGY_CONNECTORS=on`): due connections only;
  per-connection daily quota below the vendor limit; window from the cursor with a 1-hour overlap,
  capped at the vendor's maximum range; idempotent upserts.
* **Failures:** exponential backoff (interval × 2ⁿ, max 6 h); auth or not-found errors disable the
  connection and alert; unparseable payloads are kept raw and alert; no success for 3 intervals marks
  the connection **stale** and alerts.
* **Missing data:** a missing vendor interval is stored as `missing` and never overwrites a value
  already held; nothing is interpolated. Webhook ingestion (for vendors that push) uses the same raw →
  normalise path; no vendor webhook is implemented yet.

## Verification status

| Vendor | Simulated adapter | Live read-only connector | Verified against a live account |
|---|---|---|---|
| SolarEdge Monitoring API | yes | **yes — implemented to public docs** (15-min site energy, API key, ~300 req/day) | **No** — awaiting REAP's choice of manufacturer and an authorised key |
| Huawei FusionSolar, SMA, Sungrow, Solis, Enphase, Fronius, GoodWe, Deye/Sunsynk, Victron VRM, Sigenergy, SunSpec Modbus | yes (where listed in `vendors.ts`) | no | no |

SolarEdge was chosen for the first connector because its monitoring API is documented publicly and
issued per site/account without a partner programme. **REAP must confirm the manufacturers actually
installed** before more connectors are built. Tests: `services/core-api/test/integrations.test.ts`
(mocked SolarEdge responses; no network).

## Enabling the first live connection (staging only)

1. REAP confirms the site, the owner's written authorisation and the read-only API key holder.
2. Store the key in the staging secret store as e.g. `SOLAREDGE_KEY_HARBOUR`.
3. `POST /v1/energy/connections` with `secretRef: env://SOLAREDGE_KEY_HARBOUR` and the vendor site id.
4. Set `ENERGY_CONNECTORS=on` in staging, enable the connection with a reason, run "poll now".
5. Compare two weeks of data against the vendor portal before relying on it; then mark it verified.
