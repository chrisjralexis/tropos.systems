# 12 · Onboarding: first day and first week

Goal: at the end of the first day you can run every product and find the code of any screen. At the end of the first week you
have made a small, reviewed change. You do not need the history of the earlier development sessions.

What has been tried on Windows, macOS and Linux: [4 · Local setup](04-local-setup.md#what-has-been-tried-on-which-system).

## 12.1 · First day

### Morning: get it running

- [ ] **Clone and look.** The commands only look and install; they change no settings.

```sh
git clone https://github.com/chrisjralexis/troposEVapp.git
cd troposEVapp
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
| All browser tests, one after the other | about 11 minutes |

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

| Day | Focus | You are done when |
|---|---|---|
| 1 | The checklist above | Everything runs; you can find a screen's code |
| 2 | **Core and data.** [6 · Security](06-security.md), [7 · Database](07-database.md); the API suite on PostgreSQL 16 ([§4.7](04-local-setup.md#47--postgresql-locally-as-ci-runs-it)); read `isolation-matrix.test.ts` | You can explain how a request becomes SQL that sees one organisation only, and when `db.sys()` is allowed |
| 3 | **Your product.** Its [guide](README.md#products), its browser tests, its limitations | You can say what the product does *not* do |
| 4 | **A small change, from test to pull request** (§12.3) | All eight checks are green |
| 5 | **Operation and release.** [9 · Deployment](09-deployment.md), [docs/96](../96-release-governance-and-procedure.md); the backup drill against a local PostgreSQL; the [risks](../64-risk-register.md) and the [open work](../qa/remaining-developer-work.md) | You know how a release, a rollback and a restore work, and what waits for whom |

## 12.3 · Your first change

Choose something from [Priority 1 of the pathway](15-developer-pathway.md#priority-1--can-start-today-small-useful), or correct a text that confused you today. Then:

1. `git switch -c fix/<topic> origin/main`
2. Write the test that fails without your change.
3. Make the change in the right layer ([5 · Development §1](05-development.md#1--workflow)).
4. Run the test, then `npm run check`; for a screen, its browser test at phone and desktop width.
5. Look at the screen yourself. Unknown values must show "—".
6. Commit with your own name and a prefix such as `fix(energy): …`.
7. Open a pull request against `main`. Say what was wrong, what you changed and how you tested it.

**Before you ask for review,** go through the list in [6 · Security §6.6](06-security.md#66--invariants-to-keep-checklist-for-reviewers).

## 12.4 · People and decisions

- **Product and commercial decisions** (providers, pilots, prices, who holds which role) belong to REAP: [owner action register](../qa/owner-action-register.md). If a decision blocks you, record it and work on something else.
- **Never yours to decide alone:** connecting real equipment or money, real data, deployment, publishing, spending, release tags, weakening a check.
- **Design.** Keep the established Tropos design ([14](14-design-language.md)). Discuss visual changes before you make them.
- **Institutions.** No government or regional body has agreed to anything. Do not imply it in code, data or text.
