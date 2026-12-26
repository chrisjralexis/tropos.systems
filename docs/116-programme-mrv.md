# 116 · Programme-level MRV: what exists, what is missing, how it could grow

26 December 2026 (C.11E). **A proposal. Nothing here is built, offered or approved, and Tropos does not claim to meet anybody's requirements.** Decision: [ADR-0012](adr/0012-programme-mrv-in-transition.md). Synthetic data only.

## 1 · What this rests on

The benchmark is a request for proposals of the International Solar Alliance for a monitoring platform for solar equipment in agriculture (`doc.isa.int`, document 1798027983280). **It was not read:** the development environment and its reading service cannot reach that host, and a search did not find it. The names of layers and modules below come from the owner's brief of 26 December 2026. Therefore:

- No section or page of the document is cited, and no requirement is guessed. The column "Source" would come first when the document is at hand.
- Every line has to be compared with the document before anybody plans or offers something: **BLOCKED**, needs the file.

## 2 · What exists in Transition today

| Requirement | Today | Files and tests | |
|---|---|---|---|
| Jurisdictions, electricity systems, dates of a system | Yes | `0027`, `0057` · `transition.test`, `c94-transition-periods-lifecycle` | REUSE |
| Agencies and roles for each country; three people for each publication; invitations | Yes, enforced in the database | `transition_members`, `0048` · `c4-governance`, `c6-transition-invitations`, `c7-transition-oidc` | REUSE |
| Submission from a file, checked before storing, with a statement of coverage | Yes, for five kinds of national data | `validateSubmission` · `transition-completeness` | REFINE: new kinds, for each site |
| Versions, publication, a manifest whose hash the database computes | Yes | `0029`, `0030`, `transition-data.ts` · `transition-release`, `transition-integrity` | REUSE |
| Methods with versions; approval for each country by two people | Yes. **None is approved by an authority** | `TRANSITION_METHODS`, `0031` · `c4-methodology-matrix`, `transition-governance` | REUSE; baseline and factors: REFINE |
| Coverage, unknown is not zero, uncertainty | Yes | `domain/transition.ts` · `c4-transition-mrv` | REUSE |
| Verification | A field on each row: unverified, self-checked, by a third party. No verifier's role or record | `VERIFICATION` | REFINE → NEW |
| Fiscal and calendar years, months | Yes. No seasons, no dates of a programme | `0057` · `transition-year-basis` | REFINE |
| Project list | A row in a yearly dataset: name, technology, size, stage. No lasting identity, site or funding | `transition_projects` · `transition-reports` | NEW register beside it |
| NDC targets and progress | Energy targets only | `ndcProgress` · `c103c-transition.spec` | REUSE |
| Comparison of countries that agreed to share | Yes | `transition-comparison.ts` · `c103c-transition-comparison` | REUSE |
| Consent and disclosure control for figures of customers | Yes, off by default | `0046`, `0047`, `ecosystem-reporting.ts` · `c6-consent-concurrency`, `c4-ecosystem-safeguards` | REUSE as a pattern |
| Facilities, equipment, commissioning, exchange | In Energy | `0003`, `energy-commissioning.ts` · `c106-energy-lifecycle` | REUSE by reference |
| Visits, offline, photographs, instruments | In Field (alpha) | `0071`, `field.ts` · `c9f1-field-visits`, `field-offline.spec` | REUSE; forms: REFINE |
| Files with malware scan, hash and owner | In Core | `documents`, `assets.ts` · `phase2-energy`, scanner job in CI | REUSE |
| Identity, audit log with seal, separation of organisations | In Core | `audit_events`, `audit_seals` · `isolation-matrix`, `c107-doors` | REUSE |
| CSV, evidence package | Yes. No Excel, no PDF | `/report?format=evidence` · `transition-reports` | REFINE |
| Synthetic data kept apart | Yes, by triggers | `0027` · `transition.test` | REUSE |
| Languages other than English | **No** | — | NEW |
| Sites, land, beneficiaries, surveys, milestones of funding | **No** | — | NEW |

## 3 · The contract of an indicator

One indicator, one version, is code with this description. It extends the entry of the register that exists.

