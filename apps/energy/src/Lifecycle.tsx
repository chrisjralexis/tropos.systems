// C.10.6: equipment that took the place of other equipment (B39), and the end of a facility (B25). Every rule is Tropos Core's; this
// page shows what is still open, who may do what, and what was decided. Nothing here deletes anything.
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, ConfirmDialog, DataTable, ErrorState, Field, Input, Notice, Select, Skeleton, TextArea, type Tone } from '@tropos/ui-web';
import { responseText } from './load';
import { ChecklistFields, DocumentsMissing, when, type Doc, type Evidence, type Item } from './Commissioning';
import { reason } from './unanswered';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Rec = { id: string; status: 'draft' | 'submitted' | 'accepted' | 'rejected'; items: Item[]; preparedBy: string; preparedAt: string | null; submittedAt: string | null; decidedAt: string | null; decisionNote: string | null; acceptedOn: string | null };
type Replacement = { deviceId: string; kind: string; device: string; serial: string; replaced: string; replacedSerial: string; replacedOn: string | null; records: Rec[] };
type Request = { id: string; kind: 'close' | 'reopen'; closedOn: string; reason: string; evidenceDocumentId: string | null; status: 'requested' | 'applied' | 'rejected' | 'withdrawn'; requestedBy: string; requestedAt: string | null; decidedAt: string | null; decisionNote: string | null };
type Data = { state: 'planned' | 'operating' | 'closed'; closedOn: string | null; commissionedOn: string | null; today: string; lastReadingOn: string | null; openWork: { key: string; label: string; count: number }[]; requests: Request[];
  replacements: Replacement[]; evidence: Record<string, Omit<Evidence, 'eligibleForSubmission'>>; template: { key: string; label: string }[]; standardReference: string; canPrepare: boolean; canAsk: boolean; canDecide: boolean; userId: string };

const words = (x: string) => x.replace(/_/g, ' ');
const REC: Record<Rec['status'] | 'none', { tone: Tone; label: string }> = { none: { tone: 'warn', label: 'Not accepted yet' }, draft: { tone: 'info', label: 'Being prepared' }, submitted: { tone: 'pending', label: 'Awaiting acceptance' }, accepted: { tone: 'ok', label: 'Accepted' }, rejected: { tone: 'danger', label: 'Rejected' } };
const REQ: Record<Request['status'], { tone: Tone; label: string }> = { requested: { tone: 'pending', label: 'Awaiting a decision' }, applied: { tone: 'ok', label: 'Agreed' }, rejected: { tone: 'danger', label: 'Rejected' }, withdrawn: { tone: 'neutral', label: 'Withdrawn' } };
const NAMES = 'the owner’s representative, the energy manager or the organisation administrator';

