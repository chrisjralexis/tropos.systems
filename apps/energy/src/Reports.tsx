// C.9.6.2 (B31/B32): the controlled engineering report workspace for a facility. A report is prepared as a draft from a
// snapshot of current data, reviewed and approved by a different person, issued (stored once with its SHA-256; nothing
// is sent), and accepted or disputed by the customer for that exact revision. A correction is a new revision that
// supersedes the issued one. Every permission is enforced by the API; this screen only explains and offers the actions
// the API will accept. Tropos adds no signature, stamp or professional certification.
import { useEffect, useRef, useState } from 'react';
import { responseText } from './load';
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, Notice, Select, Skeleton, TextArea, type Tone } from '@tropos/ui-web';
import { todayHere } from '@tropos/shared';
import { decisionOn } from './report-decision';
import { reason } from './unanswered';

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type State = 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'issued' | 'superseded' | 'withdrawn';
type Ack = { id?: string; /** the answer of the person who looks */ mine?: boolean; status: 'accepted' | 'disputed'; note?: string | null; noteWithheld?: boolean; by?: string | null; at: string | null; variant?: string | null; format?: string | null; contentSha256?: string | null };
type Revision = { id: string; revision: number; state: State; replacedBy?: string | null; reason: string | null; contentSha256: string; variant: 'full' | 'restricted'; containsFinancial: boolean;
  preparedBy: string; preparedByName?: string | null; preparedAt: string | null; submittedAt: string | null; approvedBy: string | null; approvedByName?: string | null; approvedAt: string | null;
  issuedBy: string | null; issuedByName?: string | null; issuedAt: string | null; supersededAt: string | null; withdrawnAt: string | null; withdrawnReason: string | null;
  statusNotice?: string | null; customerNotices?: { kind: 'withdrawal' | 'correction'; body: string; at: string | null }[];
  /** Readings that contradict each other (stage 1): the approval needs a note of what was checked. Report staff only. */ openQuestions?: string[];
  events?: { action: string; actor: string | null; note: string | null; at: string | null }[]; acknowledgements: Ack[] };
type Report = { id: string; reference: string; kind: string; siteId: string; from: string | null; to: string | null; commissioningRecordId: string | null; legacyAttestationId: string | null; revisions: Revision[] };
type Authority = { canPrepare: boolean; canApprove: boolean; canIssue: boolean; canAcknowledge: boolean; financialVisible: boolean };
type List = { data: (Report & { /** see Detail */ readingsChangedAt?: string | null })[] } & Authority;
type Detail = Report & Authority & { viewerId: string; currentIssuedRevisionId: string | null; /** Readings of the period arrived or were corrected after the newest revision was prepared (report staff only). */ readingsChangedAt?: string | null };

export const STATE: Record<State, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'info' }, in_review: { label: 'In review', tone: 'pending' }, changes_requested: { label: 'Changes requested', tone: 'warn' },
  approved: { label: 'Approved, not issued', tone: 'brand' }, issued: { label: 'Issued', tone: 'ok' }, superseded: { label: 'Superseded', tone: 'neutral' }, withdrawn: { label: 'Withdrawn', tone: 'danger' },
};
const KIND: Record<string, string> = { performance: 'Performance', annual: 'Annual', maintenance: 'Maintenance', inspection: 'Inspection', commissioning: 'Commissioning summary', diagnostic: 'Edge diagnostic summary' };
const ACTION: Record<string, string> = { created: 'Draft prepared', regenerated: 'Regenerated from current data', submitted: 'Submitted for review', comment: 'Comment', changes_requested: 'Returned with changes requested',
  approved: 'Approved', issued: 'Issued', superseded: 'Superseded', withdrawn: 'Withdrawn', revision_started: 'Corrected revision started' };
