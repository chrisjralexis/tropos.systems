# QA consolidation inventory

## Scope and original local history

Baseline: `6c85ae994cae441fcee36bcf19463268f9665dfd`.
Final assessed application: `d4848e9fddd743b252e5c89991856e61b3b4884a`.
The seven commits below are retained **locally**, not pushed as a chain. Their
intermediate workspace metadata is excluded by the clean publication commit.

| Local commit | Purpose |
|---|---|
| `0072a53ad9f2b545a7887c6afa34addec491e9d3` | Phase A configuration, shared proxy hardening, documentation and regressions |
| `810beb97d38c0aa6771366e770289967c2c26c12` | Phase B Experience Centre/access/status and browser-tour work |
| `aad37f236ef7e2a27290a02522c952f7c75549d9` | C.1 Core/Energy assessment, four UI corrections, fixtures and regressions |
| `8b669f1979729b66c66e64844b7af129d3160a29` | Initial local-only test-port guard; subsequent drift was not hidden |
| `63529ab6bf82002f3b0675a287da204162b201fc` | Platform checkpoint of test-port drift and local investigation notes |
| `ea12d6fa06fd92333216126e5e9a94bd13cac701` | Remove stale test external forwarding after owner preference change |
| `d4848e9fddd743b252e5c89991856e61b3b4884a` | C.2 Operations audit, five corrections and regression/evidence reports |

C.2.1 adds the handover, this inventory and the sanitised evidence JSON; removes
private host/screenshot references from public documentation; adds explicit
local-metadata/upload ignore rules. No application/backend functionality changes.
Exact final local/publication SHAs and tree identity are supplied in the approval
receipt, outside the commits whose hashes they identify.

## Full publication file inventory

All paths below differ from the exact upstream baseline. Existing test/fixture
contents remain byte-identical to the final assessed application checkout.
The public export contains no new binary or generated test-output files.

### Intentional development configuration

```text
.gitignore
.replit
.replitignore
package.json
replit.md
```

`.replit` is intentionally retained: reproducible sandbox startup, five approved
mappings, local-only test listener and existing managed workflow. It contains no
workspace identity, selected private-access setting, secret or credential. It is
not a production deployment approval. Private settings remain outside Git.

### Product fixes and portal

```text
apps/energy/src/EnergyApp.tsx
apps/energy/src/EnergyExtras.tsx
apps/energy/src/Inspections.tsx
apps/energy/src/Template.tsx
apps/energy/vite.config.ts
apps/operations/public/start.html
apps/operations/public/start.js
apps/operations/server.mjs
apps/operations/src/Template.tsx
apps/operations/src/live.ts
apps/operations/src/model/finance.ts
apps/operations/src/model/roles.ts
apps/operations/vite.config.ts
apps/transition/vite.config.ts
```

There are no Driver-source or production Core-module edits relative to baseline.
All four products remain in the monorepo; Driver/Transition/Core functionality is
retained, not rebuilt or replaced by consolidation.

### Shared security and status tools

```text
tools/bff.mjs
tools/demo-status.mjs
tools/vite-api-proxy.d.mts
tools/vite-api-proxy.mjs
```

### Tracked QA fixtures, runners and regression tests

```text
apps/operations/tests/finance.test.ts
apps/operations/tests/roles.test.ts
apps/operations/tests/server.test.mjs
packages/shared/test/energy-phase-c1.test.ts
packages/shared/test/operations-phase-c2.test.ts
playwright.phase-c1.config.ts
playwright.phase-c2.config.ts
scripts/check-docs.mjs
scripts/preview-tour.mjs
scripts/qa/core-http-fixture.mts
scripts/qa/phase-c1-core.mts
scripts/qa/phase-c2-operations.mts
scripts/tests/check-docs.test.mjs
scripts/tests/demo-status-ui.test.mjs
scripts/tests/proxy-origin.test.mjs
scripts/tests/replit-ports.test.mjs
tests/e2e/energy-phase-c1.spec.ts
tests/e2e/operations-c2-fixtures.ts
tests/e2e/operations-phase-c2.spec.ts
tests/e2e/operations.spec.ts
```

### Documentation and public-safe evidence

```text
docs/handbook/04-local-setup.md
docs/qa/claude-core-remediation-handover.md
docs/qa/phase-c1-core-energy.md
docs/qa/phase-c1-defects.md
docs/qa/phase-c1-c2-evidence-summary.json
docs/qa/phase-c2-defects.md
docs/qa/phase-c2-operations.md
docs/qa/qa-consolidation-inventory.md
docs/qa/replit-environment-assessment.md
```

## Deliberately excluded

- All three investigation-only `.agents` files: asset registry, memory index and
  test-port notes. Local copies/history are retained; they are not ancestors or
  files of the clean publication ref.
- Uploaded briefs, private-access screenshots, generated browser/log evidence,
  the screenshot gallery, temporary databases/objects, dependency/build outputs
  and local environment/credential files. Existing Git ignores are reinforced.
- Actual development hostnames, private storage identifiers/version references
  and browser capture identifiers. Historical route/viewport results remain
  documented without sharing access details.
- No real customer data or business-case attachment is included. Fixture emails
  use `example.invalid`, device serials are synthetic placeholders, numerical
  calculations are labelled synthetic. Planned-site capacities/vendor names
  already existed in the public baseline's fixture/pilot documentation; they
  are not presented as new measured customer operating data.

## Audit limits

Review covers the complete proposed baseline-to-publication diff: path inventory,
file types, added text, deterministic credential/personal-data checks, private
workspace/storage markers, history ancestry and critical proxy/configuration
changes. It is not a fresh dependency audit, penetration test or certification
of every pre-existing public baseline object.

See the separately delivered receipt for the exact inspected publication tree,
checks, file count and approval boundary. No public write has occurred.
