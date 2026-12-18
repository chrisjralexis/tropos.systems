# 56 · Huawei facility: pilot preparation and parallel validation procedure

**Status:** preparation only. No Huawei account, plant, SmartLogger or official interface document has
been available to this project. **The parallel validation described in §4 has not been performed.**
The integration register (docs/54) holds Huawei FusionSolar at *Synthetic contract tested* and the
SmartLogger at *Planned*.

## 1 · Facility as described to the project (REAP to confirm each item)

| Item | Value given | Confirm against |
|---|---|---|
| DC capacity | 223.2 kWp | As-built module schedule (module model, count, string layout) |
| AC capacity | 200 kW | Inverter nameplates, utility interconnection approval |
| Inverters | 4 × Huawei SUN2000-50KTL-M3 | Serial numbers and firmware versions from commissioning |
| Data logger | 1 × Huawei SmartLogger3000A | Model variant (e.g. 3000A01/A03), firmware version |
| Revenue / export meter | Not stated | Meter make and model, CT ratio, which party owns the readings |
| Irradiance sensor | Not stated | Make and model, plane of array, calibration certificate |
| Time zone | America/Grenada (UTC−4, no DST) | — |

The DC/AC ratio implied is 1.116. Tropos uses the confirmed DC capacity for specific yield and for the
suspect-value check (energy above 115 % of DC capacity in an hour). It must be updated if the as-built
figure differs. The site stays **planned** in Tropos, with no telemetry shown, until commissioning and
a verified connection.

## 2 · Data paths (read-only)

1. **Primary: FusionSolar Northbound API (cloud).**
   - Built: `services/core-api/src/integrations/energy/huawei.ts`; see docs/45.
   - Hourly plant energy only. It is stored as `calculated` 15-minute quarters and never presented as measured 15-minute data.
2. **Second source (optional): on-site edge gateway reading the SmartLogger over Modbus TCP.**
   - Not built. No register map is implemented, because Huawei's *SmartLogger Modbus Interface Definitions* for the installed firmware has not been available.
   - Register addresses will not be guessed.

### Edge gateway architecture (for REAP and the installer to approve)

```
 SmartLogger3000A ──Modbus TCP (read-only function codes 03/04)──► Edge gateway (plant LAN)
                                                                    │  outbound HTTPS only
                                                                    ▼
                                                        Tropos Core API (signed device token)
```

- **No inbound ports.** The Modbus port of the SmartLogger and the gateway are never exposed to the public internet. No port forwarding and no public IP are used. The gateway initiates outbound TLS only.
- **Read-only.** The gateway software issues read function codes only. Write function codes are absent from the build and rejected by a unit test. Inverter output, battery dispatch and protection settings are never changed.
- **Isolation.**
  - The gateway sits on a dedicated VLAN or a firewall rule allowing only the SmartLogger IP and port.
  - Credentials are per gateway and revocable.
  - Readings are buffered locally across outages and sent with their original timestamps, marked `measured` by the gateway with `provider = huawei.smartlogger`.
- **Hardware.** An industrial DIN-rail Linux gateway or equivalent, chosen by REAP. No purchase has been made.

Estimate once the Modbus definitions and on-site approval are available: **40–60 h**. This covers the register map for the installed firmware, the gateway service, buffering, signing and tests.

## 3 · Pre-requisites before any connection

1. REAP confirms the facility data in §1.
2. Northbound account (user name, system code, API host) issued for the plant (docs/45 §4).
3. *SmartPVMS Northbound Interface Reference* version for that account. A developer reviews `HUAWEI_SPEC_PROFILE` against it, and the register entry moves to *Official specification reviewed*.
4. A written integration test plan per docs/06, naming the account, the staging environment and the people involved.
5. Secrets are stored in the staging secret store and referenced by name only.

## 4 · Parallel validation procedure (to be performed; NOT performed)

**Objective.** Show that Tropos reproduces the plant's daily energy as reported by FusionSolar, to within ±2 %, before any Huawei figure is shown to a customer as live.

