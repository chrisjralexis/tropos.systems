# 46 · Energy manufacturer integration roadmap

Rule: **no connector is built against an assumed API.** A live connector is written only to a
specification REAP or the team can actually read. It is enabled only after a credentialed parallel
run. All paths are read-only. The 12 simulated adapters (`vendors.ts`) stay as the normalisation test bed.

Classification of access paths:
- **Cloud API (open):** documented publicly; key issued to the system owner.
- **Cloud API (partner):** needs a developer or partner programme.
- **Local Modbus / SunSpec:** an on-site read-only gateway.
- **Restricted / unclear:** no confirmed public programme.

| Priority | Manufacturer | Paths | Tropos today | Next step and blocker |
|---|---|---|---|---|
| 1 | **Huawei** (REAP 200 kWac: 4 × SUN2000-50KTL-M3 + SmartLogger3000A) | Cloud API (partner/northbound account); local Modbus via SmartLogger | Northbound client built; spec **pending confirmation**; simulated adapter | Northbound account and reference version (`docs/45-huawei-fusionsolar.md`) |
| 2 | **SolarEdge** | Cloud API (open, site key, ~300 requests/day); SunSpec Modbus | Live read-only connector to public docs, **not verified** | One site key from a REAP client; 2-week parallel run |
| 3 | **Victron Energy** (common in Caribbean hybrid/off-grid) | Cloud API (VRM, open with token); local Modbus/MQTT (GX) | Simulated | Confirm VRM API documentation and token type with a REAP installation; build to spec |
| 4 | **Sungrow** | Cloud API (iSolarCloud, developer approval); local Modbus | Simulated | Apply for the iSolarCloud developer programme |
| 5 | **SMA** | Cloud API (developer programme); SunSpec Modbus | Simulated | Apply for SMA developer access, or use SunSpec via a gateway |
| 6 | **Fronius** | Local HTTP (Solar API, documented); SunSpec Modbus; cloud (partner) | Simulated | Local gateway pilot (no cloud partnership needed) |
| 7 | **Solis** | Cloud API (key on request from Solis support); local Modbus | Simulated | Request an API key for a REAP client site |
| 8 | **Enphase** | Cloud API (Enlighten v4, plan tiers); local gateway API (owner token) | Simulated | Check plan tier costs; owner consent |
| 9 | **Deye / Sunsynk** | Cloud (partner / unclear); local Modbus | Simulated | Confirm an official API programme exists; otherwise a Modbus gateway |
| 10 | **GoodWe** | Cloud (SEMS: no confirmed public programme); local Modbus | Simulated | Request partner access |
| 11 | **Sigenergy** | Restricted/unclear; local Modbus | Simulated | Confirm a programme |
| — | **SunSpec-compliant meters/inverters** (any brand) | Local SunSpec Modbus | Simulated | Edge gateway design (read-only registers only) — reusable across brands |

**Recommended sequence:**
1. **Huawei** — REAP's own facility.
2. **SolarEdge** — the connector is ready.
3. **A Modbus/SunSpec edge gateway** — one design covers many brands and works for sites without cloud access.
4. **Victron** — likely installed base.
5. **The rest**, driven by the installations REAP's clients actually have.

Per vendor, expect 24–60 h once documentation and test credentials exist (connector, normaliser,
fixtures, tests, parallel run). The edge gateway is about 80–120 h: hardware selection, register maps,
buffering and secure upload.
