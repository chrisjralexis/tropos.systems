> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Overview](handbook/01-overview.md) in the [developer handbook](handbook/README.md).

# 1–3 · Executive overview, products and inventory

## Executive overview

Tropos is REAP's integrated energy-and-mobility software platform, starting in
Grenada and designed to extend across the Eastern Caribbean. It joins three
user-facing products on one shared backend, so a hotel with rooftop solar, a
battery and EV chargers is **one facility** across all three products, and a
fleet vehicle is **one record** whether seen by its driver or its fleet manager.

This repository moves Tropos from design prototypes to an engineered foundation:
a typed shared domain model, a multi-tenant PostgreSQL schema with database-level
isolation, a working API that every app uses, simulated integrations behind real
interfaces, and automated tests that run in CI. It is ready for a professional
team to build on and for **controlled sandbox beta testing** with synthetic data.
It is **not** ready for real chargers, real money or real customer data. The
sections below say exactly what is missing.

## Products and user groups

| Product | Users | Form factor | Primary jobs |
|---|---|---|---|
| **Tropos Driver** | Private EV owners, fleet drivers, tourists/renters, taxis, workplace chargers | iOS/Android (Expo), web | Find a charger, check compatibility & price, start/monitor/stop, pay, receipts, vehicle & consent |
| **Tropos Operations** | CPOs, fleet managers, government departments, site owners, hotels, enterprises, utilities, REAP/Tropos admins | Web | Network & charger management, sessions, commands, tariffs, refunds, fleet readiness, budgets, national reporting, audit |
| **Tropos Energy** | Residential/C&I solar owners, developers, installers, asset managers, O&M contractors, utilities, REAP technical staff | Web | Multi-brand monitoring, KPIs, alarms, underperformance, work orders, reports, future energy management |
| **Tropos Core** | All of the above (indirectly) | API + database | Identity, tenancy, permissions, registries, telemetry, sessions, billing, consent, audit, integrations |

## Application inventory (state found → state now)

| App | Found at start | Now |
|---|---|---|
| Driver | Expo app on `main`, 26 screens, fully mocked, no tests | Moved unchanged to `apps/driver`; shares the site registry with the API; optional **live mode** against the Core API (real session lifecycle and pricing); honesty fixes; unit + e2e tests |
| Operations | Claude Design prototype on branch `tropos-operations-handoff` (8 roles, 27 screens, custom runtime, no backend) | Preserved at `apps/operations`; plus an **API-backed live console** (`/live`) for chargers & commands, sessions, revenue, fleet, national report, audit, health |
| Energy | **No source available** (designed separately; artifact not provided). Operations prototype includes one future "Energy flow" view | New foundation app `apps/energy` on the Core API: portfolio, site KPIs, chart, devices/integrations, alarms, work orders, advisory recommendations. **The Tropos Energy design artifact remains an outstanding input** and should drive the next UI iteration |
| Core | None | `services/core-api` + `database/` + `packages/*` |

Design references are kept in `design/` (Driver handoff) and
`apps/operations/design-reference/`. The Claude Design Driver artifact has
progressed further (motion layer: charging phases, busy states, banners,
transitions, scan lock); the live-mode phases were implemented, and the
remaining motion work is in the backlog (DRV-07).
