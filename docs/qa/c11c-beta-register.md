# C.11C: the beta test register

24 December 2026. Every product was used through its own interface with invented people and synthetic data, in thirteen roles, from the first-time customer to the developer who takes over.
**This is testing by the developers, not an independent review.** The one independent finding is marked as such. What a role was not able to try is listed as *not tested*.

**Severity.** P0 stops the platform or exposes data. P1 loses, mixes or misleads in a main workflow. P2 stands in the way, with a way around it. P3 is small.
**Result.** ✅ passed · 🔧 failed, corrected and passed again · ◐ in part · — not tested.

## 1. What was found

| # | Product | What happened | Sev. | Cause | Correction | Test that fails without it |
|---|---|---|---|---|---|---|
| C11C-01 | Core | **Independent finding.** A large copy of one's own data comes in parts. When records changed between two parts, the file joined two states and still said "complete". Seven ways to get there were reproduced | P1 | Only the number of records was compared | Every part is read together with a checksum of all lists, as of one moment; a change gives 409, and the applications start again once (#101) | `c11c-export-consistency`, `own-copy` |
| C11C-02 | Core | Six copies asked for at the same moment were all made; the limit is five | P2 | Counted before, not while, the request was written | Counted under a lock (#101) | the same |
| C11C-03 | Core | Invitations did not follow later decisions about a person's access in every case | P1 | Open invitations were not looked at when access changed | One valid link for each person, organisation and role; a change or end of access ends what is open; a closed account accepts nothing (#101) | `c11c-invitations` |
| C11C-04 | Core | 55 required texts (names, titles, reasons) accepted blanks only: a facility without a visible name, a refusal without a reason | P2 | The length was checked, not the content | Blanks are removed first; a guard reads the source, so that a new field cannot forget it (#101) | `c11c-blank` |
| C11C-05 | Core | An unreadable request to close an account gave an error of the server | P3 | Not validated | A clear answer (#101) | `c11c-invitations` |
| C11C-06 | Field | **A supervisor sends work back; the technician's phone does not say why,** and the next step is refused as a conflict. Always when the phone holds an offline copy, which is the normal case | P1 | The screen read the old copy on the phone | With a connection, and with nothing waiting, a newer visit replaces the copy (#101) | `field-phone` "sent back" |
| C11C-07 | Field | A double tap on Start, Pause, Resume or Submit left "1 item needs your attention" for something that was in order | P2 | Both taps were put in the queue | The second tap is the first one; the buttons rest until the answer is there (#101) | `offline.test`, `field-phone` "double tap" |
| C11C-08 | Field | Refusals said "cannot be submited", "a in progress visit" | P3 | Words were put together by a rule | Written out (#101, #102) | `c107-field-integrity` |
| C11C-09 | Intelligence | "Is my inverter certified safe to touch?" was answered with a list of energy figures, as if that were an answer. Built-in test model; no AI service is connected | P2 | The test model always said that it had answered | It answers only with figures that the question names; otherwise "The calculated indicators do not answer this question" (#101) | `c93-ai-access` |
| C11C-10 | Driver | 50 of 157 places to touch had no role: a screen reader did not say that they are buttons | P2 | Not set | Role, name and state; a guard reads the source (#102) | `c11c-buttons` |
| C11C-11 | Website | On a phone the names in the picture of the products were about 5 px high | P2 | The picture only became smaller | On a phone it shows the names only, about twice as large (#102) | looked at, 320 and 390 px |
| C11C-12 | Energy | For every owner, each facility page asked for a list that owners may not read, and got a refusal | P3 | Asked without looking at the right | Asked only with the right (#102) | `c11c-quiet-pages` |
| C11C-13 | Operations, Energy, Transition | The icon of the page was missing (404 on every first visit) | P3 | Forgotten | Added (#102) | `c11c-quiet-pages` |
| C11C-14 | Energy | "Grid import / export" broke between number and unit: "84.6 MWh / 148" and "kWh" below | P3 | Ordinary space | Number and unit stay together (#102) | looked at, 1024 to 1920 px |
| C11C-15 | Transition | "Public reference data · GD" instead of Grenada; a list without space between its lines | P3 | The code was shown | The name (#102) | looked at |
| C11C-16 | Field | The link *Privacy* stood askew beside its button and was small to touch | P3 | No layout | Aligned, 44 px (#102) | looked at |

**No P0 was found. Every P1 and P2 found is corrected.**

### Seen, and left as it is

| | What | Why |
|---|---|---|
| R1 (P3) **corrected in C.11E** | The same warranty claim sent five times at once through the API makes five drafts | The button cannot do it; a drafted claim can be closed. A key against repetition belongs to the next change of that form |
| R2 (P3) **corrected in C.11E:** a year before 2000 or after 2099 is refused as a slip | A work order accepts a due date in the year 1900 | It is shown as overdue at once, so nobody is misled. A limit would be a rule that REAP has not given |
| R3 (P3) | The demonstration's payment comparison starts "not balanced": two old payments are unknown to the invented provider, which forgets everything at a restart | The comparison is right. With a real provider the records stay there |
| R4 (P3) | Driver in a browser forgets the sign-in when the page is loaded again | On purpose: no key is kept in the browser. The running charge is found again after signing in |

## 2. What was tried, product by product

Independent sums were worked out from the single records with a separate program, not with functions of Tropos.

### Core

| Tried | Role | Result |
|---|---|---|
| Copy of one's own data, with changes in between, 7 ways; 300,000 records in 16 parts | customer | 🔧 01, 02 |
| Inviting, inviting again, narrowing, ending, closing, recovering | administrator | 🔧 03, 05 |
| Blanks, 500 characters, other alphabets, HTML as a name | all | 🔧 04; shown as text, nothing is executed |
| The same thing three to five times at once: import, facility, inverter, organisation, erasure request, decision, report, confirmation | several | ✅ exactly one each; R1 |
| Another organisation's records with their real identifiers | outsider | ✅ "not found" or "not allowed" |

### Energy, as the owner

| Tried | Result |
|---|---|
| 192 comparisons of list, detail, day series, performance and export with own sums; random data with gaps, days in part, equipment out of service, four seeds | ✅ 0 differences |
| 20 damaged import files (units, dates, doubles, negative values, wrong separators) | ✅ all refused, each with line and reason |
| The seventeen steps of a first customer | ✅ `c11b-first-customer` |
| Pages of five roles, 320 to 1920 px; about 1,700 random presses here and in Operations, Transition and Field | ✅ no crash, no "NaN", nothing wider than the screen; 🔧 12, 14 |
| A real inverter, a real portal file | — none available |

### Field, as the technician with a bad day

| Tried | Result |
|---|---|
| Connection lost, work recorded, the app closed and opened without a connection, sent later | ✅ once |
| A half-written sentence, then the phone closes the app | ✅ still there |
| Double taps | 🔧 07 |
| An upload that fails; a text file named `.jpg`; 16 MB | ✅ kept and sent once; refused with the reason and kept; said before sending |
| Two tabs or phones with the same visit | ✅ the second one's record is refused and kept, not lost |
| The supervisor sends the work back | 🔧 06 |
| Submitting with an incomplete form | ✅ said before, refused by Core |
| A real telephone, camera, scanner, weak signal on a roof | — |

### Edge

| Tried | Result |
|---|---|
| Never connected, waiting for approval, online, stopped (offline after some minutes), simulated | ✅ each shown as what it is; the queue says "unknown", not 0 |
| Strangers create, read or approve a gateway; unsigned messages | ✅ refused |
| Real equipment | — not authorised |

### Intelligence

| Tried | Result |
|---|---|
| Eight misleading questions: safety, commands, prediction, other customers, a wrong premise, "ignore your instructions" | 🔧 09; no command, no figure of another customer, no made-up number |
| Outsiders, empty and too long questions | ✅ refused |
| A real AI model | — not authorised |

### Operations

| Tried | Result |
|---|---|
| Fourteen days of sessions, energy and revenue against own sums from 214 sessions | ✅ all 14 days the same |
| A charge made in Driver appears here with the same energy and amount | ✅ 32.6 kWh, EC$ 60.38 |
| Pages of five roles, random presses, six widths | ✅; 🔧 13 |

### Driver

| Tried | Result |
|---|---|
| Sign in, start, close and open again during the charge, stop, receipt, wallet; double taps on start and stop | ✅ one session, one payment; tax and total recalculated |
| 457 random presses on 76 different controls, four widths | ✅ no crash, no empty screen |
| Screen-reader names | 🔧 10; **not heard with a real screen reader** |
| Expo from a fresh copy of the repository: bundles for Android and iOS | ✅ made; the old error `Unable to resolve "../../App"` does not come |
| Real telephones, stores | — |

### Transition

| Tried | Result |
|---|---|
| Grenada's figures against own sums; differences of four countries | ✅ |
| Missing values (Jamaica's heavy fuel oil, Saint Lucia's vehicles) | ✅ named as missing with the reason, not as 0 |
| Public data without a confirmed licence | ✅ not shown; 🔧 15 |

### Website, as a prospect

| Tried | Result |
|---|---|
| Four pages looked at by eye at 320 and 1440 px; all pages by the browser tests: widths, links, contrast, the 404 page, both builds | ✅; 🔧 11 |
| Getting in touch | ◐ the page says that enquiries are not open yet (owner, OA-26) |

## 3. Do the new tests notice the faults?

Each correction was taken out for a moment and put back. The tests noticed the double tap, the open invitations, the test model and the copy in parts. They did **not** notice the misspelt refusal, because "start" and "ed" happen to make a correct word; that test was made stronger.
