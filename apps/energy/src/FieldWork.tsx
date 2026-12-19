// C.9F.1 Field Manager inside Tropos Energy (ADR-0009 §6): service delegations, dispatch, the review queue and sync
// exceptions. Every list comes from the API, which limits it to the caller's organisations and delegated installations.
// Verification here is supervisor verification of recorded activity only — commissioning acceptance and report approval
// keep their existing Energy controls. Resolving a sync exception records a decision; it never applies the operation.
import { useCallback, useEffect, useState } from 'react';
import { DELEGATION_ACTIVITIES, FORM_TEMPLATES, diagnosticLine, type VisitDiagnostics } from '@tropos/shared';
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Notice, Select, Skeleton, TabPanel, Tabs, TextArea, fmtDate, type Tone } from '@tropos/ui-web';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Tenant = { id: string; name: string; role: string };
type Visit = { id: string; tenantId: string; energySiteId: string; siteName: string | null; workOrderId: string; workOrder: { title: string | null }; providerTenantId: string | null;
  delegationInForce: boolean | null; activity: string; title: string; state: string; assigneeUserId: string | null; scheduledStart: string | null; submittedAt: string | null; version: number;
  can: { work: boolean; dispatch: boolean; review: boolean } };
type Delegation = { id: string; providerTenantId: string; customerTenantId: string; energySiteIds: string[]; activities: string[]; reference: string | null; effectiveFrom: string; expiresAt: string;
  status: string; state: string; decisionNote: string | null; revokeReason: string | null };
type Exception = { opId: string; tenantId: string; userId: string; visitId: string | null; kind: string; result: string; reason: string | null; payload: unknown; receivedAt: string };
const words = (s: string) => s.replace(/_/g, ' ');
const STATE_TONE: Record<string, Tone> = { planned: 'neutral', assigned: 'info', accepted: 'info', in_progress: 'brand', paused: 'warn', submitted: 'pending', changes_requested: 'warn', verified: 'ok', closed: 'neutral', cancelled: 'neutral',
  proposed: 'pending', active: 'ok', scheduled: 'info', expired: 'neutral', declined: 'neutral', revoked: 'danger' };

async function api<T>(fetcher: Fetcher, method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const r = await fetcher(path, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message ?? `request failed (${r.status})`);
  return j as T;
}

export function FieldWorkspace({ fetcher, permissions, tenants, toast }: { fetcher: Fetcher; permissions: string[]; tenants: Tenant[]; toast: (m: string, tone?: string) => void }) {
  const can = (p: string) => permissions.includes(p);
  const tabs = [
    ...(can('field.dispatch') || can('workorders.write') ? [{ id: 'dispatch', label: 'Dispatch' }] : []),
    ...(can('field.review') ? [{ id: 'review', label: 'Review queue' }, { id: 'exceptions', label: 'Sync exceptions' }] : []),
    ...(can('delegations.manage') || can('delegations.approve') ? [{ id: 'delegations', label: 'Service delegations' }] : []),
  ];
  const [tab, setTab] = useState(tabs[0]?.id ?? '');
  if (!tabs.length) return <EmptyState title="No field work permissions">Field work needs a dispatcher, supervisor, service manager or delegation role.</EmptyState>;
  return (
    <div className="tp-root" style={{ display: 'grid', gap: 12 }}>
      <Tabs items={tabs} value={tab} onChange={setTab} label="Field work" />
      <TabPanel id={tab}>
        {tab === 'dispatch' ? <Dispatch fetcher={fetcher} tenants={tenants} toast={toast} /> : null}
        {tab === 'review' ? <Review fetcher={fetcher} toast={toast} /> : null}
        {tab === 'exceptions' ? <Exceptions fetcher={fetcher} toast={toast} /> : null}
        {tab === 'delegations' ? <Delegations fetcher={fetcher} tenants={tenants} toast={toast} /> : null}
      </TabPanel>
    </div>
  );
}

