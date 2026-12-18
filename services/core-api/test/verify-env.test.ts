// Phase 6 WS2: deployment verification. Staging/production treat every gap as a failure; demo only warns.
// External services are faked here; the real run is `node dist/cli.mjs verify` inside the deployed image.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { verifyEnvironment, type VerifyDeps } from '../src/ops/verify-env';
import type { MalwareScanner } from '../src/storage/scanner';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const ISS = 'https://idp.example.invalid';
const scanner: MalwareScanner = { kind: 'clamav', scan: async (b) => (new TextDecoder().decode(b).includes('EICAR') ? { verdict: 'infected', signature: 'Eicar-Test-Signature' } : { verdict: 'clean' }) };
const json = (v: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(v), { status: 200, headers: { 'content-type': 'application/json', ...headers } });
function fakeFetch(opts: { issuer?: string; keys?: number; hsts?: boolean } = {}): typeof fetch {
  return (async (input: string | URL) => {
    const u = String(input);
    if (u.endsWith('/.well-known/openid-configuration')) return json({ issuer: opts.issuer ?? ISS, jwks_uri: `${ISS}/jwks` });
    if (u.endsWith('/jwks')) return json({ keys: Array.from({ length: opts.keys ?? 1 }, (_, i) => ({ kid: `k${i}` })) });
    if (u.endsWith('/healthz') || u.endsWith('/readyz')) return json({ status: 'ok' }, opts.hsts === false ? {} : { 'strict-transport-security': 'max-age=31536000' });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}
const staging = () => ({ ...h.deps.cfg, TROPOS_ENV: 'staging' as const, AUTH_MODE: 'oidc' as const, OIDC_ISSUER: ISS, OIDC_JWKS_URL: `${ISS}/jwks`, ERROR_REPORT_URL: 'https://errors.example.invalid/x', ALERT_WEBHOOK_URL: 'https://alerts.example.invalid/x' });
const deps = (over: Partial<VerifyDeps> = {}): VerifyDeps => ({ cfg: staging(), db: h.deps.db, objects: h.deps.objects, scanner, fetch: fakeFetch(), certExpiry: async () => new Date('2027-06-01T00:00:00Z'), ...over });
const st = (r: Awaited<ReturnType<typeof verifyEnvironment>>, name: string) => r.checks.find((c) => c.name.startsWith(name))?.status;
const now = new Date('2026-12-03T12:00:00Z');

describe('verifyEnvironment', () => {
  it('passes identity, storage round-trip, scanning, monitoring and endpoint checks when they are healthy', async () => {
    const r = await verifyEnvironment(deps(), { url: 'https://api.example.invalid', now });
    for (const n of ['discovery document', 'signing keys', 'write, read back, delete', 'ClamAV detects EICAR', 'error reporting', 'alerts', '/healthz', '/readyz', 'HSTS', 'TLS certificate', 'migrations', 'row-level security']) expect(st(r, n), n).toBe('pass');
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

  it('demo profile only warns or skips, so a developer laptop is not blocked', async () => {
    const r = await verifyEnvironment({ cfg: h.deps.cfg, db: h.deps.db, objects: h.deps.objects, scanner: { kind: 'none', scan: async () => ({ verdict: 'clean' }) } }, { now });
    expect(r.ok).toBe(true);
    expect(r.checks.every((c) => c.status !== 'fail')).toBe(true);
  });
});
