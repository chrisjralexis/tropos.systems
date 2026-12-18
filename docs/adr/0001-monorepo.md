# ADR-0001 · npm-workspaces monorepo
Status: accepted · 2026-11-29

**Context.** Driver lived at the repo root on `main`; Operations on a separate branch; Energy had no code. All three must share one data model and API contract.

**Decision.** One repository with npm workspaces: `apps/*`, `services/*`, `packages/*`. The Driver moves to `apps/driver` unchanged (git history preserved with `git mv`); Operations to `apps/operations`. No Turborepo/Nx yet.

**Consequences.** A contract change, its API implementation and every client change land in one PR, and CI checks them together. Expo resolves workspace packages without extra Metro config (verified). Revisit build orchestration once CI exceeds ~10 minutes.
