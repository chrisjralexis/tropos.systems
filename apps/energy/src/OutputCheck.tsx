// Tropos Energy — was the output of the last seven days low, who looks at it, and has it recovered? (ADR-0012, docs/119-shared-intelligence.md)
//
// Everything on this card was calculated and written by Tropos Core. The card keeps three things apart that are easily taken for one: what the readings
// show, what was done, and whether the output has recovered since. The assistant only chooses which statements answer a question; without it Core
// returns all of them. Ordering a job goes through the usual work order, by a person who may do that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Card, ErrorState, Explanation, Field, Input, Notice, Skeleton, fmtDate, type ExplainedStatement, type Tone } from '@tropos/ui-web';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Said = { statements: ExplainedStatement[]; unknown: string[]; notice: string };
type Job = Said & { findingId: string; workOrderId: string; title: string; orderedAt: string; providerMayRead: boolean; canShare: boolean; work: { state: string } | null; recovery: { state: 'unknown' | 'restored' | 'not_restored' } };
type Check = { status: 'below' | 'normal' | 'unknown'; lastDay: string | null; timezone: string; canOrder: boolean; current: Said | null; jobs: Job[]; questions: string[] };
type Answer = { question: string; by: 'model' | 'tropos'; statements: ExplainedStatement[] };

const STATUS: Record<Check['status'], { tone: Tone; label: string }> = { below: { tone: 'warn', label: 'Below the mark' }, normal: { tone: 'ok', label: 'Not below the mark' }, unknown: { tone: 'neutral', label: 'Not known' } };
const WORK: Record<string, { tone: Tone; label: string }> = { ordered: { tone: 'info', label: 'Ordered' }, on_site: { tone: 'brand', label: 'On site' }, recorded: { tone: 'pending', label: 'Recorded, order open' }, completed: { tone: 'ok', label: 'Completed' }, cancelled: { tone: 'neutral', label: 'Cancelled' } };
const RECOVERY: Record<Job['recovery']['state'], { tone: Tone; label: string }> = { unknown: { tone: 'neutral', label: 'Not known' }, restored: { tone: 'ok', label: 'Not below the mark any more' }, not_restored: { tone: 'warn', label: 'Still below the mark' } };
const fresh = (answer: ExplainedStatement[], above: ExplainedStatement[]) => { const rest = answer.filter((s) => s.kind !== 'observation' || !above.some((x) => x.id === s.id)); return rest.length ? rest : answer; };
const slug = (s: ExplainedStatement) => s.id.slice(0, s.id.lastIndexOf('~'));
const small = { margin: 0, font: '400 12.5px/1.55 var(--tp-font-sans)', color: 'var(--tp-color-text-muted)' } as const;
const h3 = { font: '600 14px/1.4 var(--tp-font-sans)', margin: '0 0 4px' } as const;
const wraps = { whiteSpace: 'normal', textAlign: 'left', maxWidth: '100%', height: 'auto', paddingBlock: 6 } as const;

/** Give it `key={siteId}`: what is said of one facility must not stand under another. */
export function OutputCheckCard({ client, siteId, toast, onOrdered }: { client: Client; siteId: string; toast: (m: string, tone?: 'ok' | 'warn') => void; onOrdered: () => void }) {
  const [st, setSt] = useState<{ c: Check | null; error: string }>({ c: null, error: '' }), [form, setForm] = useState(false), [busy, setBusy] = useState('');
  const load = useCallback(async () => { try { setSt({ c: await client.request<Check>('GET', `/v1/energy/sites/${siteId}/output-check`), error: '' }); } catch (e) { setSt({ c: null, error: (e as Error)?.message || 'Tropos Core could not be reached.' }); } }, [client, siteId]);
  useEffect(() => { void load(); }, [load]);
  const { c } = st, [recovery, ...rest] = [...(c?.questions ?? [])].reverse(), questions = rest.reverse();
  const share = async (j: Job) => { setBusy(j.findingId); try { await client.request('POST', `/v1/energy/findings/${j.findingId}/access`, { providerMayRead: !j.providerMayRead }); toast(j.providerMayRead ? 'The service company does not see the finding any more.' : 'The service company of this job can now see the finding.'); await load(); } catch (e) { toast((e as Error).message, 'warn'); } finally { setBusy(''); } };
  return (
    <div className="tp-root">
      <Card id="output-check" title={<span>Output check {c ? <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge> : null}</span>} subtitle="The last seven whole days that were read, compared with what this facility was expected to generate.">
        {st.error ? <ErrorState title="The output check could not be read" detail={st.error} onRetry={() => void load()} /> : !c ? <Skeleton height={140} /> : (
          <div className="tp-stack">
            {!c.current ? <p style={{ margin: 0 }}>No whole day of generation has been read yet, so nothing can be said about the output. That is not zero output.</p>
              : <Explanation statements={c.current.statements.filter((s) => s.kind === 'observation')} unknown={c.current.unknown} lead />}
            {c.current ? <Ask client={client} siteId={siteId} questions={c.status === 'normal' ? [] : questions.slice(1)} above={c.current.statements} label="Ask about this finding" /> : null}
            {c.canOrder && !form ? <div><Button variant="primary" onClick={() => setForm(true)}>Order a check on site</Button></div> : null}
            {c.canOrder && form ? <OrderForm client={client} siteId={siteId} lastDay={c.lastDay!} onCancel={() => setForm(false)} onDone={async (title) => { setForm(false); toast(`Work order "${title}" was created with this finding.`); await load(); onOrdered(); }} /> : null}
            {c.jobs.length ? <div><h3 style={h3}>Jobs ordered because of the output</h3>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>{c.jobs.map((j) => {
                const line = (k: string) => j.statements.find((s) => slug(s) === k)?.text, visits = j.statements.filter((s) => slug(s) === 'visit:record');
                return (
                  <li key={j.findingId} className="tp-explain" style={{ border: '1px solid var(--tp-color-line)', borderRadius: 8, padding: 12 }}>
                    <div><strong>{j.title}</strong><p style={small}>Ordered {fmtDate(j.orderedAt, { timeZone: c.timezone })}</p></div>
                    <dl className="tp-dl">
                      <dt>Finding</dt><dd>{line('value:output')}</dd>
                      {j.work ? <><dt>Work</dt><dd><Badge tone={(WORK[j.work.state] ?? WORK.ordered!).tone}>{(WORK[j.work.state] ?? WORK.ordered!).label}</Badge> {line('work:state')}</dd></> : null}
                      {visits.length ? <><dt>On site</dt><dd>{visits.map((v) => <p key={v.id}>{v.text}</p>)}</dd></> : null}
                      <dt>Output since</dt><dd><Badge tone={RECOVERY[j.recovery.state].tone}>{RECOVERY[j.recovery.state].label}</Badge> {line('recovery:output')}</dd>
                    </dl>
                    {recovery ? <Ask client={client} siteId={siteId} findingId={j.findingId} questions={[recovery]} above={[]} label={`Ask about "${j.title}"`} /> : null}
                    {j.canShare ? <div><p style={small}>{j.providerMayRead ? 'A service company that does this job sees the finding, while its access lasts. It sees no amounts of money.' : 'A service company that does this job does not see the finding.'}</p>
                      <Button size="sm" loading={busy === j.findingId} onClick={() => void share(j)}>{j.providerMayRead ? 'Hide it from the service company' : 'Show it to the service company'}</Button></div> : null}
                  </li>);
              })}</ul></div> : null}
            {c.current ? <p style={small}>{c.current.notice}</p> : null}
          </div>)}
      </Card>
    </div>
  );
}