function useVisits(fetcher: Fetcher) {
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => { try { setErr(''); setRows((await api<{ data: Visit[] }>(fetcher, 'GET', '/v1/field/visits?scope=team')).data); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  return { rows, err, load };
}

function Dispatch({ fetcher, tenants, toast }: { fetcher: Fetcher; tenants: Tenant[]; toast: (m: string, tone?: string) => void }) {
  const { rows, err, load } = useVisits(fetcher);
  const providers = [...new Map(tenants.filter((t) => ['dispatcher', 'field_supervisor', 'service_manager'].includes(t.role)).map((t) => [t.id, t])).values()];
  const [f, setF] = useState({ workOrderId: '', activity: 'preventive_maintenance', providerTenantId: providers[0]?.id ?? '', assigneeUserId: '', formKey: '', scheduledStart: '' });
  const [busy, setBusy] = useState(false);
  const forms = FORM_TEMPLATES.filter((t) => (t.activities as readonly string[]).includes(f.activity));
  const create = async () => {
    setBusy(true);
    try {
      await api(fetcher, 'POST', '/v1/field/visits', { workOrderId: f.workOrderId.trim(), activity: f.activity, ...(f.providerTenantId ? { providerTenantId: f.providerTenantId } : {}),
        ...(f.assigneeUserId.trim() ? { assigneeUserId: f.assigneeUserId.trim() } : {}), ...(f.formKey ? { formKey: f.formKey } : {}), ...(f.scheduledStart ? { scheduledStart: new Date(f.scheduledStart).toISOString() } : {}) });
      toast('Visit created.'); setF({ ...f, workOrderId: '', assigneeUserId: '' }); await load();
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); } finally { setBusy(false); }
  };
  const act = async (v: Visit, action: string, extra: Record<string, unknown> = {}) => {
    try { await api(fetcher, 'POST', `/v1/field/visits/${v.id}/transition`, { action, baseVersion: v.version, ...extra }); toast(`Visit ${words(action)}${action.endsWith('e') ? 'd' : 'ed'}.`); await load(); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); }
  };
  return (
    <>
      <Card title="New visit" subtitle="A visit belongs to one work order. Ending a visit never closes the work order.">
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <Field label="Work order reference" required>{(i) => <Input id={i.id} value={f.workOrderId} onChange={(e) => setF({ ...f, workOrderId: e.target.value })} placeholder="wo_…" />}</Field>
          <Field label="Performed by" hint="Your own organisation's staff, or a provider under the customer's delegation">{(i) => (
            <Select id={i.id} value={f.providerTenantId} onChange={(e) => setF({ ...f, providerTenantId: e.target.value })}>
              <option value="">The work order's own organisation</option>
              {providers.map((t) => <option key={t.id} value={t.id}>{t.name} (provider)</option>)}
            </Select>)}</Field>
          <Field label="Activity">{(i) => <Select id={i.id} value={f.activity} onChange={(e) => setF({ ...f, activity: e.target.value, formKey: '' })}>{DELEGATION_ACTIVITIES.map((a) => <option key={a} value={a}>{words(a)}</option>)}</Select>}</Field>
          <Field label="Form (optional)" hint="Draft templates, not approved by REAP engineering">{(i) => <Select id={i.id} value={f.formKey} onChange={(e) => setF({ ...f, formKey: e.target.value })}><option value="">—</option>{forms.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}</Select>}</Field>
          <Field label="Assign to (user id, optional)">{(i) => <Input id={i.id} value={f.assigneeUserId} onChange={(e) => setF({ ...f, assigneeUserId: e.target.value })} placeholder="usr_…" />}</Field>
          <Field label="Scheduled start (optional)">{(i) => <Input id={i.id} type="datetime-local" value={f.scheduledStart} onChange={(e) => setF({ ...f, scheduledStart: e.target.value })} />}</Field>
        </div>
        <Button variant="primary" loading={busy} disabled={!f.workOrderId.trim()} onClick={() => void create()}>Create visit</Button>
      </Card>
      <Card title="Team visits">
        {err ? <ErrorState detail={err} onRetry={() => void load()} /> : rows == null ? <Skeleton height={80} /> : (
          <DataTable rows={rows} rowKey={(v) => v.id} caption="Visits of your organisations and delegated installations" empty="No visits yet."
            columns={[
              { id: 'title', header: 'Visit', cell: (v) => <><strong>{v.title}</strong><br /><span style={{ color: 'var(--tp-color-text-muted)' }}>{v.siteName ?? '—'} · {words(v.activity)}</span></> },
              { id: 'state', header: 'State', cell: (v) => <Badge tone={STATE_TONE[v.state] ?? 'neutral'}>{words(v.state)}</Badge> },
              { id: 'who', header: 'Assigned to', cell: (v) => v.assigneeUserId ?? '—' },
              { id: 'deleg', header: 'Delegation', cell: (v) => (v.providerTenantId == null ? 'Own staff' : v.delegationInForce ? 'In force' : <Badge tone="danger">Not in force</Badge>) },
              { id: 'when', header: 'Scheduled', cell: (v) => (v.scheduledStart ? fmtDate(v.scheduledStart, { time: true }) : '—') },
              { id: 'act', header: '', cell: (v) => (v.can.dispatch && ['planned', 'assigned', 'accepted', 'in_progress', 'paused', 'changes_requested'].includes(v.state)
                ? <CancelVisit onCancel={(note) => void act(v, 'cancel', { note })} /> : null) },
            ]} />
        )}
      </Card>
    </>
  );
}

