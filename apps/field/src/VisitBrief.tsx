// Why this visit was ordered, and what to look at (ADR-0013). With a connection Tropos Core is asked each time, because the finding can have changed and
// the right to it can have ended. Without one, the copy that was downloaded for the visit is shown with its date. It shows no amount of money, and it
// says nothing about whether something is safe to touch.
import { useEffect, useState } from 'react';
import { failureText, type createTroposClient } from '@tropos/api-client';
import { Card, Explanation, Button, Notice, fmtDate, type ExplainedStatement } from '@tropos/ui-web';
import type { StoredBrief as Brief } from './offline';

type Answer = { question: string; by: 'model' | 'tropos'; statements: ExplainedStatement[] };
export function VisitBrief({ id, client, online, copy, tick, onGone }: { id: string; client: ReturnType<typeof createTroposClient>; online: boolean; copy: Brief | null; tick: number; /** Core has nothing (any more) for this person: the copy on this device has to go as well. */ onGone: () => void }) {
  // undefined: not asked yet. A refusal or "nothing for you" from Core takes the place of the copy on this device.
  const [now, setNow] = useState<Brief | null | undefined>(undefined), [questions, setQuestions] = useState<string[]>([]);
  const [answer, setAnswer] = useState<{ asked: string; busy: boolean; a: Answer | null; error: string }>({ asked: '', busy: false, a: null, error: '' });
  useEffect(() => {
    if (!online) { setNow(undefined); return; }
    let current = true;
    client.request<{ brief: Brief | null; questions: string[] }>('GET', `/v1/field/visits/${id}/brief`).then((r) => { if (current) { setNow(r.brief); setQuestions(r.questions); if (!r.brief) onGone(); } })
      .catch((e: { status?: number }) => { if (current && (e.status === 403 || e.status === 404)) { setNow(null); onGone(); setAnswer({ asked: '', busy: false, a: null, error: '' }); } });
    return () => { current = false; };
  }, [client, id, online, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = now === undefined ? copy : now, old = now === undefined && !!copy;
  if (!shown) return null;
  const ask1 = questions[1]; // the other two stand on this card already: why it was ordered, and what is not known
  // What stands above is not said twice. A choice of the assistant is shown as it chose, but for the finding.
  const above = (s: ExplainedStatement, by: Answer['by']) => shown.statements.some((x) => x.id === s.id) && (s.kind === 'observation' || (by === 'tropos' && s.kind !== 'hypothesis')), added = (a: Answer) => a.statements.filter((s) => !above(s, a.by));
  const ask = async (question: string) => {
    setAnswer({ asked: question, busy: true, a: null, error: '' });
    try { const a = await client.request<Answer>('POST', `/v1/field/visits/${id}/brief/ask`, { question }); setAnswer({ asked: question, busy: false, a, error: '' }); }
    catch (e) { setAnswer({ asked: question, busy: false, a: null, error: failureText(e) }); }
  };
  return (
    <Card title="Why this visit, and what to look at" subtitle={old ? `The copy on this device, from ${fmtDate(shown.asOf, { time: true })}. It may have changed since.` : undefined}>
      <div className="fd-brief">
        {/* With a connection the possible explanations come with the answer below; a copy without one has them at once. */}
        <Explanation statements={old ? shown.statements : shown.statements.filter((s) => s.kind !== 'hypothesis')} unknown={shown.unknown} notice={shown.notice} lead />
        {!old && ask1 && shown.statements.some((s) => s.kind === 'hypothesis') ? (
          <div>
            <h3 className="fd-h3">Ask about it</h3>
            <div className="fd-row"><Button size="sm" disabled={answer.busy} aria-pressed={answer.asked === ask1} onClick={() => void ask(ask1)}>{ask1}</Button></div>
            <div aria-live="polite">
              {answer.busy ? <p className="fd-muted">Looking for the answer…</p> : null}
              {answer.error ? <Notice tone="warn">{answer.error}</Notice> : null}
              {answer.a ? <div className="fd-answer"><p><strong>{answer.a.question}</strong></p><Explanation level={4} lead statements={added(answer.a)} />
                {answer.a.by === 'tropos' ? <p>What to look at stands above.</p> : null}
                <p className="fd-muted">{answer.a.by === 'model' ? 'An assistant chose which of Tropos’s statements answer this. It cannot write any of its own.' : 'All that Tropos can say about this. No assistant was involved.'}</p></div> : null}
            </div>
          </div>) : null}
      </div>
    </Card>
  );
}
