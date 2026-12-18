# C.9A plan: first live Tropos Energy pilot

**Goal:** monitor 2–3 authorised, **operating** solar installations with real data, read-only, for at least 14 days in parallel with the vendor's own portal. Then deliver engineering performance reports and maintenance workflows that the site owners accept.

**Not started.** It begins only after C.9.3 staging acceptance (OA-37) and the owner actions below. It does **not** depend on Operations, Driver or Transition progress.

## Entry criteria

| # | Criterion | Owner action |
|---|---|---|
| P0 | Staging accepted (S1–S12 and drills) | OA-37 |
| P1 | Pilot agreement and privacy notice reviewed by counsel; each site owner's written consent to read-only monitoring | OA-15 |
| P2 | Selected sites are **operating** (commissioned, generating). A planned facility (for example REAP's Conference facility) is **not** a pilot site and gets no fabricated data | OA-20 |
| P3 | Huawei northbound API account per site (read-only; FusionSolar "northbound" user), **or** the CSV fallback agreed for sites without it | OA-20 |
| P4 | Credentials entered only in the staging secret store; `ENERGY_CONNECTORS=on` approved for staging, for those sites only | OA-20, activation register |
| P5 | A named engineer for reconciliation, and an incident owner | OA-27 |

## Steps

| # | Step | Evidence |
|---|---|---|
| 1 | Onboard each organisation and site with real metadata: capacity, commissioning date, equipment hierarchy, time zone | Site records reviewed by the owner |
| 2 | Connect Huawei read-only. Verify the plant, device and interval mapping against the vendor portal for one day | Mapping record; screenshots of both |
| 3 | **CSV fallback** for any site without API access: monthly or daily export from the vendor portal, imported with validation | Import log with rejected rows explained |
| 4 | Historical backfill (12 months where available), with data-completeness shown per day | Completeness report |
| 5 | **14-day parallel run:** daily comparison of Tropos and the vendor portal (energy per day, alarms). Tolerance: daily energy within 2%, or the difference explained | Daily reconciliation sheet |
| 6 | Interruption test: revoke the API credential for a day, confirm Tropos shows "no data" (not zero) and recovers without duplicates | Before and after screenshots, interval counts |
| 7 | Alarms, then inspections, work orders and maintenance for real events, with the site owner's O&M contact | Work-order history |
| 8 | Monthly engineering performance report per site: specific yield, PR where irradiance is measured, availability, losses, data completeness; reviewed by the engineer and signed off | Signed reports |
| 9 | Customer acknowledgement in Tropos, and a feedback interview (pricing questions for C.11) | Acknowledgements; interview notes kept **outside** the repository |

## Exit criteria

* 14 consecutive days reconciled within tolerance, or every difference explained.
* No duplicate or fabricated interval.
* Reports accepted by each site owner.
* No security incident.
* The decision record for C.11: continue, price, or stop.

## Estimate

| Work | Engineer-days |
|---|---|
| Steps 1–6 | 4–6 |
| Reporting and maintenance support | 2–4 |
| **Total** | **6–10** |

Engineer and site time are extra.

## Risks

* Vendor API limits or terms: read the Huawei northbound terms before step 2 (OA-20).
* Clock and time-zone mismatches between the portal and Tropos: compare in the site's local time.
* Sites with partial metering: PR shows "—" without irradiance; never estimated silently.
