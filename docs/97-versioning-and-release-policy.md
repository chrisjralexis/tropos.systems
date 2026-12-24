# Versioning, compatibility and release policy (C.9V)

**Status:** policy proposal implemented in tooling. REAP owns the decisions marked **owner** in §10. Git records source
history; this policy covers what a *release* is and what it is compatible with.

Authoritative files:
- `release/compatibility.json`: the ecosystem and component versions, schema range, API contract fingerprint, and
  protocol and renderer versions.
- `release/required-checks.json`: the CI jobs every release must pass.
- `CHANGELOG.md`: the human record.

The release procedure (how a version becomes a tag and an image) is [docs/96](96-release-governance-and-procedure.md).

## 1. Semantic Versioning

Every version is [SemVer 2.0.0](https://semver.org), without build metadata:

| Change | Increment |
|---|---|
| Incompatible public contract change: API, database semantics, a protocol or a report meaning | MAJOR |
| Backward-compatible functionality | MINOR |
| Backward-compatible correction | PATCH |
| Unfinished or awaiting acceptance | Pre-release `-alpha.N`, `-beta.N`, `-rc.N` |

**Channel follows the pre-release identifier.** `scripts/check-versions.mjs` enforces this:

| Pre-release identifier | Channel |
|---|---|
| `alpha` | alpha |
| `beta` | beta |
| `rc` | release candidate |
| none | stable, or hotfix |

**CI passing never makes a version stable.** A stable release needs the owner and operational acceptance decisions in
[docs/00-current-status.md](00-current-status.md).

## 2. Ecosystem and component versions

**The ecosystem version.** It is the root `package.json` version. It names a tested combination of components; the
first was **1.0.0-rc.1**, the current one is **1.0.0-rc.5**. While the Core API defines the release, the Core API package carries the same version. Its
`/v1/meta` reports it, together with:
- the ecosystem version and channel;
- the API contract version;
- the expected schema.

**Component versions are independent** and are not forced into step:

| Component | Version at 1.0.0-rc.5 | Basis |
|---|---|---|
| Core API | 1.0.0-rc.5 | defines the release candidate |
| Energy, Operations, Transition | 0.1.0 | retained; first MINOR when their own contract changes |
| Driver | 1.0.0 (iOS build 1, Android versionCode 1) | native identity preserved (§8) |
| Website | 0.1.0 | online on `tropos.systems` since 24 December 2026; the commit counts ([106](106-website-publication-runbook.md)) |
| shared, api-client | 0.2.0 | internal libraries |
| ui-web, design-tokens | 2.0.0 | Design System 2.0 |
| Intelligence | — | inside the Core API; not separately packaged |
| Field, Edge | 0.1.0-alpha.1 | alpha; their first versions (ADRs 0009, 0010) |

Rules:
- Every workspace package must appear in the manifest with the same version as its `package.json` and the lockfile.
- A component without a package carries no version.
- A component that names an API major (`"api": "v1"`) must be one the Core API supports.

## 3. Compatibility manifest and build identity

`release/compatibility.json` holds only **committed** facts:
- versions;
- the schema head and minimum compatible schema;
- the API major, contract version and OpenAPI SHA-256;
- protocol versions (Field offline schema and sync protocol, Edge telemetry and agent: "not established" until built);
- the report-renderer version;
- the integration activation summary;
- a pointer to the required-check inventory.

**Build identity is never committed.** This avoids a commit having to contain its own SHA. At build time
`scripts/release-dry-run.sh` writes `release-record.json`, which the release workflow extends. It contains:
- commit SHA and source tree hash;
- build timestamp;
- image ID, digest after push and provenance attestation;
- CI run and attempt;
- SBOM hashes and scan result;
- a copy of the manifest, its SHA-256 and the required-check names.

`/v1/meta` returns the bundled manifest summary and `TROPOS_BUILD_SHA`.

**Changes that need a compatibility review are detected mechanically.** Any of these fails `npm run check` until the
manifest is updated, which forces the review:
- a new migration (`database.head`);
- an OpenAPI change (`api.openapiSha256`);
- a renderer change.

## 4. Tooling decision

**Repository scripts were chosen.** `scripts/check-versions.mjs` and `scripts/check-release-governance.mjs` run in
`npm run check` and in the CI `checks` job. They add no dependency and no external service.

| Option | Assessment | Decision |
|---|---|---|
| Repository scripts | Lowest complexity; checks exactly the Tropos rules (schema range, OpenAPI fingerprint, Driver build numbers, required-check floor) | **Adopted** |
| Changesets | Good for publishing many npm packages. Tropos publishes none, and it would not check schemas, protocols or native builds | Not adopted; revisit if packages are ever published |
| semantic-release, release-please | Derive versions from commit messages and create tags or releases automatically, but tag creation is an owner-approved act here (§6) | Rejected |

What the scripts verify:
- SemVer validity;
- package and lockfile agreement;
- manifest completeness;
- channel/version agreement;
- incompatible component and API-major combinations;
- schema head and count, and the oldest build that can run on it, worked out from what the migrations declare;
- OpenAPI fingerprint and `info.version`;
- protocol version ranges;
- renderer version;
- a changelog entry for the ecosystem version;
- Driver build numbers and identifiers.

Additional modes:
- `--tag vX`: the tag equals `v` plus the ecosystem version.
- `--base <ref>`: Driver build numbers increased if its version changed, and the required-check inventory is not
  weaker than the base.

## 5. Changelog

`CHANGELOG.md` has one section per version. Each section uses these headings, where they apply:
- Added
- Changed
- Fixed
- Security
- Breaking
- Migrations
- Deprecated
- Known limitations
- Operational validation required

`[Unreleased]` collects work on `main`. The phase reports in `docs/qa/` remain the detailed historical record.

## 6. Tags

- A tag is **annotated** and named `v<ecosystem version>`.
- It points at a commit on protected `main` (or, until consolidation, `release/1.0`).
- It is created only with REAP's approval.
- **Published tags are immutable.** Never move or delete one. A correction is a new version (`-rc.2`, `x.y.(z+1)`).
- The publication workflow refuses a tag that does not equal the manifest version.
- The workflow refuses any image name that already exists in the registry.

## 7. API compatibility

- The API is `/v1`, OpenAPI contract version **1.0.0-rc.5** (`info.version`).
- Within v1, changes are additive: new endpoints, new optional fields and new enum values that clients must tolerate.
- These are **breaking** and need `/v2` for that resource (never a silent change):
  - removing or renaming a field or endpoint;
  - tightening validation of existing input;
  - changing a meaning;
  - changing the type of an existing field.
- Field and Edge endpoints join `/v1` under their own path prefixes. A new product is not a reason for `/v2`.
- Deprecation:
  - announce it in CHANGELOG under **Deprecated**;
  - keep the old behaviour for at least one MINOR release and 90 days;
  - for stateful clients that cannot update immediately (Field devices, Edge gateways), use capability negotiation
    (§9, §10) rather than URL versions.

## 8. Database migrations

- Migrations are sequential, checksum-controlled, and never edited after they run anywhere.
- A correction is a new migration.
- Every migration inserts its `schema_compat` row, declaring the oldest application schema that may run against it
  (readiness fails closed otherwise).
- A semantically incompatible change is **breaking** even if the DDL is additive. Examples: a new mandatory meaning, or
  a role change that old code relies on.
- Each migration's rollback and forward-recovery note lives in its header comment.
- Rollback across a breaking migration is a backup restore, not an image rollback (docs/42).
- Parallel branches claim numbers in the migration allocation register (docs/96 §6) to avoid collisions.
- Migrations run as the schema owner (`MIGRATION_DATABASE_URL`). The API never runs them (C.9V VG-04).

## 9. Mobile builds

Each native application has its own identity, version and build numbers. Identities are never shared or reused.

**Driver** (consumer):
- bundle id and Android package `gd.reap.tropos.driver`;
- version 1.0.0;
- iOS buildNumber and Android versionCode are positive integers that increase on every native change
  (`--base` check);
- `runtimeVersion` policy `appVersion`.

**Field** (professional; when it becomes native):
- a separate identity, proposed `gd.reap.tropos.field`;
- its own version, build numbers and runtime version;
- separate EAS profiles: development, internal testing, private beta, production.

Consumer and professional builds are never mixed. **No App Store or Google Play publication is authorised.**

## 10. Edge and Field compatibility

Policies to implement with the products (ADRs 0009 and 0010).

**Edge:**
- Gateways negotiate on every connection, stating:
  - agent version;
  - hardware revision;
  - OS;
  - telemetry protocol version;
  - profile versions;
  - local schema;
  - configuration revision.
- The cloud answers with what it accepts:
  - a gateway outside the supported range is refused with an explicit reason;
  - its telemetry is never guessed at;
  - it keeps buffering.
- Supported range: at least the current and previous telemetry protocol versions. **Owner** sets the support window.
- Gateways are never forced to upgrade simultaneously.
- Automatic remote updates stay disabled until independently validated.

**Field:**
- These are versioned separately:
  - app version;
  - local storage schema;
  - offline work-package format;
  - sync protocol;
  - form versions.
- An update migrates local data in place and never discards unsynchronised observations or photographs. If migration
  fails, the old data is kept read-only and offered for export.
- An outdated client is refused by the server with a reason. Server-side authorisation always applies.

## 11. Channels, environments, support and rollback

**Channels:** development, alpha, beta, release candidate, stable, hotfix.

**Environments:** development → private staging → pilot → production.

- One immutable image digest is built once and promoted (docs/79).
- A version is never rebuilt from different source.
- Each environment records:
  - ecosystem and component versions;
  - commit;
  - digest;
  - schema;
  - configuration revision;
  - enabled integrations;
  - deployment time;
  - approving authority (docs/96 §7).

**Support:**
- The newest stable MINOR gets corrections.
- Security corrections also go to the previous MINOR for 90 days after a new MINOR. **Owner** may change this.

**Rollback:**
- To redeploy an earlier recorded digest, every newer applied migration must declare compatibility.
- Otherwise rollback is a restore plus a data-preservation plan (docs/42, docs/79 §6).
