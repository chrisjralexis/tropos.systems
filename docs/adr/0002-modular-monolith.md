# ADR-0002 · Modular monolith on Hono
Status: accepted

**Decision.** One deployable Core API (Node 22, Hono 4) with modules per domain (`sites`, `charging`, `vehicles`, `energy`, `reports`, `admin`). Modules share the database but call each other only through exported functions. Separate processes only where they're technically justified: a persistent **OCPP gateway/CSMS** (long-lived WebSockets) and **telemetry ingestion workers** (scheduled vendor polling).

**Rejected.** Microservices, Kubernetes and an event bus are premature for the team size and load. NestJS is viable, but its DI/decorator overhead isn't needed yet; modules can move to NestJS later if the team prefers it.
