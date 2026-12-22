# C.10.3C · Operations, Driver, regional Transition and platform quality: report

22 December 2026. Synthetic data only: no real customer, government, equipment, payment or external AI. The milestone came in four
pull requests ([§6](#6-pull-requests-commits-and-checks)). **Developer-verified: nobody else has validated any of it.**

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

## 3. Transition: four countries, side by side

Grenada stays the country Transition opens with. Barbados, Saint Lucia and Jamaica are new, each with its own agencies, people,
datasets and declared targets. **Every figure is invented.** Naming a country does not mean that its government or any institution
has adopted or endorsed Tropos, or supplied data; every page and the sign-in page say so.

### 3.1 The four dashboards

One screen for every country, driven by the same data model. Only the list of demonstration accounts and the country that opens first name one.

| 2025, synthetic | Grenada | Barbados | Saint Lucia | Jamaica |
|---|---|---|---|---|
| Renewable share of generation | 8.4 % | 20.8 % | 5.5 % | 18.1 % |
| Renewable share of installed capacity | 21.6 % | 33.1 % (example of verified data) | 19.3 % | 26.8 % |
| CO₂ per unit of electricity | 581 kg/MWh | 480 kg/MWh | 585 kg/MWh | **—** no emission factor for heavy fuel oil |
| Electric vehicles | 266 | 2,850 | **—** submitted, not published | 1,440 |

The countries differ on purpose, so that a comparison shows what is not known as clearly as what is. Barbados and Saint Lucia
each hold a submission that awaits review; it must never appear, and tests look for it.

A dashboard now reads from the general to the particular: one sentence, four headline figures, generation by technology and the trend,
efficiency and emissions, progress towards the country's own declared targets, projects, and what is published. Methods,
approvals and uncertainty are one step below each figure.

![Grenada](../screenshots/c103c/transition-grenada.png)
![Barbados](../screenshots/c103c/transition-barbados.png)
![Saint Lucia](../screenshots/c103c/transition-saint-lucia.png)
![Jamaica](../screenshots/c103c/transition-jamaica.png)

### 3.2 The comparison

- **Choose** two, three or four countries, a period, any of ten indicators, and the country to measure differences from. Each period says how
  many of the chosen countries published data for it. The address keeps the choice.
- **Read** charts or one table. One fixed order and one fixed colour for each country, always with its name. No ranking, no average.
- **Judge** which indicators can be compared, and why not. Differences appear only where they can. Shares differ in percentage points.
- **Check** what each country published, when, in which version, and what was verified. A link leads to a country's dashboard if the
  account may open it.

| Indicators | Kind |
|---|---|
| Renewable share of generation; renewable share of installed capacity | Share, % |
| CO₂ per unit of electricity; fuel used per MWh from diesel | Ratio (emissions intensity, efficiency) |
| Renewable electricity generated; electricity supplied (MWh); renewable installed capacity (MW AC); battery storage (MW); power-sector CO₂ (t); electric vehicles | Amount: follows the size of the country, and the page says so |

![The four countries side by side](../screenshots/c103c/transition-comparison-four.png)
![Before and after](../screenshots/c103c/transition-comparison-before-after.png)
![Tablet and phone](../screenshots/c103c/transition-comparison-tablet-phone.png)

**Left out on purpose.** Climate targets are not placed side by side: each has its own baseline, scope and year, and a country's consent to
regional sharing covers generation, capacity and vehicles, not targets or projects. Nothing is given per person or per unit of GDP: Tropos
holds no such data. Measured consumption is not available either; "electricity supplied" is what went into the grid, and says so. There
is no map: no part of the ecosystem has one that could be reused for countries.

### 3.3 Who sees what

Nothing was opened for the comparison. It reads generation, capacity and vehicle data that a country published **and** opted in to share.

| Attempt | Answer |
|---|---|
| Barbados's revised generation and Saint Lucia's vehicle file, both awaiting review | Never in the comparison, for anybody |
| A country that did not opt in, asked for by name | Named as not shared, without a figure |
| Barbados opts out | It leaves the comparison at once, for its own members as well |
| A viewer, or a publisher of Grenada, changes Barbados's sharing | Refused |
| A regional analyst opens a country's dashboard | Refused; the page offers no link |
| A member of one country opens another country's dashboard or targets | "Not found" |
| The person with four countries submits, reviews, approves or publishes | Refused: a viewer in each of the four |
| Energy, Operations or Driver accounts | Refused |

Each view of a comparison is recorded in the audit log with the countries asked for. In each new country the person who submits a dataset is not the
person who reviews or publishes it.

### 3.4 What was wrong

| ID | Before | Now |
|---|---|---|
| C103C-29 | A malformed period, country or identifier in the address gave an internal error (500), in 37 places, and an entry in the error log | Refused as a bad request (400) |
| C103C-30 | The comparison: a free-text period, every country in one table, "GD-MAIN" as a boundary, one line for every rule | Choices, charts and a table, names instead of codes |
| C103C-31 | "132,917.3 t CO₂" from an estimate; "15.3 of 71.1" without a unit | 132,917 t; "15.3 of 71.1 MW AC installed" |
| C103C-32 | An unavailable CO₂ figure with "COMPLETE" next to it, and a summary that left it out without a word (shown by Jamaica) | No such label; "power-sector CO₂ is not available" |
| C103C-33 | "hfo generation reported without fuel data or a factor: …" | "Heavy fuel oil is burned for electricity, but …" |
| C103C-34 | On a phone, the sections took four lines above every page | One line, with the open section in view |

### 3.5 What was checked

- 24 new unit and API tests (9 shared rules, 10 Core API, 5 of the application) and 12 new browser journeys. Core API suite: 1,206 pass.
  Browser suite: 294 journeys pass, together with the Transition journeys changed for the new screens.
- Three existing tests changed on purpose: two used Saint Lucia or "every country" as an empty case, one expected three headline figures.
- The dashboards and the comparison at 320, 390, 430, 768, 1024, 1440 and 1920 px: 133 screen visits, 0 findings.
- The picture of the sign-in page used in the automatic comparison was replaced: the page has new accounts and says that no
  institution has adopted Tropos. Old and new were looked at side by side. The other three references are unchanged.
- Colours: every pair of the four was checked for colour blindness and contrast.
- No migration, no new dependency (two packages of this repository are now used by Transition), no version change.
- **Speed:** the comparison of four countries answers in 20 ms (median of 40, in-memory database; the old view of two countries took 13 ms).
  The application is 10 kB larger to download as JavaScript and 6 kB as styles (compressed), because it now carries the design system.

### 3.6 Left open

- CO₂ needs a registered factor for heavy fuel oil, chosen by an institution. Tropos does not choose one.
- The methods are drafts. No institution has approved them, and nobody outside the project has reviewed the comparison.
- The demonstration uses the names of real countries, as the brief asks. Before showing it in public the owner may prefer fictional
  names; that is a change of the fixtures only.

## 4. Across the ecosystem: small corrections

| ID | Before | Now |
|---|---|---|
| C103C-35 | Transition, monthly analytics: a start or end that was not understood was ignored, and the answer covered another range | Only published periods can be chosen; the API refuses anything else (400). A country with annual data only says so and offers the years |
| C103C-36 | Edge, while a gateway is out of contact: "Readings are kept on the gateway and sent when it returns." In the Experience Centre: "data loss always reported", "everything arrives once" | The storage of a gateway is limited. In a long outage the oldest readings are lost, and a storage failure can lose more. The gateway reports the losses it could count |
| C103C-37 | The screenshot gallery asked for three reports that no longer exist (B48) | It uses the published samples of the same documents |
| C103C-38 | Experience Centre: 1.0.0-rc.2 "once REAP approves its tag" | "Tagged", and a first entry for what came after it |

The Edge agent itself did not change. Its queue is bounded and evicts the oldest unsent readings first, and records period and count. Two
losses cannot be counted: a restart while the disk is still full, and part of a damaged queue. That is why the text no longer says "always".

## 5. Design system, speed and accessibility

**Design System 2.0** (`scripts/ds-adoption.mjs`, every React file). No repository-wide migration was attempted.

| | Before (`b1a6171`) | After |
|---|---|---|
| Energy | 57 % | 57 % |
| Operations | 18 % | 18 % |
| Transition | 0 % | 34 % |
| Driver | 7 % | 12 % |
| Together | 28 % | 30 % |

**Speed.** No answer became noticeably slower, and nothing was made faster on purpose. The four-country comparison answers in 20 ms (the old
one with two countries: 13 ms). Size of the program code to download, compressed, before and after:

| | Operations | Energy | Transition | Field | Driver (web) |
|---|---|---|---|---|---|
| Before | 184 kB | 134 kB | 97 kB | 79 kB | 554 kB |
| After | 188 kB | 135 kB | 107 kB | 79 kB | 560 kB |

**Accessibility.** The changed screens have no serious automated finding, work with a keyboard, and keep text at 11 px or more; Driver's controls
are 44 px or more. **This is not a statement of conformance:** automated rules find a part of the problems, and nobody has used these
screens with a screen reader (A20).

## 6. Pull requests, commits and checks

| Part | Pull request | Commit on `main` | CI run of the candidate | CI run of `main` afterwards |
|---|---|---|---|---|
| Test browser (B42) | #52 | `579a25c` | run 51076099234 | run 51081150191 |
| 1 Operations | #53 (`7813a34`) | `a56f67d` | run 51081809561 | run 51085873478 |
| 2 Driver | #54 (`c1362cb`) | `4801afe` | run 51086638677 | run 51091583421 |
| 3 Transition | #55 (`b65fc4f`) | `00e226c` | run 51096591181 | run 51102031116 |
| 4 Small corrections | the pull request with this page | | | |

Every candidate had all eight required checks and the Android and iOS compilations green on its exact commit, was up to date with
`main`, and was the only open pull request. No protection was bypassed. The runs on `main` passed up to #54; those after #55 and after
this page are in the [status page](../00-current-status.md) or on GitHub. After #52 the Android compilation on `main` failed once because
Gradle's plugin server did not answer; the same content compiled before and after, and the job passed when it was repeated.

**B42, counted again:** seven cross-browser jobs have run with the newer Playwright, 44 journeys each. No first page in Firefox hung. The
old version hung in 9 of 200 jobs. The entry stays open until 50 jobs are counted.

## 7. Scorecard

For the workflows of this milestone. The scale is that of [C.10.3A](phase-c10.3a-report.md#5-scorecard): 5 = usable, with a material defect ·
7 = good, with known limits · 8 = good, and tested when things go wrong · 9 = confirmed by somebody else in real use · 10 = proven in
production. **Nothing here can score above 8**, because no independent person and no real use has confirmed it.

| Criterion | Before | After | Evidence | What still limits it |
|---|---|---|---|---|
| Functional correctness | 5 | 8 | 38 findings, seen on the previous build or with the data of the new countries, corrected and checked | Synthetic data only |
| UI/UX | 6 | 7 | Reports with answers, filters that filter, a comparison that can be chosen | No test with drivers, operators or officials |
| Visual quality | 6 | 7 | Transition on the design system; phone screens of Driver and Operations | 30 % of the React code uses the design system |
| Data integrity | 4 | 8 | Invented values removed and hunted by tests on every live screen; unknown is never zero | Charts read the latest 500 sessions (B47) |
| Engineering credibility | 5 | 7 | Units, definitions, methods and gaps are stated; capacity and energy kept apart | No engineer has reviewed it (OA-C10-01) |
| Institutional credibility | 5 | 6 | Sharing by consent, comparability per indicator, no ranking, drafts never shown | Methods are drafts; no institution has seen it |
| Performance | 8 | 8 | §5 | Not measured on a slow connection or a large database |
| Accessibility | 7 | 7 | Every changed screen at seven widths; touch targets measured | No screen reader (A20) |
| Security | 8 | 8 | Negative tests for every new way to ask; no right was widened | No independent penetration test (OA-21) |
| Operational resilience | 5 | 7 | A finished payment is never shown as failed; "outcome unknown" is its own answer | No real phone, charger or gateway (A21) |
| Maintainability | 6 | 7 | Samples apart from live state; one place for the rules of a comparison; data screens that know no country by name | Large files in Operations and Core |
| Commercial usability | 5 | 6 | Four applications can be shown without a figure that has to be explained away | No customer, no payment, no deployment |

The figures in the status page are not raised by this: the milestone corrected and deepened what existed.

## 8. Limits, and what I recommend next

1. **People, not code.** The next gain comes from somebody else: a session with two drivers and an operator, a screen reader (A20), a real phone
   (A21), and an engineer's reading of the statements (OA-C10-01).
2. **B47, one to two days:** let Operations read the whole period, so that its charts and totals need no footnote. It is the largest
   remaining limit of data integrity in this scope, it is bounded, and it needs no decision. **This is my recommendation for the next refinement.**
3. **B58:** a fuel factor other than diesel. An institution has to choose it.
4. **B57:** the currency of support cases, if an operator ever charges in two.
5. Before a public demonstration, the owner may prefer fictional country names (§3.6).

Nothing further was started.
