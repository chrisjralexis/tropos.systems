// The evidence boundary of Tropos Intelligence (ADR-0013, docs/119-shared-intelligence.md, docs/120-intelligence-of-every-product.md).
//
// A product registers a SOURCE: who may read a piece of evidence, and what Tropos says about it. Every other product, every screen and every model
// gets it through here and nowhere else. That gives one place where the following is true:
//
//   • The right is worked out again each time, from what the person may do NOW: when a page asks, when evidence is opened by its reference, and once
//     more after a model has answered or failed to. Whoever has no right and whoever asks for something that does not exist get the same answer.
//   • The evidence is read again at that moment as well. A figure that was corrected while a model was working is not shown any more.
//   • A source decides what this reader sees of it. A technician who opens a finding of Tropos Energy gets what can be looked at on site.
//   • Evidence has no field for money, for a name or for text that somebody typed, so none of them can reach a prompt, a cache or a log by this way.
//   • A statement has an id that belongs to this evidence as it is now. When a reading changes, the ids change, and an older one chooses nothing.
//   • The model is optional. Without it, or when it chooses badly, the reader gets the statements that Tropos offers for the question.
//
// There is no search across products and no list of evidence: a reference comes from a record that the reader can already see.
import { createHash } from 'node:crypto';
import { isEvidenceQuestion, type Capability, type EvidenceRef, type EvidenceStatement, type Explained } from '@tropos/shared';
import { principalNow, type Principal } from '../auth/principal';
import type { Deps } from '../modules/common';
import { ApiError } from '../http/errors';
import type { DataClass, Feature } from './intelligence';

export type Draft = Omit<EvidenceStatement, 'id'> & { slug: string };
export interface Item { about: EvidenceRef; statements: Draft[]; unknown: string[]; dataClass: Extract<DataClass, 'synthetic' | 'customer' | 'institutional'>;
  /** For the page of the product itself; never part of an explanation. */ extra?: Record<string, unknown> }
/** Where it is read: at a desk, or by somebody who is on site or on the way there. The second sees nothing that is decided at a desk. */
export type Place = 'desk' | 'site';
export interface Source<G = unknown> {
  product: EvidenceRef['product']; kind: string;
  /** The switch of the product in this deployment (docs/52): evidence of a product that is off is not there. */
  capability: Capability;
  /** What this person may do with this evidence now; null when nothing, or when there is no such evidence. */
  authorise(p: Principal, id: string): Promise<G | null>;
  read(p: Principal, id: string, grant: G, place: Place): Promise<Item | null>;
  /** The questions that this evidence answers by itself (docs/120). A product with a page of its own for asking leaves it out. `budget`: the
   *  organisation whose budget a model would use; null where there is none, and then only the budget of the product counts. */
  asks?: { feature: Feature; budget(p: Principal, id: string, grant: G): string | null; questions: Record<string, Answers> };
}
/** Which statements answer a question of the list. The rest is not offered to a model. */
export const only = (required: string[] | RegExp, offered: RegExp): Offer => (slug) => ((required instanceof RegExp ? required.test(slug) : required.includes(slug)) ? 'required' : offered.test(slug) ? 'offered' : null);
export const NOTICE = 'Tropos calculated and wrote every statement from the readings and records named here. It is no engineering assessment, and nothing was ordered, changed or switched by it.';
const REF = /^([a-z]+\.[a-z]+):([A-Za-z0-9_-]{1,64})$/;
/** What the evidence says now. An id carries it, so that also a possible cause belongs to the finding it was offered for, and not to one of last week. */
const digest = (x: unknown) => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const stateOf = (i: Item) => digest([i.about.ref, i.about.period, i.about.validity, i.about.freshness.state, ...i.statements.filter((s) => s.kind === 'observation').map((s) => s.text)]);
const stamped = (state: string) => (d: Draft): EvidenceStatement => { const { slug, ...rest } = d; return { id: `${slug}~${digest([state, slug, d.evidence, d.text]).slice(0, 10)}`, ...rest }; };
/** What follows a `#` in the name of a statement is the identifier of a record: of a device, or of a charger. A model gets the name without it. The end of
 *  the id tells the statements apart. */
