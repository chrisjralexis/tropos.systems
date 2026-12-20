# Prepared pull request (not opened)

**Title:** feat: C.9I Experience Centre with Field Mobile and the Edge laboratory, guided journeys, combined Field–Edge browser test

**Base:** `main` · **Head:** `feature/c9i-ecosystem-experience`

**Submit only after** GitHub Actions capacity is restored (OA-C9I-01) and the owner approves pushing the branch
(OA-C9I-02). Every required check must then pass on GitHub; the local results below do not replace them.

---

## Summary

C.9I turns the local demonstration into a complete Tropos Experience Centre and closes the C.9EF browser-test gap.
No migrations, no version changes, no deployment changes.

### Experience Centre
- `npm run demo` also starts **Field Mobile** (:5177) and an **Edge laboratory**: synthetic Modbus simulator; a
  demonstration gateway enrolled with its own key, approved by fingerprint and mapped; its read-only agent; a local uplink
  relay (`npm run demo:edge -- offline|online|status`). `npm run demo:edge -- enrol <code>` enrols another synthetic gateway.
- The launcher checks every port it needs, prints component versions and the git revision, prepares journey fixtures
  through the API, and stops only what it started (temporary Edge data removed).
- New cards (Field, Edge, Intelligence), status pills, and five guided journeys A–E (docs/102).
- `npm run demo:smoke` checks Field personas and Edge laboratory telemetry.

### Product changes
- Field Mobile: "Submit for review" disabled with an explanation while an Edge diagnostic session is open (the server
  still refuses it); Experience Centre persona links in development sign-in.
- Energy: development deep links also accept the synthetic service manager and field supervisor.
- The demo's Core API allows 300 development sign-ins per minute (development and test only).

### Tests
- New `tests/e2e/c9i-field-edge.spec.ts`: real agent and simulator; technician session, intervention mark, closed-window
  rule, supervisor review, controlled summary with separate approval, isolation and revocation.
- Updated for intended behaviour: Operations status endpoint test and Experience Centre status test.

### Documentation
- Status, README and handbook reconciled with `main`; local QA procedure; staging preparation (Field Mobile and Edge
  ingestion are not in the staging package yet); roadmap; owner actions OA-C9I-01..03; CHANGELOG; screenshots.

## Local verification (not CI)
See docs/qa/c9i-ecosystem-experience-report.md §5 for each required job's local status.

## Not in this PR
- Staging amendments (separate infrastructure PR, OA-C9I-03).
- Design System conversions (adoption unchanged; recorded).
