> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 5.4 completion report: Driver experience, mobile reliability and consumer refinement

- **Branch:** `feature/tropos-phase5.4-driver-experience`
- **Draft pull request:** [#9](https://github.com/chrisjralexis/troposEVapp/pull/9), against `feature/tropos-phase5.3-enterprise-experience`
- **Date:** 2 December 2026

Detailed defect and correction tables for each workstream are in `docs/phase5.4-progress.md`. This report summarises them.

## 1 · Starting condition

- Phase 5.3 head `8e847c2`; draft PR #8; CI green.
- Core API 317, Driver unit 23, browser end-to-end 50 (Operations and Energy 39, Driver 11).
- The Driver's API-connected ("live") mode worked on the happy path. The brief's suspected defects in `AppState`, `useLiveDriver`, `SessionScreen`, `CompleteScreen`, `ScanScreen` and `DeclinedSheet` were **all confirmed** in code and on screen before any change (§3).
- AGENTS.md asks for the Expo v57 documentation before Driver work. docs.expo.dev is blocked from this environment, so only APIs already used in the app and its installed type definitions were used. No new native dependency was added.

## 2 · Screen-by-screen assessment (live mode)

The walkthrough ran via `npm run demo` at 390 × 844 with automated text and screenshot capture. Console errors: 0, before and after.

| Screen | Before (5.3) | After |
|---|---|---|
| Welcome / Sign in | "Receipts are emailed in EC$ and USD" (untrue). Sign-in after sign-out failed in the sandbox | Accurate visitor note. Sandbox sign-in works after sign-out. Dev-only persona links |
| Home | Monthly totals and vehicle statistics disagreed; wallet chip hard-coded EC$; "nearest" implied the device location; no way back into an open session | Wallet currency, honest "closest to Grand Anse", open-session banner, "+ Add your vehicle" for new accounts |
| Map / station list | Pins on a blank background by default; no prices in the list; no compatibility filter; EC$ assumed | List by default without a licensed basemap, with price (station currency), ports, power, status, "availability as of", "Fits <port>" filter, accessible rows |
| Station | Price labelled with the selected station's currency | That station's own currency |
| Scan | Selected station's tariff shown for a scanned charger; no compatibility check; "works offline" claim (demo) | Scanned station and its own tariff and idle fee, a warning when it differs, compatibility and planned/unpriced/unavailable blockers, "Pay with" |
| Session | Hard-coded "REAP Charge · Grand Anse", "CCS2 · Kona Electric"; dead "Support" button; no paused, finalising, interrupted or reconnecting states; empty ring with "—" | Everything from the session; kWh-delivered ring; estimated cost; state cards; "‹ Home – charging continues"; Stop becomes "Stopping…" or "Finalising…" |
| Complete | Always "SESSION COMPLETE · PAID", even after a failed stop or an unpaid session; "VAT 15%" and "Idle fee 0.00" hard-coded; receipt built from sample values | Opens only when Tropos reports the end. Headline from the payment outcome (PAID / PAYMENT NOT TAKEN / BILLED TO FLEET / NOTHING CHARGED). Tax label from the tariff. Receipt from the session |
| Payment refusal | "Your bank declined … Visa ···· 4417 … reserved 4 minutes" | The API's reason (wallet minimum or currency mismatch), "Top up wallet" |
| Wallet / Top-up / History / Receipt | Fixed-rate USD conversion; sample card in top-up; no duplicate guard; no payment status in history | Transaction currency only, sandbox card label, guarded top-up with a reused key, payment status per row, sandbox-receipt notice |
| Garage / Vehicle | Sample "Hyundai Kona 2023"; Save only navigated; design cars shown to accounts with none; simulated data labelled "LIVE"; statistics by model name | Real registration and removal, empty state, honest labels, statistics per vehicle id this month |
| My EV / Connect / Consent | Demo battery, odometer and "Hyundai Bluelink" in live mode; "BYD Atto 3", carmaker sign-in and a remote-control scope | Active vehicle's own data points or "—" with the reason; "simulated data feed (beta)"; read-only; no control scope |
| Privacy / Devices | Sample devices under a "not available" banner | Real sign-in sessions with "Sign out" |
| Tab bar / headers | Placeholder shapes; fixed back targets; poor contrast | Line icons, current-screen names, history-aware Back, AA contrast |

## 3 · Confirmed critical defects (charging and money)

1. **Completion on failure:** any stop attempt, including a failed or timed-out one, opened "Complete · Paid".
2. **Paid when unpaid:** a completed session whose wallet debit failed was shown as paid and settled.
3. **Wrong connector:** start used a site-wide flat index, which can start a different physical connector at multi-charger sites.
4. **Duplicates:** a new idempotency key per tap, and no one-active-session rule, so a double tap or retry could open two sessions.
5. **Polling:** died silently on errors; no reconnecting state, no foreground re-read.
6. **Wrong price after a scan:** the selected station's tariff was shown for a scanned charger at another station.
7. **Invented money and labels:** fixed USD rate, VAT 15 % and idle fee hard-coded, sample card and hold.
8. **Security:** a driver could start a session tagged with another driver's vehicle (RLS lets every member of the public driver tenant see that tenant's vehicles; the route checked only visibility).
9. **Fleet billing:** an assigned fleet vehicle was refused for an empty wallet instead of billing the fleet account.

