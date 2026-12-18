# Handoff: Tropos Driver — EV charging mobile app (Grenada / Eastern Caribbean)

## Overview

Tropos Driver is the consumer-facing mobile app for an EV charging network operated by REAP
(Renewable Energy Asset Performance Ltd.) in Grenada and the wider Eastern Caribbean. A driver uses
it to find a charger, start and monitor a session, pay, manage a prepaid wallet, and manage vehicles
and a home charger.

The bundled prototype covers 25 screens plus overlays, a live-ticking charging session, and seven
operational scenarios including failure and data-quality states.

## About the Design Files

The files in this bundle are **design references created in HTML** — prototypes showing intended
look and behaviour, not production code to copy directly. The task is to **recreate these designs
in the target codebase's existing environment** (React Native, Expo, Flutter, SwiftUI, a PWA in
React/Vue, etc.) using its established patterns, navigation, theming, and component library. If no
environment exists yet, pick the most appropriate framework for a mobile-first PWA/app and
implement there.

The prototype is a single-file component using a small in-house template runtime. Do not port that
runtime. Read it for layout, values, copy, and state logic only.

## Fidelity

**High-fidelity.** Colours, typography, spacing, radii, and copy are final and specified exactly
below. Recreate the UI faithfully using the codebase's own primitives. Icons in the prototype are
CSS-box placeholders (squares, circles, rules) — replace them with the codebase's real icon set;
the shapes are not the design intent.

Layout is authored for a 402 × 874 pt viewport (iPhone 14/15 Pro class) inside a device frame. It
should scale fluidly on other phone sizes; nothing depends on the exact height except the bottom
nav and the sheets, which are anchored.

---

## Design Tokens

### Colour

| Token | Hex | Use |
|---|---|---|
| `ink` | `#14151A` | Primary text on light |
| `ink-muted` | `#6B6E7A` | Secondary text, row labels |
| `ink-subtle` | `#8C909E` | Tertiary text, captions, metadata, dark-surface secondary text |
| `ink-faint` | `#B0B2BA` | Disabled / footnote text |
| `nav-off` | `#9A9DA8` | Inactive tab bar item |
| `canvas` | `#F6F5F2` | App background |
| `canvas-harness` | `#EDEBE6` | Page background outside the device (prototype harness only) |
| `surface` | `#FFFFFF` | Cards, rows, inputs |
| `surface-alt` | `#FBFAF8` | Totals row inside cards |
| `border` | `#E4E2DD` | Card and input borders |
| `border-strong` | `#D8D5CF` | Buttons/chips in the harness, sheet grab handles |
| `border-dashed` | `#C9C6BE` | Dashed add/empty affordances |
| `rule` | `#EFEDE8` | Divider inside a card |
| `teal-900` | `#0E2E30` | Dark hero cards, welcome screen, active chip |
| `teal-800` | `#0A2527` | Full-dark screens (QR scan, live session) |
| `teal-700` | `#10393B` | Raised panel on dark |
| `teal-600` | `#174C4F` | Primary action, primary brand text |
| `teal-500` | `#1C4E50` | Border on dark panels, progress track on dark |
| `teal-450` | `#14403F` | Session ring track, status pill on dark |
| `teal-400` | `#2A6467` | Outline button border on dark |
| `teal-tint` | `#E7F0EE` | Selected/branded tint on light |
| `lime` | `#E3E52C` | Accent: brand mark, session ring, on-dark primary button, battery bar |
| `green` | `#0E8F6E` | Available / success dot |
| `green-ink` | `#0A6E55` | Success text |
| `green-tint` | `#E6F4F0` | Success pill / panel |
| `amber` | `#E8A93B` | Paused / interrupted state |
| `amber-ink` | `#7A5510` | Warning text |
| `amber-ink-2` | `#9A7526` | Warning body text |
| `amber-tint` | `#FCF3E2` | Offline banner background |
| `amber-border` | `#EBD9B4` | Offline banner border |
| `amber-dot` | `#B4801C` | Offline dot |
| `amber-dark-bg` | `#2E2410` | Paused card on dark |
| `amber-dark-border` | `#55400F` | Paused card border on dark |
| `amber-dark-text` | `#D8C79C` | Paused card body text |
| `red` | `#C13B2E` | Destructive / decline / expired |
| `red-ink` | `#9A2D22` | Decline heading text |
| `red-body` | `#8A3C31` | Decline body text |
| `red-tint` | `#FBEDEA` | Fault banner background |
| `red-border` | `#F0CFC8` | Fault banner border |
| `label-chip-bg` | `#F2EFE3` | POST-MVP / FUTURE label chip background |
| `photo-placeholder` | `#DEDBD4` / stripe `#D2CFC7` | Site photo placeholder |

Max two background colours per screen. Lime is an accent only — never body text, never a large
fill on light surfaces.

### Typography

Two families, loaded from Google Fonts:

- **Archivo** — 400, 500, 600, 700. All UI text, headings, labels, body.
- **JetBrains Mono** — 400, 500, 600. All numerals that read as data (kWh, money, %, durations,
  IDs, plates), and all-caps eyebrow labels.

Scale as used (size / line-height / weight / tracking):

| Role | Spec |
|---|---|
| Screen title (hero, welcome) | 39 / 1.07 / 600 / −0.028em |
| Screen title (receipt hero) | 34 / 1.08 / 600 / −0.024em |
| Screen title (large) | 30 / 1.12 / 600 / −0.022em |
| Screen title (standard) | 28 / 1.1 / 600 / −0.022em |
| Screen title (sub-page) | 24 / 1.1 / 600 / −0.02em |
| Site name (detail) | 23 / 1.15 / 600 / −0.018em |
| Sheet heading | 25 / 1.15 / 600 / −0.02em |
| Greeting name | 26 / 1.1 / 600 / −0.02em |
| Card title | 16–17 / 600 |
| Row title | 14.5–15 / 500–600 |
| Body | 14–15.5 / 1.5 / 400 |
| Body small | 12.5–13 / 1.45 / 400 |
| Caption | 11–12 / 400 |
| Eyebrow label (mono, caps) | 10.5 / 500 / 0.13em |
| Brand eyebrow (mono, caps) | 13 / 600 / 0.34em (welcome), 11 / 600 / 0.28em (harness) |
| Feature label chip (mono, caps) | 9 / 600 / 0.1em |
| Big metric (mono) | 56 / 1 / 600 (session SOC), 40 / 1 / 600 (balance), 30 / 1 / 600 (home SOC), 22 / 1 / 600 (stat tile), 19 / 1 / 600 (small tile) |
| Tab bar label | 10 / 600 |

Apply `text-wrap: pretty` to multi-line body copy.

### Spacing

Screen gutters 20–24 px (28 px on the welcome screen). Top padding 62–74 px to clear the status
bar. Bottom padding 112 px on screens with the tab bar, 40–44 px without. Card padding 13–18 px.
Vertical rhythm between sections 16–22 px. Gaps inside a card 5–14 px. Grid/flex `gap` 7–10 px.

### Radii

| Element | Radius |
|---|---|
| Hero / section card | 16 px |
| Card, list container | 13–14 px |
| Stat tile | 12 px |
| Primary button | 12–13 px |
| Small button, icon button | 10–11 px |
| Chip / pill | 20 px (fully round) |
| Label chip | 5–6 px |
| Sheet | 20 px top corners only |
| QR viewfinder | 22 px |
| Avatar | full circle (28 px on 56 px, 22 px on 44 px) |
| Toggle | full circle |

### Shadows

