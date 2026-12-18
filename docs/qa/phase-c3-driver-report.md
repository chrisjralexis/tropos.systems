# Phase C.3: Tropos Driver functional QA, mobile experience and ecosystem integration

**Branch:** `feature/tropos-c3-driver`, from `137d762`. Defects are in `phase-c3-defects.md`.

**Scope.** This report covers the Driver app and its Core paths, plus the C.2.2 follow-up the brief asked for (fleet lifecycle, CSV licence preview, invitation security).

**Evidence.** All testing used the web export of the React Native app (`dist-live` against Tropos Core, and `dist-demo`) and API tests. All data is synthetic. **No native device, simulator or emulator was used** (section 9).

## 1. Baseline

| Item | Finding |
|---|---|
| Expo v57 documentation (AGENTS.md) | **Blocked.** `docs.expo.dev` is refused by this environment's egress proxy (403 / connection refused, rechecked 6 Dec 2026). So **no Expo API was added or changed in C.3**. Driver changes use only React Native primitives and existing app state: the map network fallback (`mapHtml.ts`, `live.ts`) and the Analytics provenance tag. Before native work, a developer with access must review against the v57 docs |
| CI on `137d762` | Three red jobs, all diagnosed and fixed in C.3A: Docker smoke (CI-DOCKER-01), QA sweep Driver map crash (DRV-01), stale Operations e2e assertion (E2E-C2-01) |
| Installed Expo SDK | `expo ~57.0.22`, React Native 0.86.3, react-native-web 0.21 |

## 2. Driver feature inventory

**Classes** (as in the programme): **Tested** = implemented and independently tested; **Partial** = implemented, partially tested; **Simulated** = prototype or simulated; **Blocked** = blocked externally; **Not built** = not implemented.

**Build columns:** "Live" is `dist-live` against Core; "Demo" is the labelled design build.

| Area / screen | Live behaviour | Class | Evidence |
|---|---|---|---|
| Welcome, sign-in (dev identities) | Signs in against Core; switching accounts leaves nothing of the previous person | Tested | `driver-account.spec.ts`, `driver-ui.spec.ts` |
| Real identity-provider sign-in (OIDC, PKCE) | Code path present (`expo-auth-session`); Core OIDC acceptance now bound to the invited verified e-mail (INV-02) | Partial (Core tested with a mock IdP; no real IdP) | `oidc.test.ts` |
| Home | Signed-in person, wallet, active-session recovery | Tested | `driver.spec.ts`, `driver-charging.spec.ts` |
| Map (Leaflet in web; WebView native) | Tropos sites with live connector status; unknown networks fall back to "Other operator" (DRV-01) | Tested (web); native WebView not device-tested | `driver.spec.ts`, `network-fallback.test.ts` |
| Station list, search, connector filter, favourites | Parish search, "Fits CCS2", favourites saved to account | Tested | `driver-discovery.spec.ts`, `driver-ui.spec.ts` |
| Public third-party listings (Open Charge Map) | Separate from Tropos chargers; provider, licence, "reported" status, staleness | Partial (adapter fixture-tested; live OCM host blocked, no key) | `driver-discovery.spec.ts` (6.7.3) |
| Offline charger list | Age shown, never current availability | Tested | `driver.spec.ts` |
| Scan / typed charger code | Typed code resolves the exact charger; camera QR scanning needs a device | Partial (camera not device-tested) | `driver.spec.ts` |
| Start, session, stop, receipt | Simulated OCPP through Core: authorising → charging → priced receipt | Simulated (OCPP simulator), flow Tested | `driver.spec.ts`, `driver-charging.spec.ts` |
| Charging negative cases | Incompatible connector, insufficient balance, double tap, timed-out stop, finalising, unpaid, reconnecting, offline charger, restricted depot, archived/foreign vehicle | Tested | `driver-charging.spec.ts`, `charging.test.ts`, `c3-driver-charging.test.ts` |
| Wallet, top-up | Sandbox payment provider; one credit per idempotency key | Simulated (sandbox) | `driver.spec.ts`, `concurrency.test.ts` |
| Receipts and history | Download; amount, VAT, tariff version reconcile with the Operations record | Tested | `driver.spec.ts`, `cross-platform.test.ts`, `interop.test.ts` |
| Billing complaint / refund case | Opens a case routed to the operator | Tested | `driver.spec.ts` |
| Garage: add, remove, active vehicle | No invented battery data; archived vehicles cannot charge or connect | Tested | `driver-account.spec.ts`, `c3-fleet-lifecycle.test.ts`, `c3-driver-charging.test.ts` |
| Fleet driver: assigned vehicle on the fleet account | Persona signs in; charges on the fleet account | Tested | `driver-ui.spec.ts`, `charging.test.ts` |
| My EV (battery, plug, odometer) | Live: "—" / "Not reported" unless the provider reports, with observation time | Tested (no fabricated telemetry) | `driver.spec.ts` (demo), `driver-account.spec.ts` |
| Vehicle-data consent (OEM telematics) | Read-only scopes, labelled simulated; no control scope, no carmaker sign-in | Simulated (sim provider only) | `driver-account.spec.ts` |
| Analytics | Live: deferred banner; design figures now tagged SAMPLE (DRV-02) | Not built (per-driver analytics); labelled | e2e DRV-02 |
| Home charging | Live: "Not in the beta", deferred banner | Not built (labelled) | QA sweep (C.3) |
| Refer & earn | Live: "Not in the beta", deferred banner | Not built (labelled) | `driver.spec.ts`, QA sweep |
| Notifications | Charging notifications open that session | Tested (in-app); push needs a device | `driver-ui.spec.ts` |
| Report a problem / Help & contact | Both open the problem-report form; no separate help or contact content | Partial (see UX-01) | QA sweep (C.3) |
| Privacy & data | Export and notice acknowledgement through Core | Tested | `driver.spec.ts` |
| Devices and sign-ins | Lists the account's sessions | Tested | `driver-account.spec.ts` |
| Directions | Opens the platform maps app; road distance is a crow-flies placeholder until a route is fetched | Partial | code review (`sites.ts`) |
| Push notifications (Expo) | Configured (`expo-notifications`) | Blocked (device, push credentials) | — |
| Secure token storage (`expo-secure-store`) | Native only | Blocked (device) | — |

