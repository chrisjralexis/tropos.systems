# 113 · The first customer, from the contract to the farewell (C.11B)

The seventeen steps of the first service (REAP Solar Asset Performance Service, with Tropos Energy and Tropos Field), who does each, and where. It is for the
person at REAP who takes in the first customer, and for the developer who changes something on this way.

> **A rehearsal, not an acceptance.** The way was walked by the development team, with invented people and an invented facility. It shows that every step can be done
> in the screens. Whether a customer finds it without help is not known until a customer has tried. For the numbers over several months see the
> [synthetic pilot](qa/c10.8-synthetic-pilot.md).

## 1 · The steps

| | Step | Who | Where | What shows that it is done |
|---|---|---|---|---|
| 1 | Create the organisation | Platform administrator | Operations → Admin console | "Organisation created", and a link for its first administrator |
| 2 | Invite the people: owner, manager, reviewer | Platform administrator, or the organisation's administrator | Admin console, or Users & access → **Invite** | A link for each, which works once. The page that opens says which application the work is in |
| 3 | Register the facility | Energy manager | Energy → *Register a facility* | The commissioning page opens by itself |
| 4 | Say since when it has been in service; add the equipment | Energy manager; **a second person confirms the date** | *Say since when*; Equipment → *Add equipment* | "commissioned", with the date |
| 5 | Import the production of the past | Energy manager | Data → file → *Check* → *Import* | Number of days that are complete, before anything is stored |
| 6 | Look at the quality and the origin of the figures | Everybody | Overview, Performance | "Reported", "measured", "calculated" beside each figure; "—" where nothing is known |
| 7 | Compare with a sum that Tropos did not make | Energy manager | Performance, against the file or the invoice | The same number |
| 8 | Raise a job | Energy manager | Alarms & maintenance → *New work order* | The job in the list |
| 9 | Allow REAP to do it | Service manager asks, **the customer approves** | Field work → Service delegations; the customer finds it under *Waiting for you* | "Delegation approved" |
| 10 | Send somebody | Service manager | Field work → Dispatch | The visit is on the technician's telephone |
| 11 | Do the visit, also without a connection | Technician | Tropos Field | "0 changes waiting to send" |
| 12 | Check the record | Supervisor, never the technician | Field work → Review queue | "Verified" |
| 13 | Close the job; **the customer confirms** | Energy manager, then the customer | Alarms & maintenance; the customer: *Waiting for you* | "done", and the customer's answer |
| 14 | Prepare the report, approve it, issue it | Energy manager, **a second person**, energy manager | Reports; the second person: *Waiting for you* | The number of the report, "issued" |
| 15 | View and accept the report | The customer | *Waiting for you* → *View issued document* → *Accept* | "accepted" |
| 16 | Take the copy of the records | The customer | Privacy → *Download the copy* | A file that `scripts/check-organisation-copy.mjs` calls complete. Off outside the synthetic environment ([112](112-organisation-copy-and-leaving.md)) |
| 17 | Leave | Platform administrator and the customer | [112 §4](112-organisation-copy-and-leaving.md) | Nothing is open; every record is still there |

**Five people at least.** One who prepares and one who approves the report, a service manager, a technician, a supervisor, and the customer. One person can be
service manager and supervisor. Nobody can approve their own report, confirm their own date or check their own visit. REAP names the people ([108](108-first-pilot-review-package.md)).

## 2 · What stood in the way, and what was changed

| | Found on the way | Now |
|---|---|---|
| 1 | The form for invitations offered only the roles of a fleet: nobody could invite the owner of a solar system | All roles, in groups, each with what it may do |
| 2 | The invitation was a code of 32 characters, and nothing said what to do with it | A link that can be copied |
| 3 | After accepting, nothing said where the work is | The page names the application |
| 4 | An administrator who opened Energy read that somebody has no permission | It says what an administrator does, and which role is needed to see facilities |
| 5 | An empty portfolio showed zeros and "no site matches these filters" | "Register the first facility", or "Your facilities will stand here" |
| 6 | After registering, there was no next step; identifiers had to be invented | The next step opens; an identifier is suggested from the name |
| 7 | For a facility that has been running for years, the one question that matters stood under a list of twelve points for new ones | It stands at the top |
| 8 | **Nobody was told what waits for them.** The customer had to look for the delegation, the finished job and the report in three places | *Waiting for you*, above the portfolio: only what this person can decide |
| 9 | A technician had to write `dc_string_voltage` | Ordinary words, with suggestions |
| 10 | Rows that can be opened did not look like it | They do |
| 11 | **A photograph taken with a telephone carried the position of the place,** although Tropos Field says that it does not follow where people are | The position is taken out on the telephone, before the photograph is kept ([19 §3d](19-privacy.md)) |

## 3 · Known, and left as it is

- A file with semicolons between the columns is refused, with the line and the reason. Tropos does not guess what a comma means.
- **No message leaves Tropos until REAP has chosen a provider for e-mail (OA-19).** Outside production the administrator hands over the link. In production a link is only sent and never shown, so **the first real customer cannot be invited before that decision**. People find their work under *Waiting for you* when they sign in.
- The customer signs in with an account of REAP's identity provider, which does not exist yet (OA-19, OA-20).

## 4 · In the code

| Part | File | Test |
|---|---|---|
| The whole way, through the screens | — | `tests/e2e/c11b-first-customer.spec.ts` |
| Several customers over months, by the API | — | `services/core-api/test/c108-pilot-rehearsal.test.ts` |
| What waits for a person | `modules/energy-waiting.ts`, `apps/energy/src/Waiting.tsx` | `c11b-waiting.test.ts` |
| Invitations | `apps/operations/src/AdminForms.tsx`, `Invitation.tsx`, `modules/identity.ts` | `operations.spec.ts` |
| Suggested identifiers | `packages/shared/src/codes.ts` | `c11b-codes.test.ts` |
| Photographs without a position | `apps/field/src/photo-position.ts` | `photo-position.test.ts` |

To show it to somebody: journey A in the Experience Centre ([102](102-c9i-demonstration-journeys.md)).
