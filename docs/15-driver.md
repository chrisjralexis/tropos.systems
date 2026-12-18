> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the Driver guide](handbook/products/driver.md) in the [developer handbook](handbook/README.md).

# 15 · Tropos Driver: API completion and state structure

Status as of 30 Nov 2026, branch `feature/tropos-ecosystem-beta-readiness`.

## Modes

- **Demo** (no `EXPO_PUBLIC_TROPOS_API_URL`): the design's bundled fixtures, labelled DEMO DATA.
  This is unchanged, and it's what design reviews and the store-preview builds use.
- **Live sandbox** (`EXPO_PUBLIC_TROPOS_API_URL` set): every journey below reads and writes Tropos Core,
  labelled SANDBOX. Chargers and payments are simulated.

## State structure (refactor)

The single provider (`src/state/AppState.tsx`, 1,132 lines) has been split up. Screens still use
`useApp()`, so none of them changed in structure.

| File | Responsibility |
|---|---|
| `src/state/useLiveDriver.ts` | Live domain: sandbox sign-in, registry refresh, vehicles and fleet assignment, wallet and ledger, top-ups, history with receipts, the charging journey (start, poll, stop, wait for pricing and receipt), and issue reports and refund requests |
| `src/state/useStationFilters.ts` | Station finder: search, filters, selection, directions target, favourites |
| `src/state/useDemoCharging.ts` | The design's demo charging ticker and the interrupted scenario |
| `src/data/demo.ts` | Demo fixtures, moved out of the provider |
| `src/state/AppState.tsx` (850 lines) | Composes the hooks, derives the display values (money, VAT split, provenance labels) and handles navigation |

## Live journeys (end to end)

1. Sign in (sandbox account; OIDC replaces this before beta. See ADR-0005)
2. Find a charger. The registry comes from Core, and unknown status is never shown as available.
3. Check the price. The tariff version in force at the selected site is shown, so a version published
   in Operations appears here (Operations e2e checks the API side).
4. Start charging on a compatible free connector for the active vehicle (its inlet, not hard-coded).
5. Authorising and connecting phases.
6. Charging. Battery level shows "BATTERY LEVEL NOT REPORTED" unless the car reports it.
7. Stop.
8. Priced receipt: the tariff version, integer minor units, net + VAT = total, and the receipt
   number `R-<TENANT>-<YEAR>-<6 digits>`.
9. History of completed and failed sessions, with receipts.
10. Report an issue. Billing reasons become a refund request against the session's payment, and
    other reasons become a support case routed to the site operator, who sees the meter evidence.
11. Wallet: the balance and ledger, and top-ups through the sandbox provider. No card fee is shown in
    the sandbox, because none is charged.

