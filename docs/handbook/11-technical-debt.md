# 11 · Technical debt

What makes the code harder to change than it should be, with evidence and a suggested way out. Missing **features** and open
**decisions** are not here: they are in the [register](../qa/remaining-developer-work.md) and the
[owner action register](../qa/owner-action-register.md). In which order to work: [15 · What to work on next](15-developer-pathway.md).

**Size** is a judgement, not a measurement: S = up to about a day, M = several days, L = weeks.

## 11.1 · Review of December 2026 (C.10.4)

The whole of `apps`, `services` and `packages` was measured (about 54,000 lines without tests). Tools: `knip` (code and
packages nobody uses), `jscpd` (copied code), `madge` (circular imports), the TypeScript compiler, and reading.

| Question | Finding | Action |
|---|---|---|
| Copied code | 1 % of all lines, nearly all table and tile markup in the older Operations views | Goes away as views move to `@tropos/ui-web` (B27) |
| Rules that exist twice | HTML escaping existed **five times** in Core; one CSV download did not use the shared encoder that stops spreadsheet formulas; the Driver had its own distance formula; the moves of a Field visit are written in code **and** in the database | One escaper (`services/html.ts`), one encoder, one formula. A test compares the visit rules in code and database |
| Dead code | 26 unused names, 7 unused exports, one unused package | Removed. The compiler now refuses unused names (`noUnusedLocals`), except in the Driver, whose template adds an unused `React` import to every file |
| Circular imports | One real circle in Core: assets → maintenance → reports → assets. Ten others are types only, or a module and its parts | Broken: `services/energy-report-input.ts` |
| Error handling | One error format for the whole API; no route builds its own. Applications translate errors in one place (`failureText`), but about 18 places still show the server's text directly | Kept; use `failureText` for loading errors when you touch such a place |
| Slow query | The newest sessions of an organisation: 1 second at 100,000 synthetic sessions (in-process database) | Index (migration 0090): about 14 ms |
| Undocumented tables | 31 of 146 | Described; the generator refuses a table without a description |
| Fragile tests | 20 fixed waits in browser tests. Most prove that something does **not** happen, which needs a wait; six let a simulated charge run for up to three seconds. CI fails on a flaky test; the only one on record since rc.1 is the first page in Firefox (B42) | Kept. Do not add new ones where a condition can be awaited |
| Notes left in code | No TODO, FIXME or HACK | — |
| Packages | No high or critical advisory. Behind by one major version: Expo (57, current 58) and React types | §11.3 |

**Not done on purpose:** no framework change, no restructuring, no new formatting of the whole code. They would hide real changes in
the history without making the product better.

## 11.2 · Code structure

| Item | Why it matters | Way out | Size |
|---|---|---|---|
| `apps/operations/src/OpsApp.tsx` (1,560 lines) and `live.ts` (920): one class holds role switching, loading, messages, exports and the values of all screens, with 203 uses of `any` | Two people cannot work on it at once; the compiler cannot help | View by view: move its values into `model/<view>.ts` with a test, rebuild the view with `@tropos/ui-web`, remove it from the class. The pattern exists: `model/finance.ts`, `views/OpOverview.tsx`. Never all at once | L, incremental |
| `apps/driver/src/state/AppState.tsx` (1,165 lines): one context for all screens, with the demo and the live path side by side | Every change redraws every screen; demo and live can be confused | One context per area (session, wallet, garage, account), each with the same demo and live interface | M to L |
| `services/core-api/src/modules/transition.ts` (1,030 lines) | Long, but in clear sections; the data access is already in `services/transition-data.ts` | Split along its sections when one of them next changes | S to M |
| Dense lines: about one line in eight is longer than 160 characters; there is no formatter or linter | A newcomer reads more slowly, and reviews are harder | A decision for the incoming team: choose a formatter, apply it once in a commit of its own, list that commit in `.git-blame-ignore-revs` | S, plus the decision |
| Operations samples (`?mode=demo`) contain two fleets that do not agree | Confusing in the demo mode only; live screens never show samples (tested) | Correct when the fleet screens are next touched | S |