- Floating map control / search field: `0 3px 10px rgba(20,21,26,.10)` and
  `0 4px 18px rgba(20,21,26,.10)`
- Map bottom sheet: `0 -4px 28px rgba(20,21,26,.14)`
- Active chip on map: `0 2px 10px rgba(20,21,26,.14)`
- Toggle knob: `0 1px 3px rgba(20,21,26,.25)`
- Scrims: `rgba(10,37,39,.55)` (receipt), `rgba(10,37,39,.60)` (declined)

### Motion

- `tpulse` — opacity 1 → 0.3 → 1, 1.6 s, infinite. Live status dots.
- `tsweep` — translateY −120 px → 120 px, 2.2 s, alternate, ease-in-out. QR scan line.
- Battery bar width: 0.6 s transition.
- Session ring `stroke-dashoffset`: 0.9 s linear.
- Session ticks every 900 ms.

---

## Formatting & currency rules

- Base currency is **XCD (East Caribbean dollar)**, displayed as `EC$`. A display-currency toggle
  converts to USD at a fixed **2.7 XCD = 1 USD**. All amounts render with 2 decimals.
- Billing always settles in EC$ regardless of display currency — state this wherever the toggle
  appears.
- Energy: one decimal, ` kWh`. Power: one decimal, ` kW`. SOC: integer, `%`.
- Duration: `MM:SS` (session), `HH:MM` clock times, 24-hour.
- Public tariff used throughout: **1.85 EC$/kWh**. Idle fee **0.50 EC$/min after 15 min**.
  Pre-authorisation hold **150.00 EC$**. Home/household rate **0.85 EC$/kWh**.
- Range estimate: `round(soc × 3.9)` km (Kona 64 kWh).

---

## Navigation model

Bottom tab bar, 5 items, 88 px tall, background `rgba(246,245,242,.94)` with 14 px backdrop blur,
1 px top border `#E4E2DD`, `z-index` above content:

`Home · Map · [Charge] · History · Account`

- The centre **Charge** item is a raised 44 × 44 primary tile (`#174C4F`, radius 14, label "QR",
  pulled up 6 px) and always opens the QR scan screen. Its label stays teal.
- Tab items are 44 px minimum hit height. Active `#14151A`, inactive `#9A9DA8`.
- Tab bar is shown on: home, map, station, history, account, wallet, rewards, garage, homecharge,
  notifications, ev, analytics, permissions, privacy, sessions. Hidden on the task flows: welcome,
  signin, vehicle, scan, session, complete, topup, connect, consent, issue.
- Map tab reads active for both map and station. Account tab reads active for account, wallet,
  topup, rewards, garage, homecharge, ev, analytics, permissions, privacy, sessions, connect,
  consent.
- Sub-pages (wallet, garage, home charging, rewards) use a 44 × 44 back chevron button at top-left
  (`#fff`, 1 px `#E4E2DD`, radius 11, glyph `‹` 20 px) beside the screen title. Notifications backs
  to Home; wallet/garage/home/rewards back to Account; top-up backs to Wallet.

The status bar and home indicator invert to light on the three dark screens: **welcome, scan,
session**.

---

## Screens

### 1. Welcome

Full-bleed `teal-900`. Padding 128/28/54. Lime brand eyebrow `TROPOS`. Headline, 39 px, two
lines: "Know where / the power is." Sub-copy 15.5 px `ink-subtle`, max 290 px:
"Find, start and pay for charging across Grenada and the Eastern Caribbean."

Bottom: primary lime button "Create account" (54 px, teal-600 text) → Add vehicle; outline button
"Sign in" (54 px, 1 px `teal-400`, `canvas` text) → Sign in. Below, centred co-brand lock-up: 30 ×
30 light chip holding the REAP mark, then mono caps 9.5 px / 0.16em `#8C909E`
"REAP CHARGE — POWERED BY TROPOS".

### 2. Sign in

Back chevron. Title "Sign in". Sub "Use the email linked to your Tropos account."

Two fields, each a stacked label + input: mono caps 11 px label (`EMAIL`, `PASSWORD`), input 52 px,
`#fff`, 1 px `border`, radius 12, 16 px text, 14 px horizontal padding. Prefilled
`a.charles@example.invalid` / masked password.

"Forgot password" 14 px 600 `teal-600`. Pinned to bottom: primary "Continue" (teal-600, white
text), secondary "Continue as visitor" (white, 1 px border), then centred 12.5 px `ink-subtle`
note: "Visitors can charge with an international card. Receipts are emailed in EC$ and USD."

### 3. Add vehicle (onboarding step 2 of 3)

Header row: mono caps "STEP 2 OF 3 — VEHICLE" + "Skip" text button. 3 px progress track `border`
with a 66 % `teal-600` fill.

Title "Add your vehicle". Sub "Used to match connectors and estimate charging time. You can add it
later."

Spec list in one white card, 5 rows divided by `rule`, label `ink-muted` 15 px / value 600 15 px
(mono for numerals): Make **Hyundai**, Model **Kona Electric**, Year **2023**, Battery **64 kWh**,
Registration **G 4182**.

`CONNECTOR` eyebrow, then three equal-width chips 14 px 600, radius 12: **CCS2** selected (1.5 px
`teal-600`, `teal-tint` fill, `teal-600` text), **Type 2** and **CHAdeMO** unselected (1 px border,
white, `ink-muted`).

Bottom primary "Save vehicle".

### 4. Home

Scrolling column, gap 16.

1. **Greeting row** — "Good afternoon" 14 px `ink-subtle`, then "Anderson" 26 px 600. Right: 44 px
   notification bell button (white, 1 px border, circular) with an unread badge (min 17 px, radius
   9, `red`, white mono 10 px, top 7 / right 8), then a 44 px `#E4E2DD` avatar circle "AC" → Account.
2. **Offline banner** *(scenario: no signal only)* — `amber-tint` / `amber-border`, radius 13, 8 px
   `amber-dot`, title "No signal — showing your last update" `amber-ink`, body "Cached 14 min ago.
   You can still start a charge by QR; the session syncs when signal returns." `amber-ink-2`.
3. **Charging-now card** *(only while a session is live)* — `teal-600` fill, radius 16. Pulsing
   white dot + lime mono caps "CHARGING NOW", then "{soc}% · {kwh} kWh delivered" 17 px white, right
   chevron. Taps into the session.
4. **Vehicle card** — `teal-900`, radius 16. Left: "Kona Electric" 16 px `canvas`, then mono caps
   "G 4182 · 64 kWh" `ink-muted`. Right: SOC 30 px mono with 15 px `%` in `ink-subtle`, then
   "{range} km range" 11 px. Below: 6 px track `teal-500` with a lime fill at SOC %. Footer 11.5 px
   `ink-muted`: "Last charged 2 days ago · REAP Charge Grand Anse".
5. **Find a charger** — 58 px `teal-600` button, white 16.5 px label left, mono "MAP ›" right at
   0.75 opacity.
6. **Wallet strip** — white card row → Wallet. 34 px `teal-tint` chip reading "EC$" in mono
   `teal-600`; "Wallet balance" + "Auto top-up at {threshold}"; right, balance 17 px mono + currency
   caption.
7. **Fault banner** *(scenario: charger fault)* — `red-tint` / `red-border`. `red` dot + mono caps
   "CHARGER FAULT REPORTED"; body "GND-GA-01 at Grand Anse is offline. REAP operations were notified
   at 13:42 — estimated back in service today."; two buttons: filled `red-ink` "Nearest alternative"
   → Map, outline "See site" → Station.
