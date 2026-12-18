# Development programme: Phases C.2.2 to D (standing brief, condensed)

This file lets a new session continue without the full owner brief. The owner's brief (6 December 2026) is the authority; this is a faithful summary.

## Roles and direction

- Claude Code is the primary development environment: backend, frontend, functional and browser testing, polishing, commercial readiness and developer documentation.
- Replit is kept for independent acceptance testing and demonstrations.
- **Products:** Tropos Operations, Energy, Driver, Transition, and Tropos Core. Tropos Systems is the ecosystem and the proposed legal identity.
- Preserve product names, visual identity and working functionality. No unnecessary redesign or rewrite.

## Sequence

1. **C.2.2: Core remediation.**
   - A: financial integrity (C2-FIN-01);
   - B: licensing and commercial controls (COMM-01..03, C2-LIC-01..03), including public network vs private fleet depot, the Transition catalogue review, and trial policy left for the owner;
   - C: provenance (DATA-01);
   - D: fleet onboarding (C2-WF-01), with the harness using real registration;
   - E: security follow-up (identity, isolation, privileged MFA, OIDC, revocation, invitations, public-data ingestion), with real PostgreSQL RLS and concurrency.
2. **C.3: Tropos Driver** functional, technical and UX assessment. Read the exact Expo v57 docs first (AGENTS.md). Journeys:
   - registration and account;
   - charging;
   - wallet and payments;
   - vehicle connectivity;
   - mobile experience;
   - native readiness (document what needs devices or credentials; browser tests do not prove native readiness).

   Deliver `phase-c3-driver-report.md` and `phase-c3-defects.md`.
3. **C.4: Tropos Transition** technical, functional and methodological assessment:
   - national and regional tracking (capacity vs generation penetration kept distinct);
   - NDC/MRV (no double counting);
   - public-data governance;
   - government workflows;
   - regional expansion through the territory configuration;
   - cross-platform aggregates.

   Deliver `phase-c4-transition-report.md` and `phase-c4-defects.md`.
4. **C.5: Ecosystem integration and UX**: cross-platform workflows, UI/UX polish with shared tokens where suitable, reliability, and Playwright across all products at desktop, tablet and mobile sizes. Deliver `phase-c5-ecosystem-report.md` and `phase-c5-defects.md`.
5. **D: Commercial readiness**, only after the earlier gates are assessed:
   - D.1 onboarding per customer type (assisted vs self-service);
   - D.2 SaaS operations (no invented prices or policies);
   - D.3 deployment readiness (no provisioning or public deployment);
   - D.4 developer handover with an effort estimate.

## Rules for every microphase

1. Establish the baseline.
2. Reproduce the issue.
3. Find the root cause.
4. Make the smallest durable fix.
5. Add regression tests.
6. Run the checks.
7. Review the code.
8. Update the docs.
9. Commit.
10. Record the next step.

Classify every feature as one of:
- implemented and independently tested;
- implemented but partially tested;
- prototype or simulated;
- blocked by external dependencies;
- not implemented.

## Non-negotiable constraints

- Preserve all products and the Replit QA corrections.
- Tenant and financial integrity.
- None of these: real payments, live equipment control, real customer data, secret disclosure, public deployment, arbitrary redesign, duplicate architecture, invented data or evidence, unsupported readiness claims.
- No merge to main, no force-push. Commit in small increments, push to the development branch and keep draft PRs.
- Run `git add -A && npm run check` before each commit.
- Every new endpoint needs a cross-tenant negative test and an OpenAPI entry.
- Every new `db.sys(` needs an entry in `docs/security/privileged-paths.json`.
- Never edit applied migrations.

## Continuity files (keep current at every checkpoint)

- `development-progress.md`: branch, commit, results, next action.
- `consolidated-defect-register.md`: every defect and decision.
- `remaining-developer-work.md`: what a human team still needs to do, with estimates.
