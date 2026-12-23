# 110 · Private staging, from nothing to running

For a developer who has never seen Tropos. One page, in the order of the work; the details are linked. **Nothing is provisioned, bought or published yet:** what the owner still has to decide is in [107](107-staging-readiness.md).
Work with synthetic data only.

**What will run.** One container image, started several times: two copies of the Core API, one worker, one web server each for Operations and Energy. If chosen: Transition, Field, the way in for gateways.
Beside them a load balancer and a malware scanner. A browser reaches only the web servers. The database, the file storage and the sign-in are services of a provider.

## 0. See it once, before any account exists

Needs Docker, openssl, Node.js 22 and about 6 GB of memory. Everything from outside is a stand-in; the settings are the real ones.

```bash
git clone https://github.com/chrisjralexis/troposEVapp.git && cd troposEVapp && git checkout <the release tag> && npm ci
docker build -f deploy/Dockerfile --build-arg GIT_SHA=$(git rev-parse --short=12 HEAD) -t tropos:rehearsal .
node scripts/staging-rehearsal.mjs up --image tropos:rehearsal --profiles field,edge
node scripts/staging-rehearsal.mjs accept    # the acceptance tests of part 5, as far as one machine can
node scripts/staging-rehearsal.mjs down      # removes containers, data, passwords and keys
```

If this works, the software is ready. Everything below is about the accounts and the server.

## 1. Infrastructure