## 4 · Corrections

**Core API (minimal contract changes; OpenAPI updated)**
- Session responses carry their own context: site, charger, connector standard and power, vehicle, territory, time zone, tariff version (currency and tax rate), payment method and status, receipt, and stop-requested time.
- `POST /v1/sessions`:
  - one active session per driver (409 `active_session` with its id);
  - `expectedTariffVersionId` → 409 `tariff_changed`;
  - the vehicle must be the caller's own or assigned to them.
- `POST /v1/sessions/:id/stop` is idempotent.
- `GET /v1/chargers/resolve` returns that site's tariff.
- `GET /v1/sites` adds the tariff, territory, time zone and charger lifecycle.
- `POST /v1/vehicles` and `POST /v1/vehicles/:id/archive`, with cross-tenant tests. Migration `0020_driver_vehicles.sql`: efficiency optional, `archived_at`, plate unique among vehicles in use. No applied migration was edited.
- Privileged-path register updated (charging 14 → 13, vehicles 2 → 4, audit writes only).

**Driver**
- `state/chargingFlow.ts` (pure, unit-tested): phases from server state only; settlement separate from completion; start and stop problem classification; currency labels without conversion; tax label from the tariff.
- `useLiveDriver` rebuilt:
  - resilient polling, with foreground and periodic refresh;
  - guarded start, stop and top-up with reused idempotency keys;
  - a timed-out start looks for the session first;
  - account epoch: sign-out discards in-flight responses and clears all account state and the offline cache.
- Navigation driven by server state. "Home" from Session never stops charging, and the Charging tab reopens the session.
- Fleet vehicles use `fleet_account`.
- Offline: one notice, never over a task screen's primary action. Cache limited to public sites. Nothing financial or command-related is queued or replayed.
- UI: icons, contrast, semantics, 44 px targets, history-aware Back.
- Experience Centre: seven Driver journeys and dev-only persona links.

## 5 · Before-and-after screenshots

`docs/screenshots/phase5.4/`:

| Before | After |
|---|---|
| `before-driver-02-home.png` | `after-driver-02-home.png` |
| `before-driver-05-session.png` (hard-coded header, "—") | `after-driver-05-session.png` (session context, kWh ring, estimate, Home link) |
| `before-driver-06-complete.png` ("PAID" hard-coded) | `after-driver-06-complete.png` (settlement-based headline, tariff currency) |
| `before-driver-08-account.png` (USD toggle) | `after-driver-08-account.png` (no conversion) |
| `before-driver-09-wallet.png` | `after-driver-09-wallet.png` |
| `before-driver-10-garage.png` ("LIVE · SIM.OEM") | `after-driver-10-garage.png` ("SIMULATED DATA"), `after-driver-garage-390.png` |
| — | `after-driver-04-scan.png`, `after-driver-map-list-390.png`, `after-driver-station-390.png`, `after-driver-vehicle-form-390.png`, `after-driver-my-ev-390.png`, `after-driver-session-320.png` |

## 6 · Test results (local, 2 December 2026)

**Executed**

| Suite | Result |
|---|---|
| `npm run check` (secret scan, bundle and reference freshness, typecheck, unit) | Pass |
| Core API (PGlite) | **329 passed** (+12): `charging.test.ts` +5, new `driver-vehicles.test.ts` (7, including cross-tenant negatives) |
| Core API on PostgreSQL 16 with RLS (non-superuser) | **329 / 329**, whole suite |
| Driver unit | **41** (+18): new `charging-flow.test.ts` |
| Shared · API client | 23 · 4 |
| Playwright end-to-end | **75 / 75** (+25 Driver). New files: `driver-charging` (11), `driver-account` (5), `driver-discovery` (5), `driver-ui` (4). Existing 50 unchanged |
| Driver responsive and accessibility sweep | 18 screens × 5 phone sizes = 90 checks: 0 overflow, 0 serious or critical axe violations, 0 targets under 24 px (after fixes) |
| Native configuration (`scripts/verify-native-config.mjs`) | OK: 4 allow-listed Android permissions, 0 prebuild warnings (generation only, no binary) |
| `npm run demo:smoke` | Pass: 32 Operations links, 7 Energy and Driver personas, API, Driver |
| CI | See the PR checks |

**Regression coverage required by the brief**

