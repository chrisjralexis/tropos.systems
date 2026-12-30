# Tropos Driver (apps/driver)

**Purpose:** the EV driver's app.
- Find chargers and start and stop charging.
- Pay by wallet or card.
- Read receipts and report a problem.
- Manage vehicles, privacy and devices.

## Workflows

1. **Find and charge:** map or list → station → scan or type the code → choose how to pay → start → stop → receipt.
2. **Pay:** wallet (top up first), card (simulated), or the fleet's account for an assigned vehicle.
3. **Something went wrong:** report from the receipt or from Help → a case at the site's operator → replies arrive as notifications.
4. **Own data:** vehicles, home-charging log, privacy settings, export and deletion, devices signed in.

## Entry points and modules

**Stack:** Expo SDK 57 / React Native 0.86, for iOS, Android and the web. **Read the versioned Expo documentation before changing Expo or native code.**

**Modes:**
- **Demo build** (no `EXPO_PUBLIC_TROPOS_API_URL`): bundled synthetic data and a simulated charging flow.
- **Live build:** Tropos Core through `state/useLiveDriver.ts`.

**State:**
- `state/AppState.tsx` is one context with navigation as a stack (`state/navigation.ts`).
- Mapping from API shapes is in `state/liveMapping.ts` (pure, tested).
- The charging phase comes from the server's session state (`state/chargingFlow.ts` `phaseOf`).
- `components/SessionQuestions.tsx` explains one's own session on the receipt; Core answers in `services/session-evidence.ts` ([docs/120](../../120-intelligence-of-every-product.md)). Nobody else can open that, and no organisation reads that it was asked.

