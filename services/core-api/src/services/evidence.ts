// The evidence boundary of Tropos Intelligence (ADR-0012, docs/119-shared-intelligence.md).
//
// A product registers a SOURCE: who may read a piece of evidence, and what Tropos says about it. Every other product, every screen and every model
// gets it through here and nowhere else. That gives one place where the following is true:
//
//   • The right is worked out again each time, from what the person may do NOW: when a page asks, when evidence is opened by its reference, and once
//     more after a model has answered. Whoever has no right and whoever asks for something that does not exist get the same answer.
//   • A source decides what this reader sees of it. A technician who opens a finding of Tropos Energy gets what can be looked at on site.
//   • Evidence has no field for money, for a name or for text that somebody typed, so none of them can reach a prompt, a cache or a log by this way.
//   • A statement has an id that belongs to this evidence as it is now. When a reading changes, the ids change, and an older one chooses nothing.
//   • The model is optional. Without it, or when it chooses badly, the reader gets the statements that Tropos offers for the question.
//
// There is no search across products and no list of evidence: a reference comes from a record that the reader can already see.
import { createHash } from 'node:crypto';
import { isEvidenceQuestion, type EvidenceRef, type EvidenceStatement, type Explained } from '@tropos/shared';
import { principalNow, type Principal } from '../auth/principal';
import type { Deps } from '../modules/common';
import { ApiError } from '../http/errors';
import type { DataClass, Feature } from './intelligence';

export type Draft = Omit<EvidenceStatement, 'id'> & { slug: string };
export interface Item { about: EvidenceRef; statements: Draft[]; unknown: string[]; dataClass: Extract<DataClass, 'synthetic' | 'customer'>;
  /** For the page of the product itself; never part of an explanation. */ extra?: Record<string, unknown> }
export interface Source<G = unknown> {
  product: EvidenceRef['product']; kind: string;
  /** What this person may do with this evidence now; null when nothing, or when there is no such evidence. */
  authorise(p: Principal, id: string): Promise<G | null>;
  read(p: Principal, id: string, grant: G): Promise<Item | null>;
}
export const NOTICE = 'Tropos calculated and wrote every statement from the readings and records named here. It is no engineering assessment, and nothing was ordered, changed or switched by it.';
const REF = /^([a-z]+\.[a-z]+):([A-Za-z0-9_-]{1,64})$/;
/** An id that belongs to this statement about this evidence, as it is now. */
const stamped = (d: Draft): EvidenceStatement => { const { slug, ...rest } = d; return { id: `${slug}~${createHash('sha256').update(JSON.stringify([d.evidence, d.text])).digest('hex').slice(0, 10)}`, ...rest }; };
const slugOf = (id: string) => id.slice(0, id.lastIndexOf('~'));
/** A guard, not a filter: evidence that names money is a fault of the product that wrote it, and is not shown to anybody. */
const MONEY = /\b(?:XCD|USD|EUR|GBP|EC\$|US\$)|[$€£]|\b(?:tariff|savings?|price|invoice|cost)\b/i;

export type Offer = (slug: string) => 'required' | 'offered' | null;
export interface AskEvidence { refs: string[]; question: string; feature: Feature; tenantId: string; offer: Offer; idempotencyKey?: string }
export interface EvidenceAnswer { question: string; by: 'model' | 'tropos'; statements: EvidenceStatement[]; unknown: string[]; notice: string;
  ai: { status: 'ok'; provider: string; model: string; cached: boolean } | { status: 'unavailable' | 'failed' | 'not_asked'; reason: string } }

