# Worksheet: engineering review of what the Energy Copilot may say

> **Draft for a review that has not taken place.** Nobody has reviewed, approved or signed these statements. They are
> general knowledge about PV systems, written by the software team (OA-C10-01). Until REAP's engineering lead has completed
> this sheet, they must not be described as reviewed. External AI is off, and every figure in Tropos today is synthetic.

## How it works

The AI cannot write text. It chooses from sentences that Tropos wrote ([evaluation](../105-intelligence-evaluation.md)). The
sentences below are the possible causes and the checks. Each appears only in the situation named, and only below the
figure it refers to. A cause always reads "A possible cause of … : … . **This has not been confirmed.**" A check always
reads "Worth checking: … ."

## For each line

- **Keep**, **Change** (write the new wording) or **Remove**.
- Is it true for the systems REAP looks after: grid-tied, hybrid, off-grid, rooftop, ground-mounted?
- Could a customer read it as a diagnosis, or as an instruction to open or touch equipment?
- Is something important missing in this situation? Add it at the end of the table.

### 1. Output below the expected level

Shown when generation is below the expected yield, by any amount. There is no threshold.

| Kind | Tropos says | Decision | New wording or comment |
|---|---|---|---|
| Cause | less sunshine than the reference yield assumes | | |
| Cause | dirt or dust on the modules | | |
| Cause | shading of the modules | | |
| Cause | equipment that was out of service for part of the period | | |
| Cause | output limited by a setting or by the grid | | |
| Cause | a reference yield that does not suit this site | | |
| Check | look at the modules for dirt, shading or damage | | |
| Check | compare the output with irradiance measured on site | | |
| Check | compare the generation reading with the meter on site | | |
| Check | ask an engineer whether the reference yield suits this site | | |

### 2. Output above the expected level

| Kind | Tropos says | Decision | New wording or comment |
|---|---|---|---|
| Cause | more sunshine than the reference yield assumes | | |
| Cause | a reference yield that does not suit this site | | |
| Check | compare the output with irradiance measured on site | | |
| Check | ask an engineer whether the reference yield suits this site | | |

### 3. Availability below 100 %

| Kind | Tropos says | Decision | New wording or comment |
|---|---|---|---|
| Cause | equipment that was out of service | | |
| Cause | an interruption of the grid supply | | |
| Cause | a fault in the readings rather than in the equipment | | |
| Check | read the equipment's own event log for the period | | |
| Check | compare the times of lost availability with the alarm history | | |

### 4. Readings missing

| Kind | Tropos says | Decision | New wording or comment |
|---|---|---|---|
| Cause | an interrupted connection between the site and Tropos | | |
| Cause | a meter or sensor that did not report | | |
| Check | find out when readings are missing and whether the site was connected at those times | | |
| Check | compare the readings with the utility meter | | |

### 5. Recorded faults, and tariffs that are placeholders

| Situation | Tropos says | Decision | New wording or comment |
|---|---|---|---|
| Faults recorded | have a qualified person review the recorded faults and what was done about them | | |
| Tariffs not confirmed | confirm the site's tariffs before using the savings figure | | |

## Questions only REAP can answer

| # | Question | Answer |
|---|---|---|
| 1 | Below what difference from the expected yield is it not worth mentioning causes? Tropos applies no threshold today | |
| 2 | After how many hours is a reading too old to use? Tropos shows its time and applies no limit | |
| 3 | Which situations must always send the customer to REAP instead of offering a check? | |
| 4 | May a customer see causes and checks, or only REAP staff? | |

## Record of the review

| | |
|---|---|
| Reviewer's name and position | |
| Qualification or registration, if the review relies on it | |
| Software revision reviewed (`npm run demo` prints it) | |
| Date | |
| Outcome: accepted as written / accepted with the changes above / not accepted | |

After the review the software team applies the decisions, runs `c10-intelligence-eval.test.ts`, and records the outcome in
[docs/105](../105-intelligence-evaluation.md). A test keeps this sheet complete: it fails if Tropos can say a cause or a
check that is not listed here.
