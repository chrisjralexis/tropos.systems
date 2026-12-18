// Phase C.9.0.10A: the Anthropic adapter against a MOCK HTTP endpoint (an injected fetch). The real SDK is exercised, but
// no request ever leaves the process and nothing is billed. Synthetic evidence only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createAnthropicProvider } from '../src/services/ai-anthropic';
import { AiProviderError, CopilotAnswer } from '../src/services/intelligence';
import { loadConfig } from '../src/config';

const KEY = 'z'.repeat(40);
type Call = { url: string; body: any; headers: Record<string, string> };
function mockFetch(reply: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    const call = { url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null, headers: Object.fromEntries(h.entries()) };
    calls.push(call);
    return reply(call);
  }) as typeof fetch;
  return { f, calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'request-id': 'req_test' } });
const ANSWER = { summary: 'Synthetic summary.', findings: [{ statement: 'Generation was 10 kWh.', kind: 'observation', evidence: ['kpi:generation'] }], limitations: [] };
const message = (over: Record<string, unknown> = {}) => ({ id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
  content: [{ type: 'text', text: JSON.stringify(ANSWER) }], stop_reason: 'end_turn', stop_sequence: null,
  usage: { input_tokens: 120, output_tokens: 45, cache_creation_input_tokens: 10, cache_read_input_tokens: 5 }, ...over });
const req = { system: 'sys', prompt: 'Question: q\n<<EVIDENCE>>[]<</EVIDENCE>>', maxOutputTokens: 500, schema: CopilotAnswer };
const provider = (f: typeof fetch) => createAnthropicProvider({ apiKey: KEY, model: 'claude-opus-5-5', timeoutMs: 5000, fetch: f, baseURL: 'https://api.anthropic.example.invalid' });

describe('C.9.0.10A Anthropic adapter (mock HTTP)', () => {
  it('sends a structured-output request with the server-side key, and returns the answer and full usage', async () => {
    const m = mockFetch(() => json(200, message()));
    const r = await provider(m.f).complete(req, new AbortController().signal);
    expect(m.calls).toHaveLength(1);
    const c = m.calls[0]!;
    expect(c.url).toMatch(/\/v1\/messages$/);
    expect(c.headers.authorization).toBe(`Bearer ${KEY}`); // SDK 1.x sends the key as a bearer credential
    expect(c.headers['anthropic-version']).toBeTruthy();
    expect(c.body).toMatchObject({ model: 'claude-opus-5-5', max_tokens: 500, system: 'sys', messages: [{ role: 'user', content: req.prompt }] });
    expect(c.body.output_config.format.type).toBe('json_schema');
    expect(c.body).not.toHaveProperty('fallbacks'); // per-model settlement is not implemented: no server-side fallbacks
    expect(JSON.parse(r.text)).toEqual(ANSWER);
    expect(r).toMatchObject({ inputTokens: 135, outputTokens: 45 }); // cache tokens counted as input (conservative)
  });

  it('counts tokens with the free count endpoint', async () => {
    const m = mockFetch((c) => (c.url.endsWith('/count_tokens') ? json(200, { input_tokens: 321 }) : json(500, {})));
    expect(await provider(m.f).countTokens!({ system: 's', prompt: 'p' }, new AbortController().signal)).toBe(321);
    expect(m.calls[0]!.url).toMatch(/\/v1\/messages\/count_tokens$/);
  });

  it.each([[400, 'invalid_request'], [401, 'authentication'], [403, 'permission'], [429, 'rate_limited']])(
    'a 4xx API error %i is a definite, unbilled failure (%s), never retried automatically', async (status, code) => {
      const m = mockFetch(() => json(status, { type: 'error', error: { type: 'x', message: 'secret detail acct_ZZZ' } }));
      const e = await provider(m.f).complete(req, new AbortController().signal).catch((x) => x);
      expect(e).toBeInstanceOf(AiProviderError);
      expect((e as AiProviderError).code).toBe(code);
      expect(m.calls).toHaveLength(1);
    });

  // C.9.1 (AI-10): a server-side error may come after processing began; nothing proves it was not billed.
  it.each([[500, 'provider_server_error'], [503, 'provider_server_error'], [529, 'overloaded']])(
    'a %i response is ambiguous (%s): not an AiProviderError, so the reservation stays counted; never retried', async (status, code) => {
      const m = mockFetch(() => json(status, { type: 'error', error: { type: 'x', message: 'secret detail acct_ZZZ' } }));
      const e = await provider(m.f).complete(req, new AbortController().signal).catch((x) => x);
      expect(e).not.toBeInstanceOf(AiProviderError);
      expect(String(e.message)).toBe(`ambiguous: ${code}`);
      expect(String(e.message)).not.toMatch(/acct_ZZZ/);
      expect(m.calls).toHaveLength(1);
    });

  it('a network failure is ambiguous (may have reached the API): not an AiProviderError', async () => {
    const m = mockFetch(() => { throw new TypeError('socket hang up'); });
    const e = await provider(m.f).complete(req, new AbortController().signal).catch((x) => x);
    expect(e).not.toBeInstanceOf(AiProviderError);
    expect(String(e.message)).toMatch(/ambiguous/);
    expect(m.calls).toHaveLength(1);
  });

  it('a refusal returns no text but the real usage, so the gateway refuses the output and still records the cost', async () => {
    const m = mockFetch(() => json(200, message({ stop_reason: 'refusal', content: [{ type: 'text', text: 'partial' }] })));
    const r = await provider(m.f).complete(req, new AbortController().signal);
    expect(r).toMatchObject({ text: '', inputTokens: 135, outputTokens: 45 });
  });
});

