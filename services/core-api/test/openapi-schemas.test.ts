// Phase 6.4 §9 (G): the OpenAPI request/response schemas for charging sessions, wallet, payment initiation,
// provider callbacks, refunds and reconciliation cases are checked against REAL responses from the API, so the
// contract cannot drift silently. A small validator (type, nullable types, enum, required, properties, items, $ref,
// allOf, oneOf) avoids a new dependency.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { harness, U } from './helpers';
import { simulatorHeartbeat } from '../src/modules/sites';
import { signWebhook } from '../src/integrations/payments/sandbox';

type S = Record<string, any>;
const spec = parse(readFileSync(new URL('../../../docs/api/openapi.yaml', import.meta.url), 'utf8')) as S;
const resolve = (ref: string): S => ref.replace(/^#\//, '').split('/').reduce((o: S, k) => o?.[k], spec);

/** Returns a list of problems (empty when the value conforms). */
function check(v: unknown, s: S, at = '$'): string[] {
  if (s.$ref) { const r = resolve(s.$ref); return r ? check(v, r, at) : [`${at}: unresolved ${s.$ref}`]; }
  if (s.allOf) return s.allOf.flatMap((x: S) => check(v, x, at));
  if (s.oneOf) { const ok = s.oneOf.filter((x: S) => !check(v, x, at).length).length; return ok === 1 ? [] : [`${at}: matches ${ok} of oneOf`]; }
  const out: string[] = [];
  if (s.type) {
    const types: string[] = Array.isArray(s.type) ? s.type : [s.type];
    const actual = v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
    const fits = types.some((t) => t === actual || (t === 'number' && actual === 'integer'));
    if (!fits) return [`${at}: expected ${types.join('|')}, got ${actual}`];
  }
  if (s.enum && !s.enum.includes(v)) out.push(`${at}: ${JSON.stringify(v)} not in enum`);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of s.required ?? []) if (!(k in (v as S))) out.push(`${at}.${k}: required`);
    for (const [k, ps] of Object.entries(s.properties ?? {})) if (k in (v as S)) out.push(...check((v as S)[k], ps as S, `${at}.${k}`));
  }
  if (Array.isArray(v) && s.items) v.forEach((x, i) => out.push(...check(x, s.items, `${at}[${i}]`)));
  return out;
}
const schema = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const responseSchema = (path: string, method: string, status: string) => spec.paths[path][method].responses[status].content['application/json'].schema as S;

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, a: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, a)).then((r) => r.rows);
const FIN = 'finance.controller@example.invalid';
const SECRET = 'dev-only-webhook-secret-change-me-0000';

