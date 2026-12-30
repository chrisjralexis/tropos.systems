// Phase C.8.7: Tropos Intelligence financial controls in the platform console (docs/83 §5). Platform administrators
// only. Budgets, versioned prices and the emergency switch change through audited calls; usage is metadata only (no
// prompts or answers are stored). Organisation administrators and everyone else are refused.
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, num, requireAuth } from './common';
import { ApiError } from '../http/errors';
import { microsToUsd, usdToMicros } from '../services/intelligence';

type Row = Record<string, unknown>;
function requirePlatform(c: Context<Env>) {
  const p = requireAuth(c);
  if (!p.memberships.some((m) => m.role === 'platform_admin')) throw new ApiError('forbidden', 'platform administrators only');
  return p;
}
const PRODUCTS = ['energy', 'operations', 'driver', 'transition', 'field', 'platform'] as const;
const BudgetIn = z.object({
  scope: z.enum(['platform', 'product', 'tenant']),
  product: z.enum(PRODUCTS).optional(),
  tenantId: z.string().regex(/^ten_[a-z0-9_]+$/).optional(),
  monthlyLimitUsd: z.number().min(0).max(100_000),
  maxOutputTokens: z.number().int().min(1).max(32_000).default(1024),
}).refine((b) => (b.scope === 'platform' ? !b.product && !b.tenantId : b.scope === 'product' ? !!b.product && !b.tenantId : !!b.product && !!b.tenantId),
  { message: 'platform: no product or organisation; product: a product; tenant: a product and an organisation' });
const PriceIn = z.object({
  provider: z.string().regex(/^[a-z0-9_-]{2,40}$/), model: z.string().regex(/^[A-Za-z0-9._:-]{2,80}$/), effectiveFrom: z.iso.datetime(),
  inputUsdPerMTok: z.number().min(0).max(1000), outputUsdPerMTok: z.number().min(0).max(1000), source: z.string().min(5).max(300),
});
const EmergencyIn = z.object({ off: z.boolean(), reason: z.string().trim().min(5).max(300) });

