// Phase C.8.6–C.8.8: Tropos Intelligence gateway, financial controls and the Energy Copilot demonstration path.
// Only the in-process mock provider and test doubles are used: nothing leaves the process, nothing is paid for.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { AiProviderError, createMockProvider, redactForAi, type AiProvider } from '../src/services/intelligence';
import { loadConfig } from '../src/config';

const SITE = 'esite_harbour_cold', OTHER_SITE = 'esite_coral_resort';
let n = 0;
const q = () => `How is this site performing? (${++n})`;

describe('C.8.6 with AI off (the default): core features keep working', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });

  it('the copilot returns the calculated indicators without an AI answer; performance is unaffected', async () => {
    expect(h.deps.cfg.AI_PROVIDER).toBe('off');
    const r = await h.req('POST', `/v1/energy/sites/${SITE}/copilot`, { as: U.harbour, body: { question: q() } });
    expect(r.status).toBe(200);
    expect(r.json.answer).toBeNull();
    expect(r.json.ai).toMatchObject({ status: 'unavailable', reason: 'ai_off' });
    expect(r.json.evidence.length).toBeGreaterThan(0);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/performance`, { as: U.harbour })).status).toBe(200);
    expect((await h.deps.db.sys((qq) => qq.query('SELECT count(*)::int n FROM ai_usage'))).rows[0]).toMatchObject({ n: 0 });
  });
});

describe('C.8.6–C.8.8 with the mock provider', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((qq) => qq.query<any>(sql, args)).then((r) => r.rows as T[]);
  const budget = (b: Record<string, unknown>, as = U.admin) => h.req('POST', '/v1/platform/ai/budgets', { as, body: b });
  const copilot = (site = SITE, as = U.harbour, extra: Record<string, unknown> = {}) => h.req('POST', `/v1/energy/sites/${site}/copilot`, { as, body: { question: q(), ...extra } });
  const ask = (tenantId: string, provider?: AiProvider) => {
    if (provider) h.deps.aiProvider = provider;
    return h.deps.ai.ask({ feature: 'energy.copilot', tenantId, userId: null, dataClass: 'synthetic', question: q(), evidence: [{ ref: 'kpi:generation', label: 'Generation', value: 1234, unit: 'kWh', quality: 'synthetic' }] });
  };
  beforeAll(async () => { h = await harness({ AI_PROVIDER: 'mock', AI_TIMEOUT_MS: '1000', AI_RATE_PER_TENANT_MIN: '100' }); });
  afterAll(async () => { await h.close(); });

  it('production refuses the mock provider; external providers are not configurable at all', () => {
    const prod = { TROPOS_ENV: 'production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DEPLOYMENT_PROFILE: 'energy_production' };
    expect(loadConfig(prod as never).AI_PROVIDER).toBe('off');
    expect(() => loadConfig({ ...prod, AI_PROVIDER: 'mock' } as never)).toThrow(/AI_PROVIDER=mock/);
    expect(() => loadConfig({ TROPOS_ENV: 'test', AI_PROVIDER: 'anthropic' } as NodeJS.ProcessEnv)).toThrow();
  });

  it('without budgets nobody is entitled; the evidence is still returned', async () => {
    const r = await copilot();
    expect(r.status).toBe(200);
    expect(r.json.ai).toMatchObject({ status: 'unavailable', reason: 'not_entitled' });
    expect(r.json.evidence.length).toBeGreaterThan(0);
  });

  it('only platform administrators manage AI controls (organisation administrators and members are refused)', async () => {
    for (const as of [U.orgAdmin, U.harbour, U.energyMgr]) {
      expect((await h.req('GET', '/v1/platform/ai', { as })).status).toBe(403);
      expect((await budget({ scope: 'platform', monthlyLimitUsd: 1000 }, as)).status).toBe(403);
      expect((await h.req('POST', '/v1/platform/ai/emergency', { as, body: { off: true, reason: 'not allowed' } })).status).toBe(403);
      expect((await h.req('POST', '/v1/platform/ai/prices', { as, body: { provider: 'mock', model: 'x1', effectiveFrom: '2026-01-02T00:00:00Z', inputUsdPerMTok: 0, outputUsdPerMTok: 0, source: 'test only' } })).status).toBe(403);
    }
    expect((await h.req('GET', '/v1/platform/ai')).status).toBe(401);
  });

  it('with platform, product and organisation budgets the copilot explains the indicators, citing only given evidence', async () => {
    expect((await budget({ scope: 'platform', monthlyLimitUsd: 50 })).status).toBe(200);
    expect((await budget({ scope: 'product', product: 'energy', monthlyLimitUsd: 25 })).status).toBe(200);
    expect((await budget({ scope: 'tenant', product: 'energy', tenantId: 'ten_harbour', monthlyLimitUsd: 5 })).status).toBe(200);
    expect((await budget({ scope: 'tenant', product: 'energy', monthlyLimitUsd: 5 })).status).toBe(400); // organisation missing
    const question = 'Why is output low? Contact me at ops.person@example.invalid or +1 473 555 0100';
    const r = await h.req('POST', `/v1/energy/sites/${SITE}/copilot`, { as: U.harbour, body: { question } });
    expect(r.status).toBe(200);
    expect(r.json.ai).toMatchObject({ status: 'ok', provider: 'mock', model: 'tropos-mock-1', costUsd: 0 });
    const refs = new Set(r.json.evidence.map((e: { ref: string }) => e.ref));
    for (const f of r.json.answer.findings) for (const e of f.evidence) expect(refs.has(e)).toBe(true);
    // Metadata only: neither the question nor the answer is stored, in usage or in the audit trail.
    const [u] = await sys(`SELECT * FROM ai_usage WHERE tenant_id='ten_harbour' ORDER BY created_at DESC LIMIT 1`);
    expect(u).toMatchObject({ state: 'settled', outcome: 'ok', feature: 'energy.copilot', data_class: 'synthetic' });
    const stored = JSON.stringify([u, await sys(`SELECT detail FROM audit_events WHERE action='ai.request'`)]);
    expect(stored).not.toContain('ops.person');
    expect(stored).not.toContain('Why is output low');
  });

  it('inputs are redacted before any provider sees them', async () => {
    let seen = '';
    const mock = createMockProvider();
    h.deps.aiProvider = { ...mock, async complete(r, s) { seen = r.prompt; return mock.complete(r, s); } };
    try {
      await h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic', question: `Send to ops.person@example.invalid, +1 473 555 0100, https://x.example.invalid/?t=1 ${'k'.repeat(40)}`, evidence: [{ ref: 'kpi:generation', label: 'Generation', value: 1, unit: 'kWh', quality: 'synthetic' }] });
      expect(seen).not.toMatch(/ops\.person|555 0100|https:|kkkkkkkk/);
      expect(redactForAi('a.b@example.invalid')).toBe('[address]');
    } finally { h.deps.aiProvider = mock; }
  });

  it('cross-tenant: a user cannot ask about another organisation\'s site', async () => {
    const r = await copilot(OTHER_SITE, U.harbour);
    expect([403, 404]).toContain(r.status);
    expect(r.json.evidence).toBeUndefined();
  });

  it('an external provider is refused customer data before any reservation', async () => {
    const before = (await sys(`SELECT count(*)::int n FROM ai_usage`))[0].n;
    let called = false;
    h.deps.aiProvider = { name: 'external-test', model: 'ext-1', external: true, async complete() { called = true; return { text: '{}', inputTokens: 1, outputTokens: 1 }; } };
    try {
      const r = await h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'customer', question: q(), evidence: [] });
      expect(r).toMatchObject({ status: 'unavailable', reason: 'data_class_refused' });
      expect(called).toBe(false);
      expect((await sys(`SELECT count(*)::int n FROM ai_usage`))[0].n).toBe(before);
      // A model with no recorded price is never dispatched (fail closed).
      expect(await h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic', question: q(), freeText: false, evidence: [] })).toMatchObject({ status: 'unavailable', reason: 'no_price' });
      expect(called).toBe(false);
    } finally { h.deps.aiProvider = createMockProvider(); }
  });

  it('mock failures: a definite error releases the reservation; a timeout stays counted as unknown; bad output is refused', async () => {
    const fail: AiProvider = { ...createMockProvider(), async complete() { throw new AiProviderError('refused'); } };
    const r1 = await ask('ten_harbour', fail);
    expect(r1).toMatchObject({ status: 'failed', reason: 'provider_error' });
    expect((await sys(`SELECT state FROM ai_usage WHERE id=$1`, [(r1 as { usageId: string }).usageId]))[0].state).toBe('released');
    const hang: AiProvider = { ...createMockProvider(), complete: () => new Promise(() => {}) };
    const r2 = await ask('ten_harbour', hang);
    expect(r2).toMatchObject({ status: 'failed', reason: 'timeout' });
    expect((await sys(`SELECT state FROM ai_usage WHERE id=$1`, [(r2 as { usageId: string }).usageId]))[0].state).toBe('unknown');
    const junk: AiProvider = { ...createMockProvider(), async complete() { return { text: 'not json', inputTokens: 10, outputTokens: 5 }; } };
    expect(await ask('ten_harbour', junk)).toMatchObject({ status: 'failed', reason: 'invalid_output' });
    const liar: AiProvider = { ...createMockProvider(), async complete() { return { text: JSON.stringify({ summary: 's', findings: [{ statement: 'x', kind: 'observation', evidence: ['kpi:invented'] }], limitations: [] }), inputTokens: 10, outputTokens: 5 }; } };
    expect(await ask('ten_harbour', liar)).toMatchObject({ status: 'failed', reason: 'invalid_output', detail: expect.stringMatching(/cited evidence/) });
    // C.9.2.7 (AI-C92-01): a real citation attached to an invented figure is refused too (cost still recorded).
    const inventor: AiProvider = { ...createMockProvider(), async complete() { return { text: JSON.stringify({ summary: 's', findings: [{ statement: 'Generation: 9999 kWh.', kind: 'observation', evidence: ['kpi:generation'] }], limitations: [] }), inputTokens: 10, outputTokens: 5 }; } };
    const r3 = await ask('ten_harbour', inventor);
    expect(r3).toMatchObject({ status: 'failed', reason: 'invalid_output', detail: expect.stringMatching(/figure its cited evidence does not contain/) });
    expect((await sys(`SELECT outcome FROM ai_usage WHERE id=$1`, [(r3 as { usageId: string }).usageId]))[0].outcome).toBe('invalid_output');
    const honest: AiProvider = { ...createMockProvider(), async complete() { return { text: JSON.stringify({ summary: 's', findings: [{ statement: 'Generation: 1,234 kWh (synthetic).', kind: 'observation', evidence: ['kpi:generation'] }], limitations: [] }), inputTokens: 10, outputTokens: 5 }; } };
    expect(await ask('ten_harbour', honest)).toMatchObject({ status: 'ok' });
    h.deps.aiProvider = createMockProvider();
  });

  it('versioned prices: duplicates are refused; a later price applies from its effective time', async () => {
    const at = new Date(h.deps.now().getTime() - 3600_000).toISOString();
    const p = { provider: 'mock', model: 'tropos-mock-1', effectiveFrom: at, inputUsdPerMTok: 1, outputUsdPerMTok: 1, source: 'TEST ONLY: illustrative price to exercise budgets' };
    expect((await h.req('POST', '/v1/platform/ai/prices', { as: U.admin, body: p })).status).toBe(201);
    expect((await h.req('POST', '/v1/platform/ai/prices', { as: U.admin, body: p })).status).toBe(409);
  });

  it('budget exhaustion is a hard limit; alerts fire once at 50, 80 and 100 %; the copilot degrades to evidence only', async () => {
    expect((await budget({ scope: 'tenant', product: 'energy', tenantId: 'ten_coral', monthlyLimitUsd: 0.004, maxOutputTokens: 1000 })).status).toBe(200);
    let last: Awaited<ReturnType<typeof ask>> | null = null;
    for (let i = 0; i < 30; i++) { last = await ask('ten_coral'); if (last.status !== 'ok') break; }
    expect(last).toMatchObject({ status: 'unavailable', reason: 'budget_exhausted' });
    const [{ used }] = await sys(`SELECT coalesce(sum(CASE WHEN state='settled' THEN cost_micros WHEN state IN ('reserved','unknown') THEN reserved_micros ELSE 0 END),0)::int used FROM ai_usage WHERE tenant_id='ten_coral'`);
    expect(used).toBeLessThanOrEqual(4000);
    const alerts = await sys(`SELECT a.threshold FROM ai_budget_alerts a JOIN ai_budgets b ON b.id=a.budget_id WHERE b.tenant_id='ten_coral' ORDER BY threshold`);
    expect(alerts.map((a) => a.threshold)).toEqual([50, 80]); // 100 % is never reached: the hard limit refuses first
    const r = await copilot(OTHER_SITE, 'host@example.invalid');
    expect(r.status).toBe(200);
    expect(r.json.ai).toMatchObject({ status: 'unavailable', reason: 'budget_exhausted' });
    expect(r.json.evidence.length).toBeGreaterThan(0);
  });

  it('concurrent requests cannot overspend: reservations are serialised on the budget rows', async () => {
    expect((await budget({ scope: 'tenant', product: 'energy', tenantId: 'ten_green', monthlyLimitUsd: 0.003, maxOutputTokens: 1000 })).status).toBe(200);
    // Each request reserves its worst case (~1,000 output tokens + input at $1/MTok each ≈ $0.0011), so at most two fit at once.
    // Every admitted call is held until all ten requests have been admitted or refused, so no reservation is settled (and
    // its unused worst case released) before the others reserve. Without this hold, a slow runner can let a later request
    // reach the lock after an earlier one settled at its much lower real cost — correctly admitted, but no longer a test
    // of concurrent reservations (CI run on b8d54c8: 3 admitted, spend still within the limit).
    let entered = 0, refused = 0, open!: () => void;
    const gate = new Promise<void>((ok) => { open = ok; });
    const settledAll = () => { if (entered + refused === 10) open(); };
    const safety = setTimeout(() => open(), 15_000);
    const slow: AiProvider = { ...createMockProvider(), async complete(r, s) { entered += 1; settledAll(); await gate; return createMockProvider().complete(r, s); } };
    h.deps.aiProvider = slow;
    const all = await Promise.all(Array.from({ length: 10 }, () => h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_green', userId: null, dataClass: 'synthetic', question: q(), evidence: [{ ref: 'kpi:generation', label: 'Generation', value: 1, unit: 'kWh', quality: 'synthetic' }] })
      .then((x) => { if (x.status !== 'ok') { refused += 1; settledAll(); } return x; })));
    clearTimeout(safety);
    h.deps.aiProvider = createMockProvider();
    const ok = all.filter((r) => r.status === 'ok').length;
    expect(ok).toBeGreaterThan(0);
    expect(ok).toBeLessThanOrEqual(2);
    expect(all.filter((r) => r.status === 'unavailable' && r.reason === 'budget_exhausted').length).toBe(10 - ok);
    const [{ used }] = await sys(`SELECT coalesce(sum(cost_micros),0)::int used FROM ai_usage WHERE tenant_id='ten_green' AND state='settled'`);
    expect(used).toBeLessThanOrEqual(3000);
  });

  it('the emergency switch stops every AI request at once, is audited, and can be cleared', async () => {
    expect((await h.req('POST', '/v1/platform/ai/emergency', { as: U.admin, body: { off: true, reason: 'C.8 drill' } })).status).toBe(200);
    expect(await ask('ten_harbour')).toMatchObject({ status: 'unavailable', reason: 'emergency_off' });
    expect((await copilot()).json.ai).toMatchObject({ reason: 'emergency_off' });
    expect((await h.req('GET', '/v1/platform/ai', { as: U.admin })).json).toMatchObject({ emergencyOff: true, emergencyReason: 'C.8 drill' });
    expect((await h.req('POST', '/v1/platform/ai/emergency', { as: U.admin, body: { off: false, reason: 'C.8 drill over' } })).status).toBe(200);
    expect((await ask('ten_harbour')).status).toBe('ok');
    expect((await sys(`SELECT action FROM audit_events WHERE action LIKE 'platform.ai.emergency%' ORDER BY id`)).map((a) => a.action)).toEqual(['platform.ai.emergency_off', 'platform.ai.emergency_cleared']);
  });

  it('rate limits per organisation, idempotency keys and the cache', async () => {
    const cfg = h.deps.cfg as { AI_RATE_PER_TENANT_MIN: number };
    const prev = cfg.AI_RATE_PER_TENANT_MIN;
    h.advance(120_000);
    cfg.AI_RATE_PER_TENANT_MIN = 2;
    try {
      expect((await ask('ten_harbour')).status).toBe('ok');
      expect((await ask('ten_harbour')).status).toBe('ok');
      expect(await ask('ten_harbour')).toMatchObject({ status: 'unavailable', reason: 'rate_limited' });
    } finally { cfg.AI_RATE_PER_TENANT_MIN = prev; }
    h.advance(120_000);
    expect((await copilot(SITE, U.harbour, { idempotencyKey: 'c8-idem-0001' })).json.ai.status).toBe('ok');
    expect((await copilot(SITE, U.harbour, { idempotencyKey: 'c8-idem-0001' })).json.ai).toMatchObject({ status: 'unavailable' });
    const same = { feature: 'energy.copilot' as const, tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic' as const, question: 'cached question', evidence: [{ ref: 'kpi:x', label: 'X', value: 1, quality: 'synthetic' }] };
    expect((await h.deps.ai.ask(same)).status).toBe('ok');
    expect(await h.deps.ai.ask(same)).toMatchObject({ status: 'ok', cached: true, usage: { costUsd: 0 } });
  });

  it('the platform console shows budgets with month-to-date use and metadata-only usage; the self-test uses synthetic data', async () => {
    const st = await h.req('POST', '/v1/platform/ai/self-test', { as: U.admin, body: {} });
    expect(st.status).toBe(200);
    expect(st.json.status).toBe('unavailable'); // no "platform" product budget yet: not entitled
    expect((await budget({ scope: 'product', product: 'platform', monthlyLimitUsd: 1 })).status).toBe(200);
    expect((await h.req('POST', '/v1/platform/ai/self-test', { as: U.admin, body: {} })).json.status).toBe('ok');
    const o = await h.req('GET', '/v1/platform/ai', { as: U.admin });
    expect(o.status).toBe(200);
    expect(o.json).toMatchObject({ provider: 'mock', model: 'tropos-mock-1', external: false });
    expect(o.json.budgets.find((b: { tenantId: string }) => b.tenantId === 'ten_harbour')).toMatchObject({ scope: 'tenant', product: 'energy', monthlyLimitUsd: 5 });
    expect(o.json.usage[0]).not.toHaveProperty('question');
    expect(JSON.stringify(o.json.usage)).not.toContain('cached question');
  });
});

describe('C.9.0 COP-01: money in Copilot evidence', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  beforeAll(async () => { h = await harness(); });
  afterAll(async () => { await h.close(); });
  it('estimated savings are given in the site currency (major units), never as a bare minor-unit integer', async () => {
    const r = await h.req('POST', '/v1/energy/sites/esite_coral_resort/copilot', { as: U.energyMgr, body: { question: 'savings?' } });
    expect(r.status).toBe(200);
    const sav = r.json.evidence.find((e: { ref: string }) => e.ref === 'kpi:estimated_savings');
    if (sav) { expect(sav.unit).toBe('XCD'); expect(Number.isInteger(sav.value * 100)).toBe(true); }
    for (const e of r.json.evidence) expect(e.unit).not.toBe('currency');
  });
});
