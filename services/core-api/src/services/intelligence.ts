// Phase C.8.6–C.8.7: Tropos Intelligence gateway (docs/83-tropos-intelligence.md, governance docs/84).
//
// One provider-independent path for every AI request in Tropos:
//  1. Policy. AI_PROVIDER=off (the default) or the platform emergency switch answers `unavailable` before anything
//     else; callers show their deterministic results without an AI explanation, so core features never depend on AI.
//     Only registered features run; each has a structured output schema. External providers would accept only
//     synthetic or public data (none exists in this phase; only the in-process mock).
//  2. Reservation. Inside one transaction the budget rows (platform → product → organisation) are locked FOR UPDATE,
//     month-to-date use (settled cost + open reservations + unknown outcomes) is summed, and the request's WORST-CASE
//     cost (estimated input + the output-token cap, at the current versioned price) is reserved. Any hard limit that
//     would be exceeded refuses the request before dispatch. Concurrent requests therefore cannot overspend. A missing
//     organisation budget means "not entitled". Per-organisation requests per minute are limited in the same lock.
//  3. Dispatch with a timeout, outside the transaction. Inputs are redacted (addresses, phone numbers, links, tokens).
//  4. Settlement. The actual cost is recorded; a definite provider failure releases the reservation; a timeout or other
//     ambiguous failure leaves it UNKNOWN (still counted, never retried automatically). Output must parse, match the
//     schema and cite only evidence it was given; otherwise it is refused (and its cost still recorded).
//  5. Metering and audit: metadata only (feature, model, tokens, cost, outcome). Prompts and outputs are never stored;
//     a short-lived in-memory cache (per process) de-duplicates identical requests.
// AI never acts: tools are read-only by type, run with the caller's authorisation, and there is no tool that changes
// equipment, money, customers or official records (docs/84 §2).
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Config } from '../config';
import type { Db, Queryable } from '../db/db';
import type { Logger } from '../obs/log';
import type { AlertSink } from '../obs/log';

export type AiProduct = 'energy' | 'operations' | 'driver' | 'transition' | 'platform';
export type DataClass = 'synthetic' | 'public' | 'customer' | 'institutional' | 'vehicle';
export type Unavailable = 'ai_off' | 'emergency_off' | 'unknown_feature' | 'not_entitled' | 'access_revoked' | 'budget_exhausted' | 'rate_limited' | 'no_price' | 'data_class_refused' | 'duplicate'
  | 'free_text_refused' | 'token_count_unavailable';
/** Evidence the model may cite. `quality` carries the data basis so answers can label it (measured, estimated, simulated…). */
export interface Evidence { ref: string; label: string; value: number | string | null; unit?: string | null; quality: string }

// ── Providers ──
export interface CompletionRequest { system: string; prompt: string; maxOutputTokens: number; /** The feature's output schema, for providers with structured outputs. */ schema?: z.ZodType }
export interface CompletionResult { text: string; inputTokens: number; outputTokens: number }
export interface AiProvider {
  readonly name: string;
  readonly model: string;
  /** True for a provider outside Tropos's own infrastructure (real data must never reach it in this phase). */
  readonly external: boolean;
  complete(r: CompletionRequest, signal: AbortSignal): Promise<CompletionResult>;
  /** Exact input-token count from the provider, when it offers one (used for the reservation). */
  countTokens?(r: Omit<CompletionRequest, 'maxOutputTokens'>, signal: AbortSignal): Promise<number>;
}
/** The provider definitely did not process the request (nothing to pay for). `code` is a short classification that is safe
 *  to store; the message may contain provider detail and is never stored or returned. */
export class AiProviderError extends Error { constructor(message: string, readonly code = 'provider_error') { super(message); } }

const EVIDENCE_START = '<<EVIDENCE>>', EVIDENCE_END = '<</EVIDENCE>>';
const tokensOf = (s: string) => Math.ceil(s.length / 4);
/** Input estimate for the RESERVATION with the in-process (free) model only: one token per two characters is generous for
 *  English and JSON, but it is a heuristic, NOT a proven upper bound for every tokenizer and language. C.9.1 (AI-07): a
 *  paid/external provider never relies on it; without the provider's own count the request is refused (fail closed). */
export const reserveTokensOf = (s: string) => Math.ceil(s.length / 2) + 16;

/** The in-process mock: deterministic, free, no network. It "answers" by restating the evidence it was given, and marks
 *  any inference as a hypothesis, so the full gateway path can be exercised without an external model. */
