// C.9.3.4 (REL-C92-04): authentication continuity across API restarts and replicas.
// The C.9.2 restart test recorded 65 unexpected 401s. Cause (reproduced deterministically below): every API start ran
// lockSyntheticAccounts, which disabled EVERY @example.invalid account, including rehearsal accounts created through
// invitation acceptance with the (mock) identity provider; their live sessions then failed with 401 until the harness
// re-enabled them. The lock now covers only accounts that have never linked an IdP subject (seeded fixtures).
// Also proven here: a session issued by one API process is accepted by another process with the same configuration
// (restart or second replica), and a database failure during authentication is a 5xx, never a 401.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { lockSyntheticAccounts } from '../src/db/bootstrap';
import { createSessionService } from '../src/auth/sessions';
import { createApp } from '../src/http/app';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('REL-C92-04: restarting an API process does not sign out live accounts', () => {
  it('the start-up lock covers seeded fixtures (even if linked) and unlinked @example.invalid accounts, not linked rehearsal accounts; idempotent', async () => {
    await sys(`UPDATE users SET auth_subject='idp|usr_operator' WHERE id='usr_operator'`); // a linked FIXTURE stays locked
    await sys(`INSERT INTO users (id, email, display_name, auth_subject) VALUES ('usr_c93_rehearsal','rehearsal.manager.c93@example.invalid','Rehearsal manager','idp|c93-rehearsal')`);
    const first = await lockSyntheticAccounts(h.deps.db);
    expect(first).toBeGreaterThan(5); // the seeded fixtures
    const [linked] = await sys(`SELECT disabled_at FROM users WHERE id='usr_c93_rehearsal'`);
    expect(linked.disabled_at).toBeNull();
    const [fixture] = await sys(`SELECT disabled_at, disabled_reason FROM users WHERE email='driver.demo@example.invalid'`);
    expect(fixture.disabled_at).not.toBeNull();
    expect(fixture.disabled_reason).toMatch(/synthetic fixture/);
    expect((await sys(`SELECT disabled_at FROM users WHERE id='usr_operator'`))[0].disabled_at).not.toBeNull();
    // A second start (another replica, or a restart) changes nothing and keeps the original lock time.
    expect(await lockSyntheticAccounts(h.deps.db, new Date(Date.now() + 60_000))).toBe(0);
    expect((await sys(`SELECT disabled_at FROM users WHERE email='driver.demo@example.invalid'`))[0].disabled_at).toEqual(fixture.disabled_at);
  });

  it('a session issued by one process is accepted by a second process (restart or other replica) after its start-up lock', async () => {
    const a = createSessionService(h.deps.cfg, h.deps.db, h.deps.now);
    const s = await a.start('usr_c93_rehearsal', 'oidc', true);
    await lockSyntheticAccounts(h.deps.db); // what the second process runs on start
    const b = createSessionService(h.deps.cfg, h.deps.db, h.deps.now);
    const claims = await b.verifyAccess(s.accessToken);
    expect(claims).toMatchObject({ userId: 'usr_c93_rehearsal', sessionId: s.sessionId });
    // Refresh on the second process also works (shared state is in PostgreSQL, not in memory).
    const r = await b.refresh(s.refreshToken);
    expect('accessToken' in r).toBe(true);
  });

  it('a database failure while authenticating is a server error (5xx), never a 401 that would sign the user out', async () => {
    const a = createSessionService(h.deps.cfg, h.deps.db, h.deps.now);
    const s = await a.start('usr_c93_rehearsal', 'oidc', true);
    const broken = { ...h.deps, db: { ...h.deps.db, sys: async () => { throw new Error('Cannot use a pool after calling end on the pool'); } } } as typeof h.deps;
    const app = createApp(broken);
    const res = await app.request('/v1/me', { headers: { authorization: `Bearer ${s.accessToken}` } });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.status).not.toBe(401);
  });
});
