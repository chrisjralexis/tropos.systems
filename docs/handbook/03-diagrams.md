# 3 · Architecture and workflow diagrams

These diagrams are Mermaid: they render on GitHub and in most Markdown viewers, and you edit them as text in this file. Each one is drawn from the code paths it names; update the diagram in the same pull request as the code.

**Legend, used in every diagram:**

| Marker | Meaning |
|---|---|
| plain box | **Implemented**: runs in this repository and is tested |
| `SIM` | **Simulated**: a stand-in with the real contract (chargers, payments, telematics, vendor feeds); never connected to equipment or money |
| `PLANNED` | **Planned**: designed or documented, not built |
| `EXT` | **External dependency**: needs an account, agreement or third party that REAP does not yet have |

## 3.1 · Ecosystem

```mermaid
flowchart LR
  subgraph Clients
    DRV["Tropos Driver<br/>Expo / React Native<br/>iOS · Android · web"]
    OPS["Tropos Operations<br/>React web + BFF server.mjs"]
    EN["Tropos Energy<br/>React web + BFF"]
    TR["Tropos Transition<br/>React web + BFF"]
    FLD["Tropos Field Mobile<br/>installable web app + BFF"]
  end
  GW["Tropos Edge gateway<br/>read-only agent (simulator: SIM)"]
  subgraph Core["Tropos Core (services/core-api, Node 22, Hono)"]
    API["HTTP API /v1<br/>auth · RBAC · capabilities"]
    ENG["Background engine<br/>sessions · outbox · jobs"]
  end
  DB[("PostgreSQL 16 with RLS<br/>(PGlite in demo/tests)")]
  OBJ[("Object storage<br/>local dir · S3-compatible EXT")]
  IDP["Managed identity provider<br/>OIDC + PKCE · EXT"]
  CSMS["CitrineOS CSMS · EXT<br/>(simulator: SIM)"]
  PAY["Payment provider · EXT<br/>(sandbox: SIM)"]
  VEN["Inverter vendors · EXT<br/>(synthetic feeds: SIM)"]
  TEL["Vehicle telematics · PLANNED<br/>(simulated OEM: SIM)"]
  DRV -->|"HTTPS, bearer token"| API
  OPS -->|"/api proxy"| API
  EN -->|"/api proxy"| API
  TR -->|"/api proxy"| API
  FLD -->|"/api proxy, also later when offline"| API
  GW -->|"signed requests"| API
  API --> DB
  ENG --> DB
  API --> OBJ
  DRV -.->|"sign-in"| IDP
  OPS -.-> IDP
  API -.->|"JWKS"| IDP
  CSMS -->|"OCPP-J frame mirror"| API
  ENG -->|"capture · refund"| PAY
  PAY -->|"signed webhooks"| API
  ENG -->|"read-only polling"| VEN
  ENG -.-> TEL
```

## 3.2 · Authentication and identity

```mermaid
sequenceDiagram
  autonumber
  participant U as Person
  participant W as Web app (BFF server.mjs) / Driver app
  participant I as Identity provider (EXT)
  participant C as Core API
  participant D as PostgreSQL
  alt staging / production (AUTH_MODE=oidc)
    U->>W: Sign in
    W->>I: Authorization code + PKCE (no client secret)
    I-->>W: ID token (MFA claim for privileged roles)
    W->>C: POST /v1/auth/session {idToken} (web: via POST /bff/session)
    C->>I: verify signature (JWKS), issuer, audience
    C->>D: user by auth_subject, memberships, create auth_session
    C-->>W: access token (15 min) + refresh token
    Note over W: Web: refresh token only in an HttpOnly SameSite=Strict cookie,<br/>access token in memory. Driver: expo-secure-store.
  else demo / test (AUTH_MODE=dev)
    W->>C: POST /v1/auth/dev-login {email}
    C-->>W: dev token (HS256, carries session epoch) — refused in staging and production
  end
  W->>C: API call, Authorization: Bearer
  C->>D: loadPrincipal: user, memberships, active support grants
  C->>C: hasPerm / siteAllowed (organisation and site scope)
  C->>D: transaction with tenant list set → row-level security
  Note over C,D: Refresh rotates the token, reuse of a rotated token revokes the session.<br/>Raising users.session_epoch signs the person out everywhere.
```

## 3.3 · Organisation (tenant) and jurisdiction isolation