8. **Nearest available** — eyebrow, then a white card → Station. Site "REAP Charge · Grand Anse",
   "Camerhogne Park · 1.2 km", and a `green-tint` pill with `green` dot reading "2 FREE". Divider,
   then three stats: **60 kW** / DC fast, **{tariff}** / EC$ per kWh, **24/7** / Open.
9. **Month summary** — eyebrow "SEPTEMBER", 3-up tiles: **142** kWh, **{spend}** EC$ spend, **6**
   Sessions.

### 5. Map

Full-bleed live map (OpenStreetMap tiles via Leaflet in the prototype, centred on Grenada) with
charger pins. Replace with the codebase's map SDK; pin taps select a site and open the bottom sheet.

Overlays, all `z-index` 600:

- **Search field** — 48 px white, radius 12, floating shadow, 13 px circle glyph + placeholder
  "Search St. George's, Grand Anse…".
- **Filter chips** — "Available" active (`teal-900` fill, white), then "DC fast", "CCS2", "Price".
- **Right rail** — two 44 px white square buttons: recentre, and "LIST".
- **Bottom site sheet** — white, radius 16, grab handle, 14 px side inset, sits 92 px from the
  bottom (above the tab bar). Site name 17 px, address + distance, availability pill, divider, two
  stats (60 kW CCS2 DC, tariff), and a `teal-600` "Details" button → Station.

### 6. Station (charger detail)

Scrolls under the tab bar (112 px bottom padding).

- **Photo header** — 216 px, `photo-placeholder` with a 45° stripe pattern at 0.5 opacity and a
  centred mono caps chip "SITE PHOTO — GRAND ANSE" on 70 % white. Overlaid back button top-left at
  62 px. Replace with a real site photograph.
- **Title block** — REAP mark 24 px + "REAP Charge · Grand Anse" 23 px; address two lines
  "Camerhogne Park, Grand Anse / St. George's, Grenada"; right, `green-tint` "OPEN" pill.
- **Actions** — two 48 px white outline buttons: "Navigate", "Favourite".
- **Facts grid** — 2 × 2 tiles: tariff / EC$ per kWh, **60 kW** / Max power, **24/7** / Operating
  hours, idle fee / "Idle fee / min after 15m".
- **Connectors · 3** — three white cards. Each: connector type 15.5 px + mono " · 60 kW DC";
  status line with dot. (a) CCS2 AVAILABLE (`green`) with a 44 px `teal-600` "Start charging"
  button → QR; (b) CCS2 "IN USE · ~18 MIN LEFT" (pulsing `teal-600` dot) with a disabled-looking
  outline "Notify me"; (c) Type 2 · 22 kW AC AVAILABLE with "Start charging".
- **Amenities & access** — pills: Covered parking, Restrooms, Café 200m, Step-free access, Lighting.
- **Support row** — white card: "Support" / "REAP operations · 24h", right mono `teal-600`
  "+1 473 000 0000".

### 7. QR start (scan)

Full `teal-800`. Header: back button (transparent, 1 px `teal-400`), centred mono caps "SCAN
CHARGER QR".

Centre: 236 × 236 viewfinder, `teal-700`, radius 22, lime corner brackets (30 px, 3 px) and a
vertical lime gradient sweep (`tsweep`). Below, centred 14.5 px `ink-subtle` max 250 px: "Point at
the QR code on the charger. Works offline — the session syncs when signal returns."

Bottom: `teal-700` panel (1 px `teal-500`, radius 14) with three label/value rows — Charger
**GND-GA-01 · CCS2**, Tariff **{tariff} EC$/kWh**, Pay with **Visa ···· 4417**. Then a 56 px lime
"Start charging" button, then centred 12 px note: "An authorisation hold of {hold} EC$ is placed,
then adjusted to the final amount."

### 8. Live session

Full `teal-800`, padding 62/22/40.

- **Status block** — dot + caps label driven by state: **CHARGING** in lime, or **PAUSED** in
  `amber` when interrupted (both pulse). Then "REAP Charge · Grand Anse" 19 px, then mono 12.5 px
  "GND-GA-01 · CCS2 · Kona Electric".
- **Ring** — 228 px SVG, rotated −90°. Track `teal-450`, progress lime, stroke 14, round cap,
  `stroke-dasharray` 641, offset `641 − 641 × soc/100`. Centre: SOC 56 px mono with 24 px `%`, then
  mono caps sub-label — "FULL IN ~{n} MIN", "TARGET REACHED" at ≥92 %, or "WAITING FOR VEHICLE"
  while paused.
- **Paused card** *(interrupted)* — `amber-dark-bg` / `amber-dark-border`. Pulsing `amber` dot +
  "CHARGING PAUSED"; body "The vehicle stopped accepting power at {elapsed}. Billing is paused.
  Unplug and replug the connector, or stop the session — you are only charged for {kwh} kWh."
  Buttons: filled `amber` "Retry connection", outline "End session".
- **Offline note** *(no signal)* — dashed `teal-400` panel: "Offline — meter readings are stored on
  the charger and will reconcile to your receipt when signal returns."
- **Stats grid** — 2 × 2 `teal-700` tiles, 22 px mono value with a 12 px unit: Current power,
  Delivered (kWh), Duration (MM:SS), "Cost so far · EC$".
- **Footer** — two 46 px outline buttons "Support" / "Report issue", then a 56 px light button
  ("Stop charging", `canvas` fill, `teal-900` text).

Session simulation: tick every 900 ms; `soc = min(92, 34 + t × 0.9)`; `kwh = t × 0.62`;
`seconds = t × 26`; power reads 12.4 kW for the first two ticks, 57.2 kW while charging, tapering to
31.7 kW above 80 % SOC; `cost = kwh × 1.85`.

### 9. Session complete / receipt

Light screen. `green` dot + caps "SESSION COMPLETE · PAID". Hero "{kwh} kWh / delivered" 34 px.
Sub-line: "REAP Charge · Grand Anse · GND-GA-01 / 12 Sep 2026, 14:06 — 14:25".

Line-item card: Energy, Duration, Tariff, Idle fee (`0.00`), Subtotal, VAT 15%, then a `surface-alt`
total row "Total · EC$" with the amount at 19 px mono. VAT is computed **out of** the gross
(`total / 1.15`), because the published tariff is VAT-inclusive. Below the card, a tax-invoice row:
"Tax invoice INV-90418 · REAP Charge Ltd. · TIN 473-00-1182" with a mono `PDF` affordance.

Then a `green-tint` panel: "Charged on Grenada's grid mix" / "≈ 18 kg CO₂ avoided vs petrol". Then a
white row: "Paid with Visa ···· 4417" + mono `green-ink` "SETTLED".

Footer: outline "View receipt" / "Report issue", then primary "Done" → Home.

### 10. History

Title "History". Filter chips: "Last 30 days" active, "All vehicles", "All sites".

Two `teal-900` tiles: **142** kWh this month, **{spend}** EC$ spend.

Session list — white cards, tap opens the receipt sheet. Left: site name 15 px, date 12.5 px
`ink-subtle`. Right: cost 15 px mono, kWh 11.5 px mono `ink-subtle`. Seed data:

| ID | Site | Date | kWh | EC$ |
|---|---|---|---|---|
| TX-90412 | REAP Charge · Grand Anse | 9 Sep · 14:12 | 38.4 | 71.04 |
| TX-90366 | Port Louis Marina | 5 Sep · 09:41 | 22.1 | 44.20 |
| TX-90301 | True Blue Bay | 1 Sep · 18:55 | 15.8 | 28.44 |
| TX-90244 | Maurice Bishop Airport | 27 Aug · 07:20 | 41.0 | 82.00 |
| TX-90188 | Grenville Town Centre | 22 Aug · 16:08 | 25.3 | 45.54 |

