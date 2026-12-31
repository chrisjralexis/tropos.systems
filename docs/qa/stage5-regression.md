# Stage 5: regression of all products

**30 December 2026.** Two testers, both an AI in the role of somebody who did not write the software, tested the version `3b3157c` against expectations
that they wrote down before they opened the source or the existing tests. This is an AI-assisted review. It is not the assurance of a person from outside,
and it approves nothing. All data was synthetic, and everything ran on one machine.

| | Energy | Core, Field, Operations, Driver, Transition, Edge, Intelligence |
|---|---|---|
| Expectations written first | 55 | 134 |
| Tests that held | 142 | 75 |
| Defects confirmed | 10 | 21 (1 high, 13 medium, 7 low) |
| Defects planted to see whether the tests can fail | 11, all noticed | 20: 19 noticed, one stopped by the database before the test |

What held: the daily arithmetic of Energy against hand calculations; sessions; isolation between organisations, also in the database for every table with an
organisation; idempotency, refunds and the wallet; the two-person rules; the signed protocol of Edge; the evidence boundary of Intelligence. No double charge,
no lost refund, no field record lost or stored twice, and no call to an outside service was found.

Every defect below was reproduced by a test that failed on `3b3157c`, and is corrected.

## Energy

| No. | What was wrong | Now |
|---|---|---|
| R01 | A facility in a territory without an emission factor had avoided emissions with the factor of Grenada | "—" with the reason |
| R02 | A manufacturer's portal was believed whatever it sent (connectors are off by default) | A value that cannot be is kept as doubtful, without a number; an unknown unit is an error |
| R03 | A negative reading was a value for some figures and missing for others: 46 and 47 kWh in one report | No channel can be negative, from any door |
| R04 | Generation in kWh/m² was stored as kWh | The file is refused |
| R05 | A connector's readings after a change of the clocks were an hour off | Each reading has the offset of its own moment |
| R06 | Of a day of which only the night was read, yield and avoided emissions were 0 | Not known |
| R07 | "Generation was not read" while the latest readings were less than an hour old | Said only when something is missing |
| R08 | Losses and deviation of a part of the period without a remark | The part is named |
| R09 | Nobody could confirm a tariff, and no page said that it was a placeholder | A form on the page of the facility; until then every amount says so |
| R10 | The report named the emission factor without its value, source or year | All of them |

## Core

| No. | Weight | What was wrong | Now |
|---|---|---|---|
| D01 | High | One platform administrator alone could give a colleague access to a customer, or make a customer's member platform staff. The rule existed on one of two routes | The rule holds on every route by which somebody joins, in both directions, also for two requests at once |
| D02 | Medium | A role limited to some sites was not limited in sessions, payments, refunds, prices, reports and approvals of service companies | Limited everywhere. What cannot be told apart by site (the journal, the reconciliation, the audit log, departments) is for the whole organisation only |
| D09 | Medium | An organisation could reactivate an account that Tropos had suspended | Only Tropos lifts its own suspension |
| D10 | Medium | An invitation went on working after its sender lost the right to invite | It ends with that right |
| D15, D20, D21 | Low | An audit entry for a removal that found nothing; two administrators who removed each other left none; a misspelt action in the audit log | Corrected |
| D17 | Low | An upload with a badly written file name gave an internal error | 400 with the reason |

## Field and Edge

| No. | Weight | What was wrong | Now |
|---|---|---|---|
| D04 | Medium | Work of a technician who lost the role before the telephone had a connection was refused as a whole, and nobody in the company heard of it | Kept for the supervisor, like the work after a reassignment |
| D08 | Medium | A photo for a visit that had been called off stayed on the telephone, and the supervisor was not told | The file stays there; what was written with it reaches the supervisor and names the file |
| D16 | Low | A supervisor could send back or close the own visit | Nobody reviews the own visit, in any step |
| D07 | Medium | Of more than 20,000 readings the latest were left out, and the energy was too low without a word | The latest are listed, `truncated` says that there are more, and the energy is made of every reading |

## Operations and Driver

| No. | Weight | What was wrong | Now |
|---|---|---|---|
| D03 | Medium | Taking back a consent left the vehicle data of an earlier consent, and the answer said that there was none | All data of the vehicle under any consent of that person is erased |
| D11 | Medium | Long lists ended without a word and hid the oldest open item | Open items first, and `truncated`; the screens say it |
| D12 | Medium | Refund requests at the same moment opened several cases for one session | One |
| D13 | Medium | The journal had the UTC day: a sale of the last evening of a month was dated in the next month | The day of the organisation, as on the receipt |
| D14 | Medium | The load of a depot counted vehicles that charge somewhere else | What charges at the depot. Without a recorded site the load is not known |
| D18, D19 | Low | A command for a connector that does not exist was recorded as "not answered"; unread messages were counted from the 100 shown | Refused before anything is recorded; counted by Core |

## Transition

| No. | Weight | What was wrong | Now |
|---|---|---|---|
| D05 | Medium | A yearly file about capacity made twelve monthly files about generation count as a yearly dataset, so two countries became comparable | Each indicator is judged by the files it rests on |
| D06 | Medium | A year that has not ended was comparable, and was the year that the page opened with | Never compared, and never the default while another one has ended |

## Left as it is, and why

- **A measurement may be dated in the future or long ago.** Only hours in the future are refused, as the handbook says. A clock that is wrong is not a reason to
  lose a reading; whether to warn is a question for the first technicians.
- **"Create visit" sent twice makes two visits.** The list of jobs shows the number of open visits.
- **An organisation's administrator can add an existing account without asking that person,** by its internal identifier, which no screen shows.
- **Fleet costs count a session without a price as 0,** and a deactivated driver can still be assigned to a vehicle: [remaining work](remaining-developer-work.md).

## Where the tests are

`services/core-api/test/s5-reg-energy-*.test.ts` and `s5-reg-core-*.test.ts` (the testers), `s5-rights-and-records.test.ts` (the corrections, at every door),
`packages/shared/test/c103c-transition-comparison.test.ts`. The cases that need two instances run on PostgreSQL only.

## Everything once more, with all corrections in place

31 December 2026, on the software that holds every correction of Stage 5 (synthetic data, one computer, PostgreSQL 16). Documents were still added afterwards.

| Check | Passed | Failed | Skipped, and where it runs |
|---|---|---|---|
| Core on PostgreSQL, process and database in UTC | 3,332 | 0 | 7: the live virus scanner has a job of its own; a measurement of speed is asked for by hand; a restore of the embedded database runs there |
| The same in Grenada (four hours behind UTC) | 3,332 | 0 | the same 7 |
| The same in Tokyo (nine hours ahead) | 3,332 | 0 | the same 7 |
| Core on the embedded database (before the last corrections of screens and staging; the automatic checks of each pull request run it again) | 3,273 | 0 | 50: most of them need PostgreSQL; the scanner and the speed as above |
| Browser, Chromium | 476 | 0 | 1: the list of what needs attention was too short to be cut |
| Comparison with four reference pictures (`VISUAL=1`; not part of the automatic checks) | 4 | 0 | – |
| Applications, packages, scripts, website | 1,072 | 0 | – |
| The rehearsal of [121](../121-pilot-review-rehearsal.md) with its loss and recovery | 94 | 0 | – |
| The backup drill | 14 planted differences found, copy verified | 0 | – |

Firefox, WebKit, the two native applications, the images and the virus scanner run in the automatic checks of every pull request. **Blocked, because nothing here can do it:** real telephones, a real server, real files and equipment.
