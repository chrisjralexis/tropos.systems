// C.7.2 browser test stack (TEST ONLY): Tropos Core in OIDC mode (embedded PGlite, synthetic seed) against the mock
// identity provider, plus the production-style Tropos Transition server (built app + BFF). Started by
// playwright.oidc.config.ts. The only test-infrastructure shortcut: the synthetic platform administrator's account is
// linked to the mock provider's subject for its e-mail (as the bootstrap-admin flow would after its first sign-in).
// Nobody else is pre-linked: invited people start with no Tropos account at all.
import { createHash } from 'node:crypto';
import { serve } from '@hono/node-server';
import { buildDeps } from '../../services/core-api/src/server';
import { migrate } from '../../services/core-api/src/db/migrate';
import { seed } from '../../services/core-api/src/db/seed';
import { createApp } from '../../services/core-api/src/http/app';
import { createChargingService } from '../../services/core-api/src/services/charging';
// @ts-expect-error untyped ESM module
import { createServer as transitionServer } from '../../apps/transition/server.mjs';
// @ts-expect-error untyped ESM module
import { createServer as operationsServer } from '../../apps/operations/server.mjs';

const IDP = process.env.OIDC_E2E_IDP ?? 'http://127.0.0.1:4310';
const API_PORT = 4300, TR_PORT = 5276;
const deps = await buildDeps({ ...process.env, TROPOS_ENV: 'test', AUTH_MODE: 'oidc', OIDC_ISSUER: IDP, OIDC_JWKS_URL: `${IDP}/jwks`, OIDC_AUDIENCE: 'tropos-oidc-e2e', OIDC_CLIENT_ID: 'tropos-web',
  OIDC_EMAIL_VERIFIED: 'required', SIMULATION: 'on', ENGINE: 'off', RATE_LIMIT_PER_MIN: '5000', AUTH_RATE_LIMIT_PER_MIN: '1000', RATE_LIMIT_PER_USER_PER_MIN: '100000', PORT: String(API_PORT) } as NodeJS.ProcessEnv);
await migrate(deps.db);
await seed(deps.db, { energyDays: 2 });
const subject = (email: string) => `mock|${createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 20)}`;
await deps.db.sys((q) => q.query(`UPDATE users SET auth_subject=$1 WHERE email='admin@example.invalid'`, [subject('admin@example.invalid')]));
const app = createApp(deps, createChargingService(deps));
serve({ fetch: app.fetch, port: API_PORT, hostname: '127.0.0.1' }, () => console.log(`OIDC test Core on ${API_PORT}`));
process.env.TROPOS_API_URL = `http://127.0.0.1:${API_PORT}`;
transitionServer({ env: 'test' }).listen(TR_PORT, '127.0.0.1', () => console.log(`OIDC test Transition on ${TR_PORT}`));
operationsServer({ env: 'test' }).listen(3300, '127.0.0.1', () => console.log('OIDC test Operations on 3300'));
