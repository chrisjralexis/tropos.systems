// Phase C.9.1.10: AI gateway assurance. Provider-call ordering (nothing leaves Tropos before the emergency switch,
// entitlement and price checks), fail-closed reservations for paid providers, the cost-overrun circuit breaker and the
// free-text data rule. A test double flagged `external` stands in for a paid provider; nothing leaves the process.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createMockProvider, unsupportedFigures, type AiProvider } from '../src/services/intelligence';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const EV = [{ ref: 'kpi:generation', label: 'Generation', value: 10, unit: 'kWh', quality: 'synthetic' }];
let n = 0;
const ask = (extra: Record<string, unknown> = {}) =>
  h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic', question: `fixed question ${++n}`, freeText: false, evidence: EV, ...extra });
/** A provider double that is "external" (paid) and records every call that would leave Tropos. */
function external(over: Partial<AiProvider> = {}) {
  const calls = { count: 0, complete: 0 };
  const m = createMockProvider();
  const p: AiProvider = {
    ...m, external: true,
    async countTokens(r) { calls.count++; return Math.ceil((r.system + r.prompt).length / 4); }, // the same count the mock reports as used
    async complete(r, s) { calls.complete++; return m.complete(r, s); },
    ...over,
  };
  return { p, calls };
}
const emergency = (off: boolean) => h.req('POST', '/v1/platform/ai/emergency', { as: U.admin, body: { off, reason: `C.9.1 test ${off ? 'off' : 'on'}` } });

beforeAll(async () => {
  h = await harness({ AI_PROVIDER: 'mock', AI_TIMEOUT_MS: '1000', AI_RATE_PER_TENANT_MIN: '500' });
  for (const b of [{ scope: 'platform', monthlyLimitUsd: 50 }, { scope: 'product', product: 'energy', monthlyLimitUsd: 25 }, { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour', monthlyLimitUsd: 5 }])
    expect((await h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: b })).status).toBe(200);
  const at = new Date(h.deps.now().getTime() - 60_000).toISOString();
  expect((await h.req('POST', '/v1/platform/ai/prices', { as: U.admin, body: { provider: 'mock', model: 'tropos-mock-1', effectiveFrom: at, inputUsdPerMTok: 1, outputUsdPerMTok: 1, source: 'TEST ONLY price for C.9.1 assurance tests' } })).status).toBe(201);
});
afterAll(async () => { h.deps.aiProvider = createMockProvider(); await h.close(); });

describe('AI-07: no external call (not even token counting) before the emergency switch, entitlement and price checks', () => {
  it('emergency off: the provider is never contacted', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    await emergency(true);
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'emergency_off' });
    expect(x.calls).toEqual({ count: 0, complete: 0 });
    await emergency(false);
  });
  it('organisation not entitled (no budget): the provider is never contacted', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    expect(await ask({ tenantId: 'ten_green' })).toMatchObject({ status: 'unavailable', reason: 'not_entitled' });
    expect(x.calls).toEqual({ count: 0, complete: 0 });
  });
  it('no recorded price: the provider is never contacted', async () => {
    const x = external({ name: 'unpriced', model: 'unpriced-1' }); h.deps.aiProvider = x.p;
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'no_price' });
    expect(x.calls).toEqual({ count: 0, complete: 0 });
  });
  it('C.9.2 (AI-C92-02): an organisation over its rate limit is refused before token counting', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    const before = h.deps.cfg.AI_RATE_PER_TENANT_MIN;
    (h.deps.cfg as { AI_RATE_PER_TENANT_MIN: number }).AI_RATE_PER_TENANT_MIN = 0; // a limit already reached
    try {
      expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'rate_limited' });
      expect(x.calls).toEqual({ count: 0, complete: 0 });
    } finally { (h.deps.cfg as { AI_RATE_PER_TENANT_MIN: number }).AI_RATE_PER_TENANT_MIN = before; }
  });
  it('an entitled request counts first, then dispatches once', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    expect((await ask()).status).toBe('ok');
    expect(x.calls).toEqual({ count: 1, complete: 1 });
  });
});