const forModel = (id: string) => id.replace(/#[^~]*/, '');
const slugOf = (id: string) => id.slice(0, id.lastIndexOf('~'));
/** A guard, not a filter: evidence that names money is a fault of the product that wrote it, and is not shown to anybody. */
const MONEY = /\b(?:XCD|USD|EUR|GBP|EC\$|US\$)|[$€£]|\b(?:tariff|savings?|price|invoice|cost)\b/i;

/** At most so many readers of evidence hold a connection to the database at the same time: a gateway with a week of readings must not keep everybody else
 *  waiting. The next one waits for its turn. */
const AT_ONCE = 4;
function turns(most: number) {
  let free = most; const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (free > 0) free--; else await new Promise<void>((go) => waiting.push(go));
    try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else free++; }
  };
}
/** More than this is a list to read, and not a choice for a model: the page shows it as Tropos put it in order. */
const MOST_OFFERED = 60;

export type Offer = (slug: string) => 'required' | 'offered' | null;
/** `needs`: an answer without a statement of this kind does not answer the question. */
export interface Answers { offer: Offer; needs?: EvidenceStatement['kind'] }
export interface AskEvidence extends Answers { refs: string[]; place?: Place; question: string; feature: Feature; tenantId: string | null; idempotencyKey?: string }
export interface EvidenceAnswer { question: string; by: 'model' | 'tropos'; statements: EvidenceStatement[]; unknown: string[]; notice: string;
  ai: { status: 'ok'; provider: string; model: string; cached: boolean } | { status: 'unavailable' | 'failed' | 'not_asked'; reason: string } }

