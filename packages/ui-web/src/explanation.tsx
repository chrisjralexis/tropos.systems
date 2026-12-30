// How Tropos shows what it can say about evidence (ADR-0013), the same in every product: what was found, what could explain it, what a person could
// check, where it comes from, and what nobody knows. A statement is one text with its qualification in it; this component never shortens it.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface ExplainedStatement { id: string; kind: 'observation' | 'hypothesis' | 'check' | 'unknown'; text: string; source: string; uncertainty: string; /** The one thing of several that it speaks of. */ subject?: { id: string; label: string } }
const GROUPS = [
  { kind: 'observation', title: 'What was found', means: 'Follows from the readings and records named below.' },
  { kind: 'hypothesis', title: 'What could explain it', means: 'Possibilities. Nobody has confirmed any of them.' },
  { kind: 'check', title: 'What a person could check', means: 'Suggestions. Tropos orders and changes nothing.' },
  { kind: 'unknown', title: 'What is not known', means: 'Said so that nobody takes it for known.' },
] as const;
const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))];
/** A number and its unit stay on one line. */
const joined = (t: string) => t.replace(/(\d) (?=%|kWh\b)/g, '$1\u00a0');
const said = (s: ExplainedStatement) => <>{s.subject ? <strong className="tp-explain__subject">{s.subject.label}</strong> : null}{joined(s.text)}</>;
/** A long list is opened by the reader, who is told how long it is. */
const AT_ONCE = 12;
function Listed({ own }: { own: ExplainedStatement[] }) {
  const [all, setAll] = useState(false), shown = all ? own : own.slice(0, AT_ONCE);
  return <><ul>{shown.map((s) => <li key={s.id}>{said(s)}</li>)}</ul>{shown.length < own.length ? <button type="button" className="tp-btn tp-btn--wrap" style={{ marginTop: 8 }} onClick={() => setAll(true)}>Show all {own.length}; {own.length - shown.length} are not shown</button> : null}</>;
}

/** `level`: of its headings, one below the heading that it stands under. `lead`: the first observations are shown without a heading of their own. */
export function Explanation({ statements, unknown = [], notice, level = 3, lead = false }: { statements: ExplainedStatement[]; unknown?: string[]; notice?: string; level?: 3 | 4; lead?: boolean }) {
  const H = (level === 3 ? 'h3' : 'h4') as 'h3';
  const block = (title: string | null, means: string | null, body: ReactNode, foot?: ReactNode, key?: string) => <section key={key} className="tp-explain__group">{title ? <H>{title}</H> : null}{means ? <p className="tp-explain__small">{means}</p> : null}{body}{foot}</section>;
  return (
    <div className="tp-explain">
      {GROUPS.map((g) => {
        const own = statements.filter((s) => s.kind === g.kind); if (!own.length) return null;
        const sources = unique(own.map((s) => s.source)), doubts = unique(own.map((s) => s.uncertainty)), plain = lead && g.kind === 'observation';
        return block(plain ? null : g.title, plain ? null : g.means, own.length === 1 ? <p>{said(own[0]!)}</p> : <Listed own={own} />,
          <dl className="tp-explain__foot">{sources.length ? <div><dt>Source</dt><dd>{sources.join(' ')}</dd></div> : null}{doubts.length ? <div><dt>Uncertainty</dt><dd>{doubts.join(' ')}</dd></div> : null}</dl>, g.kind);
      })}
      {unknown.length ? block('What is not known', null, <ul>{unknown.map((u) => <li key={u}>{u}</li>)}</ul>, undefined, 'unknown') : null}
      {notice ? <p className="tp-explain__small">{notice}</p> : null}
    </div>
  );
}

export interface EvidenceAnswer { question: string; by: 'model' | 'tropos'; statements: ExplainedStatement[]; unknown: string[]; notice: string }
/** Questions about one piece of evidence, and the answer to the last one asked (docs/120). Nothing is asked before somebody chooses a question. `ask` is the
 *  request of the application, `failed` its words for an error. Give it `key` of what it is about: an answer about one thing must not stand under another. */
export function AskEvidence({ title, intro, questions, ask, failed, level = 3 }: { title: string; intro: string; questions: readonly string[]; ask: (question: string) => Promise<EvidenceAnswer>; failed: (e: unknown) => string; level?: 2 | 3 }) {
  const [st, setSt] = useState<{ asked: string; busy: boolean; a: EvidenceAnswer | null; error: string } | null>(null), turn = useRef(0), id = useId(), H = `h${level}` as 'h3';
  useEffect(() => () => { turn.current += 1; }, []);
  const choose = async (question: string) => {
    const mine = ++turn.current; setSt({ asked: question, busy: true, a: null, error: '' });
    try { const a = await ask(question); if (mine === turn.current) setSt({ asked: question, busy: false, a, error: '' }); } catch (e) { if (mine === turn.current) setSt({ asked: question, busy: false, a: null, error: failed(e) }); }
  };
  return (
    <section className="tp-root tp-ask" aria-labelledby={id}>
      <H id={id} className="tp-ask__title">{title}</H><p className="tp-ask__small">{intro}</p>
      <div role="group" aria-labelledby={id} className="tp-ask__questions">{questions.map((q) => <button key={q} type="button" className="tp-btn tp-btn--wrap" disabled={st?.busy === true} aria-pressed={st?.asked === q} onClick={() => void choose(q)}>{q}</button>)}</div>
      <div aria-live="polite">
        {st?.busy ? <p className="tp-ask__small">Looking for the answer…</p> : null}
        {st?.error ? <p className="tp-ask__error" role="alert">{st.error}</p> : null}
        {st?.a ? <div className="tp-ask__answer"><p><strong>{st.a.question}</strong></p><Explanation level={4} lead statements={st.a.statements.filter((s) => s.kind !== 'unknown')} unknown={st.a.unknown} notice={st.a.notice} />
          <p className="tp-ask__small">{st.a.by === 'model' ? 'An assistant chose which of Tropos’s statements answer this. It cannot write any of its own.' : 'All that Tropos can say about this. No assistant was involved.'}</p></div> : null}
      </div>
    </section>
  );
}
