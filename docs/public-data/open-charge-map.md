# Open Charge Map: public charging discovery (Phase 6.7.3)

**Status:** adapter, ingestion, read-only API, Driver list section and Operations context view built and tested **against synthetic fixtures only**.
- **No key.** No API key exists; none was created, because creating one needs the owner's authorisation.
- **Not reachable.** `openchargemap.org` and `api.openchargemap.io` were refused by the egress proxy on 6 December 2026, so the API reference and terms pages were not read. Field names and parameters are the team's understanding and still need checking.
- **Fails closed.** The source is AMBER with storage unknown, and the list of verified provider licences is empty. So real data is refused at ingestion, and no listing is shown.

## Three kinds of charger, never mixed

| Kind | Where | What Tropos can do |
|---|---|---|
| REAP-owned or managed | `sites`, `chargers` tables; Operations "Chargers"; Driver main list | Everything the role allows, including OCPP commands with confirmation |
| Third-party public listings | `public_charging_sites` (0041); `/v1/public-data/charging-sites`; Operations "Public charging context"; Driver "Other public chargers" | Show only. No start, payment, reservation or command. No FK to managed tables, no tenant, no write access for the app role |
| Simulated demonstration | Sandbox seed, labelled "synthetic" | Demo only |

**Every API item says what it is:**
- `kind: 'public_third_party'`, with `controllable`, `bookable` and `payable` all false;
- status is `reported_*` or `unknown`, described as "as last reported, not live availability".

A test checks that control, session and charger routes reject a listing id.

## Licensing (per record)

Open Charge Map aggregates several data providers, each with its own licence. A record is shown only if:
1. the source's licence allows storage and commercial display (register: AMBER, so not yet); and
2. the record's provider licence is on `ALLOWED_PROVIDER_LICENCES`, which is empty until each provider's terms are verified.

The `opendata=true` request filter narrows the results, but it is not treated as proof of a record's licence.

**Withheld records:** listings that are stored but not displayable are counted (`withheld`) and never shown. So the list is not mistaken for complete coverage.

**Attribution:** Open Charge Map plus the record's provider and licence, on every item and view.

## Data minimisation

The parser never reads contact telephone or e-mail, user comments, photographs or submitter fields. A test checks that these never reach the database.

**Fields kept:**
- name, town, coordinates;
- connectors (type, family, kW, current, quantity);
- access flags;
- operator;
- data provider and licence;
- reported status;
- number of points;
- last-verified and last-status dates.

## Data flow

1. `OCM_API_KEY=… npx tsx scripts/public-data/fetch-open-charge-map.mts --out snap.json --country GD`. The key goes in a request header, through `safeFetch`, to `api.openchargemap.io` only. It is never put in the URL, the bundle or the logs.
2. `npm run public-data:ingest -w @tropos/core-api -- snap.json --expect-sha256 <hex>`. `ingestOcmBundle` then:
   - takes the advisory lock;
   - validates the bundle (`OCM_SNAPSHOT_RULES`);
   - checks suspension and storage;
   - parses each record (country and bounds checks, kW 0–1000 or null);
   - decides each version on a content fingerprint plus the display flag, so a licence change re-records the listing;
   - stores immutable rows, with confirmations for repeats.
3. The API filters by territory and connector family. It reports freshness from `date_last_verified`: older than 365 days is `stale`; no date is `unknown`, never fresh.

## Environment variables

| Name | Where | Purpose |
|---|---|---|
| `OCM_API_KEY` | Only the machine or CI job that runs the fetcher (a secret store, never `.env` in the repository, never a frontend build) | Sent as the `X-API-Key` header, which is still to be confirmed against the docs. Core does not need it |

## Map tiles

Map tile licensing is separate from listing data. Driver uses the basemap configured for the deployment (see Driver map provider docs). No third-party listing is drawn on the map in this phase; they appear in the list view only. Drawing them is deferred until the tile provider's terms and the listing licences are both confirmed.

## Before the first live run

1. **Owner authorises a key.** Create it under the owner's account, and store it in the CI or server secret store.
2. **Read the docs.** Read `/develop/api` and `/about/terms`. Confirm:
   - the parameter names, how the key is passed, rate limits and attribution;
   - the per-provider licence strings for Caribbean records.
3. **Record the evidence.** Record the source permissions in `sources.ts`, and the verified provider licences in `ALLOWED_PROVIDER_LICENCES`, each with evidence.
4. **Fetch and ingest.** Fetch, ingest with `--expect-sha256`, and spot-check a few listings against openchargemap.org.

## Troubleshooting

| Symptom | Cause |
|---|---|
| Fetcher exits "OCM_API_KEY is not set" | Expected without a key |
| Ingest `refused: storage not permitted by the openchargemap licence` | Register AMBER: record the licence review first |
| Driver or Operations show "held back until their data provider's licence is confirmed" | Records stored, but the provider licence is not in the verified list |
| Errors `coordinates outside GD` | Record outside the territory's bounding box (`TERRITORY_BOUNDS`) |
