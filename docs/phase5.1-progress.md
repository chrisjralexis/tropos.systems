> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 5.1 · Product polish: recovery checkpoint

- **Branch:** `feature/tropos-phase5.1-product-polish`
- **Base:** Phase 5 `2e6df24`
- **Draft pull request:** targets `feature/tropos-phase5-pilot-commercial-readiness`

## Recovery

The interrupted session left every change uncommitted on the local branch: 59 files, nothing lost and
nothing reset. All of it was reviewed, verified and committed as described below. No work had to be
rebuilt.

## Completed improvements

**Experience Centre and startup**
- `npm run demo` starts the whole ecosystem with one command (Core API :4000, Operations :3000, Energy :5174, Driver web :8081).
- The Driver web build is served with a same-origin `/api` proxy (`scripts/driver-server.mjs`).
- The Tropos Experience Centre (`/start.html`, development profile only) links every app, every demonstration role and six guided walkthroughs, and shows a live Core API status check.
- Energy accepts `?as=<synthetic account>` deep links under development sign-in only; OIDC ignores them.
- `.replit` runs `npm run demo` and exposes port 8081.
- The README and setup docs now give the current branch and command.

**Accessibility (A-25)**
- Grey text changed from `#6B6E7A` to `#5F6270`, and the teal sub-label from `#8FB3B2` to `#A9C6C5`. Both now meet WCAG AA contrast.
- Applied in the shared design tokens and in the Operations, Energy and Driver apps. Hue and brand are unchanged.

**Operations**
- Release-planning tags ("MVP") are hidden in the live console. Modules not yet built show "PREVIEW".
- Alerts read "has never reported" instead of "no heartbeat for never".
- Dispute alerts show readable text instead of raw ids.
- The operator KPI row fits on one line.

**Energy**
- KPI tiles no longer overflow: the badge wraps under the label.
- The chart's unit label no longer overlaps the axis.
- Role names are shown in plain words.
- The "More client reports" buttons now sit in a titled card.
- **New UI for existing Phase 5 endpoints:**
  - *Energy data* card: check, then import a CSV with a line-numbered error report, and export 30 days with provenance.
  - *Monthly report sign-off* card: the client reviews the report, then accepts or disputes it against that exact content.

**Driver**
- The web map now works. It previously showed "React Native WebView does not support this platform". A web iframe implementation now shares the bundled Leaflet page with the native WebView (`mapHtml.ts`).
- The map no longer crashes when no tile provider is configured.
- The station sheet's buttons no longer overlap the price.

## Errors encountered and root causes

| Error | Root cause | Correction |
|---|---|---|
| Driver map blank on the web | `react-native-webview` has no web implementation | Added `TroposMapView.web.tsx` (iframe plus postMessage bridge) |
| Web map screen crashed: "e is not a function" | (1) The web file imported `./TroposMapView`, which Metro resolves to the `.web` file itself, so `buildHtml` was undefined. (2) The effect returned the result of `__apply`, which React treats as a cleanup function | Moved the shared HTML into `mapHtml.ts`; the effect now has a block body |
| Leaflet error "Map has no maxZoom specified" | A **Phase 5 regression**: once the public tiles were removed, no layer set `maxZoom`, which marker clustering requires. It affected native too | `maxZoom` set on the map itself |
| Experience Centre script blocked | The Operations CSP (`script-src 'self'`) forbids inline scripts | Moved the script to `/start.js`, gated to the development profile like `/start.html` |
| `npm run demo` reported `EADDRINUSE :3000` / `:4000` | A previous demo's processes were still running; this was a local environment problem, not a code defect | Stop earlier runs before starting a new one |
| e2e: strict-mode violation on `input[type=file]` | The new Energy data card adds a second file input | The test targets `data-testid="document-file"`. Its assertions are unchanged |

No test was weakened, and no security control or permission was changed. Deep links work only under
development sign-in, and the Experience Centre returns 404 outside development (tested in
`server.test.mjs`).

## Tests actually executed (2 Dec 2026, local)

- `npm run check`:
  - secret scan, bundle and reference freshness checks, typecheck;
  - 291 Core API, 23 shared, 4 API client and 21 Driver tests passed.
- Operations server tests: 12/12 passed.
- Playwright e2e: **41/41 passed**. New tests:
  - Experience Centre links;
  - Driver web map renders;
  - CSV check and import, plus the client's report sign-off.
- Manual visual review: screenshots in `docs/screenshots/phase5.1/`.
- CI: see the pull request checks.

## Remaining polishing tasks (not done)

- Driver: the tab-bar icons are placeholders. There is no basemap until REAP contracts a tile provider (set `EXPO_PUBLIC_MAP_TILE_URL` before export).
- Operations: the platform Organisations table shows "—" for sites, chargers and energy, because the API does not provide them. It needs either counts or the columns removed.
- Operations: `OpsApp.tsx` is still large; consistent empty, error and permission states still need a pass across every view.
- Energy: the equipment table is dense on tablets, and the site page is long (consider tabs).
- EC$ wording in app copy (A-17 remainder); responsive check at tablet widths; device testing.

## Final commit and pull request

- Code commit: `060708f8a6b4135543268ffe02cd42cad056cf48` (this checkpoint file is updated in the next commit).
- Draft PR: https://github.com/chrisjralexis/troposEVapp/pull/6
