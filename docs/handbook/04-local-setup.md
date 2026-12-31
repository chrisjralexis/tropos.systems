# 4 · Local setup, configuration and running the ecosystem

## 4.1 · Prerequisites

- **Git**, Node.js **22** (`nvm use 22`) and npm 10 or later; about 4 GB of free disk.
- Nothing else is needed for development: the API uses embedded **PGlite** and seeds synthetic data on start.
- **Optional:**
  - PostgreSQL 16, to run the API and tests as CI does (§4.7);
  - Docker with Compose, for the image and the [rehearsal of staging](../110-private-staging-one-page.md) only;
  - a browser for the browser tests: `npx playwright install chromium`;
  - Expo Go or a simulator, for the Driver on a device ([docs/70](../70-driver-native-testing.md)).

```sh
git clone https://github.com/chrisjralexis/tropos.systems.git   # main is the current build
cd tropos.systems
node scripts/preflight.mjs                      # looks only; says what is missing
npm ci                                          # exact versions from package-lock.json
# No .env is needed. `npm run demo` ignores database, cloud, mail, IdP, AI and connector settings from your shell
# (C.9.3 isolation); for `npm run dev` the defaults also work without one.
```

### What has been tried on which system

**Verified** means: run from a clean copy on a computer of that kind, with the commands of this handbook, and recorded (GitHub Actions; for Linux also the rehearsals of a [first day](../qa/phase-c10.4-report.md)). **Not tested** means that the instructions were written with care and nobody has recorded trying them.