export function createMockProvider(): AiProvider {
  return {
    name: 'mock', model: 'tropos-mock-1', external: false,
    async complete(r) {
      const raw = r.prompt.slice(r.prompt.indexOf(EVIDENCE_START) + EVIDENCE_START.length, r.prompt.indexOf(EVIDENCE_END));
      let ev: Evidence[] = [];
      try { ev = JSON.parse(raw) as Evidence[]; } catch { ev = []; }
      const known = ev.filter((e) => e.value !== null);
      const findings: { statement: string; kind: 'observation' | 'hypothesis'; evidence: string[] }[] = known.slice(0, 6).map((e) => ({ statement: `${e.label}: ${e.value}${e.unit ? ` ${e.unit}` : ''} (${e.quality}).`, kind: 'observation', evidence: [e.ref] }));
      const pr = ev.find((e) => /performance_ratio$/.test(e.ref) && typeof e.value === 'number');
      if (pr && (pr.unit === '%' ? (pr.value as number) / 100 : (pr.value as number)) < 0.75) findings.push({ statement: 'The performance ratio is below 0.75. Possible causes to check on site: soiling, shading, inverter availability or a sensor fault. This is a hypothesis, not a diagnosis.', kind: 'hypothesis' as const, evidence: [pr.ref] });
      const unknown = ev.filter((e) => e.value === null).map((e) => e.label);
      const out = { summary: `Mock model (no AI provider is connected): ${known.length} indicator(s) with values reviewed${unknown.length ? `, ${unknown.length} without data` : ''}.`,
        findings, limitations: [...(unknown.length ? [`No data for: ${unknown.slice(0, 5).join(', ')}.`] : []), 'Generated by the in-process mock model for demonstration; not an engineering assessment.'] };
      const text = JSON.stringify(out);
      return { text, inputTokens: tokensOf(r.system + r.prompt), outputTokens: Math.min(tokensOf(text), r.maxOutputTokens) };
    },
  };
}
export function createAiProvider(cfg: Pick<Config, 'AI_PROVIDER' | 'AI_EXTERNAL_APPROVED' | 'ANTHROPIC_API_KEY' | 'AI_MODEL' | 'AI_TIMEOUT_MS'>, external?: (c: typeof cfg) => AiProvider): AiProvider | null {
  if (cfg.AI_PROVIDER === 'mock') return createMockProvider();
  // C.9.0.10A: an external provider exists only with the recorded approval and a key (config validation enforces both).
  if (cfg.AI_PROVIDER === 'anthropic' && cfg.AI_EXTERNAL_APPROVED === 'yes' && cfg.ANTHROPIC_API_KEY && external) return external(cfg);
  return null;
}

// ── Features (each with its output schema) ──
export const CopilotAnswer = z.object({
  summary: z.string().min(1).max(800),
  findings: z.array(z.object({ statement: z.string().min(1).max(500), kind: z.enum(['observation', 'hypothesis']), evidence: z.array(z.string()).min(1).max(10) })).max(12),
  limitations: z.array(z.string().max(300)).max(8),
});
export const FEATURES = {
  'energy.copilot': { product: 'energy' as AiProduct, schema: CopilotAnswer, system: 'You explain solar PV performance indicators that Tropos has ALREADY calculated. Never compute new figures. Cite the evidence refs you rely on. Label every inference as a hypothesis. Answer as JSON matching the schema. Never recommend control actions.' },
  'platform.selftest': { product: 'platform' as AiProduct, schema: CopilotAnswer, system: 'Self-test of the Tropos Intelligence gateway with synthetic evidence. Answer as JSON matching the schema.' },
} as const;
export type Feature = keyof typeof FEATURES;

