# 12 · Onboarding: first day and first week

**This is the starting point for a developer.** Every other page that a newcomer can land on leads here.

Goal: at the end of the first day you can run every product and find the code of any screen. At the end of the first week you
have made a small, reviewed change. You do not need the history of the earlier development sessions.

What has been tried on Windows, macOS and Linux: [4 · Local setup](04-local-setup.md#what-has-been-tried-on-which-system). On Windows use PowerShell and one command at a time ([why](04-local-setup.md#windows-powershell)).

**Where am I?** Five things that are easily taken for each other:

| | Started with | Data and sign-in | State |
|---|---|---|---|
| **Local demonstration** | `npm run demo`: every product, built as for a server | Invented; anybody is any account, without a password. For your computer only, **never on the internet** | Yours |
| **Development** | `npm run dev:api` and one application ([§4.3](04-local-setup.md#43--run-one-application-at-a-time)) | The same; the page changes while you type | Yours |
| **Public demonstration** | `npm run preview:public-demo` shows it here ([115](../115-public-demonstration.md)) | Recorded answers inside static files; no server, no sign-in | Online at <https://demo.tropos.systems>; the owner uploads it by hand |
| **Staging** | `npm run rehearse:staging` rehearses it here, with Docker or in parts without ([110](../110-private-staging-one-page.md)) | Invented data; real sign-in with a second factor; PostgreSQL 16 | **Does not exist yet** |
| **Production** | — | Real | **Does not exist.** The software refuses simulation, seed and development sign-in there ([20](../20-environments.md)) |

The [corporate website](products/website.md) is a sixth thing: static pages, without a connection to any product (`npm run preview -w @tropos/website`, http://localhost:4600).

## 12.1 · First day

### Morning: get it running

- [ ] **Clone and look.** The commands only look and install; they change no settings.

```sh
git clone https://github.com/chrisjralexis/tropos.systems.git
cd tropos.systems               # every command here is for this folder; in another one npm says ENOENT
node scripts/preflight.mjs      # says what is missing: Node 22, Git, disk space, busy ports
npm ci                          # exact versions from the lockfile; never `npm install` for a first set-up
```

- [ ] **Start everything:** `npm run demo`. The first start builds the applications and takes a little longer. It is ready when it prints the addresses. Stop it with Ctrl+C.
- [ ] **Open the Experience Centre:** http://localhost:3000/start.html. Its links open every product signed in as the right account. Only the Driver asks you: choose **Sign in**, then **Continue**.
- [ ] **Understand who you are.** There are no passwords. Every account is invented and ends in `example.invalid` ([list](04-local-setup.md#44--synthetic-demonstration-accounts)). Every start creates the same data again.
- [ ] **Walk four journeys,** one from each side:

| As | Do | Notice |
|---|---|---|
| Driver | Start and stop a charge, open the receipt | "SANDBOX": no money moves |
| Charge operator | Open the sessions, answer a support case | Figures say where they come from |
| Energy manager | Open a facility, then its reports | Days without data are drawn as gaps, not as zero |
| Transition viewer | Open two countries, then compare them | What cannot be compared says why |

- [ ] **Know what is not real.** Chargers, payments, vehicles, inverters and gateways are simulated. Nothing is deployed ([status](../00-current-status.md)).

### Afternoon: understand and check it

- [ ] **Read** [1 · Overview](01-overview.md), [2 · Architecture](02-architecture.md), the [ecosystem diagram](03-diagrams.md#31--ecosystem), and [`AGENTS.md`](../../AGENTS.md): the rules for everybody.
- [ ] **Run one application alone** ([§4.3](04-local-setup.md#43--run-one-application-at-a-time)). Stop the demo first. Then `npm run dev:api`, and in a second terminal `npm run dev:energy`; open http://localhost:5174.
- [ ] **Run tests, small to large:**

```sh
npm test -w @tropos/shared                                       # seconds
cd services/core-api && npx vitest run test/charging.test.ts     # one API file
cd ../.. && npm run check                                        # everything except the browser: 22 minutes
npx playwright install chromium                                  # once
npm run e2e:prepare && npx playwright test tests/e2e/energy.spec.ts --trace off
```

**How long it takes.** Measured in a fresh copy on Linux with 4 cores; a laptop or a slow connection needs more ([all measurements](../qa/phase-c10.4-report.md#5-cold-start)):

| Step | Time |
|---|---|
| `npm ci` with nothing cached | 20 seconds |
| First `npm run demo` until it is ready; later starts | 30 seconds; 11 seconds |
| `npm run check` | 22 minutes, nearly all of it the API suite |
| `npm run e2e:prepare`; the Energy browser test | 1 minute; 1½ minutes |
| All browser tests, one after the other | about 16 minutes (438 on 26 December 2026) |

The API suite prints little while it runs. [Faster, in four parts](05-development.md#5--testing-strategy).

`npm run check` must pass on a fresh copy. If it does not, that is your first finding: report it.

- [ ] **Find the code of a screen.** Take "Work orders" in Energy:
  1. The address says `#/site/<id>/maintenance`.
  2. The [Energy guide](products/energy.md#screen--code--api) names the file and the endpoint.
  3. The [API reference](reference/api.md) names the route's file; its tables are in the [data dictionary](reference/schema.md).
  4. The [codebase map](reference/codebase-map.md) says what each file is for.
  5. Or search for the words on the screen: `git grep -n "Work orders" apps/energy/src`.
- [ ] **Follow one request to the end.** Starting a charge: `POST /v1/sessions` → `modules/charging.ts` (its header lists the rules in order) → `services/charging.ts` → tables `charging_sessions`, `payments`, `ledger_entries`.

### If it does not start

The three most common causes: a busy port, an old copy, Expo started in the wrong folder. See [§4.2](04-local-setup.md#if-tropos-does-not-start) and [10 · Troubleshooting](10-troubleshooting.md).

## 12.2 · First week

Five tasks, in this order. They follow the first offering, Energy and Field, because that is what is asked of you first ([what belongs to it](../111-developer-takeover-package.md#2a-the-first-offering-from-the-inside)). Core and the other products can wait.

| Day | Task | You are done when |
|---|---|---|
| 1 | **Run it.** The checklist above | Everything runs; you can find a screen's code |
| 2 | **Be the first customer.** `npm run demo`, journey A in the Experience Centre. Then the [seventeen steps](../113-first-customer-journey.md) with an organisation of your own, by hand. Import a file you made yourself, with one mistake in it | You have an issued report whose sum you added up yourself, and a list of what you had to look up |
| 3 | **Follow a reading.** From the file to the report: `modules/energy-import.ts` → `services/energy-basis.ts` → page, chart, report. Change one number in a [reference case](../samples/energy/reference/README.md) and see which tests fail. Then [6 · Security](06-security.md), [7 · Database](07-database.md) and `isolation-matrix.test.ts`, on PostgreSQL 16 ([§4.7](04-local-setup.md#47--postgresql-locally-as-ci-runs-it)) | You can say which reading counts and why, and how a request becomes a transaction that sees one customer only |
| 4 | **Change something small,** from test to pull request (§12.3). Good first ones: what you had to look up on day 2 | All eight checks are green |
| 5 | **Break it and bring it back.** Build the image and start the rehearsal as in [110 §0](../110-private-staging-one-page.md) (`up` needs `--image`), then `accept`, `recover`, `down`; `scripts/backup-nightly.sh` against it, then damage a copy and let `restore-check.sh` find it. Read [9 · Deployment](09-deployment.md), [96](../96-release-governance-and-procedure.md), [114](../114-upgrade-from-rc4.md), the [open work](../qa/remaining-developer-work.md) | You restored a copy, and you can say what would stop a release today |

At the end of the week, give REAP one page: what works, what the documents did not answer, what you would do first.

## 12.3 · Your first change

Choose something from [Priority 1 of the pathway](15-developer-pathway.md#priority-1--can-start-today-small-useful), or correct a text that confused you today. Then:

1. `git fetch origin && git switch -c fix/<topic> origin/main`. Without `fetch` you begin on the `main` of your last visit, and nothing says so.
2. Write the test that fails without your change.
3. Make the change in the right layer ([5 · Development §1](05-development.md#1--workflow)).
4. Do you change words that a person reads? `git grep -n "<old words>"` first: browser tests and the Experience Centre repeat them, and `npm run check` does not run the browser tests.
5. Run the test, then `npm run check` (it says little for a quarter of an hour; `node scripts/test-core-api.mjs --parts 3` runs the longest part faster); for a screen, its browser test at phone and desktop width.
6. Look at the screen yourself. Unknown values must show "—".
7. Commit with your own name and a prefix such as `fix(energy): …`.
8. Open a pull request against `main`. Say what was wrong, what you changed and how you tested it.

**Before you ask for review,** go through the list in [6 · Security §6.6](06-security.md#66--invariants-to-keep-checklist-for-reviewers).

## 12.4 · Procedures, one table

| To do this | Command or page |
|---|---|
| Begin on macOS, Windows or Linux | `node scripts/preflight.mjs`, `npm ci`, `npm run demo` · [setup](04-local-setup.md) |
| It does not start | [Table of messages](04-local-setup.md#if-tropos-does-not-start), then [troubleshooting](10-troubleshooting.md) |
| Start one product: Energy, Operations, Transition, Field, Driver, gateway, website | [§4.3](04-local-setup.md#43--run-one-application-at-a-time). The Driver on a telephone: [70](../70-driver-native-testing.md) |
| Everything that a change must pass | `npm run check`; browser: `npm run e2e:prepare && npm run test:e2e` · [levels of tests](05-development.md#5--testing-strategy) |
| Change the database | A new file in `database/migrations`, never an applied one · [§7.6](07-database.md#76--migrations) |
| Release a version | [96](../96-release-governance-and-procedure.md); versions [97](../97-versioning-and-release-policy.md). Tag and publication need the owner |
| See a whole staging on one computer | [110 §0](../110-private-staging-one-page.md): `npm run rehearse:staging`, with `-- --without-docker` where Docker does not run; or step by step: build the image, then `node scripts/staging-rehearsal.mjs up --image <it>`, `accept`, `recover`, `faults`, `down` |
| Check the settings of a real staging before it starts | `npm run preflight:staging -- --env staging.env` ([110](../110-private-staging-one-page.md)); it names what a person still has to prove |
| Walk two invented facilities through three months | `node scripts/pilot-simulation.mjs`, on an empty database of its own ([outcome](../pilot/simulation-outcome.md)) |
| Deploy the first time, update, go back | [110](../110-private-staging-one-page.md); from rc.4, and when not to go back: [114](../114-upgrade-from-rc4.md); older versions: [42](../42-deployment.md) |
| Back up and restore | Try it here: [the drill of §4.7](04-local-setup.md#47--postgresql-locally-as-ci-runs-it). On a server: `scripts/backup-nightly.sh`, `scripts/restore-check.sh` · [58 §3](../58-operations-runbook.md#3--restore-procedure) |
| Something fails while it runs | [58 §7](../58-operations-runbook.md#7--when-a-part-fails) |
| Publish the website or the public demonstration | The owner does, by hand: [checklist](../qa/c9.3-website-publication-checklist.md) |
| Work with people and access | [Technical ownership](16-technical-ownership.md) |

## 12.5 · People and decisions

- **Product and commercial decisions** (providers, pilots, prices, who holds which role) belong to REAP: [on one page](../122-owner-decisions.md), all of them in the [register](../qa/owner-action-register.md). If a decision blocks you, record it and work on something else.
- **Never yours to decide alone:** connecting real equipment or money, real data, deployment, publishing, spending, release tags, weakening a check.
- **Design.** Keep the established Tropos design ([14](14-design-language.md)). Discuss visual changes before you make them.
- **Institutions.** No government or regional body has agreed to anything. Do not imply it in code, data or text.
