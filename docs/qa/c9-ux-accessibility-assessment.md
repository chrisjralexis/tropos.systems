# C.9.0 UI/UX and accessibility assessment

**Scope:**
- every screen of Operations (all eight roles), Energy (portfolio and every section of three sites), Transition (five roles), Driver (web build) and the Experience Centre;
- the corporate website;
- the new Energy Copilot card.

No redesign was made: the established Driver and Operations visuals and the Claude Design direction are preserved.

## 1. Automated sweep at the nine widths of the brief

`tests/e2e/qa-sweep.spec.ts`, run with `QA_SWEEP_WIDTHS=320,375,390,430,768,1024,1280,1440,1920`.

| App | Screens | Widths | Visits | Findings |
|---|---:|---|---:|---:|
| Operations | 36 | 9 | 324 | 0 |
| Energy | 25 | 9 | 225 | 0 |
| Transition | 14 | 9 | 126 | 0 |
| Driver (web) | 17 | 9 | 153 | 0 |
| Experience Centre | 1 | 9 | 9 | 0 |
| **Total** | **93** | | **837** | **0** |

**What each visit checks:**
- uncaught page errors and console errors;
- failed API requests;
- horizontal overflow (content wider than the viewport);
- a visible heading;
- axe-core WCAG 2.0/2.1/2.2 A and AA rules. Serious and critical violations are findings; moderate and minor ones are recorded (none this run).

The sweep is a CI gate at 390 and 1440 px, and in Firefox, WebKit and mobile emulation (cross-browser job).

**Corporate website:** `tests/e2e/c9-website.spec.ts` runs axe and the overflow check on every page at 320 and 1440 px.

## 2. Workflow walkthrough findings (fixed)

These were found by using each product's main tasks, not by automated rules:

| ID | Screen | Problem for the user | Fix |
|---|---|---|---|
| C9-OPS-01 | Operations → Tariffs | A new site could not be priced; the screen sent the user to the API | First-tariff form on the same screen |
| C9-OPS-02 | Operations → Vehicle readiness | "Accept plan" claimed a record that did not exist | An honest message about what is and is not saved |
| TRN-01 | Transition → Onboarding | Browser alert boxes for errors; revocation without confirmation | Inline `role=alert` banner; confirmation |
| PORT-01 | Energy → Portfolio | Unexplained column abbreviations | `abbr` titles and a footnote |
| KPI-01 | Energy → Performance | Simulated results labelled "calculated" | Provenance pill shows "simulated" |
| COP-01 | Energy → Copilot | Money as a bare integer | Currency and major units |

Each has a regression test ([refinement register](c9-refinement-register.md)).

## 3. Energy Copilot card (new UI)

- **Reuses Energy's existing tokens and components:** panels, pills, tables. It has no new visual language.
- **Structure:**
  - a question form with suggested questions;
  - an answer with **observation** and **hypothesis** pills, each citing evidence;
  - the evidence table, always visible, even when AI is off or unavailable;
  - a data-basis pill (measured / simulated / mixed);
  - an advisory notice;
  - the reason for unavailability in plain words (off, not entitled, budget reached, emergency stop).
- **Accessibility:** labelled form, `aria-live` answer region, table headers, keyboard operable. axe finds no serious or critical violation in the card at the default desktop viewport, and there is no overflow at 375 px (`c9-energy-copilot.spec.ts`). The card is also in every Energy performance visit of the 9-width sweep.

## 4. Visual evidence

Screenshots are in `docs/screenshots/c9/`, at three representative widths (320 phone, 768 tablet, 1440 desktop), plus the new Copilot card and the website:

| File | Shows |
|---|---|
| `energy-copilot-1440.png`, `energy-copilot-375.png` | Copilot card on the Performance tab (demo model) |
| `website-energy-1440.png` | Corporate website, Energy page |
| `<app>-<screen>-<width>.png` | Six screens at 320, 768 and 1440 px: Operations overview and tariffs, Energy portfolio, Energy performance of the planned REAP facility (every value "—" / "no data", as it should be before commissioning), Transition dashboard, Driver home |

**Visual regression method:**
- The sweep is the regression gate for layout failures: overflow, missing headings, axe.
- The screenshots are a human-reviewable baseline for this release candidate.
- Pixel-diff testing was **not** added. The products render live data and times, so pixel diffs would be brittle; a reviewer compares the next release's screenshots with these.

## 5. Not covered by automation (open, C9-A11Y-01)

Automated checks find about a third of accessibility problems. These still need a person (OA-28):
- screen-reader walkthrough (NVDA or VoiceOver) of the pilot journeys;
- keyboard-only completion of each pilot task;
- zoom to 200 % and 400 % (reflow);
- reduced-motion and high-contrast modes;
- cognitive load of dense tables on phones (Energy data, Operations sessions);
- native Driver builds: VoiceOver, TalkBack and dynamic type (C9-DRV-01).

## 6. Assessment

| Dimension | State | Basis |
|---|---|---|
| Layout at 320–1920 px | No overflow on any of 93 screens | Sweep (837 visits) |
| Automated WCAG A/AA | No serious or critical violations | axe on every screen |
| Honest states (unknown = "—", provenance, unavailable features labelled) | Consistent across products; two misleading messages fixed this phase | Walkthrough; tests |
| Workflow dead ends | One fixed (first tariff); none others found in the walked journeys | Walkthrough |
| Manual accessibility | **Not done** | OA-28 |
| Native mobile | **Not done** | C9-DRV-01 |
