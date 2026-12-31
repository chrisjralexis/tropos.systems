// Tropos Energy — was the output of the last seven days low, who looks at it, and has it recovered? (ADR-0013, docs/119-shared-intelligence.md)
//
// Everything on this card was calculated and written by Tropos Core. The card keeps three things apart that are easily taken for one: what the readings
// show, what was done, and whether the output has recovered since. The assistant only chooses which statements answer a question; without it Core
// returns all of them. Ordering a job goes through the usual work order, by a person who may do that.
import { useCallback, useEffect, useRef, useState } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { Badge, Button, Card, ErrorState, Explanation, Field, Input, Notice, Select, Skeleton, fmtDate, type ExplainedStatement, type Tone } from '@tropos/ui-web';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Said = { statements: ExplainedStatement[]; unknown: string[]; notice: string };
type Job = Said & { findingId: string; workOrderId: string; title: string; orderedAt: string; sharedWith: { id: string; name: string; firstReadAt: string | null } | null; canShare: boolean; work: { state: string } | null; recovery: { state: 'unknown' | 'restored' | 'not_restored' | 'changed' } };
type Company = { id: string; name: string };
type Check = { status: 'below' | 'normal' | 'unknown'; lastDay: string | null; timezone: string; canOrder: boolean; wait: 'closed' | 'job_open' | 'after_work' | null; companies: Company[]; current: Said | null; jobs: Job[]; olderJobs: number; questions: string[] };
type Answer = { question: string; by: 'model' | 'tropos'; statements: ExplainedStatement[] };

const STATUS: Record<Check['status'], { tone: Tone; label: string }> = { below: { tone: 'warn', label: 'Below the mark' }, normal: { tone: 'ok', label: 'Not below the mark' }, unknown: { tone: 'neutral', label: 'Not known' } };
const WORK: Record<string, { tone: Tone; label: string }> = { ordered: { tone: 'info', label: 'Ordered' }, on_site: { tone: 'brand', label: 'On site' }, recorded: { tone: 'pending', label: 'Recorded, order open' }, completed: { tone: 'ok', label: 'Completed' }, cancelled: { tone: 'neutral', label: 'Cancelled' } };
const RECOVERY: Record<Job['recovery']['state'], { tone: Tone; label: string }> = { unknown: { tone: 'neutral', label: 'Not known' }, restored: { tone: 'ok', label: 'Not below the mark after the work' }, not_restored: { tone: 'warn', label: 'Below the mark after the work' }, changed: { tone: 'warn', label: 'Changed since' } };
const WAIT: Record<string, string> = { closed: 'The facility is closed, so no job is ordered for it.', job_open: 'A job for this finding is open already, below.', after_work: 'Some of these days are from before the last job was completed. A new job for the output can be ordered when seven whole days have been read since.' };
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
  const share = async (j: Job, company: Company | null) => { setBusy(j.findingId); try { await client.request('POST', `/v1/energy/findings/${j.findingId}/access`, { shareWith: company?.id ?? null }); toast(company ? `${company.name} can now see the finding when it has a visit for this job.` : `${j.sharedWith?.name ?? 'The service company'} cannot open the finding any more. A copy on a telephone stays until it is next online, 72 hours at most.`); await load(); } catch (e) { toast((e as Error).message, 'warn'); } finally { setBusy(''); } };
  return (
    <div className="tp-root">
      <Card id="output-check" title={<span>Output check {c ? <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge> : null}</span>} subtitle="The last seven whole days that were read, compared with what this facility was expected to generate.">
        {st.error ? <ErrorState title="The output check could not be read" detail={st.error} onRetry={() => void load()} /> : !c ? <Skeleton height={140} /> : (
          <div className="tp-stack">
            {c.current ? <Explanation statements={c.current.statements.filter((s) => s.kind === 'observation')} unknown={c.current.unknown} lead /> : <p style={{ margin: 0 }}>The output check is not available for this facility.</p>}
            {c.current ? <Ask client={client} siteId={siteId} questions={c.status === 'normal' ? [] : questions.slice(1)} above={c.current.statements} label="Ask about this finding" /> : null}
            {c.wait ? <p style={small}>{WAIT[c.wait]}</p> : null}
            {c.canOrder && !form ? <div><Button variant="primary" onClick={() => setForm(true)}>Order a check on site</Button></div> : null}
            {c.canOrder && form ? <OrderForm client={client} siteId={siteId} lastDay={c.lastDay!} companies={c.companies} onCancel={() => setForm(false)} onDone={async (title) => { setForm(false); toast(`Work order "${title}" was created with this finding.`); await load(); onOrdered(); }} /> : null}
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
                    {j.sharedWith ? <p style={small}>{j.sharedWith.name} may see this finding while it has an open visit for the job and its access lasts. It sees no amounts of money. {j.sharedWith.firstReadAt ? `First opened there on ${fmtDate(j.sharedWith.firstReadAt, { time: true, timeZone: c.timezone })}.` : 'Nobody there has opened it yet.'}</p>
                      : j.canShare ? <p style={small}>No service company sees this finding.{c.companies.length ? '' : ' None has access to this facility.'}</p> : null}
                    {j.canShare && j.sharedWith ? <div><Button size="sm" style={wraps} loading={busy === j.findingId} onClick={() => void share(j, null)}>Hide it from {j.sharedWith.name}</Button></div> : null}
                    {j.canShare && !j.sharedWith && c.companies.length ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{c.companies.map((x) => <Button key={x.id} size="sm" style={wraps} loading={busy === j.findingId} onClick={() => void share(j, x)}>Show it to {x.name}</Button>)}</div> : null}
                  </li>);
              })}</ul>{c.olderJobs ? <p style={small}>{c.olderJobs === 1 ? 'One older job is' : `${c.olderJobs} older jobs are`} among the work orders.</p> : null}</div> : null}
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

