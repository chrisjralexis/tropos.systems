# 110 · Private staging, from nothing to running

For a developer who has never seen Tropos. One page, in the order of the work; the details are linked. **Nothing is provisioned, bought or published yet:** what the owner still has to decide is in [107](107-staging-readiness.md).
Work with synthetic data only.

**What will run.** One container image, started several times: two copies of the Core API, one worker, one web server each for Operations and Energy. If chosen: Transition, Field, the way in for gateways.
Beside them a load balancer and a malware scanner. A browser reaches only the web servers. The database, the file storage and the sign-in are services of a provider.

## 0. See it once, before any account exists

Needs Docker (Engine 25 or later, with Compose), openssl, Node.js 22 and about 6 GB of memory. Everything from outside is a stand-in; the settings are the real ones.

```bash
git clone https://github.com/chrisjralexis/tropos.systems.git && cd tropos.systems && npm ci    # main; the tag v1.0.0-rc.5 does not exist yet
npm run rehearse:staging                        # everything: image, start, acceptance, gateway, twelve failures, recovery, restart; a report; and all of it removed
npm run rehearse:staging -- --without-docker    # the part that needs no Docker: PostgreSQL 16 installed (it need not run) is enough
```

Both invent everything, touch no database or file of yours, say at once what is missing and end with a report beside the repository. **Neither is an acceptance.** What the second one leaves out stands in its report: containers, HAProxy, Traefik, ClamAV, the gateway.
Measured on 31 December 2026 without Docker: 50 checks passed, none failed, 6 were not run (the containers, and what another part of it covers), in about 9 minutes. The whole command with Docker has not been run since it was put together: its single steps run in CI with every change.

Step by step, to look around between the steps:

```bash
docker build -f deploy/Dockerfile --build-arg GIT_SHA=$(git rev-parse --short=12 HEAD) -t tropos:rehearsal .
node scripts/staging-rehearsal.mjs up --image tropos:rehearsal --profiles field,edge
node scripts/staging-rehearsal.mjs accept    # the acceptance tests of part 5, as far as one machine can
node scripts/staging-rehearsal.mjs down      # removes containers, data, passwords and keys
```

About four minutes for the image and the start, five seconds for `accept`. Behind a company proxy that opens encrypted connections, or without the Debian archive: `--network host --secret id=extra_ca,src=<certificate.pem> --build-arg HTTPS_PROXY --build-arg OS_PATCH=skip`. Such an image is marked and can never be released.

If this works, the software and these instructions fit together. What it does **not** show is in part 9. Everything below is about the accounts and the server.

## 1. Infrastructure

| | What | At least | What you need from it |
|---|---|---|---|
| Server | Ubuntu 24.04 LTS, Docker with Compose; Dokploy if REAP wants its web page | 4 virtual processors, 8 GB of memory, 80 GB of disk | Its address. Open: 80 and 443; 22 only for named addresses |
| Database | Managed PostgreSQL **16** or later with point-in-time recovery, reached from the server only, encrypted connections only | 1 processor, 2 GB, **30 connections**: up to 18 are in use (three programs, `DB_POOL_MAX=6` each), 27 with a migration, a backup and a person beside them, and the server keeps about 3 for itself. With fewer, set `DB_POOL_MAX` lower (4 needs 22). `cli.mjs verify` compares; the limit of the login (40) is in part B of the set-up file | Administrator address, certificate of the authority (CA) as a file. The administrator must be allowed to create roles and databases (`CREATEROLE`, `CREATEDB`); no superuser is needed |
| Image registry | The private package `ghcr.io/…/tropos` | — | A machine account that may **read this package and nothing else**, and its token (part 3) |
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
| Two database passwords | You make them: `openssl rand -hex 24`. One for the owner of the schema, one for the running system. Two different ones |
| Token of the registry | GitHub, machine account: a token (classic) with `read:packages` only, with an end date |
| Key of the second storage | That provider: may write, read and list in this bucket, and **not delete** |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | The storage provider: a key that can use this bucket and nothing else |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | The sign-in provider: one web application, code with PKCE |
| `ALERT_WEBHOOK_URL`, `ERROR_REPORT_URL` | The services that receive them |

