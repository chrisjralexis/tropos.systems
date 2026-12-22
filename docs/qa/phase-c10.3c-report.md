# C.10.3C · Operations, Driver, regional Transition and platform quality: report

22 December 2026. Synthetic data only: no real customer, government, equipment, payment or external AI. This page grows with
each pull request of the milestone. The scorecard and the totals come with the last one.

## 0. Where it started

| | |
|---|---|
| `main` | `b1a6171` (#51), 10 of 10 checks passed |
| Release candidate | `v1.0.0-rc.2` on `609fed3`, tagged by the owner on 22 December 2026. No image, no deployment |
| Open pull requests | None |
| Design System 2.0, every React file | Energy 57 %, Operations 18 %, Transition 0 %, Driver 7 %, together 28 %. Priority screens 71 % |

## 1. Operations: only what Tropos Core supplied

### 1.1 Invented values on live screens (B46, closed)

A live screen used to start from the design prototype and replace what Tropos Core supplied. A value nobody replaced looked
real. Known leaks were fixed one at a time (C.10.1); the cause stayed. Now every value of the prototype is listed as a sample or
as a state of the screen, and a live screen starts without the samples
([samples.ts](../../apps/operations/src/model/samples.ts)). A test renders every live screen of all eight roles for an empty, a
failed and a sparse answer with every sample marked, and fails when a mark appears.

| ID | Found on live screens | Now |
|---|---|---|
| C103C-01 | An organisation without vehicles saw one: "EV-003 · eVito", 57.2 kW, ready at 05:52, with a reason for its plan | "No vehicle is registered" |
| C103C-02 | Every charger's dialog: "OCPP 1.6J · firmware 4.2.11", meter "18 442 kWh" | The protocol Tropos Core reports; no meter figure |
| C103C-03 | Vehicles without a battery reading: "-1%" | "—" |
| C103C-04 | Every energy site: "200 kWh BESS" | Removed |

### 1.2 Figures and statements that were wrong

| ID | Before | Now |
|---|---|---|
| C103C-05 | The EC$/USD button divided live amounts by 2.7 and kept labels from the record ("EC$" beside a dollar amount). The tariff form asked for a price "in USD" that is stored in the site's currency | Amounts in the currency they were recorded in. No conversion: Tropos holds no approved rate |
| C103C-06 | A fleet cost in two currencies: "EC$ 0" | "—", with the reason |
| C103C-07 | Depot page: energy and cost of the whole fleet on one depot (1,124 kWh for a depot whose vehicles used 451). Only the first depot could be opened | The depot's own vehicles; every depot can be opened |
| C103C-08 | Energy flow: "today" was everything since the previous midnight (921 kWh); "hour ending … UTC" was the start of the hour in local time; an unmetered load was "0 kW" | The last 24 hours (820 kWh), the hour by its start and end in site time, "—" |
| C103C-09 | A command without an answer showed "ACCEPTED" as done. A refusal always said "connector reports Faulted" | "Outcome unknown", "may or may not have reached"; the reason Tropos Core gave |
| C103C-10 | Remote start and stop were offered, never sent, and "rejected by the charger" | Not offered. A session is started and stopped in Tropos Driver |
| C103C-11 | Disputes: "BREACH" and "ON TRACK" of a response time nobody set; "oldest first" listed the newest first; the whole payment "in dispute" | Open, or open over 24 h; oldest undecided on top; the disputed amount |
| C103C-12 | Departure times and the schedule's hours assumed Grenada's clock | The organisation's time zone |
| C103C-13 | A site without chargers was "OFFLINE" | "NO CHARGERS" |
| C103C-14 | Report periods ended on the day after today | The last day included |

### 1.3 Workflows

- **Support replies reach the driver (C103C-15).** A "standard reply" stored the button's label ("[Standard reply] How idle fees
  work"). Nothing told the driver, and the screen said "sent". The operator now writes the reply, or starts from a sentence. The
  driver gets that text as a notification in Tropos Driver. The panel says that Tropos sends nothing to WhatsApp or by
  telephone. A refused reply keeps the text and notifies nobody.
- **Attention list:** can be opened in full. It used to say "and 2 more, not shown here".
- **Tiles that can never hold a value** are gone from the portfolio, the fleet overview and disputes. Where a ministry or a site
  owner would expect the figure, "—" and the reason stay.
- **A function that is switched off** says so in every application. It used to say "temporarily unavailable, try again".
- **Descriptions** of nine screens promised what live data does not have, for example "per-customer rates".
- **On a phone:** the header is a third shorter, the chosen screen is in view in the menu, energy bars have their own line, charger
  names are on one line.

![Charger dialog, before and after](../screenshots/c103c/operations-charger-dialog-before-after.png)
![Vehicles on a phone, before and after](../screenshots/c103c/operations-phone-vehicles-before-after.png)

### 1.4 What was checked

- 92 unit tests of Operations (24 render whole live screens), 2 new Core API tests, 11 new browser journeys.
- Slow, failed, empty and incomplete answers. Organisations stay separate: a reply by another operator is refused and notifies nobody.
- Every Operations screen at 320, 390, 430, 768, 1024, 1440 and 1920 px: 259 screen visits, 0 findings (errors, failed requests,
  overflow, cut-off content, text below 11 px, serious accessibility rules).
- The API contract, the database and permissions are unchanged. One behaviour is new: a reply creates a notification.

### 1.5 Left open

- **B57** Amounts of support cases carry no currency in the API. They are shown in the currency of the organisation's other records,
  which is right unless one operator charges in two.
- **B47** Charts read the latest 500 sessions. They say so when days are missing.
- The prototype itself (`?mode=demo`) is unchanged and labelled.

## 2. Driver: the driver's own records

The design demo and the live build share screens. Several live screens still showed the demo's values, or controls that did
nothing. All were reproduced on the previous build before they were changed.

### 2.1 What was wrong

| ID | Before (signed-in driver, live build) | Now |
|---|---|---|
| C103C-16 | "Report a problem" was about a session that never happened: "12 Sep 2026, 14:06 · TX-90412 · 27.3 kWh · 50.51 EC$" | About a session of the driver's own, a station, or neither. The driver chooses |
| C103C-17 | **A top-up that went through was shown as failed when the balance could not be reloaded. The next tap paid again** (EC$ 100 asked, EC$ 200 credited). The same pattern applied to reports, vehicles, consents and preferences | A finished action is shown as finished. The reload is repeated in the background |
| C103C-18 | Home charging: "Charge now instead", inside a design preview, started a real session at the last selected station | The preview is not in the live build |
| C103C-19 | My EV: "142 kWh" this month and a last session of "9 Sep · 38.4 kWh" for every driver | This vehicle's month and last session |
| C103C-20 | Vehicle permissions: "Connected on 04 Aug 2026", switches that saved nothing, a "Disconnect" button that disconnected nothing | The consent as it is recorded. Stopping asks first, then withdraws the consent and erases the readings |
| C103C-21 | The operator's decision "appears here", but no screen showed it | "Your reports": state, decision, reason and messages |
| C103C-22 | Stations: invented telephone numbers (+1 473 000 …), a placeholder for a photo, "Notify me" without a function, "after 15m" as the grace period of every tariff | Removed, or from the published tariff. "Report a problem with this station" |
| C103C-23 | Arrival charge in Directions came from the demo car's battery | From the level and range this car reported, or "—" |
| C103C-24 | Data that failed to load read as "No charging sessions yet", "No notifications yet" or a balance of 0.00 | "Could not be loaded", or "—" |
| C103C-25 | History: three filter chips changed colour and nothing else | Period and vehicle filter the list |
| C103C-26 | Home: "0 FREE" in green for a station that was offline; the closest station changed with the filters of the map | One wording for availability on every screen; the closest public station in service |
| C103C-27 | Refer & earn: 75.00 credit, a code and friends' names under a "sample" banner | "Tropos has no referral credit or loyalty points yet" |
| C103C-28 | Privacy: rows with an arrow that opened nothing ("Delete my account", "Phone location") | Only controls that work; erasure and download stay at the top |

### 2.2 Easier to read and to use on a phone

- **Text:** nothing below 11 px (63 styles were 8 to 10.5 px). The web applications have had this floor since C.10.1.
- **Touch:** every control is at least 44 px. Filter chips were about 32 px, switches 30 px, "Directions" 36 px.
- **Tab bar:** the text behind it no longer shows through, and "Charge" no longer touches the edge of the screen.
- **Map on a phone:** the button that leads back to the list was hidden behind the station card. It now sits above it.
- **Chart of the year:** bars without a label stood lower than their neighbours, so November looked taller than it was.
- **Money** is written one way: "EC$ 1.85/kWh". On a 320 px phone an amount no longer breaks over two lines ("482.4 / 4").
- **Wallet:** top-ups, charges and refunds are listed, from data the application already received.

![Report a problem, before and after](../screenshots/c103c/driver-report-before-after.png)
![Station list and history, before and after](../screenshots/c103c/driver-list-history-before-after.png)
![Home, My EV, permissions and reports, after](../screenshots/c103c/driver-own-records-after.png)

### 2.3 What was checked

- 104 unit tests (25 new) and 56 browser journeys of Driver (13 new). The first new journey opens every screen and fails on any of the demo's
  values.
- The every-screen sweep now also measures touch targets and small text in Driver, and opens six more screens: 0 findings.
- The web build and both native builds compile in CI. The start-up instructions for Windows were compared with the code and the
  Windows check: they are correct.
- `docs.expo.dev` is blocked from this environment. As agreed for #40, the installed Expo 57 packages were the reference. The change is
  layout, text and state only: no Expo or native function is new.

### 2.4 Left open

- **A21** Real phones. Nothing here was tried on one.
- Station photos and an operator's support telephone number do not exist in Tropos Core. They need real content, not code.
- Directions, battery level and payments stay simulated or unavailable, and say so.
