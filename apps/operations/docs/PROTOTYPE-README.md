> **Historical (prototype, November 2026).** Describes the first Operations prototype, not the application in this folder. Current: [product guide](../../../docs/handbook/products/operations.md).

# Tropos Operations — developer handoff v0.1.0

**REAP / Tropos · 29 November 2026 · SIMULATION ONLY**

This is a standalone packaging of the latest Claude Design **Tropos Operations** interactive prototype, not a production application. The existing visual design and mock workflows remain. No real charger, bank/payment gateway, driver telemetry, login, user accounts, database or backend is connected. Role/organisation selectors are demo navigation, not authorization. Do not enter personal data, real customer records, payment details, API keys or credentials.

## Run locally / in a fresh Replit project

Requires Node.js 20+; no npm packages or build required. Runtime, React 18.3.1, brand assets and prototype fonts are bundled locally.

```sh
npm start
# open http://localhost:3000 (redirects to /operations.dc.html)
npm test
```

The server listens on 0.0.0.0 and PORT (default 3000). Health: /healthz. The included .replit defines the run command and port. Import the project ZIP into a Node.js workspace or import the matching GitHub branch. On a GitHub clone with the Driver app at root, switch to branch `tropos-operations-handoff` and run `cd tropos-operations && npm start` from the repository root; set this as Replit's run command and expose port 3000. Use the workspace preview, not an unrestricted production deployment. If using Replit deployments, confirm preview/deployment access controls before sharing.

## Repository layout

- public/operations.dc.html — editable Claude template + class logic; authoritative prototype file
- public/support.js — exported generated design runtime (not a standard React component)
- public/vendor/ — locally supplied React, font CSS and notices
- public/assets/ — base64-encoded images/fonts; server serves decoded bytes at original asset URLs. Encoding keeps the handoff portable through text-only git APIs.
- server.mjs — dependency-free Node HTTP prototype server; read-only static routes
- tests/server.test.mjs — HTTP smoke tests, NOT end-to-end workflow certification
- design-reference/ — Driver and Foundations reference sources and original design handoff guide; not served by the demo. Driver requires additional editor runtime/external components; use the existing Expo app as the implementation reference.
- docs/ — technical audit, staged backlog, test plan, architecture, hiring brief

## Development rules

1. Keep main (existing Driver app) intact. Use feature branches and pull requests.
2. Do not replace the original designs with generic template UI. Map each screen/interaction before porting.
3. Treat simulated data and actions as fixtures only. Never connect a real charger or payment account to this demo.
4. Develop the production implementation in normal React/TypeScript modules; replace the dynamic Claude template runtime rather than expanding it.
5. All operational actions and permissions must be server-authorized and independently tested before external data is admitted.
6. Do not commit .env, secrets, original business case, uploads or real operational/customer data. Sample email domains were changed to reserved example.invalid.
7. Audit third-party runtime and bundled assets for redistribution rights before commercial distribution. React and font notices are included; the Claude Design runtime was generated in the supplied export, and its commercial licensing/update path requires confirmation.

See docs/DEVELOPER-HANDOFF.md for scope and acceptance gates. The design reference is not a deployment target.
