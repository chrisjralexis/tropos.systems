# Mobile readiness: Driver and Field

**Status, 21 December 2026.** Neither application has been tested on a real phone. This page says exactly what has been
checked, how, and what is left. Emulation in a desktop browser is not a device test.

| Level of evidence | Driver (Expo 57, native) | Field (installable web application) |
|---|---|---|
| Web build runs in a browser | Yes, in CI | Yes, in CI |
| Emulated phone journeys | Yes, web build only | Yes: `field.spec.ts`, `field-offline.spec.ts`, `field-phone.spec.ts` (Chromium as Pixel 7) |
| JavaScript bundle and native projects generated | Yes: `scripts/verify-native-config.mjs` (Android and iOS) | Not applicable |
| Native application compiled | **Yes, unsigned** (21 December 2026, GitHub runners, `Native build` workflow): Android release variant for arm64, 42.6 MB; iOS release configuration for the simulator, Xcode 26.6. Not signed for a store, not kept, not run | Not applicable |
| Application for a real iPhone, or signed for a store | **No** (needs the Apple and Google accounts) | Not applicable |
| Installed and used on a real Android phone | **No** | **No** |
| Installed and used on a real iPhone | **No** | **No** |

## Field: defects found and corrected

M1–M4, M6, M8 and M9 were reproduced first: a browser test failed on the previous code. M5, M7 and M10 were found by reading
the code; their tests cover the corrected behaviour only.

| # | Defect | Effect | Correction | Evidence |
|---|---|---|---|---|
| M1 | A number in a visit form was converted on every key press | `12.5` typed on a keyboard was stored as `125`, without a warning | The text is kept as typed and read once, on saving; unreadable text stops the save | `field-phone.spec.ts`; `phone.test.ts` |
| M2 | A decimal comma was refused without a reason | Phones set to many languages offer only a comma | Accepted. `1,234` could mean two numbers, so it is refused and explained | same |
| M3 | A record saved as another was being sent could be left waiting | "Form saved" and "Online", but not sent | A request made during a sync always leads to another look at the queue | `field-phone.spec.ts` |
| M4 | Waiting work was sent only on a connection event | A phone taken from a pocket, or with a weak signal, may never give one | Tried again when the app is opened and every minute while it is open | same |
| M5 | Requests had no time limit | One stalled request could block all later sending | 45 seconds for records; for files, one minute plus the time needed at 20 KB/s | `phone.test.ts` |
| M6 | The evidence input always opened the camera | A PDF or an earlier photo could not be attached from a phone | Separate "Take a photo" and "Choose a photo or PDF" | `field-phone.spec.ts` (attributes; the picker itself needs a phone) |
| M7 | Unsaved text was lost when the phone closed the app | Taking a photo can be enough on a phone with little memory | Kept on the device as a draft, for that person and visit; removed in the same write that saves the record | both |
| M8 | The camera stayed on for up to 30 seconds after leaving the visit | Privacy and battery | Off on a result, on request, when the app is left and when the visit is closed | `field-phone.spec.ts` |
| M9 | Only an SVG icon | An iPhone shows a page picture instead of an icon | PNG icons, including maskable and Apple sizes | same |
| M10 | Fields below 16 px; no allowance for the notch | An iPhone zooms the page on every field; the header can be covered | 16 px fields; safe-area spacing | same |

**Forms saved before M1 was corrected:** only synthetic data exists. If this version replaces one that people have used,
check form readings where a decimal was expected; the stored value cannot show whether a point was lost.

### Known limits
- **iPhone, label scanning:** Safari does not provide the barcode reader used here. The person types the label reference.
- **iPhone, storage:** Safari can remove the stored data of a website that is not used for some days. The application asks
  the browser to keep it, but cannot require that. Install the app to the home screen, and send work the same day.
- **Closed app:** nothing is sent while the app is closed or in the background.
- **Drafts** do not include a photo that was chosen but not attached.

### Field test script for a real phone (not yet run)
Use synthetic accounts and a staging address. Run on one Android phone and one iPhone, and record the model, system and
browser versions, and each result.
1. Install to the home screen. The icon and name are right; the header is clear of the notch, also in landscape.
2. Download a visit, switch on aeroplane mode, close the app completely, and open it again. The visit opens.
3. Type `12.5`, `12,5` and a negative number. Each is stored as typed.
4. Type an observation, then take a large photo before saving. The text is still there.
5. Attach a new photo, a photo from the library and a PDF. Each is accepted after scanning.
6. Leave aeroplane mode with the app in the pocket, then open it. Everything is sent once.
7. Repeat step 6 where the signal is weak.
8. Deny the camera, then allow it in the settings. The app explains, then works.
9. Use VoiceOver or TalkBack, and the largest text size, for one complete visit.

## Driver: findings

The repository rule is to read the exact Expo 57 documentation before changing Driver code. `docs.expo.dev` is not
reachable from the development environment. On 21 December 2026 the owner approved using the installed Expo packages, which
are the exact versions the application uses, as the reference for D1 and D4 only. The rule stays for other Driver work.

| # | Finding | Result |
|---|---|---|
| D1 | `expo-secure-store` 57.0.4 added a Face ID permission text to the iOS project, with default wording. The application never asks for authentication when it reads a token, so the text claimed a use that does not exist | **Corrected:** plugin option `faceIDPermission: false`. The generated project and the compiled application are both checked |
| D2 | Tokens are stored for this device only and when unlocked, and the plugin excludes them from Android backup | None |
| D3 | Both native projects generate without warnings and compile | None |
| D4 | The compiled Android application asked for **29** permissions. Earlier documents said four: those are the ones Tropos declares, and libraries add the rest when the application is compiled. None gave access to location, microphone, contacts or files | **Corrected:** 19 are blocked, because the code that needs them is never called: biometrics (`expo-secure-store`), install referrer (`expo-application`) and icon badges of several phone makers (`expo-notifications`). **10 remain:** the four declared; network and Wi-Fi state; start-up, wake lock and push messages; and one internal to Android. The `Native build` workflow fails if any other appears. The store privacy answers must be based on this list |

If the application later uses Face ID or fingerprint, an icon badge or the install referrer, the matching block must be removed
first; a test fails as a reminder.

**Needed for the next steps:** `docs.expo.dev` in the environment's allowed hosts for further Driver work; for testing, real phones. Store accounts are described in
[docs/70](70-driver-native-testing.md) and are the owner's decision.
