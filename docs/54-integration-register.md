# 54 · Integration verification register (Phase 5)

> **Superseded (C.9.0).** The current integration register is [82](82-api-guide-and-integration-register.md); the code-level source remains `packages/shared/src/integration-register.ts`. This page is kept as Phase 5 history.

Every external integration has one entry in `packages/shared/src/integration-register.ts`. The entry
records:
- a verification level;
- the evidence that justifies the level;
- the blocker to the next level.

The current table is generated into **docs/57 §3**.

Endpoints:
- `GET /v1/integrations/register`, for platform admins;
- Operations → Integrations & jobs → "Integration verification register".

## Levels (ordered)

| Level | Meaning | Evidence required to claim it |
|---|---|---|
| Planned | Designed; nothing runs against it | Design note |
| Synthetic contract tested | Client or adapter tested against a fake built from our understanding | Automated tests in CI |
| Official specification reviewed | Built to the vendor's own published specification, read by a developer | Spec version and date in the doc; code reviewed against it |
| Vendor sandbox tested | Exercised against the vendor's sandbox or test account | Recorded test run, account type, date |
| Real equipment verified | Read from REAP's real equipment or account under an authorised test plan | Signed test record (docs/06), parallel-run comparison where applicable |
| Approved for production | REAP has approved production use | Written REAP approval, linked from the entry |

## Enforcement

- When `TROPOS_ENV=production`, enabling an integration connection whose register entry is below **Approved for production** is refused (`modules/integrations.ts`, tested in `test/integrations.test.ts`).
- Capability modes (docs/52) add a second gate:
  - `payments=live` and `telematics=live` are refused by configuration in this release;
  - `charging=live` requires the CitrineOS adapter;
  - nothing ever falls back to simulation in production.
- Only one integration is approved today: **CSV import**. It is Tropos-owned and covered by validation, provenance and permission tests.

## Raising a level

1. Do the work that produces the evidence in the table above.
2. Change `level`, `evidence` and `blocker` in the register in the same pull request, and link the evidence.
3. `Approved for production` needs a REAP approver named in the pull request. Code review alone is not approval.

Never raise a level to make a deployment start.
