# Tropos Systems: branding foundations and proposed domain architecture (for Phase 6.8)

**Status:**
- "Tropos Systems" is the working commercial identity, subject to formal trademark clearance.
- The website uses `tropos.systems` since 24 December 2026. The owner said on 24 December 2026 that it is held within the owner's group. The rest below are proposals. Beside the website nothing is configured, and nothing is legally cleared, and nothing in the code points to these domains; the website takes its address as a build setting ([docs/106](../106-website-publication-runbook.md)).

## What Phase 6.7.3 changed (reversible)

**`packages/shared/src/brand.ts`** is the one place for:
- the ecosystem name and the proposed tagline (*Intelligence. Integration. Transformation.*);
- product names, descriptions and page titles;
- `ecosystemUrl()`, which uses a configured HTTPS URL when given and otherwise the environment-aware development default.

**Page metadata:**
- Operations, Energy and Transition carry an `application-name` and a `description` naming Tropos Systems.
- The Experience Centre title and description carry the ecosystem name and tagline.

A test (`services/core-api/test/brand.test.ts`) keeps the HTML in step with `brand.ts`. It also checks that no default or link uses a proposed domain.

**Not changed, on purpose:**
- layouts and visual identity;
- the repository name;
- npm package scopes (`@tropos/*`);
- database tables;
- native app identifiers;
- authentication callback URLs;
- DNS and public websites.

## Proposed domains

| Domain | Proposed role |
|---|---|
| `tropos.systems` | Primary: product applications and API |
| `tropos.systems.com` | Secondary: redirect to the primary, and brand protection |

## Proposed sub-domain layout

To decide in Phase 6.8, after trademark clearance and purchase.

| Sub-domain | Serves | Notes |
|---|---|---|
| `tropos.systems` (`www.` sends there) | Corporate website | Static; separate from the apps; no customer data |
| `ops.tropos.systems` | Tropos Operations | OIDC callback registered per environment |
| `energy.tropos.systems` | Tropos Energy | |
| `transition.tropos.systems` | Tropos Transition | Government tenants may need a separate deployment or region |
| `app.tropos.systems` or deep links | Tropos Driver (web) | Native apps keep their store identifiers |
| `api.tropos.systems` | Tropos Core API | CORS limited to the app origins above |
| `id.tropos.systems` | Identity provider (if self-hosted) or a CNAME to the managed IdP | |
| `status.tropos.systems` | Status page | Hosted separately from the platform |
| `staging-*.tropos.systems` | Staging equivalents | Never indexed (`noindex`); access-controlled |

## Before any of this is used

1. Trademark clearance for "Tropos Systems" in the target markets.
2. Purchase both domains under the company's registrar account, with registry lock and DNSSEC where offered.
3. For each environment, set the app URLs in deployment configuration (not in code). Register the OIDC redirect URIs per app and environment at the identity provider.
4. Issue TLS certificates (automated renewal). Set HSTS on the primary only after every sub-domain serves HTTPS.
5. Point `tropos.systems.com` at the primary with a permanent redirect.
6. Update CSP, CORS and cookie domains together. Re-run the security headers test and the end-to-end suite against the new origins.
