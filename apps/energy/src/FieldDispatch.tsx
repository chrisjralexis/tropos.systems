// C.10.1 Dispatch: a visit is made by choosing a job, an activity and a person by name. The API decides which jobs and
// people a dispatcher may choose (own organisation, or a customer's delegation in force); nothing here widens that.
import { useCallback, useEffect, useState } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { DEFAULT_TIMEZONE, FORM_TEMPLATES } from '@tropos/shared';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Notice, replaceAddress, Select, Skeleton, TextArea, fmtDate } from '@tropos/ui-web';
import { api, failure, failureOfForm, personOf, STATE_TONE, Words, words, type Fetcher, type People, type Toast, type Visit } from './fieldApi';

type Job = { workOrderId: string; title: string; kind: string; dueOn: string | null; siteName: string; organisation: string; provider: { tenantId: string; name: string } | null; activities: string[]; openVisits: number };
type Later = { id: string; provider: string; organisation: string; siteNames: string[]; activities: string[]; effectiveFrom: string };
type Person = { userId: string; name: string; role: string };
const keyOf = (j: Job) => `${j.workOrderId}|${j.provider?.tenantId ?? ''}`;
const FINISHED = ['verified', 'closed', 'cancelled'];
const MORE_VISITS = 'Every open visit is listed. Of the finished ones, only the latest are.';