All sessions are on the Kona Electric.

### 11. Receipt sheet (overlay)

Scrim `rgba(10,37,39,.55)`, bottom-anchored sheet, `canvas` fill, radius 20 top, max height 720 px,
scrolls. Grab handle. Header: 32 px white chip with the REAP mark + site name 16 px + "{date} ·
{id}" 12 px. Line items Energy / Vehicle / Tariff and a total row. Two outline buttons "Email
receipt" / "Report issue", then a `teal-600` "Close".

### 12. Account

Avatar 56 px "AC" + "Anderson Charles" 20 px + email 13 px `ink-subtle`.

**Display currency** row (white card): title + "Billing always settles in EC$", right a 36 px mono
toggle button showing the active currency.

`ACCOUNT` list card: Wallet & payment → balance; Garage → "2 vehicles"; Home charging → "REAP Home
7.4 kW"; Refer & earn → "{credit} earned"; Receipts; Notifications → "{n} new" or "All read".

`SUPPORT` list card: Help & contact; Report a charger problem; Privacy & terms.

Then a white "Log out" button with `red` label. Footer: mono caps 9 px "TROPOS 1.0 · OPERATED BY"
above the 190 px REAP wordmark.

### 13. Wallet

Back + "Wallet".

- **Balance hero** — `teal-900`, radius 16. Eyebrow "PREPAID BALANCE", balance 40 px mono `canvas`
  with the currency code beside it, then "≈ {n} kWh at today's public tariff". Two buttons: lime
  "Top up", outline "Statements" → History.
- **Auto top-up row** — white card with a 50 × 30 toggle (track `teal-600` on / `border-strong`
  off, 24 px white knob). Copy: "Add {200.00} when balance drops below {50.00}".
- **PAYMENT METHODS** card, five rows: Visa ···· 4417 with a 38 × 26 brand chip, "Expires 04/28",
  `teal-tint` "DEFAULT" pill; Mastercard ···· 8820 with `red` sub-text "Expired 08/26 — update card";
  "Apple Pay · Google Pay" / "Available at checkout on this device" with a `green-tint` "READY" pill;
  RFID charge tag "TRP ···· 2290" / "Charge tag · tap to start without a phone"; and "Add payment
  method" with a `teal-600` `+`.
- **BILL TO EMPLOYER** (label chip **POST-MVP**) — "Ministry of Infrastructure" / "Work trips charge
  to the department budget. Personal trips use your card." with a "LINKED" pill.
- **PENDING AUTHORISATIONS** card: "Hold · Grand Anse" / "Today 14:06 · releases in 3 days" with
  the hold amount; "Released · Port Louis" / "5 Sep · settled at {amount}" with `0.00`.

### 14. Top-up

Back + "Top up". Intro: "Balance today is **{balance} EC$**. Top-ups settle in EC$ regardless of
display currency."

2 × 2 amount buttons, 76 px, radius 14: 50 / 100 / 200 / 500 EC$. Each shows the amount 20 px mono
and "≈ {n} kWh". Selected: 1.5 px `teal-600` border, `teal-tint` fill, `teal-600` text. Default
selection 100.

Summary card: Pay with **Visa ···· 4417**, Processing fee (2.5 % of the amount), total row.

Footer: success panel after confirming (`green-tint`, dot, "Top-up successful. New balance {x}
EC$."), then a `teal-600` button "Add {total} EC$" which increments the balance, then the note
"Unused balance stays on your account and is refundable on request."

### 15. Notifications

Back + "Notifications" + a "Mark all read" text button while unread exist.

Unread items carry a 3 px `teal-600` (session) or `green` (availability) left border. Groups:

**TODAY** — "Charging complete" 14:25, "27.3 kWh at Grand Anse · {cost} EC$ charged to Visa ····
4417" → receipt screen. "Connector free" 11:08, "The CCS2 bay you asked about at Port Louis Marina
is now available." → Station.

**EARLIER** — "Idle fee applied" (Yest.), "You stayed connected 22 minutes after the charge finished
at True Blue Bay. {idle} EC$ per minute after 15 minutes." · "Planned maintenance" (11 Sep),
"Grenville Town Centre is offline 14 Sep, 06:00–11:00 for a transformer upgrade." · "New site live"
(8 Sep), "Hillsborough, Carriacou — two 22 kW AC bays, open 06:00–22:00."

Then a "Notification settings" row ("Session, price and outage alerts").

**Empty state** (after mark-all-read): centred, 56 px dashed square holding a bell glyph, "You're
all caught up" 18 px, "Session updates, outages and price changes for your saved sites will appear
here.", and a "Replay alerts" button (prototype affordance — drop it in production).

### 16. Refer & earn

Back + "Refer & earn".

- **Loyalty card** (white, above the credit hero) — eyebrow "LOYALTY · KWH ACCUMULATED" with a
  `teal-tint` "TIER 2" pill, **842** kWh lifetime at 34 px mono, an 84 % progress bar in `teal-600`,
  and a footer row: "158 kWh to Tier 3" / "5% off public tariff".
- **Credit hero** — `teal-900`. Eyebrow "CREDIT EARNED", **{75.00}** 40 px mono in **lime**, "Applied
  automatically to your next sessions". Divider, then two stats: **3** Friends charging, **1**
  Invited, not charged.
- **Code card** — eyebrow "YOUR CODE", a 52 px dashed-border field showing `TROPOS-AC482` 19 px mono
  / 0.08em, and a `teal-600` "Copy" button that flips to "Copied" for 1.6 s. Note: "Your friend gets
  {25.00} EC$ off their first charge. You get {25.00} EC$ once they charge 10 kWh."
- **RECENT** card — M. Joseph "Charged 24 kWh · credited" `+25.00`; D. Francis "Charged 61 kWh ·
  credited" `+25.00`; K. Bain "Signed up 6 Sep · no charge yet" `PENDING`.
- Lime "Share your code" button (invokes the native share sheet in production).

### 17. Garage

Back + "Garage". Intro: "The active vehicle sets connector filters, charge estimates and which
receipts get tagged."

Vehicle cards, tap to activate. Active card is `teal-900` with `canvas` text, lime progress bar and
a `teal-450`/lime "ACTIVE" chip. Inactive is white with `ink` text, `teal-600` bar and a neutral
"TAP TO USE" chip.

Each card: name 17 px + state chip; mono caps "{plate} · {battery} · {connector}"; a **connection
line** — 7 px dot plus mono caps reading one of "LIVE · HYUNDAI BLUELINK · 2 MIN AGO" (green),
"DATA STALE · 3 H 40 M AGO" (amber), "CONNECTION LOST · RECONNECT" (red) or "ADDED MANUALLY · NO
LIVE DATA" (grey); SOC 22 px mono right; 5 px progress bar; divider; three stats (kWh this month,
EC$ spend, Sessions).

Below the cards: a primary "Connect a vehicle" and secondary "Open my EV" side by side, then a
dashed "+ Add manually".

| Vehicle | Plate | Battery | Connector | SOC | kWh | EC$ | Sessions |
|---|---|---|---|---|---|---|---|
| Kona Electric | G 4182 | 64 kWh | CCS2 | live | 142 | 263.00 | 6 |
| Leaf ZE1 | G 7719 | 40 kWh | CHAdeMO | 61 % | 48 | 88.80 | 2 |

