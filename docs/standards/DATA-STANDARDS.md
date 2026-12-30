# Tropos data and analytics standards

Implemented in `packages/shared` (`units.ts`, `provenance.ts`, `domain/*`) and enforced by tests. Every dashboard figure must be traceable to stored records through one of the named methodologies below.

| Topic | Standard |
|---|---|
| Power / energy | kW and kWh in APIs; meters as **integer Wh** (`meter_start_wh`, `meter_stop_wh`); energy intervals as kWh NUMERIC(12,4) per 15 min |
| State of charge | Percent 0–100, `DataPoint<number>`; `null` when no consented, supported source exists |
| Money | Integer **minor units** + ISO-4217 (`XCD` default); never floats. Half-up rounding via `toMinor`. Display conversion to USD at the ECCB peg (2.70), never used for settlement |
| Tax | Prices are VAT-inclusive; tax = gross − round(gross / (1 + rate)), so net + tax = gross exactly. Rate stored per tariff version (Grenada VAT 15%) |
| Tariffs | Immutable `tariff_versions` with effective dates; each session references the version that priced it |
| Time | ISO-8601 UTC on the wire, `TIMESTAMPTZ` in the database; displayed in the site/tenant IANA zone (`America/Grenada`, UTC−4, no DST) |
| Locations | WGS84 decimal degrees; canonical `GRENADA_PARISHES` names ("St. George" is the parish; "St. George's" is the town and belongs in addresses) |
| Identifiers | Opaque prefixed text ids (`ten_`, `usr_`, `veh_`, `ses_`, `esite_`, `pay_` …); never personal data in ids or logs. OCPP ids `GND-<NETWORK>-<SITE>-NN` |
| Source | `measured` (device via adapter) · `reported` (third party/person) · `calculated` (deterministic from stored inputs) · `estimated` (model/assumption) |
| Quality | `good` · `suspect` (stale/out of range) · `missing` · `simulated` (sandbox) |
| Freshness | `live` / `stale` / `unavailable` from `observedAt` against stream windows: charger status 15 min, meter values 5 min, vehicle SoC 30 min, inverter power 15 min |
| Availability | Charger: connector status + heartbeat freshness; a stale charger is never "available". Energy system: share of expected intervals reporting without fault |
| Emissions | Versioned factors (`gd-grid-cm-2014`: 0.634 kg CO₂/kWh, UNFCCC CDM PSB0023, 2010–12 vintage, **status: verify**). Transport = ICE litres displaced × 2.31 kg/L − grid kWh × factor. Solar = generation × factor |

## Rules that keep a figure honest (C.11A)

An independent audit found that each of these had been broken somewhere. They hold for every new figure.

| Rule | Where it is written | Watched by |
|---|---|---|
| **One rule decides which reading counts** (good quality, in service). Page, chart, list, report, comparison and national total ask the same function; no query has a condition of its own | `services/core-api/src/services/energy-basis.ts` | `c11a-energy-reference`: every case is asked for in five places |
| **Each channel has its own source and quality.** Writing one channel never changes what is said about another | the same file; `channel_provenance` | `c11a-channel-merge` |
| **A day belongs to the facility's clock** and has 92, 96 or 100 quarters | `localDate` and the periods in `packages/shared` | `clocks-*` of the reference cases |
| **A day that people agree on belongs to REAP's clock** (approvals): `DEFAULT_TIMEZONE`, never the clock of the browser and never UTC | `delegationPeriod` in `packages/shared/src/field-edge.ts` | `c11a-field-together` |
| **Outside the time of operation there is no figure.** The readings are kept and named | `energy-basis.ts` | `planned`, `service-dates` |
| **A limit is said.** An answer or a file that stops at a number says so, with the number that exists | `services/own-export.ts` | `c11a-own-export` |

## Methodologies

| Id | Formula | Notes |
|---|---|---|
| `tropos.pricing.v1` | energy = round(Wh × price/kWh ÷ 1000); idle = max(0, ⌊min⌋ − grace) × fee; gross = energy + idle + session fee | Integer minor units |
| `tropos.energy.v2` self-consumption | solar energy used directly / generation | null when the readings do not prove it: a battery took part of the solar energy, less than 95 % of it has an export reading, or the meters contradict each other. Every null has a reason ([53 §2a](../53-energy-data.md)). `v1` was (gen − export) / gen and took what a battery exported for solar energy |
| solar share of the consumption (`selfSufficiency`) | (consumption − import) / consumption without a battery; with one, solar energy used directly / consumption | the same rule |
| specific yield | gen / kWp(DC) | |
| performance ratio | (E / P_dc) / (H_poa / 1 kW·m⁻²) | **null without measured POA irradiance** (IEC 61724-1 simplified) |
| expected generation | kWp × reference yield/day × days with data | estimated; data gaps don't count as underperformance. Days are counted in daylight: intervals with generation between 06:00 and 18:00 on the facility's clock ÷ 48 (since C.10.8A; before ÷ 96 over 24 hours, so a portal without rows at night halved the expectation). A complete day is one day either way. For the engineering lead to confirm: OA-C108A-01 |
| readings received (`data_completeness`) | readings received ÷ readings expected in 24 hours | calculated, and unchanged since the first version. `daylightCompleteness` (since C.10.9) is the same count between 06:00 and 18:00 on the facility's clock. If (nearly) every reading of the day and (nearly) none of the night came, page and report say so in words (`onlyNightsMissing`, `packages/shared/src/domain/kpis.ts`); nothing is filled |
| underperformance | PR vs 0.75 threshold if PR exists; otherwise actual/expected (≥0.9 OK, ≥0.8 watch) | basis reported with the result |
| savings from solar energy | solar kWh used on site × import tariff + solar kWh exported × export credit | estimated; the same rule; site tariffs are placeholders until verified |
| change of the bill, solar and battery | (consumption − import) × import tariff + export × export credit | estimated; only with a battery; can be negative; never added to the line above |
| `tropos.energy.recommend.v1` | 30-day mean PV surplus over load by local hour | advisory only |
| national load profile | session kWh by local start hour ÷ days | upper-bound proxy, labelled calculated |

## Privacy thresholds

Aggregate outputs for `gov_analyst` / `utility_analyst` suppress groups with fewer than **5** sessions (`MIN_AGGREGATE_GROUP`) and contain no user, vehicle, plate or session identifiers (tested).