| | What | At least | What you need from it |
|---|---|---|---|
| Server | Ubuntu 24.04 LTS, Docker with Compose; Dokploy if REAP wants its web page | 4 virtual processors, 8 GB of memory, 80 GB of disk | Its address. Open: 80 and 443; 22 only for named addresses |
| Database | Managed PostgreSQL **16** with point-in-time recovery | 1 processor, 2 GB, 50 connections | Administrator address, certificate of the authority (CA) as a file |
| File storage | A private S3 bucket that keeps versions and accepts the request for encryption ([four conditions](78-staging-setup-guide.md#1-infrastructure-requirements)) | — | Address, region, name, a key for this bucket only |
| Second storage | At another provider, for the copies | — | Address, name, a key |
| Sign-in | An OpenID Connect provider with two-step sign-in | — | Part 2 |
| Names | `operations.staging.<domain>`, `energy.staging.<domain>`; `field.` and `edge.` if chosen | — | They lead to the server **before** the first start: the certificates depend on it |
| Alerts and errors | Two https addresses that accept a JSON message | — | Both addresses |

Which provider, and what it costs: [93](93-infrastructure-schedule-and-budget.md). REAP opens every account.

## 2. Credentials

Each one goes from where it is made straight into the settings on the server (part 3). Never into the repository, which is **public**, a ticket, a chat or an e-mail. Who holds what, and how often it changes: [register](qa/c9r-staging-runbook.md#9-secrets-and-access-register-c6).

| Setting | Where it comes from |
|---|---|
| `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET` | You make them, each its own: `openssl rand -base64 48` |
| Two database passwords | You make them: `openssl rand -hex 24`. One for the owner of the schema, one for the running system |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The storage provider: a key that can use this bucket and nothing else |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | The sign-in provider: one web application, code with PKCE |
| `ALERT_WEBHOOK_URL`, `ERROR_REPORT_URL` | The services that receive them |

At the sign-in provider register exactly these addresses. Another path is refused:

| Product | Address to return to |
|---|---|
| Operations | `https://operations.staging.<domain>/auth/callback` |
| Energy, and Transition or Field if chosen | `https://energy.staging.<domain>/`, the same for the others |

It must send `email` and `email_verified: true`, and name the second step in `amr`: administrators without it are refused ([94](94-identity-and-email-activation.md)).

## 3. Configuration

```bash
cp deploy/staging.env.example staging.env && chmod 600 staging.env    # git ignores it
```

Every line says what belongs there. Remove the lines of what is not used (e-mail, Transition, Field, gateways). Four that go wrong:

- `DATABASE_URL` is the **running** login, `MIGRATION_DATABASE_URL` the **owner**. Both end with `?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`: that is a place inside the containers.
- `PG_CA_CERT` is the text of the certificate, in one line, in quotes, with `\n` for each line break: `awk 1 ORS='\\n' ca.crt`.
- `TROPOS_IMAGE` is a digest (`…@sha256:…`), never a tag. It is in the record of the release.
- `HOST_…` is a name without `https://`; `WEB_URL_…` is the same with it.

Check it. Values are never printed:

```bash
export COMPOSE="docker compose -p tropos-staging --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml"
node scripts/check-deploy.mjs --env staging.env
$COMPOSE config --format json > resolved.json && node scripts/check-deploy.mjs --env staging.env --resolved resolved.json; rm -f resolved.json
```

Without Dokploy: leave out `compose.dokploy.yml` and put a server for certificates in front ([`deploy/Caddyfile.example`](../deploy/Caddyfile.example)). With it: [80 §3](80-dokploy-staging-package.md#3-dokploy-instructions).

## 4. First deployment

| | Do | You see |
|---|---|---|
| 1 | `docker network create dokploy-network` (Dokploy has made it already) | A name, or "already exists" |
| 2 | As the administrator of the database: `psql "<administrator address>" -v owner_password=… -v runtime_password=… -f deploy/managed-db-setup.sql` | `CREATE ROLE`, `CREATE DATABASE`, `ALTER ROLE` |
| 3 | `$COMPOSE run --rm migrate` | `applied: 0001_…`, about four seconds |
| 4 | **Once, after the first migration,** as the administrator in the database `tropos`: `GRANT tropos_system TO tropos_runtime; GRANT tropos_app TO tropos_runtime WITH INHERIT FALSE;` | `GRANT ROLE` twice. Without it the API does not start |
| 5 | `$COMPOSE up -d` with `--profile field --profile edge` before `up` if chosen | After about five minutes, most of them for the scanner, all "healthy" in `$COMPOSE ps` |
| 6 | `$COMPOSE exec api node services/core-api/dist/cli.mjs verify --send-test-alert` | "all required checks passed"; "MFA" stays a WARN, because a person has to look at the provider. The alert arrives |
| 7 | `$COMPOSE exec api node services/core-api/dist/cli.mjs bootstrap-admin <e-mail>` | A link, shown once and valid for two days. Hand it over in person. The person opens it and signs in with two steps |

**Later updates:** a copy of the database (part 6), the new digest in `staging.env`, then `$COMPOSE run --rm migrate && scripts/rolling-restart.sh && $COMPOSE up -d`. Nobody notices the change of the API; each web server is away for about five seconds.

## 5. Smoke tests

Two minutes, from another place than the server:

```bash
curl -fsS https://operations.staging.<domain>/api/readyz    # "status":"ready", the expected build and schema. Without /api the page answers, not the API
curl -fsS https://energy.staging.<domain>/healthz
curl -s -o /dev/null -w '%{http_code}\n' https://operations.staging.<domain>/api/v1/me    # 401: nobody is signed in
curl -sI http://operations.staging.<domain> | grep -i '^location: https'
```

Then sign in to Operations and Energy, open **Tropos admin → Health**, and upload a PDF to a facility: it opens after the scan, not before.

The formal acceptance is S1 to S19 with one command: [80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests). The owner decides on it.

## 6. Backup

Three things, all three needed: the point-in-time recovery of the provider, versions in the bucket, and a daily copy at another provider. The daily copy, on the server:

```bash
set -a; . /etc/tropos/backup.env; set +a      # see below; chmod 600
scripts/db-backup.sh /var/backups/tropos && scripts/objects-backup.sh /var/backups/tropos
```

`backup.env` has, each value **in quotes** (an address contains `&`), `DATABASE_URL` with the **owner** login, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, the two `AWS_…` keys, `ALERT_WEBHOOK_URL` (a failure is told) and `BACKUP_PING_URL` (a backup that never ran is noticed).
Here `sslrootcert=` is the place of the certificate **on the server**, not the one inside the containers. Without the programs `psql`, `pg_dump` and `aws`: `PG_DOCKER_IMAGE=postgres:16`, `AWS_DOCKER_IMAGE=amazon/aws-cli` and `TOOL_DOCKER_ARGS="--network host -v /etc/tropos/pg-ca.crt:/etc/tropos/pg-ca.crt:ro"` in the same file.

Then copy the folder to the second storage. **A backup counts only after a restore:** [58 §3](58-operations-runbook.md#3--restore-procedure), into a new database and an empty bucket, once before anybody is invited and then every month.

## 7. The way back

| | When | How |
|---|---|---|
| Go forward | The rule: a function is wrong, the data is right | Switch the function off, correct it in a new version |
| The version before | The new one does not work | Its digest in `staging.env`, then as an update **without** `migrate`. If its `/readyz` says "not ready", a migration does not allow it: do not force it |
| The copy | The data itself is damaged | [58 §3](58-operations-runbook.md#3--restore-procedure). What was recorded since is lost, so the owner decides |

On the very first deployment there is no version before: `$COMPOSE down`, and if nothing was entered yet, a new empty database. Before going back to 1.0.0-rc.3 or rc.2, read [42](42-deployment.md#from-100-rc4-back-to-100-rc3): both bring something back that must not happen.

## 8. When it does not start

The first four mistakes were made on purpose with the rehearsal of part 0 (23 December 2026): the messages are the real ones.

`$COMPOSE ps`, then `$COMPOSE logs api --tail 50`. The API refuses to start with unsafe settings and says which.

| What you see | Why |
|---|---|
| `DATABASE_URL must use sslmode=verify-full` | The end of the address is missing (part 3) |
| `unable to verify the first certificate` | `PG_CA_CERT` is the certificate of another authority, or its line breaks were lost |
| `runtime database login "tropos_runtime" is not separated from the schema owner … cannot SET ROLE tropos_app` | Step 4 of part 4 |
| The check names a variable whose value in the shell "wins over the file" | A variable of the same name is set on this computer: `unset` it |
| `migrate` ends with an error | Nothing of it was kept. Read the message, do not start the API |
| No certificate in the browser | The name does not lead to the server yet, or port 80 is closed |
| Sign-in ends at the provider with an error about the address | Part 2: the exact address, with or without `/auth/callback` |
| "multi-factor authentication" after the sign-in | The provider does not send the second step in `amr` |
| Uploads stay locked | The scanner is still loading its list, up to five minutes; then its log |
| Every page answers, `/api/readyz` does not | The web servers live, the API does not: its log |

Who is called when it stops later, and what each failure looks like: [58 §7](58-operations-runbook.md#7--when-a-part-fails).
