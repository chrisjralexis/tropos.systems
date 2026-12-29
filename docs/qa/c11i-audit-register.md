# Register of the second independent audit (C.11I)

On 28 December 2026 an automated reviewer (an AI other than the one that develops Tropos; an earlier session of it had supplied corrections for C.11H, which it said openly) examined commit `a9fd3e0` at REAP's request: code, tests, website, organisation and market. It is **not** a review by a person. Its report is with the owner and is not in this repository. This page says what became of the findings about the software.

**Resolved** means: reproduced on `a9fd3e0`, corrected, and a test stays that fails on the old code.

| Finding | Severity | Reproduced | What was changed | What shows it | Result |
|---|---|---|---|---|---|
| **F01** Readings that their file calls simulated were stored as reported | High | **Yes.** Also: *estimated* and *suspect* were lost | Every file is read for what it says about its readings ([53 §2](../53-energy-data.md)). Simulated is refused, estimated and calculated stay so, doubtful is not taken over, an unknown word is asked about | `c11i-labels-and-faults` | **RESOLVED** |
| **F02** Two alarms for one stop of an inverter counted twice | High | **Yes, and worse:** six alarms for two hours gave 0 % | Overlapping alarms of one inverter are one stop | The same; 83.33 % for one, two and six | **RESOLVED** |
| **F03** Availability of 100 % where nobody watched | High | **Yes, and wider:** nothing outside the demonstration brings alarms into Tropos, not only files | "—" with the reason, for the availability of inverters and for the number of faults ([53 §4a](../53-energy-data.md)) | The same, in the figures and in the report | **RESOLVED.** Reading alarms from a connector is B77 |
| **F04** A trial of 30 days showed 31 | Medium | The arithmetic, in Grenada time | Days and wall times are read the same on every computer (`db/db.ts`). One cause for F04, F05 and F15 | `c11i-time-zones` | **RESOLVED** |
| **F05** A test depended on the time zone of the database | Medium | By reading it | Every connection says that it works in UTC; the test names its zone | The suite with the database set to Grenada | **RESOLVED** |
| **F15** Charts began at 04:00 | High | **Yes**, on a computer set to Grenada time. A server in UTC was not affected. Totals were right | As F04 | `c11i-time-zones`, `local-periods` | **RESOLVED** |
| **F16** Two cards of the depot were 4 px too wide at 320 px | Low | Not with the fonts of Tropos; **yes** when the computer puts a wider font in their place | Two cards in a row where three are too narrow for a number plate | Measured with a wider font at 320, 390 and 1280 px; the sweep of every screen at 320 px | **RESOLVED** |
| **F11** Large files; a helper beside the real calculation | Medium | Yes: `sumIntervals` is used by tests only | Nothing. It is exported and correct for what it says; the large files are discussed in [technical debt](../handbook/11-technical-debt.md) | | **OPEN**, no harm shown |
| **F14** `tsx` could not open a socket in the reviewer's environment | Low | No: it works here, in CI and on Windows | Nothing | | A restriction of that environment |
| **F09** An emission factor whose validity has lapsed is in use | Medium | Yes; it is marked *verify* and says so | Nothing: a new factor needs a source and an engineer ([109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports)) | | **OPEN**, not for a claim about carbon |
| **F06, F07, F08, F10, F12, F13** Hosting, authority over data, papers, demand, telephones, first screens | | Not questions of code | With the owner: [actions](owner-action-register.md), [109](../109-independent-assessment-packages.md) | | **OPEN** |

## Why nobody had seen them

- **Every test ran in UTC.** Grenada was tested as the zone of a facility and never as the zone of the computer. CI now runs the whole API suite as on a computer in Grenada, and the dates also as in Tokyo, against a database set to Grenada.
- **A test had fixed the wrong rule.** One said that the words *source* and *quality* mean nothing outside an export of Tropos. It was written by the same hand as the code.
- **The availability was tested with one alarm.** Nobody had asked who writes the alarms: for a real facility, nobody does.

## Looked for elsewhere

| The same kind of error | Result |
|---|---|
| A date or a wall time from the database that is read in the zone of the computer | Dozens of places read one; all go through the two drivers and are covered by the one correction |
| A time zone in the other packages and applications | Their tests pass in Grenada and in Tokyo time |
| A file that says something about its data and is not heard | Submissions of Transition: a closed list of words, others are refused. Lists of vehicles: no readings. Readings of gateways: the quality is stored and used |
| Overlapping outages counted twice | Charging has no such figure |