| Task | Linux (Ubuntu) | Windows (Server, Windows PowerShell) | macOS (Apple silicon) |
|---|---|---|---|
| `preflight`, `npm ci` | Verified | Verified | Verified |
| `npm run demo`: all products, every Experience Centre link, the Edge laboratory | Verified | Verified | Verified |
| Stop it with Ctrl+C | Verified | **Not tested** | Verified |
| Each application alone ([§4.3](#43--run-one-application-at-a-time)) | Verified | Verified | Verified |
| `npm run build`; the checks for secrets, versions, documents, generated references and types | Verified | Verified | Verified |
| Tests of the scripts and of every workspace except Core | Verified | Verified | Verified |
| Tests of Core | All, on PGlite and PostgreSQL 16 | Charging, isolation, Edge and API document (56 tests); the others **not tested** | As on Windows |
| `npm run e2e:prepare` and the browser tests | All | Two files in Chromium; the others **not tested** | As on Windows |
| PostgreSQL scripts, backup and restore, containers ([§4.7](#47--postgresql-locally-as-ci-runs-it)) | Verified | **Not tested.** They need `bash`: use WSL 2 | **Not tested** |
| Compiling the Driver | Android | — | iOS (simulator, unsigned) |
| A person on an ordinary desktop | Not recorded | **Not tested** | The owner has used it; not recorded |

Evidence: Linux, every CI run and the rehearsals. Windows and macOS, [run 51171210101](https://github.com/chrisjralexis/troposEVapp/actions/runs/51171210101) of 22 December 2026 ([what it found](../qa/phase-c10.5-report.md#5-windows-and-macos)). To repeat it: Actions → "Developer tasks on Windows and macOS" → Run workflow. It is not a required check. The start on Windows is also checked whenever a start-up file changes.

`npm run check` runs all the checks above in one go, with every Core test. On Windows and macOS its parts were run one by one. If you are the first to run all of it there, please report what differs. On Windows, WSL 2 with Ubuntu gives you the Linux way.

## 4.2 · Run the whole ecosystem (recommended)

```sh
npm run demo
```

The command:
- builds what is needed;
- exports the Driver for the web on the first run (about half a minute);
- starts every app, prints the URLs, component versions and git revision, and checks each one is healthy;
- starts the **Edge laboratory** (C.9I): the synthetic Modbus simulator, a demonstration gateway enrolled and approved by fingerprint, and its read-only agent;
- prepares journey fixtures through the API (a customer-approved delegation and a visit assigned to the field technician).

**Stop it with Ctrl+C.** It stops only the processes it started.

**If a port is busy**, the demo lists it and exits without killing anything and prints the command that shows which program holds it.

| App | URL | Notes |
|---|---|---|
| **Experience Centre** | http://localhost:3000/start.html | Guided journeys through every product; links sign you in as the right synthetic account (in the Driver: **Sign in**, then **Continue**) |
| Tropos Operations | http://localhost:3000 | production server (`apps/operations/server.mjs`); `?mode=demo` shows the labelled design samples |
| Tropos Energy | http://localhost:5174 | |
| Tropos Transition | http://localhost:5176 | |
| Tropos Driver (web) | http://localhost:8081 | the web export of the mobile app; best at phone width |
| Tropos Field Mobile | http://localhost:5177 | installable web app for technicians; best at phone width |
| Edge laboratory | loopback only | `npm run demo:edge -- offline\|online\|status`; `npm run demo:edge -- enrol <code>` for another gateway |
| Tropos Core API | http://localhost:4000 | `/healthz`, `/readyz`, `/v1/meta` |

Smoke-test the demo without leaving it running: `npm run demo:smoke`. It checks that every Experience Centre link resolves, every persona can sign in (including Field), and the Edge laboratory delivers telemetry. The journeys are described in [docs/102](../102-c9i-demonstration-journeys.md).

**Resetting the demonstration.** The demo's database is in memory (PGlite, no `PGLITE_DIR`), and every start re-seeds the same synthetic data. To reset everything (sessions, payments, imports, cases), stop with Ctrl+C and run `npm run demo` again. The "Reset demo" button in Operations' demo mode (`?mode=demo`) resets only that screen's design samples. Demonstration identities (development sign-in) exist only when the API reports `authMode: dev`; staging and production refuse them.

**`npm run dev`** (`scripts/dev-all.mjs`) is the lighter alternative: Core API, Energy, Transition and Operations, without the Driver.

### Windows (PowerShell)

Install [Node.js 22 LTS](https://nodejs.org) and [Git](https://git-scm.com/downloads), open a **new** PowerShell window, then run one line at a time:

```powershell
git clone https://github.com/chrisjralexis/tropos.systems.git
cd tropos.systems
node scripts/preflight.mjs
npm ci
npm run demo
```

Open http://localhost:3000/start.html. Stop with Ctrl+C.

- If PowerShell says that `npm.ps1` cannot be loaded because running scripts is disabled, type `npm.cmd` instead of `npm` (`npm.cmd ci`, `npm.cmd run demo`). No security setting needs to change.
- Windows PowerShell does not accept `&&` or `NAME=value command`. Run the commands on separate lines, and set a variable with `$env:NAME='value'`.
- What has been tested on Windows and what has not: [table above](#what-has-been-tried-on-which-system).

### If Tropos does not start

| What you see | Why | What to do |
|---|---|---|
| `Unable to resolve "../../App" from "node_modules/expo/AppEntry.js"` | Expo was started in the repository root (`npx expo start`). Until November 2026 the Driver was there; it is now in `apps/driver` | Stop it with Ctrl+C. Run `npm run demo`, or `npm run dev:driver` for the Driver alone. Close the old browser tab |
| "Expo was started in the repository root" | The same, with a current copy | The same |
| `npm run demo` stops at "Building Operations… failed" on Windows, with `null null` | A copy from before this was corrected (C.10.2) | Update, as below |
| Screens or products are missing (Field, Edge) | An old copy, for example the branch `release/1.0` | Update, as below |
| The Driver page shows an earlier version, or an error that names a file which exists | Expo's cache | `npm run web -w tropos-driver -- --clear`; for the demo `npm run demo -- --rebuild` |
| A port is in use, `EADDRINUSE`, "Port 5174 is already in use" | Usually an earlier start that still runs | Ctrl+C in its window. `node scripts/preflight.mjs` names the program; nothing here stops one it did not start |
| `ENOENT … package.json`, `Cannot find module '…/scripts/preflight.mjs'`, `npx canceled due to missing packages … "expo@…"`, or `npm ci can only install with an existing package-lock.json` | You are in the folder above, or in another one | `cd tropos.systems`: the folder that holds `apps`, `services` and `package.json`. Do not install an older npm, as the message suggests |
| `tsx: not found`, `vite: not found` | The packages are not installed | `npm ci` in the root of the repository |
| `EPERM` or `EACCES` with `…/tsx-…/….pipe`; "Local sockets are not allowed here"; "The temporary folder … cannot be written" | A sandbox or a security program refuses `tsx`, which runs the TypeScript files, a local socket or the temporary folder | `node scripts/preflight.mjs` says which, and what to do. One file without a socket: `node --import tsx <file>` |
| `Missing script: "dev:energy"` (or another one) | The command was started inside `apps/` or `services/` | Start it in the root |
| "Node.js … is too old" | Some packages need 22.13 or later | `nvm install 22`, a new terminal, `npm ci` once more |
| `database does not answer: ECONNREFUSED` | `DATABASE_URL` is set in the terminal and leads nowhere | `unset DATABASE_URL` (PowerShell: `Remove-Item Env:DATABASE_URL`) for the built-in database, or start PostgreSQL ([§4.7](#47--postgresql-locally-as-ci-runs-it)) |
| `npm ci` speaks of moderate advisories and of `npm audit fix` | Tools that build the Driver; none of them is in the image of the server. CI refuses high and critical ones | Nothing. `audit fix` changes the lockfile that everything was tested with |
| "ALERT payments.reconcile … unbalanced" in a new demo | One of the invented payments is wrong on purpose, so that there is something to find | Nothing |

**Update an old copy** (your own changes are kept; Git refuses if they are in the way):

```sh
git checkout main
git pull --ff-only
npm ci
node scripts/preflight.mjs
```

`node scripts/driver-web-check.mjs` starts the Driver, checks that it is built from `apps/driver`, and stops it. If something still fails, send the output of that command and of `node scripts/preflight.mjs`; neither prints a password or a key.

## 4.3 · Run one application at a time

Start Core first, then the app you need, in separate terminals.

| Command | Starts | Port |
|---|---|---|
| `npm run dev:api` | Core API with reload (`tsx watch`) on PGlite, auto-seeded | 4000 |
| `npm run dev:operations` | Operations, Vite dev server | 5175 (dev) — `npm run start -w tropos-operations` serves the production build on 3000 |
| `npm run dev:energy` | Energy, Vite dev server | 5174 |
| `npm run dev:transition` | Transition, Vite dev server | 5176 |
| `npm run dev:field` | Field Mobile, Vite dev server | 5177 |
| `npm run dev:driver` | Driver for the web (`expo start --web`) | 8081 |
| `npm run simulate -w @tropos/edge-agent` | Edge: the synthetic inverter | 15020 |
| `npm run preview -w @tropos/website` | Corporate website | 4600 |

- The Vite dev servers proxy `/api` to `TROPOS_API_PROXY` (default `http://localhost:4000`).
- To enrol an Edge gateway by hand, see [the Edge guide](products/edge.md). `npm run demo` does it for you.
- The Driver uses bundled demo data unless `EXPO_PUBLIC_TROPOS_API_URL` is set: `EXPO_PUBLIC_TROPOS_API_URL=http://localhost:4000 npm run dev:driver` (in PowerShell: `$env:EXPO_PUBLIC_TROPOS_API_URL='http://localhost:4000'; npm run dev:driver`).
- Expo sends usage statistics to its maker (`cdp.expo.dev`). `EXPO_NO_TELEMETRY=1` switches that off.
- Driver on a phone or simulator: `npm run start -w tropos-driver`. For real answers on a phone, Core has to be reachable: `HOST=0.0.0.0 npm run dev:api`, in a network that you trust; see [docs/70](../70-driver-native-testing.md) and the versioned Expo documentation.

## 4.4 · Synthetic demonstration accounts

In demo and development, sign in by choosing an account; there are no passwords. Every address is on `example.invalid`, and none is a real person.

| Account | Role | Product |
|---|---|---|
| `driver.demo@example.invalid` | driver | Driver |
| `fleet.driver@example.invalid`, `shuttle.driver@example.invalid` | driver (fleet vehicle assigned) | Driver, Operations (fleet driver) |
| `operator@example.invalid` | charge_operator (REAP) | Operations: operator |
| `finance.controller@example.invalid` | charge_operator (REAP), the second person for reconciliation | Operations |
| `operator.green@example.invalid` | charge_operator (another operator; for isolation tests) | Operations |
| `fleet.manager@example.invalid` | fleet_manager | Operations: fleet |
| `org.admin@example.invalid` | org_admin (government fleet) | Operations: organisation |
| `ministry@example.invalid` | gov_analyst | Operations: ministry |
| `host@example.invalid` | site_owner | Operations: site owner |
| `admin@example.invalid`, `admin2@example.invalid` | platform_admin (two, for four-eyes approvals) | Operations: platform |
| `energy.manager@example.invalid` | energy_manager | Energy |
| `facilities@example.invalid` | energy_owner (client) | Energy |
| `engineering.reviewer@example.invalid` | energy_manager; approves what another person prepared | Energy: reports, commissioning |
| `technician@example.invalid` | om_technician (one site) | Energy |
| `field.technician@example.invalid` | field_technician (REAP) | Field Mobile |
| `field.supervisor@example.invalid`, `service.manager@example.invalid` | field_supervisor, service_manager (REAP) | Energy: Field work |
| `transition.contributor@example.invalid` (utility), `transition.regulator-data@…`, `transition.stats-data@…`, `transition.ministry-data@…` | contributor per agency (Grenada, synthetic) | Transition |
| `transition.reviewer@example.invalid` | reviewer (Grenada) | Transition |
| `transition.publisher@example.invalid` | publisher (Grenada) | Transition |
| `transition.viewer@example.invalid` | viewer (Grenada) | Transition |
| `transition.fourcountries@example.invalid` | programme officer: viewer in Grenada, Barbados, Saint Lucia and Jamaica | Transition: four dashboards and the comparison |
| `transition.{barbados,saintlucia,jamaica}@example.invalid`, with `-reviewer` or `-data` before the `@` | publisher, reviewer and contributor of each country | Transition |
| `transition.islanda@example.invalid`, `transition.islandb@example.invalid` | officers of the fictional Islands A and B | Transition |
| `transition.regional@example.invalid` | regional analyst | Transition: regional view |

**Source of truth:**
- commercial accounts: `packages/shared/src/fixtures/ecosystem.ts`;
- Transition accounts: `packages/shared/src/fixtures/transition.ts`.

## 4.5 · Configuration

You need no settings for development. If you want to change one:

| How | Command |
|---|---|
| One value, once | bash: `LOG_LEVEL=debug npm run dev:api` · PowerShell: `$env:LOG_LEVEL='debug'; npm run dev:api` |
| Many values | Copy `.env.example` to `.env`, change it, then `npx tsx --env-file=.env services/core-api/src/server.ts` |

**Nothing reads a file called `.env` by itself.** `npm run demo` also ignores database, cloud, mail, identity, AI and connector
settings of your shell on purpose. `.env.example` names every setting with a comment; the generated list with types and limits is
in [docs/57 §4](../57-reference.md). A name without a value (`NAME=`) counts as not set.

| Setting | Development default | Notes |
|---|---|---|
| `TROPOS_ENV` | development | `test` in the test harness; `staging` and `production` refuse demo shortcuts |
| `DATABASE_URL` | empty = PGlite in memory | Set `PGLITE_DIR` to keep the PGlite data between restarts |
| `AUTH_MODE` | dev | `oidc` with `OIDC_*` outside demo |
| `DEPLOYMENT_PROFILE`, `CAP_*` | sandbox | Capability matrix in [docs/57 §2](../57-reference.md). `CAP_TRANSITION_MRV=live` turns Transition on outside the demo profiles |
| `AUTO_SEED` | on | Synthetic seed; refused in staging and production |
| `REPORTS_INCLUDE_SYNTHETIC` | on in demo, off elsewhere | Refused in production |
| `OBJECT_STORAGE` | local (`.data/objects`) | `s3` for any S3-compatible private bucket |
| `TROPOS_API_URL` | http://127.0.0.1:4000 | Used by the web servers (`server.mjs`) to reach Core |

**Never put a secret in `.env.example`, a `EXPO_PUBLIC_*` variable or the repository.** `npm run check:secrets` scans for them.

## 4.6 · Database: migrate and seed

| Command | Does |
|---|---|
| `npm run db:migrate` | Applies `database/migrations/*.sql` in order, in the database of `DATABASE_URL` or `PGLITE_DIR`. **With neither, it runs in memory and keeps nothing**, and says so. Each is recorded with a checksum, and start-up refuses an edited applied migration |
| `npm run db:seed` | Loads the synthetic fixtures (demo and development only) |
| `npm run db:preflight -- postgres://…` | Read-only checks before migrating an existing database (exit 1 = stop) |

The API applies migrations at start-up; with `AUTO_SEED=on` it also seeds. **Never edit a migration that has been applied or pushed; add a new one.**

## 4.7 · PostgreSQL locally, as CI runs it

You need a PostgreSQL **16** server on port 5432, and its programs `psql`, `pg_dump` and `pg_restore` in the same version. Install
the package of your system, or use the image that CI uses:

```sh
docker run --rm -d --name tropos-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16   # stop it with: docker stop tropos-pg
export PGPASSWORD=postgres                                                                  # synthetic, for this machine only
```

Row-level security is enforced only for a non-superuser, so create a non-superuser owner, then run the API suite:

```sh
psql -h localhost -U postgres -c "CREATE USER tropos_owner PASSWORD 'devpass' CREATEROLE;"
psql -h localhost -U postgres -c "CREATE DATABASE tropos_test OWNER tropos_owner;"
TEST_DATABASE_URL=postgres://tropos_owner:devpass@localhost:5432/tropos_test npm test -w @tropos/core-api
```

Migration 0005 creates the non-login role `tropos_app`. The API connects with the owner login and switches to `tropos_app` inside every request transaction, so RLS applies.

**Backup and restore drill.** It needs two new, empty databases. It starts Core with synthetic data on the first, uploads documents,
saves database and files, restores both into the second and compares them:

```sh
psql -h localhost -U postgres -c "CREATE DATABASE tropos_drill_src OWNER tropos_owner;"
psql -h localhost -U postgres -c "CREATE DATABASE tropos_drill_dst OWNER tropos_owner;"
node scripts/backup-drill.mjs postgres://tropos_owner:devpass@localhost:5432/tropos_drill_src postgres://tropos_owner:devpass@localhost:5432/tropos_drill_dst
```

- The last line must begin with `backup drill: database and files restored and verified`. It takes less than a minute.
- To repeat it, drop both databases and create them again: a restore into a database that holds tables is refused.
- Without the PostgreSQL programs, put `PG_DOCKER_IMAGE=postgres:16` in front (Linux only: it uses the host's network). The scripts need `bash`: on Windows, use WSL 2.

## 4.8 · Replit

`.replit` installs reproducibly with `npm ci` and starts the existing demo with
`DATABASE_URL` and `PGLITE_DIR` excluded from that process. The **Tropos private
demo** workflow uses the same isolation and exposes these ports:

**Access check before starting on Replit:** open Tools & files → Networking and
confirm that **Private preview** is enabled. Development authentication permits
synthetic administrative personas; a synthetic-data banner is not an access
control. Do not start or share the demo if private access is unconfirmed. Do not
publish the demo. See the [Replit assessment](../qa/replit-environment-assessment.md)
for this workspace's current verification status and outstanding checks.

| Local port | External port | App |
|---|---|---|
| 3000 | 80 | Operations and the Experience Centre |
| 5174 | 3001 | Energy |
| 4000 | 3002 | Core API |
| 8081 | 3003 | Driver (web) |
| 5176 | 4200 | Transition |
| 5177 | 8000 | Field Mobile |

The Edge laboratory (synthetic simulator 15020, uplink relay 4010, control 4011) listens on loopback only and is never exposed. Use `npm run demo -- --no-edge` to skip it.

Open the webview on port 3000, at `/start.html`. **Use a private preview only: synthetic data, not for public deployment.**

The Experience Centre detects a Replit preview address and links to the external ports above. A test (`scripts/tests/replit-ports.test.mjs`) keeps `.replit`, the Experience Centre and this table in step.

**Replit testing:**
1. Confirm Private preview is enabled, then use the Run button to start the
   **Tropos private demo** workflow. It uses in-memory PGlite, so restarting
   discards synthetic changes rather than modifying an attached database.
2. Open the webview on port 3000 at `/start.html`.
3. Use the links there. Transition opens on external port **4200**. Port 3004 is not a port Replit exposes; it was tested and failed in the owner's private workspace, then replaced.
   - The port test also checks that every external port is one Replit supports.
4. Each app shows "Back to the Experience Centre" when the development sign-in is used. In Driver (web) it is at the bottom of the Account screen.
5. The portal shows per-product reachability, Core readiness, application
   versions and the source commit (including an uncommitted-changes warning).
   These checks do not certify every product feature.
6. While the workflow runs, use `npm run demo:preview-check` to verify its
   actual links in Chromium. The command writes ignored screenshots and a
   JSON matrix under `generated-artifacts/tropos-preview/`.
7. Driver's web preview stores sign-in tokens in memory only. After a browser
   refresh use **Sign in → Continue** again. Do not weaken token storage to
   make this preview appear permanently signed in.

**Public data on Replit:**
1. Upload the approved `worldbank-snapshot.json` into the workspace at `data/public-local/worldbank/`. This folder is gitignored and never committed.
2. Verify it: `sha256sum` must print `1db648fb…3781` (docs/public-data/README.md).
3. Restart the workspace. The demo seed loads it at every start.
4. Open "Public data · Grenada" from the Experience Centre.

Without the file, the Public data section says that nothing is cleared, and the synthetic scenarios work as before.

**What you will see (Phase 6.7.3):**
- Population, GDP and electricity access show their values.
- The five IEA-derived series are listed as **references without values**, because commercial display is not confirmed (docs/public-data/licensing-matrix.md).
- NASA POWER solar resource (Energy, tab "Solar resource") and third-party chargers (Driver list; Operations "Public charging context") show explained empty states. Their sources are AMBER, and no live data has been retrieved.

**Importing the snapshot into a disposable database** (PostgreSQL, for checking counts without touching the demo):
```
createdb tropos_qa_public                     # any throwaway database
export DATABASE_URL=postgres://<owner>@localhost:5432/tropos_qa_public
npm run db:migrate -w @tropos/core-api
npm run public-data:ingest -w @tropos/core-api -- "$PWD/data/public-local/worldbank/wdi-2026-11-11.json" \
  --expect-sha256 1db648fbbd342b5f56407ca3138b239b6863a637d952981078fa9fb9f9d93781
```
- **Use an absolute path:** the npm workspace runs the command from `services/core-api`.
- **Expected result:** first run inserts 2,912; a re-run reports 2,912 unchanged; a wrong `--expect-sha256` is refused.
- **Nothing is exposed automatically:** what users may see is decided per indicator by the licence policy, not by the import.
- **Discard the database** when done (`dropdb tropos_qa_public`).
- **Never commit the file:** `npm run check` refuses public-data files whose publication is not cleared.

## 4.8a · Reviewing the ecosystem without a developer (Phase 6.4)

This is for REAP staff who want to look at every product and try the journeys themselves. Everything runs on the real application builds; there is no separate mock application.

**On your own computer** (needs Node 22.13 or later and the repository):

1. `npm ci` (once, and after an update).
2. `npm run demo`. Wait until it prints "ready" with the list of addresses.
3. Open http://localhost:3000/start.html. Choose a product; it opens signed in as a synthetic account (in the Driver: **Sign in**, then **Continue**). The page also shows whether each product answers, its version and the source revision.
4. Stop with Ctrl+C.

The addresses work **only on the computer running the demo**: since Stage 5 it listens on that computer alone, because whoever reaches it can sign in as anybody without a password. For a phone or a second computer in a network that you trust: `HOST=0.0.0.0 npm run demo` (PowerShell: `$env:HOST='0.0.0.0'; npm run demo`), then the address of your computer instead of `localhost`. The same `HOST` works for `npm run dev`, `npm run dev:api` and the other single starts.

**On Replit (a private preview):** import the repository into a **private** Repl and press Run. `.replit` runs the same `npm run demo`. Open the webview, then `/start.html`. The preview address belongs to that Repl. Keep the Repl private: the data is synthetic, but the sandbox has development sign-in, which lets anyone with the address act as any demonstration account.

**What to check** (each item is also covered by an automated browser test):

| Check | How |
|---|---|
| Every product opens | Each product on the page: Driver, Operations, Energy, Transition, Field, and platform administration |
| Links go to the right place | Each card and guided journey opens its own screen and role |
| Refresh and Back | Reload any Operations screen: it stays on the same screen. Back returns to the previous screen |
| Phone width | Narrow the browser window to phone width: no sideways scrolling; the Driver is designed for it |
| Synthetic data is labelled | Operations: the data notice reads "Sandbox · Tropos Core" (and "Demonstration" in `?mode=demo`). Driver: sandbox payments are marked SANDBOX. Energy: simulated readings carry the quality "simulated" and their source. Transition: synthetic datasets are marked SYNTHETIC. Nothing is presented as official statistics |
| External services | Payments, chargers, vehicles and inverters are **simulated**, and the screens say so (for example "Sandbox: the refund goes through … the simulated provider"). `/api/v1/meta` lists the simulation flags |

**Automated equivalent:** `npm run e2e:prepare && npm run test:e2e` builds every app and runs the browser tests. `npm run demo:smoke` starts the demo, checks every Experience Centre link, and stops.

**Showing it to someone outside REAP:** send them to the [public demonstration](../115-public-demonstration.md), or share your screen. Never publish the address of this sandbox: whoever has it is an administrator.

## 4.9 · Common problems

See [10 · Troubleshooting](10-troubleshooting.md). The most common are:
- a busy port (§4.2);
- a Driver web export that is out of date (`npm run demo -- --rebuild`);
- PGlite data from an older branch (delete `PGLITE_DIR`).

The tests and the demo use the same ports: stop one before you start the other.
