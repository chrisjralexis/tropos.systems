# Contributing to Tropos

Tropos is owned by Renewable Energy Asset Performance Ltd. (REAP), Grenada. This guide is for REAP staff and for
professional teams REAP engages. [`AGENTS.md`](AGENTS.md) holds the engineering rules every contributor follows, whether a
person or a development tool.

New here: [first day and first week](docs/handbook/12-onboarding.md). How a change gets from a branch to `main`:
[development workflow](docs/handbook/05-development.md#1--workflow).

## Before you commit

- Run `npm run check` (secrets, scripts, generated references, documentation checks, types and all unit and API tests).
- Add tests with every behaviour change, including a cross-tenant negative test for any new endpoint, and keep
  [`docs/api/openapi.yaml`](docs/api/openapi.yaml) in step with the routes. Regenerate the references with `npm run docs:generate`.
- New migrations are additive where possible and insert their own `schema_compat` row
  ([compatibility policy](docs/qa/c9.3-schema-compatibility-matrix.md)). Never edit an applied migration.

## Commit messages

Use a conventional prefix and a plain subject line. The body says what changed and why.

| Prefix | Use for |
|---|---|
| `feat` | New behaviour a user or integrator can see |
| `fix` | A defect correction |
| `refactor` | Internal change with no behaviour change |
| `security` | A security fix or hardening |
| `test` | Tests only |
| `docs` | Documentation only |
| `release` | Release preparation (versions, manifests, notes) |
| `chore` | Tooling, dependencies, housekeeping |

A scope in brackets is welcome, for example `feat(driver): …` or `fix(core): …`.

Commits are made under the real identity of whoever makes them. Never commit under another person's name, and never
add someone as a co-author who did not take part.

## AI-assisted development (internal disclosure)

Much of Tropos up to release 1.0.0-rc.1 was written in AI-assisted development sessions (Claude Code), directed and
reviewed by REAP. This is recorded, not hidden:

- Commits made by the development agent carry the agent's own identity (`Claude <noreply@anthropic.com>`), never a
  person's. Commits up to C.9.3 also carry `Co-Authored-By` trailers and session links; those are historical records and
  are kept (see [`docs/qa/c9.4-repository-governance.md`](docs/qa/c9.4-repository-governance.md)).
- From C.9.4 the optional promotional attribution is switched off in [`.claude/settings.json`](.claude/settings.json)
  (`attribution.commit`, `attribution.pr` and `attribution.sessionUrl`). The disclosure lives here and in the release
  manifest instead.
- AI-assisted work is held to the same standard as any other: tests, review, and REAP approval before release.

## Third-party notices and design provenance

Keep every third-party licence and copyright notice ([`docs/07-dependencies-licensing.md`](docs/07-dependencies-licensing.md)).
The `design/` folder holds the original design prototypes that the Tropos design system
([`docs/handbook/14-design-language.md`](docs/handbook/14-design-language.md)) is built from. Its folder name and provenance
notes are kept as a record of where the designs came from.

## Pull requests

- Branch from `main`; open the pull request against `main`. Keep it small enough to review in one sitting.
- All eight required checks pass on the last commit and the branch is up to date before it is squash-merged.
- A failing or flaky check is investigated. Never weaken a test, raise a timeout or renew a screenshot to hide it.
- Say what was wrong, what changed and how it was tested. Say what was **not** tested.

## Confidential material

Never commit secrets, `.env` files, real personal, customer or energy data, pricing, or the confidential business case.
Fixture e-mail addresses use `example.invalid`.
