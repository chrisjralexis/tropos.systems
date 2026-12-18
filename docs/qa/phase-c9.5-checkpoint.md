# Phase C.9.5 checkpoint

| Item | State |
|---|---|
| Baseline | `22ca61e`, 1.0.0-rc.1, migrations 0001–0058, CI 48461408875 green |
| Migrations added | `0059_energy_commissioning_basis.sql` (breaking: app and schema ship together) |
| Packages added | `@tropos/ui-web` 2.0.0 (internal); `@tropos/design-tokens` 2.0.0 |
| Commissioning bypass (exit criterion) | **Resolved**: API refuses `commissionedOn`; database trigger enforces the basis |
| Packages A–F | A baseline and plan ✔ · B Energy, Operations, Core admin ✔ · C Driver ✔ · D Transition ✔ · E ecosystem (Experience Centre, website, showcase) ✔ · F regression, docs ✔ |
| Commits | `43564b4` baseline · `de8799a` F1 · `49680c7` DS 2.0 · `53e4d81` Driver · `e8253d8` Operations · `718460d` Transition, storage, documents · `30f3f38` Energy, Experience Centre · `857f3d5` accessibility, gallery · final docs commit (see PR #26) |
| Not claimed | device testing, manual screen-reader review, WCAG conformance, IEC compliance, user research, any readiness increase from visual changes |
| Owner actions raised | OA-C95-01: decide whether commissioning evidence is mandatory per item (Tropos does not invent criteria); OA-C95-02: allow `docs.expo.dev` in the build environment's network policy so the Expo docs can be read there |