| Scenario | Coverage |
|---|---|
| Failed or timed-out stop | e2e |
| Session stuck finalising | e2e |
| Completed without payment | e2e and unit |
| QR at a different station | e2e |
| Connector incompatibility | e2e and Core |
| Insufficient balance | e2e and unit |
| Duplicate submissions | e2e and Core |
| Active-session recovery | e2e |
| Account without vehicles | e2e |
| Vehicle registration | e2e and Core |
| Account switching and sign-out | e2e |
| Multiple currencies | e2e (BBD) and unit |
| Offline and stale station data | e2e |
| Small-screen navigation | e2e (320 × 568) and sweep |

**Assertions changed, not weakened**
- `charging.test.ts` "occupied connector" now uses a second driver. The same driver is refused earlier by the new rule, which has its own test.
- `data.test.ts` connector pick expects `{chargerId, connectorNo}` instead of a flat index. This is a contract change; the same connector is chosen.

**Not executed**
- Physical iOS and Android devices; safe areas on real notches; on-device font scaling.
- VoiceOver and TalkBack; landscape on device.
- A real Replit workspace; load testing; independent penetration testing.
- Real chargers, payments or telematics (not permitted).

## 7 · Outstanding integration requirements

- **Charging:** a CSMS with real chargers (OCPP 1.6J/2.0.1). R-01 must be resolved before running more than one API instance.
- **Payments:** an approved provider and hosted checkout; settlement and refund webhooks; and an accountant-confirmed tax-invoice format. Receipts remain "sandbox, not a tax invoice".
- **Vehicle data:** an OEM or aggregator agreement for read-only telematics. Only a labelled simulator exists.
- **Maps:** a licensed basemap and routing service (`EXPO_PUBLIC_MAP_TILE_URL`, `EXPO_PUBLIC_ROUTING_URL`).
- **Device location:** add `expo-location` once the Expo v57 documentation can be consulted, with a permission rationale and an allow-list update in `verify-native-config.mjs`.
- **Push:** push-provider credentials. Notifications are in-app only.

## 8 · Remaining limitations

- **R-01 (release-blocking for multi-instance charging):** per-charger serialisation of CSMS ingestion works within one API process only. Charging concurrency is **not** resolved across multiple API instances. Live charging remains disabled.
- API reporting periods are UTC days. Provenance is recorded per row. Replit compatibility is unverified.
- Distances are from a Grand Anse reference point (labelled).
- Favourites are kept in memory only. Notifications do not deep-link to their session.
- The monthly spend on Home sums the driver's sessions regardless of currency; it matters only for a driver who charges in more than one currency.
- Fleet departure times are shown in Grenada time (per-fleet zones not implemented).
- The plate is unique per tenant, so two public drivers cannot register the same plate at once; the second sees a clear message.
- Demo mode (the design prototype) still shows its design samples by intention, labelled "DEMO DATA".

## 9 · Updated readiness assessment

| Gate | Status | Change in 5.4 |
|---|---|---|
| Local development | Met | Driver live mode is now correct on failure paths |
| Internal sandbox | Met | — |
| Private staging | Partially met | Not provisioned |
| Energy-only pilot | Partially met | — |
| Closed beta (Driver) | **Not met** | Charging and money flows are correct against the simulator, but no device testing, payment provider, CSMS or OEM integration exists |
| Charging and payment field testing | Not met | R-01 remains |
| Commercial production | Not met | — |

No native-device, commercial or closed-beta readiness is claimed.

## 10 · Recommended Phase 5.5 tasks

1. **Energy and cross-app:**
   - local-day periods in the API;
   - a shared status, provenance and money component across the three apps;
   - a view-model split of `OpsApp.tsx` and `live.ts` with component tests first.
2. **Driver follow-ups:**
   - device location (`expo-location`) with a rationale;
   - persisted favourites;
   - notification deep links to the session or receipt;
   - per-currency monthly totals;
   - a tariff-change notice for drivers.
3. **Devices:** a TestFlight and internal Android track on real phones, covering safe areas, font scaling, VoiceOver and TalkBack, and a low-connectivity field test in Carriacou.
4. **R-01:** single-instance CSMS routing or an advisory-lock transaction, before any multi-instance deployment.
5. **Payments:** a provider sandbox integration and the tax-invoice format with REAP's accountant.

## 11 · Commits and pull request

| Commit | Content |
|---|---|
| `ee76cbb` | (1/5) Charging lifecycle and financial correctness |
| `3bb3e21` | (2/5) Vehicle registration, garage and account security |
| `2850314` | (3/5) Map, offline behaviour and regional settings |
| `966aa50` | (4/5) Interface, navigation, accessibility; Driver journeys |
| this report | (5/5) Completion report and docs index |

Draft PR [#9](https://github.com/chrisjralexis/troposEVapp/pull/9) against Phase 5.3. Nothing is merged; `main` is untouched.

**Running it**

```
git checkout feature/tropos-phase5.4-driver-experience
npm install
npm run demo        # http://localhost:3000/start.html → "Driver journeys" (open the Driver at phone width)
```