export function useVisits(fetcher: Fetcher) {
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [people, setPeople] = useState<People>({});
  const [truncated, setTruncated] = useState(false);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setErr(''); const r = await api<{ data: Visit[]; people: People; truncated: boolean }>(fetcher, 'GET', '/v1/field/visits?scope=team'); setRows(r.data); setPeople(r.people ?? {}); setTruncated(r.truncated); } catch (e) { setErr(failure(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  return { rows, people, truncated, err, load };
}

const EMPTY = { activity: '', assigneeUserId: '', formKey: '', scheduledStart: '', instructions: '' };
function NewVisit({ fetcher, toast, onCreated }: { fetcher: Fetcher; toast: Toast; onCreated: () => Promise<void> }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [later, setLater] = useState<Later[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [err, setErr] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [f, setF] = useState(EMPTY);
  const [once] = useState(() => oncePerForm('visit'));
  const [busy, setBusy] = useState(false);
  const choose = useCallback((j: Job | null) => { setJob(j); setF({ ...EMPTY, activity: j?.activities[0] ?? '' }); }, []);
  const load = useCallback(async () => {
    try {
      setErr(''); const r = await api<{ data: Job[]; truncated: boolean; startsLater: Later[] }>(fetcher, 'GET', '/v1/field/dispatch/work-orders'); setJobs(r.data); setLater(r.startsLater); setTruncated(r.truncated);
      // Opened from a work order in a facility's Maintenance section.
      const wanted = new URLSearchParams(location.hash.split('?')[1] ?? '').get('job');
      const hit = r.data.filter((j) => j.workOrderId === wanted);
      if (hit.length) choose(hit[0]!); else if (wanted) toast(r.startsLater.length ? 'That job is not open to you now. It is finished, or the customer\'s approval has not started yet: see the note below.' : 'That job is finished, or you cannot send a visit there.', 'warn');
    } catch (e) { setErr(failure(e)); }
  }, [fetcher, choose, toast]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let current = true; setPeople(null);
    if (job) api<{ data: Person[] }>(fetcher, 'GET', `/v1/field/dispatch/people?${new URLSearchParams({ workOrderId: job.workOrderId, ...(job.provider ? { providerTenantId: job.provider.tenantId } : {}) })}`)
      .then((r) => { if (current) setPeople(r.data); }).catch((e) => { if (current) { setPeople([]); toast(failure(e), 'warn'); } });
    return () => { current = false; };
  }, [job, fetcher, toast]);
  const create = async () => {
    if (!job) return;
    setBusy(true);
    try {
      await once.send({ workOrderId: job.workOrderId, activity: f.activity, ...(job.provider ? { providerTenantId: job.provider.tenantId } : {}),
        ...(f.assigneeUserId ? { assigneeUserId: f.assigneeUserId } : {}), ...(f.formKey ? { formKey: f.formKey } : {}), ...(f.instructions.trim() ? { instructions: f.instructions.trim() } : {}), ...(f.scheduledStart ? { scheduledStart: new Date(f.scheduledStart).toISOString() } : {}) },
        (body) => api(fetcher, 'POST', '/v1/field/visits', body));
      toast(f.assigneeUserId ? 'Visit created. It is on the technician\'s list now.' : 'Visit created. Choose who goes when you know.');
      choose(null); if (location.hash.includes('?')) replaceAddress('#/field'); await load(); await onCreated();
    } catch (e) { toast(failureOfForm(e), 'warn'); } finally { setBusy(false); }
  };
  const groups = [...new Map((jobs ?? []).map((j) => [`${j.siteName}|${j.provider?.tenantId ?? ''}`, j])).values()];
  const forms = FORM_TEMPLATES.filter((t) => (t.activities as readonly string[]).includes(f.activity));
  return (
    <Card title="Plan a visit" subtitle="A visit belongs to one job (work order). Finishing a visit does not close the job.">
      {later.length ? <Notice tone="info">{later.map((d) => <div key={d.id}>{d.organisation} has approved {d.provider} for {d.siteNames.join(', ')} from <strong>{fmtDate(d.effectiveFrom, { timeZone: DEFAULT_TIMEZONE })}</strong>. Visits can be planned from that day.</div>)}</Notice> : null}
      {err ? <ErrorState detail={err} onRetry={() => void load()} /> : jobs == null ? <Skeleton height={60} /> : !jobs.length ? (
        <EmptyState title="No open jobs to plan">Raise a work order in the facility's Maintenance section first. For a customer's facility, the customer must also have approved a service delegation.</EmptyState>
      ) : (
        <div className="tp-stack" style={{ gap: 12 }}>
          {truncated ? <Notice tone="info">Only the 500 jobs with the earliest due dates are listed.</Notice> : null}
          <div style={{ display: 'grid', gap: '12px 8px', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
            <Field label="Job" required>{(i) => (
              <Select id={i.id} value={job ? keyOf(job) : ''} onChange={(e) => choose(jobs.find((j) => keyOf(j) === e.target.value) ?? null)}>
                <option value="">Choose a job…</option>
                {groups.map((g) => (
                  <optgroup key={keyOf(g)} label={`${g.siteName} · ${g.organisation}${g.provider ? ` · by ${g.provider.name}` : ''}`}>
                    {jobs.filter((j) => j.siteName === g.siteName && j.provider?.tenantId === g.provider?.tenantId).map((j) => <option key={keyOf(j)} value={keyOf(j)}>{j.title}{j.dueOn ? ` · due ${fmtDate(j.dueOn)}` : ''}{j.openVisits ? ` · ${j.openVisits} visit${j.openVisits === 1 ? '' : 's'} planned already` : ''}</option>)}
                  </optgroup>
                ))}
              </Select>)}</Field>
            <Field label="What will be done">{(i) => <Select id={i.id} value={f.activity} disabled={!job} onChange={(e) => setF({ ...f, activity: e.target.value, formKey: '' })}>{job ? null : <option value="">Choose a job first</option>}{(job?.activities ?? []).map((a) => <option key={a} value={a}>{Words(a)}</option>)}</Select>}</Field>
            <Field label="Who goes" hint={job && people && !people.length ? 'Nobody in the organisation doing this work has a field role yet. An administrator can add one.' : undefined}>{(i) => (
              <Select id={i.id} value={f.assigneeUserId} disabled={!job || people == null} onChange={(e) => setF({ ...f, assigneeUserId: e.target.value })}>
                <option value="">Decide later</option>
                {(people ?? []).map((x) => <option key={x.userId} value={x.userId}>{x.name} · {words(x.role)}</option>)}
              </Select>)}</Field>
            <Field label="When (optional)" hint="On the clock of this computer">{(i) => <Input id={i.id} type="datetime-local" value={f.scheduledStart} disabled={!job} onChange={(e) => setF({ ...f, scheduledStart: e.target.value })} />}</Field>
            <Field label="Form to fill in (optional)" hint="Draft forms, not yet approved by REAP engineering">{(i) => <Select id={i.id} value={f.formKey} disabled={!job || !forms.length} onChange={(e) => setF({ ...f, formKey: e.target.value })}><option value="">{job && !forms.length ? 'No form for this activity' : 'No form'}</option>{forms.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}</Select>}</Field>
          </div>
          <Field label="Instructions (optional)" hint="The technician sees this on the phone, also without a connection. The customer can read it too.">{(i) => <TextArea id={i.id} rows={2} maxLength={4000} value={f.instructions} disabled={!job} onChange={(e) => setF({ ...f, instructions: e.target.value })} />}</Field>
          <div><Button variant="primary" loading={busy} disabled={!job} onClick={() => void create()}>Create visit</Button></div>
        </div>
      )}
    </Card>
  );
}

/** What happens next, for someone who does not know the visit states. */
function nextStep(v: Visit, who: string | null): string {
  switch (v.state) {
    case 'planned': return 'Choose who goes';
    case 'assigned': return `Waiting for ${who ?? 'the technician'} to accept`;
    case 'accepted': return 'Accepted; not started';
    case 'in_progress': return 'Work under way';
    case 'paused': return 'Paused by the technician';
    case 'submitted': return 'Finished; waiting for review';
    case 'changes_requested': return `Sent back to ${who ?? 'the technician'}`;
    case 'verified': return v.workOrder.state === 'done' ? 'Checked, and the job is closed' : 'Checked. The job itself is still open';
    default: return '—';
  }
}

export function Dispatch({ fetcher, toast }: { fetcher: Fetcher; toast: Toast }) {
  const { rows, people, truncated, err, load } = useVisits(fetcher);
  const [all, setAll] = useState(false);
  const act = async (v: Visit, action: string, extra: Record<string, unknown>, done: string) => {
    try { await api(fetcher, 'POST', `/v1/field/visits/${v.id}/transition`, { action, baseVersion: v.version, ...extra }); toast(done); }
    catch (e) { toast(failure(e), 'warn'); }
    await load();
  };
  const shown = (rows ?? []).filter((v) => all || !FINISHED.includes(v.state) || (v.state === 'verified' && v.workOrder.state !== 'done'));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
      <NewVisit fetcher={fetcher} toast={toast} onCreated={load} />
      <Card title="Visits" subtitle="Visits of your organisation and of customers who have approved you.">
        {err ? <ErrorState detail={err} onRetry={() => void load()} /> : rows == null ? <Skeleton height={80} /> : (
          <>
            <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', minHeight: 32 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show finished and cancelled visits</label>
            {truncated && all ? <Notice tone="info">{MORE_VISITS}</Notice> : null}
            <DataTable rows={shown} rowKey={(v) => v.id} caption="Visits" empty={rows.length ? 'No open visits.' : 'No visits yet.'}
              columns={[
                { id: 'title', header: 'Visit', cell: (v) => <><strong>{v.title}</strong><br /><span style={{ color: 'var(--tp-color-text-muted)' }}>{v.siteName ?? '—'} · {words(v.activity)}</span></> },
                { id: 'state', header: 'Status', cell: (v) => <><Badge tone={STATE_TONE[v.state] ?? 'neutral'}>{words(v.state)}</Badge><div style={{ fontSize: 12, marginTop: 2 }}>{nextStep(v, personOf(v, people))}</div>
                  {v.state === 'verified' && v.workOrder.state !== 'done' ? <a style={{ fontSize: 12 }} href={`#/site/${v.energySiteId}/maintenance`}>Open the job</a> : null}</> },
                { id: 'who', header: 'Who goes', cell: (v) => personOf(v, people) ?? '—' },
                { id: 'deleg', header: 'Working for', cell: (v) => (v.providerTenantId == null ? 'Own staff' : v.delegationInForce ? <>{v.organisation ?? '—'}<div style={{ fontSize: 12 }}>by {v.provider ?? '—'}</div></> : <Badge tone="danger">Customer's approval not in force</Badge>) },
                { id: 'when', header: 'When', cell: (v) => (v.scheduledStart ? fmtDate(v.scheduledStart, { time: true }) : '—') },
                { id: 'act', header: 'Actions', cell: (v) => (
                  <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                    {v.can.dispatch && ['planned', 'assigned', 'accepted'].includes(v.state) ? <Assign visit={v} fetcher={fetcher} onAssign={(id, name) => act(v, 'assign', { assigneeUserId: id }, `${name} has the visit now.`)} /> : null}
                    {v.can.cancel && ['planned', 'assigned', 'accepted', 'in_progress', 'paused', 'changes_requested'].includes(v.state) ? <CancelVisit onCancel={(note) => void act(v, 'cancel', { note }, 'Visit cancelled.')} /> : null}
                  </span>) },
              ]} />
          </>
        )}
      </Card>
    </div>
  );
}

function Assign({ visit, fetcher, onAssign }: { visit: Visit; fetcher: Fetcher; onAssign: (userId: string, name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [err, setErr] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => { if (open) api<{ data: Person[] }>(fetcher, 'GET', `/v1/field/dispatch/people?visitId=${visit.id}`).then((r) => setPeople(r.data.filter((x) => x.userId !== visit.assigneeUserId))).catch((e) => setErr(failure(e))); }, [open, fetcher, visit.id, visit.assigneeUserId]);
  if (!open) return <Button size="sm" onClick={() => setOpen(true)}>{visit.assigneeUserId ? 'Change person…' : 'Choose person…'}</Button>;
  if (err) return <Notice tone="warn" role="alert">{err}</Notice>;
  return <span style={{ display: 'inline-flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
    <Field label="Who goes" hint={visit.assigneeUserId ? 'The visit leaves the current person\'s list. What that person has not sent yet goes to a supervisor.' : undefined}>{(i) => (
      <Select id={i.id} value={to} disabled={people == null} onChange={(e) => setTo(e.target.value)}><option value="">{people && !people.length ? 'Nobody else available' : 'Choose…'}</option>{(people ?? []).map((x) => <option key={x.userId} value={x.userId}>{x.name}</option>)}</Select>)}</Field>
    <Button size="sm" variant="primary" disabled={!to} onClick={() => { setOpen(false); void onAssign(to, people!.find((x) => x.userId === to)!.name); }}>Assign</Button>
    <Button size="sm" onClick={() => setOpen(false)}>Keep as is</Button>
  </span>;
}

function CancelVisit({ onCancel }: { onCancel: (note: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  if (!open) return <Button size="sm" onClick={() => setOpen(true)}>Cancel…</Button>;
  return <span style={{ display: 'inline-flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
    <Field label="Reason" hint="At least 5 characters">{(i) => <Input id={i.id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
    <Button size="sm" variant="danger" disabled={note.trim().length < 5} onClick={() => onCancel(note)}>Cancel visit</Button>
    <Button size="sm" onClick={() => setOpen(false)}>Keep visit</Button>
  </span>;
}

/** The visits of one facility, where its jobs are: the office sees progress, and the customer sees who came and what for. */
export function SiteVisits({ fetcher, siteId }: { fetcher: Fetcher; siteId: string }) {
  const [r, setR] = useState<{ data: Visit[]; people: People; truncated: boolean } | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setErr(''); setR(await api<{ data: Visit[]; people: People; truncated: boolean }>(fetcher, 'GET', `/v1/field/visits?scope=team&energySiteId=${siteId}`)); } catch (e) { setErr(failure(e)); } }, [fetcher, siteId]);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="tp-root"><Card title="Visits by technicians" subtitle="Checked means that a supervisor checked the recorded work. It is not a commissioning acceptance or an engineering approval.">
      {err ? <ErrorState detail={err} onRetry={() => void load()} /> : !r ? <Skeleton height={60} /> : (<>
        {r.truncated ? <Notice tone="info">{MORE_VISITS}</Notice> : null}
        <DataTable rows={r.data} rowKey={(v) => v.id} caption="Visits by technicians to this facility" empty="No visits have been planned here."
          columns={[
            { id: 'title', header: 'Visit', cell: (v) => <><strong>{v.title}</strong><br /><span style={{ color: 'var(--tp-color-text-muted)' }}>{Words(v.activity)}{v.workOrder.title && v.workOrder.title !== v.title ? ` · for: ${v.workOrder.title}` : ''}</span></> },
            { id: 'state', header: 'Status', cell: (v) => <Badge tone={STATE_TONE[v.state] ?? 'neutral'}>{v.state === 'verified' ? 'checked' : words(v.state)}</Badge> },
            { id: 'when', header: 'When', cell: (v) => (v.submittedAt ? `submitted ${fmtDate(v.submittedAt, { time: true })}` : v.scheduledStart ? `planned ${fmtDate(v.scheduledStart, { time: true })}` : '—') },
            { id: 'who', header: 'Who', cell: (v) => personOf(v, r.people) ?? '—' },
          ]} />
      </>)}
    </Card></div>
  );
}