At the sign-in provider register exactly these addresses. Another path is refused:

| Product | Address to return to |
|---|---|
| Operations | `https://operations.staging.<domain>/auth/callback` |
| Energy, and Transition or Field if chosen | `https://energy.staging.<domain>/`, the same for the others |

It must send `email` and `email_verified: true`, and name the second step in the claim `amr`. **Without it administrators are refused** (403 `mfa_required`), the first one as well ([94 §1](94-identity-and-email-activation.md#1-what-tropos-requires-from-an-identity-provider)). Microsoft Entra ID sends other claims, which Tropos knows: [94 §6](94-identity-and-email-activation.md#6-microsoft-entra-id).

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
npm run preflight:staging -- --env staging.env    # the computer and the settings in one list: PASS, FAIL, WARNING, OWNER ACTION, EXTERNAL VALIDATION REQUIRED
export COMPOSE="docker compose -p tropos-staging --env-file staging.env -f deploy/compose.staging.yml -f deploy/compose.dokploy.yml"
node scripts/check-deploy.mjs --env staging.env
$COMPOSE config --format json | node scripts/check-deploy.mjs --env staging.env --resolved -
```

The first line also refuses what belongs to a demonstration or a rehearsal: the mock sign-in, invented addresses, keys of tests. **Without a FAIL the settings fit together, and nothing more:** whether the database, the bucket and the sign-in work is tried in part 4, step 5.
The last line shows what Docker would really run. It has **every secret in clear text**, so it goes through the pipe and never into a file.

Fetch the image, and make sure that it is the released one:

```bash
read -rs TOKEN && printf %s "$TOKEN" | docker login ghcr.io -u <machine account> --password-stdin; unset TOKEN
IMAGE=$(sed -n 's/^TROPOS_IMAGE=//p' staging.env); docker pull "$IMAGE" && docker logout ghcr.io    # without logout the token stays on the server
docker image inspect --format '{{join .RepoDigests "\n"}}' "$IMAGE"           # the digest in the record of the release
docker run --rm "$IMAGE" node -p process.env.TROPOS_BUILD_SHA                 # the first 12 characters of the released commit
```

A digest names exactly one content: Docker refuses anything else under it. That it is the **right** one is what you compare with the record. If the record names a proof of origin: `gh attestation verify "oci://$IMAGE" --repo <owner>/<repository>`. The two images of others (balancer, scanner) have their digests in `deploy/compose.staging.yml`.
**No image of Tropos is published yet** (OA-24); until then this step cannot be done, and a staging cannot be built.

Without Dokploy: leave out `compose.dokploy.yml` and put a server for certificates in front ([`deploy/Caddyfile.example`](../deploy/Caddyfile.example)). With it: [80 §3](80-dokploy-staging-package.md#3-dokploy-instructions).

## 4. First deployment

| | Do | You see |
|---|---|---|
| 1 | `docker network create dokploy-network` (Dokploy has made it already) | A name, or "already exists" |
| 2 | Once, as the administrator of the database; the passwords are typed, not written into the command: `read -rs TROPOS_OWNER_PASSWORD; read -rs TROPOS_RUNTIME_PASSWORD; export TROPOS_OWNER_PASSWORD TROPOS_RUNTIME_PASSWORD`, then `psql -X "<administrator address, without its password>" -f deploy/managed-db-setup.sql; echo "ended with $?"`, then `unset` both | A table with five roles, `t` in each line, "roles and database are ready", **ended with 0**. With anything else stop: the line above names the reason. It can be run again |
| 3 | `$COMPOSE run --rm migrate` | `applied: 0001_…`, about four seconds |
| 4 | `$COMPOSE up -d` with `--profile field --profile edge` before `up` if chosen | After about five minutes, most of them for the scanner, all "healthy" in `$COMPOSE ps` |
| 5 | `$COMPOSE exec api node services/core-api/dist/cli.mjs verify --send-test-alert` | "all required checks passed"; "MFA" stays a WARN, because a person has to look at the provider. The alert arrives |
| 6 | `$COMPOSE exec api node services/core-api/dist/cli.mjs bootstrap-admin <e-mail>` | A link, shown once and valid for two days. Hand it over in person. The person opens it and signs in with two steps |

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

Three things, all three needed: the point-in-time recovery of the provider, versions in the bucket, and a daily copy at another provider. The daily copy, on the server, as `/etc/cron.d/tropos-backup`:

```
10 2 * * * tropos /opt/tropos/scripts/backup-nightly.sh /etc/tropos/backup.env /var/backups/tropos >> /var/log/tropos-backup.log 2>&1
```

It copies the database and the files, sends both to the other provider, reads them back and compares. When a part fails it ends with an error and an alert. **First let the settings be checked:** `node scripts/check-deploy.mjs --env staging.env --backup /etc/tropos/backup.env`. It names what is missing, a second storage at the same provider, a wrong login, and an address without quotes, and shows no value. Then run the backup by hand; the last line begins with the time and `complete:`.

`backup.env` begins as a copy of [`deploy/backup.env.example`](../deploy/backup.env.example). It has (chmod 600, or it refuses), each value **in quotes** (an address contains `&`), `DATABASE_URL` with the **owner** login, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, the two `AWS_…` keys, `ALERT_WEBHOOK_URL` (a failure is told) `BACKUP_PING_URL` (a backup that never ran is noticed) and the settings of the second storage, `OFFSITE_…`, as described at the top of `scripts/backup-nightly.sh`. Old copies on the server are removed only when `KEEP_LOCAL_DAYS` says so, and at the other provider by a rule of its bucket: how long, REAP decides.
Here `sslrootcert=` is the place of the certificate **on the server**, not the one inside the containers. Without the programs `psql`, `pg_dump` and `aws`: `PG_DOCKER_IMAGE=postgres:16`, `AWS_DOCKER_IMAGE=amazon/aws-cli` and `TOOL_DOCKER_ARGS="--network host -v /etc/tropos/pg-ca.crt:/etc/tropos/pg-ca.crt:ro"` in the same file.

These programs have to be those of PostgreSQL 16, like the server; the scripts refuse others before they write anything.

**A backup counts only after a restore**, and there are two kinds:

- **Every week, by itself:** `TROPOS_IMAGE=<digest> scripts/restore-check.sh /var/backups/tropos` restores the newest copy into a throwaway database, compares every table and file, and removes it. Best on another machine. It shows that the copy is complete.
- **Once before anybody is invited, then every month, by a person:** [58 §3](58-operations-runbook.md#3--restore-procedure) with the real provider, into a new database and an empty bucket. Only this shows that the service can be brought back, and how long it takes.

**How much room it takes:** every night copies *all* files again, not only the new ones. Files × nights kept is what both places need, with twice the files free while it runs.

**Watch the server as well,** in the same file for cron. It tells the address of the alerts about a full disk, an old or incomplete backup, parts that ended by themselves, certificates, and an API that does not answer ([58 §4](58-operations-runbook.md#4--monitoring-and-alert-thresholds-proposal)):

```
*/10 * * * * tropos /usr/bin/node /opt/tropos/scripts/server-watch.mjs --settings /etc/tropos/backup.env --backups /var/backups/tropos --project tropos-staging --hosts operations.staging.<domain>,energy.staging.<domain> >> /var/log/tropos-watch.log 2>&1
```

## 7. The way back

| | When | How |
|---|---|---|
| Go forward | The rule: a function is wrong, the data is right | Switch the function off, correct it in a new version |
| The version before | The new one does not work | Its digest in `staging.env`, then as an update **without** `migrate`. If its `/readyz` says "not ready", a migration does not allow it: do not force it |
| The copy | The data itself is damaged | [58 §3](58-operations-runbook.md#3--restore-procedure). What was recorded since is lost, so the owner decides |

On the very first deployment there is no version before: `$COMPOSE down`, and if nothing was entered yet, a new empty database. Before going back to 1.0.0-rc.4, read [114 §5](114-upgrade-from-rc4.md#5--back-or-forward); to rc.3 or rc.2, [42](42-deployment.md#from-100-rc4-back-to-100-rc3): both bring something back that must not happen.

## 8. When it does not start

The first four mistakes were made on purpose with the rehearsal of part 0 (23 December 2026): the messages are the real ones.

`$COMPOSE ps`, then `$COMPOSE logs api --tail 50`. The API refuses to start with unsafe settings and says which.

| What you see | Why |
|---|---|
| `DATABASE_URL must use sslmode=verify-full` | The end of the address is missing (part 3) |
| `unable to verify the first certificate` | `PG_CA_CERT` is the certificate of another authority, or its line breaks were lost |
| `runtime database login "tropos_runtime" is not separated from the schema owner … cannot SET ROLE tropos_app` | The set-up of the database did not end with 0 (part 4, step 2). Run it again |
| `must be able to SET ROLE "tropos_owner"` | A set-up file from before C.11A; use the one of this release |
| The check names a variable whose value in the shell "wins over the file" | A variable of the same name is set on this computer: `unset` it |
| `migrate` ends with an error | Nothing of it was kept. Read the message, do not start the API |
| No certificate in the browser | The name does not lead to the server yet, or port 80 is closed |
| Sign-in ends at the provider with an error about the address | Part 2: the exact address, with or without `/auth/callback` |
| "multi-factor authentication" after the sign-in | The provider does not send the second step in `amr` |
| Uploads stay locked | The scanner is still loading its list, up to five minutes; then its log |
| Every page answers, `/api/readyz` does not | The web servers live, the API does not: its log |

Who is called when it stops later, and what to do about each alert: [58 §9](58-operations-runbook.md#9--for-reaps-administrator-an-alert-arrived); what each failure looks like: [58 §7](58-operations-runbook.md#7--when-a-part-fails).

## 9. What the rehearsal shows, and what only the real place can show

| | Shown on one machine, with synthetic data | Shown only at the provider |
|---|---|---|
| Database | Roles, rights, migrations; set-up by an administrator who is no superuser | Its own rules for that administrator, connection limits, point-in-time recovery |
| Certificates, names | A certificate authority made for the rehearsal | The public ones, and their renewal |
| Sign-in | A stand-in for the provider | Two-step sign-in, the exact addresses, removal of a person |
| Files | A stand-in for the bucket | Encryption, versions, rights of the key |
| Backup | Made, sent, read back, restored and compared | Duration with real amounts, the second provider, the night in which it fails |
| Failure | Parts stopped on purpose | The network, the provider, and whether a person is reached |

A recovery on this machine is therefore **not** a recovery test of the service. Never enter one in the place of the other.

## 10. Who answers (to be filled in by REAP before anybody is invited)

DRAFT, NOT APPROVED. The software cannot decide these, and no name is assumed. A staging without them may run for tests of REAP's own people; no customer is invited to it.

| | Name | Reached how, and when |
|---|---|---|
| **Incident owner:** receives the alerts, decides what is done (OA-27) | open | open |
| Deputy, when the incident owner cannot be reached | open | open |
| Tells customers, and in which words | open | open |
| May restore a copy, and decides about work that is lost | open | open |
| Holds the administrator access of each account (register, part 2) | open | open |
| **Accepts the staging:** S1 to S19 seen, and the drill of part 6 done | open | date, build, result |
