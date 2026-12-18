# UAV inspection and digital twin: feasibility roadmap (C.8.9)

Status: **plan only.** No imagery, flights, site records or operational data exist or are implied.

## 1. Reference facility (planned, not commissioned)

The REAP conference facility is **planned** at:

- 200 kW AC / 223.2 kWp DC;
- 4 × Huawei SUN2000-50KTL-M3 inverters;
- 1 × SmartLogger3000A.

It is in Tropos as `esite_reap_200kwac` with lifecycle `planned`, so no performance indicators are shown before commissioning and real telemetry. Nothing below may be presented as observed until it exists.

## 2. Capability stages

| Stage | Content | Prerequisites | Acceptance |
|---|---|---|---|
| D0 Asset register | As-built layout: strings, MPPT mapping, inverters, logger, metering; from commissioning documents | Commissioning complete; as-built drawings | Register reconciles with the inverter configuration |
| D1 Telemetry twin | Live inverter/string data via FusionSolar or SmartLogger (read-only), expected yield from the solar resource | Integration verified ([82](82-api-guide-and-integration-register.md)), 14-day parallel run | Expected vs actual within an agreed tolerance |
| U1 Drone thermography | Inspections per IEC TS 62446-3 (irradiance ≥ 600 W/m², recorded conditions); findings stored as inspections (existing module) | Licensed pilot, aviation authority permission, insurance, site safety plan | Findings geo-referenced to modules; validity flags enforced |
| U2 Visual and RGB orthomosaic | Soiling, vegetation, damage; orthomosaic as a document with provenance | As U1; image storage and retention plan | Defects traceable to modules |
| D2 Spatial twin | Module-level map linking imagery findings, strings and telemetry | D0, U1/U2 | A finding links to the affected string's data |
| A1 Computer vision (assistive) | Hotspot/defect detection proposals reviewed by a qualified person | Labelled dataset from real inspections (consented), evaluation set | Precision and recall measured; human confirmation always required |

## 3. Data to collect now for future machine learning

- Commissioning test results (IV curves, insulation).
- 15-minute interval data with provenance.
- Alarms and cleared times.
- Maintenance actions.
- Cleaning dates.
- Irradiance and temperature sensors.
- Every inspection with its conditions.

All of it must be consented, labelled by source, and stored with retention rules.

## 4. Professional and regulatory requirements

- Licensed drone operator and the national aviation authority's permissions.
- Thermography competence: a certified thermographer.
- An electrical engineer to sign off findings.
- Privacy assessment for imagery of neighbouring property.