function OrderForm({ client, siteId, lastDay, companies, onCancel, onDone }: { client: Client; siteId: string; lastDay: string; companies: Company[]; onCancel: () => void; onDone: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState('Low output: check on site'), [dueOn, setDueOn] = useState(''), [share, setShare] = useState(''), [st, setSt] = useState({ busy: false, error: '' }), first = useRef<HTMLFormElement>(null), [once] = useState(() => oncePerForm('job'));
  useEffect(() => { first.current?.querySelector('input')?.focus(); }, []);
  const send = async () => {
    if (title.trim().length < 3) { setSt({ busy: false, error: 'Give the job a title of at least three characters.' }); return; }
    setSt({ busy: true, error: '' });
    try { await once.send({ energySiteId: siteId, kind: 'corrective', title: title.trim(), ...(dueOn ? { dueOn } : {}), outputFinding: { lastDay, shareWith: share || null } }, (body) => client.request('POST', '/v1/work-orders', body)); await onDone(title.trim()); }
    catch (e) { setSt({ busy: false, error: (e as Error)?.message || 'Tropos Core could not be reached. Nothing was ordered.' }); }
  };
  return (
    <form ref={first} className="tp-stack" onSubmit={(e) => { e.preventDefault(); void send(); }} aria-label="Order a check on site">
      <Field label="Title of the work order">{(f) => <Input id={f.id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Due on (optional)">{(f) => <Input id={f.id} type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>
      {companies.length ? <Field label="Show this finding to a service company (optional)" hint="Only the one you choose, and only while it has an open visit for this job. Its people then see what was found and what to look at, but no amounts of money. Your own staff see it in any case. You can take this back; a copy on a telephone stays until it is next online, 72 hours at most.">
        {(f) => <Select id={f.id} aria-describedby={f.describedBy} value={share} onChange={(e) => setShare(e.target.value)}><option value="">No company</option>{companies.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field> : null}
      {st.error ? <Notice tone="warn" role="alert">{st.error}</Notice> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button type="submit" variant="primary" loading={st.busy}>Create work order</Button><Button type="button" onClick={onCancel}>Cancel</Button></div>
    </form>
  );
}
