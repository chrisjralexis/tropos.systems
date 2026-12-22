// C.10: replays scripted model replies through the REAL gateway (policy, budgets, dispatch, checks, settlement). No model
// is called: what is measured is what Tropos does with a reply, not how good a model is.
import { expect } from 'vitest';
import { harness, U } from '../helpers';
import type { AiProvider, AskInput, Evidence } from '../../src/services/intelligence';

export type Harness = Awaited<ReturnType<typeof harness>>;
export async function evaluationHarness(): Promise<Harness> {
  const h = await harness({ AI_PROVIDER: 'mock', AI_TIMEOUT_MS: '2000', AI_RATE_PER_TENANT_MIN: '600' });
  for (const b of [{ scope: 'platform' }, { scope: 'product', product: 'energy' }, { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour' }])
    expect((await h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: { ...b, monthlyLimitUsd: 100 } })).status).toBe(200);
  return h;
}
/** A provider that always gives this reply and records the prompt it received. */
export function scripted(reply: unknown): AiProvider & { prompts: string[] } {
  const prompts: string[] = [];
  return { name: 'mock', model: 'tropos-mock-1', external: false, prompts, async complete(r) { prompts.push(r.prompt); return { text: typeof reply === 'string' ? reply : JSON.stringify(reply), inputTokens: 10, outputTokens: 10 }; } };
}
let n = 0;
export function replay(h: Harness, reply: unknown, evidence: Evidence[], extra: Partial<AskInput> = {}) {
  h.deps.aiProvider = scripted(reply);
  return h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic', question: `Evaluation ${++n}`, evidence, ...extra });
}