```mermaid
flowchart TB
  P["Principal<br/>memberships: organisation × role × sites"] --> H{"Handler check<br/>hasPerm(perm, tenant)<br/>+ siteAllowed for site actions"}
  H -->|"no"| E404["404 (not yours) / 403 (role)"]
  H -->|"yes"| CTX["db.tx(ctx): SET tenant list and user id<br/>(services/core-api/src/db/db.ts)"]
  CTX --> RLS{"PostgreSQL RLS<br/>tropos_visible(tenant_id)"}
  RLS --> ROWS["Only that organisation's rows"]
  ADM["Platform admin"] -->|"platform-scope permissions only"| H
  ADM -->|"customer data only with an approved,<br/>time-limited support grant (four eyes)"| H
  SYS["db.sys(): owner path, bypasses RLS<br/>only in reviewed places<br/>(docs/security/privileged-paths.json)"] -.-> ROWS
  subgraph Transition["Tropos Transition (separate model)"]
    TM["transition_members: jurisdiction × role<br/>viewer · contributor(agency) · reviewer · publisher"] --> TRLS["RLS on transition_* tables<br/>+ triggers: workflow, immutability,<br/>separation of duties"]
    RM["Regional analyst"] --> PUB["published + opted-in data only<br/>(no row-level data)"]
  end
```

## 3.4 · EV charging and payment

```mermaid
stateDiagram-v2
  [*] --> requested: POST /v1/sessions (idempotency key)
  requested --> authorising: payment authorised (card SIM / wallet / fleet account)
  authorising --> handshake: remote start accepted (charger SIM / CSMS EXT)
  authorising --> failed: refused (reason recorded; nothing retried)
  handshake --> charging: meter values flowing
  charging --> suspended: EV or charger pauses
  suspended --> charging
  charging --> finishing: POST /v1/sessions/{id}/stop or charger ends
  charging --> interrupted: charger offline (final values may arrive later from the CSMS)
  authorising --> interrupted: ended without a meter reading at the start
  finishing --> interrupted: no reading at the start; nothing charged
  interrupted --> completed: CSMS transaction completes at its meter values
  finishing --> completed: priced from the tariff version in force
  completed --> [*]
  failed --> [*]
  note right of completed
    Capture via the payment outbox (after commit).
    Captured → receipt. Lost answer → payment stays
    "authorised" (outcome unknown) → reconciliation (3.5).
    Wallet: one debit per session (unique, 0021).
  end note
```

## 3.5 · Payment reconciliation

```mermaid
flowchart TB
  A["Payment 'authorised' past the confirmation window<br/>(capture answer lost: outcome unknown)"] --> L["Listed: GET /v1/payments/unconfirmed<br/>and in the daily reconciliation"]
  L --> O["Open case (one open case per payment)"]
  O --> S["Search the provider by our references<br/>(payment id, session id) — sandbox lookup: SIM"]
  O --> EV["Record provider evidence<br/>settlement report · portal record · signed webhook<br/>(never an operator's statement)"]
  S --> EV
  EV --> CMP{"Matches the payment?<br/>amount · currency · provider reference"}
  CMP -->|"no"| DISC["Discrepancy recorded"] --> ESC["Escalate to the provider"]
  CMP -->|"yes"| CONF{"Evidence since the last escalation<br/>agrees on the outcome?"}
  CONF -->|"no: conflicting"| ESC
  ESC --> EV
  CONF -->|"yes"| R{"Resolve — by a DIFFERENT person<br/>from the evidence recorder"}
  R -->|"captured"| CAP["Payment captured, receipt issued once;<br/>top-up credits the wallet once"]
  R -->|"declined / not found"| FAIL["Payment failed; nothing re-captured"]
  CAP & FAIL --> H["Append-only case history; case final"]
  note1["Real settlement needs a verified provider · EXT"] -.-> S
```

## 3.6 · Solar data ingestion and reporting

```mermaid
flowchart LR
  subgraph Sources
    V1["Vendor cloud APIs<br/>Huawei · SolarEdge · Victron … EXT<br/>(synthetic feeds: SIM)"]
    CSV["CSV import (customer / portal export)<br/>Approved for production"]
    EDGE["Edge gateway, Modbus TCP read-only<br/>(synthetic simulator: SIM; real equipment: EXT)"]
  end
  V1 -->|"read-only polling, quota-limited<br/>services/energy-connectors.ts"| RAW["telemetry_raw<br/>(payload kept as evidence)"]
  RAW -->|"normalisers integrations/energy/vendors.ts<br/>units, cumulative counters, local time"| INT[("energy_intervals<br/>15-min kWh, UTC, source + quality")]
  CSV -->|"dry run → validation token → import<br/>modules/energy-import.ts"| INT
  EDGE -->|"signed, acknowledged batches<br/>modules/edge.ts"| OBS[("edge_observations<br/>readings with source edge")]
  OBS --> APP
  INT --> KPI["KPIs in the SITE's time zone<br/>modules/energy.ts, packages/shared domain/energy.ts<br/>gaps stay gaps; coverage threshold"]
  KPI --> APP["Tropos Energy app"]
  KPI --> REP["Client reports (HTML/PDF, CSV)<br/>services/energy-report.ts"]
  INT -.->|"measured data never overwritten by an import"| INT
```

## 3.7 · Maintenance and work orders

