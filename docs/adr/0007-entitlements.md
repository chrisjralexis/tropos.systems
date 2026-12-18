# ADR-0007 · Entitlements before billing
Status: accepted

**Decision.** Model commercial packaging as plans → products + feature flags (`packages/shared/src/entitlements.ts`, `tenants.plan_id`). Don't build metering, invoicing or subscription billing until the product is validated in beta. When billing is needed, integrate a billing provider available to Grenadian entities, rather than writing one.