**Dead ends and hardcoded items found:**
- the Analytics provenance tags (DRV-02, fixed);
- "Help & contact" has no help content (UX-01, open, owner content needed);
- the demo build's design figures (e.g. "Kona Electric", "G 4182") are deliberate and appear only in the labelled demo build.

No control in the live build was found that does nothing when pressed.

## 3. C.2.2 follow-up (brief section 1)

| Item | Result |
|---|---|
| A. Archived fleet vehicles | They leave readiness, department counts, platform and national counts. They cannot be assigned, consented or charged with, and their history is kept. Archiving during an active session is refused. Fleet counts equal subscription usage (FLT-01, FLT-02) |
| B. CSV dry run | Reports licence headroom and product right with all row problems before confirmation. Transaction-level enforcement is retained: the real import of an over-limit file is refused 409 and writes nothing (FLT-03) |
| C. Invitation security | Identity binding to a verified invited e-mail; single use under concurrency; revocation race; existing-account and subject conflicts. Two High defects reproduced and fixed (INV-01, INV-02). Expired, revoked and used links were already refused (422) and are retested |

## 4. Journeys (brief sections 3–8)

| Journey | Result | Notes |
|---|---|---|
| Account (sign-in, switch, devices, privacy, deactivation, recovery) | Pass | Recovery re-link now needs the invited e-mail (INV-02) |
| Charging (happy path and negative cases) | Pass | All simulated; no charger, no payment provider. New C.3 cases: archived vehicle (422), another person's vehicle (404), archived fleet vehicle (404) |
| Map and discovery | Pass | Tropos sites and third-party listings are kept apart. Listings show "reported", never live, status. Unknown networks no longer crash the map (DRV-01) |
| Wallet and finance | Pass | Sandbox top-up. The receipt matches the Operations session record and the ledger on amount, currency and tariff version |
| Garage and OEM readiness | Pass | No fabricated telemetry ("—" and "Not reported"). Consent is read-only and simulated; archived vehicles cannot connect. No manufacturer integration was built or bought (brief constraint) |
| Analytics | Fixed | Live figures are design samples, now tagged SAMPLE (DRV-02); per-driver analytics is not built |

## 5. UI/UX and accessibility (brief section 9)

