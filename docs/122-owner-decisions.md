# 122 · What only the owner can decide

**31 December 2026 (Stage 6A). Nothing on this page has been decided, bought, published or approved by the software work.** It holds the decisions that need REAP and nobody else, in the order in which they
are needed. Everything technical is done or is work for a developer ([register](qa/remaining-developer-work.md)). The history with all its numbers is in the [full register](qa/owner-action-register.md);
the numbers in the last column lead there. **Everything else that remains, by the person who can do it: [part 5](#5--everything-that-remains-by-who-can-do-it).**

Three gates: **S** private staging with invented data, **P** the first pilot with a real facility, **C** customers who pay. A letter means that this gate stays closed until the decision is made.

## 1 · Before private staging

**The first three belong together. Without them nothing else on this page moves, and no further programming brings staging closer.**

| # | Decision | Why it matters | Recommended | Lower cost | If it waits | Gate | Read |
|---|---|---|---|---|---|---|---|
| 1 | **Is private staging started, and with which monthly budget?** | 19 acceptance tests can only be done there. 0 are done | Yes, about **93 US dollars a month** for server, database, storage and copies (list prices of 9 December, to be checked before ordering) | Order it for the weeks of the acceptance and give it back afterwards. A smaller server saves about 24 dollars, but the virus scanner may stop it: not advised | Every statement about running Tropos stays a rehearsal on one machine | S | [93 §4](93-infrastructure-schedule-and-budget.md), OA-14 |
| 2 | **Who sets it up and looks after it?** A developer and a deputy | Accounts, servers and secrets belong to REAP and to a person it trusts, not to the software work | One experienced engineer for **106 to 182 hours**: 32 to 40 to take over, 74 to 142 for the staging. With a contract that names results and how each is checked | The same person for the first week only (32 to 40 hours): takes over and does one restore, and REAP decides then | The accounts cannot be used by anybody | S | [111 §7, §8](111-developer-takeover-package.md#7-remaining-work-in-engineer-hours), OA-C109-01 |
| 3 | **At which providers?** Server, PostgreSQL 16, storage, and a second provider for the copies | The accounts take the longest, and every later step needs them | One provider for the first three, another for the copies; every account in REAP's name with two-step sign-in and a second person who can get in | – | As 1 | S | [110](110-private-staging-one-page.md), OA-10 to 12, OA-33 |
| 4 | **With which service do people sign in?** | Staging refuses the sign-in of the demonstration | For REAP's own people the service that REAP uses already, if it has two-step sign-in and OIDC. For customers a managed service, later | The first alone is enough for staging | Nobody can sign in | S | [94 §2](94-identity-and-email-activation.md#2-recommendation); Microsoft Entra ID, step by step: [94 §6](94-identity-and-email-activation.md#6-microsoft-entra-id), OA-13 |
| 5 | **Who is called when it stops, and who is the deputy?** | An alert that reaches nobody is none | Two names with telephone numbers. In the pilot: working hours | One name, and the pilot says so | Acceptance test S18 cannot pass | S | [90](90-owner-domain-and-hosting-guide.md#incident-response-minimum-before-any-pilot), OA-27 |
| 6 | **Who can reach staging at all?** | It is private | A list of REAP's internet addresses, in front of the sign-in | – (a sign-in of its own in front costs more) | It would be open to everybody who knows the name | S | [plan §5](qa/c9.3-deployment-execution-plan.md#5-c93-additions-two-replicas-patched-image-access-control), OA-39 |
| 7 | **The tag of the next version, and `libc6`:** wait for Debian, or an exception with an end date | No image is published while a finding is open. You decided to wait with the tag until the server is ordered. Looked at again on 31 December: still open, no correction. Everything for the approval is on [one page](../release/approval-v1.0.0-rc.5.md) | Keep it so. When everything else is ready: the exception for at most 90 days, after a security professional has confirmed the assessment | Waiting costs nothing | Nothing today. When 1 to 6 are done, this is the last lock | S | [one page](security/c11a-release-security-decision.md), OA-C11A-01, OA-C105-01, OA-42 |
| 8 | **May the image be stored in a private package?** | The server fetches it from there | Yes, private, with one person who approves each publication | – | As 7 | S | [79 §7](79-release-manifest-and-consolidation.md), OA-24, OA-40 |
| 9 | **What is on the first staging?** | More parts, more to accept | Energy and Field. Transition, gateways, Operations for drivers: later | Energy alone | The first acceptance becomes longer than it has to be | S | [103](103-field-edge-staging-package.md), OA-C9I-03 |

## 2 · Before a pilot with a real facility

| # | Decision | Why it matters | Recommended | Lower cost | If it waits | Gate | Read |
|---|---|---|---|---|---|---|---|
| 10 | **Which two facilities, and who allows it in writing?** | No file of a real facility may be read without it | Two that differ in size and equipment, with files that a person exports from the portal. No connection to the manufacturer | One facility | No pilot. The [kit](pilot/two-facility-kit.md) is ready and unused | P | [108 §3](108-first-pilot-review-package.md#3--permission-to-connect-a-facility), D12 |
| 11 | **Which lawyer reads agreement, privacy notice and liability?** | Tropos holds names, places and working times. The software cannot decide who answers for them | One package for one lawyer: periods, consent, erasing, what a customer takes along, what a service company may see | Privacy notice and pilot agreement first, the rest before customers pay | No real personal data may be entered | P | [108 §2](108-first-pilot-review-package.md), OA-15, D1, D3, D6 to D8, D11, OA-S2-02 |
| 12 | **Which engineer confirms the rules behind the figures, and the sentences of the reports?** | They were written by software work with AI. A report carries REAP's name | A competent engineer who did not build it, with the [list of questions](109-independent-assessment-packages.md#5--energy-calculations-and-reports) | REAP's own engineering lead for the pilot, an outside one before customers pay | Reports stay drafts | P | OA-S1-01, OA-S1-02, OA-S2-01, OA-C108A-01, OA-C10-01 |
| 13 | **Who may approve a report?** | Today any second person with the right can | Name the people, and give the right only to them | – | The first report cannot leave REAP | P | [108](108-first-pilot-review-package.md), D2 |
| 14 | **Who does the pilot at REAP, how long does it last, and who may stop it?** | At least three people are needed besides the customer | 14 days beside the portal, then two monthly reports: about three months | 14 days and one report | Nobody answers for it | P | [108](108-first-pilot-review-package.md), D12, OA-C9R-02, OA-C9R-03 |
| 15 | **What does the customer of the pilot pay?** | It belongs into the agreement | Free for the fixed time, with the later price named | – | The agreement stays open | P | D4 |
| 16 | **How much may be lost, and how long may a recovery take?** | It sets how often a copy is made. A rehearsal lost the work since the last copy, and access that was ended after it was in force again | One day and eight working hours for the pilot | – (stricter costs a larger database plan) | The provider's plan cannot be chosen well | P | [58 §2](58-operations-runbook.md#2--recovery-objectives-proposal-reap-to-approve), D10 |
| 17 | **Is a security test ordered before or after the pilot?** | Nobody from outside has tested Tropos | On staging, before the first real data | After the pilot, with two facilities, no payments, a list of addresses, and the customer told so. **That is a risk that REAP has to accept in writing** | It has to be answered before 10 is signed | P | [109 §2](109-independent-assessment-packages.md#2--penetration-test), OA-21 |

## 3 · Before customers pay

| # | Decision | Recommended | If it waits | Gate | Read |
|---|---|---|---|---|---|
| 18 | **Price and invoices.** Tropos holds no prices and sends none | After the pilot, from the minutes that people really needed | No offer | C | OA-18, OA-30 |
| 19 | **Promised times:** answer, attendance, availability | None in the pilot; after it, what was kept there | Customers assume some | C | D5, OA-C963-03 |
| 20 | **Accessibility checked by a person** who uses a screen reader | Together with 17. A small first round of the pilot's pages costs less than a whole audit | No claim that Tropos is accessible | C | [109](109-independent-assessment-packages.md), OA-28 |
| 21 | **The name "Tropos" and the source code:** search for the mark, a notice who owns it, a written right of REAP to use the domain | A search first; then the notice in the repository | The website is public under a name that nobody has searched | C | OA-04, OA-05, OA-09 |
| 22 | **A second administrator for GitHub** | Costs nothing, takes a quarter of an hour | If one account is lost, everything stops | C, and better today | OA-C9V-02 |

## 4 · Nothing to decide now

Off on purpose, and nothing above needs them: external AI (OA-16, 17, 31), payments and real chargers, connections to manufacturers (OA-20, OA-29), e-mail (OA-19, OA-34), gateways and laboratory (OA-C9H-01 to 03), the application for drivers in
the stores (OA-35), national reporting (OA-22), drones (OA-23). Each has its place in the [full register](qa/owner-action-register.md).
Settings that a developer proposes and REAP only confirms are there as well, for example the limit after which a gateway counts as silent.

## 5 · Everything that remains, by who can do it

**S** blocks private staging, **P** the pilot, **C** customers who pay, – nothing. "Inside" says whether REAP can reasonably do it with its own people; "Free" whether it can be done before money is spent. Hours are judgements, not offers, without waiting for others.
Routine programming is not on the owner's list. What an earlier list gave to an outside developer and could be done safely in the repository was done in Stage 5.1 and 6A ([what](../CHANGELOG.md)).

### A · Christopher / REAP

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Decisions 1 to 9 of part 1 | No server, account or image exists without them | S | Take 1 to 3 first, in one sitting | 2–4 h | Yes | Yes |
| Open the accounts in REAP's name, a second administrator for each | Accounts take the longest | S | In the order of [107 §3](107-staging-readiness.md#3-accounts-and-access) | 4–8 h | Yes | The opening, yes; servers cost |
| Decisions 10 to 17: two facilities, permission, people, periods | A pilot cannot be described without them | P | With the [kit](pilot/two-facility-kit.md) | 4–8 h | Yes | Yes |
| Export one real file from a portal, with permission, and keep it outside the repository | No real file was ever read | P | One month of one facility | 1–2 h | Yes | Yes |
| Read the sentences of the reports (OA-S1-02) | They carry REAP's name | P | Take the [sample reports](samples/energy/README.md) | 2–3 h | Yes | Yes |
| Walk through the demonstration as an owner and sign the list (OA-38) | Nobody but AI has used it from end to end | – | Before the server is ordered | 2–4 h | Yes | Yes |
| Upload website and demonstration again | The public demonstration shows older figures | – | With the [checklist](qa/c9.3-website-publication-checklist.md) | 1 h | Yes | Yes |

### B · Claude Code or another software agent

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Next version of Node.js (B90) | Maintained until April 2027 | C | After the first staging, before April | 16–24 h | With an agent | Yes |
| Password not on the command line of backups (B83), account back to its owner (B84), sessions of a blocked person (B85) | Security in operation | C | Before the first customer | 20–32 h | With an agent | Yes |
| "Looked at", ending access, clock of two summaries, comments sent twice (B81, B86, B87, B89) | Found in the simulated pilot | – | Together with what the first weeks show | 20–28 h | With an agent | Yes |
| Describe the other 146 answers of the API; older screens (B27) | Easier to maintain | – | One area at a time | 120–200 h | With an agent | Yes |
| Corrections from staging, test and review | They will come | S, P, C | Keep a reserve | [111 §7](111-developer-takeover-package.md#7-remaining-work-in-engineer-hours) | With an agent and a person who reviews | – |

An agent cannot open accounts, hold secrets, accept a risk or confirm its own work.

### C · Independent software developer

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Take over: first day, one change, one rehearsal, one restore | The first person who is not an AI and knows Tropos | S | First contract, with result R1 | 32–40 h | Only with an engineer of its own | No |
| Read what the AI has written where money, rights and figures are decided | Every review so far was an AI's | P | [Where to begin](111-developer-takeover-package.md#13-what-must-be-examined-by-others) | 24–40 h | No | No |
| Be there when it stops; deputy | Nobody else can repair it | P | 1 to 2 days a month | monthly | No | No |

### D · DevOps specialist

May be the same person as C.

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Server, names, certificates, access (S1) | [111 §7](111-developer-takeover-package.md#7-remaining-work-in-engineer-hours) | S | After decisions 1 to 3 | 18–34 h | No | No |
| Database, storage, second copy, restore (S2) | Rehearsed with stand-ins only | S | `npm run preflight:staging` first | 16–32 h | No | No |
| Sign-in with the real service (S3) | Tested with invented tokens only | S | [94](94-identity-and-email-activation.md) | 16–32 h | Partly, with REAP's administrator | The settings, yes |
| Image, watching, S1 to S19 (S4, S5) | Acceptance | S | [110](110-private-staging-one-page.md) | 24–44 h | No | No |

### E · Renewable energy engineer

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Confirm the rules and limits behind the figures (OA-S1-01, OA-C108A-01, OA-C10-01) | They came from software work | P | [109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports); start with the cases worked out by hand | 16–24 h | Yes, if the person did not build it | Yes, inside |
| Confirm the sentences that a technician reads on site (OA-S2-01) | Somebody acts on them | P | With the first | 2–4 h | Yes | Yes |
| Tariffs with bills, reference yields, an emission factor with its source | None is approved; Tropos then says so and shows no verified reduction | P | From bills of the two facilities; the factor from the authority | 4–8 h | Yes | Yes |
| Compare 14 days with the portal | The only proof on real data | P | [108](108-first-pilot-review-package.md) | 8–16 h | Yes | In the pilot |

### F · Cybersecurity specialist

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Confirm or reject the assessment of `libc6` | An AI wrote it | S, only if REAP wants the exception | [Page](security/c11a-release-security-decision.md) | 2–4 h | No | No |
| Penetration test and second test | Nobody from outside has tried | C; P unless decision 17 accepts the risk | On staging, before real data | [109 §2](109-independent-assessment-packages.md#2--penetration-test); by offer | No | No |

### G · Legal and privacy professional

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Privacy notice, pilot agreement, liability, what a service company may see (OA-15, OA-S2-02) | Real names and places | P | One package, [108 §2](108-first-pilot-review-package.md) | By offer | No | No. The questions are ready |
| Periods, erasing, what a customer takes along; mark and ownership of the code (OA-04, 05, OA-C108-02, OA-C11B-01) | Contracts | C | After the first package | By offer | No | No |

### H · Physical device testers

| What | Why | Blocks | Recommended | Effort | Inside | Free |
|---|---|---|---|---|---|---|
| Field on two real telephones, outside and without a connection | Only emulated so far | P, if Field is in the pilot | [109 §4](109-independent-assessment-packages.md#4--driver-and-field-on-real-telephones); needs staging | 8–16 h | Yes | Yes, with telephones that are there |
| Energy with a screen reader and by keyboard | No person has tried | C | [109 §3](109-independent-assessment-packages.md#3--accessibility-review) | 8–16 h | Only a first look | A first look, on the public demonstration |
| Driver on telephones; gateway on a bench | Not in the first pilot | – | Later | [109](109-independent-assessment-packages.md) | Partly | No |