Then a 54 px dashed "+ Add a vehicle" button → the Add vehicle screen, and a **POST-MVP** note card:
"Plug & charge — Authorise by vehicle ID so the charge starts without scanning. Requires an ISO
15118 capable vehicle."

### 18. Home charging

Back + "Home charging".

- **Charger hero** — `teal-900`. "REAP Home 7.4 kW" + mono caps "GND-HM-118 · MORNE JALOUX"; right a
  `teal-450` pill with a pulsing lime dot reading "PLUGGED IN". Inside, a `teal-700` panel: "Waiting
  for the off-peak window. Charging starts at **22:00** and should reach 90% by 03:40." with an
  outline "Charge now instead" button that starts a live session.
- **SCHEDULE** card — "Off-peak only" / "22:00 — 05:00, weekdays and weekends" with a toggle (on);
  "Charge limit" / "Stops at 90% to protect the battery" with the value `90%`; "Solar surplus
  charging" (label chip **FUTURE**) / "Use rooftop PV export before drawing from the grid" with a
  toggle (off).
- **THIS MONTH AT HOME** — 3-up tiles: **96** kWh, **{81.60}** EC$ on your utility bill, **{0.85}**
  EC$ / kWh average. Note: "Home energy is metered by the charger and read from your household
  supply, so it appears on your utility bill rather than your Tropos wallet."
- **Employer reimbursement** card — "96 kWh of home charging submitted for September at {0.85} EC$ /
  kWh" with a "SUBMITTED" pill, and two buttons "View claim" / "Guest access".

### 19. Declined authorisation sheet (overlay)

Scrim `rgba(10,37,39,.60)`, bottom sheet on `canvas`. `red` dot + caps "AUTHORISATION DECLINED".
Heading 25 px: "We couldn't hold {150.00} EC$ on your card". Body: "Your bank declined the
pre-authorisation for Visa ···· 4417. Nothing has been charged and the charger is still reserved for
you for 4 minutes."

Actions: `teal-600` "Use wallet balance ({balance} EC$)" — clears the decline and starts the session;
white outline "Choose another card" → Wallet; borderless "Cancel".

### 20. Report a problem

Reached from every "Report issue" affordance — live session, receipt screen, receipt sheet, and the
Account support list. Back chevron returns to History.

**Form state.** Session context card (site, timestamp, transaction id, kWh, amount). Eyebrow "WHAT
WENT WRONG" over six single-select rows, each a 20 px radio + label, selected row on `teal-tint`
with a 1.5 px `teal-600` border:

1. Charging stopped before I expected
2. It never started but I was charged
3. The amount looks wrong
4. I was charged an idle fee unfairly
5. The charger is damaged or unsafe
6. Something else

Then an optional note box (placeholder "What the charger showed, what the car showed"), a dashed
photo-attach row, and a standing explanation: "The session's meter readings, tariff and charger log
are attached automatically. You are not asked to prove what happened — the record either supports
the claim or it does not." Primary action "Send to REAP operations".

**Submitted state.** `green-tint` panel, "CASE CS-4416 OPENED", and the commitment in words: a
decision within 24 hours, money back within three working days. Summary card repeats session,
chosen reason and amount in dispute. Primary "Back to history".

This screen is the driver half of the operator console's Refunds & disputes queue; the reasons map
one-to-one onto the case reasons there.

### 21. Connect a vehicle

Back to Garage. Intro states the value and the limit: "Connecting lets Tropos read your battery
level and charging status so estimates stop being guesses. Not every vehicle can share live data —
where it cannot, the app says so rather than showing a stale number."

Three route cards, each with a phase/capability pill:

| Route | Pill | Copy |
|---|---|---|
| Manufacturer account | `LIVE DATA` (teal) | Sign in with the carmaker. Battery, range, odometer, charging status, updated while the car is awake. Chips: BYD, Hyundai, Tesla, BMW, Mercedes-Benz, Riddara, "+ others via Smartcar" |
| Fleet or telematics account | `FLEET V2` (amber) | For organisation vehicles already on Geotab or Samsara; the fleet administrator authorises once for the whole fleet |
| Add it manually | `NO TELEMETRY` (grey) | Make, model, battery size, connector. Everything still works — estimates come from the charger instead of the car |

Footer, non-negotiable copy: "Tropos never asks for your carmaker password. You sign in on their
page and grant permissions there; we receive a token you can revoke at any time from Vehicle
permissions."

### 22. Consent — what Tropos would like to access

The authorisation screen shown **before** leaving for the OEM. Provider card (38 px brand chip,
"BYD Atto 3", "You will sign in at BYD, not here").

Five scope rows, each a white card with name, a REQUIRED/OPTIONAL pill, a plain-language "why", and
a 50 × 30 toggle:

| Scope | Default | Pill | Why |
|---|---|---|---|
| Battery & charging | ON, locked | REQUIRED | Battery level, charging status and charge limit. Without it there is nothing to show |
| Vehicle information | ON, locked | REQUIRED | Model, battery capacity and connector, so the app filters chargers your car can use |
| Odometer | ON | OPTIONAL | Distance travelled, for efficiency and cost per km. Turn it off and those figures disappear |
| Vehicle location | **OFF** | OPTIONAL | Where the car is. Not needed to find chargers — your phone does that |
| Remote charging controls | **OFF** | OPTIONAL | Lets Tropos start, stop or set a charge limit on the car |

Required rows render `cursor: not-allowed` and ignore taps. Footer: location and control are off by
default, the app works without them, and granting a permission is recorded with the date and the
version of the notice. Actions: "Continue to BYD to sign in" (primary), "Not now" (ghost).

The OEM's own login page is **not** designed — it is the provider's surface. Implement as a system
browser / OAuth session; return to My EV on success.

### 23. My EV — connected vehicle dashboard

Header: model + mono caps "G 4182 · 64 KWH · CCS2".

**State banners**, one at most, above the hero:
- *Stale* — amber: "DATA STALE", "The car last reported 3 h 40 m ago, probably asleep. The battery
  level below is from then — do not plan a trip on it.", action "Ask the car to report".
- *Lost* — red: "CONNECTION LOST", "Hyundai rejected our token on 11 Sep — usually a password change
  on the carmaker account. Charging still works; only the live readings stopped.", action "Reconnect".

**Hero** (`teal-900`): freshness dot + label (`LIVE` green / `DATA STALE · 3 H 40 M OLD` amber /
`CONNECTION LOST · 11 SEP` red) on the left, "VIA HYUNDAI BLUELINK" on the right. SOC at 48 px mono,
estimated range beneath, charging state and plugged state right-aligned. Battery bar is **lime when
live and grey when stale or lost**. Footer row: charge limit and "Updated {relative time}".

When the connection is lost, SOC, range and status render as "—" and "Unknown" rather than a
last-known number. This is a hard requirement, not a nicety.

Then a 3-up tile row (odometer km, kWh this month, EC$ this month), a row into Driver analytics, and
a list: Vehicle permissions ("{n} of 5"), Last charging session, Charge limit.

### 24. Driver analytics

Header "September". Two legend lines define the vocabulary: `MEASURED` = metered or read from the
car; `ESTIMATED` = derived, shown with its assumption.

Eight tiles, 2-up, each with the label, a MEASURED/ESTIMATED pill, the value at 21 px mono, and the
basis:

