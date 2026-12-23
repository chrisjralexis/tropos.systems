// C.10.1 Review: a supervisor sees what the technician recorded, who did it, the photos and files, and the time, before
// deciding. Verification is of recorded activity only: never commissioning acceptance, report approval or any sign-off.
import { useCallback, useEffect, useState } from 'react';
import { FORM_TEMPLATES, diagnosticLine, type VisitDiagnostics } from '@tropos/shared';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Notice, Skeleton, TextArea, fmtDate, type Tone } from '@tropos/ui-web';
import { api, failure, personOf, Words, words, type Fetcher, type People, type Toast, type Visit } from './fieldApi';
import { useVisits } from './FieldDispatch';

type Observation = { id: string; kind: string; severity: string | null; text: string; deviceId: string | null; documentId: string | null; recordedAt: string };
type Measurement = { id: string; parameter: string; value: number; unit: string; provenance: string; instrument: string | null; deviceId: string | null; superseded: boolean; correctionReason: string | null; observedAt: string };
type Detail = { observations: Observation[]; measurements: Measurement[]; forms: { key: string; answers: Record<string, unknown> }[]; people: People; equipment: Record<string, string>;
  events: { id: string; action: string; actorUserId: string; note: string | null; offline: boolean; at: string }[] };
type Doc = { id: string; kind: string; filename: string | null; contentType: string | null; sizeBytes: number | null; state: string };
type Time = { id: string; visitId: string | null; userId: string; kind: string; startedAt: string; endedAt: string; minutes: number; note: string | null; status: string; overlaps: boolean };
const SEVERITY: Record<string, Tone> = { critical: 'danger', high: 'danger', medium: 'warn', low: 'info' };
const duration = (m: number) => `${Math.floor(m / 60) ? `${Math.floor(m / 60)} h ` : ''}${m % 60} min`;
const list = { margin: '4px 0 0', paddingLeft: 18, display: 'grid', gap: 4 } as const;