describe('OpenAPI schemas match real responses', () => {
  it('every $ref in the document resolves', () => {
    const refs = [...JSON.stringify(spec).matchAll(/"\$ref":"([^"]+)"/g)].map((m) => m[1]!);
    expect(refs.length).toBeGreaterThan(30);
    expect([...new Set(refs)].filter((r) => !resolve(r))).toEqual([]);
  });

  it('the money-moving operations document request and response schemas, auth and error responses', () => {
    const ops: [string, string, string][] = [
      ['/v1/sessions', 'post', '201'], ['/v1/sessions/{id}', 'get', '200'], ['/v1/sessions/{id}/stop', 'post', '200'], ['/v1/wallet', 'get', '200'],
      ['/v1/wallet/topups/checkout', 'post', '201'], ['/v1/payments/{id}/status', 'get', '200'], ['/v1/payments/webhooks/{provider}', 'post', '200'],
      ['/v1/payments/{id}/refunds', 'post', '201'], ['/v1/payments/recon-cases', 'get', '200'], ['/v1/payments/recon-cases/{id}', 'get', '200'],
      ['/v1/payments/recon-cases/{id}/evidence', 'post', '201'], ['/v1/payments/recon-cases/{id}/resolve', 'post', '200'],
    ];
    for (const [p, m, st] of ops) {
      expect(responseSchema(p, m, st), `${m} ${p}`).toBeTruthy();
      const op = spec.paths[p][m];
      if (m === 'post' && !p.endsWith('/stop')) expect(op.requestBody?.content?.['application/json']?.schema, `${m} ${p} request`).toBeTruthy();
      if (!p.includes('webhooks')) expect(op.responses['401'] ?? op.responses['403'], `${m} ${p} auth errors`).toBeTruthy();
    }
  });

  it('session start, stop and read; recon case lifecycle; refund; wallet; checkout, status and webhook', async () => {
    // A card session whose capture reached the provider but whose answer was lost (ambiguous outcome).
    const site = await h.req('GET', '/v1/sites/reap-grand-anse');
    const connectorNo = site.json.chargers.flatMap((c: any) => c.connectors).findIndex((k: any) => k.status === 'available' && k.standard === 'CCS2') + 1;
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo, vehicleId: 'veh_kona', paymentMethod: 'card_sandbox', idempotencyKey: 'p64-openapi-01' } });
    expect(start.status).toBe(201);
    expect(check(start.json, responseSchema('/v1/sessions', 'post', '201'))).toEqual([]);
    h.advance(6_000); await h.svc.tick();
    for (let m = 0; m < 10; m += 5) { h.advance(5 * 60_000); await simulatorHeartbeat(h.deps); await h.svc.tick(); }
    const orig = h.deps.payments.capture.bind(h.deps.payments);
    h.deps.payments.capture = async (i) => { await orig(i); throw new Error('provider timeout after 30 s'); };
    const stop = await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as: U.driver });
    expect(check(stop.json, responseSchema('/v1/sessions/{id}/stop', 'post', '200'))).toEqual([]);
    for (let i = 0; i < 3; i++) { h.advance(3 * 60_000); await h.svc.tick(); }
    h.deps.payments.capture = orig;
    const read = await h.req('GET', `/v1/sessions/${start.json.id}`, { as: U.driver });
    expect(check(read.json, responseSchema('/v1/sessions/{id}', 'get', '200'))).toEqual([]);
    const pay = (await sys('SELECT id, amount_minor, currency, provider_ref FROM payments WHERE session_id=$1', [start.json.id]))[0];

    const id = (await h.req('POST', `/v1/payments/${pay.id}/recon-cases`, { as: U.operator })).json.id;
    const list = await h.req('GET', '/v1/payments/recon-cases?tenantId=ten_reap', { as: U.operator });
    expect(list.json.data.length).toBeGreaterThan(0);
    expect(check(list.json, responseSchema('/v1/payments/recon-cases', 'get', '200'))).toEqual([]);
    const lk = await h.req('POST', `/v1/payments/recon-cases/${id}/lookup`, { as: U.operator });
    const hit = lk.json.results.find((r: any) => r.found);
    const ev = await h.req('POST', `/v1/payments/recon-cases/${id}/evidence`, { as: U.operator, body: { source: 'provider_settlement_report', providerStatus: 'captured', providerRef: hit.providerRef, amountMinor: Number(pay.amount_minor), currency: pay.currency, documentRef: 'settlement report (sandbox)' } });
    expect(ev.status, JSON.stringify(ev.json)).toBe(201);
    expect(check(ev.json, responseSchema('/v1/payments/recon-cases/{id}/evidence', 'post', '201'))).toEqual([]);
    const detail = await h.req('GET', `/v1/payments/recon-cases/${id}`, { as: U.operator });
    expect(check(detail.json, schema('ReconCaseDetail'))).toEqual([]);
    const res = await h.req('POST', `/v1/payments/recon-cases/${id}/resolve`, { as: FIN, body: { resolution: 'capture_confirmed', note: 'Provider settlement shows the capture' } });
    expect(res.status).toBe(200);
    expect(check(res.json, schema('ReconResolution'))).toEqual([]);

    const refund = await h.req('POST', `/v1/payments/${pay.id}/refunds`, { as: U.operator, body: { amountMinor: 100, reason: 'contract test', idempotencyKey: 'p64-openapi-refund-01' } });
    expect(refund.status).toBe(201);
    expect(check(refund.json, schema('Refund'))).toEqual([]);

    const wallet = await h.req('GET', '/v1/wallet', { as: U.driver });
    expect(check(wallet.json, schema('Wallet'))).toEqual([]);
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 2000, idempotencyKey: 'p64-openapi-checkout-01' } });
    expect(co.status).toBe(201);
    expect(check(co.json, schema('Checkout'))).toEqual([]);
    expect(check((await h.req('GET', `/v1/payments/${co.json.paymentId}/status`, { as: U.driver })).json, schema('PaymentStatus'))).toEqual([]);
    const ref = (await sys('SELECT provider_ref FROM payments WHERE id=$1', [co.json.paymentId]))[0].provider_ref;
    const event = { id: 'evt_p64_openapi_1', type: 'payment.captured', providerRef: ref, amountMinor: 2000, currency: 'XCD', occurredAt: h.deps.now().toISOString() };
    expect(check(event, spec.paths['/v1/payments/webhooks/{provider}'].post.requestBody.content['application/json'].schema)).toEqual([]);
    const hook = await h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'content-type': 'application/json', 'x-tropos-signature': signWebhook(SECRET, JSON.stringify(event), h.deps.now()) }, body: event });
    expect(hook.status).toBe(200);
    expect(check(hook.json, schema('WebhookReceipt'))).toEqual([]);
    expect(hook.json.outcome).toBe('applied');
  });

  it('the validator itself rejects wrong shapes (so a passing check means something)', () => {
    expect(check({ balance: { amountMinor: '5', currency: 'XCD' }, ledger: [], simulated: true }, schema('Wallet'))).not.toEqual([]);
    expect(check({ id: 'x', status: 'paid', receiptNumber: null }, schema('PaymentStatus'))).not.toEqual([]);
    expect(check({ received: true }, schema('WebhookReceipt'))).toEqual(['$.outcome: required']);
  });
});
