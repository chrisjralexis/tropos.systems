# Phase C.9.4 checkpoint: how to resume

* **Branch:** `release/1.0`. Every C.9.4 commit uses a conventional prefix and carries no tool attribution
  (`.claude/settings.json`).
* **Migrations added:**
  - 0054 home-charging log;
  - 0055 upload idempotency;
  - 0056 fleet advisory plans;
  - 0057 Transition periods and lifecycle;
  - 0058 Energy commissioning.

  Each one inserts its own `schema_compat` row (additive, minimum application schema 0053).
* **New modules:**
  - `services/core-api/src/modules/home-charging.ts`;
  - `energy-commissioning.ts`;
  - `services/fiscal-years.ts`.

  Fleet plans live in `modules/planning.ts`, and the Transition conventions and fiscal-year view in `modules/transition.ts`.
* **New tests (core):** the `c94-*.test.ts` files. Driver unit tests are in `apps/driver/test/charging-summary.test.ts`.
  The e2e additions are in `driver.spec.ts`, `operations.spec.ts`, `energy.spec.ts` and `transition.spec.ts`.
* **Privileged paths:** the inventory counts `db.sys` calls per file. Any new privileged call needs a reviewed entry in
  `docs/security/privileged-paths.json`. CI enforces this, and C.9.4 tripped it once.
* **PGlite has a single connection.** Never open a second transaction inside an open one (compute first, then write).
  This deadlocked the first fleet-plan draft.
* **Release mode in CI:** `verify-image --release` now runs in CI, so the OS-patch manifest must stay in the image.
* **Rolling restart:** HAProxy stats on `127.0.0.1:8404` inside the `api-lb` container. The script reads status column 18.
* **Open after C.9.4:**
  - owner actions OA-38, OA-03, OA-41 and OA-42, then Gate B and Gate C;
  - the engineering items in `remaining-developer-work.md` (C.9.4 column).
