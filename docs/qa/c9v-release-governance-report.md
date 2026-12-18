# C.9V · Release governance and formal version management (Package A checkpoint report)

**Scope:** Package A (C.9V) only. Merge approval has not been given, so the brief's §4 boundary applies:
- Package A is completed;
- Field and Edge decisions, contracts and plans are prepared;
- no Field or Edge code enters the release candidate;
- no repository setting, merge, tag or publication was changed or executed.

Packages B–E (C.9F.1, C.9E.1, C.9EF, C.9H) are **not started**. This report does not declare the programme complete.

## 1. Repository

| Item | Value |
|---|---|
| Branch | `release/1.0` (PR #26, draft, unmerged) |
| Starting SHA | `4c7c0f38a3d11b5c290422dea6aea6b2a3963377` (matches the brief's baseline; CI run 49976288188 7/7) |
| Final SHA, CI | Recorded in the PR #26 description (C.9V section), with the run link and each job's result |
| `main` | `e4e9e09` (20 Sep 2026); unprotected; 0 commits not in the release |
| Ahead/behind `main` | 329 → 331+ ahead, 0 behind |
| Migrations | 67 → **68** (`0068_runtime_identity.sql`, additive, `min_app_schema` 0067) |
| Versions | Ecosystem **1.0.0-rc.1** (release candidate). Components: Core API 1.0.0-rc.1, Energy/Operations/Transition/website 0.1.0, Driver 1.0.0 (iOS build 1, versionCode 1), shared/api-client 0.2.0, ui-web/design-tokens 2.0.0. OpenAPI contract 0.2.0 → **1.0.0-rc.1** (it had not followed the release) |
| Open PRs, tags | 26 open drafts (stack #1–#25 and #26); 0 tags; 0 rulesets |

Baseline verified on 17 Dec 2026: the working tree was clean, there were no changes since the stated baseline, and
there were no owner changes to incorporate.

## 2. VG-01 to VG-08 register

| ID | Finding | Result | Evidence |
|---|---|---|---|
| VG-01 | Publish gate listed 6 jobs; malware rehearsal missing | **Fixed.** One inventory, `release/required-checks.json` (7 jobs). The publish workflow embeds no list: it runs from protected `main`, reads the inventory from the tagged commit and from `main` (and `release/1.0`), and enforces their **union** plus a 7-job floor. `check-release-governance.mjs` rejects stale names, unlisted CI jobs, embedded lists and weakening against the base branch (CI checks against `origin/main` and `origin/release/1.0`). Registry publication stays inactive | `scripts/tests/c9v-release-governance.test.mjs` (13 tests), including: a run without the malware job is refused; an inventory without it is refused; a stale name is refused |
| VG-02 | Intermittent Firefox Transition navigation timeout (CI-C9R-01) | **Not reproduced; residual risk recorded; diagnostics and one hardening added** (§3) | §3 |
| VG-03 | Repository protection | **Package prepared; nothing changed.** Plan availability **not verified**: docs.github.com is unreachable from this session and the plan is not visible | [protection package](c9v-repository-protection.md) |
| VG-04 | Runtime database identity = schema owner (B40) | **Fixed** (§4) | `test/c9v-runtime-identity.test.ts` (20 on PostgreSQL 16); full suite as the runtime login |
| VG-05 | Conflicting merge procedures | **One authoritative procedure**, [docs/96](../96-release-governance-and-procedure.md). docs/18, docs/66, docs/79 and c9.4 governance carry "historical — superseded" banners | — |
| VG-06 | Version and compatibility management | **Implemented** (§6) | `npm run check:versions` |
| VG-07 | Professional report authority | **Gate unchanged and restated:** consolidation does not authorise issuing reports (docs/96 §9) | — |
| VG-08 | Historical branches and PRs | **Register prepared.** All 25 phase branches, both hand-off branches and `main` are ancestors of `release/1.0`. Nothing was closed or deleted | [branch register](c9v-branch-inventory.md) |

## 3. VG-02 · CI-C9R-01 investigation

**Frequency.** In the last 100 CI runs, the cross-browser job completed 51 times and failed 5 times:

| Failure | Count | Status |
|---|---|---|
| This defect | 2 (`9f6ea8e`, 12 Dec; `e337c06`, 17 Dec) | Open |
| Accessibility findings | 3 | Already fixed in earlier phases |

Both occurrences were:
- the **same test**: `[firefox] QA sweep: Transition, every section at 1440px`, test 7, right after the Energy 1440 px
  test;
- the **first `page.goto`** of that test;
- passed on retry. The job still failed because a flaky test fails it, which is correct.

**What was ruled out, with evidence:**

1. *Idle keep-alive socket closed by the server* (the C.9.6.1 hypothesis). On `e337c06` the gap between Firefox's last
   Transition request and the failing navigation was about 92 s, inside both Firefox's 115 s pool time and the server's
   120 s keep-alive. A raw-socket probe of the Transition server answered on reused sockets idle for 30, 60, 92, 110 and
   118 s. It closed them only after 120 s, which a client retries. Fresh, unused sockets were answered up to 130 s and
   closed with 408 after about 148 s. **Idle handling does not explain a 60 s hang.**
2. *External resources delaying `load`.* The Transition page loads only same-origin assets (bundle, CSS, self-hosted
   fonts).
3. *A navigation started by the page during load.* The app uses `history.replaceState` only.

**Remaining candidate (not proven).** The proxied `/api` calls go through the same origin, and Firefox allows six
connections per host. A Core API call that never answered held its connection **forever**, because the BFF proxy had no
upstream time limit. Several such calls could queue the page's own scripts and fonts, so `load` never fires.

**Changes (no timeout raised, no retry added, nothing re-run to obtain green):**
- **Product hardening:** the BFF proxy now bounds each Core API call: 45 s, or 135 s for uploads and imports. It answers
  504 `upstream_timeout` and logs the path. A hung upstream no longer pins a browser connection. This was a real gap
  for production users too. Test: `proxy-origin.test.mjs`.
- **Diagnostics:** when the sweep's navigation fails, the error now lists every request still pending, with its type
  and age. The next occurrence will show which of the document, a script or font, or a proxied API call hung.

**Residual risk B42:**
- Firefox-only;
- about 4% of completed cross-browser runs;
- no product behaviour involved has been observed failing.

Before branch protection makes the job required (A4): if the defect recurs, the pending-request list decides the fix.
**Owner option:** accept the residual risk, with the job staying required and a failed run re-examined (never blindly
re-run).

**Limitation:**
- Firefox is not installed in this session, and the Playwright browsers cannot be reinstalled here.
- The CI trace artifact store is outside this session's network allow-list.
- The investigation therefore used job logs and server-level probes.

## 4. VG-04 · Runtime identity

| Identity | Role in Tropos |
|---|---|
| `tropos_owner` (login) | Owns the schema; used only by the migrate job (`MIGRATION_DATABASE_URL`) |
| Runtime login (`tropos_runtime`) | API and worker. Holds `tropos_system` (inherited: DML on all tables through an explicit `system_access` RLS policy on every RLS table) and `tropos_app` **WITH INHERIT FALSE** (SET ROLE only). Owns nothing |
| `tropos_app` | The request role, unchanged; tenant isolation still applies after SET ROLE (tested) |
| `tropos_evidence_custodian` | Disposal exception, unchanged; never granted to the runtime login |
| Backup and admin | Backups run with the owner or a provider role; the provider administrator is never used by the application (unchanged) |

The runtime login **cannot**:
- create or alter tables, or drop them;
- disable RLS or triggers;
- create roles, or become the owner or a custodian;
- rewrite `schema_migrations` or audit rows;
- execute `tropos_dispose_evidence`.

PostgreSQL ignores a GRANT from a non-owner (a warning only); the test checks that the ACL is unchanged.

**Startup.** Staging and production **refuse to start** as the owner or any login with owner-like authority (CI:
`profile-smoke.mjs` proves the refusal, then starts as the runtime login). `cli.mjs verify` reports the separation, and
`migrate` verifies an up-to-date schema without DDL, so `bootstrap-admin` works as the runtime login.

**Found and fixed while doing this:**
- the runtime login first inherited the request role's 0005 `INSERT/UPDATE` grant on `schema_migrations`. Fixed with
  `INHERIT FALSE`, and the grant was revoked from `tropos_app`;
- the evidence guard's helper functions (EXECUTE restricted to `tropos_app` in 0065/0066) would have denied ordinary
  document updates on the system paths. They were granted to `tropos_system`, with a test that every function the
  request role can execute is also executable by the system role (disposal excepted).

**Verified:**
- fresh install and upgrade from 0063 through 0068 (`c963-migration-upgrade`);
- the full Core API suite on PostgreSQL 16 **as the runtime login**;
- staging-profile smoke with the runtime login (local run: all checks passed);
- backup and restore steps unchanged in CI.

**Deployment:**
- compose: the `migrate` job uses `MIGRATION_DATABASE_URL`; the API and worker use the runtime `DATABASE_URL`;
- `check-deploy` requires both, with different logins on the same database;
- rehearsal `db-init.sh` creates both;
- `managed-db-setup.sql` block E;
- provisioning for staging is OA-C9V-06.

## 5. Consolidation rehearsal (§8.1)

The rehearsal runs `scripts/consolidation-rehearsal.sh` in a disposable local worktree. Nothing is pushed.

Rehearsed against `d921f60` (tree `aa9118f3…`), with `main` at `e4e9e09`:
- 331 ahead, 0 behind;
- **14/14 checks passed by both methods**;
- the resulting tree was identical to the release tree for each method;
- the Core API bundle digest `2c254353ed99183b` was identical across two builds.

The final documentation SHA is re-run and recorded in the PR #26 description.

The first run showed one false failure in the script itself: it expected 0051 and 0052 to insert their own
`schema_compat` rows, but 0053 created that table and declares both. The rule now starts at 0053.

| Check | Squash | Merge commit |
|---|---|---|
| Divergence (main not ahead) | ✓ | ✓ |
| Tree equality with `release/1.0` | ✓ | ✓ |
| Migration inventory identical (68) | ✓ | ✓ |
| Versions, manifest, tag name `v1.0.0-rc.1` | ✓ | ✓ |
| Required-check inventory (7) | ✓ | ✓ |
| Documentation links | ✓ | ✓ |
| Licence and provenance files unchanged | ✓ | ✓ |
| Secret scan of the resulting tree; no key or `.env` files | ✓ | ✓ |
| Core API bundle reproducible (two builds) | ✓ | ✓ |
| Every migration since 0053 inserts its compatibility row (0053 declares 0051–0052) | ✓ | ✓ |
| Required CI on the resulting `main` SHA | after approved merge (A9) | after approved merge |

**Recommendation:** squash, with the source SHA and tree in the message. Keep `release/1.0` and every phase branch,
protected. The merge commit is the alternative if `main` must be audit-complete on its own (docs/96 §2, OA-C9V-04).

## 6. Version management (VG-06)

**Tooling.** Repository scripts were chosen over Changesets or semantic-release (docs/97 §4); there are no new
dependencies. `check-versions.mjs` verifies:
- SemVer validity;
- package, lockfile and manifest agreement;
- channel/version agreement;
- incompatible API-major combinations;
- the schema head, count and minimum;
- the OpenAPI fingerprint and `info.version`;
- protocol ranges and the renderer version;
- the changelog;
- Driver build numbers and identity;
- `--tag` and `--base` modes.

A new migration, an OpenAPI change or a renderer change fails the check until the manifest is reviewed.

**Build identity.** It is produced at build time (`release-record.json` now includes the tree hash, the manifest and the
required-check names). `/v1/meta` reports the ecosystem version, channel, API contract and expected schema.

**Documents:**
- CHANGELOG.md;
- docs/97 (policy: API, migrations, mobile, Edge, Field offline, support and rollback);
- docs/96 (procedure).

## 7. Field and Edge preparation (no code)

| Document | Content |
|---|---|
| [ADR-0009](../adr/0009-tropos-field.md) | Field on Core; work order authoritative; visit lifecycle; expiring least-privilege delegation for cross-organisation service; PWA first (native decision in C.9F.2); operation-based sync without last-write-wins; offline restrictions; evidence through the existing pipeline; privacy |
| [ADR-0010](../adr/0010-tropos-edge.md) | Edge read-only Node.js agent, SQLite queue, HTTPS; enrolment with an Ed25519 key and admin approval; scope from server identity; versioned profiles with verification levels; negotiated compatibility; at-least-once delivery with idempotent ingestion; source precedence; signed updates, never automatic |
| [docs/98](../98-field-edge-contracts-and-plan.md) | Migration allocation register (0069+); shared foundations; the Field permission matrix; Edge telemetry protocol 1 and Field sync protocol 1 drafts; hardware categories; the step-by-step plan |

## 8. Verification evidence (this checkpoint)

**Local checks:**
- `npm run check`: passes;
- Core API on PGlite: 1,060 passed and 37 skipped (PostgreSQL-only tests skip here);
- script tests 99;
- shared 145; Driver 78; Operations 16 + 49; Energy 4 + 15; Transition 3 + 4; website 12; API client 10.

**PostgreSQL 16, local (as the runtime login):**
- the **full Core API suite passed: 1,090 passed, 7 skipped, 0 failed** (141 files);
- the C.9V suite: 20/20;
- the first full run, before the final fixes, had 13 failures. All were owner-only test set-up (simulated tampering
  and upgrades), and those steps now run through an owner connection. Two were real findings:
  - the runtime login inherited the request role's write grant on `schema_migrations`;
  - the guard functions were not executable by the system role.

  Both are fixed in 0068 (§4).

**CI on `cda78f9` (run for the first full C.9V push): 6 of 7.** The PostgreSQL job failed in its staging-profile smoke
step with `permission denied to alter role`. Cause:
- the new `db-runtime-login.mjs` helper re-set `NOSUPERUSER` on a role that the previous step (profile smoke) had
  already created;
- PostgreSQL 16 refuses any SUPERUSER clause from a non-superuser.

This was deterministic, not a flake, and the job was not re-run. Fix: on an existing role only the password changes, and
the attributes are verified instead. It was reproduced and verified locally by running the helper against an existing
role, followed by the staging smoke in CI's order. Every test in that job had already passed, including the full suite
as the runtime login and the profile smoke's refusal of the owner login.

**Browser:** the Transition QA sweep in Chromium passed, 2/2.

**Staging-profile smoke:** all checks passed (runtime login).

**Not run here:**
- Firefox and WebKit (not installed);
- Docker jobs (CI only).

**Not claimed:**
- production readiness;
- that any GitHub setting is available on REAP's plan;
- physical, native or commercial validation.

## 9. Capability inventory

| Inventory | Count |
|---|---|
| Ecosystem (unchanged methodology and denominator) | **45 of 62** capability groups implemented, including simulated (C.9.6 report). C.9V adds governance, not capability |
| Tropos Field (new, separate) | 0 of 15 deliverables implemented (C.9F.1 list, brief §52); designed (ADR-0009) |
| Tropos Edge (new, separate) | 0 of 16 deliverables implemented (C.9E.1 list); designed (ADR-0010) |

## 10. Remaining work, separated

| Category | Items |
|---|---|
| Release blockers (Gate B) | OA-C9V-01, OA-C9V-02, OA-C9V-04, OA-C9V-05 (approval package A1–A12); B42 decision |
| Owner decisions | As above, plus OA-C9V-03 and OA-C9V-06; existing Gate C and P decisions (owner action register) |
| Hardware prerequisites | Edge reference hardware, laboratory budget, SmartLogger documentation (C.9H; none purchased) |
| Native-device prerequisites | Driver physical testing (A21); a Field native decision after the employee trial |
| Staging dependencies | Unchanged from C.9R, plus the runtime login (OA-C9V-06) |
| Pilot dependencies | Unchanged (Gate P); the first Energy pilot does **not** depend on Field or Edge |
| Deferred development | C.9F.1, C.9E.1, C.9EF, C.9H (B43–B45), after the approved consolidation |
| Commercial validation | Unchanged; no pricing or customers assumed |

## 11. Owner access (local; no hosted preview exists or was verified)

Run `npm run demo -- --open` on `release/1.0`.

| What | Where |
|---|---|
| Build check | `http://localhost:4000/v1/meta`: `build` equals the SHA, and `release` shows `1.0.0-rc.1` / `release-candidate` / schema `0068_runtime_identity.sql` |
| Experience Centre | `http://localhost:3000/start.html` |
| Energy | `http://localhost:5174` |
| Operations | `http://localhost:3000` |
| Driver | `http://localhost:8081` |
| Transition | `http://localhost:5176` |
| Report gallery | `http://localhost:5174/reports/samples/controlled/index.html` |
| Website | `npm run preview -w apps/website` → `http://localhost:4600` |

Field Mobile, Field Manager and the Edge workspace and simulator **do not exist yet**.

The Replit workspace was not updated from this session (its connector needs re-authorisation), and no preview URL is
claimed.