describe('AI-07: a paid provider is never reserved on a heuristic estimate (fail closed)', () => {
  it('a provider that cannot count tokens is refused before dispatch', async () => {
    const x = external({ countTokens: undefined }); h.deps.aiProvider = x.p;
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'token_count_unavailable' });
    expect(x.calls.complete).toBe(0);
  });
  it('a failed count is refused before dispatch, and nothing is reserved', async () => {
    const before = (await sys(`SELECT count(*)::int n FROM ai_usage`))[0].n;
    const x = external({ async countTokens() { throw new Error('count failed'); } }); h.deps.aiProvider = x.p;
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'token_count_unavailable' });
    expect(x.calls.complete).toBe(0);
    expect((await sys(`SELECT count(*)::int n FROM ai_usage`))[0].n).toBe(before);
  });
  it('the free in-process model still works without a count (it is not billed)', async () => {
    h.deps.aiProvider = createMockProvider();
    expect((await ask()).status).toBe('ok');
  });
});

describe('AI-09: the data rule covers the whole request, not only the evidence', () => {
  it('typed (free) text is refused by an external provider even for a synthetic site; nothing is sent', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    expect(await ask({ freeText: true, question: 'Is Mrs Example at 12 Fictional Road paying her invoices?' })).toMatchObject({ status: 'unavailable', reason: 'free_text_refused' });
    expect(await ask({ freeText: undefined })).toMatchObject({ status: 'unavailable', reason: 'free_text_refused' }); // unspecified = free text
    expect(x.calls).toEqual({ count: 0, complete: 0 });
  });
  it('customer evidence is refused by an external provider whatever the question', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    expect(await ask({ dataClass: 'customer' })).toMatchObject({ status: 'unavailable', reason: 'data_class_refused' });
    expect(x.calls).toEqual({ count: 0, complete: 0 });
  });
  it('the in-process model accepts typed questions (nothing leaves Tropos)', async () => {
    h.deps.aiProvider = createMockProvider();
    expect((await ask({ freeText: true })).status).toBe('ok');
  });
  it('the Energy Copilot route marks typed questions as free text and the suggested questions as fixed', async () => {
    const x = external(); h.deps.aiProvider = x.p;
    const site = 'esite_harbour_cold'; // ten_harbour's synthetic cold-store site (as in c8-intelligence)
    const typed = await h.req('POST', `/v1/energy/sites/${site}/copilot`, { as: U.harbour, body: { question: 'Anything unusual this month?' } });
    expect(typed.status).toBe(200);
    expect(typed.json.ai).toMatchObject({ status: 'unavailable' });
    expect(typed.json.ai.reason).toBe('free_text_refused');
    expect(x.calls.count + x.calls.complete).toBe(0);
    const fixed = await h.req('POST', `/v1/energy/sites/${site}/copilot`, { as: U.harbour, body: { question: 'How did this site perform over the last 30 days?' } });
    expect(fixed.json.ai).toMatchObject({ status: 'ok' });
    expect(x.calls).toEqual({ count: 1, complete: 1 });
  });
});

describe('C.9.2 (AI-C92-03): access withdrawn while a request is in flight', () => {
  /** A provider that switches AI off (or removes the entitlement) while it is "working", then answers normally. */
  const withdrawing = (withdraw: () => Promise<unknown>) => {
    const m = createMockProvider();
    return external({ async complete(r, s) { await withdraw(); return m.complete(r, s); } });
  };
  it('emergency switch thrown mid-call: the answer is withheld, its cost recorded, nothing cached', async () => {
    const x = withdrawing(() => emergency(true)); h.deps.aiProvider = x.p;
    const q = { question: 'withheld question' };
    expect(await ask(q)).toMatchObject({ status: 'unavailable', reason: 'emergency_off', detail: expect.stringMatching(/withheld/) });
    await emergency(false);
    const rows = await sys(`SELECT state, cost_micros FROM ai_usage WHERE outcome='withheld'`);
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe('settled');
    expect(Number(rows[0].cost_micros)).toBeGreaterThan(0);
    // Not cached: the same question goes to the provider again rather than replaying the withheld answer.
    const again = external(); h.deps.aiProvider = again.p;
    expect(await ask(q)).toMatchObject({ status: 'ok', cached: false });
    expect(again.calls.complete).toBe(1);
  });
  it('entitlement removed mid-call: the answer is withheld', async () => {
    const [b] = await sys(`SELECT id FROM ai_budgets WHERE scope='tenant' AND tenant_id='ten_harbour'`);
    const x = withdrawing(() => h.req('POST', `/v1/platform/ai/budgets/${b.id}/remove`, { as: U.admin, body: { reason: 'C.9.2 in-flight test' } })); h.deps.aiProvider = x.p;
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'not_entitled' });
    expect((await h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour', monthlyLimitUsd: 5 } })).status).toBe(200);
  });
});