describe('C.9.0.10A configuration: external AI needs recorded approval and a server-side key', () => {
  const base = { TROPOS_ENV: 'test' } as const;
  it('refuses anthropic without approval or key; accepts it with both; the default stays off', () => {
    expect(loadConfig(base as never).AI_PROVIDER).toBe('off');
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'anthropic' } as never)).toThrow(/AI_EXTERNAL_APPROVED=yes/);
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'anthropic', AI_EXTERNAL_APPROVED: 'yes' } as never)).toThrow(/ANTHROPIC_API_KEY/);
    expect(loadConfig({ ...base, AI_PROVIDER: 'anthropic', AI_EXTERNAL_APPROVED: 'yes', ANTHROPIC_API_KEY: KEY } as never).AI_MODEL).toBe('claude-opus-5-5');
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'anthropic', AI_EXTERNAL_APPROVED: 'yes', ANTHROPIC_API_KEY: KEY, AI_MODEL: 'claude-unapproved' } as never)).toThrow();
  });
});

describe('C.9.0.10A through the gateway (mock HTTP)', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  beforeAll(async () => {
    h = await harness({ AI_PROVIDER: 'mock', AI_RATE_PER_TENANT_MIN: '100' });
    for (const b of [{ scope: 'platform', monthlyLimitUsd: 50 }, { scope: 'product', product: 'energy', monthlyLimitUsd: 25 }, { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour', monthlyLimitUsd: 5 }])
      expect((await h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: b })).status).toBe(200);
  });
  afterAll(async () => { await h.close(); });
  const ask = (dataClass: 'synthetic' | 'customer') => h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass, question: `q-${Math.random()}`, freeText: false, // a fixed question: typed text is refused externally (C.9.1, c91-ai-assurance)
    evidence: [{ ref: 'kpi:generation', label: 'Generation', value: 10, unit: 'kWh', quality: 'synthetic' }] });

  it('customer data is refused before any HTTP request; no price means no request either', async () => {
    const m = mockFetch(() => json(200, message()));
    h.deps.aiProvider = provider(m.f);
    expect(await ask('customer')).toMatchObject({ status: 'unavailable', reason: 'data_class_refused' });
    expect(await ask('synthetic')).toMatchObject({ status: 'unavailable', reason: 'no_price' });
    expect(m.calls.filter((c) => c.url.endsWith('/v1/messages'))).toHaveLength(0);
  });

  it('with a versioned price, synthetic evidence is answered and settled from the response usage', async () => {
    const m = mockFetch((c) => (c.url.endsWith('/count_tokens') ? json(200, { input_tokens: 200 }) : json(200, message())));
    h.deps.aiProvider = provider(m.f);
    const at = new Date(h.deps.now().getTime() - 60_000).toISOString();
    expect((await h.req('POST', '/v1/platform/ai/prices', { as: U.admin, body: { provider: 'anthropic', model: 'claude-opus-5-5', effectiveFrom: at, inputUsdPerMTok: 4, outputUsdPerMTok: 20, source: 'TEST ONLY: illustrative figures for a mock HTTP test, not a quotation' } })).status).toBe(201);
    const r = await ask('synthetic');
    expect(r).toMatchObject({ status: 'ok', usage: { provider: 'anthropic', model: 'claude-opus-5-5', inputTokens: 135, outputTokens: 45 } });
    const [u] = await h.deps.db.sys((q) => q.query<any>('SELECT reserved_micros, cost_micros FROM ai_usage WHERE id=$1', [(r as { usage: { id: string } }).usage.id])).then((x) => x.rows);
    expect(Number(u.reserved_micros)).toBe(200 * 4 + 1024 * 20); // exact input count + output cap
    expect(Number(u.cost_micros)).toBe(135 * 4 + 45 * 20);       // actual usage
  });
});