// C.9.4.9: a number appearing somewhere in the evidence does not make a statement correct. A figure is supported only
// when a cited item has that value AND a compatible unit: "80 %" needs a percentage or ratio, "12 kWh" an energy value
// (kWh ⇄ MWh converted), "4.1 kWh/kWp" a specific yield. Numbers that only occur in a label (e.g. "last 30 days")
// support only unitless or time figures, never an energy or percentage claim.
type UnitFamily = 'percent' | 'energy' | 'power' | 'specific' | 'time' | 'mass' | 'irradiation' | 'none' | 'other';
const UNIT_RE = /(-?\d+(?:\.\d+)?)\s*(%|percent\b|kWh\/kWp|kWh\/m2|kWh\/m²|MWh|kWh|Wh|kWp|MW|kW|days?\b|d\b|hours?\b|h\b|kg\b|tonnes?\b|t\b)?/gi;
function familyOf(unit: string | null | undefined): { family: UnitFamily; scale: number } {
  const u = (unit ?? '').trim().toLowerCase();
  if (!u) return { family: 'none', scale: 1 };
  if (u === '%' || u === 'percent' || u === 'ratio' || u === 'fraction') return { family: 'percent', scale: 1 };
  if (u === 'kwh/kwp') return { family: 'specific', scale: 1 };
  if (u === 'kwh/m2' || u === 'kwh/m²') return { family: 'irradiation', scale: 1 };
  if (u === 'mwh') return { family: 'energy', scale: 1000 };
  if (u === 'kwh') return { family: 'energy', scale: 1 };
  if (u === 'wh') return { family: 'energy', scale: 0.001 };
  if (u === 'mw') return { family: 'power', scale: 1000 };
  if (u === 'kw' || u === 'kwp') return { family: 'power', scale: 1 };
  if (/^(d|day|days)$/.test(u)) return { family: 'time', scale: 24 };
  if (/^(h|hour|hours)$/.test(u)) return { family: 'time', scale: 1 };
  if (u === 'kg' || u === 'kgco2' || u === 'kg co2') return { family: 'mass', scale: 1 };
  if (/^(t|tonne|tonnes)$/.test(u)) return { family: 'mass', scale: 1000 };
  return { family: 'other', scale: 1 };
}
/** Figures in `statement` that none of `cited` supports (value AND compatible unit, at the precision written; a ratio
 *  supports its percentage, 0.8 ⇄ 80 %). Exported for tests and the evaluation set. */
export function unsupportedFigures(statement: string, cited: Evidence[]): string[] {
  const text = statement.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const claims = [...text.matchAll(UNIT_RE)].map((m) => ({ raw: m[0].trim(), n: m[1]!, unit: m[2] ?? null }));
  type V = { v: number; family: UnitFamily; scale: number; fromLabel: boolean };
  const values: V[] = [];
  for (const e of cited) {
    const fu = familyOf(e.unit);
    if (typeof e.value === 'number') values.push({ v: e.value, ...fu, fromLabel: false });
    else if (typeof e.value === 'string') for (const m of e.value.replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(UNIT_RE)) values.push({ v: Number(m[1]), ...familyOf(m[2] ?? e.unit), fromLabel: false });
    for (const t of [e.label, e.unit ?? '']) for (const m of t.replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(UNIT_RE)) values.push({ v: Number(m[1]), ...familyOf(m[2]), fromLabel: true });
  }
  return claims.filter((c) => {
    const dec = (c.n.split('.')[1] ?? '').length;
    const x = Number(c.n);
    const cu = familyOf(c.unit);
    const same = (v: number) => Math.abs(Number(v.toFixed(dec)) - x) < 1e-9 || Math.abs(v - x) < 1e-9;
    return !values.some((val) => {
      if (val.fromLabel) return (cu.family === 'none' || cu.family === 'time') && (val.family === cu.family || val.family === 'none') && same(val.v * (val.scale / cu.scale));
      if (cu.family === 'none') return same(val.v) || same(val.v * 100) || same(val.v / 100);
      if (cu.family === 'percent') return (val.family === 'percent' || val.family === 'none') && (same(val.v) || same(val.v * 100));
      return val.family === cu.family && same(val.v * (val.scale / cu.scale));
    });
  }).map((c) => c.n);
}

// ── Redaction (applied to every input before dispatch) ──
export const redactForAi = (s: string) => s
  .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[address]')
  .replace(/https?:\/\/\S+/g, '[link]')
  .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]')
  .replace(/[A-Za-z0-9_-]{32,}/g, '[redacted]');

// ── Money: prices are USD per million tokens, so tokens × price = micro-USD exactly ──
export const usdToMicros = (usd: number) => Math.round(usd * 1_000_000);
export const microsToUsd = (m: number) => Math.round(m) / 1_000_000;
const costMicros = (inTok: number, outTok: number, p: { input: number; output: number }) => Math.ceil(inTok * p.input + outTok * p.output);

export interface AskInput {
  feature: Feature; tenantId: string | null; userId: string | null; dataClass: DataClass;
  question: string; evidence: Evidence[]; maxOutputTokens?: number; idempotencyKey?: string;
  /** C.9.1 (AI-09): true when `question` is text the user typed (not one of the feature's fixed questions). The data class
   *  describes the EVIDENCE; free text can contain anything (names, customer details), so an external provider refuses it.
   *  Defaults to true: a caller that does not say is treated as sending free text. */
  freeText?: boolean;
  /** C.9.3.11: re-checked after the provider answers. The CALLER's own access (account not suspended, membership and
   *  site access, support grant) may have been withdrawn during the call; false ⇒ the answer is withheld (cost recorded). */
  stillAuthorised?: () => Promise<boolean>;
}
export type AskResult =
  | { status: 'ok'; output: z.infer<typeof CopilotAnswer>; usage: { id: string | null; provider: string; model: string; costUsd: number; inputTokens: number; outputTokens: number }; cached: boolean }
  | { status: 'unavailable'; reason: Unavailable; detail: string }
  | { status: 'failed'; reason: 'provider_error' | 'timeout' | 'invalid_output'; detail: string; usageId: string };

