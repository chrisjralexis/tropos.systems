# Public data dictionary

**Migration:** `0037_public_data.sql`. Public data has no tenant column. It is reference data shared by every organisation and kept apart from customer and synthetic records.

## Tables

| Table | Purpose |
|---|---|
| `public_data_sources` | Each source, with its licence terms (status, the four permissions, attribution, third-party restrictions), coverage, update frequency, last ingestion, last licence review, verification, reviewer and `suspended` |
| `public_indicators` | One row per (source, indicator). Holds the **effective** licence and its evidence; the per-use flags set by the licence policy at each ingestion (`customer_visible`, `api_permitted`, `exportable`, `derivatives_permitted`); and, from the indicator's metadata (0038), the original `provider`, `definition`, `methodology`, `limitations`, `periodicity` and `metadata_ref` |
| `public_observations` | Values (detailed below) |
| `public_ingestion_runs` | Each run: mode (live, snapshot or fixture), the bundle's SHA-256, counts (seen, inserted, unchanged, revised, rejected) and a quality report (errors; per territory and indicator, years with a value and the first and last years) |

**`public_observations` fields:**

| Field | Meaning |
|---|---|
| source and indicator | Where the value comes from |
| territory | ISO 3166-1 alpha-2 |
| boundary | National, subnational or regional |
| period | `YYYY` or `YYYY-MM` |
| value | `NULL` = not published by the source |
| unit | As displayed |
| provenance | See below |
| original reference | The request URL |
| publication date | The dataset's "last updated" date |
| retrieval time | When Tropos fetched it |
| method version | |
| quality flags | For example the World Bank's `obs_status` |
| dataset version | |
| licence reference | |
| run | The ingestion run that recorded it |
| `superseded_by` | Set once, when a later version of the dataset publishes a different value |

**One current value per record** is enforced at commit by a deferred exclusion constraint (0038). A value can only be superseded by a newer dataset version of the same record.

**Observations are immutable** (trigger `public_observation_guard`): no updates except `superseded_by`, and no deletes.

**`public_observation_confirmations`** (0039) records each later dataset version that republished the current value unchanged: observation, dataset version, run and retrieval time. It is append-only, and a confirmation must be newer than the observation.

**How ingestion decides,** for each record in a snapshot with dataset version V:
- **Conflict.** V is already recorded for this record (as an observation or a confirmation) with a different value. Reported, not applied.
- **Older.** V is older than the newest version that published or confirmed the current value. Ignored and counted, whatever it says.
- **Unchanged.** Same value as the current one. A newer V adds a confirmation; the same V again is a no-op, so re-runs are idempotent.
- **Revised or inserted.** Otherwise a new row, which supersedes the current one.

Before 0039, the comparison used the version that first published the value. So a value confirmed by version 3 could be replaced by a late version 2 (Phase 6.7.3, finding A).

## Provenance values

| Value | Meaning |
|---|---|
| `publicly_reported` | Published by the source. Not verified by Tropos |
| `officially_submitted` | Submitted by an institution through an official process |
| `independently_verified` | Checked against an independent source, with evidence |
| `modelled` | Model output, such as NASA POWER irradiance |
| `estimated` | An estimate by the source or Tropos (always labelled) |
| `forecast` | A projection. Never mixed with actuals |
| `simulated` | Synthetic demonstration data |
| `user_supplied` | Entered by a user |
| `unavailable` | No value published (stored as `NULL`, shown "—") |

Licensing is a **separate dimension**. A publicly reported value is not thereby verified, or approved for redistribution.

## World Bank indicators (6.7.1 scope)

| Code | Indicator | Unit |
|---|---|---|
| SP.POP.TOTL | Population, total | people |
| NY.GDP.MKTP.CD | GDP (current US$) | USD |
| EG.ELC.ACCS.ZS | Access to electricity | % of population |
| EG.ELC.RNEW.ZS | Renewable electricity output | % of total electricity output |
| EG.ELC.RNWX.ZS | Electricity from renewable sources excluding hydroelectric | % of total |
| EG.FEC.RNEW.ZS | Renewable energy consumption | % of total final energy consumption |
| EG.USE.ELEC.KH.PC | Electric power consumption | kWh per person |
| EG.ELC.LOSS.ZS | Transmission and distribution losses | % of output |

Values are stored exactly as the API returns them; there is no conversion. A renewable *generation share* is never computed from *capacity*, and national NDC progress is never computed from electricity-sector data alone.