export function registerIntelligence(app: Hono<Env>, deps: Deps) {
  app.get('/v1/platform/ai', async (c) => {
    requirePlatform(c);
    const o = await deps.ai.overview();
    return c.json({
      provider: deps.cfg.AI_PROVIDER, model: deps.aiProvider?.model ?? null, external: deps.aiProvider?.external ?? false, period: o.period,
      emergencyOff: !!o.ctl.emergency_off, emergencyReason: o.ctl.reason ?? null, budgets: o.budgets,
      prices: o.prices.map((p: Row) => ({ id: p.id, provider: p.provider, model: p.model, effectiveFrom: iso(p.effective_from), inputUsdPerMTok: num(p.input_usd_per_mtok), outputUsdPerMTok: num(p.output_usd_per_mtok), source: p.source })),
      usage: o.usage.map((u: Row) => ({ id: u.id, tenantId: u.tenant_id ?? null, product: u.product, feature: u.feature, provider: u.provider, model: u.model, dataClass: u.data_class, state: u.state,
        reservedUsd: microsToUsd(num(u.reserved_micros) ?? 0), costUsd: u.cost_micros == null ? null : microsToUsd(num(u.cost_micros) ?? 0), inputTokens: u.input_tokens ?? null, outputTokens: u.output_tokens ?? null, outcome: u.outcome ?? null, createdAt: iso(u.created_at) })),
      alerts: o.alerts.map((a: Row) => ({ budgetId: a.budget_id, threshold: num(a.threshold), raisedAt: iso(a.raised_at) })),
    });
  });

  app.post('/v1/platform/ai/budgets', async (c) => {
    requirePlatform(c);
    const b = await body(c, BudgetIn);
    const r = await deps.db.sys(async (q) => {
      if (b.tenantId && !(await q.query('SELECT 1 FROM tenants WHERE id=$1', [b.tenantId])).rows[0]) throw new ApiError('not_found', 'organisation not found');
      const t = deps.now().toISOString();
      const row = (await q.query<Row>(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, max_output_tokens, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (scope, coalesce(product, ''), coalesce(tenant_id, '')) DO UPDATE SET monthly_limit_micros=EXCLUDED.monthly_limit_micros, max_output_tokens=EXCLUDED.max_output_tokens, updated_by=EXCLUDED.updated_by, updated_at=EXCLUDED.updated_at
        RETURNING id`, [newId('aib'), b.scope, b.product ?? null, b.tenantId ?? null, usdToMicros(b.monthlyLimitUsd), b.maxOutputTokens, requireAuth(c).userId, t])).rows[0]!;
      await audit(q, c, { tenantId: b.tenantId ?? null, action: 'platform.ai.budget_set', category: 'config', targetType: 'ai_budget', targetId: String(row.id), detail: { scope: b.scope, product: b.product ?? null, monthlyLimitUsd: b.monthlyLimitUsd, maxOutputTokens: b.maxOutputTokens } });
      return row;
    });
    return c.json({ id: r.id, ...b });
  });

  app.post('/v1/platform/ai/prices', async (c) => {
    requirePlatform(c);
    const p = await body(c, PriceIn);
    const id = newId('aip');
    await deps.db.sys(async (q) => {
      const ins = await q.query(`INSERT INTO ai_prices (id, provider, model, effective_from, input_usd_per_mtok, output_usd_per_mtok, source, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING id`,
        [id, p.provider, p.model, p.effectiveFrom, p.inputUsdPerMTok, p.outputUsdPerMTok, p.source, requireAuth(c).userId, deps.now().toISOString()]);
      if (!ins.rows.length) throw new ApiError('conflict', 'a price for this model and effective time already exists; prices are versioned, add a later one');
      await audit(q, c, { tenantId: null, action: 'platform.ai.price_added', category: 'config', targetType: 'ai_price', targetId: id, detail: p });
    });
    return c.json({ id, ...p }, 201);
  });

  app.post('/v1/platform/ai/emergency', async (c) => {
    requirePlatform(c);
    const e = await body(c, EmergencyIn);
    await deps.db.sys(async (q) => {
      await q.query('UPDATE ai_controls SET emergency_off=$1, reason=$2, updated_by=$3, updated_at=$4 WHERE id=1', [e.off, e.reason, requireAuth(c).userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: null, action: e.off ? 'platform.ai.emergency_off' : 'platform.ai.emergency_cleared', category: 'config', targetType: 'ai_controls', targetId: '1', detail: { reason: e.reason } });
    });
    if (e.off) deps.alerts.alert('ai-emergency-off', 'Tropos Intelligence switched off by a platform administrator', { reason: e.reason });
    return c.json({ emergencyOff: e.off });
  });

  // C.9.0 (AI-06): removing a budget revokes the entitlement at once (a request already dispatched still settles).
  app.post('/v1/platform/ai/budgets/:id/remove', async (c) => {
    requirePlatform(c);
    const id = c.req.param('id');
    await deps.db.sys(async (q) => {
      const row = (await q.query<Row>('DELETE FROM ai_budgets WHERE id=$1 RETURNING scope, product, tenant_id', [id])).rows[0];
      if (!row) throw new ApiError('not_found', 'budget not found');
      await audit(q, c, { tenantId: (row.tenant_id as string) ?? null, action: 'platform.ai.budget_removed', category: 'config', targetType: 'ai_budget', targetId: id, detail: { scope: row.scope, product: row.product ?? null } });
    });
    return c.json({ id, removed: true });
  });

  // C.9.0 (AI-05b): resolve an unknown outcome from the provider's own usage records.
  const ResolveIn = z.discriminatedUnion('state', [
    z.object({ state: z.literal('released'), note: z.string().trim().min(5).max(300) }),
    z.object({ state: z.literal('settled'), inputTokens: z.number().int().min(0).max(10_000_000), outputTokens: z.number().int().min(0).max(10_000_000), note: z.string().trim().min(5).max(300) }),
  ]);
  app.post('/v1/platform/ai/usage/:id/resolve', async (c) => {
    requirePlatform(c);
    const b = await body(c, ResolveIn);
    const id = c.req.param('id');
    const out = await deps.db.sys(async (q) => {
      const r = await deps.ai.resolveUnknown(q, id, b.state === 'released' ? { state: 'released' } : { state: 'settled', inputTokens: b.inputTokens, outputTokens: b.outputTokens });
      if (r === 'missing') throw new ApiError('not_found', 'usage record not found');
      if (r === 'not_unknown') throw new ApiError('conflict', 'only an unknown outcome can be resolved');
      await audit(q, c, { tenantId: null, action: 'platform.ai.usage_resolved', category: 'config', targetType: 'ai_usage', targetId: id, detail: b });
      return r;
    });
    return c.json({ id, state: out });
  });

  /** Exercise the whole path (budgets, reservation, provider, validation, metering) with SYNTHETIC evidence only. */
  app.post('/v1/platform/ai/self-test', async (c) => {
    const p = requirePlatform(c);
    const r = await deps.ai.ask({ feature: 'platform.selftest', tenantId: null, userId: p.userId, dataClass: 'synthetic', question: 'Summarise this synthetic evidence.',
      evidence: [{ ref: 'syn:yield', label: 'SYNTHETIC specific yield', value: 112.4, unit: 'kWh/kWp', quality: 'simulated' }, { ref: 'syn:performance_ratio', label: 'SYNTHETIC performance ratio', value: 0.71, unit: null, quality: 'simulated' }] });
    return c.json(r);
  });
}