| Field | Rule |
|---|---|
| `id`, `version`, name, family | The id never changes. A change of meaning is a new version; old ones stay listed |
| Scope | Programmes, sectors, jurisdictions, and from when until when |
| Unit, decimals, rounding | One unit. **No silent conversion.** Rounded once, at the end |
| Inputs | Name, unit, for each site or asset or programme, required or not |
| Observation | Identity, site, period, value or *not known*, origin (measured, reported, estimated, simulated), evidence, revision with a reason |
| Period | Exactly one kind: year, season, month. Different kinds are not combined |
| Formula | In words and in code. Applies to one site **and**, separately, to the programme |
| Aggregation | Sum of parts, ratio of sums, or *not to be added*. A mean of ratios is never the default |
| Baseline and counterfactual | What it is compared with, who measured it, when. Without them the result is an amount, not a change |
| Factors | Value, source, place, year, state of approval. An unapproved factor is said beside the result |
| Coverage and gaps | Which sites must be there; what is shown when some are not |
| Quality | Flags with a meaning: estimated, late, corrected, outside the usual |
| **Measured or modelled** | A litre of diesel not burned is modelled. It is never called measured |
| **Contribution, not attribution** | "Income rose at sites with a pump" is an observation. That the pump is the cause needs a design of study |
| Author, approval, verification | Three different people. Verification has a state, a person, a date and what was looked at |
| Accepted result | Kept with inputs, revisions, method, factors. **A new method or a correction is a new result beside it** |
| Reproduction | From the export alone somebody else gets the same number |

**Tried once:** cropping intensity, `packages/shared/test/reference/cropping-intensity.ts`, 27 tests. 100 × Σ gross cropped area ÷ Σ net command area. Site A 2 of 1 ha, site B 9 of 9 ha: **110 %**. The mean of 200 % and 100 % is 150 % and is wrong for the programme. It shows that the contract can be written down and tested: gaps, contradictions, shared land, repeated import, revisions, rounding, an accepted result that stays. **It does not show** that the definition is right in agronomy, that areas can be measured well enough, or that anybody accepts it. The formula is the owner's; the comparison with the source is open.

## 4 · The benchmark, module by module

*Have:* usable as it is or by reference. *Missing:* new work. *Who:* knowledge Tropos does not have.

