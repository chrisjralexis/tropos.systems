import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createAlertSink, createLogger, redact, redactString } from '../src/obs/log';
import { createPgRateLimiter } from '../src/http/rate-limit';
import { runMonitor } from '../src/services/monitor';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('structured logging with personal-data redaction', () => {
  it('masks emails, bearer tokens, JWTs, refresh tokens and phone numbers; drops sensitive keys', () => {
    expect(redactString('user jane.doe@example.com sent Bearer abc.def.ghijklmnop')).toBe('user [email] sent Bearer [redacted]');
    const fakeJwt = ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJzdWIiOiJ1c3JfMSJ9', 'c2lnbmF0dXJlXzEyMzQ1'].join('.'); // built at runtime so the secret scanner does not flag the fixture
    expect(redactString(`tok ${fakeJwt}`)).toBe('tok [jwt]');
    expect(redactString('rt_AbCdEfGhIjKlMnOpQrStUv and +1 (473) 555-0199')).toBe('[refresh-token] and [number]');
    expect(redact({ email: 'a@example.invalid', plate: 'G 4182', userId: 'usr_driver', nested: { authorization: 'x', note: 'call 473 555 0199' } }))
      .toEqual({ email: '[redacted]', plate: '[redacted]', userId: 'usr_driver', nested: { authorization: '[redacted]', note: 'call [number]' } });
  });
  it('request logs carry cid/status/duration but never emails or tokens', async () => {
    const lines: string[] = [];
    h.deps.log = createLogger('info', (l) => lines.push(l));
    await h.req('GET', '/v1/me', { as: U.driver });
    await h.req('POST', '/v1/auth/dev-login', { body: { email: 'driver.demo@example.invalid' } });
    const reqs = lines.map((l) => JSON.parse(l)).filter((x) => x.msg === 'request');
    expect(reqs.length).toBeGreaterThanOrEqual(2);
    expect(reqs.find((x) => x.path === '/v1/me')).toMatchObject({ method: 'GET', status: 200, user: 'usr_driver' });
    expect(lines.join('\n')).not.toMatch(/example\.invalid|eyJ/);
    h.deps.log = createLogger('error', () => {});
  });
  it('every response carries the API version header', async () => {
    expect((await h.req('GET', '/v1/meta')).headers.get('x-tropos-api-version')).toBe('1');
  });
});

describe('shared (PostgreSQL) rate limiting', () => {
  it('counts across limiter instances, as two API replicas would', async () => {
    const a = createPgRateLimiter(h.deps.db, 3, () => 1_000_000_000_000);
    const b = createPgRateLimiter(h.deps.db, 3, () => 1_000_000_000_000);
    expect((await a('ip:1')).ok).toBe(true);
    expect((await b('ip:1')).ok).toBe(true);
    expect((await a('ip:1')).ok).toBe(true);
    expect((await b('ip:1')).ok).toBe(false); // 4th hit across both instances
    expect((await a('ip:2')).ok).toBe(true);
  });
});

describe('background jobs', () => {
  it('de-duplicates, retries with backoff, dead-letters and alerts; dead jobs can be re-queued', async () => {
    const id = await h.deps.jobs.enqueue('test.flaky', { n: 1 }, { dedupeKey: 'flaky-1', maxAttempts: 2 });
    expect(await h.deps.jobs.enqueue('test.flaky', { n: 1 }, { dedupeKey: 'flaky-1' })).toBeNull();
    let calls = 0;
    const handlers = { 'test.flaky': async () => { calls++; throw new Error('provider timeout for jane@example.com'); } };
    expect((await h.deps.jobs.runDue(handlers)).failed).toBe(1);
    expect((await h.deps.jobs.runDue(handlers)).ran).toBe(0); // backoff: not due yet
    h.advance(60_000);
    expect((await h.deps.jobs.runDue(handlers)).dead).toBe(1);
    expect(calls).toBe(2);
    const row = (await h.deps.db.sys((q) => q.query<{ state: string; last_error: string }>('SELECT state, last_error FROM jobs WHERE id=$1', [id]))).rows[0]!;
    expect(row.state).toBe('dead');
    // Health shows degraded; platform admin can re-queue after fixing the cause.
    const health = await h.req('GET', '/v1/system/health', { as: U.admin });
    expect(health.json.status).toBe('degraded');
    expect(health.json.checks.find((c: any) => c.name === 'jobs').ok).toBe(false);
    // C.10.6: planned chargers are named apart. They are neither reporting nor silent.
    const planned = (await h.deps.db.sys((q) => q.query<{ n: string }>(`SELECT count(*) n FROM chargers ch WHERE NOT EXISTS (SELECT 1 FROM connectors k WHERE k.charger_id=ch.id AND k.status<>'planned')`))).rows[0]!;
    const all = (await h.deps.db.sys((q) => q.query<{ n: string }>('SELECT count(*) n FROM chargers'))).rows[0]!;
    expect(Number(planned.n)).toBeGreaterThan(0);
    expect(health.json.chargers).toMatchObject({ planned: Number(planned.n), total: Number(all.n) - Number(planned.n) });
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.operator })).status).toBe(403);
    expect((await h.req('POST', `/v1/system/jobs/${id}/retry`, { as: U.admin })).status).toBe(200);
    expect((await h.deps.jobs.runDue({ 'test.flaky': async () => {} })).ran).toBe(1);
  });
  it('recovers jobs whose worker died (expired lock)', async () => {
    const id = await h.deps.jobs.enqueue('test.crash', {});
    await h.deps.db.sys((q) => q.query(`UPDATE jobs SET state='running', locked_until=$2 WHERE id=$1`, [id, new Date(h.deps.now().getTime() - 1000).toISOString()]));
    h.advance(1000);
    expect((await h.deps.jobs.runDue({ 'test.crash': async () => {} })).ran).toBe(1);
  });
  it('the monitor alerts once per failing check (de-duplicated)', async () => {
    const sink = createAlertSink({ TROPOS_ENV: 'test' }, createLogger('error', () => {}), () => h.deps.now());
    h.deps.alerts = sink;
    await h.deps.jobs.enqueue('test.fatal', {}, { maxAttempts: 1 });
    await h.deps.jobs.runDue({ 'test.fatal': async () => { throw new Error('x'); } });
    await runMonitor(h.deps); await runMonitor(h.deps);
    expect(sink.sent.filter((a) => a.key === 'health.jobs')).toHaveLength(1);
  });
});

describe('secret-bearing paths are redacted (Phase 5, audit P5-02)', async () => {
  const { redactPath, redactObject } = await import('../src/http/redact');
  it('CSMS ingest tokens never reach access logs, error reports or free text', () => {
    const tok = 'e2e-csms-token-0123456789abcdefghijklmn';
    expect(redactPath(`/v1/csms/citrineos/frames/${tok}`)).toBe('/v1/csms/citrineos/frames/:token');
    expect(redactPath(`/v1/csms/citrineos/callback/${tok}?x=1`)).toBe('/v1/csms/citrineos/callback/:token?x=1');
    expect(JSON.stringify(redactObject({ path: `/v1/csms/citrineos/frames/${tok}`, apiKey: 'k', nested: { authorization: 'Bearer x' } }))).not.toMatch(/0123456789|"k"|Bearer/);
    expect(redactString(`POST /v1/csms/citrineos/frames/${tok} failed`)).not.toContain(tok);
  });
});