| Metric | Value | Tag | Basis |
|---|---|---|---|
| Energy | 142 | MEASURED | kWh metered at the charger and the home unit |
| Distance | 940 | MEASURED | km from the car odometer |
| Efficiency | 15.1 | ESTIMATED | kWh / 100 km — energy over distance, includes charging losses |
| Charging cost | 263.00 | MEASURED | EC$ paid, including VAT |
| Cost / km | 0.28 | ESTIMATED | EC$ — charging cost over odometer distance |
| Fuel not bought | 384.00 | ESTIMATED | EC$ — petrol at 8.1 l/100 km and 8.50 a litre |
| Sessions | 6 | MEASURED | completed charging sessions |
| Renewable share | 41% | ESTIMATED | only sites where Tropos meters the solar; home excluded |

Then "Energy by month" (six bars, Apr–Sep, September in `teal-600`, others `#9FBFBB`; **bars sized
in px against the plot area, never a percentage of a flex column**), and "Where the energy came
from" — public DC 88 kWh / 62 %, home 46 kWh / 32 %, workplace AC 8 kWh / 6 % — with the note that
renewable share only covers metered-solar sites and home charging is excluded.

Nothing estimated may be presented as measured. If a source is missing, the metric is withheld, not
guessed.

### 25. Vehicle permissions

Provenance card: connected via / connected on (04 Aug 2026) / last accessed. The same five scope
rows as the consent screen, here with ON/OFF state text and live toggles.

Footer distinguishes the two location permissions explicitly: "Phone location is a separate
permission, granted to the app by your phone and used only to find nearby chargers. Vehicle location
is this one — where the car is, read from the carmaker."

Destructive action "Disconnect this vehicle" with the consequence stated: telemetry stops
immediately and stored telemetry is deleted within 30 days; charging receipts are kept because they
are accounting records.

### 26. Privacy & data

Reached from Account. Intro: "What Tropos holds about you, who can see it, how long it is kept, and
how to stop it."

**CONNECTED SERVICES** — five cards, each with what is shared and why, a state pill, and a metadata
footer:

| Service | State | Shares |
|---|---|---|
| Hyundai Bluelink | CONNECTED | Battery, charging status, model, odometer. Location and remote control not requested. "SINCE 04 AUG 2026 · LAST READ 2 MIN AGO" |
| Smartcar | NOT USED | Aggregator for makes without a direct integration; nothing shared unless used |
| Payment processor | REQUIRED | Card goes straight to the processor; Tropos stores a token and last four digits, never the number |
| Map provider | REQUIRED | Tiles fetched as you pan; searches not sent with an account identifier |
| REAP Charge — network operator | PER SESSION | The operator of a charger you used receives the session it billed; not your other sessions, not your vehicle data |

**WHAT IS KEPT, AND FOR HOW LONG** — charging receipts 7 years (accounting, and the driver's
evidence in a dispute); vehicle telemetry 90 days; vehicle location **NOT HELD** (permission off);
support messages 24 months; sign-in and audit records 12 months.

**YOUR CONTROLS** — Vehicle permissions, Phone location, Consent history (7 entries), Marketing
messages (off), Devices & sign-ins, Download my data, Delete my account (in `red`).

Footer: download arrives within 30 days; deletion removes profile, vehicles and permissions while
receipts are retained for the statutory accounting period and then destroyed.

### 27. Devices & sign-ins

Three session cards: iPhone 14 Pro ("THIS DEVICE", `teal-600` border, active now), Chrome on macOS
(sign out), Firefox on Windows ("UNRECOGNISED", `red-border`, Bridgetown, sign out in `red`).

Below, an amber notice: "NEW SIGN-IN 11 SEP — A browser in Bridgetown signed in to your account. If
that was not you, sign out everywhere and change your password." Then "Sign out of all devices".

---

## Interactions & Behaviour

- **Start a charge**: Station connector "Start charging" or the centre tab → QR screen → "Start
  charging" → live session. The session begins at t = 0 and ticks every 900 ms. Entering the session
  from the Home "charging now" card resumes; entering cold seeds t = 19 so the demo shows a
  mid-session state.
- **Stop**: "Stop charging" clears the interval and goes to the completion/receipt screen.
- **Pause/resume** (interrupted scenario): ticking halts at t ≥ 5; "Retry connection" resumes it;
  "End session" completes with only the delivered energy billed.
- **Declined**: pressing "Start charging" while the card would be declined opens the declined sheet
  instead of starting. Paying from balance sets a flag and starts the session immediately.
- **Vehicle data stale / lost**: selecting either scenario lands on My EV. Stale keeps the last
  reading but labels its age and greys the battery bar; lost withholds the readings entirely and
  offers reconnect. Both also change the Garage connection line for that vehicle. "Ask the car to
  report" and "Reconnect" return to the healthy state.
- **Consent toggles**: optional scopes flip; required scopes are inert. The scope count ("3 of 5")
  propagates to My EV and Privacy & data.
- **Report a problem**: the six reasons are single-select; submitting swaps the form for the
  case-opened state.
- **Currency toggle** lives both in the prototype harness and on the Account screen; it changes
  display only.
- **Top-up** updates the balance in place and reveals a success panel.
- **Mark all read** empties the notification list and shows the empty state; the badge disappears.
- **Copy code** flips the button label to "Copied" for 1.6 s.
- **Vehicle select** swaps the active card treatment.
- Map pin selection calls into the host to open the Station screen.
- Hover states are light: card borders darken to `#C9C6BE`, rows tint to `surface-alt`. On touch,
  translate these to pressed states instead.

## State Management

Single screen-router plus session simulation. State in the prototype:

| Key | Type | Default | Notes |
|---|---|---|---|
| `screen` | enum | `welcome` | 25 values, see Screens |
| `currency` | `'XCD' \| 'USD'` | `XCD` | display only |
| `charging` | bool | false | drives the Home live card |
| `t` | int | 0 | tick counter, 900 ms |
| `soc` | number | 34 | derived from `t` while charging |
| `receipt` | object \| null | null | opens the receipt sheet |
| `scenario` | enum | `normal` | `normal \| offline \| declined \| fault \| interrupted \| stale \| lost` |
| `declined` | bool | false | declined sheet |
| `resumed` | bool | false | cleared on session start |
| `paidFromBalance` | bool | false | bypasses the decline |
| `balance` | number | 184.5 | XCD |
| `auto` | bool | true | auto top-up |
| `topupPick` | number | 100 | XCD |
| `topupDone` | bool | false | success panel |
| `unread` | int | 2 | badge + list |
| `copied` | bool | false | 1.6 s |
| `activeVehicle` | int | 0 | garage |
| `sched` | bool | true | off-peak schedule |
| `solar` | bool | false | future flag |
| `issueIx` | int | 0 | selected report reason |
| `issueSent` | bool | false | report submitted state |
| `perms` | object | `{info:true, odo:true, loc:false, ctrl:false}` | vehicle scopes; battery and info are implicitly required |

In production, replace the simulation with: OCPP/CPO session telemetry (power, energy, SOC, state)
over a live channel; wallet and card state from the payments service; notifications from push +
a fetched inbox; and site/connector availability from the network API with cached-last-known
handling for the offline case.

**Connected-vehicle data must not be read directly by screens.** Put a vehicle-data layer between
the providers (OEM APIs, Smartcar/Enode, Geotab/Samsara, charger-derived SOC over ISO 15118, manual
entry) and the UI. That layer normalises formats, records source and freshness per field, enforces
the user's granted scopes, applies retention, and exposes only authorised fields. Every value the UI
renders arrives with `{value, source, observedAt, state}` where state is one of live / stale /
unavailable — the three visual treatments in this design map onto that field, so a missing
`observedAt` must render as unavailable rather than as a number. OEM access tokens never reach the
client.

