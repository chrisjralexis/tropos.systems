> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Security model](handbook/06-security.md) in the [developer handbook](handbook/README.md).

# 8 · Security, privacy and data governance

## Implemented and tested

| Control | Implementation | Test |
|---|---|---|
| Authentication | Dev HS256 (synthetic accounts, 8 h) / OIDC JWKS verification; `issuer`, `audience` and `alg` pinned | forged token → 401 |
| Environment guards | Production refuses `AUTH_MODE=dev`, `SIMULATION=on` and a missing `DATABASE_URL`; staging needs a strong `DEV_AUTH_SECRET` | `security.test.ts` |
| RBAC | 12 roles × 27 permissions (`packages/shared/src/rbac.ts`); site-level narrowing | unit + API |
| Multi-tenant isolation | Code checks **and** PostgreSQL RLS as `tropos_app` | cross-tenant command/refund/session/audit/energy tests; raw SQL without `WHERE` |
| Append-only audit | `UPDATE`/`DELETE` revoked from the app role; correlation ids | DELETE/UPDATE denied |
| Identity tables | App role can't read `users`/`memberships`; only via the privileged auth path | denied |
| Input validation | zod on every body/query; 64 KB limit | 400 tests |
| Rate limiting | Per-IP; separate sign-in limiter | 429 test |
| Security headers | `hono/secure-headers`, CORS allow-list; Operations CSP (prototype runtime needs `unsafe-eval`, removed when ported) | header test |
| Idempotency | All money/command mutations | replay + conflict tests |
| Consent | Scoped, versioned notice; revocation erases telemetry collected under it; telemetry rows require a consent | revoke test |
| Data minimisation | Ministry/utility endpoints aggregate only, suppress groups under 5, contain no identifiers | leak-scan test |
| Equipment control | No role holds `energy.control`; schema CHECK allows only monitor/recommend; control endpoint always 403 | test |
| Secrets | Never in repo or DB (`secret_ref` only); `.env*` ignored; tracked-file scanner in CI; `EXPO_PUBLIC_*` documented as public | `npm run check:secrets` |
| Dependencies | `npm audit --omit=dev --audit-level=high` in CI (currently clean; three moderate dev-tooling advisories) | CI |

## Not yet implemented (must exist before handling real data)

1. Managed IdP tenant. (MFA for privileged roles is now enforced via the OIDC `amr` claim, and session revocation and deactivation are immediate. Both are tested. See `17-release-gates.md`.)
2. Shared rate-limit store for multi-instance deployments; WAF/edge protection.
3. Encryption-at-rest confirmation and key management with the chosen host; backups with **tested restores**; point-in-time recovery.
4. Secrets manager (`secret_ref` scheme) for vendor credentials; credential rotation.
5. Structured logging with PII redaction, central log retention, alerting.
6. Retention jobs (proposed: raw telemetry 13 months, vehicle location 30 days, audit 7 years — **confirm with counsel**); data-subject access/erasure workflows.
7. Named owners for the incident-response outline in `17-release-gates.md`, plus a breach-notification procedure.
8. Independent penetration test and threat-model review before Phase 4.
9. Payments: provider-hosted fields/checkout only (PCI DSS SAQ-A scope), verification of signed webhooks, reconciliation. Never touch card numbers.

## Sensitive data map

| Data | Risk | Treatment |
|---|---|---|
| Driver location & vehicle telemetry | Tracking of individuals | Consent-gated, scoped (location is a separate scope), coarse, short retention; never in aggregate reports |
| Government fleet data | Security of officials/police | Restricted sites hidden from public discovery (API mode); fleet location needs explicit grant |
| Household / commercial consumption | Occupancy and business inference | Tenant- and site-scoped; aggregation thresholds for utilities |
| Financial transactions | Fraud, PCI | Integer ledger, idempotency, audit; no card data |
| Infrastructure status & vulnerabilities | Targeting chargers/inverters | Operator-only; command endpoints audited; no control paths for energy assets |
| Cross-organisation sharing (host ↔ operator, REAP ↔ client) | Over-disclosure | Explicit host/manager memberships; host sees only hosted-site revenue (tested) |

## Regulatory position (requires legal review)

- **Grenada Data Protection Act No. 1 of 2023** — assented and gazetted in May 2023. Public sources conflict on whether a commencement order has brought it into force. It covers lawful basis, sensitive data, notice and choice, retention, security, data-subject rights, and an Information Commission. Its scope reaches processing that uses Grenadian equipment or networks. **Action:** confirm commencement and obligations with Grenadian counsel. Design to its principles now, as the code does.
- **Regional expansion:** Barbados (Data Protection Act 2019), Jamaica (Data Protection Act 2020) and Saint Lucia (2011) have their own regimes. Check per territory before launch and keep data residency configurable.
- **Payments:** ECCB and acquiring-bank requirements, PCI DSS, consumer-protection and e-transactions law. VAT invoicing requirements (TIN, invoice numbering) must be confirmed with an accountant: live-mode receipts are labelled "not a tax invoice" until then.
- **Government reporting:** methodology (emission factors, the ICE baseline) needs ministry sign-off before publication.

Sources: Grenada Parliament, *Data Protection Bill 2023*; UWI Data Protection resources (Grenada); Bank of Saint Lucia commentary on commencement status. These are research inputs, not legal advice.
