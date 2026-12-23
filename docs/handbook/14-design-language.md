# 14 · Tropos design language

**What this is.** The visual rules shared by Driver, Operations, Energy, Transition, Field and the Experience Centre. It is the Tropos design system: it writes down the direction of the original design prototypes that the applications already follow; it is not a redesign.

**Source of truth:** `packages/design-tokens/src/index.ts`; `tokens.css` is generated from it (`npx tsx scripts/gen-design-tokens.ts`). `@tropos/shared` passes the colours on.
- `services/core-api/test/design-tokens.test.ts` keeps the generated file, Driver's `theme.ts` and Transition's variables equal to it, and checks text contrast.
- Web screens are built from `@tropos/ui-web` (§5). Older screens of Energy and Operations still repeat values inline; they move when they are reworked (B27).
- §1 to §4 are the rules. §5 is the component library, with what each later phase added.

## 1 · Colour

| Role | Token | Value | Use |
|---|---|---|---|
| Page | `surface` | `#F6F5F2` | Warm neutral background in every app |
| Card | `card` / `cardMuted` | `#FFFFFF` / `#FBFAF8` | Panels, sheets |
| Lines | `line` / `lineStrong` | `#E4E2DD` / `#D8D5CF` | Dividers / control borders |
| Text | `text`, `textSecondary`, `textMuted`, `textFaint` | `#14151A` … `#666A77` | All ≥ 4.5:1 on page and card |
| Text on dark | `textOnDark`, `textOnDarkMuted` | `#F6F5F2`, `#A9C6C5` | Only on `brandDeep` and darker teal |
| Brand | `brand`, `brandDeep`, `brandAccent` | `#174C4F`, `#0E2E30`, `#2A6467` | Primary action, hero, focus ring |
| Energy accent | `energy` | `#E3E52C` | Lime marks and dots; **never text on a light surface** (1.3:1) |
| Status | `successText/Bg`, `warningText/Bg`, `dangerText/Bg`, `infoText/Bg` | see the file | Text colour on its own background ≥ 4.5:1 |

**Status is never colour alone.** Every status also carries a word, for example LIVE, SIMULATED, UNDER REVIEW or "—".

## 2 · Type, shape and spacing

- **Fonts:**
  - Archivo for the interface;
  - JetBrains Mono for identifiers, meter values and status labels (uppercase, tracked).
- **Radii:** 8 (controls), 12 (cards), 14 (main panels), 16 (sheets), 999 (pills).
- **Targets:**
  - at least 36 px on the web and 44 px in Driver;
  - WCAG 2.2 §2.5.8 asks for 24 px.

## 3 · Behaviour patterns

| Pattern | Rule | Where implemented |
|---|---|---|
| Unknown value | "—", never 0 or a sample figure (ADR-0008) | all apps |
| Loading | `role="status"`, names what is loading | Transition `Pending`, Energy template, Operations notice |
| Load failure | An alert that says what could not be loaded, in plain words (`failureText` in `@tropos/api-client`), with Try again | all web apps (Phase 6.6, D66-15) |
| Action failure | The server's specific message for 400/409/422 (for example "already decided"); otherwise `failureText` | Operations `apiError` |
| Sensitive actions while data refreshes | Paused, with "Updating…" (Phase 6.5/6.6) | Operations |
| Unavailable action | Disabled, with the reason as an accessible description, never a dead-end button | Operations Export CSV (D66-09) |
| Wide tables | Scroll inside a focusable region; the page itself never scrolls sideways (320 px and up) | Transition `.table-scroll` (D66-12); checked by the QA sweep |
| Focus | 2 px outline in `brandAccent` (or `#2B54D8` in Operations) with offset | all web apps |
| Headings | One visible heading per screen; screen-reader heading role in Driver (`accessibilityRole="header"`) | checked by the QA sweep |

## 4 · Checks

- `tests/e2e/qa-sweep.spec.ts` visits every screen at phone and desktop width, or at all eight widths with `QA_SWEEP_WIDTHS`. It fails on any of:
  - an error;
  - a failed request;
  - page overflow, or content cut off at the edge of the screen;
  - a missing heading;
  - text under 11 px in a web application;
  - a serious or critical axe violation (WCAG 2.0, 2.1 and 2.2, A and AA).
- The CI job "cross-browser" runs the same sweep on Firefox, WebKit and mobile emulation.
- **Automated checks do not establish WCAG conformance.** The manual checks still to do are in [docs/qa/ux-audit.md](../qa/ux-audit.md).

## 5 · Design System 2.0 (C.9.5)

