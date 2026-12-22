# 15 · What to work on next

A prioritised way through the open work, for a developer who has just taken over. **The register stays the authority:** each item has
its number there, with its history ([remaining developer work](../qa/remaining-developer-work.md)); decisions have theirs in the
[owner action register](../qa/owner-action-register.md). This page only orders them and says how you know that you are done.

**Who can do it**

| Mark | Meaning |
|---|---|
| **Dev** | A developer can finish it alone, with the usual review and the eight checks |
| **Owner** | Needs a decision, an account or money from REAP first. Prepare it; do not start it |
| **Expert** | Needs somebody who is not a software developer, a real device or a real place |

"Tests" names what must be added. Everything also needs what [5 · Development](05-development.md) always asks: `npm run check`, the browser tests of the product, another organisation refused.

## Priority 1 · Can start today, small, useful

Good first tasks. Nothing here waits for anybody.

| Item | Problem → done when | Where | Tests | Who |
|---|---|---|---|---|
| **B49** | Why Core refused a gateway's health report is only visible on the gateway → Energy shows the last reason and its time | `modules/edge.ts`, a column on `edge_gateways` (migration from 0084), `EdgeConnectivity.tsx` | API: a refused report is kept for its own gateway only; browser: the reason is shown | Dev |
| **B50** | A queue damaged twice before the first report reports only the second → both are reported | `services/edge-agent/src/queue.ts` | `edge-agent/test/delivery.test.ts`: two damages, one report each | Dev |
| **B25** | A facility cannot be closed → it can, with a reason and a date; it leaves the portfolio's figures and stays readable | `modules/energy.ts`, `domain/energy.ts`, `PortfolioWorkspace.tsx`, a migration | History unchanged; no new data accepted; reports of earlier periods still work | Dev; ask the owner for the wording |
| **B39** | After a replaced inverter there is no new acceptance → the replacement opens a commissioning record for that device | `modules/energy-commissioning.ts`, `Commissioning.tsx` | Two people; the old record is untouched | Dev |
| **B29** | Files without a record are found only when somebody looks → a nightly **dry run** that alerts and deletes nothing | `modules/storage-reconcile.ts`, `services/engine.ts` | Runs once a night with two workers; deletes nothing | Dev; the owner agrees to the alert |
| **B51** | `npm run check` and the browser tests were never run on Windows or macOS → tried, differences corrected, table in [04](04-local-setup.md#what-has-been-tried-on-which-system) updated | `scripts/`, `.github/workflows/windows-start.yml` | The workflow itself | Dev with that computer |

## Priority 2 · Can start today, larger

Do these in slices that can each be merged.

| Item | Problem → done when | Where | Tests | Who |
|---|---|---|---|---|
| **B27, B33** | Older screens repeat colours and tables in place; the organisation dashboard is unchanged since the prototype → each reworked screen uses `@tropos/ui-web` | `apps/operations/src/views`, `apps/energy/src/Template.tsx` | A view model with tests; sweep at eight widths; compare screenshots by eye | Dev |
| **[11 §11.2](11-technical-debt.md#112--code-structure)** | One class and one context hold most of Operations and the Driver → screens can be changed independently | `OpsApp.tsx`, `live.ts`, `AppState.tsx` | Behaviour unchanged; more view models with tests | Dev |
| **[11 §11.3](11-technical-debt.md#113--behaviour-contracts-and-tools)** | Large parts of the API document have no schema → answers are described and checked | `docs/api/openapi.yaml`, `openapi-schemas.test.ts` | Real answers against the schema | Dev |
| **Expo 58** | The Driver is one version behind → updated and built | `apps/driver` | Unit and browser tests, both native builds, then a phone (A21) | Dev, then Expert |
| **B24** | Expected yield uses a fixed value → expected from measured or satellite irradiation, with its source | `domain/energy.ts`, `modules/energy-services.ts`, `public-data/nasa-power.ts` | Worked examples from the standard | Dev, checked by a solar **Expert**; a licence for satellite data is an **Owner** matter (B4) |
| **B41** | The maintenance view adds up in memory → in the database, with pages | `modules/portfolio-maintenance.ts` | 100,000 work orders; same figures as before | Dev, when a customer comes near 50,000 |

## Priority 3 · Before anybody outside REAP uses it

The order is that of the [staging package](../78-staging-setup-guide.md). Most of the waiting is for accounts, not for code.

| Item | Problem → done when | Where | Tests | Who |
|---|---|---|---|---|
| **A6, A13** | No environment exists → a private staging passes the acceptance steps | `deploy/`, [docs/67](../67-deployment-runbook.md) | `cli.mjs verify`, `rehearsal-checks.mjs`, backup drill on that provider | **Owner** (OA-09 to OA-14), then Dev |
| **A18, B52** | Images of proxy and scanner have known findings → current digests chosen when the machine is built | `deploy/compose.*.yml` | Scan recorded | Dev; the risk is an **Owner** decision (OA-42) |
| **A1, A9** | Sign-in was tested against a pretend provider only → the chosen one works, with a second factor | configuration only | The staging steps for sign-in, refresh, removal | **Owner** (OA-13), then Dev |
| **A4** | No message is sent → invitations arrive; failures are seen | `services/messages.ts` | One approved invitation; bounce handling | **Owner** (OA-19), then Dev |
| **A10** | No image is published → published once, from the tested archive | `deploy/publish-image-workflow.example.yml`, [docs/96](../96-release-governance-and-procedure.md) | The release gate | **Owner** (OA-24) |
| **A7** | Nobody independent has attacked it → tested, findings corrected | everywhere | One test for each finding | **Owner** and **Expert** (OA-21) |
| **A11, A20** | Accessibility was only checked by tools → a person with a screen reader has done the eleven journeys | [test package](../qa/c9.1-accessibility-test-package.md) | Findings become browser tests | **Expert** |
| **A8, A21, B22** | The Driver has never run on a real phone → tested on both systems | `apps/driver`, [docs/70](../70-driver-native-testing.md), [docs/104](../104-mobile-readiness.md) | The written script | **Owner** (OA-35), then Dev with phones |

## Priority 4 · Waits for a decision or a partner

Prepare, but do not build ahead of the decision: the rules would be guessed.

| Item | What is missing | Then |
|---|---|---|
| **A2** Payments | Provider and contract (D-4) | Adapter against its test account ([08 §8.3](08-integrations.md#payment-providers)), settlement import, a reconciliation of unknown outcomes. Then an **Expert** for card security |
| **A3** Chargers | A charging back-end on staging and one charger on a bench | [docs/48](../48-csms-integration.md), step by step. **Physical** |
| **B18** More solar brands; Huawei live | The manufacturer's document and one account per brand (OA-20, OA-29) | One adapter each, then two weeks beside the manufacturer's portal |
| **Edge on real equipment** | Laboratory, gateway hardware, the register document for the firmware (OA-C9H-01 to 03) | [docs/100](../100-c9h-edge-laboratory-plan.md). **Physical** |
| **Field trial** | Permission for a trial with employees (OA-C9H-01 to 03) | [docs/99](../99-c9h-field-employee-trial.md) |
| **B5** Vehicle data | Provider; which vehicles can report at all | Adapter behind the consent model |
| **B19** AI | Budget, provider, evaluation (OA-16, OA-17, OA-31), an engineer's review of the statements (OA-C10-01) | [docs/105 §6](../105-intelligence-evaluation.md#6-what-must-happen-before-a-real-model-is-used) |
| **B36, B37, B38** Approval matrix, response times, retention | REAP's policies (OA-C963-01 to 03) | One to three days each; the database is prepared |
| **B1, B2, B3, B17, A5** Host agreements, planned sites, catalogue, resumed sessions, trials | One decision each (register) | Small |
| **B13, B16, B58** Losses, contributions between products, more fuels in Transition | An institution's data, method or factor | Never choose a factor yourself |
| **B8** Help and contact in the Driver | Channel and hours | Half a day |

## Priority 5 · Only when it hurts

B20 (indexes for very large fleets), B35 (deleting files on S3, after the provider has been checked), B42 (Firefox: count the runs, see the register), B7 (referrals and figures from the car).

## How to keep this useful

When you close an item: update the **register** first, then remove the line here. When you find something new: a number in the register, and a line here only if it changes what comes next.