Vehicles in live mode come from `GET /v1/vehicles`. The telematics link is LIVE or DATA STALE (from
the reading's age), NO RECENT DATA, or ADDED MANUALLY. A fleet vehicle shows the departure time and
required charge that the fleet manager set in Operations.

## Tests

- Unit (`apps/driver/test`, 8 tests): registry derivation, API site mapping, history mapping
  (receipt number, unknown energy shown as "—", no invented cost) and issue routing.
- e2e (`tests/e2e/driver.spec.ts`, 5 tests): demo labelling; demo receipt reconciles; live charging
  through the API; a live refund request reaches the operator's disputes queue with evidence; a live
  top-up changes the Core wallet balance by exactly the amount.

## Not done / limitations

- The Expo SDK 57 documentation (docs.expo.dev) could not be reached from the build environment. No
  new Expo APIs were introduced. The changes are React state and `fetch` only.
- Native iOS and Android builds were **not** run. Only the web export was built and tested.
- Notifications, rewards, home charging and connected-services screens are still design samples in
  both modes.
- Consent grant and revoke are available in the API and client (`grantConsent`, `revokeConsent`).
  The Consent screen is not yet wired to them.

## Phase 3 — live features and native readiness

**Live features (Core API):** OIDC + PKCE sign-in (`expo-auth-session`), tokens in the platform
keystore (`expo-secure-store`, `WHEN_UNLOCKED_THIS_DEVICE_ONLY`) or `sessionStorage` on web, session
recovery after restart, offline banner (`expo-network`), QR scanning (`expo-camera`) with typed-code
fallback, notification inbox and preferences, push token registration (`expo-notifications`),
receipt download and sharing (`expo-file-system` + `expo-sharing`), privacy export/erasure/notice,
telematics consent grant/revoke, crash reports to `/v1/client-errors`. Deferred design-only screens
(Rewards, Home charging, Analytics, Devices, brand picker) carry a "not available in the beta" banner
in live builds. Screens use `useApp().liveDriver` for live-only actions instead of more AppState fields.

**SDK compatibility:** docs.expo.dev was not reachable from the development environment. Every
module version comes from `expo/bundledNativeModules.json` for SDK 57, and every API used was checked
against the installed type definitions.

**Native configuration:** `app.json` — bundle id / package `gd.reap.tropos.driver`, scheme `tropos`
(OIDC redirect `tropos://auth`), camera permission text, microphone explicitly not requested,
background location blocked, `runtimeVersion` policy `appVersion`. `eas.json` profiles:
`development` (emulator, local API), `beta-internal` (Android APK, internal distribution),
`beta-testflight` (iOS store build for TestFlight), `production` (disabled until launch).

### Reproducible native builds (needs REAP-owned Expo, Apple and Google accounts)

```bash
cd apps/driver
npx eas-cli login                       # REAP's Expo account
npx eas-cli init                        # writes extra.eas.projectId into app.json — commit it
# Set EXPO_PUBLIC_TROPOS_API_URL in eas.json to the real staging URL first.
npx eas-cli build -p android --profile beta-internal     # APK for internal testers
npx eas-cli build -p ios --profile beta-testflight       # needs Apple Developer team + App Store Connect app
# Submission (TestFlight / Play internal track) only after REAP approves: eas submit --profile beta-testflight
```

Local alternative without EAS: `npx expo prebuild` then `npx expo run:android` (Android SDK) or
`npx expo run:ios` (macOS + Xcode). In the development session `expo prebuild --platform android` was
run to confirm the config plugins (camera, notifications, secure store, scheme, removed microphone
permission) and then discarded; **no native binary was compiled** (no Android SDK or Xcode) and
nothing was submitted to any store.

**Versioning:** `version` in `app.json` is the user-facing version; EAS remote app versioning
(`appVersionSource: remote`, `autoIncrement`) manages build numbers/version codes.

## Phase 4 — navigation and native configuration

**Back navigation (fixed).** Before Phase 4 there was no Android hardware-back handling, so the system
back button left the app from any screen. `src/state/navigation.ts` now keeps a history, and back
returns to the previous screen:

| Rule | Behaviour |
|---|---|
| Roots | Home and Welcome are roots. Going to them clears the history, and back from them uses the OS default (leave the app). |
| Session and receipt | Back from **Session** or **Complete** returns Home. Charging continues: stopping is always an explicit action. |
| Transient screens | **Scan**, **Top-up** and **Sign-in** are never returned to. |
| Revisits | Revisiting a screen pops back to it instead of growing a loop. |

The rules are unit-tested (`test/navigation.test.ts`). Screens' own back buttons keep their explicit
targets.

**Native configuration gate (new, in CI).** `npm run verify:native` runs `expo prebuild` for Android
and fails on any prebuild warning or any permission outside the allow-list. The allow-list is CAMERA
(QR scan), INTERNET, POST_NOTIFICATIONS and VIBRATE.

Phase 4 added these to `blockedPermissions`:
- `SYSTEM_ALERT_WINDOW`
- `READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` (receipts use app-scoped storage)

Background location and microphone were already blocked. `expo-system-ui` (SDK-matched `~57.0.4`) was
added so `userInterfaceStyle` applies on Android.

**What is verified:**
- Native project generation
- The final permission set
- The application id
- Web exports exercised by e2e

**Not verified:**
- **No APK, AAB or IPA has been compiled.** The environment has no Android SDK or Xcode.
- EAS cloud builds need an Expo account, which REAP has not yet approved.

**Next step:** with REAP's Expo account, run `npx eas-cli build -p android --profile beta-internal`.
Then install the APK on two physical Android devices and run the checklist in
`docs/27-beta-handbook.md`. About 4–8 h, including signing-key custody.
