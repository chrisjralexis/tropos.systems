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
