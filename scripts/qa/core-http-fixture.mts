import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { randomBytes } from 'node:crypto';
import { buildDeps } from '../../services/core-api/src/server.ts';
import { createApp } from '../../services/core-api/src/http/app.ts';
import { createChargingService } from '../../services/core-api/src/services/charging.ts';
import { migrate } from '../../services/core-api/src/db/migrate.ts';
import { seed } from '../../services/core-api/src/db/seed.ts';

const sessionSecret = randomBytes(48).toString('hex');
type Options = { as?: string; bearer?: string; tenant?: string; body?: unknown; raw?: string; headers?: Record<string, string> };

/** Explicit, synthetic configuration: never inherit an attached DATABASE_URL. */
export async function openCore(dir: string, initialSeed = true, time = new Date('2026-12-06T12:00:00Z')) {
  let now = new Date(time);
  const deps = await buildDeps({
    TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on',
    ENTITLEMENT_MODE: 'enforce', PGLITE_DIR: dir, SESSION_SECRET: sessionSecret,
    OBJECT_STORAGE_DIR: `${dir}-objects`,
    RATE_LIMIT_PER_MIN: '10000', AUTH_RATE_LIMIT_PER_MIN: '10000',
    RATE_LIMIT_PER_USER_PER_MIN: '100000',
  }, { now: () => new Date(now) });
  await migrate(deps.db);
  if (initialSeed) await seed(deps.db, { now, energyDays: 35 });
  const charging = createChargingService(deps);
  const app = createApp(deps, charging);
  const server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('HTTP fixture did not bind a loopback port');
  const origin = `http://127.0.0.1:${address.port}`;
  const tokens = new Map<string, string>();
  const fixture = {
    origin,
    now: () => new Date(now),
    advance(days: number) { now = new Date(now.getTime() + days * 86_400_000); tokens.clear(); },
    async tick() { return charging.tick(); },
    /** Diagnostic only: inspect a synthetic C.2 wallet in this helper's owned database. */
    async inspectSyntheticWallet(email: string) {
      if (!email.startsWith('c2.') || !email.endsWith('@example.invalid')) throw new Error('Not a C.2 fixture account');
      const row = await deps.db.sys(async q => (await q.query<Record<string, unknown>>(
        `SELECT w.balance_minor, w.currency, w.tenant_id,
          (SELECT count(*) FROM ledger_entries l WHERE l.user_id=u.id AND l.kind='topup') AS topup_entries
         FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE u.email=$1`, [email])).rows[0]);
      return { balanceMinor: row?.balance_minor == null ? null : Number(row.balance_minor),
        currency: row?.currency ?? null, tenantId: row?.tenant_id ?? null, topupEntries: Number(row?.topup_entries ?? 0) };
    },
    // C.2.2D: the SQL fleet bootstrap (seedSyntheticFleet) was removed; fleet vehicles are registered by the
    // customer through POST /v1/fleet/vehicles, so QA cannot pass a journey the product does not support.
    async request(method: string, route: string, options: Options = {}) {
      if (options.as && !tokens.has(options.as)) {
        const login = await fetch(`${origin}/v1/auth/dev-login`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: options.as }),
        });
        if (login.status !== 200) throw new Error(`Synthetic login failed (${login.status})`);
        const json = await login.json() as { token: string };
        tokens.set(options.as, json.token);
      }
      const bearer = options.bearer ?? (options.as ? tokens.get(options.as) : undefined);
      const target = new URL(route, origin);
      if (target.origin !== origin) throw new Error('HTTP fixture refuses foreign destinations');
      const response = await fetch(target, {
        method,
        headers: {
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
          ...(options.tenant ? { 'x-tropos-tenant': options.tenant } : {}),
          ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
          ...options.headers,
        },
        body: options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
        redirect: 'error',
      });
      const contentType = response.headers.get('content-type') ?? '';
      const json = contentType.includes('application/json') ? await response.json()
        : contentType.startsWith('text/') ? await response.text()
          : new Uint8Array(await response.arrayBuffer());
      // Credentials stay in memory. Callers must never serialize response bodies indiscriminately.
      return { status: response.status, json };
    },
    async close() {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      await deps.db.close();
    },
  };
  return fixture;
}