**In Core:** `modules/sites.ts`, `charging.ts`, `driver.ts`, `vehicles.ts`, `support.ts`, `home-charging.ts`, `privacy.ts`, `payments.ts`.
**Tables:** [Charging and vehicles](../reference/schema.md#charging-and-vehicles), [Payments, wallet and money](../reference/schema.md#payments-wallet-and-money).

## Screen → code → API

| Screen (`Screen` id) | File | Main API (live) |
|---|---|---|
| Welcome, Sign in (`welcome`, `signin`) | `screens/WelcomeScreen.tsx`, `SignInScreen.tsx`; `data/auth.ts` | `POST /v1/auth/session` (OIDC, PKCE) or `/v1/auth/dev-login` (demo) |
| Home (`home`) | `screens/HomeScreen.tsx` | `/v1/me`, `/v1/sessions`, `/v1/wallet`, `/v1/me/spending` |
| Map, Station, Directions (`map`, `station`, `directions`) | `screens/MapScreen.tsx`, `StationScreen.tsx`, `DirectionsScreen.tsx`; `components/mapHtml.ts`; `config/mapProviders.ts` | `/v1/sites`, `/v1/me/favourites`; tiles and routing only from configured providers |
| Scan (`scan`) | `screens/ScanScreen.tsx` | `/v1/chargers/resolve` |
| Session, Complete (`session`, `complete`) | `screens/SessionScreen.tsx`, `CompleteScreen.tsx` | `POST /v1/sessions` (idempotency key), `/v1/sessions/{id}`, `/stop`, `/receipt` |
| History, Analytics (`history`, `sessions`, `analytics`) | `screens/HistoryScreen.tsx`, `AnalyticsScreen.tsx` | `/v1/sessions`, `/v1/me/spending` |
| Wallet, Top-up (`wallet`, `topup`) | `screens/WalletScreen.tsx`, `TopupScreen.tsx` | `/v1/wallet`, `POST /v1/wallet/topups` |
| Report a problem, Your reports (`issue`, `reports`) | `screens/IssueScreen.tsx`, `ReportsScreen.tsx`; `state/reports.ts` | `POST /v1/support/cases`, `/v1/sessions/{id}/refund-request`, `/v1/support/cases/mine`, `/v1/support/cases/{id}/events` |
| Garage, Vehicle, My EV (`garage`, `vehicle`, `ev`) | `screens/GarageScreen.tsx`, `VehicleScreen.tsx`, `MyEvScreen.tsx` | `/v1/vehicles`, `/v1/vehicles/{id}/archive` |
| Connect vehicle data, Consent (`connect`, `consent`) | `screens/ConnectScreen.tsx`, `ConsentScreen.tsx` | `/v1/consents`, `/v1/consents/{id}/revoke` (telematics simulated) |
| Notifications (`notifications`) | `screens/NotificationsScreen.tsx`; `data/device.ts` | `/v1/notifications`, `/v1/notifications/read`, `/v1/me/push-tokens` |
| Account, Privacy, Permissions, Devices | `screens/AccountScreen.tsx`, `PrivacyScreen.tsx`, `PermissionsScreen.tsx`, `DevicesScreen.tsx` | `/v1/me/privacy`, `/v1/me/export`, `/v1/me/erasure`, `/v1/auth/sessions`, `/v1/auth/sessions/{id}/revoke` |
| Home charging (`homecharge`) | `screens/HomeChargeScreen.tsx`; `components/HomeChargingLog.tsx` | `/v1/me/home-charging` (the driver's own records; nothing is measured) |
| Refer & earn (`rewards`) | `screens/RewardsScreen.tsx` | none: the live build says it does not exist |

The full file → endpoint list is generated in [reference/client-api-map.md](../reference/client-api-map.md#tropos-driver).

## Roles

`driver` (public, wallet or card) and `fleet_driver` (assigned fleet vehicle; may use the fleet account).

## Rules the app keeps

- **Own records only:** a live screen never shows a value of the design demo, not even labelled as a sample. `tests/e2e/c103c-driver.spec.ts` opens every screen and checks it.
- **Finished is finished:** after something is saved, a reload that fails is repeated (`reload` in `state/useLiveDriver.ts`). It never turns the action into "it failed", because the driver would then pay or report twice.
- **None or not loaded:** an empty list says "none" only when it was loaded.
- **Readable:** text of 11 px or more, controls of 44 px or more. The sweep measures both.
- **Charging:**
  - an unknown phase, or a payment that is not confirmed, is never shown as complete or paid;
  - Stop stays reachable while reconnecting;
  - a session that is still finalising says so.
- **Money:** minor units, shown with the tax basis; one currency at a time.
- **Offline:** last-known data is labelled with its age; a connector whose charger stopped reporting is never "available" ([docs/55](../../55-driver-maps-offline.md)).
- **What others type is text:** names, addresses and hours of a station come from its operator. The map is a page of its own (`mapHtml.ts`): escape them there, and use `inScript` for data in its script.
- **Secrets:** none in `EXPO_PUBLIC_*`; tokens in the secure store.

## Permissions and boundaries

A driver sees only their own sessions, wallet, vehicles and cases. The operator of a site sees the sessions at that site, without
the driver's profile. On an assigned fleet vehicle the fleet sees the session. Vehicle data needs an active consent for each kind of data.

## Configuration

Build-time and **public**, never secret: `EXPO_PUBLIC_TROPOS_API_URL` (empty = demo build), `EXPO_PUBLIC_TROPOS_DEV_EMAIL`,
`EXPO_PUBLIC_MAP_TILE_URL`, `EXPO_PUBLIC_MAP_TILE_ATTRIBUTION`, `EXPO_PUBLIC_ROUTING_URL`, `EXPO_PUBLIC_ROUTING_LABEL`. Native settings:
`apps/driver/app.json` and `eas.json`; `npm run verify:native` checks permissions and identifiers.

## Integration status

Chargers, card payments and vehicle data are simulated. Map tiles, routing and push notifications are not configured. The store
builds have not been made: accounts and approval are missing (OA-35).

## Limitations

- Map tiles and routing need licensed providers (none configured).
- Push needs an Expo token.
- App-store builds (EAS) are prepared but not produced ([docs/70](../../70-driver-native-testing.md)).
- Referral credit, connected home chargers and driving analytics do not exist. Home charging is a manual log.

## Tests

- **Unit** (Vitest): `npm test -w tropos-driver`.
- **Browser:** `tests/e2e/driver*.spec.ts`, `c103c-driver.spec.ts`, against the demo and live web exports (build them with `npm run e2e:prepare`).
- **API:** `charging`, `c3-driver-charging`, `driver-services`, `driver-vehicles`, `c93-driver-summary`, `c94-home-charging`, `c22-wallet-visibility` in `services/core-api/test`.
- **Native build:** `.github/workflows/native-build.yml` builds unsigned Android and iOS applications when the Driver changes.
- **Native checklist:** [docs/70](../../70-driver-native-testing.md).

## Extending it safely

| To add | Do |
|---|---|
| **A screen** | A `Screen` id in `state/navigation.ts`, a file in `screens/`, primitives from `components/ui.tsx`; a demo **and** a live path. The live path starts empty, never with a sample |
| **Data from Core** | A pure mapping in `state/liveMapping.ts` with a test, loading in `useLiveDriver.ts` |
| **A charging state** | `phaseOf` in `chargingFlow.ts`; unknown must stay "unknown", never "complete" |
| **A native module or permission** | Read the versioned Expo documentation, use `npx expo install`, then `npm run verify:native`. Every permission needs a sentence that the user reads |
