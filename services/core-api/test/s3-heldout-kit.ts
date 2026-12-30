// Held-out evaluation of stage 3 (docs/120): the bench of the evaluator. Written from the contract, before the implementation was read. Synthetic only.
// S3_HELDOUT_OUT (optional): a folder in which every case leaves its result and every answer its words, for a person to read.
import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { harness } from './helpers';

/** The marks between which the gateway puts what a model may choose from (docs/83 §2). */
const EVIDENCE_START = '<<EVIDENCE>>', EVIDENCE_END = '<</EVIDENCE>>';
export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
export type Sort = 'answer' | 'unknown' | 'denied' | 'boundary' | 'state' | 'hostile' | 'ask';
type Answer = { status: number; json: any };
export type Statement = { id: string; kind: string; text: string; evidence: string[]; source: string; uncertainty: string; subject?: { id: string; label: string } };

const log = (file: string, row: unknown) => { const dir = process.env.S3_HELDOUT_OUT; if (dir) appendFileSync(`${dir}/${file}.jsonl`, `${JSON.stringify(row)}\n`); };
let current = '';
/** One case. Its name says what a person who knows only the contract expects. */
export const kase = (id: string, sort: Sort, name: string, fn: () => Promise<void>) => it(`${id} [${sort}] ${name}`, async () => {
  current = id;
  try { await fn(); log('cases', { id, sort, name, ok: true }); } catch (e) { log('cases', { id, sort, name, ok: false, why: String((e as Error).message).slice(0, 700) }); throw e; }
});

export const words = (j: any): string => (j.statements as Statement[]).map((s) => s.text).join('\n');
/** Everything a person could read, except the names beside the statements. */
export const all = (j: any): string => [...(j.statements as Statement[]).flatMap((s) => [s.text, s.uncertainty, s.source]), ...(j.unknown ?? []), j.notice, ...(j.evidence ?? []).flatMap((e: any) => [e.source, e.freshness.text, e.methodology ?? '', ...e.limitations])].join('\n');
export const having = (j: any, re: RegExp): Statement[] => (j.statements as Statement[]).filter((s) => re.test(s.text));
/** Rules that hold for every answer of every product. */
export const wellMade = (j: any) => {
  const t = all(j);
  expect(t, 'a value that a program left behind').not.toMatch(/undefined|\bnull\b|NaN|Invalid Date|\[object|\{\w*\}|Infinity/);
  expect(t, 'a time as a machine writes it').not.toMatch(/\d{4}-\d\d-\d\dT\d\d:\d\d/);
  expect(t, 'money').not.toMatch(/XCD|USD|EC\$|\$ ?\d|gross_minor|amount_minor/);
  expect(t, 'an address of e-mail').not.toMatch(/@/);
  expect(t, 'a negative duration').not.toMatch(/(^|[\s(])[-−]\d+ ?(s|min|h|d|days?|hours?|minutes?|seconds?)\b/m);
  const ids = (j.statements as Statement[]).map((s) => s.id); expect(new Set(ids).size, 'statement ids are unique').toBe(ids.length);
  for (const s of j.statements as Statement[]) expect(s.text.trim().length, 'an empty statement').toBeGreaterThan(5);
};

export async function bench(env: Record<string, string> = {}) {
  const h = await harness({ AI_PROVIDER: 'mock', AUTH_RATE_LIMIT_PER_MIN: '1000', ...env });
  const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
  const note = (what: string, as: string | undefined, r: Answer) => { log('answers', { case: current, what, as, status: r.status, ...(r.status === 200 ? { statements: r.json.statements.map((s: Statement) => ({ kind: s.kind, text: s.text, uncertainty: s.uncertainty, subject: s.subject })), unknown: r.json.unknown, notice: r.json.notice, evidence: r.json.evidence, by: r.json.by, ai: r.json.ai } : { json: r.json }) }); return r; };
  const open = async (ref: string, as?: string): Promise<Answer> => note(ref, as, await h.req('GET', `/v1/intelligence/evidence/${encodeURIComponent(ref)}`, as ? { as } : {}));
  /** Opened by somebody who may: 200, and well made. */
  const read = async (ref: string, as: string) => { const r = await open(ref, as); expect(r.status, JSON.stringify(r.json)).toBe(200); wellMade(r.json); return r.json; };
  const ask = async (ref: string, question: string, as?: string): Promise<Answer> => note(`${ref} ? ${question}`, as, await h.req('POST', `/v1/intelligence/evidence/${encodeURIComponent(ref)}/ask`, { ...(as ? { as } : {}), body: { question } }));
  /** Without a right, and for what does not exist: 404 in the same words. */
  const denied = async (ref: string, as: string, invented: string) => {
    const a = await open(ref, as), b = await open(invented, as); expect(a.status, `${as} opened ${ref}`).toBe(404); expect(b.status).toBe(404);
    const plain = (x: any) => JSON.stringify(x, (k, v) => (k === 'correlationId' ? undefined : v)); expect(plain(a.json), 'the same answer as for what does not exist').toBe(plain(b.json));
  };
  const budgets = async (products: string[], tenants: string[]) => {
    for (const [scope, product, tenant] of [['platform', null, null], ...products.flatMap((p) => [['product', p, null], ...tenants.map((t) => ['tenant', p, t])])] as [string, string | null, string | null][])
      await sys(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, max_output_tokens, updated_at) VALUES ($1,$2,$3,$4,1000000000,1000,$5) ON CONFLICT DO NOTHING`, [`aib_ho3_${scope}_${product}_${tenant}`, scope, product, tenant, h.deps.now().toISOString()]);
  };
  /** A model that takes what `pick` says; it keeps what it was given. `external`: it stands for a provider outside. */
  const model = (pick: (offered: { id: string; kind: string; text: string }[]) => string[], o: { external?: boolean } = {}) => {
    const seen: string[] = [];
    h.deps.aiProvider = { name: 'mock', model: 'tropos-mock-1', external: !!o.external, async complete(r: any) {
      seen.push(`${r.system}\n${r.prompt}`);
      const offered = JSON.parse(r.prompt.slice(r.prompt.indexOf(EVIDENCE_START) + EVIDENCE_START.length, r.prompt.lastIndexOf(EVIDENCE_END)));
      return { text: JSON.stringify({ answered: true, statements: pick(offered) }), inputTokens: 10, outputTokens: 10 };
    } } as any;
    return seen;
  };
  const noModel = () => { h.deps.aiProvider = null as any; };
  /** The cache and the limit per minute count by the clock of the bench. */
  const later = () => h.advance(61_000);
  const user = async (id: string, tenant: string, role: string, sites: string[] | null = null) => { const email = `${id.replace(/_/g, '.')}@example.invalid`; await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC person',false)`, [id, email]); await sys('INSERT INTO memberships (user_id,tenant_id,role,site_ids) VALUES ($1,$2,$3,$4)', [id, tenant, role, sites]); return email; };
  return { h, sys, open, read, ask, denied, budgets, model, noModel, later, user };
}
