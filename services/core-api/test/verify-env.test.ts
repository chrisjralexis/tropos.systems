// Phase 6 WS2: deployment verification. Staging/production treat every gap as a failure; demo only warns.
// External services are faked here; the real run is `node dist/cli.mjs verify` inside the deployed image.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { connectionsNeeded, verifyEnvironment, type VerifyDeps } from '../src/ops/verify-env';
import type { MalwareScanner } from '../src/storage/scanner';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const ISS = 'https://idp.example.invalid';
const scanner: MalwareScanner = { kind: 'clamav', scan: async (b) => (new TextDecoder().decode(b).includes('EICAR') ? { verdict: 'infected', signature: 'Eicar-Test-Signature' } : { verdict: 'clean' }) };
const json = (v: unknown, headers: Record<string, string> = {}, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', ...headers } });
function fakeFetch(opts: { issuer?: string; keys?: number; hsts?: boolean } = {}): typeof fetch {
  return (async (input: string | URL) => {
    const u = String(input);
    if (u.endsWith('/.well-known/openid-configuration')) return json({ issuer: opts.issuer ?? ISS, jwks_uri: `${ISS}/jwks` });
    if (u.endsWith('/jwks')) return json({ keys: Array.from({ length: opts.keys ?? 1 }, (_, i) => ({ kid: `k${i}` })) });
    if (u.endsWith('/healthz') || u.endsWith('/readyz')) return json({ status: u.endsWith('/readyz') ? 'ready' : 'ok' }, opts.hsts === false ? {} : { 'strict-transport-security': 'max-age=31536000' });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}
/** The same, with the answers of one host replaced. */
const fakeFetchWith = (own: (url: string) => Response | null) => { const other = fakeFetch(); return (async (u: string | URL) => own(String(u)) ?? other(u)) as typeof fetch; };
const staging = () => ({ ...h.deps.cfg, TROPOS_ENV: 'staging' as const, AUTH_MODE: 'oidc' as const, OIDC_ISSUER: ISS, OIDC_JWKS_URL: `${ISS}/jwks`, ERROR_REPORT_URL: 'https://errors.example.invalid/x', ALERT_WEBHOOK_URL: 'https://alerts.example.invalid/x' });
const deps = (over: Partial<VerifyDeps> = {}): VerifyDeps => ({ cfg: staging(), db: h.deps.db, objects: h.deps.objects, scanner, fetch: fakeFetch(), certExpiry: async () => new Date('2027-06-01T00:00:00Z'), ...over });
const st = (r: Awaited<ReturnType<typeof verifyEnvironment>>, name: string) => r.checks.find((c) => c.name.startsWith(name))?.status;
const now = new Date('2026-12-03T12:00:00Z');

describe('verifyEnvironment', () => {
  it('passes identity, storage round-trip, scanning, monitoring and endpoint checks when they are healthy', async () => {
    const r = await verifyEnvironment(deps(), { url: 'https://api.example.invalid', now });
    for (const n of ['discovery document', 'signing keys', 'write, read back, delete', 'ClamAV detects EICAR', 'error reporting', 'alerts', '/healthz', 'readiness of the API', 'HSTS', 'TLS certificate', 'migrations', 'row-level security']) expect(st(r, n), n).toBe('pass');
    expect(st(r, 'MFA for privileged roles')).toBe('warn'); // never claimed as verified from configuration
    expect(JSON.stringify(r)).not.toMatch(/devpass|SESSION_SECRET|secret=/i);
  });

  it('staging fails on an embedded database, local storage, a missing scanner, missing monitoring or plain HTTP', async () => {
    const r = await verifyEnvironment(deps({ scanner: { kind: 'none', scan: async () => ({ verdict: 'clean' }) }, cfg: { ...staging(), ERROR_REPORT_URL: undefined, ALERT_WEBHOOK_URL: undefined } }), { url: 'http://api.example.invalid', now });
    expect(r.ok).toBe(false);
    if (h.deps.db.kind === 'pglite') expect(st(r, 'engine')).toBe('fail');
    expect(st(r, 'object storage')).toBe('fail');
    expect(st(r, 'ClamAV')).toBe('fail');
    expect(st(r, 'error reporting')).toBe('fail');
    expect(st(r, 'alerts')).toBe('fail');
    expect(st(r, 'HTTPS')).toBe('fail');
  });

  it('fails on an issuer mismatch, an empty key set, a scanner that misses EICAR, or an expired certificate', async () => {
    const blind: MalwareScanner = { kind: 'clamav', scan: async () => ({ verdict: 'clean' }) };
    const r = await verifyEnvironment(deps({ fetch: fakeFetch({ issuer: 'https://evil.example.invalid', keys: 0, hsts: false }), scanner: blind, certExpiry: async () => new Date('2026-12-01T00:00:00Z') }), { url: 'https://api.example.invalid', now });
    expect(st(r, 'discovery document')).toBe('fail');
    expect(st(r, 'signing keys')).toBe('fail');
    expect(st(r, 'ClamAV detects EICAR')).toBe('fail');
    expect(st(r, 'TLS certificate')).toBe('fail');
    expect(st(r, 'HSTS')).toBe('warn');
  });

  it('C.10.8: a bucket that is public, keeps no versions or ignores the version of a deletion does not pass for staging', async () => {
    const store = (f: object) => ({ ...h.deps.objects, kind: 's3' as const, examine: async () => ({ encryptionAccepted: true, privateRead: true, versioning: 'on', conditionalDelete: true, ...f }) }) as VerifyDeps['objects'];
    const names = ['encryption at rest', 'private bucket', 'earlier versions are kept', 'deletion bound to a version'], of = (r: Awaited<ReturnType<typeof verifyEnvironment>>) => names.map((n) => st(r, n));
    expect(of(await verifyEnvironment(deps({ objects: store({}) }), { now }))).toEqual(['pass', 'pass', 'pass', 'pass']);
    expect(of(await verifyEnvironment(deps({ objects: store({ privateRead: false, versioning: 'off', conditionalDelete: false }) }), { now }))).toEqual(['pass', 'fail', 'fail', 'warn']);
    expect(of(await verifyEnvironment(deps({ objects: store({ encryptionAccepted: null, versioning: null, conditionalDelete: false }), cfg: { ...staging(), S3_CONDITIONAL_DELETE: 'if-match' } }), { now }))).toEqual(['warn', 'pass', 'warn', 'fail']);
  });

  it('C.10.8: the page of a web host is not the readiness of the API behind it', async () => {
    const host = (api: () => Response) => fakeFetchWith((u) => (u.endsWith('/api/readyz') ? api() : u.endsWith('/readyz') ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : null));
    const url = 'https://operations.example.invalid', of = async (api: () => Response) => { const r = await verifyEnvironment(deps({ fetch: host(api) }), { url, now }); return r.checks.find((c) => c.name === 'readiness of the API')!; };
    expect(await of(() => json({ status: 'ready' }))).toMatchObject({ status: 'pass', detail: '/api/readyz: HTTP 200, ready' });
    expect(await of(() => json({ status: 'not_ready' }, {}, 503))).toMatchObject({ status: 'fail' });
    expect(await of(() => new Response('<html>', { status: 502 }))).toMatchObject({ status: 'fail', detail: '/api/readyz: HTTP 502, not an answer of the API' });
  });

  it('C.10.8: the test alert passes only when the destination has accepted it', async () => {
    const sink = (lost: { key: string; reason: string }[]) => { const raised: string[] = []; return { raised, alert: (k: string) => { raised.push(k); }, settled: async () => lost }; };
    const ok = sink([]), no = sink([{ key: 'deployment.verify', reason: 'HTTP 404' }]);
    expect(st(await verifyEnvironment(deps({ alerts: ok }), { now, sendTestAlert: true }), 'test alert')).toBe('pass'); expect(ok.raised).toEqual(['deployment.verify']);
    const r = await verifyEnvironment(deps({ alerts: no }), { now, sendTestAlert: true });
    expect(st(r, 'test alert')).toBe('fail'); expect(r.ok).toBe(false); expect(JSON.stringify(r)).toContain('HTTP 404');
  });

  it('demo profile only warns or skips, so a developer laptop is not blocked', async () => {
    const r = await verifyEnvironment({ cfg: h.deps.cfg, db: h.deps.db, objects: h.deps.objects, scanner: { kind: 'none', scan: async () => ({ verdict: 'clean' }) } }, { now });
    expect(r.ok).toBe(true);
    expect(r.checks.every((c) => c.status !== 'fail')).toBe(true);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('connections (Stage 6A, PostgreSQL)', () => {
  /** The same database, saying that it allows so many connections. */
  const allows = (most: number, login = -1) => ({ ...h.deps.db, query: (async (text: string, params?: unknown[]) => (/rolconnlimit/.test(text) ? { rows: [{ most, kept: 3, login }] } : h.deps.db.query(text, params))) as typeof h.deps.db.query });
  it('two API copies and a worker with six each need 18, with a migration and a backup 27', async () => {
    expect(connectionsNeeded(6)).toEqual({ running: 18, most: 27 });
    const at = async (most: number, login?: number) => st(await verifyEnvironment(deps({ cfg: { ...staging(), DB_POOL_MAX: 6 }, db: allows(most, login) }), { now }), 'connections');
    expect(await at(47)).toBe('pass'); expect(await at(30)).toBe('pass'); expect(await at(29)).toBe('warn'); expect(await at(21)).toBe('warn'); expect(await at(20)).toBe('fail');
    expect(await at(100, 40)).toBe('pass'); expect(await at(100, 20)).toBe('warn'); expect(await at(100, 17)).toBe('fail');
  });
  it('asks a real server', async () => { const c = (await verifyEnvironment(deps(), { now })).checks.find((x) => x.name === 'connections')!; expect(c.detail).toMatch(/^the server allows \d+ \(\d+ less \d+ that it keeps/); });
});