const when = (s: string | null | undefined, time = false) => (s ? new Date(s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}), timeZone: s.length === 10 ? 'UTC' : 'America/Grenada' }) : '—');
const period = (r: Pick<Report, 'from' | 'to' | 'kind'>) => (r.kind === 'commissioning' ? 'Commissioning' : r.kind === 'diagnostic' ? 'Field visit' : r.from && r.to ? `${when(r.from)} – ${when(new Date(new Date(`${r.to}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10))}` : '—');
const latest = (r: Report) => r.revisions[r.revisions.length - 1]!;
const short = (sha: string | null | undefined) => (sha ? `${sha.slice(0, 12)}…` : '—');
const monthStart = (back: number) => { const [y, m] = todayHere().split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10); };

export function ReportsWorkspace({ siteId, fetcher, toast, backHref }: { siteId: string; fetcher: Fetcher; toast: (m: string, t?: 'warn') => void; backHref?: string }) {
  const [list, setList] = useState<List | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<null | { kind: string; from: string; to: string; ref: string }>(null);
  const [refs, setRefs] = useState<{ id: string; label: string; field: 'commissioningRecordId' | 'legacyAttestationId' | 'visitId' }[]>([]);
  const [refsFailed, setRefsFailed] = useState(false); // could not be read: not the same as "nothing to summarise"
  const [busy, setBusy] = useState(false);
  const gen = useRef(0);
  const load = async () => {
    const g = ++gen.current;
    try {
      const r = await fetcher(`/v1/energy/sites/${siteId}/reports`);
      if (g !== gen.current) return;
      if (!r.ok) { const why = await responseText(r); if (g === gen.current) setErr(why); return; }
      setList(await r.json() as List); setErr('');
    } catch { if (g === gen.current) setErr('Tropos Core could not be reached. Check the connection, then try again.'); }
  };
  useEffect(() => { setList(null); setOpen(null); setForm(null); setErr(''); void load(); return () => { gen.current++; }; }, [siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // C.9EF: a diagnostic summary is prepared from a visit a supervisor has verified (or closed) at this facility.
    if (form?.kind !== 'diagnostic') return;
    setRefsFailed(false);
    void fetcher('/v1/field/visits?scope=team').then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json() as { data: { id: string; energySiteId: string; title: string; state: string; verifiedAt: string | null }[] };
      setRefs(d.data.filter((v) => v.energySiteId === siteId && ['verified', 'closed'].includes(v.state))
        .map((v) => ({ id: v.id, label: `${v.title} · verified ${when(v.verifiedAt)}`, field: 'visitId' as const })));
    }).catch(() => { setRefs([]); setRefsFailed(true); });
  }, [form?.kind, siteId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (form?.kind !== 'commissioning') return;
    setRefsFailed(false);
    void fetcher(`/v1/energy/sites/${siteId}/commissioning`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json() as { data: { id: string; status: string; operationalAcceptanceDate: string | null }[]; legacy: { id: string; status: string; inServiceOn: string } | null };
      setRefs([
        ...d.data.filter((x) => x.status === 'accepted').map((x) => ({ id: x.id, label: `Accepted commissioning record · operational acceptance ${when(x.operationalAcceptanceDate)}`, field: 'commissioningRecordId' as const })),
        ...(d.legacy && d.legacy.status === 'confirmed' ? [{ id: d.legacy.id, label: `Confirmed attestation · in service from ${when(d.legacy.inServiceOn)} (not an inspection)`, field: 'legacyAttestationId' as const }] : []),
      ]);
    }).catch(() => { setRefs([]); setRefsFailed(true); });
  }, [form?.kind, siteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const prepare = async () => {
    if (!form) return;
    const ref = refs.find((x) => x.id === form.ref);
    const body = form.kind === 'commissioning' || form.kind === 'diagnostic' ? { kind: form.kind, ...(ref ? { [ref.field]: ref.id } : {}) } : { kind: form.kind, from: form.from, to: form.to };
    setBusy(true);
    try {
      const r = await fetcher(`/v1/energy/sites/${siteId}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => null) as any;
      if (!r.ok) { toast(j?.error?.message ?? `Not prepared (${r.status}).`, 'warn'); return; }
      toast(`Draft ${j.reference} prepared. A different person reviews and approves it before it can be issued.`);
      setForm(null); await load(); setOpen(j.id);
    } catch (e) { toast(reason(e), 'warn'); } finally { setBusy(false); }
  };

  if (err) return <Card title="Engineering reports"><ErrorState detail={err} onRetry={() => void load()} /></Card>;
  if (!list) return <Card title="Engineering reports"><Skeleton height={20} width="40%" /><div style={{ height: 8 }} /><Skeleton /></Card>;
  const rows = list.data;
  return (
    <div className="tp-root tp-stack">
      <Card title="Engineering reports" subtitle="Controlled reports: prepared, reviewed by a second person, issued, then accepted or disputed by the customer."
        actions={list.canPrepare && !form ? <Button variant="primary" onClick={() => setForm({ kind: 'performance', from: monthStart(1), to: monthStart(0), ref: '' })}>Prepare a report</Button> : null}>
        <div className="tp-stack">
          {!list.financialVisible ? <Notice tone="info">Your role does not include financial figures. You see the restricted version of each report (no savings or tariffs), and its own digest.</Notice> : null}
          {form ? (
            <form onSubmit={(e) => { e.preventDefault(); void prepare(); }} className="tp-stack" aria-label="Prepare a report" style={{ border: '1px solid var(--tp-color-line)', borderRadius: 12, padding: 14 }}>
              <div className="tp-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))' }}>
                <Field label="Report">{({ id }) => <Select id={id} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value, ref: '' })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
                {form.kind === 'commissioning' || form.kind === 'diagnostic' ? (
                  <Field label="Based on" hint={form.kind === 'diagnostic' ? 'A field visit a supervisor has verified, with at least one ended Edge diagnostic session.' : 'Only an accepted record or a confirmed attestation can be summarised.'}>{({ id, describedBy }) => (
                    <Select id={id} aria-describedby={describedBy} value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} required>
                      <option value="">{refs.length ? 'Choose…' : refsFailed ? 'Could not be loaded. Choose the kind again' : 'Nothing to summarise yet'}</option>
                      {refs.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </Select>)}</Field>
                ) : (<>
                  <Field label="From (first day)">{({ id }) => <Input id={id} type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} required />}</Field>
                  <Field label="To (day after the last)">{({ id }) => <Input id={id} type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} required />}</Field>
                </>)}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--tp-color-text-muted)' }}>The draft captures a snapshot of the data held now. Figures in the snapshot do not change later; regenerate the draft to pick up new data before it is approved.</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Button type="submit" variant="primary" loading={busy} disabled={(form.kind === 'commissioning' || form.kind === 'diagnostic') && !form.ref}>Prepare draft</Button>
                <Button onClick={() => setForm(null)}>Cancel</Button>
              </div>
            </form>
          ) : null}
          {rows.length ? (
            <DataTable rows={rows} rowKey={(r) => r.id} caption="Reports for this facility" onRowClick={(r) => setOpen(open === r.id ? null : r.id)} selected={open ?? undefined}
              columns={[
                { id: 'ref', header: 'Reference', cell: (r) => <span className="tp-mono">{r.reference}</span>, sort: (r) => r.reference },
                { id: 'period', header: 'Period', cell: (r) => period(r), sort: (r) => r.from ?? '' },
                { id: 'kind', header: 'Report', cell: (r) => KIND[r.kind] ?? r.kind, sort: (r) => r.kind },
                { id: 'state', header: 'Status', cell: (r) => <><Badge tone={STATE[latest(r).state].tone} dot>{STATE[latest(r).state].label}</Badge>{r.readingsChangedAt && latest(r).state !== 'withdrawn' ? <> <Badge tone="warn" title={`Readings of this period changed on ${when(r.readingsChangedAt)}, after the revision was prepared`}>Readings changed</Badge></> : null}</>, sort: (r) => latest(r).state },
                { id: 'rev', header: 'Revision', cell: (r) => `Rev ${latest(r).revision}`, numeric: true },
                { id: 'ack', header: 'Customer', cell: (r) => { const a = r.revisions.flatMap((v) => v.acknowledgements.map((x) => ({ ...x, rev: v.revision }))).at(-1); return a ? <Badge tone={a.status === 'accepted' ? 'ok' : 'warn'}>{a.status === 'accepted' ? 'Accepted' : 'Disputed'} (rev {a.rev})</Badge> : '—'; } },
              ]} />
          ) : <EmptyState title={list.canPrepare ? 'No reports yet' : 'No issued reports yet'}>{list.canPrepare ? 'Prepare a draft from current data; it is not visible to the customer until it has been approved by a second person and issued.' : 'Reports appear here once REAP has reviewed, approved and issued them.'}</EmptyState>}
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--tp-color-text-muted)' }}>Issuing records the report in Tropos; it does not e-mail or send it. Tropos adds no signature, engineering stamp or professional certification, and a software approval is not evidence of professional competence.</p>
          {backHref ? <a className="tp-link" href={backHref}>← Back to the site overview</a> : null}
        </div>
      </Card>
      {open ? <ReportDetail key={open} reportId={open} fetcher={fetcher} toast={toast} onChanged={() => void load()} /> : null}
    </div>
  );
}

