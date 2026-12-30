// What the tests of docs/120 share: opening evidence, asking one of its questions, and an assistant whose answers the test decides.
import { expect } from 'vitest';
import { TRANSITION_DATASETS } from '@tropos/shared/fixtures';
import { harness } from './helpers';

export type Bench = Awaited<ReturnType<typeof bench3>>;
export type St = { id: string; kind: string; text: string; subject?: { id: string; label: string } };
export const slugOf = (x: { id: string }) => x.id.slice(0, x.id.lastIndexOf('~'));
export async function bench3(env: Record<string, string> = {}) {
  const h = await harness(env), sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
  const open = (ref: string, as?: string) => h.req('GET', `/v1/intelligence/evidence/${ref}`, as ? { as } : {});
  const ask = (ref: string, question: string, as?: string, extra: object = {}) => h.req('POST', `/v1/intelligence/evidence/${ref}/ask`, { ...(as ? { as } : {}), body: { question, ...extra } });
  const said = async (ref: string, as: string) => { const r = await open(ref, as); expect(r.status).toBe(200); const by = new Map<string, St>((r.json.statements as St[]).map((x) => [slugOf(x), x])); return { ...r.json, by, text: (slug: string) => by.get(slug)?.text ?? null, slugs: [...by.keys()] } as { by: Map<string, St>; text: (slug: string) => string | null; slugs: string[]; unknown: string[]; evidence: any[]; statements: St[]; questions: string[] }; };
  /** Budgets of the assistant for a product: the platform, the product and the organisations. */
  const budget = async (product: string, tenants: string[] = []) => { for (const [scope, p, t] of [['platform', null, null], ['product', product, null], ...tenants.map((x) => ['tenant', product, x])] as [string, string | null, string | null][])
    await sys(`INSERT INTO ai_budgets (id, scope, product, tenant_id, monthly_limit_micros, max_output_tokens, updated_at) VALUES ($1,$2,$3,$4,1000000000,1000,$5) ON CONFLICT DO NOTHING`, [`aib_s3_${scope}_${p}_${t}`, scope, p, t, h.deps.now()]); };
  const person = async (id: string, tenant: string, role: string, siteIds: string[] | null = null) => { const email = `${id.replace(/_/g, '.')}@example.invalid`;
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC person of stage 3',false) ON CONFLICT DO NOTHING`, [id, email]); await sys('INSERT INTO memberships (user_id,tenant_id,role,site_ids) VALUES ($1,$2,$3,$4)', [id, tenant, role, siteIds]); return email; };
  /** A published dataset of a country is replaced by a second version, by the people and the steps that this takes. Then there is something of which the
   *  assistant can choose: that data was replaced is worth knowing, and it is not what is missing. */
  const replaced = async (code: string) => {
    const f = (TRANSITION_DATASETS as unknown as { jurisdiction: string; agency: string; kind: string; period: string; csv: string; state: string }[]).find((d) => d.jurisdiction === code && d.state === 'published' && ['ev', 'capacity'].includes(d.kind) && d.period.length === 4)!;
    const who = async (role: string, agency: string | null) => (await sys('SELECT u.email FROM transition_members m JOIN users u ON u.id=m.user_id WHERE m.jurisdiction=$1 AND m.role=$2 AND ($3::text IS NULL OR m.agency_id=$3) ORDER BY u.id LIMIT 1', [code, role, agency]))[0].email as string;
    const made = await h.req('POST', '/v1/transition/submissions', { as: await who('contributor', f.agency), body: { jurisdiction: code, agencyId: f.agency, kind: f.kind, title: 'SYNTHETIC second version', period: f.period, sourceStatement: 'SYNTHETIC: a corrected file', csv: f.csv, synthetic: true } }); expect(made.status, JSON.stringify(made.json)).toBe(201);
    for (const [action, role] of [['review', 'reviewer'], ['approve', 'publisher'], ['publish', 'publisher']]) { const r = await h.req('POST', `/v1/transition/submissions/${made.json.id}/decision`, { as: await who(role!, null), body: { action, note: 'SYNTHETIC: agreed' } }); expect(r.status, JSON.stringify(r.json)).toBe(200); }
  };
  return { h, sys, replaced, open, ask, said, budget, person, at: (min: number) => new Date(h.deps.now().getTime() + min * 60_000) };
}