## Responsive Behaviour

Single-column, fluid. Only the device frame is fixed in the prototype. Sheets are full-width and
bottom-anchored. Respect safe-area insets in place of the prototype's hard-coded 62–74 px top and
88 px bottom allowances.

## Assets

- `assets/reap-wordmark.png` — REAP wordmark, used at 190 px wide on Account.
- `assets/reap-mark.png` — REAP monogram, used at 22–24 px on Welcome, Station, and the receipt
  sheet. Always on a light chip, never directly on `teal-900`.
- Fonts: Archivo and JetBrains Mono (Google Fonts). Swap to the codebase's bundled equivalents if it
  vendors fonts.
- Map tiles: Esri World Street Map in the prototype (no key). Replace with the licensed provider the
  app uses. Routing: OSRM public demo server — replace with a commercial routing provider.
- Site photography and connector icons are placeholders — real assets required.

## Feature labelling

The prototype marks scope with small mono caps chips (`label-chip-bg` / `amber-ink`): **POST-MVP** on
employer billing and plug & charge; **FUTURE** on solar surplus charging. Everything else is MVP.
Keep or drop these chips depending on whether the build targets the MVP cut.

---

## Charger Registry, Map, Filters & Directions

This section supersedes earlier references to a six-pin decorative map. The charger network is now
a real dataset of **22 sites** across Grenada, Carriacou & Petite Martinique, held in
`tropos-sites.js` and consumed by both the map component and the app logic.

### Networks

| id | Name | Colour | Deep (text) | Tint (pill bg) |
|---|---|---|---|---|
| `reap` | REAP Charge | `#174C4F` | `#0E3336` | `#E7EEEE` |
| `green` | Green Power | `#0E8F6E` | `#0A6E55` | `#E6F4F0` |
| `gog` | Government of Grenada | `#3D5A98` | `#2B4171` | `#EAEEF7` |

`#3D5A98` / `#2B4171` / `#EAEEF7` are new tokens (`gov`, `gov-ink`, `gov-tint`) — add them to the
palette in the Design Tokens section.

Counts in the prototype dataset: 10 REAP Charge (8 live, 2 planned), 5 Green Power, 7 Government of
Grenada (3 public, 4 fleet-only).

### Site schema

Each record in `window.TROPOS_SITES`:

```
id            string, stable slug
network       'reap' | 'green' | 'gog'
name          display name, e.g. "REAP Charge · Grand Anse"
address       street / landmark line
parish        Grenadian parish, or "Carriacou"
lat, lng      WGS84. All 22 have been reverse-geocoded against OpenStreetMap and resolve
              to a named street on land — do not round or "tidy" them
access        'public' | 'restricted'      // restricted = government fleet only
status        'live' | 'planned'
hours         human string, e.g. "24/7", "Mon–Fri 08:00 – 16:00"
price         XCD per kWh, or null when there is no public tariff (fleet sites)
idle          XCD per minute after 15 min grace, 0 for none
photo         short caps label for the site-photo placeholder
why           optional one-line siting rationale (REAP sites only) → "WHY HERE" card
accessNote    optional prose explaining an access restriction or partial public access
amenities     string[] → chips
connectors    [{ type, kw, mode: 'DC'|'AC', state, eta?, note?, since? }]
              state: 'available' | 'inuse' | 'faulted' | 'offline' | 'planned'
```

`derive()` in `tropos-sites.js` computes, per site: `avail`, `inuse`, `bad`, `maxKw`, `dc`,
`types`, `crow` (haversine from the driver), `km` (`crow × 1.42` road factor until a real route is
fetched), a rollup `state` (`available | busy | offline | planned`), and `pill` (the map label).
Replicate this derivation server-side or in a selector layer; screens must not recompute it.

**Access classification is a product rule, not decoration.** A `restricted` site is listed and
routable but cannot start a session: every connector button becomes "Fleet card", the status chip
reads `FLEET` (never a free-bay count, which would contradict the restriction), and a grey notice
card reads "Not open to private drivers" with the site's `accessNote`. Public GoG sites with
partial public access (e.g. 2 of 6 bays) show the `accessNote` in an `ACCESS` card instead.

### Map component (`tropos-map.js`)

A custom element wrapping Leaflet 1.9.4. It owns tiles, pins, popups, and routing; the app drives it
only through attributes.

| Attribute | Meaning |
|---|---|
| `ids` | comma-separated site ids to show; empty = all |
| `selected` | site id to enlarge, fly to, and open the popup for |
| `route` | site id to draw a driving route to |
| `lat` `lng` `zoom` | initial view (defaults 12.09 / −61.71 / 11) |

Callbacks the host defines on `window`: `__troposSelectSite(id)` (pin or popup "Details"),
`__troposHoverSite(id)` (pin tapped — updates the sheet), `__troposDirections(id)` (popup
"Directions"), `__troposRoute(id, {km, mins, source, steps})` (route resolved).

Behaviour to reproduce with the target platform's map SDK:

- **Tiles**: Esri World Street Map, `filter: saturate(0.32) contrast(0.95) brightness(1.05)`.
  Replace with the app's licensed basemap; keep the desaturation so pins stay dominant.
- **Initial view**: fit bounds over mainland sites only (`lat < 12.3`), padding `[100, 180]`,
  `maxZoom 12.4`, so the Carriacou sites don't zoom the island out. Fall back to all sites when the
  filter leaves only Carriacou.
- **Pins** are label pills, not teardrops: 24 px high (30 px selected), `border-radius: 9px`,
  6 px status dot + mono 11 px (12 px selected) label, `box-shadow 0 5px 14px rgba(20,21,26,.16)`
  (`0 8px 20px rgba(20,21,26,.3)` selected), anchored 6 px below the point.
  Label = `maxKw + 'kW'` `|` `IN USE` `|` `OFFLINE` `|` `SOON`.
  Fill: network colour when available; `deep` + pulsing dot when busy; white with a **dashed**
  network border when fleet-only or planned; white with `#E7C2BB` border and `#9A2D22` label when
  offline.
- **Driver position**: 7 px circle marker, `#174C4F` fill, 3 px white ring, tooltip "You are here".
- **Popup** (232 px): network dot + name caps + access chip; site name 15/1.25 600; address +
  parish + "N km away"; a rule, then `maxKw` / connector types and price / hours; a status line
  (green "N of M free", network-deep "All N in use", red "Offline — not accepting sessions", grey
  "Planned"); then two 34 px buttons — **Details** (`teal-600`, white) and **Directions** (white,
  `border-strong`). Popup chrome is restyled: `border-radius 14px`, `box-shadow 0 10px 34px
  rgba(20,21,26,.22)`.
- Selection flies to the pin (`duration 0.6`, min zoom 14) and opens the popup after 640 ms — but
  **not** on first mount, where the initial fit wins.

### Map screen

Replaces the earlier static map screen.

- **Search field** (48 px, white, `border`, radius 12, `0 4px 18px rgba(20,21,26,.1)`), top 62 px,
  16 px side margins. Placeholder "Charger, town or parish". Live-filters on
  `name + address + parish`, case-insensitive substring. A 32 px `#F1F0EB` clear button appears once
  non-empty. Typing clears the current selection so the map refits.
- **Filter chips**, horizontally scrollable row, 7 px gap, 8/12 px padding, radius 20,
  `font: 600 12.5px`, `transition: background .16s ease, color .16s ease`. Inactive
  white / `ink` / `border`; active `teal-900` / `#F6F5F2` / `teal-900`.
  Six chips: **REAP Charge**, **Green Power**, **Government** (mutually exclusive — tapping the
  active one clears it), then **Free now** (live && rollup available), **DC fast** (`dc`),
  **Public only** (`access === 'public'`) as independent toggles.
