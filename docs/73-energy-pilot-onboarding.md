# 73 · Tropos Energy pilot: onboarding checklist by segment (Phase 6.2 §12)

**Status:** preparation for the pilot in docs/68. No real client data is in the repository. The sample files are synthetic (`docs/samples/energy/`). No vendor connection is activated: every live adapter stays off until there is an authorised integration-test plan (docs/06).

The app's onboarding checklist (`GET /v1/energy/sites/{id}/onboarding`) derives each step from records that already exist. It never marks a step done on someone's say-so. A step that genuinely does not apply is **not applicable** only for a stated reason: for example, data steps on a planned, uncommissioned asset. An unknown record is **to do**, never "not applicable".

## 1 · Checklist by segment

| Step (app key) | Residential (≈ 3–15 kWp, often with a battery) | Commercial (≈ 15–500 kWp) | Utility-scale (≥ 500 kWp or an IPP / own-generation plant) |
|---|---|---|---|
| Owner organisation and user (`owner_account`) | Homeowner as `energy_owner`. Consent to the data agreement recorded | Facilities or finance contact as `energy_owner`. Optional additional viewers | Asset owner, plus an O&M contractor as a separate role. Named escalation contact |
| Site details and location (`site_details`) | Parish and an approximate location are acceptable until surveyed | Surveyed location | Surveyed location and land parcel reference |
| AC and DC capacity (`capacity`) | Inverter AC rating and module DC kWp from the installer's handover | From the as-built drawings | From the as-built single-line diagram. AC export limit if different |
| Equipment with real serials (`equipment`) | Inverter and battery serial numbers from the labels or the portal | Every inverter, plus the revenue/export meter | Every inverter, logger and revenue meter. Placeholder serials keep this step **to do** |
| Warranty records (`warranty`) | Inverter warranty end date | Inverters | Inverters, plus the transformer and the switchgear where relevant |
| Documents (`documents`) | Installer handover pack or warranty | Single-line diagram and warranty | Single-line diagram, commissioning tests, warranties, grid-connection agreement (stored privately) |
| Commissioning date (`commissioning`) | From the installer | From the commissioning certificate | From the commissioning certificate. **Planned assets stay planned** |
| Data source (`data_source`) | CSV export from the inverter portal (15-minute, `mode=interval`) | Portal CSV (often hourly; stored as calculated quarters) | Export-meter registers (`mode=cumulative`) and/or the plant logger CSV |
| First data received (`first_data`) | Dry run first (`dryRun=1`), then import | As residential | As residential. Resets are reviewed with the O&M contractor |
| Data is current (`freshness`) | Applies only once a live connection exists. CSV-only sites show "not applicable" for this reason | As residential | As residential |
| Tariffs confirmed (`tariffs`) | Utility bill tariff confirmed by the owner (savings estimates otherwise labelled unconfirmed) | Commercial tariff and demand charges | PPA or export tariff (confidential; never shown to other organisations) |
| Maintenance plan (`maintenance`) | Annual inspection | Quarterly | Monthly/quarterly per O&M contract |

## 2 · Data-import practice with the samples

1. Choose the matching sample and run a **dry run**: `POST /v1/energy/sites/{id}/import?interval=…&mode=…&dryRun=1` with `content-type: text/csv`.
2. Read the report:
   - rows and intervals;
   - missing cells (kept missing);
   - resets (cumulative files);
   - `hourly: true` for hourly data;
   - ignored columns.
3. Import with the `validationToken` from the dry run (`confirm=`). If the file or the settings changed in between, the import is refused.
4. Check the site's interval export (`GET /v1/energy/sites/{id}/intervals.csv`), which shows per-channel provenance.

## 3 · REAP Conference (St Andrew) facility: status check (3 Dec 2026; updated Phase 6.5)

The facility's specification and the full pilot pathway and acceptance checklist are in [docs/74](74-energy-pilot-acceptance.md).


`esite_reap_200kwac` is still a **planned project record**:
- 200 kW AC / 223.2 kWp DC;
- `lifecycle = planned`, `commissionedOn = null`;
- approximate location;
- placeholder serials (`PLANNED-…`);
- every adapter `none`.

It has no telemetry. The API reports `telemetryFreshness = unavailable` and `latestIntervalAt = null` (asserted in `energy-ops.test.ts`). Nothing in Phase 6.2 changes that. Its onboarding checklist keeps equipment, warranty and commissioning as **to do** until REAP supplies the real details.

## 4 · Open items for the owner

- **Client selection and data agreements:** one to three pilot clients, per docs/68 §1.
- **Each client's portal export format:** confirm the real column names. The importer accepts aliases such as `interval_start` and `(kWh)` suffixes, and lists ignored columns.
- **Where client documents are stored:** private object storage. Retention period to be confirmed.
- **Vendor connections (Huawei, Deye and others):** each needs a vendor agreement and an authorised integration-test plan. Until then, data comes in by CSV only.
