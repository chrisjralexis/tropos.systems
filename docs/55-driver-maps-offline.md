# 55 · Driver maps, routing and offline behaviour (Phase 5)

## Providers are configuration

| Setting (build-time, `EXPO_PUBLIC_*`) | Purpose | When unset |
|---|---|---|
| `EXPO_PUBLIC_MAP_TILE_URL` | XYZ tile template from a provider REAP has a licence or agreement with (`https://` only) | Pins on a plain background, with "Base map not configured" |
| `EXPO_PUBLIC_MAP_TILE_ATTRIBUTION` | Attribution the provider's terms require | No attribution (no tiles shown) |
| `EXPO_PUBLIC_ROUTING_URL` | OSRM-compatible `…/route/v1/driving/` base (self-hosted or contracted) | No route, no drive time |
| `EXPO_PUBLIC_ROUTING_LABEL` | Provenance shown on the Directions screen | "configured routing service" |

Code: `apps/driver/src/config/mapProviders.ts`. Tests: `apps/driver/test/mapProviders.test.ts`.

**Removed in Phase 5:** Leaflet loaded from unpkg.com, routing through the public
`router.project-osrm.org` demo server (its usage policy does not permit production apps), and Esri
World Street Map tiles used without an agreement.

**Leaflet is bundled.** `leaflet@1.9.4` (BSD-2-Clause) and `leaflet.markercluster@1.5.3` (MIT) are pinned
dependencies. `apps/driver/scripts/vendor-leaflet.mjs` inlines them into
`src/components/vendor/leafletAssets.ts`. `npm run check` fails if that file is stale.

## No fabricated routes or arrival times

- **Road route** (`source = road`): the route line, distance and drive time come from the routing service,
  and its name is shown.
- **No route** (`source = unavailable`): either no service is configured or the request failed or timed
  out after 4 s. The screen then shows:
  - no line;
  - no drive time ("—");
  - no arrival charge;
  - the straight-line distance, labelled as such;
  - "Open in Maps", which hands off to the phone's own maps app at the driver's request.

  Requests are not retried automatically.
- Lists and pins show the straight-line distance as "km away". The former "crow × 1.42" road estimate is
  used only for sorting and is never displayed.

## Offline charger list

`apps/driver/src/data/siteCache.ts` keeps the last public registry, which holds locations, connectors and
tariffs. It is stored in `localStorage` on the web and in the document directory on a device.

When Tropos is unreachable:
- The saved copy is shown with its age: "Showing chargers saved 3 h ago. Availability is not current. Tap
  to retry."
- **Every connector status becomes `unknown`.** The note on each connector reads "Last reported available
  at …". A cached copy can therefore never appear as current availability.
- If there is no saved copy, the bundled reference list is shown with all statuses unknown and its own
  banner.

**Never cached or replayed:** charging start and stop, top-ups, payments, refunds or any charger command.
These need a live connection, and the server is authoritative. The Driver has no outbox, so nothing is
re-sent when connectivity returns. The session in progress is recovered by reading its state from Core
(`recover()`), not by repeating commands.

Tests:
- `apps/driver/test/siteCache.test.ts`
- e2e "live build offline: the saved charger list shows its age and never current availability"

## Outstanding (external)

- REAP chooses and contracts a tile provider and a routing provider (or self-hosts OSRM with Grenada
  OpenStreetMap extracts, under the ODbL attribution rules).
- Native map SDK evaluation for the store builds is optional. The WebView map works on device but has not
  been tested on physical devices; see docs/phase5-completion-report.md §15.