function CancelVisit({ onCancel }: { onCancel: (note: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  if (!open) return <Button size="sm" onClick={() => setOpen(true)}>Cancel…</Button>;
  return <span style={{ display: 'inline-flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
    <Field label="Reason">{(i) => <Input id={i.id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
    <Button size="sm" variant="danger" disabled={note.trim().length < 5} onClick={() => onCancel(note)}>Cancel visit</Button>
  </span>;
}

function Review({ fetcher, toast }: { fetcher: Fetcher; toast: (m: string, tone?: string) => void }) {
  const { rows, err, load } = useVisits(fetcher);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ observations: { id: string; kind: string; text: string; documentId: string | null }[]; measurements: { id: string; parameter: string; value: number; unit: string; provenance: string; instrument: string | null; superseded: boolean }[];
    forms: { key: string; answers: Record<string, unknown> }[] } | null>(null);
  const [diag, setDiag] = useState<VisitDiagnostics | null>(null);
  const [note, setNote] = useState('');
  const queue = (rows ?? []).filter((v) => v.state === 'submitted');
  useEffect(() => {
    if (!open) { setDetail(null); setDiag(null); return; }
    api<typeof detail>(fetcher, 'GET', `/v1/field/visits/${open}`).then(setDetail).catch((e) => toast(String(e), 'warn'));
    api<VisitDiagnostics>(fetcher, 'GET', `/v1/field/visits/${open}/diagnostics`).then(setDiag).catch(() => setDiag(null));
  }, [open, fetcher, toast]);
  const decide = async (v: Visit, action: 'verify' | 'request_changes') => {
    try { await api(fetcher, 'POST', `/v1/field/visits/${v.id}/transition`, { action, baseVersion: v.version, note: note || undefined }); toast(action === 'verify' ? 'Visit verified.' : 'Changes requested.'); setOpen(null); setNote(''); await load(); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); }
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <Card title={`Submitted visits (${queue.length})`} subtitle="Verification checks the recorded activity. It is not commissioning acceptance, report approval or any professional sign-off.">
      {!queue.length ? <EmptyState title="Nothing to review">Visits appear here when the assigned person submits them.</EmptyState> : null}
      {queue.map((v) => (
        <div key={v.id} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span><strong>{v.title}</strong> · {v.siteName ?? '—'} · submitted {v.submittedAt ? fmtDate(v.submittedAt, { time: true }) : '—'}</span>
            <Button size="sm" onClick={() => setOpen(open === v.id ? null : v.id)}>{open === v.id ? 'Close' : 'Review'}</Button>
          </div>
          {open === v.id ? (detail ? (
            <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
              <div><strong>Observations</strong>{detail.observations.length ? <ul>{detail.observations.map((o) => <li key={o.id}>{words(o.kind)}: {o.text}{o.documentId ? ' (evidence attached)' : ''}</li>)}</ul> : <p>—</p>}</div>
              <div><strong>Measurements</strong>{detail.measurements.length ? <ul>{detail.measurements.map((m) => <li key={m.id}>{words(m.parameter)} {m.value} {m.unit} · {m.provenance}{m.instrument ? ` · ${m.instrument}` : ''}{m.superseded ? ' · superseded' : ''}</li>)}</ul> : <p>—</p>}</div>
              {diag?.sessions.length ? <DiagnosticsSummary d={diag} /> : null}
              {detail.forms.map((fr) => <div key={fr.key}><strong>{FORM_TEMPLATES.find((t) => t.key === fr.key)?.title ?? fr.key}</strong><ul>{Object.entries(fr.answers).map(([k, a]) => <li key={k}>{words(k)}: {typeof a === 'string' ? words(a) : String(a)}</li>)}</ul></div>)}
              <Field label="Note (required to request changes)">{(i) => <TextArea id={i.id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {v.can.review ? <Button variant="primary" onClick={() => void decide(v, 'verify')}>Verify recorded activity</Button> : <Notice tone="info">You cannot verify a visit you carried out.</Notice>}
                {v.can.review ? <Button disabled={note.trim().length < 5} onClick={() => void decide(v, 'request_changes')}>Request changes</Button> : null}
              </div>
            </div>
          ) : <Skeleton height={60} />) : null}
        </div>
      ))}
    </Card>
  );
}

/** C.9EF: the visit's Edge diagnostic sessions, as recorded (read-only telemetry; descriptive, no judgement). */
function DiagnosticsSummary({ d }: { d: VisitDiagnostics }) {
  return (
    <div>
      <strong>Edge diagnostics</strong>
      {d.sessions.map((s) => (
        <div key={s.id} style={{ marginTop: 4 }}>
          <div style={{ fontSize: 13 }}>{s.gateway.name ?? s.gateway.id} · {fmtDate(s.window.from, { time: true })} → {s.open ? 'running' : fmtDate(s.window.to, { time: true })}
            {s.intervention ? <> · intervention {fmtDate(s.intervention.at, { time: true })}: {s.intervention.note}</> : <> · no intervention marked</>}</div>
          <ul>{s.parameters.filter((p) => p.whole.readings > 0).map((p) => { const l = diagnosticLine(p); const dev = s.devices.find((x) => x.id === p.deviceId)?.label ?? p.deviceId; return (
            <li key={`${p.deviceId}:${p.parameter}`}>{dev} · {words(p.parameter)}: {l.value}{l.comparison ? <> · before → after {l.comparison}</> : null} ({p.whole.good}/{p.whole.readings} good){p.prePost?.note ? ` · ${p.prePost.note}` : ''}</li>); })}</ul>
          {s.dataLoss.length ? <Notice tone="warn">The gateway reported readings lost from its queue during this window.</Notice> : null}
        </div>))}
      <p style={{ fontSize: 12.5, color: 'var(--tp-color-text-muted)', margin: 0 }}>{d.basis}</p>
    </div>
  );
}

function Exceptions({ fetcher, toast }: { fetcher: Fetcher; toast: (m: string, tone?: string) => void }) {
  const [rows, setRows] = useState<Exception[] | null>(null);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = useCallback(async () => { try { setErr(''); setRows((await api<{ data: Exception[] }>(fetcher, 'GET', '/v1/field/sync/exceptions')).data); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  const resolve = async (x: Exception, resolution: 'discarded' | 'reentered') => {
    try { await api(fetcher, 'POST', `/v1/field/sync/exceptions/${x.opId}/resolve`, { resolution, note: notes[x.opId] ?? '' }); toast('Decision recorded. Nothing was applied automatically.'); await load(); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); }
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <Card title={`Open sync exceptions (${rows.length})`} subtitle="Offline work that was not applied: conflicts (the record changed meanwhile) and quarantine (authority lost). Record what was done; re-enter anything still valid through the normal route.">
      {!rows.length ? <EmptyState title="No open exceptions" /> : null}
      {rows.map((x) => (
        <div key={x.opId} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0', display: 'grid', gap: 6 }}>
          <span><Badge tone={x.result === 'quarantined' ? 'danger' : 'warn'}>{x.result}</Badge> {words(x.kind)} · visit {x.visitId ?? '—'} · from {x.userId} · {fmtDate(x.receivedAt, { time: true })}</span>
          <span style={{ color: 'var(--tp-color-text-muted)' }}>{x.reason ?? '—'}</span>
          <details><summary>What was sent</summary><pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{JSON.stringify(x.payload, null, 2)}</pre></details>
          <Field label="Decision note (at least 5 characters)">{(i) => <Input id={i.id} value={notes[x.opId] ?? ''} onChange={(e) => setNotes({ ...notes, [x.opId]: e.target.value })} />}</Field>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button disabled={(notes[x.opId] ?? '').trim().length < 5} onClick={() => void resolve(x, 'discarded')}>Discarded</Button>
            <Button disabled={(notes[x.opId] ?? '').trim().length < 5} onClick={() => void resolve(x, 'reentered')}>Re-entered by hand</Button>
          </div>
        </div>
      ))}
    </Card>
  );
}

function Delegations({ fetcher, tenants, toast }: { fetcher: Fetcher; tenants: Tenant[]; toast: (m: string, tone?: string) => void }) {
  const [rows, setRows] = useState<Delegation[] | null>(null);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const names = new Map(tenants.map((t) => [t.id, t.name]));
  const approver = new Set(tenants.filter((t) => ['org_admin', 'energy_owner', 'energy_manager'].includes(t.role)).map((t) => t.id));
  const manager = new Set(tenants.filter((t) => ['org_admin', 'service_manager'].includes(t.role)).map((t) => t.id));
  const member = new Set(tenants.map((t) => t.id));
  const load = useCallback(async () => { try { setErr(''); setRows((await api<{ data: Delegation[] }>(fetcher, 'GET', '/v1/service-delegations')).data); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  const post = async (d: Delegation, path: string, body: unknown, done: string) => {
    try { await api(fetcher, 'POST', `/v1/service-delegations/${d.id}/${path}`, body); toast(done); await load(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'warn'); }
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <Card title="Service delegations" subtitle="A provider works on a customer's installations only for the activities and period the customer approved. A delegation grants no membership of the customer's organisation.">
      {!rows.length ? <EmptyState title="No delegations" /> : null}
      {rows.map((d) => {
        const canDecide = approver.has(d.customerTenantId) && !member.has(d.providerTenantId) && d.status === 'proposed';
        const canRevoke = (approver.has(d.customerTenantId) || manager.has(d.providerTenantId)) && (d.status === 'proposed' || d.status === 'active');
        const note = notes[d.id] ?? '';
        return (
          <div key={d.id} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0', display: 'grid', gap: 6 }}>
            <span><Badge tone={STATE_TONE[d.state] ?? 'neutral'}>{words(d.state)}</Badge> <strong>{names.get(d.providerTenantId) ?? d.providerTenantId}</strong> for <strong>{names.get(d.customerTenantId) ?? d.customerTenantId}</strong>{d.reference ? ` · ${d.reference}` : ''}</span>
            <span style={{ color: 'var(--tp-color-text-muted)' }}>{d.energySiteIds.length} installation{d.energySiteIds.length === 1 ? '' : 's'} · {d.activities.map(words).join(', ')} · {fmtDate(d.effectiveFrom)} to {fmtDate(d.expiresAt)}</span>
            {approver.has(d.customerTenantId) && member.has(d.providerTenantId) && d.status === 'proposed' ? <Notice tone="info">You belong to the provider as well, so someone else in the customer's organisation decides.</Notice> : null}
            {canDecide || canRevoke ? <Field label={canDecide ? 'Note (optional for approval)' : 'Reason (required to revoke)'}>{(i) => <Input id={i.id} value={note} onChange={(e) => setNotes({ ...notes, [d.id]: e.target.value })} />}</Field> : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canDecide ? <Button variant="primary" onClick={() => void post(d, 'decision', { decision: 'approve', note: note || undefined }, 'Delegation approved.')}>Approve</Button> : null}
              {canDecide ? <Button onClick={() => void post(d, 'decision', { decision: 'decline', note: note || undefined }, 'Delegation declined.')}>Decline</Button> : null}
              {canRevoke ? <Button variant="danger" disabled={note.trim().length < 5} onClick={() => void post(d, 'revoke', { reason: note }, 'Delegation revoked; access ended now.')}>Revoke</Button> : null}
            </div>
          </div>
        );
      })}
    </Card>
  );
}
