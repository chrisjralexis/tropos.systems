import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { loadConfig, profileOf, SETTINGS } from '../src/config';

const readAll = (p: string): string => (statSync(p).isDirectory() ? readdirSync(p).filter((n) => n !== 'node_modules' && !n.startsWith('.')).map((n) => readAll(path.join(p, n))).join('\n') : readFileSync(p, 'utf8'));

const strong = 'x'.repeat(40);
const oidc = { AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos' };

describe('environment profiles', () => {
  it('demo allows dev sign-in and embedded PGlite', () => {
    const c = loadConfig({} as never);
    expect(profileOf(c)).toBe('demo');
    expect(c.AUTH_MODE).toBe('dev');
  });
  it('staging refuses dev sign-in, weak session secrets, PGlite and per-instance rate limits', () => {
    expect(() => loadConfig({ TROPOS_ENV: 'staging', AUTH_MODE: 'dev', DEV_AUTH_SECRET: strong } as never)).toThrow(/AUTH_MODE=dev is not allowed in staging/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc } as never)).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full' } as never)).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: strong } as never)).toThrow(/RATE_LIMIT_STORE/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres', AUTH_RATE_LIMIT_PER_MIN: '1000' } as never)).toThrow(/AUTH_RATE_LIMIT_PER_MIN/);
    const ok = loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' } as never);
    expect(profileOf(ok)).toBe('staging');
    expect(ok.SIMULATION).toBe('on'); // staging stays simulated
    expect(ok.ENTITLEMENT_MODE).toBe('enforce'); // C.9.1: enforced by default outside the demo
  });
  it('production requires a production profile and refuses simulation and seeding', () => {
    const base = { TROPOS_ENV: 'production', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres' };
    expect(() => loadConfig(base as never)).toThrow(/DEPLOYMENT_PROFILE is required/);
    const prod = { ...base, DEPLOYMENT_PROFILE: 'energy_production' };
    expect(() => loadConfig({ ...prod, SIMULATION: 'on' } as never)).toThrow(/SIMULATION/);
    expect(() => loadConfig(prod as never)).toThrow(/UPLOAD_SCANNER/);
    expect(() => loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav' } as never)).toThrow(/AUTO_SEED/);
    const ok = loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' } as never);
    expect(profileOf(ok)).toBe('production');
    expect(ok.SIMULATION).toBe('off');
    // A weak previous session secret is refused too.
    expect(() => loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', SESSION_SECRET_PREVIOUS: 'short' } as never)).toThrow(/SESSION_SECRET_PREVIOUS/);
  });
});

describe('C.9.0.9B: staging and production databases use TLS; only a local rehearsal may skip it', () => {
  const base = { TROPOS_ENV: 'staging', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos', SESSION_SECRET: 'q'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', AUTO_SEED: 'off' };
  it('refuses a staging database URL without verified TLS; accepts only sslmode=verify-full', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos' } as never)).toThrow(/sslmode=verify-full/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=disable' } as never)).toThrow(/sslmode=verify-full/);
    // C.9.1 (DEP-05): require/verify-ca are refused (they lose verification in pg v9); uselibpqcompat weakens it today.
    for (const m of ['require', 'verify-ca', 'prefer'])
      expect(() => loadConfig({ ...base, DATABASE_URL: `postgres://u@pg.example.invalid/tropos?sslmode=${m}` } as never)).toThrow(/sslmode=verify-full/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=verify-full&uselibpqcompat=true' } as never)).toThrow(/uselibpqcompat/);
    expect(loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=verify-full' } as never).TROPOS_ENV).toBe('staging');
  });
  it('the rehearsal marker allows a local database in staging only; production refuses the marker', () => {
    expect(loadConfig({ ...base, DATABASE_URL: 'postgres://u@db:5432/tropos', TROPOS_REHEARSAL: 'local' } as never).TROPOS_REHEARSAL).toBe('local');
    expect(() => loadConfig({ ...base, TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DATABASE_URL: 'postgres://u@db/tropos?sslmode=verify-full', TROPOS_REHEARSAL: 'local' } as never)).toThrow(/never production/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@db/tropos', TROPOS_REHEARSAL: 'yes' } as never)).toThrow();
  });
});

