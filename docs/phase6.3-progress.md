# Phase 6.3 progress: developer experience, documentation and codebase polish

**Branch:** `feature/tropos-phase6.3-handover`, from `0a34f32` (Phase 6.2 head; CI runs #172–173 green on all four jobs).
**Draft PR:** to be opened against `feature/tropos-phase6.2-intelligence`.

**If the session stops:** resume from the first workstream below that is not **Done**. Each one ends with a commit.

## Baseline (3 Dec 2026)

**Pull requests:** #1–#13 are open, in draft and form a linear stack (docs/66 §6). `main` is untouched.

**Code:**
- Core API: about 10.7k lines; migrations 0001–0033.
- Apps: Operations (about 6.8k lines, `OpsApp.tsx` 1,455), Driver (about 9.7k), Energy (1.6k), Transition (0.9k).
- Shared package: 2.8k lines.

**Docs:** 88 files in `docs/`, written phase by phase. There is no single current entry point:
- `docs/README.md` lists documents in the order they were written;
- `62-developer-handover.md` (Phase 5.5) and `29-developer-onboarding.md` (Phase 3) both claim to be the starting point;
- older matrices (10, 26) are superseded but not marked as historical.

**Existing generated reference:** `docs/57-reference.md` (roles, profiles, integrations, settings), checked by `npm run check`.

## Workstreams

| # | Workstream (brief §) | Status | Checkpoint |
|---|---|---|---|
| 1 | Targeted safety fixes from the independent evaluation (§8) | **Done** | WS1 commit |
| 2 | Source-code documentation of critical modules (§2), generated schema and API references | **Done** | WS2 commit |
| 3 | Developer handbook, diagrams, product guides, client → API map, documentation quality control (§3–7, §9–10) | **Done** | WS3 commit |
| 4 | README, setup, demo verification, quality gates, report, PR (§9, §11–12) | **Done** | WS4 commit |

## 1. Targeted safety fixes (§8): done

Each fix has a regression test.

| Finding | Result | Change | Test |
|---|---|---|---|
| Operations showed design samples when Tropos Core was unreachable or still connecting (live mode) | **Confirmed and fixed** | `model/live-state.ts` (`liveScreen`); `CoreUnavailable.tsx`. Live mode shows "Connecting…" or "Tropos Core is unavailable" with **no figures**, plus Try again, other roles, and a link to demo mode. Design samples appear only with `?mode=demo` | `tests/live-state.test.ts`; e2e "when Tropos Core cannot be reached…" |
| Stale data while switching organisation | **Confirmed and fixed** | The previous organisation's data is cleared on switch. `LatestOnly` makes the latest request win per role, so a slow answer for organisation A is never applied after a switch to B | `tests/live-state.test.ts` |
| Validation of payment-provider evidence | **Two gaps fixed** | (1) Evidence citing a different provider reference from the one on the payment is a discrepancy. (2) Conflicting outcomes (one record shows a capture, another shows none) block resolution until the case is escalated; from then on, only evidence recorded after the escalation decides. Earlier records stay in the history | `recon-cases` (6, on PGlite and PostgreSQL) |
| Transition monthly and annual coverage | **Edge case fixed** | `yearBasis()`: the year's basis follows generation. An annual dataset of another kind (for example year-end capacity) no longer turns nine months of generation into a "complete year". If no month has complete coverage, the note now says so instead of implying January was complete | `transition-year-basis` (4) |
| Regional time-zone assumptions | **Partly fixed; proposal for the rest** | The server's default zone now comes from one constant (`DEFAULT_TIMEZONE`, shared) in place of 13 literals. Sites and reports already use the site's own zone. The clients' display zone is still Grenada (proposal P-2 below) | typecheck, existing tests |
| Public wallet reconciliation permissions | **Owner decision** (R-49) | Proposal P-1 below | — |
| Large frontend modules | **Reviewed; no refactor this phase** | Further extraction from `OpsApp.tsx` is listed in the handbook's technical-debt section, with an approach. It is not done now: no regression net covers the design-template bindings well enough for a mechanical split | — |

### Proposal P-1: who reconciles wallet top-ups (REAP decision)

Wallet top-ups belong to the consumer organisation `ten_public`. Nobody holds `payments.refund` there, so nobody can open a reconciliation case for a top-up.

**Recommended option:** a named REAP finance role with membership of `ten_public`.
- It is limited to `payments.refund`, with read access to payments only: no driver profiles and no vehicles.
- It is granted by two platform administrators, as for support grants.
- It is audited.

**Alternative:** a time-limited support grant (the existing four-eyes mechanism) for each investigation. This is safer by default but slower.

**What to decide:** which option, and who holds the role.

### Proposal P-2: display time zone per organisation (needs approval before a second territory)

The clients format times in `America/Grenada`:
- Operations: `model/format.ts`, `live.ts`;
- Driver: `liveMapping.ts`, `AppState.tsx` (the session receipt already uses the site's zone).

That is correct while every live tenant is in Grenada. Before a tenant in another zone (docs/47), the steps are:
1. Add `timeZone` to each membership in `GET /v1/me` (from `tenants.timezone`).
2. Format with the selected organisation's zone in Operations, and with the site's zone in Driver.
3. Add tests with `America/Jamaica` (UTC−5) data.

Estimated effort: 6–10 h.

## 2. Source documentation and generated references (§2, §5, §6, §10): done

**Module headers.** Seven critical files had none: `auth/principal.ts`, `http/app.ts`, `modules/common.ts`, `modules/sites.ts`, `modules/charging.ts`, `modules/energy.ts` and the Driver's `state/AppState.tsx`. The new headers explain the model, the order of rules, and the invariants that are easy to miss. Examples:
- `hasPerm` ignores site narrowing, so `siteAllowed` is also required;
- the capability gate answers 503 before authentication;
- a literal path must be registered before a parameterised one that would match it.

The other service files already had good headers and inline comments, so nothing was added for the sake of it.

**SQL comments (migration 0034, comments only).** Every table (88) has a `COMMENT ON TABLE`. Status and unit columns whose meaning is not obvious have column comments, taken from the actual CHECK constraints.

**Generated references, checked for drift by `npm run check`:**
- `docs/handbook/reference/schema.md` (`scripts/gen-schema-docs.ts`): applies every migration to an empty PGlite and reads the catalog: comments, columns, keys, checks, unique and partial indexes, RLS policies, triggers, and the migration that created each table.
- `docs/handbook/reference/api.md` (`scripts/gen-api-docs.ts`): every operation in `openapi.yaml`, grouped by area, with the source file that implements it (220 of 220 located), plus the conventions for authentication, errors, idempotency and money.
- `scripts/check-docs.mjs`: relative links in all Markdown resolve (109 files; none broken).
- New npm scripts: `npm run docs:generate` and `npm run docs:check`.

**Defect found and fixed: `docs/api/openapi.yaml` was not valid YAML.** 129 unquoted summaries inside flow mappings broke parsing, so standard OpenAPI tools could not load the contract. The contract test only matched lines with regexes and missed it. The summaries are now quoted, and the contract test parses the file and requires a summary and responses for every operation. `yaml` is now a declared dev dependency (it was used only transitively).

## 3. Handbook, diagrams, product guides and documentation control (§3–7, §9–10): done

**`docs/handbook/`** is now the single authoritative entry point:
- **Pages 01–13:** overview, architecture, diagrams, local setup, development, security, database, integrations, deployment, troubleshooting, technical debt, onboarding, and launch prerequisites with the REAP decisions D-1 to D-10.
- **Five product guides,** each with a screen → code → API table.
- **Diagrams:** 11 Mermaid diagrams, each labelled implemented, simulated, planned or external. All 11 were rendered with `mermaid@11.4.1` in Chromium; two syntax errors were found and fixed.
- **New generated reference:** `reference/client-api-map.md` (`scripts/gen-client-map.ts`) lists, for every client file, the endpoints it calls, including calls made through the typed client's 50 methods.

**Documentation quality control:**
- `docs/README.md` now separates current, generated and historical documents.
- 26 superseded numbered documents and all earlier phase reports carry a *Historical* banner naming their current replacement. No content was deleted.
- Single sources of truth are named in the handbook index.

**Corrections found while verifying against the code:**
- The README omitted Transition and pointed at the superseded readiness matrix.
- `.env.example` lacked `CAP_TRANSITION_MRV` and `REPORTS_INCLUDE_SYNTHETIC`, and its `CORS_ORIGINS` omitted :5176.
- `.replit` did not expose Transition (5176).
- Two documentation claims were wrong:
  - the app does not *connect* as `tropos_app`; each request transaction switches to it (`SET LOCAL ROLE`);
  - the capability gate returns 503, not 404/403.

**CI gap fixed.** The CI checks job ran individual steps instead of `npm run check`, so the generated-reference drift checks (including the existing one for `docs/57`) never ran in CI. A step now runs `npm run docs:check`.

## 4. Verification, quality gates and report (§9, §11–12): done

- **Documented commands are checked.** `scripts/check-docs.mjs` now fails if an `npm run` command in the handbook or a README names a script that does not exist (it found none after the fixes).
- **Quality gates, all passing:**
  - PostgreSQL 470/470; Playwright 92/92;
  - upgrade drill from Phase 6.2 to 0034; backup drill;
  - production-profile, staging and demo smoke tests;
  - Mermaid 11/11; `npm audit` (no high or critical).
- **Sources of truth updated:** docs 63, 64, 65 and 66.
- **Report:** `docs/phase6.3-completion-report.md`.

**Next task, if resuming:** none in this phase. See §14 of the completion report (Phase 6.4).