describe('AI-08: cost-overrun circuit breaker', () => {
  it('a paid request that costs more than its reservation is billed in full and switches AI off (audited)', async () => {
    const m = createMockProvider();
    const x = external({ async complete(r, s) { const o = await m.complete(r, s); return { ...o, inputTokens: 200, outputTokens: 99_999 }; } });
    h.deps.aiProvider = x.p;
    const r = await ask();
    expect(r).toMatchObject({ status: 'ok', usage: { outputTokens: 99_999 } });
    expect((await sys(`SELECT cost_micros FROM ai_usage WHERE id=$1`, [(r as { usage: { id: string } }).usage.id]))[0].cost_micros).toBeTruthy();
    const [ctl] = await sys(`SELECT emergency_off, reason FROM ai_controls WHERE id=1`);
    expect(ctl.emergency_off).toBe(true);
    expect(ctl.reason).toMatch(/automatic: cost overrun/);
    expect((await sys(`SELECT count(*)::int n FROM audit_events WHERE action='platform.ai.emergency_off' AND actor_role='ai_gateway'`))[0].n).toBe(1);
    const after = external(); h.deps.aiProvider = after.p;
    expect(await ask()).toMatchObject({ status: 'unavailable', reason: 'emergency_off' });
    expect(after.calls).toEqual({ count: 0, complete: 0 });
    await emergency(false);
  });
  it('the free in-process model does not trip the breaker', async () => {
    const m = createMockProvider();
    h.deps.aiProvider = { ...m, async complete(r, s) { const o = await m.complete(r, s); return { ...o, outputTokens: 99_999 }; } };
    expect((await ask()).status).toBe('ok');
    expect((await sys(`SELECT emergency_off FROM ai_controls WHERE id=1`))[0].emergency_off).toBe(false);
  });
});

// C.9.2.7 (AI-C92-01): a citation must support the figure it is attached to.
describe('C.9.2 output evidence validation: cited figures must match the evidence', () => {
  const gen = { ref: 'kpi:generation', label: 'Generation (30 d)', value: 23639.1, unit: 'kWh', quality: 'synthetic' };
  const pr = { ref: 'kpi:pr', label: 'Performance ratio', value: 0.8, unit: null, quality: 'calculated' };
  it('accepts figures that equal a cited value at the precision written, including fraction ⇄ percent and label text', () => {
    expect(unsupportedFigures('Generation: 23639.1 kWh (synthetic).', [gen])).toEqual([]);
    expect(unsupportedFigures('Generation was about 23,639 kWh over 30 days.', [gen])).toEqual([]);
    expect(unsupportedFigures('Performance ratio: 80 % (calculated).', [pr])).toEqual([]);
    expect(unsupportedFigures('Performance ratio: 0.80.', [pr])).toEqual([]);
  });
  it('flags a figure that the cited evidence does not contain, even when the citation itself is real', () => {
    expect(unsupportedFigures('Generation: 31000 kWh (synthetic).', [gen])).toEqual(['31000']);
    expect(unsupportedFigures('Performance ratio: 92 %.', [pr])).toEqual(['92']);
    expect(unsupportedFigures('Generation: 23639.1 kWh.', [pr])).toEqual(['23639.1']); // cites the wrong indicator
  });
});
