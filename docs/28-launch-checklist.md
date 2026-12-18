> **Historical (Phase 3).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Launch prerequisites](handbook/13-launch-prerequisites.md) in the [developer handbook](handbook/README.md).

# 28 · Production launch checklist

> **Status (Phase 5 reconciliation):** this document gives instructions for tests that are still to be run.
> **None of the manual or device tests described here have been performed**, and no external tester has
> taken part. Automated results are the only test evidence so far (docs/phase5-completion-report.md §14).
> The beta phases are kept separate in docs/60-beta-programme.md.

Production stays **disabled** until every item is ticked and REAP signs off. Items marked ⛔ are
owner decisions or external work this repository cannot complete.

## Ownership and accounts
- [ ] ⛔ All accounts in REAP's name: hosting, PostgreSQL, object storage, IdP, secret manager, DNS,
      error reporting, alerting, Expo/EAS, Apple Developer, Google Play, payment provider, CSMS.
- [ ] ⛔ Named owners: product, technical lead, incident owner + deputy, data-protection owner.

## Security and privacy
- [ ] ⛔ Independent penetration test; all high/critical findings fixed and re-tested.
- [ ] ⛔ Privacy notice, terms, retention periods and DPIA approved by counsel.
- [ ] Open items in `docs/25-security-review.md` closed or formally accepted.
- [ ] Secrets only in the secret manager; `SESSION_SECRET`, `PAYMENT_WEBHOOK_SECRET` ≥ 32 random chars.
- [ ] CSP and security headers on every web origin (Energy hosting: SEC-11).
- [ ] `TRUSTED_PROXY_HOPS` matches the real proxy chain (verify client IP in logs).

## Infrastructure
- [ ] Managed PostgreSQL 16 with point-in-time recovery; daily `scripts/db-backup.sh`; restore drill
      with `db-restore.sh` + `db-verify.sh` passed within the last 30 days.
- [ ] At least two API instances behind a load balancer; `RATE_LIMIT_STORE=postgres`.
- [ ] Health checks wired to uptime monitoring; alerts routed to the on-call owner.
- [ ] Load test repeated on production-sized infrastructure; p95 < 300 ms at 3× expected peak.
- [ ] `TROPOS_ENV=production`: config guards pass (no dev auth, simulation off, no auto-seed).

## Integrations (each needs its own authorised test plan — `docs/06-integrations.md`)
- [ ] ⛔ Payment provider contracted; sandbox contract tests pass; QSA confirms PCI scope; live
      keys only after a supervised first transaction.
- [ ] ⛔ CSMS operational; each charger model bench-tested; offline reconciliation job built and tested.
- [ ] ⛔ Vendor connectors verified against portals for 2 weeks before data is shown as live.
- [ ] Remote energy equipment control remains disabled.

## Product
- [ ] Closed-beta exit criteria met (`docs/27-beta-handbook.md`).
- [ ] Receipts meet fiscal requirements (tax invoice format confirmed by REAP's accountant).
- [ ] Store listings, privacy labels and support contact ready; ⛔ submission approved by REAP.

## Release
- [ ] Per-release gate checklist (`docs/17-release-gates.md §7`) green.
- [ ] Rollback plan: previous image tag and database backup recorded before migration.