/** `above`: what stands on this card already, with its qualification. It is not said again under a question about something else. */
function Ask({ client, siteId, findingId, questions, label, above }: { client: Client; siteId: string; findingId?: string; questions: string[]; label: string; above: ExplainedStatement[] }) {
  const [st, setSt] = useState<{ asked: string; busy: boolean; a: Answer | null; error: string } | null>(null);
  const ask = async (question: string) => {
    setSt({ asked: question, busy: true, a: null, error: '' });
    try { const a = await client.request<Answer>('POST', `/v1/energy/sites/${siteId}/output-check/ask`, { question, ...(findingId ? { findingId } : {}) }); setSt({ asked: question, busy: false, a, error: '' }); }
    catch (e) { setSt({ asked: question, busy: false, a: null, error: (e as Error)?.message || 'Tropos Core could not be reached.' }); }
  };
  return (
    <div role="group" aria-label={label}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{questions.map((q) => <Button key={q} size="sm" style={wraps} disabled={!!st?.busy} aria-pressed={st?.asked === q} onClick={() => void ask(q)}>{q}</Button>)}</div>
      <div aria-live="polite">
        {st?.busy ? <p style={{ ...small, marginTop: 8 }}>Looking for the answer…</p> : null}
        {st?.error ? <Notice tone="warn">{st.error}</Notice> : null}
        {st?.a ? <div style={{ marginTop: 10, padding: 12, background: 'var(--tp-color-card-muted)', borderRadius: 8 }}>
          <p style={{ margin: '0 0 8px' }}><strong>{st.a.question}</strong></p><Explanation level={4} lead statements={fresh(st.a.statements, above)} />
          <p style={{ ...small, marginTop: 10 }}>{st.a.by === 'model' ? 'An assistant chose which of Tropos’s statements answer this. It cannot write any of its own.' : 'All that Tropos can say about this. No assistant was involved.'}</p></div> : null}
      </div>
    </div>
  );
}

function OrderForm({ client, siteId, lastDay, onCancel, onDone }: { client: Client; siteId: string; lastDay: string; onCancel: () => void; onDone: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState('Low output: check on site'), [dueOn, setDueOn] = useState(''), [share, setShare] = useState(false), [st, setSt] = useState({ busy: false, error: '' }), first = useRef<HTMLFormElement>(null);
  useEffect(() => { first.current?.querySelector('input')?.focus(); }, []);
  const send = async () => {
    if (title.trim().length < 3) { setSt({ busy: false, error: 'Give the job a title of at least three characters.' }); return; }
    setSt({ busy: true, error: '' });
    try { await client.request('POST', '/v1/work-orders', { energySiteId: siteId, kind: 'corrective', title: title.trim(), ...(dueOn ? { dueOn } : {}), outputFinding: { lastDay, providerMayRead: share } }); await onDone(title.trim()); }
    catch (e) { setSt({ busy: false, error: (e as Error)?.message || 'Tropos Core could not be reached. Nothing was ordered.' }); }
  };
  return (
    <form ref={first} className="tp-stack" onSubmit={(e) => { e.preventDefault(); void send(); }} aria-label="Order a check on site">
      <Field label="Title of the work order">{(f) => <Input id={f.id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Due on (optional)">{(f) => <Input id={f.id} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>
      <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}><input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }} />
        <span>Show this finding to the service company that does the job<br /><span style={small}>Its technician then sees what was found and what to look at, but no amounts of money. Your own staff see it in any case. You can take this back.</span></span></label>
      {st.error ? <Notice tone="warn" role="alert">{st.error}</Notice> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button type="submit" variant="primary" loading={st.busy}>Create work order</Button><Button type="button" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}