**Environment.** Staging only, with `ENERGY_CONNECTORS=on` for the one plant. Production stays on CSV import or *no data*.

**Duration.** 14 consecutive days. Days with a FusionSolar outage, or a Tropos outage longer than 2 h, are excluded and the run is extended day for day, up to 21 days.

**Each day (by 10:00 local the following day):**
1. Export the plant's daily yield (kWh) from the FusionSolar portal, by plant and by inverter, as CSV or a screenshot.
2. Export the same day from Tropos with `GET /v1/energy/sites/{id}/intervals.csv`, summing `generation_kwh` over the local day.
3. Record both figures, the difference in percent, interval coverage (out of 96 quarters) and any `suspect`/missing intervals.
4. Compare open alarms in FusionSolar with alarms in Tropos (count and severity).

**Acceptance criteria:**

| Measure | Pass |
|---|---|
| Daily plant energy | Within ±2 % of FusionSolar on at least 13 of 14 valid days, and never more than ±5 % |
| Per-inverter daily energy | Within ±2 % on at least 12 of 14 days for each inverter |
| Coverage | ≥ 95 % of quarters present; every gap shown as missing, never as zero |
| Alarms | Every FusionSolar major or critical alarm appears in Tropos within 2 polling cycles |
| Rate limits | No account lock-out; the daily call budget is respected |

**Evidence to retain** (under `docs/evidence/huawei-parallel-run/`, with no customer personal data):
- the daily comparison sheet;
- the portal exports;
- Tropos exports;
- the configuration version (commit SHA);
- the reviewer's sign-off.

**Outcome.** With a pass and REAP's written approval, the register entry moves to *Real equipment verified* and then *Approved for production*. Huawei data may then be shown live. On a fail, the cause is recorded, fixed and the run repeated.

Estimate: **16–32 h** of engineering (docs/45), plus about **4 h** of REAP staff time for the daily comparisons over two weeks.

## Phase 6 update (3 Dec 2026): what Tropos now holds and can do

- **The facility is a project record** (`record_kind = 'project'`, migration 0026), separate from synthetic demonstration assets:
  - REAP St Andrew 200 kWac solar facility (planned): 223.2 kWp DC, 200 kW AC;
  - 4 × Huawei SUN2000-50KTL-M3 and 1 × SmartLogger3000A (variant to confirm), plus a revenue meter not yet stated;
  - serial numbers are placeholders;
  - location is approximate (parish level) until surveyed;
  - **no commissioning date**, so it is **planned**;
  - no connection; no telemetry.

  The previous fixture (St. David, 260 kWp, "to be selected") was a stand-in and has been corrected to the configuration in §1.
- **Onboarding checklist** (`GET /v1/energy/sites/esite_reap_200kwac/onboarding`) shows what remains before data can flow:
  - surveyed location;
  - as-built serials;
  - inverter warranty dates;
  - documents;
  - commissioning date.

  Placeholder serials never count as registered.
- **Historical backfill and outage recovery** (`POST /v1/energy/connections/:id/backfill`):
  - Once a verified connection exists, history is fetched from a chosen date, one vendor window per poll, inside the daily quota (Huawei: one plant-day per request, 24 requests a day).
  - Before Phase 6, an outage longer than one window left a permanent gap. Now a connection that is behind walks forward until it reaches the present.
  - An empty past window advances the cursor; its intervals stay missing.
  - An unparseable window does not advance; its raw payload is kept.
- **Failed-ingestion monitoring:** unchanged and still in place:
  - backoff;
  - alert at 3 consecutive failures;
  - authentication failure disables polling and alerts;
  - `_NEXT` credential rotation with a promotion alert.
- **Still required before enabling** (§3 above):
  - Huawei's official northbound specification for the account;
  - read-only credentials;
  - the 14-day ±2 % parallel validation (§4);
  - the integration register raised to *approved for production*.

  The connector remains `pending_official_spec` and cannot be enabled without `ALLOW_UNVERIFIED_CONNECTORS=on`, which production refuses.