describe('C.9.1 (DEP-04): genuine staging cannot run with security controls switched off by an override', () => {
  const staging = { TROPOS_ENV: 'staging', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos', SESSION_SECRET: 'q'.repeat(48),
    RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', AUTO_SEED: 'off', DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=verify-full' };
  it('refuses staging without an audience: a token made for any other application would be accepted (Stage 6A)', () => { expect(() => loadConfig({ ...staging, OIDC_AUDIENCE: undefined } as unknown as NodeJS.ProcessEnv)).toThrow(/OIDC_AUDIENCE is required in staging/); });
  it('the compliant staging configuration starts, with entitlements enforced', () => {
    expect(loadConfig(staging as never).ENTITLEMENT_MODE).toBe('enforce');
  });
  it.each([
    [{ UPLOAD_SCANNER: 'none' }, /UPLOAD_SCANNER=clamav/],
    [{ OBJECT_STORAGE: 'local' }, /OBJECT_STORAGE=s3/],
    [{ ENTITLEMENT_MODE: 'report' }, /ENTITLEMENT_MODE=enforce/],
    [{ AUTO_SEED: 'on' }, /AUTO_SEED/],
    [{ AUTH_MODE: 'dev', DEV_AUTH_SECRET: 'q'.repeat(48) }, /AUTH_MODE=dev/],
    [{ RATE_LIMIT_STORE: 'memory' }, /RATE_LIMIT_STORE/],
  ])('refuses the override %j', (over, re) => {
    expect(() => loadConfig({ ...staging, ...over } as never)).toThrow(re);
  });
  it('a named local rehearsal may use local storage and report-only entitlements, but never skips malware scanning', () => {
    const rehearsal = { ...staging, TROPOS_REHEARSAL: 'local', DATABASE_URL: 'postgres://u@db:5432/tropos', OBJECT_STORAGE: 'local', ENTITLEMENT_MODE: 'report' };
    expect(loadConfig(rehearsal as never).OBJECT_STORAGE).toBe('local');
    expect(() => loadConfig({ ...rehearsal, UPLOAD_SCANNER: 'none' } as never)).toThrow(/UPLOAD_SCANNER=clamav/);
  });
});

describe('.env.example (C.10.4)', () => {
  const file = path.resolve(__dirname, '../../../.env.example');
  const text = readFileSync(file, 'utf8');
  const names = new Set([...text.matchAll(/^(?:# )?([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]!));

  it('used as it stands, it starts the development profile with the built-in development values', () => {
    const c = loadConfig(parseEnv(text) as never), plain = loadConfig({} as never);
    expect(profileOf(c)).toBe('demo');
    expect(c.CAPS).toEqual(plain.CAPS);
    for (const k of ['SESSION_SECRET', 'DEV_AUTH_SECRET', 'PAYMENT_WEBHOOK_SECRET', 'AI_PROVIDER', 'MAIL_PROVIDER', 'ENERGY_CONNECTORS', 'UPLOAD_SCANNER'] as const) expect(c[k], k).toBe(plain[k]);
  });
  it('names every setting of Tropos Core, and nothing that no part of Tropos reads', () => {
    expect(SETTINGS.filter((k) => !names.has(k)), 'add the setting to .env.example').toEqual([]);
    const root = path.resolve(__dirname, '../../..');
    const elsewhere = ['tools', 'scripts', 'deploy', 'apps/energy/server.mjs', 'apps/energy/vite.config.ts', 'apps/driver/src', 'services/core-api/src'].map((p) => readAll(path.join(root, p))).join('\n');
    expect([...names].filter((n) => !SETTINGS.includes(n) && !n.startsWith('CAP_') && !elsewhere.includes(n)), 'unknown setting').toEqual([]);
  });
  it('holds no secret', () => {
    for (const m of text.matchAll(/^(?:# )?([A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|KEY)[A-Z0-9_]*)=([^\n#]*)/gm)) if (!/^ACCESS_TOKEN_TTL|^REFRESH_TOKEN_TTL/.test(m[1]!)) expect(m[2]!.trim(), m[1]).toBe('');
  });
});

describe('a setting without a value counts as not set (C.10.4)', () => {
  it('blank secrets are judged like the built-in development ones: refused outside development', () => {
    const staging = { TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'b', SESSION_SECRET: '' };
    expect(() => loadConfig(staging as never)).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ ...staging, DATABASE_URL: '' } as never)).toThrow(/DATABASE_URL/);
  });
  it('a blank environment name is refused, not taken as development', () => {
    expect(() => loadConfig({ TROPOS_ENV: '' } as never)).toThrow();
  });
});

describe('Stage 5: where the API listens when nobody says so', () => {
  it('on a developer\'s computer for this computer only, because anybody is let in there; for a private preview and with HOST as asked', () => {
    expect(loadConfig({ TROPOS_ENV: 'development' }).HOST).toBe('127.0.0.1'); expect(loadConfig({ TROPOS_ENV: 'development', HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0'); expect(loadConfig({ TROPOS_ENV: 'development', REPL_ID: 'x' }).HOST).toBe('0.0.0.0');
  });
});
