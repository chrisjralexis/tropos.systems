# ADR-0003 · PostgreSQL with row-level security; PGlite for development
Status: accepted

**Decision.** PostgreSQL 16 is the system of record. Tenant isolation is enforced twice: in API code, and by RLS policies keyed on `app.tenant_ids`/`app.user_id`, set per transaction while running as the non-owner role `tropos_app`. Audit and ledger tables are append-only for that role. Development, Replit and unit tests use PGlite (Postgres in WASM) with the **same migrations**, and CI runs the suite on real PostgreSQL as a non-superuser.

**Consequences.** Managed Postgres (Supabase, Neon, RDS, Cloud SQL) all work. The login role must be granted `tropos_app` (`database/README.md`). Supabase's own RLS conventions (`auth.uid()`) aren't used, so the API stays portable.
