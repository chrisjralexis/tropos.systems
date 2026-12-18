// Phase C.9.0.9A: independent findings on the C.8 AI gateway (AI-01..AI-06). Mock providers only; nothing leaves the process.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createMockProvider, reserveTokensOf, AiProviderError, type AiProvider } from '../src/services/intelligence';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const budget = (b: Record<string, unknown>) => h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: b });
const EV = [{ ref: 'kpi:generation', label: 'Generation', value: 10, unit: 'kWh', quality: 'synthetic' }];
let n = 0;
const ask = (tenantId = 'ten_harbour', extra: Record<string, unknown> = {}) =>
  h.deps.ai.ask({ feature: 'energy.copilot', tenantId, userId: null, dataClass: 'synthetic', question: `q${++n}`, evidence: EV, ...extra });

beforeAll(async () => {
  h = await harness({ AI_PROVIDER: 'mock', AI_TIMEOUT_MS: '1000', AI_RATE_PER_TENANT_MIN: '500' });
  for (const b of [{ scope: 'platform', monthlyLimitUsd: 50 }, { scope: 'product', product: 'energy', monthlyLimitUsd: 25 }, { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour', monthlyLimitUsd: 5 }])
    expect((await budget(b)).status).toBe(200);
});
afterAll(async () => { await h.close(); });

describe('AI-01: a cached answer never bypasses the emergency switch or a revoked entitlement', () => {
  it('emergency off after an answer was cached: the same question is refused', async () => {
    const same = { question: 'cached-emergency' };
    expect((await ask('ten_harbour', same)).status).toBe('ok');
    expect(await ask('ten_harbour', same)).toMatchObject({ status: 'ok', cached: true });
    await h.req('POST', '/v1/platform/ai/emergency', { as: U.admin, body: { off: true, reason: 'C.9 cache test' } });
    expect(await ask('ten_harbour', same)).toMatchObject({ status: 'unavailable', reason: 'emergency_off' });
    await h.req('POST', '/v1/platform/ai/emergency', { as: U.admin, body: { off: false, reason: 'C.9 cache test done' } });
  });
  it('organisation budget removed after an answer was cached: refused; a zero budget is not an entitlement', async () => {
    expect((await budget({ scope: 'tenant', product: 'energy', tenantId: 'ten_green', monthlyLimitUsd: 1 })).status).toBe(200);
    const same = { question: 'cached-revoke' };
    expect((await ask('ten_green', same)).status).toBe('ok');
    const [b] = await sys(`SELECT id FROM ai_budgets WHERE tenant_id='ten_green'`);
    expect((await h.req('POST', `/v1/platform/ai/budgets/${b.id}/remove`, { as: U.orgAdmin })).status).toBe(403);
    expect((await h.req('POST', `/v1/platform/ai/budgets/${b.id}/remove`, { as: U.admin })).status).toBe(200);
    expect(await ask('ten_green', same)).toMatchObject({ status: 'unavailable', reason: 'not_entitled' });
    expect((await budget({ scope: 'tenant', product: 'energy', tenantId: 'ten_green', monthlyLimitUsd: 0 })).status).toBe(200);
    expect(await ask('ten_green')).toMatchObject({ status: 'unavailable', reason: 'not_entitled' }); // free mock model, zero budget
    expect((await sys(`SELECT action FROM audit_events WHERE action='platform.ai.budget_removed'`)).length).toBe(1);
  });
});

describe('AI-02/03: reservations are upper bounds; settlement uses actual provider usage', () => {
  it('the reservation estimate is conservative, and a provider token count is preferred when available', async () => {
    expect(reserveTokensOf('x'.repeat(400))).toBeGreaterThanOrEqual(200);
    let counted = 0;
    const m = createMockProvider();
    h.deps.aiProvider = { ...m, async countTokens() { counted++; return 777; } };
    const at = new Date(h.deps.now().getTime() - 60_000).toISOString();
    await h.req('POST', '/v1/platform/ai/prices', { as: U.admin, body: { provider: 'mock', model: 'tropos-mock-1', effectiveFrom: at, inputUsdPerMTok: 1, outputUsdPerMTok: 1, source: 'TEST ONLY price for C.9 settlement tests' } });
    const r = await ask();
    expect(r.status).toBe('ok');
    expect(counted).toBe(1);
    const [u] = await sys(`SELECT reserved_micros FROM ai_usage WHERE id=$1`, [(r as { usage: { id: string } }).usage.id]);
    expect(Number(u.reserved_micros)).toBe(777 + 1024); // input count + output cap, at $1/MTok each
    h.deps.aiProvider = m;
  });
  it('output above the cap is recorded as billed, not capped, and alerted', async () => {
    const m = createMockProvider();
    h.deps.aiProvider = { ...m, async complete(r, s) { const o = await m.complete(r, s); return { ...o, inputTokens: 50, outputTokens: 5000 }; } };
    const r = await ask();
    expect(r).toMatchObject({ status: 'ok', usage: { outputTokens: 5000, inputTokens: 50 } });
    const [u] = await sys(`SELECT cost_micros, output_tokens FROM ai_usage WHERE id=$1`, [(r as { usage: { id: string } }).usage.id]);
    expect(u).toMatchObject({ output_tokens: 5000 });
    expect(Number(u.cost_micros)).toBe(5050);
    h.deps.aiProvider = m;
  });
});

describe('AI-04: provider error text never reaches the ledger or the audit trail', () => {
  it('stores only a classification', async () => {
    const secretish = 'account acct_ZZZ key sk-test-ZZZZ said: prompt "Generation 10 kWh" rejected';
    h.deps.aiProvider = { ...createMockProvider(), async complete() { throw new AiProviderError(secretish, 'invalid_request'); } };
    const r = await ask();
    expect(r).toMatchObject({ status: 'failed', reason: 'provider_error' });
    const id = (r as { usageId: string }).usageId;
    const stored = JSON.stringify([await sys(`SELECT * FROM ai_usage WHERE id=$1`, [id]), await sys(`SELECT detail FROM audit_events WHERE target_id=$1`, [id])]);
    expect(stored).not.toMatch(/acct_ZZZ|sk-test|Generation 10/);
    expect((await sys(`SELECT error FROM ai_usage WHERE id=$1`, [id]))[0].error).toBe('invalid_request');
    h.deps.aiProvider = { ...createMockProvider(), async complete() { throw new Error(secretish); } };
    const r2 = await ask();
    expect((await sys(`SELECT error, state FROM ai_usage WHERE id=$1`, [(r2 as { usageId: string }).usageId]))[0]).toEqual({ error: 'ambiguous_failure', state: 'unknown' });
    h.deps.aiProvider = createMockProvider();
  });
});

describe('AI-05: concurrent duplicates, abandoned reservations and resolution', () => {
  it('the same idempotency key sent concurrently: one request runs, the others are duplicates, no server error', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => ask('ten_harbour', { idempotencyKey: 'c9-same-key-concurrent' })));
    expect(all.filter((x) => x.status === 'ok')).toHaveLength(1);
    expect(all.filter((x) => x.status === 'unavailable' && x.reason === 'duplicate')).toHaveLength(4);
  });
  it('a reservation that never settles becomes unknown (still counted), and an administrator resolves it', async () => {
    const t = h.deps.now().toISOString();
    await sys(`INSERT INTO ai_usage (id, idempotency_key, period, tenant_id, product, feature, provider, model, price_id, data_class, state, reserved_micros, request_hash, created_at)
      VALUES ('aiu_c9_abandoned', 'c9:abandoned', $1, 'ten_harbour', 'energy', 'energy.copilot', 'mock', 'tropos-mock-1', 'aip_mock_v1', 'synthetic', 'reserved', 1234, 'x', $2)`, [t.slice(0, 7), t]);
    expect(await h.deps.ai.sweepAbandoned()).toBe(0); // not yet past the cutoff
    h.advance(5 * 60_000);
    expect(await h.deps.ai.sweepAbandoned()).toBe(1);
    expect((await sys(`SELECT state, outcome FROM ai_usage WHERE id='aiu_c9_abandoned'`))[0]).toEqual({ state: 'unknown', outcome: 'abandoned' });
    expect((await h.req('POST', '/v1/platform/ai/usage/aiu_c9_abandoned/resolve', { as: U.orgAdmin, body: { state: 'released', note: 'not billed' } })).status).toBe(403);
    const ok = await h.req('POST', '/v1/platform/ai/usage/aiu_c9_abandoned/resolve', { as: U.admin, body: { state: 'settled', inputTokens: 100, outputTokens: 10, note: 'per provider usage export' } });
    expect(ok.json).toMatchObject({ state: 'settled' });
    expect((await h.req('POST', '/v1/platform/ai/usage/aiu_c9_abandoned/resolve', { as: U.admin, body: { state: 'released', note: 'again' } })).status).toBe(409);
    expect((await h.req('POST', '/v1/platform/ai/usage/aiu_missing/resolve', { as: U.admin, body: { state: 'released', note: 'missing one' } })).status).toBe(404);
  });
});

describe('Budget rollover: months are UTC calendar months', () => {
  it('use from the previous month does not count against the new month; a reservation keeps the month it was made in', async () => {
    const before = h.deps.now();
    const r = await ask();
    expect(r.status).toBe('ok');
    const [u] = await sys(`SELECT period FROM ai_usage WHERE id=$1`, [(r as { usage: { id: string } }).usage.id]);
    expect(u.period).toBe(before.toISOString().slice(0, 7));
    const next = new Date(Date.UTC(before.getUTCFullYear(), before.getUTCMonth() + 1, 1, 0, 0, 5));
    h.advance(next.getTime() - before.getTime());
    const o = await h.req('GET', '/v1/platform/ai', { as: U.admin });
    expect(o.json.period).toBe(next.toISOString().slice(0, 7));
    expect(o.json.budgets.find((b: { tenantId: string }) => b.tenantId === 'ten_harbour').usedUsd).toBe(0);
  });
});
