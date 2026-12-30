// How Tropos shows what it can say about evidence (ADR-0013), the same in every product: what was found, what could explain it, what a person could
// check, where it comes from, and what nobody knows. A statement is one text with its qualification in it; this component never shortens it.
import type { ReactNode } from 'react';

export interface ExplainedStatement { id: string; kind: 'observation' | 'hypothesis' | 'check' | 'unknown'; text: string; source: string; uncertainty: string }
const GROUPS = [
  { kind: 'observation', title: 'What was found', means: 'Follows from the readings and records named below.' },
  { kind: 'hypothesis', title: 'What could explain it', means: 'Possibilities. Nobody has confirmed any of them.' },
  { kind: 'check', title: 'What a person could check', means: 'Suggestions. Tropos orders and changes nothing.' },
  { kind: 'unknown', title: 'What is not known', means: 'Said so that nobody takes it for known.' },
] as const;
const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))];
/** A number and its unit stay on one line. */
const joined = (t: string) => t.replace(/(\d) (?=%|kWh\b)/g, '$1\u00a0');

/** `level`: of its headings, one below the heading that it stands under. `lead`: the first observations are shown without a heading of their own. */
export function Explanation({ statements, unknown = [], notice, level = 3, lead = false }: { statements: ExplainedStatement[]; unknown?: string[]; notice?: string; level?: 3 | 4; lead?: boolean }) {
  const H = (level === 3 ? 'h3' : 'h4') as 'h3';
  const block = (title: string | null, means: string | null, body: ReactNode, foot?: ReactNode, key?: string) => <section key={key} className="tp-explain__group">{title ? <H>{title}</H> : null}{means ? <p className="tp-explain__small">{means}</p> : null}{body}{foot}</section>;
  return (
    <div className="tp-explain">
      {GROUPS.map((g) => {
        const own = statements.filter((s) => s.kind === g.kind); if (!own.length) return null;
        const sources = unique(own.map((s) => s.source)), doubts = unique(own.map((s) => s.uncertainty)), plain = lead && g.kind === 'observation';
        return block(plain ? null : g.title, plain ? null : g.means, own.length === 1 ? <p>{joined(own[0]!.text)}</p> : <ul>{own.map((s) => <li key={s.id}>{joined(s.text)}</li>)}</ul>,
          <dl className="tp-explain__foot">{sources.length ? <div><dt>Source</dt><dd>{sources.join(' ')}</dd></div> : null}{doubts.length ? <div><dt>Uncertainty</dt><dd>{doubts.join(' ')}</dd></div> : null}</dl>, g.kind);
      })}
      {unknown.length ? block('What is not known', null, <ul>{unknown.map((u) => <li key={u}>{u}</li>)}</ul>, undefined, 'unknown') : null}
      {notice ? <p className="tp-explain__small">{notice}</p> : null}
    </div>
  );
}