- **Right rail**, 44 px square buttons, bottom 302 px: **recentre** (clears selection → map refits)
  and **LIST/MAP** toggle (fills `teal-900` when the list is showing).
- **Selected-site sheet**, bottom 92 px, white, radius 16, `0 -4px 28px rgba(20,21,26,.14)`,
  `animation: tsheet .28s cubic-bezier(.2,.8,.2,1)` (`translateY(26px)` + fade in). Grab handle,
  network row, name 17/1.2 600, "address · N km", status chip, then a rule and a row of
  `maxKw`/types and price/unit with **Directions** (outline) and **Details** (`teal-600`) buttons.
  Defaults to the nearest site in the current filter.
- **List mode**: scrolling panel `top: 170px; bottom: 84px`, `canvas-harness` background, over the
  map (the map stays mounted). A mono caps result line — "N CHARGERS · N PUBLIC · N FLEET ONLY" —
  then one card per site, **sorted ascending by `km`**: network row, name + address, right-aligned
  distance + parish, then a rule with status dot + label, `maxKw`, and a 36 px **Directions** button
  (must `stopPropagation`; the card itself opens Details). Cards animate in with
  `tin .24s ease` (8 px rise + fade) and hover to `border-color: teal-600`.
- **Empty state**: when filters exclude everything — "No chargers match those filters", body copy,
  and a **Clear all filters** button.

### Directions screen (new)

Reached from a popup, the sheet, the list, or the Station screen. Full-bleed map with the route
drawn, a floating back button (top 62 px, left 16 px), and a bottom sheet capped at `56vh`.

- Route is fetched from **OSRM** (`router.project-osrm.org`, driving profile, `geometries=geojson`,
  `steps=true`) with a **4 s timeout**. Drawn as a white 8 px casing under a `teal-600` 4.5 px line,
  then `fitBounds` with `[60, 200]` padding. On timeout or error it falls back to a dashed
  straight line (`8 8`, `teal-600`, 75% opacity) and estimated figures. Swap OSRM for the app's
  routing provider; keep the timeout and the honest fallback.
- Sheet: network row reading "DIRECTIONS · <NETWORK>", site name 19/1.2 600, address + parish, then
  three equal `canvas`/`border` tiles — **min drive**, **km by road**, **% on arrival**
  (`soc − km / 3.9`, floored at 0).
- Below the tiles, a mono caps provenance line, consistent with the session screens:
  `MEASURED · ROAD ROUTE FROM OPENSTREETMAP` when OSRM answered,
  `ESTIMATED · STRAIGHT LINE × 1.42 AT 34 KM/H` on fallback, `CALCULATING ROUTE…` while pending.
  Arrival charge is always an estimate and the footnote says so.
- **ROUTE** step list, one row per manoeuvre (13.5 px text, mono 11.5 px distance, `rule` divider).
  Step copy is built from the OSRM manoeuvre and must stay grammatical:
  depart → "Start out on <road>" (no modifier prefix); arrive → "Arrive at destination";
  roundabout/rotary → "Take the roundabout onto <road>"; no modifier → "Continue on <road>";
  **no road name** → "<Modifier> at the junction" (never a dangling "Left onto");
  `Straight` → "Continue straight onto <road>". Steps under 40 m are dropped except depart/arrive.
  Show at most 7 manoeuvres, then a "Continue for N more turns" row carrying the summed remaining
  distance, and **always** the arrival row last.
- Actions: **Open in Maps** (`teal-600`, 50 px, anchor to
  `google.com/maps/dir/?api=1&origin=…&destination=…&travelmode=driving` — swap for a platform
  handoff, `maps://` on iOS) and **Charger details** (outline, 48 px).

### Station screen — now data-driven

Every value comes from the selected site; nothing is hard-coded. Additions to the earlier spec:

- Header: network dot + name caps + access chip, then site name 23/1.15 600 `−.018em`, address and
  "<parish>, Grenada", with the rollup status chip on the right.
- Primary row: **Directions** (`teal-600`, filled, `white-space: nowrap`) + a 56 px favourite toggle
  (`☆` → `★`, fills `teal-900` with a `lime` star when set).
- Then, conditionally: the fleet-only notice, the `ACCESS` card, and the `WHY HERE` card.
- Stat grid: price / unit, `maxKw` + types, hours (14 px, wraps), idle fee ("None" + "No idle fee"
  when zero).
- `CONNECTORS · N` repeats over the site's connectors. Faulted connectors keep the rotated square
  dot and the `note`; `inuse` shows `IN USE · <ETA>`; `offline` reads `NOT REPORTING`; only
  `available` on an unrestricted, live site gets a "Start charging" button.
- Amenities chips and the support card (operator name, hours, network-specific phone) are per site.

### New state

| Key | Type | Default | Notes |
|---|---|---|---|
| `selectedId` | string | `reap-grand-anse` | drives map, sheet, Station, Directions |
| `query` | string | `''` | search text |
| `netFilter` | `'all'|'reap'|'green'|'gog'` | `all` | |
| `onlyAvail` | bool | false | "Free now" |
| `dcOnly` | bool | false | "DC fast" |
| `publicOnly` | bool | false | "Public only" |
| `mapMode` | `'map'|'list'` | `map` | |
| `routeId` | string | `''` | site the route is drawn to |
| `route` | object | null | null | `{km, mins, source, steps}` from the routing provider |
| `favs` | object | `{}` | `id → bool`; persist per account in production |

`directions` is a new screen id; its back parent is `map`, and it keeps the bottom nav with the Map
tab active. Two prototype-only tweaks seed the filter (`startNetwork`) and view (`startMapMode`).

### Production notes

- The 22 records are **prototype data**. REAP placements are proposals with a stated rationale;
  Green Power and Government of Grenada entries are plausible placements, not a verified registry.
  Replace with the real site list and live availability before any release.
- Availability, connector state, and pricing must come from the network API (OCPP/OCPI) with
  cached-last-known handling for the offline scenario — the same stale/lost treatment used for
  vehicle data. A site whose availability is unknown must not render as available.
- Distance is only honest once a route is fetched; the `× 1.42` crow-flies factor is a placeholder
  for list sorting and must be labelled as an estimate wherever it is shown as a number.

## Files

| File | Contents |
|---|---|
| `Tropos Driver.dc.html` | The full prototype — all screens, overlays, scenarios, and state logic |
| `tropos-sites.js` | The 22-site charger registry (REAP Charge, Green Power, Government of Grenada) + derivation helpers |
| `tropos-map.js` | Leaflet map component: pins, popups, filtering by id, and OSRM routing |
| `ios-frame.jsx` | Device bezel, status bar, home indicator (prototype chrome only — do not port) |
| `support.js` | Prototype template runtime (do not port) |
| `Tropos Operations.dc.html` | Companion prototype — the eight operations roles (Ministry, Operator, Support, Site Owner, Tropos Admin, etc.) |
| `Tropos Foundations.dc.html` | Companion spec — V1.5 audit, 16-entity data model with retention and classification, Grenada country config, Caribbean addressing, per-screen backend contracts, navigation flow map, permission matrix, change log. **Read this first.** |
| `assets/` | REAP wordmark, monogram and logo |

Open `Tropos Driver.dc.html` in a browser to click through. The scenario switcher and screen jump
links sit above the phone; they are prototype scaffolding, not part of the app.