function ReportDetail({ reportId, fetcher, toast, onChanged }: { reportId: string; fetcher: Fetcher; toast: (m: string, t?: 'warn') => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [text, setText] = useState<{ kind: 'return' | 'comment' | 'withdraw' | 'revise' | 'dispute'; value: string; notice?: string } | null>(null);
  const [confirm, setConfirm] = useState<null | 'issue' | 'approve'>(null), [checked, setChecked] = useState('');
  // What this person has opened in this session: the rendering reviewed (approval names it, C963-04) and the stored
  // document read (acknowledgement names it, C963-07). Cleared whenever the report changes.
  const [reviewed, setReviewed] = useState<{ revisionId: string; sha: string } | null>(null);
  const [read, setRead] = useState<{ revisionId: string; format: 'html' | 'csv'; sha: string } | null>(null);
  const load = async () => {
    const r = await fetcher(`/v1/energy/reports/${reportId}`).catch(() => null);
    if (!r?.ok) { setErr(r ? await responseText(r) : 'Tropos Core could not be reached. Check the connection, then try again.'); return; }
    setD(await r.json() as Detail); setErr('');
  };
  useEffect(() => { setReviewed(null); setRead(null); void load(); }, [reportId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Card title="Report"><ErrorState detail={err} onRetry={() => void load()} /></Card>;
  if (!d) return <Card title="Report"><Skeleton height={20} width="40%" /></Card>;
  const cur = d.revisions[d.revisions.length - 1]!;
  const issued = d.revisions.find((v) => v.state === 'issued');
  const own = cur.preparedBy === d.viewerId;
  const staff = d.canPrepare || d.canApprove || d.canIssue;
  const post = async (path: string, body: unknown, ok: string, key: string) => {
    setBusy(key);
    try {
      const r = await fetcher(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const j = await r.json().catch(() => null) as any;
      if (!r.ok) { toast(j?.error?.message ?? `Not done (${r.status}).`, 'warn'); if (r.status === 409) { setReviewed(null); await load(); } return false; }
      toast(j?.note ?? ok); setText(null); setConfirm(null); setReviewed(null); await load(); onChanged(); return true;
    } catch (e) { toast(reason(e), 'warn'); return false; } finally { setBusy(''); }
  };
  const openDoc = async (v: Revision, format: 'html' | 'csv') => {
    const tab = format === 'html' ? window.open('', '_blank') : null;
    try {
      const r = await fetcher(`/v1/energy/report-revisions/${v.id}/document?format=${format}`);
      if (!r.ok) throw new Error(`The document could not be loaded (${r.status}).`);
      const material = r.headers.get('x-report-material-sha256');
      const artifact = r.headers.get('x-report-artifact-sha256');
      const url = URL.createObjectURL(new Blob([await r.text()], { type: format === 'html' ? 'text/html;charset=utf-8' : 'text/csv;charset=utf-8' }));
      if (tab) tab.location.href = url;
      else { const a = document.createElement('a'); a.href = url; a.download = `${d.reference}-rev${v.revision}.${format}`; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (material) setReviewed({ revisionId: v.id, sha: material });
      if (artifact && r.headers.get('x-report-stored') === 'yes') setRead({ revisionId: v.id, format, sha: artifact });
    } catch (e) { tab?.close(); toast(e instanceof Error ? e.message : 'The document could not be loaded.', 'warn'); }
  };
  const R = `/v1/energy/report-revisions/${cur.id}`;
  const textLabel = { return: 'What needs to change? The preparer sees this note (internal; not shown to the customer).', comment: 'Review comment (internal; not shown to the customer)', withdraw: 'Why is this revision withdrawn? Internal: report staff only. (at least 10 characters)', revise: 'Why is a corrected revision needed? Internal: report staff only. (at least 10 characters)', dispute: 'What is wrong with this report? REAP will follow up.' } as const;
  const ackBody = (status: 'accepted' | 'disputed', note?: string) => ({ status, ...(note ? { note } : {}), format: read!.format, artifactSha256: read!.sha });
  const submitText = () => {
    if (!text) return;
    const v = text.value.trim();
    if (text.kind === 'return') return post(`${R}/decision`, { decision: 'changes_requested', note: v }, 'Returned to the preparer.', 'return');
    if (text.kind === 'comment') return post(`${R}/comments`, { note: v }, 'Comment recorded.', 'comment');
    const cn = text.notice?.trim() ? { customerNotice: text.notice.trim() } : {};
    if (text.kind === 'withdraw') return post(`${R}/withdraw`, { reason: v, ...cn }, 'Revision withdrawn.', 'withdraw');
    if (text.kind === 'revise') return post(`/v1/energy/reports/${d.id}/revisions`, { reason: v, ...cn }, 'Corrected revision started as a draft. The issued revision stays current until the new one is issued.', 'revise');
    return post(`/v1/energy/report-revisions/${issued!.id}/acknowledgements`, ackBody('disputed', v), 'Dispute recorded and sent to REAP.', 'dispute');
  };
  const canEdit = d.canPrepare && (cur.state === 'draft' || cur.state === 'changes_requested');
  const reviewedThis = reviewed?.revisionId === cur.id;
  const readIssued = !!issued && read?.revisionId === issued.id;
  const answer = decisionOn(d), open = answer && !answer.own ? answer.revision : null; // what this person can still answer
  const replacement = (v: Revision) => d.revisions.find((x) => x.id === v.replacedBy);
  return (
    <Card title={<><span className="tp-mono">{d.reference}</span> · {KIND[d.kind] ?? d.kind}</>} subtitle={period(d)} actions={<Badge tone={STATE[cur.state].tone} dot>{STATE[cur.state].label} · Rev {cur.revision}</Badge>}>
      <div className="tp-stack">
        {/* C963-08: nobody should rely on a report that has been replaced or withdrawn without knowing it. */}
        {/* C.9R RC-04: the status of an earlier issued document, stated before anyone opens or downloads it. */}
        {cur.state === 'withdrawn' && cur.issuedAt ? <Notice tone="danger" title={`Revision ${cur.revision} was withdrawn on ${when(cur.withdrawnAt)}.`} role="alert">{cur.statusNotice ?? 'Do not rely on it.'} {staff && cur.withdrawnReason ? `Internal reason: ${cur.withdrawnReason}` : ''}{(cur.customerNotices ?? []).filter((n) => n.kind === 'withdrawal').map((n, i) => <span key={i}> Notice from REAP: {n.body}</span>)}</Notice> : null}
        {cur.state === 'superseded' ? <Notice tone="warn" title={`Revision ${cur.revision} has been superseded.`} role="alert">{cur.statusNotice ?? 'Use the current issued revision.'}</Notice> : null}
        {(cur.customerNotices ?? []).filter((n) => n.kind === 'correction').map((n, i) => <Notice key={i} tone="info" title="Notice from REAP about this correction">{n.body}</Notice>)}
        {!staff && d.revisions.some((v) => v.state === 'superseded') && issued ? <Notice tone="info" title={`Revision ${issued.revision} is the current issued revision.`}>Earlier revisions were replaced; they stay available as history, marked superseded.</Notice> : null}
        {/* C.10.8: a late file or a gateway that came back. The issued document stays as it is; only the people who prepare reports see this. */}
        {d.readingsChangedAt && !['withdrawn'].includes(cur.state) ? <Notice tone="warn" title={`Readings of this period changed on ${when(d.readingsChangedAt)}, after this revision was prepared.`}>{canEdit ? 'Regenerate the draft to include them. If they change a figure, it cannot be submitted before.' : cur.state === 'in_review' ? 'If they change a figure, it cannot be approved: return it, and it is regenerated.' : cur.state === 'approved' ? 'If they change a figure, it cannot be issued: withdraw it and start a corrected revision.' : 'The document still shows the earlier figures. Compare it with the facility page; if the difference matters to the customer, start a corrected revision and say why.'}</Notice> : null}
        {staff && cur.openQuestions?.length && !cur.issuedAt ? <Notice tone="warn" title="The readings behind this report contradict each other.">{cur.openQuestions.map((x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}.`).join(' ')} The figures concerned are not shown. Have the meters checked. Whoever approves the report says in a note what was checked.</Notice> : null}
        {cur.state === 'changes_requested' ? <Notice tone="warn" title="Returned by the reviewer.">{cur.events?.filter((e) => e.action === 'changes_requested').at(-1)?.note ?? 'See the history below.'}</Notice> : null}
        {cur.state === 'in_review' && own ? <Notice tone="info">You prepared this revision, so a different person reviews and approves it.</Notice> : null}
        {cur.state === 'in_review' && d.canApprove && !own ? <Notice tone="info" title="Review.">{reviewedThis ? 'You have opened this revision. Approve or return it.' : 'Open the revision first; the approval names exactly the rendering you opened.'}</Notice> : null}
        {cur.state === 'approved' && staff ? <Notice tone="info" title="Approved, not yet issued.">Issue it to make it visible to the customer. Issuing stores the document and its digest; nothing is sent.</Notice> : null}
        {answer?.own ? <Notice tone={answer.own.status === 'accepted' ? 'ok' : 'warn'} title={`You ${answer.own.status} revision ${answer.revision.revision} on ${when(answer.own.at)}.`}>{answer.own.status === 'accepted' ? 'Your answer is recorded and cannot be changed here. If something is wrong, tell REAP: a correction is a new revision, and you are asked again.' : 'REAP follows up. A correction is a new revision, and you are asked again.'}</Notice> : null}
        {open && answer!.others.length ? <Notice tone="info">{answer!.others.map((a) => `${a.by ?? 'Another person'} ${a.status} this revision on ${when(a.at)}.`).join(' ')} You can still record your own answer.</Notice> : null}
        {open && !readIssued ? <Notice tone="info">Open the issued document to accept or dispute it. Your decision is recorded against the exact document you opened. Opening it does not record that you read it; accepting is your explicit decision, and it is not an engineering approval.</Notice> : null}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button onClick={() => void openDoc(cur, 'html')}>{cur.issuedAt ? (cur.state === 'issued' ? 'View issued document' : 'View document (historical)') : 'Preview this revision'}</Button>
          <Button onClick={() => void openDoc(cur, 'csv')}>Download CSV</Button>
          {cur.id !== issued?.id && issued ? <Button onClick={() => void openDoc(issued, 'html')}>View current issued (rev {issued.revision})</Button> : null}
          {canEdit ? <><Button onClick={() => void post(`${R}/regenerate`, {}, 'Regenerated from current data. You are now the preparer.', 'regen')} loading={busy === 'regen'}>Regenerate</Button>
            <Button variant="primary" onClick={() => void post(`${R}/submit`, {}, 'Submitted for review by a second person.', 'submit')} loading={busy === 'submit'}>Submit for review</Button></> : null}
          {d.canApprove && cur.state === 'in_review' && !own ? <><Button variant="primary" disabled={!reviewedThis} onClick={() => setConfirm('approve')}>Approve</Button><Button onClick={() => setText({ kind: 'return', value: '' })}>Return with changes…</Button></> : null}
          {d.canIssue && cur.state === 'approved' ? <Button variant="primary" onClick={() => setConfirm('issue')}>Issue</Button> : null}
          {staff && ['draft', 'in_review', 'changes_requested', 'approved'].includes(cur.state) ? <Button variant="ghost" onClick={() => setText({ kind: 'comment', value: '' })}>Comment…</Button> : null}
          {d.canIssue && d.canPrepare && (cur.state === 'issued' || cur.state === 'withdrawn' || (cur.state === 'superseded' && !d.revisions.some((v) => ['draft', 'in_review', 'changes_requested', 'approved'].includes(v.state)))) ? <Button onClick={() => setText({ kind: 'revise', value: '' })}>Start corrected revision…</Button> : null}
          {d.canIssue && ['draft', 'changes_requested', 'approved', 'issued'].includes(cur.state) ? <Button variant="danger" onClick={() => setText({ kind: 'withdraw', value: '' })}>Withdraw…</Button> : null}
          {open ? <><Button variant="primary" disabled={!readIssued} onClick={() => void post(`/v1/energy/report-revisions/${open.id}/acknowledgements`, ackBody('accepted'), 'Report accepted.', 'accept')} loading={busy === 'accept'}>Accept revision {open.revision}</Button>
            <Button disabled={!readIssued} onClick={() => setText({ kind: 'dispute', value: '' })}>Dispute…</Button></> : null}
        </div>
        {text ? (
          <form onSubmit={(e) => { e.preventDefault(); void submitText(); }} className="tp-stack">
            <Field label={textLabel[text.kind]}>{({ id }) => <TextArea id={id} rows={3} value={text.value} onChange={(e) => setText({ ...text, value: e.target.value })} required minLength={text.kind === 'withdraw' || text.kind === 'revise' ? 10 : 3} maxLength={text.kind === 'comment' ? 4000 : 2000} />}</Field>
            {text.kind === 'withdraw' || text.kind === 'revise' ? <Field label="Notice for the customer (optional; shown to customer users with financial access, never to restricted viewers)" hint="Write only what the customer should read. Without it, customers see the standard status sentence.">{({ id }) => <TextArea id={id} rows={2} value={text.notice ?? ''} onChange={(e) => setText({ ...text, notice: e.target.value })} minLength={10} maxLength={1000} />}</Field> : null}
            {text.kind === 'comment' || text.kind === 'return' ? <p style={{ margin: 0, fontSize: 12.5, color: 'var(--tp-color-text-muted)' }}>Review notes are visible to report staff only. Avoid putting customer financial details in free text.</p> : null}
            <div style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary" loading={!!busy} disabled={!text.value.trim()}>Send</Button><Button onClick={() => setText(null)}>Cancel</Button></div>
          </form>
        ) : null}

        <DataTable rows={[...d.revisions].reverse()} rowKey={(v) => v.id} caption="Revisions"
          columns={[
            { id: 'rev', header: 'Rev', cell: (v) => v.revision, numeric: true },
            { id: 'state', header: 'Status', cell: (v) => <><Badge tone={STATE[v.state].tone}>{STATE[v.state].label}</Badge>{v.state === 'superseded' && replacement(v) && !v.statusNotice ? <div style={{ fontSize: 12 }}>replaced by rev {replacement(v)!.revision} · {when(v.supersededAt)}</div> : null}{v.state === 'withdrawn' ? <div style={{ fontSize: 12 }}>{when(v.withdrawnAt)}</div> : null}{v.statusNotice ? <div style={{ fontSize: 12 }} data-testid="revision-status-notice">{v.statusNotice}</div> : null}</> },
            { id: 'prep', header: 'Prepared', cell: (v) => <>{v.preparedByName ?? v.preparedBy}<br /><span className="tp-mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{when(v.preparedAt, true)}</span></> },
            { id: 'appr', header: 'Approved', cell: (v) => (v.approvedBy ? <>{v.approvedByName ?? v.approvedBy}<br /><span className="tp-mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{when(v.approvedAt, true)}</span></> : '—') },
            { id: 'iss', header: 'Issued', cell: (v) => (v.issuedBy ? <>{v.issuedByName ?? v.issuedBy}<br /><span className="tp-mono" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>{when(v.issuedAt, true)}</span></> : '—') },
            // C.9R RC-04: an earlier issued revision opens as its unchanged original, labelled with its current status.
            { id: 'doc', header: 'Document', cell: (v) => (v.issuedAt && v.id !== cur.id ? <Button size="sm" onClick={() => void openDoc(v, 'html')}>{`Open original (${STATE[v.state].label.toLowerCase()})`}</Button> : '—') },
            { id: 'sha', header: 'Content SHA-256', cell: (v) => <span className="tp-mono" title={v.contentSha256} style={{ fontSize: 11 }}>{short(v.contentSha256)}{v.variant === 'restricted' ? ' (restricted)' : ''}</span> },
            { id: 'ack', header: 'Customer', cell: (v) => (v.acknowledgements.length ? v.acknowledgements.map((a, i) => <div key={i}><Badge tone={a.status === 'accepted' ? 'ok' : 'warn'}>{a.status}</Badge> {when(a.at)}{a.by ? ` · ${a.by}` : ''}{a.format ? ` · ${a.format.toUpperCase()}` : ''}{a.note ? ` — ${a.note}` : a.noteWithheld ? ' — note not shown to your role' : ''}</div>) : '—') },
          ]} />
        {cur.reason ? <p style={{ margin: 0, fontSize: 13 }}><strong>Internal reason for revision {cur.revision}</strong> (report staff only): {cur.reason}</p> : null}
        {cur.events?.length ? (
          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Review history (revision {cur.revision}; report staff only)</summary>
            <ol style={{ margin: '8px 0 0', paddingLeft: 18, display: 'grid', gap: 4, fontSize: 13 }}>
              {cur.events.map((e, i) => <li key={i}><span className="tp-mono" style={{ fontSize: 11 }}>{when(e.at, true)}</span> · {ACTION[e.action] ?? e.action}{e.actor ? ` by ${e.actor}` : ''}{e.note ? ` — ${e.note}` : ''}</li>)}
            </ol>
          </details>
        ) : null}
      </div>
      <ConfirmDialog open={confirm === 'approve'} title={`Approve revision ${cur.revision}?`} danger={false} confirmLabel="Approve" busy={!!busy}
        consequence={<>You confirm you have reviewed the revision you opened. Approval records your name and the rendering reviewed; it is not a signature or professional certification. It is then issued separately.</>}
        onConfirm={() => void post(`${R}/decision`, { decision: 'approved', reviewedSha256: reviewed?.sha, ...(checked.trim() ? { note: checked.trim() } : {}) }, 'Approved.', 'approve').then((ok) => { if (ok) setChecked(''); })} onCancel={() => setConfirm(null)}>
        {cur.openQuestions?.length ? <Field label="What was checked about the contradicting readings" hint="Needed for the approval; report staff see it in the review history.">{({ id }) => <TextArea id={id} rows={3} value={checked} onChange={(e) => setChecked(e.target.value)} minLength={10} maxLength={4000} />}</Field> : null}
      </ConfirmDialog>
      <ConfirmDialog open={confirm === 'issue'} title={`Issue revision ${cur.revision}?`} danger={false} confirmLabel="Issue" busy={!!busy}
        consequence={<>The document is stored with its SHA-256 and becomes visible to the customer{issued ? `; revision ${issued.revision} becomes superseded` : ''}. Nothing is e-mailed or sent. The issued content cannot be changed afterwards.</>}
        onConfirm={() => void post(`${R}/issue`, {}, 'Issued. The customer finds it under "Waiting for you"; no e-mail was sent.', 'issue')} onCancel={() => setConfirm(null)} />
    </Card>
  );
}
