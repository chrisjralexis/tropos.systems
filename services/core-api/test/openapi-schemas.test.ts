// Phase 6.4 §9 (G): the OpenAPI request/response schemas for charging sessions, wallet, payment initiation,
// provider callbacks, refunds and reconciliation cases are checked against REAL responses from the API, so the
// contract cannot drift silently. A small validator (type, nullable types, enum, required, properties, items, $ref,
// allOf, oneOf) avoids a new dependency.
//
// C.10.5 added every operation of Tropos Edge, and for those also the reverse: an answer holds nothing that the document
// does not describe. To cover another area, describe its answers in components/schemas, then add a test like the last one.
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { harness, U } from './helpers';
import { simulatorHeartbeat } from '../src/modules/sites';
import { signWebhook } from '../src/integrations/payments/sandbox';
import { canonicalRequest, keyFingerprint, SIGNATURE_HEADERS as H } from '@tropos/edge-protocol';
import { runEdgeMonitor } from '../src/services/edge-monitor';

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
/** Every field of an answer that its schema does not describe, so that a field cannot be added without the document. */
function undescribed(v: unknown, s: S, at = '$'): string[] {
  if (s.$ref) return undescribed(v, resolve(s.$ref), at);
  if (s.oneOf) return undescribed(v, s.oneOf.find((x: S) => !check(v, x, at).length) ?? {}, at);
  if (Array.isArray(v)) return v.flatMap((x, i) => undescribed(x, s.items ?? {}, `${at}[${i}]`));
  if (!v || typeof v !== 'object') return [];
  const flat = (x: S): S[] => (x.$ref ? flat(resolve(x.$ref)) : x.allOf ? x.allOf.flatMap(flat) : [x]);
  const known: S = Object.assign({}, ...flat(s).map((x) => x.properties ?? {})), other = flat(s).map((x) => x.additionalProperties).find(Boolean);
  return Object.entries(v).flatMap(([k, x]) => (known[k] ? undescribed(x, known[k], `${at}.${k}`) : other === true ? [] : other ? undescribed(x, other, `${at}.${k}`) : [`${at}.${k}: not in the document`]));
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

  it('Tropos Edge: every answer of every operation is as described, and nothing in it is undescribed (C.10.5)', async () => {
    const seen = new Set<string>();
    const as = (path: string, method: string, r: { status: number; json: any }) => {
      const documented = responseSchema(path, method, String(r.status));
      expect(check(r.json, documented), `${method} ${path}`).toEqual([]);
      expect(undescribed(r.json, documented), `${method} ${path}`).toEqual([]);
      seen.add(`${method} ${path}`);
      return r.json;
    };
    const G = '/v1/edge/gateways', by = { as: U.energyMgr };
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const der = publicKey.export({ type: 'spki', format: 'der' });
    const made = as(G, 'post', await h.req('POST', G, { ...by, body: { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', name: 'SYNTHETIC lab gateway', pollSeconds: 30 } }));
    const id = made.gateway.id as string;
    const signed = (method: 'GET' | 'POST', path: string, body?: unknown) => {
      const ts = h.deps.now().toISOString(), nonce = randomBytes(12).toString('hex');
      const signature = sign(null, Buffer.from(canonicalRequest(method, path, ts, nonce, body === undefined ? '' : JSON.stringify(body))), privateKey).toString('base64');
      return h.req(method, path, { headers: { 'content-type': 'application/json', [H.gateway]: id, [H.timestamp]: ts, [H.nonce]: nonce, [H.signature]: signature }, body });
    };
    const ago = (minutes: number) => new Date(h.deps.now().getTime() - minutes * 60_000).toISOString();
    const report = (more: Record<string, unknown> = {}) => ({ protocol: 1, agent: { version: '0.1.0' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [], polls: [], ...more });

    // Before anything has happened: everything unknown is null, and is described as such.
    expect(as(`${G}/{id}`, 'get', await h.req('GET', `${G}/${id}`, by)).gateway).toMatchObject({ lastSeenAt: null, lastHealth: null, agentVersion: null, healthReport: { acceptedAt: null, refusedAt: null, refusedReason: null } });
    const code = as(`${G}/{id}/enrolment-code`, 'post', await h.req('POST', `${G}/${id}/enrolment-code`, by)).enrolmentCode;
    as('/v1/edge/enrol', 'post', await h.req('POST', '/v1/edge/enrol', { body: { code, publicKey: der.toString('base64'), agentVersion: '0.1.0', hardware: 'SYNTHETIC lab' } }));
    as(`${G}/{id}/approve`, 'post', await h.req('POST', `${G}/${id}/approve`, { ...by, body: { fingerprint: keyFingerprint(der) } }));
    const map = (deviceId: string, unitId: number) => h.req('POST', `${G}/${id}/mappings`, { ...by, body: { deviceId, profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 15020, unitId } });
    as(`${G}/{id}/mappings`, 'post', await map('edev_harbour_inv1', 1));
    as('/v1/edge/profiles', 'get', await h.req('GET', '/v1/edge/profiles', by));
    expect(Object.keys(as('/v1/edge/config', 'get', await signed('GET', '/v1/edge/config')).profiles)).toEqual(['synthetic.inverter@1']);

    // Readings: good, without a value, rejected, old, and a counter that went backwards.
    const reading = (parameter: string, value: number | null, unit: string, minutes: number, more = {}) => ({ equipment: 'edev_harbour_inv1', parameter, value, unit, observedAt: ago(minutes), collectedAt: ago(minutes), profile: 'synthetic.inverter@1', quality: 'good', ...more });
    const batch = { protocol: 1, agent: { version: '0.1.0' }, configRevision: 1, batch: { id: 'batch_openapi_1', sequence: 1, createdAt: ago(0) }, observations: [
      reading('ac_active_power', 12.5, 'kW', 1), reading('ac_active_power', null, 'kW', 2, { quality: 'invalid' }), reading('ac_active_power', 1, 'W', 3), reading('ac_active_power', 3, 'kW', 7 * 60),
      reading('ac_energy_total_kwh', 100, 'kWh', 30), reading('ac_energy_total_kwh', 104, 'kWh', 20), reading('ac_energy_total_kwh', 2, 'kWh', 10)] };
    expect(as('/v1/edge/telemetry', 'post', await signed('POST', '/v1/edge/telemetry', batch))).toMatchObject({ accepted: 6, stale: 1, rejected: [{ index: 2 }] });
    expect(as('/v1/edge/telemetry', 'post', await signed('POST', '/v1/edge/telemetry', batch)).replayed).toBe(true);
    const read = as('/v1/edge/observations', 'get', await h.req('GET', '/v1/edge/observations?energySiteId=esite_harbour_cold', by));
    expect(read.data.some((o: any) => o.value === null)).toBe(true);
    expect(read.counters[0]).toMatchObject({ observedKwh: 4, resets: 1 });

    // Health: a full report, one without an id, and a refused one.
    const health = (more: Record<string, unknown>) => signed('POST', '/v1/edge/health', report(more));
    expect(as('/v1/edge/health', 'post', await health({})).receipt).toBeUndefined();
    const incidents = { reportId: randomBytes(12).toString('hex'), queueDepth: 5, oldestUnacknowledgedAt: ago(200), diskFreeBytes: 1_000_000, refusedObservations: 2,
      dataLoss: [{ id: 'loss_openapi_1', from: ago(90), to: ago(80), observations: 7, reason: 'queue_full' }], queueDamage: { at: ago(60), recovered: 3 },
      polls: [{ equipment: 'edev_harbour_inv1', ok: false, at: ago(1), error: 'timeout' }] };
    const receipt = as('/v1/edge/health', 'post', await health(incidents)).receipt;
    expect(receipt).toMatchObject({ gatewayId: id, dataLoss: [{ state: 'recorded' }], queueDamage: { state: 'recorded' } });
    expect((await health({ reportId: randomBytes(12).toString('hex'), dataLoss: [{ ...incidents.dataLoss[0], observations: 8 }] })).status).toBe(409);
    await runEdgeMonitor(h.deps);
    const full = as(`${G}/{id}`, 'get', await h.req('GET', `${G}/${id}`, by));
    expect(full.gateway).toMatchObject({ connectivity: 'online', lastHealth: { queueDepth: 5 }, healthReport: { refusedReason: 'conflicting_loss' } });
    for (const list of ['keys', 'enrolmentCodes', 'mappings', 'dataLoss', 'queueDamage', 'signals']) expect(full[list].length, list).toBeGreaterThan(0); // an empty list would prove nothing
    expect(full.mappings[0].communication).toMatchObject({ ok: false, error: 'timeout' });

    as(`${G}/{id}/mappings/{mappingId}/remove`, 'post', await h.req('POST', `${G}/${id}/mappings/${full.mappings[0].id}/remove`, by));
    as(`${G}/{id}/revoke`, 'post', await h.req('POST', `${G}/${id}/revoke`, { ...by, body: { reason: 'end of the synthetic trial' } }));
    expect(as(G, 'get', await h.req('GET', G, by)).data.find((x: any) => x.id === id)).toMatchObject({ status: 'revoked', revokeReason: 'end of the synthetic trial' });

    // Nobody can leave an operation of this area out of the document or out of this test.
    const area = Object.entries(spec.paths as S).filter(([p]) => p.startsWith('/v1/edge')).flatMap(([p, item]) => Object.keys(item as S).map((m) => `${m} ${p}`));
    expect([...seen].sort()).toEqual(area.sort());
  });

  it('the validator itself rejects wrong shapes (so a passing check means something)', () => {
    expect(check({ balance: { amountMinor: '5', currency: 'XCD' }, ledger: [], simulated: true }, schema('Wallet'))).not.toEqual([]);
    expect(check({ id: 'x', status: 'paid', receiptNumber: null }, schema('PaymentStatus'))).not.toEqual([]);
    expect(check({ received: true }, schema('WebhookReceipt'))).toEqual(['$.outcome: required']);
    expect(undescribed({ batchId: 'b', rejected: [{ index: 0, reason: 'x', hint: 1 }], extra: 1 }, schema('EdgeTelemetryAck'))).toEqual(['$.rejected[0].hint: not in the document', '$.extra: not in the document']);
    expect(undescribed({ data: [{ ref: 'a@1', key: 'a', colour: 'x' }], note: '' }, schema('EdgeProfileList'))).toEqual(['$.data[0].colour: not in the document']);
  });

  it('closing a facility and accepting replaced equipment: every answer is described, and nothing else is in it (C.10.6)', async () => {
    const SITE = 'esite_harbour_cold', at = '/v1/energy/sites/{id}/lifecycle';
    const ok = async (path: string, method: 'get' | 'post', status: string, url: string, as: string, body?: unknown) => {
      const r = await h.req(method.toUpperCase() as 'GET', url, { as, body });
      expect([path, String(r.status)], JSON.stringify(r.json)).toEqual([path, status]);
      expect(check(r.json, responseSchema(path, method, status)), path).toEqual([]);
      expect(undescribed(r.json, responseSchema(path, method, status)), path).toEqual([]);
      return r.json;
    };
    const claim = (await h.req('POST', '/v1/warranty-claims', { as: U.energyMgr, body: { deviceId: 'edev_harbour_inv2', faultDescription: 'SYNTHETIC fault for the contract' } })).json.id;
    for (const status of ['submitted', 'approved']) await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status, note: 'SYNTHETIC' } });
    const device = (await h.req('POST', `/v1/warranty-claims/${claim}/status`, { as: U.energyMgr, body: { status: 'replaced', note: 'SYNTHETIC', replacement: { manufacturer: 'SYNTHETIC', model: 'C', serial: 'SYN-CONTRACT-1' } } })).json.replacementDeviceId;
    const today = (await ok(at, 'get', '200', `/v1/energy/sites/${SITE}/lifecycle`, U.harbour)).today;
    const items = (await h.req('GET', `/v1/energy/sites/${SITE}/lifecycle`, { as: U.harbour })).json.template.map((t: any) => ({ key: t.key, result: 'pass', note: 'SYNTHETIC' }));
    const rec = await ok('/v1/energy/devices/{id}/recommissioning', 'post', '201', `/v1/energy/devices/${device}/recommissioning`, U.tech, { items });
    await ok('/v1/energy/recommissioning/{id}/submit', 'post', '200', `/v1/energy/recommissioning/${rec.id}/submit`, U.tech);
    await ok('/v1/energy/recommissioning/{id}/decision', 'post', '200', `/v1/energy/recommissioning/${rec.id}/decision`, U.harbour, { decision: 'accepted', acceptedOn: today });
    await sys(`UPDATE work_orders SET state='cancelled' WHERE energy_site_id=$1`, [SITE]); await sys(`UPDATE edge_gateways SET status='revoked', revoked_by=created_by, revoked_at=now(), revoke_reason='SYNTHETIC end' WHERE energy_site_id=$1 AND status NOT IN ('revoked','decommissioned')`, [SITE]);
    const ask = await ok('/v1/energy/sites/{id}/closures', 'post', '201', `/v1/energy/sites/${SITE}/closures`, U.energyMgr, { kind: 'close', closedOn: today, reason: 'SYNTHETIC closing for the contract test.' });
    await ok('/v1/energy/closures/{id}/decision', 'post', '200', `/v1/energy/closures/${ask.id}/decision`, U.harbour, { decision: 'applied' });
    expect((await ok(at, 'get', '200', `/v1/energy/sites/${SITE}/lifecycle`, U.harbour)).state).toBe('closed');
  });
});
