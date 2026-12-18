# UX, responsive and accessibility audit (Phase 6.6)

**Scope:** Operations, Energy, Transition, the Driver web build and the Experience Centre.

**Method:**
- automated browser exploration of every screen;
- axe-core;
- keyboard tab walks;
- screenshots that I reviewed myself.

**No manual testing by a person with assistive technology took place.** Automated checks do not establish WCAG 2.2 conformance, and Tropos makes no conformance or certification claim. The manual checks still needed are in §6.

**Baseline screenshots** were taken at 390 and 1440 px and kept outside the repository, to avoid bloating it. They are reproducible with `tests/e2e/qa-sweep.spec.ts` plus a screenshot step, or with the owner guide. The visual regression snapshots kept in the repository are described in [test-results.md](test-results.md) §4.

## 1 · Design direction

**No redesign.** The Claude Design direction is kept. It is documented as a design language in [handbook/14-design-language.md](../handbook/14-design-language.md), with tokens in `packages/shared/src/design-tokens.ts`.
- Driver's theme and Transition's CSS variables are tested against the tokens, so they cannot drift.
- Changes in this phase are corrections only:
  - contrast;
  - responsive layout;
  - accessible names;
  - error states.

## 2 · Responsive behaviour

The sweep visits every screen at each width. A finding is any of:
- page overflow (content wider than the viewport);
- a missing heading;
- an error or a failed request.

| Width | Before 6.6 | After |
|---|---|---|
| 320 px | Experience Centre 382 px wide (D66-17); Transition 9 sections wider than the screen (D66-12) | 0 findings |
| 375 px | Same as 320 | 0 |
| 390 px | Transition 9 sections 451–784 px wide (D66-12) | 0 |
| 430, 768, 1024, 1440, 1920 px | 0 | 0 |

**Run:** 632 visits (79 screens × 8 widths), Chromium, 6 Dec 2026.
- The first run found 2 findings at 320 and 375 px.
- After the D66-17 fix, the page measured 320 and 375 px wide. The full eight-width run is repeated in the final run ([test-results.md](test-results.md)).

**Pattern for wide tables:** the table scrolls inside a focusable region, and the page never scrolls sideways.
- This keeps table semantics; there is no `display:block` on the table.
- The region can be scrolled with the arrow keys (keyboard test).

## 3 · Accessibility (automated)

| Check | Before | After |
|---|---|---|
| axe on every screen (WCAG 2.0, 2.1, 2.2 A/AA), serious or critical | 41 findings on 37 screens: label-in-name (WCAG 2.5.3) on the Operations account and alert buttons and on Driver cards; contrast on four Operations screens | **0** |
| Earlier axe tests (WCAG 2.0 A/AA, selected screens) | Pass | Pass. They missed the above because they did not run WCAG 2.1 rules and covered fewer screens |
| Headings: one visible per screen | Driver Home, Map, History and Account had none (D66-13); Transition sign-in in OIDC or unavailable mode had none (D66-16) | All screens |
| Keyboard: Tab through the first 30 stops on Operations, Energy, Transition and the Experience Centre; each stop visible, named, with a focus indicator | Not tested before | Pass (`keyboard.spec.ts`) |
| Keyboard: scroll a wide table without a mouse | Not possible before (no focusable region) | Pass |
| Text contrast tokens ≥ 4.5:1 | Not checked | Unit test (`design-tokens.test.ts`) |

**Moderate and minor axe results** are recorded by the sweep in its JSON report (`QA_SWEEP_OUT`), not failed. Most are `region` (content outside landmarks) in the Operations design template. They are listed for the handover backlog.

## 4 · Error, empty and loading states

The failure matrix injects ten failure kinds into Operations, Energy and Transition after sign-in.

**Before:**
- the raw server text ("injected 500", "HTTP 502") was shown;
- Transition showed errors as grey loading text with no retry;
- a corrupted body read as "could not be reached".

**After:** every load failure is a plain description per kind (shared `failureText`), with Try again. Examples:
- "Too many requests. Wait 30 seconds, then try again.";
- "Tropos Core sent a response that could not be read.";
- "Not found, or not shared with your account."

The defects are D66-14 and D66-15.

## 5 · Cross-browser and devices

| Engine | Evidence |
|---|---|
| Chromium (desktop) | The full browser suite and the sweep, locally and in CI |
| Chromium with Pixel 7 emulation | Sweep: 158 visits, 0 findings (local) |
| Firefox, WebKit (desktop), WebKit with iPhone 13 emulation | CI job "Cross-browser smoke"; not installed in this environment. **Result:** green in CI run 47612182019 (sweep 0 findings), after fixing D66-21 (Energy Data tab overflow) and D66-22 (overlapping map pins), both found only on WebKit |
| Real iPhone, Safari or Android device | **Not tested.** WebKit emulation is not equivalent to a real device. Native Driver builds need EAS and devices ([docs/70](../70-driver-native-testing.md)) |

## 6 · Still to do by a person

1. **Screen reader:** VoiceOver (macOS/iOS) and NVDA (Windows) on one representative screen per app, plus a Driver charge on a real phone with TalkBack or VoiceOver.
2. **Keyboard only:** complete these four tasks:
   - an Operations refund decision;
   - an Energy CSV import;
   - a Transition review and approval;
   - a Driver charge on the web build.
3. **Zoom to 200 % and 400 %** (reflow), and text spacing overrides.
4. **Colour vision:** charts in Energy and Transition. Series also differ by label, but check that legends are readable.
5. **Cognitive load:** have a REAP staff member who has not seen the product complete Part A of the owner guide, and record where they hesitate.
