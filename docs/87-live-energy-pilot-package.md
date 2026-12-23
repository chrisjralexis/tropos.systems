# Live Energy pilot package (C.8.11)

Builds on [73](73-energy-pilot-onboarding.md) and [74](74-energy-pilot-acceptance.md). The pilot is **read-only monitoring**: no control, no billing.

## 1. Onboarding

1. Pilot agreement (scope, data use, consent, offboarding). Counsel reviews it (OA-15).
2. Organisation created by a platform administrator. The client's administrator is invited via OIDC with MFA.
3. Site created with as-built data: DC kWp, inverters, time zone, commissioning date, tariff currency.
4. Data consent recorded in Tropos (privacy preferences; cross-product reporting stays off).

## 2. Huawei access

- The client (plant owner) requests a FusionSolar **northbound** account for Tropos from Huawei or the installer. The owner keeps control and can revoke it.
- Tropos stores credentials in the secret store only, with polling within the account's documented limits. Verifying against the account's interface reference is a precondition.
- Fallback: CSV export from FusionSolar via the approved CSV import.

## 3. 14-day parallel run

- Compare Tropos daily energy with FusionSolar's portal and the revenue meter, where one exists.
- Acceptance: daily difference within ±2 % for at least 12 of 14 days. Every larger difference is explained (gaps, time zone, meter).
- The gap report shows missing intervals as gaps, never as zeros.
- Record: `scripts/pilot-reconcile.mjs` ([how](qa/c10.8-synthetic-pilot.md#4-the-comparison-in-a-real-pilot)).

## 4. 90-day backfill

- Import history through the API (rate-limited) or CSV, with provenance `reported`.
- Duplicates are resolved by the data-precedence rules (measured > reported > estimated).

## 5. Interruption test

- Simulate loss of access: revoke the token or block egress for 24 hours.
- Expected behaviour:
  - the integration shows `degraded` and then `failed` with an alert;
  - the gap is visible;
  - after restoration, the backfill closes the gap;
  - no fabricated values appear.

## 6. Data quality and reports

- Each KPI shows provenance and an availability or completeness figure.
- Performance ratio only with measured plane-of-array irradiance.
- Monthly performance report (HTML/CSV) reviewed with the client. The Energy Copilot stays off unless separately approved.

## 7. Offboarding

- The client revokes the northbound account, and Tropos disables the connection.
- Export of the client's data is provided on request.
- Retention and erasure follow the agreement, with an audit record.

## 8. Acceptance criteria

| # | Criterion |
|---|---|
| P1 | Parallel run passed (§3) |
| P2 | Backfill complete with provenance (§4) |
| P3 | Interruption test passed (§5) |
| P4 | Two monthly reports accepted by the client |
| P5 | No cross-organisation visibility in the staging acceptance test S12 |
| P6 | Client sign-off and REAP sign-off |

## 9. Data needed to validate future machine learning

- At least 12 months of 15-minute data with provenance.
- Measured irradiance and module temperature.
- Alarms with cleared times.
- Maintenance and cleaning logs.
- Curtailment events.
- Inspection results.

Each item needs the client's written consent for model development.