export function Review({ fetcher, toast }: { fetcher: Fetcher; toast: Toast }) {
  const { rows, people, err, load } = useVisits(fetcher);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState<Visit | null>(null);
  const queue = (rows ?? []).filter((v) => v.state === 'submitted');
  const decide = async (v: Visit, action: 'verify' | 'request_changes') => {
    try {
      await api(fetcher, 'POST', `/v1/field/visits/${v.id}/transition`, { action, baseVersion: v.version, note: note.trim() || undefined });
      toast(action === 'verify' ? 'Visit verified.' : 'Sent back to the technician with your note.'); setOpen(null); setNote(''); setDone(action === 'verify' && v.workOrder.state !== 'done' ? v : null);
    } catch (e) { toast(failure(e), 'warn'); }
    await load();
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <Card title={`Visits to review (${queue.length})`} subtitle="You check that what was recorded is complete and makes sense. It is not commissioning acceptance, report approval or any professional sign-off.">
      {done ? <Notice tone="ok" role="status" title={`${done.title}: checked`}>The job itself is still open. <a href={`#/site/${done.energySiteId}/maintenance`}>Open it in {done.siteName ?? 'the facility'} · Maintenance</a> to close it or to plan more work.</Notice> : null}
      {!queue.length ? <EmptyState title="Nothing to review">Visits appear here when the technician submits them.</EmptyState> : null}
      {queue.map((v) => (
        <div key={v.id} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span><strong>{v.title}</strong> · {v.siteName ?? '—'}<br /><span style={{ color: 'var(--tp-color-text-muted)' }}>{words(v.activity)} by {personOf(v, people) ?? '—'} · submitted {v.submittedAt ? fmtDate(v.submittedAt, { time: true }) : '—'}</span></span>
            <Button size="sm" aria-expanded={open === v.id} onClick={() => { setOpen(open === v.id ? null : v.id); setNote(''); }}>{open === v.id ? 'Close' : 'Review'}</Button>
          </div>
          {open === v.id ? (
            <div style={{ display: 'grid', gap: 12, marginTop: 8 }}>
              <Record fetcher={fetcher} visit={v} toast={toast} />
              {v.can.review ? (
                <>
                  <Field label="Note" hint="Needed when you send the visit back (at least 5 characters). The technician sees it on the phone.">{(i) => <TextArea id={i.id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Button variant="primary" onClick={() => void decide(v, 'verify')}>Verify recorded activity</Button>
                    <Button disabled={note.trim().length < 5} onClick={() => void decide(v, 'request_changes')}>Send back for changes</Button>
                  </div>
                </>
              ) : <Notice tone="info">{v.can.work ? 'You carried out this visit, so another supervisor checks it.' : 'Your role does not include checking this visit.'}</Notice>}
            </div>
          ) : null}
        </div>
      ))}
    </Card>
  );
}

function Record({ fetcher, visit, toast }: { fetcher: Fetcher; visit: Visit; toast: Toast }) {
  const [d, setD] = useState<Detail | null>(null);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [diag, setDiag] = useState<VisitDiagnostics | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    try { setD(await api<Detail>(fetcher, 'GET', `/v1/field/visits/${visit.id}`)); } catch (e) { setErr(failure(e)); return; }
    // The record can be judged without these two; their absence is said, not hidden.
    api<{ data: Doc[] }>(fetcher, 'GET', `/v1/documents?ownerType=service_visit&ownerId=${visit.id}`).then((r) => setDocs(r.data)).catch(() => setDocs(null));
    api<VisitDiagnostics>(fetcher, 'GET', `/v1/field/visits/${visit.id}/diagnostics`).then(setDiag).catch(() => setDiag(null));
  }, [fetcher, visit.id]);
  useEffect(() => { void load(); }, [load]);
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (!d) return <Skeleton height={80} />;
  const equipment = (id: string | null) => (id ? d.equipment[id] ?? 'equipment no longer listed' : null);
  const loose = (docs ?? []).filter((x) => !d.observations.some((o) => o.documentId === x.id));
  const offline = d.events.filter((e) => e.offline).length;
  return (
    <>
      {visit.instructions ? <div><strong>What was asked</strong><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{visit.instructions}</p></div> : null}
      <div><strong>Observations</strong>{d.observations.length ? <ul style={list}>{d.observations.map((o) => (
        <li key={o.id}>{Words(o.kind)}{o.severity ? <> <Badge tone={SEVERITY[o.severity] ?? 'neutral'}>{o.severity}</Badge></> : null}: {o.text}{equipment(o.deviceId) ? ` · ${equipment(o.deviceId)}` : ''} <Muted>{fmtDate(o.recordedAt, { time: true })}</Muted>
          {o.documentId ? <Evidence fetcher={fetcher} doc={docs?.find((x) => x.id === o.documentId) ?? null} /> : null}</li>))}</ul> : <p style={{ margin: 0 }}>None recorded.</p>}</div>
      <div><strong>Measurements</strong>{d.measurements.length ? <ul style={list}>{d.measurements.map((m) => (
        <li key={m.id} style={m.superseded ? { color: 'var(--tp-color-text-muted)' } : undefined}>{Words(m.parameter)}: {m.value} {m.unit} · {words(m.provenance)}{m.instrument ? ` · ${m.instrument}` : ''}{equipment(m.deviceId) ? ` · ${equipment(m.deviceId)}` : ''}{m.superseded ? ' · replaced by a correction' : ''}{m.correctionReason ? ` · correction: ${m.correctionReason}` : ''}</li>))}</ul> : <p style={{ margin: 0 }}>None recorded.</p>}</div>
      {diag?.sessions.length ? <DiagnosticsSummary d={diag} /> : null}
      {d.forms.map((fr) => <div key={fr.key}><strong>{FORM_TEMPLATES.find((t) => t.key === fr.key)?.title ?? fr.key}</strong><ul style={list}>{Object.entries(fr.answers).map(([k, a]) => <li key={k}>{Words(k)}: {typeof a === 'string' ? words(a) : String(a)}</li>)}</ul></div>)}
      <div><strong>Other photos and files</strong>{docs == null ? <p style={{ margin: 0 }}>These could not be loaded. Close and open the review to try again.</p> : loose.length ? <ul style={list}>{loose.map((x) => <li key={x.id}><Evidence fetcher={fetcher} doc={x} /></li>)}</ul> : <p style={{ margin: 0 }}>None.</p>}</div>
      <TimeEntries fetcher={fetcher} visitId={visit.id} people={d.people} toast={toast} />
      {offline ? <Muted>{offline} step{offline === 1 ? '' : 's'} of this visit {offline === 1 ? 'was' : 'were'} recorded without a connection and sent later.</Muted> : null}
    </>
  );
}
const Muted = ({ children }: { children: React.ReactNode }) => <span style={{ color: 'var(--tp-color-text-muted)', fontSize: 12.5 }}>{children}</span>;