| Module (names from the brief) | Have | Missing | Who | |
|---|---|---|---|---|
| **1A** Register of commissioned sites and assets | Facilities, equipment, commissioning by two people | Programme, project, site without a customer account, land, relations with dates | Institution | NEW |
| **M1** Solar irrigation | Solar yield, visits | Water, area, crops, seasons, pump data; cropping intensity | Irrigation agronomist | NEW |
| **M2** Cold storage, chilling | Energy of a facility | Temperature, throughput, losses avoided | Cold-chain engineer | NEW |
| **M3** Processing | Energy of a facility | Throughput, hours, product units | Sector specialist | NEW |
| **M4** Agrivoltaics | Solar yield | Yield of the crop against a control field | Agronomist | NEW |
| **M5** Productive use on mini-grids | Readings, consumption | Users, connections, share for productive use, tariffs | Mini-grid engineer | NEW |
| **M6** Hybrid and shared infrastructure | Equipment with one identity | Division of one output among uses, with shares that add up; **asset and output count once** | Engineer, institution | NEW |
| **Layer 2** Funding and milestones | Review, evidence, versions as a pattern | Milestones, see below | Funder | NEW |
| **Layer 3** Energy and climate | Generation, avoided CO₂ with a stated factor that is under verification | Baseline (diesel, grid), leakage, approved factors for each country | Climate accountant | REFINE + NEW |
| **Layer 4** Gender, inclusion, livelihoods | Nothing | Surveys, see below | Social scientist, privacy adviser | NEW |
| **Layer 5** Country and portfolio | Comparison, consent, publication | Sum over programmes without double counting | Institution | REFINE |
| Manual entry and files | Yes, national data | Templates for each module | — | REFINE |
| Connections to operating systems | The pattern of Edge and of adapters; none connected | Each one, with a contract | Manufacturers | EXTERNAL DEPENDENCY |
| Offline collection | Field, alpha, never on a real phone | Forms for each module, languages | — | REFINE |
| Evidence | Files with scan, hash, owner | Link to an observation and a milestone | — | REFINE |
| Independent verification | Two and three people inside | An outside verifier's role, sample, finding, statement | Verifier | NEW |
| Approval of methods | For each country, by two people | An approving body for the programme | Institution | REFINE |
| Reports, exports | CSV, evidence package, HTML reports in Energy | Excel, PDF, templates of the funder | — | REFINE |
| Migration, reconciliation | Import with a report line by line; comparison tool of Energy | Old registers, duplicates | Data owner | NEW |
| Deployment, maintenance | One image, rehearsed staging, **never hosted** | An operated service | Operator | EXTERNAL DEPENDENCY |
| Training | Handbooks for developers, guides for each product | Course, material in the language of the country | Trainer | NEW |
| Country sovereignty | [§7](#7--a-country-of-its-own), design only | A first installation of its own | Country, counsel | OWNER DECISION |
| Source code, rights | [117](117-intellectual-property-inventory.md) | Everything legal | Counsel | OWNER DECISION |

**Milestones of funding** would be records, never payments: `planned → submitted → evidence complete → verified → approved` or `returned` or `rejected`; `disbursement recorded` is entered by the funder with the reference of its own system. Tropos starts no transfer, and no state follows by itself from a figure. The person who verifies does not approve.

**Questions about people** need, before the first answer is collected: whom the sample stands for and from which list it was drawn; how many, and how that was calculated; how they were chosen and weighted; the period; consent that can be taken back; sex, age and disability only where the law and the person allow, stored apart from names, shown only in groups large enough; limits written beside the result; contribution said as such. **No real person's data without a privacy adviser and the country's rules. Outside this phase.**

## 5 · Who owns which fact

| Product | Owns | Gives to a programme |
|---|---|---|
| **Core** | Organisations, people, rights, files, audit log | Identity, evidence with its hash |
| **Energy** | Facilities, equipment, commissioning, readings, reports | An approved snapshot: this facility, this period, this value, this origin. Never the readings |
| **Field** | Visits, observations, measurements, working time | A verified observation with its evidence |
| **Edge** | What a gateway read, signed | Nothing directly; through Energy |
| **Operations** | Chargers, sessions | Nothing in the modules above |
| **Transition** | Programme, project, relations, observations for each period, methods, results, publication | The result, with consent of each country |
| **Intelligence** | Nothing. Explains accepted results | Sentences that Tropos wrote ([ADR-0011](adr/0011-ai-chooses-tropos-writes.md)) |

A snapshot is made on purpose by somebody who may, for a named purpose and period, is versioned, and can be withdrawn for the future. What was published with it stays, marked. That is the pattern of `ecosystem_consents` and `ecosystem_contributions`; it is **off** and stays off.

Also to settle before a table is made: classification of each field (public, institution, confidential, personal) and how long it is kept, by the country; currencies stored in their own unit, never added; names and texts in several languages with one identifier.

## 6 · In which order

| | Step | First needs | Shows |
|---|---|---|---|
| 1 | Register of programme, project, site, asset | This decision, an institution that talks with us | Everything counted once |
| 2 | **Solar irrigation**, one season, invented data, then one real scheme | Agronomist, method approved | The first indicators. **Recommended first module** |
| 3 | Independent verification | A verifier's way of working | Trust |
| 4 | Programme report | A reader who says what is missing | Use |
| 5 | Milestones as records | A funder | Value for the funder |
| 6 | Cold storage | Engineer | The contract holds for another module |
| 7 | Processing, agrivoltaics, mini-grids, hybrids | One partner each | Breadth |
| 8 | Regional reporting with consent | Two countries | Region |

Irrigation first, because Tropos already knows the solar half, and two areas and a season can be checked by hand. **For demonstrations, invented:** "Spice Isles Solar Irrigation Programme" of the fictional country Synthetic Island A: 3 projects, 12 sites, 2 funders, one pump that serves two farms, one site without data, one correction after acceptance. No hours are given for steps 1 to 8: without the document and a specialist they would be invented too.

## 7 · A country of its own

| | Several organisations in one installation (today) | A country's own installation (proposed) |
|---|---|---|
| Code | One version | **The same version**, one maintained codebase; no copy that goes its own way |
| Separation | Row-level security, rights, tests | Another database, storage, network and account |
| Keys, sign-in, audit log, copies | Shared, by one operator | The country's, each its own |
| Who could read everything | The operator | The country, and whoever it lets in, for a time, recorded |
| Place | Where the operator chose | In the country, or where its law allows |
| What differs | Settings | Settings only: name, languages, systems, fiscal year, factors, methods, retention |

**Row-level security alone is not sovereignty.** It protects against another customer, not against the operator, a court elsewhere, or the loss of the host.

- **Regional figures** leave a country only as an extract: named indicators, period, recipient, purpose, date of end, signed by two people of that country, listed. Withdrawal stops the next extract; what was delivered is listed and cannot be called back. No such transmission exists or is planned in this phase.
- **Handing over to local people:** build from the source with a recorded digest, install with [110](110-private-staging-one-page.md), restore a copy on another machine, one update, one incident exercise, access of the former operator ended and shown.
- **Open:** who pays for updates in each country; how long two versions are supported; whether a host in the country exists that can do what [110 §1](110-private-staging-one-page.md#1-infrastructure) asks. In a small country that can be the hardest part.

## 8 · What could go wrong

1. **Rights:** a contract that takes the platform instead of the work ([117](117-intellectual-property-inventory.md)).
2. **Sovereignty promised, not operated:** many installations for a small team.
3. **Method:** a number that looks exact and that no specialist has approved.
4. **People's data** before anybody is responsible for them.
5. **Attention:** the first customer of Energy and Field comes first. This waits.
