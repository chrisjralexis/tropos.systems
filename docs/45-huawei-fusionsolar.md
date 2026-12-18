# 45 · Huawei FusionSolar integration (REAP 200 kWac facility)

**Status: architecture and client built and tested against a synthetic server; NOT verified against
Huawei.** Live use is blocked in code (`pending_official_spec`) until the items in §4 are done.

The planned facility is 4 × SUN2000-50KTL-M3 inverters and 1 × SmartLogger3000A. In Tropos it stays
**planned**: no connection can be registered before its commissioning date, and nothing is
fabricated in the meantime.

## 1 · Integration pathways

| Path | What it gives | Requirements | Tropos status |
|---|---|---|---|
| **FusionSolar Northbound API** (cloud, SmartPVMS) | Plant list, device list, hourly/daily plant KPIs, real-time device KPIs, alarms | A **northbound (openAPI) account** created by the plant owner/installer in FusionSolar (user name + system code), the region's API host, and the reference version | Client built (`huawei.ts`); spec profile **unconfirmed** |
| **SmartLogger3000A Modbus TCP** (local) | Real-time inverter and plant registers, meter data | On-site edge gateway on the plant LAN; Huawei *SmartLogger Modbus Interface Definitions* for the installed firmware; Modbus TCP enabled on the SmartLogger | Architecture only. No register map implemented, because the official document was not accessible |
| SUN2000 Modbus TCP direct | Per-inverter registers | As above, per inverter | Not recommended when a SmartLogger is present |

Read-only everywhere. Huawei interfaces also offer battery charge/discharge and power-control tasks.
**Tropos implements none of them.** The client has no command method, and a test asserts it.

## 2 · What is built (`services/core-api/src/integrations/energy/huawei.ts`)

* **Session:** logs in with user name and system code. The token is held in memory and sent in the
  token header. A "not logged in" code triggers one re-login. Logins are capped (5 per 10 minutes).
  Logout happens after each poll.
* **Rate limits:**
  - **Local interval:** one call per interface per 60 s, enforced before Huawei is contacted.
  - **Throttling:** "access frequency too high" (407) is a rate-limited error, and the runner backs off.
  - **Daily budget:** the runner applies a per-account daily quota (24).
* **Discovery:**
  - **Plants:** paged.
  - **Devices:** up to 100 plants per request. Types are mapped from `devTypeId`; unknown types become `other`.
* **Telemetry:**
  - Hourly plant energy is split into 15-minute intervals and marked as **calculated from hourly** data.
  - The day is the plant's local day: Eastern Caribbean, UTC−4, no DST. `collectTime` is treated as epoch ms.
* **Data quality:**
  - Negative values, or energy above 115 % of DC capacity in an hour, are stored as **suspect**, with no value.
  - Missing hours never overwrite held data.
  - Raw payloads are kept (SHA-256 dedupe).
* **Alarms:** mapped to critical / major / minor / warning with raise time and cleared state, ready to feed
  Tropos alarms and work orders.
* **Credential rotation:** handled by the common runner (`NAME_NEXT`). The secret holds
  `userName:systemCode` and is referenced by name only.
* **Connection recovery:** handled by the common runner (backoff, auth-failure disable, staleness alerts).

Tests: `services/core-api/test/huawei.test.ts` — 5 tests against a synthetic fake server, with no real
account, plant or client data.

## 3 · Why it is not verified

Huawei's *SmartPVMS Northbound Interface Reference* is published on `support.huawei.com`, which the
development environment could not reach (network policy). Paths, field names and codes in
`HUAWEI_SPEC_PROFILE` are therefore taken from Huawei's openAPI guide **as quoted by public sources**.
Each item is listed with its source in the profile.

Public sources also disagree on some points:
* **Plant-list interface:** `/thirdData/getStationList` is reported as deprecated in favour of `/thirdData/stations`.
* **Rate-limit formulas:** these differ between reference versions.
* **Device type ids:** not confirmed for this release.

## 4 · Exactly what REAP needs to obtain

1. **Northbound account:** a FusionSolar northbound (openAPI) account for the plant. Request it through the installer or Huawei after commissioning, and record the user name, system code and **API host/region**.
2. **Reference version:** the version of the *SmartPVMS Northbound Interface Reference* for that account, e.g. "V600R024C00 … V6", with access to the document.
3. **Optional local data:** for local/second-source data, the *SmartLogger Modbus Interface Definitions* matching the SmartLogger3000A firmware, plus permission for an on-site read-only gateway.
4. **Verification:** a developer checks `HUAWEI_SPEC_PROFILE` against the reference: paths, token header, field names (`inverter_power`, `collectTime`, `devTypeId`), codes and limits. They then sets `verified: true` and switches the connector to `implemented_to_public_docs` or `verified_live`.
5. **Parallel run:** two weeks, staging only, compared daily against the FusionSolar portal (±2 % daily energy) before the data is shown as live.

Estimated effort after access is granted: **16–32 hours**, covering profile verification, adjustments and the parallel-run review.