/** A photo or file is fetched only when asked for: every opening is recorded in the audit log. */
function Evidence({ fetcher, doc }: { fetcher: Fetcher; doc: Doc | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (!doc) return <div><Muted>A file belongs to this record but cannot be shown.</Muted></div>;
  const name = doc.filename ?? 'file', image = /^image\/(jpeg|png|webp)$/.test(doc.contentType ?? '');
  if (doc.state === 'quarantined') return <div><Badge tone="pending">Waiting for the virus check</Badge> {name}</div>;
  if (doc.state !== 'stored') return <div><Badge tone="danger">Not available</Badge> {name}</div>;
  const open = async () => {
    setBusy(true); setErr('');
    try { const r = await fetcher(`/v1/documents/${doc.id}/content`); if (!r.ok) throw new Error(`The file could not be opened (${r.status}).`); setUrl(URL.createObjectURL(await r.blob())); }
    catch (e) { setErr(failure(e)); } finally { setBusy(false); }
  };
  return (
    <div>
      {url ? (image ? <figure style={{ margin: '4px 0' }}><img src={url} alt={`Evidence photo ${name}`} style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 8 }} /><figcaption><Muted>{name} · <a href={url} download={name}>Save a copy</a></Muted></figcaption></figure> : <a href={url} download={name}>Save {name}</a>)
        : <Button size="sm" loading={busy} onClick={() => void open()}>{image ? 'Show photo' : 'Open file'}: {name}</Button>}
      {err ? <Notice tone="warn" role="alert">{err}</Notice> : null}
    </div>
  );
}

/** Time spent on this visit, for the supervisor to confirm. No rates, no pay, no comparison between people. */
function TimeEntries({ fetcher, visitId, people, toast }: { fetcher: Fetcher; visitId: string; people: People; toast: Toast }) {
  const [rows, setRows] = useState<Time[] | null | 'failed'>(null);
  const [reject, setReject] = useState<{ id: string; note: string } | null>(null);
  const load = useCallback(() => api<{ data: Time[] }>(fetcher, 'GET', `/v1/field/time-entries?scope=team&visitId=${encodeURIComponent(visitId)}`).then((r) => setRows(r.data)).catch(() => setRows('failed')), [fetcher, visitId]);
  useEffect(() => { void load(); }, [load]);
  const decide = async (id: string, decision: 'approve' | 'reject', note?: string) => {
    try { await api(fetcher, 'POST', `/v1/field/time-entries/${id}/decision`, { decision, note }); toast(decision === 'approve' ? 'Time confirmed.' : 'Time not accepted; the technician sees your reason.'); setReject(null); } catch (e) { toast(failure(e), 'warn'); }
    await load();
  };
  if (rows === 'failed') return <div><strong>Time on this visit</strong><p style={{ margin: 0 }}>This could not be loaded. Close and open the review to try again.</p></div>;
  if (!rows?.length) return null;
  return (
    <div><strong>Time on this visit</strong><ul style={list}>{rows.map((t) => (
      <li key={t.id}>{Words(t.kind)}: {duration(t.minutes)} · {people[t.userId] ?? '—'} · {fmtDate(t.startedAt, { time: true })}{t.note ? ` · ${t.note}` : ''} {t.overlaps ? <Badge tone="warn">overlaps other hours of this person</Badge> : null} {t.status === 'recorded' ? (
        reject?.id === t.id ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <Field label="Why not (at least 5 characters)">{(i) => <input id={i.id} className="tp-input" value={reject.note} onChange={(e) => setReject({ id: t.id, note: e.target.value })} />}</Field>
          <Button size="sm" disabled={reject.note.trim().length < 5} onClick={() => void decide(t.id, 'reject', reject.note)}>Do not accept</Button><Button size="sm" onClick={() => setReject(null)}>Back</Button></span>
          : <span style={{ display: 'inline-flex', gap: 6 }}><Button size="sm" onClick={() => void decide(t.id, 'approve')}>Confirm time</Button><Button size="sm" onClick={() => setReject({ id: t.id, note: '' })}>Not correct…</Button></span>
      ) : <Badge tone={t.status === 'approved' ? 'ok' : 'warn'}>{t.status === 'approved' ? 'confirmed' : 'not accepted'}</Badge>}</li>))}</ul></div>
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
