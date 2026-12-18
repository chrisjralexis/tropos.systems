> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 5.4 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.4-driver-experience`, from Phase 5.3 `8e847c2` (CI green)
- **Resume rule:** work through the list below in order. Each item is committed and pushed when it is verified.
- **Expo docs:** AGENTS.md asks for the v57 docs before Driver work; docs.expo.dev is blocked from this environment. Only APIs already used in the app (and its installed type definitions) were used: `AppState`, `BackHandler`, `expo-camera`, `expo-network`, `expo-file-system`.

| # | Workstream | State |
|---|---|---|
| 1 | Charging lifecycle and financial correctness | **Done** |
| 2 | Onboarding, vehicle management and account security | **Done** |
| 3 | Map, offline functionality and regional settings | **Done** |
| 4 | Interface, navigation and accessibility | **Done** |
| 5 | Cross-platform tests and handover | **Done**: `docs/phase5.4-completion-report.md` |

## Walkthrough method

`npm run demo`, then an automated walk through the live (API-connected) Driver at 390 × 844: welcome, sign in, Home, Map, Scan, start, Session, stop, Complete, History, Account, Wallet, Garage. Text and screenshots were saved per screen (`docs/screenshots/phase5.4/before-*`). Console errors: 0.

## 1 · Charging lifecycle and financial correctness

### Confirmed defects (all independently reproduced in code or on screen)

| Severity | Where | Defect |
|---|---|---|
| Critical | `AppState.stopSession` | Went to "Complete" after **any** stop attempt: `live.stop().then(() => setScreen('complete'))` ignored the result. A failed or timed-out stop showed a completed, paid session |
| Critical | `useLiveDriver.stop` | Waited about 4 s for completion, then returned `true` even if the session was still `finishing` or `charging` |
| Critical | `CompleteScreen` | "SESSION COMPLETE · PAID" was hard-coded. A completed session whose wallet debit failed (`payment.status = failed`) was shown as paid and "SETTLED" |
| Critical | `useLiveDriver.pollSession` | The first failed poll set an error but kept the interval; there was no backoff or "reconnecting" state. On the web the error banner hid the session |
| Critical | `data/live.pickConnector` | Returned a **site-wide flat index**. At a site with several chargers it can start a different physical connector from the one intended. The Driver never sent `chargerId` |
| High | `useLiveDriver.start` / Core `POST /v1/sessions` | Each tap made a new idempotency key, so a double tap or a retry after a timeout could open two sessions. The server had no "one active session per driver" rule |
| High | Core `POST /v1/sessions/:id/stop` | A second stop on a `finishing` session returned 409, which the app showed as an error |
| High | `recover()` | Ignored `interrupted` sessions. A timed-out start was reported as a failure even when the session had been opened |
| High | `ScanScreen` (live) | Showed the **selected** station's tariff, not the scanned charger's. No vehicle-compatibility check before starting |
| High | `CompleteScreen`, `ReceiptSheet` | "VAT 15%" and "Idle fee 0.00" hard-coded. "View receipt" built a receipt with `GND-GA-01`, "REAP Charge · Grand Anse", "Kona Electric" and "12 Sep 2026" |
| High | `SessionScreen` (live) | Header "REAP Charge · Grand Anse" and "CCS2 · Kona Electric" hard-coded. States `suspended`, `finishing` and `interrupted` had no presentation |
| High | `AppState.money` | Converted to USD at a fixed 2.7 rate ("Display currency" toggle). There is no verified exchange-rate source |
| High | `DeclinedSheet` (live) | "Your bank declined … Visa ···· 4417 … reserved for 4 minutes": sample card and an invented hold. The real reason (wallet floor, currency mismatch) was not shown |
| Medium | `SessionScreen` | The "Support" button did nothing. There was no way back to Home while charging, and no indication that leaving the screen does not stop charging |
| Medium | Session screen ring | Showed "—" with an empty ring when the battery level is not reported |
| Medium | Top-up | No protection against duplicate submission; the sample "Visa ···· 4417" was shown in live mode |
| Medium | CO₂ line | Used the design Kona's efficiency for any vehicle |

### Corrections

**Core API (minimal contract changes, documented in `docs/api/openapi.yaml`)**
- `GET/POST /v1/sessions…` now return the session's own context: `siteName`, `chargerOcppId`, `connectorStandard`, `connectorPowerKw`, `vehicleLabel`, `territory`, `timeZone`, `tariff` (the version priced for this session, with currency and tax rate), `paymentMethod`, `paymentStatus`, `receiptNumber`, `stopRequestedAt`. No new privileged path: the existing `db.sys` call in `respond()` was extended; the caller has already passed the RLS-scoped load.
- `POST /v1/sessions`:
  - refuses a second active session for the same driver (409 `active_session`, with the existing session's id);
  - accepts `expectedTariffVersionId` and refuses with 409 `tariff_changed` when the price changed after the driver saw it.
- `POST /v1/sessions/:id/stop` is idempotent: a repeated stop, or a stop of a finishing or finished session, returns the session as it is now.
- `GET /v1/chargers/resolve` returns the scanned site's tariff in force. A charger without a tariff is not startable. Its two queries share one existing privileged call.
- `GET /v1/sites` adds `tariff`, `territory`, `timeZone` and each charger's `lifecycle`.
- Connector status is **not** pre-checked at start: the charger stays the authority, and its refusal is recorded as a failed session (existing behaviour and tests).

**Driver**
- New pure module `state/chargingFlow.ts`:
  - phase from server state only: authorising, connecting, charging, suspended, stopping, finalising, interrupted, completed, failed;
  - settlement separate from completion: settled, fleet account, payment failed, pending, not charged;
  - start problems (unconfirmed after timeout, insufficient balance, currency mismatch, active session, tariff changed) and stop problems;
  - currency label without conversion; tax label from the tariff's rate.
- `useLiveDriver` rewritten around it:
  - polling survives errors (backoff to 15 s, "Reconnecting" with the last update time and "Retry now");
  - re-reads the session when the app returns to the foreground;
  - start, stop and top-up are guarded against duplicate submission, and a retried start or top-up reuses its idempotency key;
  - a timed-out start looks for the session before reporting anything;
  - `active_session` reopens the existing session;
  - sign-out clears every account value, stops polling and discards in-flight responses (account epoch).
- Navigation: Complete opens only when Tropos reports the session ended, and only from the Session screen. The Session screen has "‹ Home – charging continues if you leave this screen". Home and the Charge tab reopen an open session. A recovered session opens once the driver is past sign-in.
- Session (live):
  - every value comes from the session;
  - with no battery level, the ring shows kWh delivered and says so;
  - cost is labelled "Estimated" (from the session tariff);
  - cards for paused, finalising, interrupted, reconnecting and "stop not confirmed";
  - the stop button becomes "Stopping…" or "Finalising…" and is disabled.
- Complete (live): headline from the settlement ("PAID" only when captured). Tariff, session fee, idle fee, tax label and total come from the priced session, in its currency. An unpaid session shows "UNPAID" with "Top up wallet" and "Report issue". The receipt is built from the session.
- Scan (live): shows the scanned station and its own tariff (and idle fee), warns when it differs from the selected station, checks the vehicle connector, and blocks planned, unpriced or unavailable connectors with the reason.
- Payment-refusal sheet (live): the API's reason (wallet minimum in the wallet currency, or currency mismatch) and "Top up wallet". No card and no hold.
- Wallet, top-up, history and receipts: wallet or transaction currency; "Sandbox card (simulated)"; payment status per history row. The fixed-rate USD conversion was removed. Account explains that Tropos does not convert currencies.
- CO₂ estimate uses the session vehicle's own efficiency; with no vehicle, no estimate.
- The offline charger copy keeps only public stations and is deleted at sign-out (it could contain restricted sites).

### Tests

- **Core** `charging.test.ts`, 5 new tests:
  - one active session per driver;
  - session context;
  - idempotent stop (wallet debited once);
  - tariff changed;
  - resolve returns that charger's tariff.

  One test changed actor: "refuses a second session on an occupied connector" now uses a second driver. The same driver is now refused earlier by the new rule, which has its own test. Its assertions are unchanged.
- **Driver unit** `charging-flow.test.ts` (16; Driver total 39). `data.test.ts`: the connector-pick assertion now expects `{chargerId, connectorNo}` instead of a flat index (contract change; the same connector is chosen).
- **Browser** `tests/e2e/driver-charging.spec.ts` (11):
  - timed-out stop;
  - session stuck finalising;
  - completed but unpaid;
  - scan at a different station;
  - incompatible connector;
  - insufficient balance;
  - duplicate taps;
  - recovery after reload, then Home and reopen;
  - sign-out and public-only cache;
  - another currency (BBD, no conversion);
  - 320 × 568 reachability.
- The existing Driver browser tests (11) pass unchanged.
- **Results at this checkpoint:**
  - `npm run check`: pass (Core 322, shared 23, API client 4, Driver 39);
  - full Playwright suite 61/61;
  - Core charging, driver, interop, workflow and privileged-path tests on PostgreSQL 16 with RLS: 54/54.

## 2 · Onboarding, vehicle management and account security

### Confirmed defects

| Severity | Where | Defect |
|---|---|---|
| Critical (security) | Core `POST /v1/sessions` | A driver could start a session tagged with **another person's** vehicle. RLS makes every personal vehicle in the shared public-driver tenant visible to that tenant's members, and the start route checked only visibility. Found by the new cross-tenant test |
| High | `VehicleScreen` | Prototype "Hyundai Kona Electric 2023, 64 kWh, G 4182"; "Save vehicle" only navigated Home. No registration existed in the API |
| High | `AppState` vehicles | A live account with no vehicles was shown the design's Kona and Leaf |
| High | Vehicle statistics | Matched sessions to vehicles by **model name** and summed all history as "this month" |
| High | My EV (live) | Showed the demo battery (42 %), range, odometer "18 412", plug "57.2 kW" and "Hyundai Bluelink" for real accounts |
| High | Consent (live) | Sample "BYD Atto 3", "sign in at BYD", and a "Remote charging controls" scope that Tropos does not have |
| Medium | Garage | Simulated telematics labelled "LIVE · SIM.OEM"; no way to remove a vehicle; fleet assignment not shown; "2 vehicles" hard-coded in Account |
| Medium | Sign-in after sign-out (sandbox) | "Sign in" went to the OIDC flow, which the sandbox does not configure |
| Medium | Devices & sign-ins (live) | Sample devices under a "not available" banner, although the API lists and revokes real sessions |

### Corrections

**Core**
- `POST /v1/vehicles`: the caller registers their own vehicle (validated make, model, plate, battery 5–250 kWh, inlet from the supported list, optional efficiency).
- `POST /v1/vehicles/:id/archive`: own personal vehicles only. Refused while charging or while data sharing is active. Archived, not deleted, so receipts keep it. Archived vehicles are not listed and cannot start a session.
- Migration `0020_driver_vehicles.sql`:
  - efficiency becomes optional (unknown stays unknown);
  - `archived_at`;
  - plate unique among vehicles in use.
- Start requires the caller's own vehicle or one assigned to them (fixes the security finding).
- `kmPerKwh` is `null` when unknown. CO₂ estimates are omitted then.

**Driver**
- Live vehicle form: nothing pre-filled, plain-language port choices, validation, keyboard-safe scrolling. The new vehicle becomes active.
- Garage:
  - empty state;
  - "Remove vehicle" with confirmation;
  - fleet assignment line;
  - labels MANUAL, SIMULATED DATA, CONNECTED, DATA STALE, NO RECENT DATA, FLEET.
- Home: "+ Add your vehicle" when the account has none. Statistics are per vehicle id, current month.
- My EV (live): values only from the active vehicle's data points; otherwise "—" with the reason ("no data link" or "not reported recently"). No odometer, plug state or charge limit is invented.
- Connect and Consent (live): "Simulated vehicle data (beta)", read-only, "cannot start, stop, unlock or otherwise control your vehicle". The control scope is never offered. The fleet route explains that assignment happens in Operations.
- Devices & sign-ins (live): the account's real sessions from `GET /v1/auth/sessions`, each with "Sign out".
- Sign-out and account switch: every account value is cleared, polling stops, in-flight responses are discarded, the offline cache is deleted, and the active vehicle and navigation history are reset. Sign-in after sign-out works in the sandbox.

### Tests
- **Core** `driver-vehicles.test.ts` (7):
  - registration;
  - validation;
  - duplicate plate;
  - cross-tenant: cannot see, use or remove another driver's vehicle;
  - fleet vehicle not removable;
  - consent blocks removal;
  - archive then reuse;
  - unauthenticated.
- **Browser** `driver-account.spec.ts` (5):
  - no-vehicle account;
  - register, then remove;
  - account switch;
  - consent wording;
  - real devices list.
- **Results:**
  - `npm run check` pass (Core 329, Driver 39);
  - Playwright 66/66;
  - PostgreSQL RLS: vehicles, charging, privileged paths 28/28.

## 3 · Map, offline functionality and regional settings

### Confirmed defects

| Severity | Where | Defect |
|---|---|---|
| High | `App.tsx` offline banner | On task screens (Session, Scan, Complete) the banner was positioned at `bottom: 0`, over the primary action ("Stop charging"). On the Map it stacked with the offline-list banner |
| High | Distances | Every "km away" and "nearest" is measured from a fixed point in Grand Anse; the app does not read the device location. This was presented as the driver's own distance |
| High | Currency | Map pop-ups ("EC$/kWh"), the map sheet, Station details and the sign-in note ("Receipts are emailed in EC$ and USD") assumed EC$ or claimed dual-currency receipts |
| Medium | Map | With no licensed basemap, the default view was pins on a blank background; the list lacked prices and connector types. There was no compatibility filter |
| Medium | Availability freshness | The registry was read once at start; the list did not say when availability was observed. A connector on a stale charger relied on a server substitution ("offline") |
| Medium | Time zones | History, receipts and notifications were fixed to `America/Grenada` regardless of the site |
| Medium | List layout | The list panel had a fixed top offset and was covered when the offline banner appeared |

### Corrections
- One connectivity notice, above the tab bar only. Task screens show their own state (the Session screen's "Reconnecting" card), and the Map's offline-list banner replaces it there. Its wording no longer suggests offline charging.
- Live distances read "x km from Grand Anse", and Home's section is "CLOSEST TO GRAND ANSE" (the device location is not used yet).
- Prices show each station's own tariff currency in the list, map pop-up, sheet, Station details, Home and Scan.
- The station list is the default when no basemap is configured. Each row has price, ports, power, status and distance, with full accessible labels.
- New "Fits <port>" filter from the active vehicle.
- "Availability as of HH:MM" on the list. The registry refreshes every 2 minutes and on return to the foreground.
- A stale charger's connector becomes `unknown` in the client too, never "available". The list panel sits below the search and filters, whatever their height.
- Session and history times use the site's territory time zone. Notification times use the device's own time zone.
- Offline cache: public sites only, deleted at sign-out (workstream 1). No charging command or payment is queued or replayed offline.

### Tests
- Browser `driver-discovery.spec.ts` (5):
  - list default with prices and honest distances;
  - parish search;
  - "Fits CCS2";
  - stale availability never shown as free;
  - offline during a session ("Reconnecting", Stop uncovered, recovery).
- Driver unit: site time zone and distance label (Driver total 41).
- **Results:** `npm run check` pass; Playwright 71/71.

## 4 · Interface, navigation and accessibility

### Confirmed defects

| Severity | Where | Defect |
|---|---|---|
| High | Fleet charging | The Driver always paid from the wallet. A fleet driver charging an **assigned fleet vehicle** was refused for insufficient balance instead of billing the fleet account |
| High | Colour contrast (axe, every screen) | `textFaint` 2.9:1, `navOff` 2.5:1, `textOnDarkMuted` 3.0:1 on teal, `textFaintDark` 2.1:1, `success` 3.7:1, `amberInk2` 3.9:1. `textMuted` was used on dark cards (2.4:1), `chipMuted` as text (1.9:1), and Green Power map pins were 4.05:1 |
| Medium | Tab bar | Placeholder shapes (square, circles, bars, "QR"). Role semantics were missing, so screen readers could not tell which screen was current |
| Medium | Switches and radios | Map filters, vehicle-port and issue-reason radios, and notification toggles had no checked state or name for assistive technology |
| Medium | Garage | Nested interactive controls (Remove inside the selectable card) |
| Medium | Back navigation | Headers went to a fixed parent screen, not where the driver came from (receipt, garage, notification) |
| Low | Touch targets | "Mark all read", "Request account erasure…" and the search field were under 44 px high |
| Low | Session | "Last update" used the device clock's time zone while the receipt used the site's |

### Corrections
- Fleet vehicles start with `paymentMethod: fleet_account`; the server still checks the assignment. Scan shows "Pay with: Fleet account" or "Tropos wallet (sandbox)", and Complete shows "BILLED TO FLEET ACCOUNT".
- Contrast tokens adjusted within the same hues, the same approach as the A-25 fix in Phase 5.1:
  - `textFaint` and `navOff` → `#666A77`;
  - dark-surface muted text → `#A9C6C5`;
  - `textFaintDark` → `#9DBAB9`;
  - `success` → `#0B7A5E`;
  - `amberInk2` → `#85631C`.

  Dark-card text now uses the dark-surface tokens. Map pins for Green Power use a slightly darker green.