- **Widths.** Driver QA sweep at 320, 375, 390, 430 and 768 px (Chromium), 17 screens each, 85 visits: **0 findings** after A11Y-C3-01/02 were fixed. The sweep checks page and console errors, failed requests, horizontal overflow, and axe WCAG A/AA at the widest width. Also run with Pixel 7 emulation: 34 visits, 0 findings.
- **Tablet.** `ios.supportsTablet` is true. The 768 px sweep is the tablet check in a browser, not on an iPad.
- **Other products at 768 px.** Outside the Driver, the 768 px axe pass found six serious items. The default CI widths (390 and 1440) do not run axe at 768, which is why these were new. They are recorded for C.4/C.5 and are not fixed in C.3:
  - Energy calendar day cells below the target size (`target-size`, 4 screens);
  - a non-focusable scrollable region on the Energy equipment screen;
  - a non-focusable scrollable region in the Transition analytics share chart.
- **Visual design.** Unchanged (AGENTS.md). The two colour changes reuse an existing theme token meant for dark surfaces.

## 6. Cross-platform workflows (brief section 10)

| Workflow | Evidence |
|---|---|
| A. Driver ↔ operator: tariff, charge, receipt, refund decision | `interop.test.ts` A; `cross-platform.test.ts`; e2e billing complaint |
| B. Fleet manager ↔ driver: assignment, fleet-account charging, readiness and spend; archive ends availability | `interop.test.ts` B; `cross-platform.test.ts`; `c3-fleet-lifecycle.test.ts`; `c3-driver-charging.test.ts` |
| C. Solar charging facility (advisory only; control disabled) | `interop.test.ts` C |
| D. Maintenance across vendors | `interop.test.ts` D |
| E. Government aggregates (suppressed, no personal data) | `interop.test.ts` E |

## 7. Native readiness (brief section 11): documentation only

**No native device, iOS simulator or Android emulator was used in C.3.** Browser emulation (Pixel 7 profile) is not native testing.

| Item | State | Needed |
|---|---|---|
| Expo SDK 57, RN 0.86, EAS profiles (development, beta-internal, beta-testflight, production) | Configured | Review against the v57 docs (blocked here) |
| Development profile API URL `10.0.2.2:4000` | Android emulator only | An iOS simulator profile needs `localhost` or a LAN address |
| TestFlight submit | `ascAppId` is a placeholder | Apple developer account and App Store Connect app |
| Camera QR scan, push notifications, secure storage, map WebView, deep links | Configured, not device-tested | Real-device test plan on iOS and Android (remaining work A8) |
| Permissions | Camera and notifications only; background location, microphone, storage and overlay blocked | Confirm on devices |
| App-store submission | Not done (brief constraint) | — |

## 8. Test results (brief section 12), 6 December 2026

| Check | Result |
|---|---|
| `git add -A && npm run check` (includes secret scan, generated-docs checks, typecheck, all unit tests) | Pass. Core **583 passed, 2 skipped** (PGlite); shared 99; api-client 9; Driver 53; scripts 39 |
| Core on PostgreSQL 16 (RLS, pooled connections) | **581 passed, 1 skipped** (full suite before the 3 C.3B tests were added); C.3 files on PostgreSQL: **21 passed** |
| Full browser suite `CI=1 npx playwright test` (Chromium) | **178 passed, 4 skipped, 0 failed** (build before the DRV-02 and accessibility changes) |
| Driver, Driver UI and QA sweep after those changes, widths 320–768 | 38 passed; Driver 0 findings; gate failed only on the six Energy/Transition 768 px items above |
| Driver sweep, Pixel 7 emulation | 2 passed, 0 findings |
| Firefox, WebKit, iPhone emulation | Not installed locally; **passed in CI** (cross-browser job, run 47700037005 on `e187f54`), which runs the QA sweep at the default widths |
| CI, all jobs (PGlite, PostgreSQL 16 RLS, browser e2e, Docker container smoke, cross-browser) | **All green** on `e187f54`. The run on `4854503` failed only in the two smoke scripts, whose mock tokens lacked the e-mail INV-02 now requires |
| Secret scan, tracked files and history | Clean: 732 files; 188 commits, 0 findings |
| C.1 runner | 55 pass, 0 issue, 1 review (exit 0) |
| C.2 runner | 137 pass, 1 review (exit 0) |

The review items are the owner decisions POLICY-01 and POLICY-02, unchanged.

## 9. Not claimed

- Native readiness.
- Production or closed-beta readiness.
- Real identity-provider, payment, charger or OEM behaviour.
- Conformance with WCAG (automated checks only).
