# Changelog

All notable changes to the Tropos ecosystem. The ecosystem version and every component version are recorded in
`release/compatibility.json`; the policy is [docs/97-versioning-and-release-policy.md](docs/97-versioning-and-release-policy.md).
Versions follow [Semantic Versioning 2.0.0](https://semver.org). Each release lists, where they apply: **Added**,
**Changed**, **Fixed**, **Security**, **Breaking**, **Migrations**, **Deprecated**, **Known limitations** and
**Operational validation required**.

A version here is **not** a published release until its annotated tag exists. Tags are immutable: a published tag is
never moved to another commit (a correction is a new version).

## [Unreleased]

Nothing yet. Tropos Field (C.9F.1) and Tropos Edge (C.9E.1) start on short-lived feature branches from `main` after the
approved consolidation; see docs/adr/0009-tropos-field.md and docs/adr/0010-tropos-edge.md.

## [1.0.0-rc.1] — release candidate, not tagged

Channel: release candidate. Source: `release/1.0`, draft PR #26 to `main`. Not merged, not tagged, not published and
not deployed: each of those needs REAP's separate approval (docs/qa/c9v-owner-approval-package.md). Passing CI does not
make this a stable release.

The first consolidated release of the ecosystem (Core API, Energy, Operations, Driver web, Transition, Intelligence
gateway, corporate website, Experience Centre). The full per-product scope is in
[docs/92-release-notes-1.0.0-rc.1.md](docs/92-release-notes-1.0.0-rc.1.md); the phase reports in `docs/qa/` are the
historical record of how it was built.

### Added (C.9V)
- Formal version management: `release/compatibility.json` (ecosystem and component versions, schema range, API contract
  fingerprint, protocol and renderer versions) and `scripts/check-versions.mjs`, run by `npm run check`.
- One required-check inventory, `release/required-checks.json`, used by the release gate and checked against CI by
  `scripts/check-release-governance.mjs`.
- `/v1/meta` reports the ecosystem version, channel, API contract version and expected schema.
- Development-stage governance:
  - owner-only `.github/CODEOWNERS`;
  - importable GitHub rulesets (`release/github/`), checked against the required-check inventory;
  - full-history exposure assessment (docs/qa/c9v-exposure-assessment.md);
  - release notes `release/notes/v1.0.0-rc.1.md`.

### Security (C.9V)
- VG-01: the release publication gate now requires all seven CI jobs, including the malware scanner rehearsal; it reads
  the inventory from the tagged commit and from protected `main` and enforces their union, so a branch cannot weaken it.
- VG-04: the API and worker run as a separate runtime database login that owns nothing (migration 0068,
  `tropos_system`). Staging and production refuse to start as the schema owner. The runtime login cannot alter the
  schema, disable row-level security or triggers, rewrite audit or migration history, or dispose of evidence.

### Migrations
- `0068_runtime_identity.sql` — additive (`min_app_schema` 0067). Creates `tropos_system`, grants and `system_access`
  policies. A 0067 build connected as the owner is unaffected.

### Operational validation required
- Deployments must provide two database URLs: `DATABASE_URL` (runtime login, `deploy/managed-db-setup.sql` block E)
  and `MIGRATION_DATABASE_URL` (schema owner, migrate job only). `cli.mjs verify` reports the separation.

### Known limitations
- No stable release exists. Owner acceptance, private staging acceptance, physical Driver device testing, independent
  penetration testing and manual accessibility review remain outstanding (docs/00-current-status.md).
- Live manufacturer integrations, real payments, external AI and equipment control remain disabled.