## 11.3 · Behaviour, contracts and tools

| Item | Why it matters | Way out | Size |
|---|---|---|---|
| The API document describes the answers of 238 of 384 operations, and since C.11B the requests of the first offering: money, sessions, support cases, the audit log, the life of a facility, work on equipment (work orders, maintenance, inspections, warranty), all of Tropos Edge and Tropos Field, and since C.10.8 the first offering (reading, import, reports, commissioning, connections, service partners, documents) and requests about personal data; since C.10.9 sign-in, people and organisations, support access, incidents, health, licensed quantities, territories, consent to report and the plan of reports. Every answer that a Core test receives is held against its description. Elsewhere it has a summary and parameters only | A generated client has no types there; `live.ts` cannot be typed | One area at a time, each in a pull request of its own, in [five steps](05-development.md#describing-the-answers-of-an-area). Next: what `live.ts` of Operations reads (sites, chargers, fleet, reports), then Transition | M, about S per area |
| Expo 57 is one version behind | Security updates end some time after the next version | Follow Expo's upgrade guide in a branch; `npm run verify:native`, the native builds, then a real phone (none has been tested yet) | M |
| Fourteen moderate advisories in Expo's build tools (`minimatch`, `glob`; 31 December 2026, three before) | Build time only; in no image. npm's automatic correction changes Expo's main version | Look again with each Expo update | — |
| `react-native-svg` gets a newer `css-select` than it asks for (`overrides` in `package.json`) | Without it, an old `domutils` with a high advisory is installed. The Driver does not import `react-native-svg/css`, the only part that uses it; whoever does must test that first | Remove the override when `react-native-svg` asks for `css-select` 7 itself | S |
| Provider settlement day, subscription days | One day wrong near midnight | The owner decides the day (D-13 in [13](13-launch-prerequisites.md#2--decisions-required-from-reap)); use `localDate` | S |
| The payment simulator answers questions that a real provider may answer differently (late capture, "not found") | Assumptions about money | Check against the provider's documentation and test account | with the integration |
| Export is switched off, with the reason, on nine Operations screens without a live table | Less export; never wrong data | Add a live table when the screen gets one | M |
| Diagrams are checked for structure, not drawn | A diagram could look broken on GitHub | Draw them once in CI with `mermaid` in Chromium | S |

## 11.4 · The large files, after the audit (C.11A)

An independent audit named six large files (L01) and asked to divide them only where that has a shown benefit. Looked at on 24 December 2026; changes are counted since `v1.0.0-rc.1`:

| File | Lines | Changes, of them corrections | Judgement |
|---|---:|---:|---|
| `services/core-api/src/services/energy-basis.ts` | 77 | new | **Extracted in C.11A.** Which reading counts, and how two sources of one interval join, was written in several places and differed (H01, H02). It is written once now |
| `packages/shared/src/field-edge.ts` | — | — | The days of an approval were worked out in two screens. One function now (H03) |
| `apps/operations/src/OpsApp.tsx` | 1,568 | 10, 3 | Not divided. No audited error came from it. Way out: §11.2, one view at a time, with the next change of a view |
| `apps/driver/src/state/AppState.tsx` | 1,165 | 2, 0 | Not divided: it hardly changes, and Driver is not in the first offering |
| `services/core-api/src/modules/transition.ts` | 1,017 | 5, 3 | Not divided: long, in clear sections |
| `apps/field/src/FieldApp.tsx` | 767 | 14, 6 | **The next one to divide,** when Field changes after the first trial with technicians: visit, evidence and time entries are separate screens in one file |
| `services/core-api/src/modules/field.ts` | 730 | 10, 4 | Not divided: the rules are in the database and in `packages/shared`, the file is routes |
| `services/core-api/src/modules/energy-reports.ts` | 591 | 5, 2 | Not divided: the figures come from `energy-basis` and `services/energy-report-input.ts` |

Dividing them now would touch about 5,800 lines without correcting an error, just before a candidate and a change of developer. A new developer who divides `FieldApp.tsx` also learns the product by it.