- Tab bar with line icons (home, map pin, receipt, person; QR, or a lime bolt while charging), 11 px labels, and "<name>, current screen" for the active tab. The Charge tab reads "Charging" and opens the session while one is open.
- `aria-checked` and names on every switch and radio. Garage card actions are no longer nested.
- `ScreenHeader` Back returns to the previous screen first, falling back to the parent. Android hardware Back uses the same history and never cancels a charge.
- Touch targets raised to 44 px. Session times use the site's time zone.
- Experience Centre (development only):
  - **seven Driver journeys** (new EV owner, finding a compatible charger, simulated charging and payment, garage and consent, interrupted connectivity, fleet-assigned vehicle, billing dispute through Operations);
  - Driver persona links (`?as=`, development sign-in only, ignored under OIDC; synthetic `@example.invalid` addresses only).

### Responsive and accessibility sweep (web build, Playwright)
- **Sizes:** 320×568, 360×800, 375×667, 390×844, 430×932.
- **Screens (18):** welcome, Home, Map list, Station, Scan, Session, Complete, Receipt, History, Account, Wallet, Top-up, Garage, vehicle form, My EV, Privacy, Notifications, Help.
- **Before fixes:**
  - no horizontal overflow at any size;
  - axe serious or critical violations on 17 of 18 screens;
  - 3 small targets.
- **After fixes:** 90/90 checks with no overflow, no serious or critical axe violations, and no target under 24 px.
- **Not verified:** native iOS and Android rendering, safe areas on real notched devices, system font scaling on device, VoiceOver and TalkBack, landscape on device. These need physical-device testing.

### Tests
- Browser `driver-ui.spec.ts` (4):
  - tab names and current screen;
  - Back history;
  - fleet persona link with fleet-account billing;
  - axe at 320 × 568 on five screens.
- **Results:**
  - `npm run check` pass;
  - Playwright **75/75**;
  - `npm run demo:smoke` pass (32 Operations links, 7 Energy and Driver personas).

### Screenshots
`docs/screenshots/phase5.4/`: `before-driver-*` (5.3 state) and `after-driver-*` (same walkthrough, plus sweep shots at 320 and 390).

## 5 · Cross-platform tests and handover

- Core API on PostgreSQL 16 with RLS: whole suite 329/329.
- Native configuration verification: OK (no binary built).
- Completion report written; docs index and PR #9 updated.
