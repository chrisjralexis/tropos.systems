# Database

PostgreSQL 16 schema for Tropos Core. Plain SQL migrations, applied in order by `services/core-api/src/db/migrate.ts` and tracked in `schema_migrations`.

```sh
npm run db:migrate   # apply pending migrations (DATABASE_URL or PGlite)
npm run db:seed      # migrate + load synthetic fixtures (refused in production)
npm run -w @tropos/core-api db:reset   # drop + recreate public schema (dev only)
```

- `0005_rls.sql` creates the role `tropos_app`. The API's login role must be able to `SET ROLE tropos_app`: the migrator runs `GRANT tropos_app TO CURRENT_USER`, which needs `CREATEROLE` or a superuser. If your managed host forbids it, have the DBA run the grant once.
- **Never run the API as a superuser in staging/production.** Superusers bypass RLS. CI runs the suite as a non-superuser owner to prove isolation.
- New migration: `NNNN_description.sql`, forward-only, idempotent where practical. Add RLS policies for any tenant-owned table in the same migration and a cross-tenant test.
- Conventions: [docs/standards/DATA-STANDARDS.md](../docs/standards/DATA-STANDARDS.md); model: [docs/03-data-model.md](../docs/03-data-model.md).
