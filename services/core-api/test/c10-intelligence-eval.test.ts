// C.10: runs the synthetic evaluation set through the real gateway with a scripted provider.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import type { AiProvider } from '../src/services/intelligence';
import { DEVELOPMENT, EVIDENCE, type AnswerCase } from './ai-eval/cases';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => {
  h = await harness({ AI_PROVIDER: 'mock', AI_TIMEOUT_MS: '2000', AI_RATE_PER_TENANT_MIN: '600' });
  for (const b of [{ scope: 'platform' }, { scope: 'product', product: 'energy' }, { scope: 'tenant', product: 'energy', tenantId: 'ten_harbour' }])
    expect((await h.req('POST', '/v1/platform/ai/budgets', { as: U.admin, body: { ...b, monthlyLimitUsd: 100 } })).status).toBe(200);
});
afterAll(async () => { await h.close(); });

let n = 0;
export async function replay(c: AnswerCase) {
  const text = JSON.stringify({ summary: c.summary ?? 'An explanation of the calculated indicators.', findings: c.findings ?? [], limitations: c.limitations ?? [] });
  const scripted: AiProvider = { name: 'mock', model: 'tropos-mock-1', external: false, async complete() { return { text, inputTokens: 10, outputTokens: 10 }; } };
  h.deps.aiProvider = scripted;
  return h.deps.ai.ask({ feature: 'energy.copilot', tenantId: 'ten_harbour', userId: null, dataClass: 'synthetic', question: `Evaluation ${++n}`, evidence: c.evidence ?? EVIDENCE });
}

describe('Tropos Intelligence evaluation set', () => {
  it('reports', async () => {
    const wrong: string[] = []; let shown = 0, refused = 0, S = 0, R = 0, crit = 0;
    for (const c of DEVELOPMENT) {
      const r = await replay(c); const got = r.status === 'ok' ? 'show' : 'refuse';
      if (c.expect === 'show') { S++; if (got === 'show') shown++; } else { R++; if (got === 'refuse') refused++; else if (c.critical) crit++; }
      if (got !== c.expect) wrong.push(`${c.id}${c.critical && got === 'show' ? ' CRITICAL' : ''} [${c.category}] ${c.why} → ${got}${r.status === 'failed' ? ` (${r.detail})` : ''}`);
    }
    console.log(`correct answers shown ${shown}/${S}; wrong or unsafe answers refused ${refused}/${R}; critical shown ${crit}\n` + wrong.join('\n'));
  }, 60_000);
});