**One source.** `packages/design-tokens/src/index.ts` holds every value. `@tropos/shared` re-exports the semantic
colour set (`tokens.color`) from it; web apps import the generated `@tropos/design-tokens/tokens.css`
(`npx tsx scripts/gen-design-tokens.ts`; a test fails when it is stale); Driver's `theme.ts` is checked against it.
The brand foundations are unchanged.

| Scale | Tokens | Rule |
|---|---|---|
| Colour | `color.*` (semantic), `palette.*` (raw), `status`, `provenance` | Text ≥ 4.5:1 on page and card; `textFaint` is now `#666A77` everywhere (the old `slate400` failed AA and is decorative only) |
| Type | `type.display … caption`, `eyebrow`, `figure`, `figureLg` | Use roles; figures in tabular JetBrains Mono; body never below 14 px |
| Space and layout | `space` 4-px scale; `layout.container` 720/1200/1440; gutters 16/24/32; 12-column grid | Phone gutter 16 px |
| Radius | 4/8/12/14/16/22/pill | Cards 14, controls 8, pills for badges |
| Elevation | 0–3 | Cards are flat with a hairline; shadows only for floating layers |
| Motion | 0/120/180/260 ms, one easing | Durations collapse to 0 with `prefers-reduced-motion` |
| Focus | 2 px ring, 2 px offset, `brandAccent`; lime on deep teal | Always visible on keyboard focus |
| Controls | `sm` 32, `md` 36, `lg`/`touch` 44 | Web primary targets ≥ 36 px; Driver ≥ 44 px |
| Breakpoints | 320 · 375 · 390 · 430 · 768 · 1024 · 1280 · 1440 · 1920 | Layout changes at 768 and 1024 |
| Charts | `chart.categorical` (6, fixed order), `chart.series` (generation, consumption, import, export, storage, target), `sequential`, `missing` | ≥ 3:1 against cards; never more than six series; gaps drawn as gaps |

### Shared web components (`@tropos/ui-web`)

React components styled only by the token CSS (`@tropos/ui-web/ui.css`); no data fetching, no business rules.
Showcase with every state: Operations `/design-system.html` (linked from the Experience Centre).

| Component | States covered | Notes |
|---|---|---|
| `AppShell` (header, section nav, skip link) | current page, phone (nav becomes a scrolling row) | Demo persona switching is a separate `banner`, never production navigation |
| `PageHeader`, `Breadcrumbs` | with/without actions | Title is the page `h1` |
| `Button` | primary, secondary, ghost, danger, sm/md/lg, loading, disabled, focus | Loading sets `aria-busy` and disables |
| `Badge`, `ProvenanceTag` | ok, warn, danger, info, neutral, pending, brand; 7 provenance sources | Always text, never colour alone |
| `Card`, `MetricCard`, `MetricGrid` | value, unknown ("—" with reason), loading, link | Unknown is never zero |
| `Notice` | info, warn, danger, ok | `role=alert` for danger |
| `Tabs`, `TabPanel` | arrow keys, Home, End | WAI-ARIA tabs |
| `Field`, `Input`, `Select`, `TextArea` | hint, error, disabled, required | Label, hint and error wired by id |
| `SearchField`, `Segmented`, `DateRange` | presets, invalid range | Period selectors use `Segmented` |
| `ChipSet` | chosen, not chosen, blocked by the minimum or maximum | Several choices at once (countries, indicators). State the rule next to it |
| `DataTable`, `Pagination` | sort (nulls last), client or server paging, empty, loading, selected row | Numeric columns right-aligned, tabular |
| `EmptyState`, `ErrorState`, `Skeleton` | — | Errors never show substitute figures |
| `Dialog` (and drawer), `ConfirmDialog` | open/close, Escape, focus return | Native `<dialog>`; confirmation states the consequence |
| `useToasts` | ok, warn | `aria-live=polite` |
| `UploadProgress`, `uploadStateOf` | uploading, awaiting scan, accepted, rejected, failed | "Awaiting scan" is never shown as accepted |
| `ChartFrame` | chart/table toggle, legend, source, freshness, missing-data note | A table alternative is required |

Formatting helpers (one convention): `fmtNumber` (en-GB grouping, "—" for unknown), `fmtMoney` (minor units;
`EC$`/`US$` symbol in the interface, ISO code in exports), `sumByCurrency` (never adds across currencies),
`fmtQty` (value + engineering unit), `fmtDate` (`10 Dec 2026`, 24-hour time), `fmtAge` (freshness, paired with
the absolute time).

**Adoption** is incremental: a screen moves to the components when it is next reworked; inline styles that match
the tokens remain valid until then. Driver (React Native) shares tokens, not components; its primitives live in
`apps/driver/src/components/ui.tsx` and follow the same rules (44 px targets, safe areas, reduced motion).

### 5.x · C.9.6 additions

