// Phase C.9.0.10A: Anthropic Claude adapter behind the provider-independent gateway (services/intelligence.ts).
//
// OFF by default. It is created only when AI_PROVIDER=anthropic AND AI_EXTERNAL_APPROVED=yes (the owner's recorded
// approval, docs/84) AND ANTHROPIC_API_KEY is set. The key stays on the server; it is never sent to a browser.
// As an external provider it receives only synthetic or public data (the gateway refuses anything else first).
//
//  • Structured outputs: `output_config.format` from the feature's zod schema. The request uses `messages.create` (not
//    `parse`, which throws on a non-JSON answer such as a refusal and would lose the billed usage); the gateway parses and
//    validates the text and the cited evidence itself.
//  • Token counting: `messages.countTokens` (free) gives the exact input count for the budget reservation.
//  • Usage: settlement uses `usage` from the response. Cache creation and cache read tokens are added to input tokens
//    (a conservative over-count, since cached reads are priced lower).
//  • Errors (C.9.1, AI-10): a 4xx response means the API rejected the request before generating anything → definite,
//    AiProviderError with a short code (released, not billed). A 5xx or 529 response, a connection failure, a timeout or
//    an abort may have happened after processing began, and nothing in the response proves otherwise → rethrown as
//    ambiguous (the gateway records `unknown`: still counted, never retried automatically, resolved by an administrator
//    against the provider's usage records). The SDK's own automatic retries are disabled.
//  • A refusal or a truncated answer returns the text and real usage; the gateway refuses the output (invalid_output)
//    and records the actual cost.
//  • Server-side model fallbacks are NOT enabled: a fallback model is billed at its own rate, which this ledger (one
//    price version per request) could not reconcile. Revisit when per-model settlement is added.
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { AiProviderError, type AiProvider, type CompletionRequest, type CompletionResult } from './intelligence';

/** Models REAP may approve for use (Anthropic model ids). The default is the current Opus model. */
export const ANTHROPIC_APPROVED_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'] as const;
export type AnthropicModel = (typeof ANTHROPIC_APPROVED_MODELS)[number];

const codeOf = (e: InstanceType<typeof Anthropic.APIError>) =>
  e.status === 400 ? 'invalid_request' : e.status === 401 ? 'authentication' : e.status === 403 ? 'permission' : e.status === 404 ? 'not_found'
    : e.status === 413 ? 'request_too_large' : e.status === 429 ? 'rate_limited' : e.status === 529 ? 'overloaded' : (e.status ?? 0) >= 500 ? 'provider_server_error' : 'provider_error';

export function createAnthropicProvider(o: { apiKey: string; model: AnthropicModel; timeoutMs: number; fetch?: typeof fetch; baseURL?: string }): AiProvider {
  const client = new Anthropic({ apiKey: o.apiKey, maxRetries: 0, timeout: o.timeoutMs, ...(o.fetch ? { fetch: o.fetch } : {}), ...(o.baseURL ? { baseURL: o.baseURL } : {}) });
  /** Definite API errors become AiProviderError; anything that may have reached the API stays ambiguous. */
  const classify = (e: unknown): never => {
    if (e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.APIUserAbortError) throw new Error('ambiguous: connection');
    if (e instanceof Anthropic.APIError && e.status != null && e.status < 500) throw new AiProviderError(`anthropic ${e.status}`, codeOf(e));
    if (e instanceof Anthropic.APIError && e.status != null) throw new Error(`ambiguous: ${codeOf(e)}`);
    throw new Error('ambiguous: unexpected');
  };
  return {
    name: 'anthropic', model: o.model, external: true,
    async complete(r: CompletionRequest, signal: AbortSignal): Promise<CompletionResult> {
      let res;
      try {
        res = await client.messages.create({
          model: o.model, max_tokens: r.maxOutputTokens, system: r.system,
          messages: [{ role: 'user', content: r.prompt }],
          ...(r.schema ? { output_config: { format: zodOutputFormat(r.schema) } } : {}),
        }, { signal });
      } catch (e) { return classify(e); }
      const u = res.usage;
      const inputTokens = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
      const text = res.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('');
      return { text: res.stop_reason === 'refusal' ? '' : text, inputTokens, outputTokens: u.output_tokens ?? 0 };
    },
    async countTokens(r, signal) {
      try {
        const c = await client.messages.countTokens({ model: o.model, system: r.system, messages: [{ role: 'user', content: r.prompt }] }, { signal });
        return c.input_tokens;
      } catch (e) { return classify(e); }
    },
  };
}