export function LifecycleCards({ siteId, fetcher, toast, onChanged }: { siteId: string; fetcher: Fetcher; toast: (m: string, t?: 'warn') => void; onChanged: () => void }) {
  const [d, setD] = useState<Data | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]), [docsMissing, setDocsMissing] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const loadDocs = useCallback(async () => {
    const x = await fetcher(`/v1/documents?ownerType=energy_site&ownerId=${encodeURIComponent(siteId)}`).catch(() => null);
    setDocsMissing(!x?.ok); if (x?.ok) setDocs(((await x.json()) as { data: Doc[] }).data);
  }, [fetcher, siteId]);
  const load = useCallback(async () => {
    try {
      const [r] = await Promise.all([fetcher(`/v1/energy/sites/${siteId}/lifecycle`), loadDocs()]);
      if (!r.ok) { setErr(await responseText(r)); return; }
      setErr(''); setD(await r.json() as Data);
    } catch { setErr('Tropos Core could not be reached. Check the connection, then try again.'); }
  }, [fetcher, siteId, loadDocs]);
  useEffect(() => { setD(null); void load(); }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  const post = async (path: string, body: unknown, ok: string, changes = false) => {
    setBusy(true);
    try {
      const r = await fetcher(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) { toast(await responseText(r), 'warn'); return false; }
      const j = await r.json().catch(() => ({})) as { note?: string };
      toast(j.note ?? ok); await load(); if (changes) onChanged(); return true;
    } catch (e) { toast(reason(e), 'warn'); return false; } finally { setBusy(false); }
  };
  if (err) return <div className="tp-root"><Card title="Lifecycle"><ErrorState detail={err} onRetry={() => { setErr(''); void load(); }} /></Card></div>;
  if (!d) return <div className="tp-root"><Card title="Lifecycle"><Skeleton height={60} /></Card></div>;
  return (
    <div className="tp-root tp-stack">
      {docsMissing ? <DocumentsMissing retry={loadDocs} /> : null}
      {d.replacements.length ? (
        <Card title="Replaced equipment" subtitle="Equipment that took the place of other equipment is checked and accepted on its own. The commissioning of the facility and its date stay as they are.">
          <div className="tp-stack">
            {d.replacements.map((x) => <ReplacementRow key={x.deviceId} x={x} d={d} docs={docs} docsMissing={docsMissing} busy={busy} post={post} siteClosed={d.state === 'closed'} />)}
            <p style={{ margin: 0, fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{d.standardReference} Which items apply to the replaced equipment is the engineer’s decision; the others are marked “not applicable”.</p>
          </div>
        </Card>
      ) : null}
      <ClosingCard key={d.state + (d.requests[0]?.id ?? '') + (d.requests[0]?.status ?? '')} d={d} docs={docs} siteId={siteId} busy={busy} post={post} />
    </div>
  );
}

type Post = (path: string, body: unknown, ok: string, changes?: boolean) => Promise<boolean>;

function ReplacementRow({ x, d, docs, docsMissing, busy, post, siteClosed }: { x: Replacement; d: Data; docs: Doc[]; docsMissing: boolean; busy: boolean; post: Post; siteClosed: boolean }) {
  const current = x.records.find((r) => r.status !== 'rejected') ?? x.records[0], state = current?.status ?? 'none';
  const draft = current?.status === 'draft' ? current : null, mine = !draft || draft.preparedBy === d.userId;
  const [open, setOpen] = useState(false);
  const [edits, setEdits] = useState<Record<string, Partial<Item>>>({});
  const [decision, setDecision] = useState({ date: '', note: '' });
  const [sure, setSure] = useState(false);
  const base: Item[] = current && state !== 'rejected' ? current.items : d.template.map((t) => ({ ...t, result: 'not_tested', note: null, evidenceDocumentId: null }));
  const items = base.map((i) => ({ ...i, ...edits[i.key] }) as Item), left = items.filter((i) => i.result === 'not_tested').length, failed = items.filter((i) => i.result === 'fail').length, dirty = Object.keys(edits).length;
  const editable = d.canPrepare && mine && !siteClosed && (state === 'none' || state === 'draft' || state === 'rejected');
  const decides = state === 'submitted' && d.canDecide && current!.preparedBy !== d.userId;
  const save = () => post(`/v1/energy/devices/${x.deviceId}/recommissioning`, { items: Object.keys(edits).map((key) => { const i = items.find((k) => k.key === key)!; return { key, result: i.result, ...(i.note?.trim() ? { note: i.note.trim() } : {}), ...(i.evidenceDocumentId ? { evidenceDocumentId: i.evidenceDocumentId } : {}) }; }) }, 'Checklist saved as a draft.').then((ok) => { if (ok) setEdits({}); });
  return (
    <section aria-label={`Replacement: ${x.device}`} style={{ borderTop: '1px solid var(--tp-color-line)', paddingTop: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ minWidth: 0 }}><strong>{x.device}</strong> <span className="tp-mono" style={{ fontSize: 12 }}>{x.serial}</span>
          <div style={{ fontSize: 13, color: 'var(--tp-color-text-secondary)' }}>{words(x.kind)} · replaced {x.replaced} ({x.replacedSerial}) on {when(x.replacedOn)}{current?.acceptedOn ? ` · accepted ${when(current.acceptedOn)}` : ''}</div></div>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Badge tone={REC[state].tone}>{REC[state].label}</Badge>
          <Button size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : decides ? 'Review' : editable ? (state === 'draft' ? 'Continue' : 'Prepare acceptance') : 'Show'}</Button></span>
      </div>
      {state === 'rejected' ? <Notice tone="warn" title="The last record was rejected.">{current!.decisionNote} A new record can be prepared.</Notice> : null}
      {open ? (
        <div className="tp-stack" style={{ marginTop: 12 }}>
          {state === 'draft' && !mine ? <Notice tone="info">Another person is preparing this record.</Notice> : null}
          <ChecklistFields items={items} edited={edits} editable={editable} docs={docs} docsMissing={docsMissing} evidence={(id) => (id ? d.evidence[id] : undefined)}
            set={(key, patch) => setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }))} />
          {editable ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Button disabled={!dirty} loading={busy} onClick={() => void save()}>Save draft</Button>
              {draft ? <Button variant="primary" disabled={busy || !!dirty || !!left} onClick={() => void post(`/v1/energy/recommissioning/${draft.id}/submit`, {}, 'Submitted for acceptance by another person.')}>Submit for acceptance</Button> : null}
              <span style={{ fontSize: 12, color: 'var(--tp-color-text-muted)' }}>{dirty ? 'Save your changes before submitting.' : left ? `${left} item(s) still need a result.` : ''}</span>
            </div>
          ) : null}
          {state === 'submitted' && !decides ? <Notice tone="info">Submitted {when(current!.submittedAt)}. Another person ({NAMES}) decides it.</Notice> : null}
          {decides ? (
            <div className="tp-stack">
              {failed ? <Notice tone="danger" title={`${failed} failed check(s).`}>A record with a failed check cannot be accepted. Reject it with the correction that is needed.</Notice> : null}
              <div className="tp-form-grid">
                <Field label="Date of acceptance" hint="From the day of the replacement to today.">{(f) => <Input id={f.id} type="date" min={x.replacedOn && x.replacedOn <= d.today ? x.replacedOn : undefined} max={d.today} value={decision.date} onChange={(e) => setDecision({ ...decision, date: e.target.value })} />}</Field>
                <Field label="Note" hint="Needed to reject.">{(f) => <TextArea id={f.id} value={decision.note} onChange={(e) => setDecision({ ...decision, note: e.target.value })} />}</Field>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button variant="primary" disabled={!decision.date || !!failed || busy} onClick={() => setSure(true)}>Accept…</Button>
                <Button variant="danger" disabled={decision.note.trim().length < 5 || busy} onClick={() => void post(`/v1/energy/recommissioning/${current!.id}/decision`, { decision: 'rejected', note: decision.note.trim() }, 'Rejected.')}>Reject with this note</Button>
              </div>
              <ConfirmDialog open={sure} danger={false} busy={busy} title={`Accept ${x.device}?`} consequence={`The equipment is recorded as accepted on ${when(decision.date)} with your name, and the record can no longer be changed. The commissioning of the facility is not affected.`} confirmLabel="Accept equipment" onCancel={() => setSure(false)}
                onConfirm={() => void post(`/v1/energy/recommissioning/${current!.id}/decision`, { decision: 'accepted', acceptedOn: decision.date, ...(decision.note.trim() ? { note: decision.note.trim() } : {}) }, 'Accepted.').then(() => setSure(false))} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function ClosingCard({ d, docs, siteId, busy, post }: { d: Data; docs: Doc[]; siteId: string; busy: boolean; post: Post }) {
  const kind = d.state === 'closed' ? 'reopen' : 'close', waiting = d.requests.find((r) => r.status === 'requested');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ closedOn: d.today, reason: '', doc: '', note: '' });
  const [sure, setSure] = useState(false);
  const mine = waiting?.requestedBy === d.userId, docName = (id: string | null) => (id ? docs.find((x) => x.id === id)?.filename ?? d.evidence[id]?.filename ?? 'a document of this facility' : null);
  const decide = (decision: 'applied' | 'rejected' | 'withdrawn', ok: string) => post(`/v1/energy/closures/${waiting!.id}/decision`, { decision, ...(f.note.trim() ? { note: f.note.trim() } : {}) }, ok, decision === 'applied');
  return (
    <Card title={d.state === 'closed' ? `Closed since the end of ${when(d.closedOn)}` : 'Closing the facility'} actions={d.state === 'closed' ? <Badge tone="neutral">Closed</Badge> : null}
      subtitle={d.state === 'closed' ? 'Its readings, work, documents and reports stay readable. It takes no new work, equipment or data, and is in no figure of the portfolio.'
        : 'For a facility that is taken out of service for good. Everything recorded stays; nothing new is accepted afterwards. One person asks, another one decides.'}>
      <div className="tp-stack">
        {waiting ? (
          <Notice tone="warn" title={waiting.kind === 'close' ? `Closing asked for, last day of operation ${when(waiting.closedOn)}` : 'Reopening asked for'}>
            <p style={{ margin: '0 0 8px' }}>“{waiting.reason}”{waiting.evidenceDocumentId ? ` · Evidence: ${docName(waiting.evidenceDocumentId)}` : ''} · {when(waiting.requestedAt)}</p>
            {mine ? <><p style={{ margin: '0 0 8px' }}>Another person decides it: {NAMES}.</p><Button size="sm" disabled={busy} onClick={() => void decide('withdrawn', 'Request withdrawn.')}>Withdraw the request</Button></>
              : d.canDecide ? (
                <div className="tp-stack">
                  <Field label="Note" hint="Needed to reject.">{(i) => <TextArea id={i.id} rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button variant={waiting.kind === 'close' ? 'danger' : 'primary'} disabled={busy} onClick={() => setSure(true)}>{waiting.kind === 'close' ? 'Close the facility…' : 'Reopen the facility…'}</Button>
                    <Button disabled={busy || f.note.trim().length < 5} onClick={() => void decide('rejected', 'Rejected.')}>Reject with this note</Button>
                  </div>
                </div>) : <p style={{ margin: 0 }}>It waits for a decision by {NAMES}.</p>}
          </Notice>
        ) : null}
        {!waiting && kind === 'close' && d.openWork.length ? (
          <div><p style={{ margin: '0 0 6px' }}>To be finished first, by the people whose work it is:</p><ul style={{ margin: 0, paddingLeft: 18 }}>{d.openWork.map((o) => <li key={o.key}>{o.label.charAt(0).toUpperCase() + o.label.slice(1)}: {o.count}</li>)}</ul></div>
        ) : null}
        {!waiting && d.canAsk ? (open ? (
          <form className="tp-stack" onSubmit={(e) => { e.preventDefault(); void post(`/v1/energy/sites/${siteId}/closures`, { kind, reason: f.reason.trim(), ...(kind === 'close' ? { closedOn: f.closedOn } : {}), ...(f.doc ? { evidenceDocumentId: f.doc } : {}) }, 'Asked for. Another person decides it.'); }}>
            <div className="tp-form-grid">
              {kind === 'close' ? <Field label="Last day of operation" required hint={d.lastReadingOn ? `The latest reading is from ${when(d.lastReadingOn)}.` : undefined}>{(i) => <Input id={i.id} aria-describedby={i.describedBy} type="date" required min={d.lastReadingOn ?? d.commissionedOn ?? undefined} max={d.today} value={f.closedOn} onChange={(e) => setF({ ...f, closedOn: e.target.value })} />}</Field> : null}
              <Field label="Evidence" hint="Optional: a document of this facility.">{(i) => <Select id={i.id} aria-describedby={i.describedBy} value={f.doc} onChange={(e) => setF({ ...f, doc: e.target.value })}><option value="">None</option>{docs.filter((x) => x.state === 'stored').map((x) => <option key={x.id} value={x.id}>{x.filename ?? words(x.kind)}</option>)}</Select>}</Field>
            </div>
            <Field label="Reason" required hint="At least 20 characters. It is kept with the facility.">{(i) => <TextArea id={i.id} aria-describedby={i.describedBy} required minLength={20} maxLength={2000} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />}</Field>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button type="submit" variant="primary" loading={busy} disabled={f.reason.trim().length < 20}>{kind === 'close' ? 'Ask to close it' : 'Ask to reopen it'}</Button><Button onClick={() => setOpen(false)}>Cancel</Button></div>
          </form>
        ) : <div><Button disabled={kind === 'close' && !!d.openWork.length} onClick={() => setOpen(true)}>{kind === 'close' ? 'Ask to close this facility…' : 'Closed by mistake? Ask to reopen it…'}</Button></div>) : null}
        {d.requests.some((r) => r.status !== 'requested') ? (
          <DataTable rows={d.requests.filter((r) => r.status !== 'requested')} rowKey={(r) => r.id} caption="Earlier requests (kept)" columns={[
            { id: 'what', header: 'Request', cell: (r) => (r.kind === 'close' ? `Close, last day ${when(r.closedOn)}` : 'Reopen') },
            { id: 'reason', header: 'Reason', cell: (r) => r.reason },
            { id: 'state', header: 'Result', cell: (r) => <><Badge tone={REQ[r.status].tone}>{REQ[r.status].label}</Badge>{r.decisionNote ? <div style={{ fontSize: 12.5 }}>{r.decisionNote}</div> : null}</> },
            { id: 'when', header: 'Decided', cell: (r) => when(r.decidedAt) },
          ]} />) : null}
        {waiting ? <ConfirmDialog open={sure} danger={waiting.kind === 'close'} busy={busy} title={waiting.kind === 'close' ? 'Close this facility?' : 'Reopen this facility?'}
          consequence={waiting.kind === 'close' ? `Its last day of operation is ${when(waiting.closedOn)}. After that it takes no new work, equipment or data and is no longer one of the operating facilities. Its capacity, tariffs and commissioning are kept as they are. Everything recorded stays. Two people can reopen it.` : 'It is part of the portfolio again and accepts work and data. Connections to data sources stay off until a person enables them.'}
          confirmLabel={waiting.kind === 'close' ? 'Close facility' : 'Reopen facility'} onCancel={() => setSure(false)} onConfirm={() => void decide('applied', 'Done.').then(() => setSure(false))} /> : null}
      </div>
    </Card>
  );
}