export function createEvidence(deps: Deps, sources: Source[]) {
  const by = new Map(sources.map((s) => [`${s.product}.${s.kind}`, s]));
  const parse = (ref: string) => { const m = REF.exec(ref), source = m ? by.get(m[1]!) : undefined; return source ? { source, id: m![2]! } : null; };
  /** One piece of evidence, or null: no right and no such thing look the same. */
  async function open(p: Principal, ref: string): Promise<Item | null> {
    const at = parse(ref), grant = at ? await at.source.authorise(p, at.id) : null;
    const item = grant ? await at!.source.read(p, at!.id, grant) : null;
    if (item && [...item.statements.map((s) => `${s.text} ${s.source} ${s.uncertainty}`), ...item.unknown, ...item.about.limitations].some((t) => MONEY.test(t))) {
      deps.log.error('evidence withheld: it names money', { product: item.about.product, kind: item.about.kind });
      return null;
    }
    return item;
  }
  const view = (items: Item[]): Explained => ({ evidence: items.map((i) => i.about), statements: items.flatMap((i) => i.statements.map(stamped)), unknown: [...new Set(items.flatMap((i) => i.unknown))], notice: NOTICE });
  /** Several pieces together; what the reader may not see is left out without a word. */
  async function explain(p: Principal, refs: string[]): Promise<Explained & { items: Item[] }> {
    const items = (await Promise.all(refs.map((r) => open(p, r)))).filter((i) => i != null);
    return { ...view(items), items };
  }

  async function ask(p: Principal, a: AskEvidence): Promise<EvidenceAnswer> {
    if (!isEvidenceQuestion(a.question)) throw new ApiError('unprocessable', 'choose one of the questions of the list');
    const { items, ...seen } = await explain(p, a.refs);
    const unknown = seen.unknown.map((text, i): EvidenceStatement => stamped({ slug: `unknown:${i + 1}`, kind: 'observation', text: `Not known: ${text}`, evidence: items.map((x) => x.about.ref), source: 'What the evidence does not contain.', uncertainty: '' }));
    const pool = [...seen.statements, ...unknown].filter((s) => a.offer(slugOf(s.id)) != null), required = pool.filter((s) => a.offer(slugOf(s.id)) === 'required');
    const offered = [...required, ...pool.filter((s) => !required.includes(s))];
    const own = (ai: EvidenceAnswer['ai']): EvidenceAnswer => ({ question: a.question, by: 'tropos', statements: offered, unknown: seen.unknown, notice: seen.notice, ai });
    if (!offered.length) return own({ status: 'not_asked', reason: 'no_evidence' });
    // Nothing to choose between: a model would add a cost and no choice.
    if (offered.length === required.length) return own({ status: 'not_asked', reason: 'one_answer' });
    const r = await deps.ai.ask({ feature: a.feature, tenantId: a.tenantId, userId: p.userId, dataClass: items.every((i) => i.dataClass === 'synthetic') ? 'synthetic' : 'customer', question: a.question, freeText: false, evidence: [],
      statements: offered.map(({ id, kind, text, evidence }) => ({ id, kind, text, evidence })), required: required.map((s) => s.id), idempotencyKey: a.idempotencyKey ? `${a.feature}:${p.userId}:${a.idempotencyKey}` : undefined,
      stillAuthorised: async () => { const now = await principalNow(deps.db, p, deps.now()); return !!now && (await Promise.all(items.map((i) => { const at = parse(i.about.ref)!; return at.source.authorise(now, at.id); }))).every((g) => g != null); } });
    // Withdrawn while the model was working: the reader gets nothing, not the same statements by another way.
    if (r.status === 'unavailable' && r.reason === 'access_revoked') throw new ApiError('forbidden', 'your access to this was withdrawn');
    if (r.status !== 'ok') return own({ status: r.status, reason: r.reason });
    const chosen = r.output.findings.map((f) => offered.find((s) => s.id === f.id)!);
    if (r.output.summary === 'none') return own({ status: 'failed', reason: 'no_choice' });
    return { question: a.question, by: 'model', statements: chosen, unknown: seen.unknown, notice: seen.notice, ai: { status: 'ok', provider: r.usage.provider, model: r.usage.model, cached: r.cached } };
  }
  return { open, explain, ask };
}
export type Evidences = ReturnType<typeof createEvidence>;
