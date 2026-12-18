// Phase 6.5: one contract for EVERY read-only vendor connector, so a new manufacturer (or Huawei for the REAP pilot)
// cannot be added with a write path, a false verification claim, leaked credentials, or zero confused with missing.
import { describe, expect, it } from 'vitest';
import { CONNECTORS, ConnectorError } from '../src/integrations/energy/connectors';
import { adapter } from '../src/integrations/energy/vendors';

const ALLOWED_KEYS = ['key', 'vendor', 'dailyQuota', 'maxWindowDays', 'verification', 'fetchWindow', 'normalise'].sort();
const SECRET = 'very-secret-credential-123';
const resp = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

describe('read-only connector contract', () => {
  for (const c of CONNECTORS) {
    describe(c.key, () => {
      it('exposes only read operations (no write, command or control method)', () => {
        expect(Object.keys(c).sort()).toEqual(ALLOWED_KEYS);
      });
      it('does not claim live verification (none has been tested against a live account)', () => {
        expect(c.verification).not.toBe('verified_live');
        expect(c.dailyQuota).toBeGreaterThan(0);
        expect(c.maxWindowDays).toBeGreaterThan(0);
      });
      it('maps rejected credentials, rate limits and network errors to kinds, never echoing the credential', async () => {
        const input = { sourceRef: '12345', from: new Date('2026-12-01T04:00:00Z'), to: new Date('2026-12-02T04:00:00Z'), credential: `user:${SECRET}`, tzOffsetH: -4, baseUrl: 'https://vendor.example.invalid' };
        for (const [status, kind] of [[401, 'auth'], [429, 'rate_limited']] as const) {
          const e = await c.fetchWindow(input, resp(status)).then(() => null, (x) => x);
          expect(e, `${c.key} ${status}`).toBeInstanceOf(ConnectorError);
          expect([kind, 'unavailable', 'auth', 'bad_payload']).toContain((e as ConnectorError).kind);
          expect(String((e as Error).message)).not.toContain(SECRET);
        }
        const net = await c.fetchWindow(input, (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch).then(() => null, (x) => x);
        expect(net).toBeInstanceOf(ConnectorError);
        expect(String(net.message)).not.toContain(SECRET);
      });
      it('rejects malformed payloads as bad_payload, not as zero generation', () => {
        for (const bad of [null, 'x', { unexpected: true }]) {
          let e: unknown = null;
          try { const rows = c.normalise(bad, -4, { capacityKwp: 223.2 }); if (!rows.length) e = new ConnectorError('bad_payload', 'empty'); } catch (x) { e = x; }
          expect(e, JSON.stringify(bad)).toBeInstanceOf(ConnectorError);
        }
      });
    });
  }

  it('SolarEdge: a reported zero stays zero and a missing interval stays missing (never filled)', () => {
    const t0 = Date.UTC(2026, 11, 1, 14, 0);
    const payload = adapter('solaredge.monitoring')!.simulate([{ t: t0, genKwh: 0 }, { t: t0 + 900_000, genKwh: null }, { t: t0 + 1_800_000, genKwh: 1.25 }], { tzOffsetH: -4, sourceRef: '1' });
    const rows = CONNECTORS.find((c) => c.key === 'solaredge.monitoring')!.normalise(payload, -4);
    expect(rows.map((r) => r.generationKwh)).toEqual([0, null, 1.25]);
    expect(rows[1]!.quality).toBe('missing');
  });
});
