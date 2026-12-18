# Agent and contributor instructions

## Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any Driver (`apps/driver`) code.

## Repository rules

- npm-workspaces monorepo: `apps/*`, `services/*`, `packages/*`. Shared types, schemas and methodologies live in `packages/shared`; never duplicate them in an app.
- Run `npm run check` before committing; add tests with every behaviour change, including a cross-tenant negative test for any new endpoint.
- Keep `docs/api/openapi.yaml` in step with routes (the contract test enforces this).
- Data honesty: unknown values are `null` and render as "—"; every reading carries source and freshness (ADR-0008).
- Never commit secrets, `.env`, real personal/customer/energy data, or the confidential business case. Fixture emails use `example.invalid`.
- No real equipment or payment connections without an authorised integration-test plan (docs/06-integrations.md). Equipment control stays disabled.
- Don't redesign the established Driver/Operations visuals; preserve the established Tropos design system (`docs/handbook/14-design-language.md`).
- Commit messages use a conventional prefix (`feat`, `fix`, `refactor`, `security`, `test`, `docs`, `release`, `chore`) and the real identity of whoever commits; never a person's identity for agent work, and no optional tool attribution (see `CONTRIBUTING.md`).