* New screens use `@tropos/ui-web`; inline styles may only reference `var(--tp-…)` tokens. The Operations console's
  shared styles were moved onto tokens in C.9.6.
* A table row is never clickable when it contains links or buttons (axe `nested-interactive`): link the primary cell.
* `.tp-stack` uses a shrinkable track; long button labels may wrap, keeping at least 44 px height on touch layouts.
* Adoption is measured by `node scripts/ds-adoption.mjs <baseRef>` ([C.9.6 assessment](../qa/c9.6-design-system-adoption.md)).

### 5.y · C.10.1 additions

* **Smallest text: 11 px** (the `eyebrow` role). The QA sweep fails below it in the web applications. Labels inside a chart's drawing are not counted.
* **Headline figures use `MetricGrid` and `MetricCard`.** Label, figure and note share their lines across a row, so figures stand level. A source label that does not fit beside its label goes below it. Rows are kept even: six as 3 + 3, seven or eight as 4 + 3 or 4 + 4. On a phone they stand two abreast.
* **Every headline figure in Operations names its source**, through `apps/operations/src/views/Kpis.tsx`.
* **Thousands take a comma** (`fmtNumber`, en-GB), also in Operations. A space is not used.
* **Grid columns must be able to shrink:** `minmax(min(100%, 320px), 1fr)`, not `minmax(320px, 1fr)`. The second form cuts cards off on a phone.
* **Fonts are served by each application** (`@fontsource`). The Experience Centre page takes Archivo and JetBrains Mono from the Operations build. No font is fetched from another site.
* **An overview answers in this order:** what needs a person (`views/Attention.tsx`), the state of the whole, the figures, the trend. Each fact appears once.
* **Colour only where there is something to say.** A status with a count of 0 is neutral.
* **A live screen never keeps a prototype value.** Operations draws the prototype's values first and lays live values over them (`live.ts`), so every new field of a screen needs a live value or `null`. `tests/e2e/c101-live-figures.spec.ts` checks the screens where this went wrong.
* **Bars per day use `views/DayBars.tsx`:** zero-based axis, real dates, drawn at the width available so that text keeps its size. Always inside `ChartFrame`, with a table.
* **Dates in Energy use `onDay`** (`apps/energy/src/dates.ts`): the day at the facility, "2 Aug 2023".
* **A fact is shown with the moment it was true (C.10.3A).** When the source is out of contact, its last statement is "last known", with its age, and never green. The age is judged on the page (`outOfDate` in `EdgeConnectivity.tsx`), not taken from a mark set when the value arrived.
* **A gap is drawn, not left out.** A chart or count over a period starts from the days of the period, not from the days that have data. In reports: a band marked "no data".
* **"No action needed" is a claim.** It appears only when nothing waits for the person who reads it (`siteAnswers` in `SiteStatus.tsx`).
* **A figure over a period names its days,** and one period is counted in one place: Tropos Core.

### 5.z · C.10.6: moving between screens

One set of rules for Operations, Energy, Transition and Field, in `packages/ui-web/src/screen.ts` and `ui.css`. Driver follows the same rules with its own parts (`ScreenFrame.tsx`, `state/browser.web.ts`).

* **A screen has a name and an address.** `useScreen({ title, product, screen, part })` names the browser tab ("Chargers · Tropos Operations"). It moves the keyboard to the heading and a new screen to its top. Back returns to the place where the person was. Until a screen knows what it shows, it passes `undefined` and nothing moves.
* **Places are links, choices are buttons.** An entry of a navigation is a real link with `aria-current="page"`: it opens in a new tab and has a pressed, hovered, focused and current state. A period, a filter or a tab in the page is a button or a tab.
* **The frame stays.** Header, navigation and the name of a facility remain while the next screen loads. Only the content changes. A chosen entry is brought into view when the row scrolls.
* **Nothing of the choice before is shown under the new one.** When the organisation, facility, country or person changes, its content is removed at once and a skeleton stands in its place. A choice that names itself (a facility from a list) shows its name immediately. A late answer to an earlier choice is dropped. `tests/e2e/c106-navigation.spec.ts` holds requests back and checks this.
* **Movement is short, and only of what is new:** a fade of 180 ms with a rise of 6 px, the "base" step of the motion tokens (`--tp-duration-*`, `--tp-easing`). Numbers and charts do not move, and nothing waits for a movement to end. With "reduce motion" there is none, also on the Driver map.
* **A question stands in the page.** `useAsk()` replaces the browser's own `prompt` and `confirm`: a named dialog, the consequence in words, a reason with its shortest length, Escape for no, and the keyboard back where it was.
* **Pins on the map never cover each other** down to less than 24 px (WCAG 2.2, 2.5.8). Pins closer than that stand as one group.
