# 70 · Tropos Driver: native readiness review and internal testing procedure (Phase 6 WS7)

**Status:**
- **Compiled, not installed:** both applications compile unsigned in the `Native build` workflow ([docs/104](104-mobile-readiness.md)). Nothing has been installed on a phone. Signed builds and store testing need REAP's Apple Developer and Google Play Console accounts.
- **Still disabled:** live payments, live charging and telematics. Internal builds point at **staging**, which runs `beta_staging` (simulated chargers and payments).

The evidence for both mobile applications, and the open Driver findings, are in [docs/104](104-mobile-readiness.md).

## 1 · Readiness review (code as of Phase 6)

| Area | Finding | Evidence | Remaining |
|---|---|---|---|
| Authentication and session renewal | OIDC with PKCE. Access token in memory; refresh token in SecureStore. Refresh rotation with reuse detection server-side | `live-driver` tests; Core `oidc`, `hardening` | Test on devices with a real IdP (token expiry while the app is backgrounded) |
| Recovery after restart | The active session reopens after sign-in ("Reconnected to your charging session") | e2e `driver-charging` | Verify after an OS kill on both platforms |
| Poor connectivity | "Reconnecting" state with the last update; Stop stays reachable; cached station list marked stale | e2e `driver-discovery`, `charging-flow` | Field test in Carriacou (low signal) |
| QR charging | Camera used only to scan a charger code; the permission text says so; code entry fallback | `app.json` (expo-camera plugin); e2e | Scan real QR labels in daylight and at night |
| Active sessions | Double taps send nothing; one session per driver enforced by the database; unconfirmed starts fail after 2 min, not retried | Core `concurrency`; e2e | — |
| Payments and receipts | Card capture recorded before the provider call; an unconfirmed outcome is never retried and is shown as needing attention (Phase 6 WS3) | Core `ambiguous-outcomes` | Real provider sandbox (Stage C) |
| Vehicles and fleet assignments | Personal vehicles private (RLS); fleet vehicle appears and disappears with the assignment | Core `security-audit`, `cross-platform` | — |
| Location | **Not requested.** Distances are from a labelled reference point. Adding `expo-location` needs the Expo SDK 57 documentation (blocked in this environment), a "while using the app" rationale, and an allow-list update in `scripts/verify-native-config.mjs` | `verify-native-config` (4 declared Android permissions: camera, internet, notifications, vibrate; the compiled application has 29, see [docs/104](104-mobile-readiness.md) D4) | Stage C |
| Push | `expo-notifications` installed; notifications are in-app only. Push needs APNs and FCM credentials and a server-side sender | `app.json` | Stage C |
| Build configuration | Bundle and package id `gd.reap.tropos.driver`. EAS profiles: `development` (emulator), `beta-internal` (APK), `beta-testflight`, `production`. Store version from EAS (remote) | `apps/driver/eas.json` | Replace `api.staging.tropos.invalid` with the real staging host |
| Accessibility | 90 responsive and axe checks on the web build (Phase 5.4); buttons named; 24 px minimum targets | e2e `driver-ui` | VoiceOver, TalkBack, 200 % font scaling, safe areas on notched devices |

**Fixed in this review:** the `development` EAS profile pointed the Android emulator at `http://10.0.2.2:8787`, the CitrineOS lab port. Core runs on 4000, so it now points at `http://10.0.2.2:4000`.

## 2 · Prerequisites (REAP)

1. **Apple:** Apple Developer Program membership (organisation, about US$99/year). App Store Connect app record for `gd.reap.tropos.driver`. A TestFlight internal group (up to 100 testers, all on the team).
2. **Google:** Play Console developer account (US$25 one-off). App record. An **internal testing** track (up to 100 testers).
3. **Expo:** an EAS account owned by REAP; the project linked (`eas init`); credentials managed by EAS.
4. **Staging:** a running staging environment (docs/67) with a real IdP client for the mobile app (redirect `tropos://auth`). Set `EXPO_PUBLIC_TROPOS_API_URL` in `eas.json` to it.
5. **Policy pages:** a privacy-policy URL (counsel-reviewed). App privacy answers: camera; account data; no tracking; no location.

## 3 · Build and distribute

```
npm ci
node scripts/verify-native-config.mjs                                  # permission allow-list; must pass
cd apps/driver
npx eas build --profile beta-internal --platform android               # APK for internal testers
npx eas build --profile beta-testflight --platform ios                 # store build for TestFlight
npx eas submit --profile beta-testflight --platform ios                # upload to App Store Connect
```

- **Android:** upload the AAB/APK to the **internal testing** track, add testers by email, and share the opt-in link.
- **iOS:** once processing finishes, add the build to the internal TestFlight group. No App Review is needed for internal testers.
- **Recording:** the build number and git SHA go in the test sheet. Every build comes from a tagged commit with green CI.

## 4 · Device test matrix and script (run per build)

**Devices** (minimum):
- iPhone with a notch and Dynamic Island (current iOS);
- an older iPhone SE-size device;
- a mid-range Android (Android 13 or newer);
- a low-end Android with little memory.

**Script** (pass = no blocker; record time and issues):
1. Install, open, sign in with the IdP (MFA if the tester is privileged). Background the app for 30 min, then return: still signed in.
2. Map: stations load; search by parish; filters; offline (aeroplane mode): the cached list is marked stale.
3. Scan a station QR code; deny the camera permission once, then allow it in Settings: the app explains and recovers.
4. Start a simulated session; lock the phone; reopen: the session is shown. Kill the app mid-session; reopen: "Reconnected".
5. Stop; the receipt appears; History and the monthly spend show it in the station's currency.
6. Garage: add a personal vehicle; a fleet tester sees the assigned vehicle; the assignment is ended in Operations: it disappears.
7. Accessibility: VoiceOver and TalkBack navigation of Home → Charge → Receipt; 200 % font size; dark mode; landscape (where supported).
8. Poor connectivity: throttle to 2G (developer options) or do a field test in Carriacou. Stop must remain reachable.

**Exit for the closed beta (Stage C):**
- two consecutive builds pass the script on all four devices with no S1 or S2 issue;
- crash-free sessions ≥ 99 % across testers for one week (needs crash reporting configured);
- accessibility issues triaged.
