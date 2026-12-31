# Stage 5: the screens, seen as nine kinds of person

**30 December 2026.** An AI went through the running products as nine kinds of person, looked at the pictures of the screens, and corrected what stood in the
way. This is an AI-assisted review. It is not a test with real users, not the judgement of a designer and not an accessibility audit by a person. All data
was synthetic.

## What was looked at

| As | Where |
|---|---|
| Owner of a solar facility | Energy: portfolio, overview, performance, maintenance, reports |
| REAP energy manager | Energy: portfolio, a facility and its forms, equipment, data, all work, gateways |
| REAP technician | Field: visits, sending |
| External service company | Energy: field work, a facility seen by a technician |
| Supervisor | Energy: field work |
| Fleet operator, charging operator | Operations: overview, vehicles, costs; chargers, revenue, disputes |
| Driver of an electric car | Driver: home, map, history, account, wallet, garage |
| Government analyst | Transition: dashboard, monthly analytics, comparison of countries, NDC tracker |
| Platform administrator | Operations: organisations, portfolio, Experience Centre |

| Condition | How |
|---|---|
| 320, 375, 390, 768, 1024 and 1440 px | The sweep of all products in Chromium (`qa-sweep.spec.ts`), no finding on any screen. Pictures of the screens above were looked at, at 390 and 1440 px, and a part of them at 320 and 768 px. 320 px is also what a window of 1,280 px shows at a zoom of 400 % |
| Firefox and WebKit | The cross-browser job of the automatic checks, on every pull request |
| Long names, high amounts | A name of 85 characters and prices that give six figures a month, at 320 and 768 px |
| The service is away, or slow | 18 screens with every answer refused, and again with every answer nine seconds late: each says what is missing and offers to try again, or shows that it is loading. None shows a figure in place of a missing one |
| Reduced motion, keyboard, focus | The existing tests (`keyboard.spec.ts`, `c91-keyboard-journeys.spec.ts`, `c11c-quiet-pages.spec.ts`) |

**Physical devices: none.** Phones and tablets were a browser with a small window. A real telephone, a real screen reader and a person who depends on one have
not been part of any test ([104](../104-mobile-readiness.md), OA-35).

## What was corrected

| Product | What a person saw | Now |
|---|---|---|
| Energy | On a phone the list of equipment was cut off at the side, with the state and the buttons outside the picture | A block for each piece of equipment; to a screen reader it is still a table |
| Energy | "cloud_api_partner or local_modbus_proprietary · vendor access: to verify" | "Possible connection: the manufacturer's cloud service (needs their approval) or a gateway at the site (Modbus)" |
| Energy | The simulator stood before the import that people use every month | The import is first; the simulator says that it is for demonstrations |
| Energy | The reference yield was "Unchanged", so nobody could see what they were changing | The value, from the API (`refYieldPerDay`) |
| Energy | The steps of the setup spoke of "1 owner user(s)", "3360 interval(s)" and "2023-08-02" | "1 owner", "3,360 readings", "2 Aug 2023" |
| Energy, Transition | "SIMULATED" was purple, amber or teal, depending on the page | One word has one colour in every product, that of the design system |
| Energy | "1175.4 kWh"; "99.8%" beside "99 %" | "1,175.4 kWh"; one way to write a percentage |
| Energy | Field work and gateways gave the bare error of the server while the service was away | The same sentence as everywhere |
| Transition | "41.6 % to go" for a share that is 41.6 percentage points from its target; "2000 vehicles"; "in_progress"; dates as 2011-01-01 | Percentage points, grouped digits, words, days as people write them |
| Transition | On a phone seven columns in the width of the screen made each row as tall as the screen | The table keeps its width and scrolls |
| Operations | "Type 2 inuse", organisations of the kind "cpo", "every tenant", refunds without a currency | "in use", "charging operator", "every organisation", "EC$ 0.00" |
| Field | "These were not applied" above an empty list; one link in the blue of the browser | Said only when there is something; the colour of the product |

`tests/e2e/s5-end-user-review.spec.ts` keeps the corrections that a unit test cannot see. No reference picture was changed.

## Looked at and left

* Wide tables of Operations scroll sideways on a phone. The first column says what the row is, and the area can be reached and moved with the keyboard.
* A share can be 91.6 % in a tile and 92 % in a sentence. Both are the same figure; the sentence rounds.
* The five to seven sections at the top scroll sideways on a phone. The open one is always in view.

## Stage 6A: the way of the first customer (31 December 2026)

Another AI-assisted walk, along one line: a facility owner, an energy manager, a technician, a supervisor and somebody who decides about the service follow one low week from the first page to the recovery. The
data were those of the [simulated pilot](../pilot/simulation-outcome.md), with files instead of a connection, which is what the first customer will have. Every step was opened in the real Tropos Energy and Tropos Field.

| Step | Presses, from the first page | What stood in the way | Now |
|---|---|---|---|
| Is it operating normally? | 0 | **"Nothing needs attention" and "No action needed" in a week that gave 65 %**, because the last 30 days gave 91 % | The first page names the week, its days and its figure, and leads to the output check |
| What is missing? | 1 | "0 open alarms" where a file never brings one | It says that files bring no alarms |
| What is it worth? | 0 | The report did not say whether the tariff had been compared with a bill | Said in the summary and beside the rates |
| Order an investigation | 2, and a form of three fields | – | – |
| Plan the visit | 2, and a form of six fields | "When" did not say on whose clock | "On the clock of this computer" |
| Work on site | Accept, start, record, submit | **On a telephone, three screens of explanation stood above "Start" and "Submit"** | Once the visit has begun, the steps and forms come first |
| Read a report | 4: facility, *Reports*, the reference, the document | **On a telephone it opened as wide as a desk**; no summary; times in UTC; "send somebody" after a finished repair | [Renderer 3.2](../53-energy-data.md#4--reports) |
| Which report is it? | – | On a telephone three rows said "Performance" and the month was off the screen | The period stands beside the reference |
| Read the correction | 3, and the document | The document itself did not say what it replaces; "Superseded on 2026-10-06" | It does; "6 Oct 2026" |
| Has it recovered? | 2 | – (the answer names its days, and that the work need not be the cause) | – |

**Widths:** 320, 375, 390, 768, 1024, 1440 and 1920 px, in `tests/e2e/s6-first-customer.spec.ts` for the overview and the four kinds of report; pictures were looked at, at 390 and 1440 px. **Chromium only:** Firefox and WebKit are not installed where this was done, and run in the
cross-browser job of the automatic checks. No telephone, no screen reader and no customer took part.

**Looked at and left:**

* "Service delegation" is a word of the software. The [first steps](../pilot/first-steps.md) explain it; a customer should be asked whether they understand it before it is renamed in every product.
* Ten sections for one facility are many for an owner. On a telephone they are one list.
* Nobody can record "looked at, and nobody is sent" beside a finding. That would be a new function; the pilot shows whether it is needed.
* Commissioning and diagnostic summaries still give their times in UTC.