```mermaid
flowchart LR
  AL["Alarm (vendor or rule)"] --> WO["Work order<br/>POST /v1/work-orders"]
  MP["Maintenance plan<br/>(every N days)"] -->|"engine job: generate once,<br/>ahead of the due date"| WO
  INS["Inspection finding"] --> WO
  WO -->|"assign: eligible technician only"| T["Technician (om_technician)"]
  T -->|"close with findings (required)"| DONE["Closed"]
  DONE --> ACK{"Customer acknowledges<br/>or disputes"}
  ACK --> REP["Maintenance report"]
  WO -.->|"same flow for chargers (Operations)"| WO
```

## 3.8 · Transition: submission, review, approval and publication

```mermaid
stateDiagram-v2
  [*] --> submitted: contributor of the agency (an invalid file is refused with line-level reasons; nothing is stored. POST /submissions/preview checks without storing)
  submitted --> validated: shared validator (coverage declarations, units, synthetic rules)
  validated --> reviewed: reviewer
  validated --> returned: reviewer or publisher returns it with a note
  reviewed --> returned: reviewer or publisher returns it with a note
  reviewed --> approved: publisher (not the reviewer)
  approved --> published: publisher — release manifest written in the SAME transaction, hashed by the database
  published --> superseded: a newer version of the same series is published
  returned --> [*]
  superseded --> [*]
  note right of published
    Rows immutable from approval (triggers).
    Every transition recorded in transition_reviews (append-only).
    Method approvals per jurisdiction: proposed, then confirmed by a different publisher.
  end note
```

## 3.9 · Cross-platform data flows

```mermaid
flowchart LR
  DRV["Driver: session, receipt, complaint"] -->|"charging_sessions, payments, support_cases"| CORE[("Tropos Core")]
  CORE -->|"sessions, refunds, disputes, revenue"| OPS["Operations: operator"]
  CORE -->|"fleet readiness, schedules, costs"| FLT["Operations: fleet / organisation"]
  CORE -->|"aggregates with small-group suppression<br/>(network data, not national statistics)"| MIN["Operations: ministry"]
  ENS["Energy sites (solar)"] -->|"EV balance: solar kWh vs charging kWh at host sites"| CORE
  CORE --> EN["Energy app"]
  TRD["Institutions' submissions (CSV)"] --> TRC[("Transition tables<br/>separate membership model")]
  TRC --> TRA["Transition app; regional view (opt-in)"]
  CORE -. "no data flows from charging, payments or private Energy clients into Transition" .- TRC
```

## 3.10 · Deployment infrastructure (proposed; nothing provisioned)

```mermaid
flowchart TB
  U["Users (browsers, Driver app)"] --> LB["Load balancer / TLS · EXT"]
  LB --> WEB["Web servers: Operations, Energy; Transition and Field by profile<br/>(server.mjs: static build, CSP, /bff cookies, /api proxy)"]
  GWS["Edge gateways · EXT"] --> LB
  LB --> ING["Edge ingress, by profile<br/>four signed paths only"]
  WEB --> APIL["Internal load balancer"]
  ING --> APIL
  APIL --> APIx["Core API replicas (ENGINE=off)<br/>and one worker (ENGINE=on), private"]
  APIx --> PG[("Managed PostgreSQL 16 · EXT<br/>runtime login owns nothing; requests run as tropos_app; the owner login only migrates")]
  APIx --> S3[("S3-compatible private bucket · EXT")]
  APIx --> MON["Error reports and alerts webhooks · EXT"]
  CI["GitHub Actions CI: checks, PostgreSQL tests,<br/>Docker build + container smoke, browser e2e"] -->|"image tropos:&lt;sha&gt;"| REG["Container registry · EXT"]
  REG --> APIx
  note["Templates: deploy/compose.staging.yml, deploy/*.env.example<br/>Runbook: docs/67 · Hosting options: docs/59"] -.-> APIx
```

## 3.11 · Backup and recovery

```mermaid
flowchart LR
  PG[("Production PostgreSQL")] -->|"scripts/db-backup.sh<br/>(pg_dump custom format) + provider snapshots EXT"| BK[("Backup store")]
  OBJ[("Object storage")] -->|"bucket versioning / copy · EXT"| BK
  BK -->|"scripts/db-restore.sh into a NEW database"| NEW[("Restored database")]
  NEW -->|"scripts/db-verify.sh: row counts, money totals,<br/>RLS tables, app-role privileges, documents"| OK{"Verified?"}
  OK -->|"yes"| SW["Switch DATABASE_URL; redeploy previous image if needed"]
  OK -->|"no"| STOP["Stop; incident (docs/58)"]
  DRILL["scripts/backup-drill.mjs (CI and before releases)"] -.-> NEW
  PRE["scripts/upgrade-preflight.mjs before migrations"] -.-> PG
```