export function createEvidence(deps: Deps, sources: Source[]) {
  const turn = turns(AT_ONCE), by = new Map(sources.map((s) => [`${s.product}.${s.kind}`, s]));
  const parse = (ref: string) => { const m = REF.exec(ref), source = m ? by.get(m[1]!) : undefined; return source ? { source, id: m![2]! } : null; };
  /** One piece of evidence, or null: no right and no such thing look the same. */
  async function open(p: Principal, ref: string, place: Place = 'desk'): Promise<Item | null> {
    const at = parse(ref); if (!at || deps.cfg.CAPS[at.source.capability] === 'off') return null;
    const grant = await at.source.authorise(p, at.id), item = grant ? await turn(() => at.source.read(p, at.id, grant, place)) : null;
    if (item && [...item.statements.map((s) => `${s.text} ${s.source} ${s.uncertainty}`), ...item.unknown, ...item.about.limitations].some((t) => MONEY.test(t))) {
      deps.log.error('evidence withheld: it names money', { product: item.about.product, kind: item.about.kind });
      return null;
    }
    return item;
  }
  const view = (items: Item[]): Explained => ({ evidence: items.map((i) => i.about), statements: items.flatMap((i) => i.statements.map(stamped(stateOf(i)))), unknown: [...new Set(items.flatMap((i) => i.unknown))], notice: NOTICE });
  /** Several pieces together; what the reader may not see is left out without a word. */
  async function explain(p: Principal, refs: string[], place: Place = 'desk'): Promise<Explained & { items: Item[] }> {
    const items = (await Promise.all(refs.map((r) => open(p, r, place)))).filter((i) => i != null);
    return { ...view(items), items };
  }

  async function ask(p: Principal, a: AskEvidence): Promise<EvidenceAnswer> {
    if (!isEvidenceQuestion(a.question)) throw new ApiError('unprocessable', 'choose one of the questions of the list');
    /** What answers the question: first what is shown in any case, then the kind of statement that was asked for. */
    const offerOf = ({ items, ...seen }: Awaited<ReturnType<typeof explain>>) => {
      const refs = items.map((x) => x.about.ref), unknown = seen.unknown.map((text, i): EvidenceStatement => stamped(items.map(stateOf).join())({ slug: `unknown:${i + 1}`, kind: 'unknown', text: `Not known: ${text}`, evidence: refs, source: 'What the evidence does not contain.', uncertainty: 'Nothing that Tropos holds answers this.' }));
      const pool = [...seen.statements, ...unknown].filter((s) => a.offer(slugOf(s.id)) != null), required = pool.filter((s) => a.offer(slugOf(s.id)) === 'required'), rest = pool.filter((s) => !required.includes(s));
      const offered = [...required, ...rest.filter((s) => s.kind === a.needs), ...rest.filter((s) => s.kind !== a.needs)];
      return { offered, required, own: (ai: EvidenceAnswer['ai']): EvidenceAnswer => ({ question: a.question, by: 'tropos', statements: offered, unknown: seen.unknown, notice: seen.notice, ai }), unknown: seen.unknown, notice: seen.notice };
    };
    const seen = await explain(p, a.refs, a.place), { offered, required, own } = offerOf(seen), { items } = seen;
    if (!offered.length) return own({ status: 'not_asked', reason: 'no_evidence' });
    // Nothing to choose between: a model would add a cost and no choice.
    if (offered.length === required.length) return own({ status: 'not_asked', reason: 'one_answer' });
    if (offered.length > MOST_OFFERED) return own({ status: 'not_asked', reason: 'too_many' });
    const r = await deps.ai.ask({ feature: a.feature, tenantId: a.tenantId, userId: p.userId, dataClass: items.find((i) => i.dataClass !== 'synthetic')?.dataClass ?? 'synthetic', question: a.question, freeText: false, evidence: [],
      statements: offered.map(({ id, kind, text, evidence }) => ({ id: forModel(id), kind, text, evidence })), required: required.map((s) => forModel(s.id)), idempotencyKey: a.idempotencyKey ? `${a.feature}:${p.userId}:${a.idempotencyKey}` : undefined,
      stillAuthorised: async () => { const now = await principalNow(deps.db, p, deps.now()); return !!now && (await Promise.all(items.map((i) => { const at = parse(i.about.ref)!; return at.source.authorise(now, at.id); }))).every((g) => g != null); } });
    // The model took its time, also when it failed. Whoever lost the right meanwhile gets nothing, not the same statements by another way; and what is
    // shown is what the evidence says now.
    const now = await principalNow(deps.db, p, deps.now()), again = now ? await explain(now, items.map((i) => i.about.ref), a.place) : null;
    if (!again || again.items.length < items.length) throw new ApiError('forbidden', 'your access to this was withdrawn');
    const fresh = offerOf(again);
    if (r.status !== 'ok') return fresh.own({ status: r.status, reason: r.reason });
    const chosen = r.output.findings.map((f) => fresh.offered.find((s) => forModel(s.id) === f.id));
    if (chosen.some((s) => !s)) return fresh.own({ status: 'failed', reason: 'evidence_changed' });
    if (r.output.summary === 'none' || (a.needs && !chosen.some((s) => s!.kind === a.needs))) return fresh.own({ status: 'failed', reason: 'no_choice' });
    return { question: a.question, by: 'model', statements: chosen.map((s) => s!), unknown: fresh.unknown, notice: fresh.notice, ai: { status: 'ok', provider: r.usage.provider, model: r.usage.model, cached: r.cached } };
  }
  /** One of the questions that a piece of evidence answers by itself; null: no right to it, or no such evidence. */
  async function askOf(p: Principal, ref: string, question: string, idempotencyKey?: string): Promise<EvidenceAnswer | null> {
    const at = parse(ref), asks = at?.source.asks; if (!at || !asks || deps.cfg.CAPS[at.source.capability] === 'off') return null;
    const grant = await at.source.authorise(p, at.id); if (!grant) return null;
    const answers = asks.questions[question]; if (!answers) throw new ApiError('unprocessable', 'this evidence does not answer that question; choose one of its own', { questions: Object.keys(asks.questions) });
    return ask(p, { refs: [ref], question, feature: asks.feature, tenantId: asks.budget(p, at.id, grant), ...answers, idempotencyKey });
  }
  const questionsOf = (ref: string): string[] => Object.keys(parse(ref)?.source.asks?.questions ?? {});
  return { open, explain, ask, askOf, questionsOf };
}
export type Evidences = ReturnType<typeof createEvidence>;