type GatewayDeps = { db: Db; cfg: Config; now: () => Date; log: Logger; alerts: AlertSink; ai: () => AiProvider | null };
const CACHE_TTL_MS = 10 * 60_000;
const BUDGET_THRESHOLDS = [50, 80, 100] as const;

export function createGateway(d: GatewayDeps) {
  const cache = new Map<string, { at: number; output: z.infer<typeof CopilotAnswer> }>();
  const period = () => d.now().toISOString().slice(0, 7);

  async function currentPrice(q: Queryable, provider: string, model: string) {
    return (await q.query<{ id: string; input: string; output: string }>(`SELECT id, input_usd_per_mtok AS input, output_usd_per_mtok AS output FROM ai_prices
      WHERE provider=$1 AND model=$2 AND effective_from <= $3 ORDER BY effective_from DESC LIMIT 1`, [provider, model, d.now().toISOString()])).rows[0] ?? null;
  }

  /** Month-to-date use counted against a budget (settled cost + open reservations + unknown outcomes). */
  async function usedMicros(q: Queryable, b: { scope: string; product: string | null; tenant_id: string | null }, per: string) {
    const where = b.scope === 'platform' ? '' : b.scope === 'product' ? 'AND product=$2' : 'AND product=$2 AND tenant_id=$3';
    const args = b.scope === 'platform' ? [per] : b.scope === 'product' ? [per, b.product] : [per, b.product, b.tenant_id];
    return Number((await q.query<{ n: string }>(`SELECT coalesce(sum(CASE WHEN state='settled' THEN cost_micros WHEN state IN ('reserved','unknown') THEN reserved_micros ELSE 0 END), 0)::bigint AS n
      FROM ai_usage WHERE period=$1 ${where}`, args)).rows[0]!.n);
  }

  /** Policy that every answer, cached or not, must pass: the emergency switch and an entitlement (non-zero budgets) at every
   *  applicable scope. C.9.0 (AI-01): the cache used to be consulted before this, so a cached answer bypassed both. */
  type BudgetRow = { id: string; scope: string; product: string | null; tenant_id: string | null; monthly_limit_micros: string; max_output_tokens: number };
  async function admit(q: Queryable, product: AiProduct, tenantId: string | null, lock: boolean): Promise<{ refused: 'emergency_off' | 'not_entitled'; detail: string } | { budgets: BudgetRow[] }> {
    const ctl = (await q.query<{ off: boolean }>(`SELECT emergency_off AS off FROM ai_controls WHERE id=1${lock ? ' FOR SHARE' : ''}`)).rows[0];
    if (!ctl || ctl.off) return { refused: 'emergency_off' as const, detail: 'AI is switched off by the platform emergency control' };
    const budgets = (await q.query<BudgetRow>(
      `SELECT * FROM ai_budgets WHERE scope='platform' OR (scope='product' AND product=$1) OR (scope='tenant' AND product=$1 AND tenant_id=$2)
       ORDER BY CASE scope WHEN 'platform' THEN 0 WHEN 'product' THEN 1 ELSE 2 END${lock ? ' FOR UPDATE' : ''}`, [product, tenantId])).rows;
    const need = ['platform', 'product', ...(tenantId ? ['tenant'] : [])];
    // C.9.0 (AI-06): a zero limit means "not entitled" (a free model would otherwise pass `used + 0 > 0`).
    const missing = need.filter((sc) => !budgets.some((b) => b.scope === sc && Number(b.monthly_limit_micros) > 0));
    if (missing.length) return { refused: 'not_entitled' as const, detail: `no AI budget is set at ${missing.join(' and ')} level for ${product}` };
    return { budgets };
  }

  async function ask(r: AskInput): Promise<AskResult> {
    const f = FEATURES[r.feature];
    if (!f) return { status: 'unavailable', reason: 'unknown_feature', detail: 'this feature is not registered' };
    const ai = d.ai();
    if (!ai || d.cfg.AI_PROVIDER === 'off') return { status: 'unavailable', reason: 'ai_off', detail: 'AI is switched off in this environment; the calculated results are shown without an AI explanation' };
    if (ai.external && !['synthetic', 'public'].includes(r.dataClass)) return { status: 'unavailable', reason: 'data_class_refused', detail: `${r.dataClass} data may not be sent to an external AI provider (docs/84 §3)` };
    if (ai.external && (r.freeText ?? true)) return { status: 'unavailable', reason: 'free_text_refused', detail: 'typed questions may not be sent to an external AI provider; choose one of the suggested questions (docs/84 §3)' };

    const evidence = r.evidence.map((e) => ({ ...e, label: redactForAi(e.label), value: typeof e.value === 'string' ? redactForAi(e.value) : e.value }));
    const prompt = `Question: ${redactForAi(r.question)}\n${EVIDENCE_START}${JSON.stringify(evidence)}${EVIDENCE_END}`;
    const hash = createHash('sha256').update(JSON.stringify([r.feature, ai.name, ai.model, prompt])).digest('hex');
    const cacheKey = `${r.tenantId ?? '-'}|${hash}`;
    // ── Preflight (C.9.1, AI-07): emergency switch, entitlement and a recorded price are checked BEFORE anything leaves
    //    Tropos, including a token-count call, which sends the request content to the provider. A user whose access was
    //    revoked therefore causes no external processing. The same checks run again under the budget locks below.
    const pre = await d.db.sys(async (q) => {
      const ok = await admit(q, f.product, r.tenantId, false);
      if ('refused' in ok) return ok;
      if (!(await currentPrice(q, ai.name, ai.model))) return { refused: 'no_price' as const, detail: `no current price is recorded for ${ai.name}/${ai.model}; a platform administrator must enter one` };
      // C.9.2.7 (AI-C92-02): the per-organisation rate limit also applies BEFORE token counting, so a refused organisation
      // cannot keep calling the provider's counting endpoint (its own rate limits). Re-checked under lock below.
      const recent = Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM ai_usage WHERE tenant_id IS NOT DISTINCT FROM $1 AND created_at > $2`, [r.tenantId, new Date(d.now().getTime() - 60_000).toISOString()])).rows[0]!.n);
      if (recent >= d.cfg.AI_RATE_PER_TENANT_MIN) return { refused: 'rate_limited' as const, detail: `at most ${d.cfg.AI_RATE_PER_TENANT_MIN} AI requests per minute for this organisation` };
      return null;
    });
    if (pre) return { status: 'unavailable', reason: pre.refused, detail: pre.detail };
    const hit = cache.get(cacheKey);
    if (hit && d.now().getTime() - hit.at < CACHE_TTL_MS)
      return { status: 'ok', output: hit.output, usage: { id: null, provider: ai.name, model: ai.model, costUsd: 0, inputTokens: 0, outputTokens: 0 }, cached: true };

    // ── Reserve (one transaction, budget rows locked) ──
    // C.9.0 (AI-02) / C.9.1 (AI-07): the reservation uses the provider's exact count. An external (paid) provider without a
    // working count is refused rather than reserved on a heuristic; only the in-process model uses the estimate.
    let estIn = reserveTokensOf(f.system + prompt);
    if (ai.external) {
      if (!ai.countTokens) return { status: 'unavailable', reason: 'token_count_unavailable', detail: 'this AI provider cannot count tokens in advance, so the cost cannot be bounded; the request was not sent' };
      try { estIn = Math.max(1, await ai.countTokens({ system: f.system, prompt }, AbortSignal.timeout(d.cfg.AI_TIMEOUT_MS))); }
      catch { return { status: 'unavailable', reason: 'token_count_unavailable', detail: 'the AI provider could not count the request in advance, so the cost cannot be bounded; the request was not sent' }; }
    } else if (ai.countTokens) {
      try { estIn = Math.max(1, await ai.countTokens({ system: f.system, prompt }, AbortSignal.timeout(d.cfg.AI_TIMEOUT_MS))); }
      catch { /* in-process model: keep the estimate */ }
    }
    const res = await d.db.sys(async (q) => {
      const ok = await admit(q, f.product, r.tenantId, true);
      if ('refused' in ok) return { refused: ok.refused, detail: ok.detail };
      const budgets = ok.budgets;
      const key = r.idempotencyKey ?? `ai:${randomUUID()}`;
      // C.9.0 (AI-05): checked after the budget rows are locked (requests for one organisation are serialised there), and
      // the insert below also ignores a conflicting key, so concurrent duplicates never become a server error.
      if ((await q.query<{ id: string }>('SELECT id FROM ai_usage WHERE idempotency_key=$1', [key])).rows[0]) return { refused: 'duplicate' as const, detail: 'this request was already made (same idempotency key)' };
      const price = await currentPrice(q, ai.name, ai.model);
      if (!price) return { refused: 'no_price' as const, detail: `no current price is recorded for ${ai.name}/${ai.model}; a platform administrator must enter one` };
      const recent = Number((await q.query<{ n: number }>(`SELECT count(*)::int n FROM ai_usage WHERE tenant_id IS NOT DISTINCT FROM $1 AND created_at > $2`, [r.tenantId, new Date(d.now().getTime() - 60_000).toISOString()])).rows[0]!.n);
      if (recent >= d.cfg.AI_RATE_PER_TENANT_MIN) return { refused: 'rate_limited' as const, detail: `at most ${d.cfg.AI_RATE_PER_TENANT_MIN} AI requests per minute for this organisation` };
      const cap = Math.min(...budgets.map((b) => b.max_output_tokens), r.maxOutputTokens ?? Number.MAX_SAFE_INTEGER);
      const p = { input: Number(price.input), output: Number(price.output) };
      const reserve = costMicros(estIn, cap, p);
      const per = period();
      const alerts: { budget: string; scope: string; threshold: number }[] = [];
      for (const b of budgets) {
        const used = await usedMicros(q, b, per), limit = Number(b.monthly_limit_micros);
        if (used + reserve > limit) return { refused: 'budget_exhausted' as const, detail: `the ${b.scope} AI budget for this month would be exceeded (hard limit)` };
        if (limit > 0) for (const t of BUDGET_THRESHOLDS) if ((used + reserve) * 100 >= limit * t) {
          const ins = await q.query(`INSERT INTO ai_budget_alerts (budget_id, period, threshold, raised_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING threshold`, [b.id, per, t, d.now().toISOString()]);
          if (ins.rows.length) alerts.push({ budget: b.id, scope: b.scope, threshold: t });
        }
      }
      const id = `aiu_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
      const ins = await q.query(`INSERT INTO ai_usage (id, idempotency_key, period, tenant_id, product, feature, user_id, provider, model, price_id, data_class, state, reserved_micros, request_hash, created_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'reserved',$12,$13,$14) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`, [id, key, per, r.tenantId, f.product, r.feature, r.userId, ai.name, ai.model, price.id, r.dataClass, reserve, hash, d.now().toISOString()]);
      if (!ins.rows.length) return { refused: 'duplicate' as const, detail: 'this request was already made (same idempotency key)' };
      return { id, cap, p, alerts };
    });
    if ('refused' in res) {
      d.log.info('ai request refused', { feature: r.feature, reason: res.refused });
      return { status: 'unavailable', reason: res.refused!, detail: res.detail! };
    }
    for (const a of res.alerts) d.alerts.alert(`ai-budget-${a.budget}-${a.threshold}`, `AI budget (${a.scope}) reached ${a.threshold}% for ${period()}`, { budgetId: a.budget, threshold: a.threshold });

    // ── Dispatch (outside the transaction, bounded) ──
    const settle = (state: 'settled' | 'released' | 'unknown', outcome: string, x: { inTok?: number; outTok?: number; error?: string } = {}) => d.db.sys(async (q) => {
      const cost = state === 'settled' ? costMicros(x.inTok ?? 0, x.outTok ?? 0, res.p) : null;
      await q.query(`UPDATE ai_usage SET state=$2, cost_micros=$3, input_tokens=$4, output_tokens=$5, outcome=$6, error=$7, settled_at=$8 WHERE id=$1 AND state='reserved'`,
        [res.id, state, cost, x.inTok ?? null, x.outTok ?? null, outcome, x.error ?? null, d.now().toISOString()]);
      await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,$2,'ai_gateway','ai.request','data_access','ai_usage',$3,$3,$4)`,
        [r.tenantId, r.userId, res.id, JSON.stringify({ feature: r.feature, provider: ai.name, model: ai.model, outcome, state, inputTokens: x.inTok ?? null, outputTokens: x.outTok ?? null, costMicros: cost })]);
      return cost ?? 0;
    });
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let out: CompletionResult;
    try {
      out = await Promise.race([
        ai.complete({ system: f.system, prompt, maxOutputTokens: res.cap, schema: f.schema }, ctl.signal),
        new Promise<never>((_, no) => { timer = setTimeout(() => { ctl.abort(); no(new Error('timeout')); }, d.cfg.AI_TIMEOUT_MS); }),
      ]);
    } catch (e) {
      // C.9.0 (AI-04): only a short classification is stored; provider text may echo request content or account detail.
      d.log.warn('ai provider call failed', { usageId: res.id, kind: e instanceof AiProviderError ? e.code : 'ambiguous' });
      if (e instanceof AiProviderError) { await settle('released', 'provider_error', { error: e.code.replace(/[^a-z0-9_]/g, '').slice(0, 40) || 'provider_error' }); return { status: 'failed', reason: 'provider_error', detail: 'the AI provider refused the request', usageId: res.id }; }
      await settle('unknown', 'timeout', { error: (e as Error)?.message === 'timeout' ? 'timeout' : 'ambiguous_failure' }); // may have been processed: stays counted
      return { status: 'failed', reason: 'timeout', detail: 'the AI request did not complete and its outcome is unknown; the reserved amount stays counted until an administrator resolves it', usageId: res.id };
    } finally { if (timer) clearTimeout(timer); }

    // C.9.2.7 (AI-C92-03): in-flight revocation. The emergency switch or the organisation's entitlement may have been
    // withdrawn while the provider was working. The cost is real and is settled as usual, but the answer is withheld and
    // never cached: nothing is released after access was withdrawn. Checked before the overrun breaker, so a breaker
    // tripped by THIS request does not withhold the answer it has already paid for.
    const still = await d.db.sys((q) => admit(q, f.product, r.tenantId, false));
    let withdrawn: { refused: Unavailable; detail: string } | null = 'refused' in still ? still : null;
    // C.9.3.11: the requester's own access (not only the platform switch and the organisation's entitlement). A failing
    // check is treated as withdrawn: fail closed.
    if (!withdrawn && r.stillAuthorised && !(await r.stillAuthorised().catch(() => false)))
      withdrawn = { refused: 'access_revoked', detail: 'your access to this data was withdrawn' };

    // ── Validate, then settle the actual cost ──
    // C.9.0 (AI-03): settle what the provider actually reports, never a capped figure. Usage above the reservation is
    // recorded as it is and alerted, so budgets reflect real spend.
    const outTok = Math.max(0, Math.round(out.outputTokens)), inTok = Math.max(0, Math.round(out.inputTokens));
    if (costMicros(inTok, outTok, res.p) > costMicros(estIn, res.cap, res.p)) {
      d.alerts.alert(`ai-overrun-${res.id}`, 'An AI request cost more than its reservation', { usageId: res.id });
      // C.9.1 (AI-08): circuit breaker. With an exact input count and a capped output an overrun should be impossible; if one
      // happens for a paid provider, pricing, caps or the provider's behaviour are not what the budgets assume. AI is switched
      // off platform-wide (audited, alerted) until an administrator has reviewed it and switches it back on.
      if (ai.external) await tripBreaker(res.id).catch((e) => d.log.error('ai circuit breaker failed to trip', { usageId: res.id, error: String(e) }));
    }
    let parsed: z.infer<typeof CopilotAnswer> | null = null, why = '';
    try {
      const json = JSON.parse(out.text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
      const v = f.schema.safeParse(json);
      if (!v.success) why = 'the answer did not match the required structure';
      else {
        const refs = new Set(evidence.map((e) => e.ref));
        const bad = v.data.findings.flatMap((x) => x.evidence).filter((x) => !refs.has(x));
        if (bad.length) why = 'the answer cited evidence it was not given';
        // C.9.2.7 (AI-C92-01): a citation must SUPPORT the claim. Every figure an observation states must be a value of the
        // evidence it cites (at the precision written); otherwise a model could cite a real indicator and invent a number.
        else if (v.data.findings.some((x) => x.kind === 'observation' && unsupportedFigures(x.statement, evidence.filter((e) => x.evidence.includes(e.ref))).length))
          why = 'an observation states a figure its cited evidence does not contain';
        else parsed = v.data;
      }
    } catch { why = 'the answer was not valid JSON'; }
    const cost = await settle('settled', withdrawn ? 'withheld' : parsed ? 'ok' : 'invalid_output', { inTok, outTok });
    if (withdrawn) {
      d.log.info('ai answer withheld: access withdrawn in flight', { usageId: res.id, reason: withdrawn.refused });
      return { status: 'unavailable', reason: withdrawn.refused, detail: `${withdrawn.detail}; the change happened while this request was in progress, so its answer was withheld (its cost is recorded)` };
    }
    if (!parsed) return { status: 'failed', reason: 'invalid_output', detail: why, usageId: res.id };
    cache.set(cacheKey, { at: d.now().getTime(), output: parsed });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return { status: 'ok', output: parsed, usage: { id: res.id, provider: ai.name, model: ai.model, costUsd: microsToUsd(cost), inputTokens: inTok, outputTokens: outTok }, cached: false };
  }

  async function tripBreaker(usageId: string) {
    await d.db.sys(async (q) => {
      await q.query(`UPDATE ai_controls SET emergency_off=true, reason=$1, updated_by=NULL, updated_at=$2 WHERE id=1`, [`automatic: cost overrun on ${usageId}; review before switching AI back on`, d.now().toISOString()]);
      await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES (NULL,NULL,'ai_gateway','platform.ai.emergency_off','config','ai_controls','1',$1,$2)`,
        [usageId, JSON.stringify({ reason: 'automatic circuit breaker: cost overrun', usageId })]);
    });
    d.alerts.alert('ai-emergency-off', 'Tropos Intelligence switched off automatically: a request cost more than its reservation', { usageId });
  }

  /** C.9.0 (AI-05b): a reservation whose request never settled (the process stopped mid-call) becomes `unknown` once it is
   *  well past the timeout. It stays counted against the budget (the provider may have billed it) and shows in the console,
   *  where a platform administrator resolves it against the provider's usage records. */
  async function sweepAbandoned(): Promise<number> {
    const cutoff = new Date(d.now().getTime() - (2 * d.cfg.AI_TIMEOUT_MS + 60_000)).toISOString();
    return (await d.db.sys((q) => q.query(`UPDATE ai_usage SET state='unknown', outcome='abandoned', error='abandoned', settled_at=$2
      WHERE state='reserved' AND created_at < $1 RETURNING id`, [cutoff, d.now().toISOString()]))).rows.length;
  }

  /** Resolve an `unknown` outcome from the provider's own usage records (platform administrators; audited by the caller). */
  async function resolveUnknown(q: Queryable, id: string, to: { state: 'released' } | { state: 'settled'; inputTokens: number; outputTokens: number }) {
    const row = (await q.query<{ price_id: string; state: string }>('SELECT price_id, state FROM ai_usage WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!row) return 'missing' as const;
    if (row.state !== 'unknown') return 'not_unknown' as const;
    if (to.state === 'released') {
      await q.query(`UPDATE ai_usage SET state='released', outcome='resolved_not_billed', settled_at=$2 WHERE id=$1`, [id, d.now().toISOString()]);
      return 'released' as const;
    }
    const price = (await q.query<{ input: string; output: string }>('SELECT input_usd_per_mtok AS input, output_usd_per_mtok AS output FROM ai_prices WHERE id=$1', [row.price_id])).rows[0]!;
    const cost = costMicros(to.inputTokens, to.outputTokens, { input: Number(price.input), output: Number(price.output) });
    await q.query(`UPDATE ai_usage SET state='settled', cost_micros=$2, input_tokens=$3, output_tokens=$4, outcome='resolved_billed', settled_at=$5 WHERE id=$1`,
      [id, cost, to.inputTokens, to.outputTokens, d.now().toISOString()]);
    return 'settled' as const;
  }

  /** Budgets with month-to-date use, for the platform console. */
  async function overview() {
    return d.db.sys(async (q) => {
      const per = period();
      const budgets = (await q.query<Record<string, unknown>>(`SELECT b.*, t.name AS tenant_name FROM ai_budgets b LEFT JOIN tenants t ON t.id=b.tenant_id ORDER BY CASE scope WHEN 'platform' THEN 0 WHEN 'product' THEN 1 ELSE 2 END, product, t.name`)).rows;
      const withUse = [];
      for (const b of budgets) {
        const used = await usedMicros(q, b as never, per), limit = Number(b.monthly_limit_micros);
        withUse.push({ id: b.id, scope: b.scope, product: b.product ?? null, tenantId: b.tenant_id ?? null, tenantName: b.tenant_name ?? null, monthlyLimitUsd: microsToUsd(limit),
          usedUsd: microsToUsd(used), percent: limit > 0 ? Math.round((used / limit) * 1000) / 10 : null, maxOutputTokens: Number(b.max_output_tokens) });
      }
      const ctl = (await q.query<Record<string, unknown>>('SELECT emergency_off, reason, updated_at FROM ai_controls WHERE id=1')).rows[0] ?? { emergency_off: true, reason: 'control row missing: AI fails closed' };
      const prices = (await q.query<Record<string, unknown>>('SELECT * FROM ai_prices ORDER BY provider, model, effective_from DESC')).rows;
      const usage = (await q.query<Record<string, unknown>>(`SELECT id, tenant_id, product, feature, provider, model, data_class, state, reserved_micros, cost_micros, input_tokens, output_tokens, outcome, created_at FROM ai_usage ORDER BY created_at DESC LIMIT 50`)).rows;
      const alerts = (await q.query<Record<string, unknown>>(`SELECT budget_id, threshold, raised_at FROM ai_budget_alerts WHERE period=$1 ORDER BY raised_at DESC`, [per])).rows;
      return { period: per, ctl, budgets: withUse, prices, usage, alerts };
    });
  }
  return { ask, overview, sweepAbandoned, resolveUnknown };
}
export type Gateway = ReturnType<typeof createGateway>;
