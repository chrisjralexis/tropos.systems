// Phase C.6.1: Operations workflows over existing Core APIs. Same card, type and colour system as PlatformConsole.tsx;
// no new visual language. Every rule (who may act, which states are allowed, stale updates) is enforced by Core; these
// screens present the rules and the outcomes. A 409 means someone else changed the record: the screen reloads and
// says so instead of overwriting.
import { useState, type ReactNode } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { AskEvidence, useAsk, type EvidenceAnswer } from '@tropos/ui-web';
import { CHARGER_QUESTIONS, endOfList, todayHere, WORK_QUESTIONS } from '@tropos/shared';
import { btn, card, dark, errText, h, input, lbl, Loading, mono, Pill, sub, t16, Table, useLoad, type ConsoleProps } from './PlatformConsole';

const isConflict = (e: unknown) => (e as any)?.status === 409 || (e as any)?.body?.error?.code === 'conflict';

function useRun(toast: ConsoleProps['toast'], after: () => void) {
  const [busy, setBusy] = useState(false);
  /** Resolves to true when the change was made, so a form keeps its text when it was not. */
  const run = async (fn: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setBusy(true);
    try { await fn(); toast(ok); return true; }
    catch (e) { toast(isConflict(e) ? `Someone else changed this meanwhile — the latest version is shown. ${errText(e)}` : errText(e), 'warn'); return false; }
    finally { setBusy(false); after(); }
  };
  return { busy, run };
}

// ── Support case: assignment, history and resolution ─────────────────────────────────────────────────────────────
export interface CasePanelProps extends Pick<ConsoleProps, 'client' | 'toast'> {
  caseId: string; caseRef: string; state: string; assigneeUserId: string | null; reload: () => void;
  reporter?: string; channel?: string; receipt?: string | null;
}
/** Beginnings of a reply, for a person to check and complete. Only statements that hold for every case. */
const replyStarts = (receipt?: string | null) => [
  ...(receipt ? [{ label: 'Receipt', text: `Your receipt is ${receipt}. You can open it in Tropos Driver under History.` }] : []),
  { label: 'Idle fee', text: 'An idle fee applies while a vehicle stays connected after charging has finished and the grace period shown with the station\u2019s price has passed.' },
  { label: 'More information', text: 'Please tell us the number on the charger, the time, and what its display showed.' },
];
export function SupportCasePanel({ client, toast, caseId, caseRef, state, assigneeUserId, reload, reporter, channel, receipt }: CasePanelProps) {
  const [reply, setReply] = useState('');
  const [staff, , staffErr] = useLoad<{ data: { userId: string; displayName: string }[] }>(client, `/v1/support/cases/${caseId}/assignees`);
  const [events, reloadEvents, evErr] = useLoad<{ data: { kind: string; body: string; byOperator: boolean; createdAt: string }[] }>(client, `/v1/support/cases/${caseId}/events`);
  const [who, setWho] = useState('');
  const [note, setNote] = useState('');
  const { busy, run } = useRun(toast, () => { reload(); reloadEvents(); });
  const resolved = state === 'resolved';
  const name = (id: string | null) => (id ? staff?.data.find((s) => s.userId === id)?.displayName ?? 'Someone outside the list' : 'Unassigned');
  return (
    <section style={{ ...card, marginTop: '14px' }} aria-labelledby="case-panel-h">
      <div id="case-panel-h" style={h}>{caseRef}: assignment and history</div>
      <div style={sub}>State: <Pill k={resolved ? 'resolved' : 'open'}>{state.replace('_', ' ').toUpperCase()}</Pill> · Assigned to: <strong>{name(assigneeUserId)}</strong></div>
      {resolved ? <p style={sub}>A resolved case keeps its last assignee. Reopen it with a reply if the driver gets back in touch.</p> : (
        <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={lbl}>Assign to
            <select style={input} value={who} onChange={(e) => setWho(e.target.value)} disabled={!staff}>
              <option value="">{staff ? 'Choose a person…' : staffErr ? 'Staff list unavailable' : 'Loading…'}</option>
              {staff?.data.map((s) => <option key={s.userId} value={s.userId}>{s.displayName}</option>)}
            </select>
          </label>
          <button type="button" style={dark} disabled={busy || !who || who === assigneeUserId}
            onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/assign`, { userId: who, expectedAssigneeUserId: assigneeUserId }), `${caseRef} assigned to ${name(who)}.`)}>
            {assigneeUserId ? 'Reassign' : 'Assign'}
          </button>
          {assigneeUserId ? <button type="button" style={btn} disabled={busy}
            onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/assign`, { userId: null, expectedAssigneeUserId: assigneeUserId }), `${caseRef} unassigned.`)}>Unassign</button> : null}
        </div>
      )}
      {resolved ? null : (
        <div style={{ marginTop: '14px' }}>
          <label style={lbl}>Reply to {reporter ?? 'the driver'}
            <textarea style={{ ...input, height: 'auto', minHeight: 72, padding: '8px 10px', resize: 'vertical' }} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} placeholder="What the driver should know or do" />
          </label>
          <div style={{ ...sub, marginTop: 6 }}>The driver gets this text as a notification in Tropos Driver.{channel && channel !== 'In-app' ? ` The case came by ${channel}: Tropos sends nothing there, so answer the driver on ${channel} as well.` : ''}</div>
          <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" style={dark} disabled={busy || reply.trim().length < 2}
              onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/reply`, { body: reply.trim(), state: 'waiting', expectedState: state }), `Reply recorded on ${caseRef}. The case is now waiting on the driver.`).then((ok) => { if (ok) setReply(''); })}>Send reply</button>
            <span style={sub}>Start from:</span>
            {replyStarts(receipt).map((x) => <button key={x.label} type="button" style={btn} onClick={() => setReply((r) => (r.trim() ? `${r.trimEnd()}\n\n${x.text}` : x.text))}>{x.label}</button>)}
          </div>
        </div>
      )}
      <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ ...lbl, flex: '1 1 260px' }}>{resolved ? 'Reopen with a note to the driver' : 'Resolution note to the driver'}
          <input style={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={resolved ? 'What happens next' : 'What was done'} />
        </label>
        <button type="button" style={resolved ? btn : dark} disabled={busy || note.trim().length < 2}
          onClick={() => void run(() => client.request('POST', `/v1/support/cases/${caseId}/reply`, { body: note.trim(), state: resolved ? 'open' : 'resolved', expectedState: state }), resolved ? `${caseRef} reopened.` : `${caseRef} resolved.`).then((ok) => { if (ok) setNote(''); })}>
          {resolved ? 'Reopen' : 'Resolve'}
        </button>
      </div>
      <div style={{ ...h, fontSize: '13px', marginTop: '16px' }}>History</div>
      {!events ? <Loading err={evErr} retry={reloadEvents} /> : (
        <Table label={`History of ${caseRef}`} cols={['When', 'Kind', 'Detail']} empty="No history yet."
          rows={events.data.map((e) => [<span style={mono}>{t16(e.createdAt)}</span>, e.kind === 'assigned' ? 'Assignment' : e.kind === 'reply' ? (e.byOperator ? 'Reply to driver' : 'From driver') : e.kind,
            e.kind === 'assigned' ? e.body.replace(/usr_[a-z0-9_]+/g, (id) => name(id)) : e.body])} />
      )}
    </section>
  );
}

// ── Questions that Tropos answers from what it already knows (docs/120). They read, and change nothing. ──────────────
export const ChargerQuestions = ({ client, tenantId }: ConsoleProps) => (tenantId ? <AskEvidence key={tenantId} level={2} title="Which chargers need a look?" intro="An outage that a charger reports, and data that is only missing, are kept apart. Nothing is sent to a charger." questions={CHARGER_QUESTIONS} failed={errText}
  ask={(question) => client.request<EvidenceAnswer>('POST', `/v1/intelligence/evidence/operations.chargers:${tenantId}/ask`, { question })} /> : null);
export const WorkQuestions = ({ client }: ConsoleProps) => <AskEvidence level={2} title="Is everything running?" intro="Background work and connections: what needs attention, and when each last succeeded. No organisation is named, and nothing is restarted." questions={WORK_QUESTIONS} failed={errText}
  ask={(question) => client.request<EvidenceAnswer>('POST', '/v1/intelligence/evidence/core.work:platform/ask', { question })} />;

// ── Failed background jobs (platform administrators) ───────────────────────────────────────────────────────────────
export function JobFailures({ client, toast }: ConsoleProps) {
  const [jobs, reload, err] = useLoad<{ data: { id: number; kind: string; attempts: number; maxAttempts: number; lastError: string | null; updatedAt: string }[] }>(client, '/v1/system/jobs?state=dead');
  const [confirm, setConfirm] = useState<number | null>(null);
  const { busy, run } = useRun(toast, () => { setConfirm(null); reload(); });
  return (
    <section style={card} aria-labelledby="jobs-h">
      <div id="jobs-h" style={h}>Failed background jobs</div>
      <div style={sub}>Jobs that reached their attempt limit. Fix the cause first, then retry: a retry runs the job once more from the start (attempts reset), and a job that already succeeded can never be retried. Payloads are not shown; error text is redacted.</div>
      {!jobs ? <Loading err={err} retry={reload} /> : (
        <Table label="Failed background jobs" cols={['Job', 'Kind', 'Attempts', 'Last error', 'Failed at', '']} empty="No failed jobs."
          rows={jobs.data.map((j) => [<span style={mono}>#{j.id}</span>, j.kind, `${j.attempts} of ${j.maxAttempts}`, j.lastError ?? '—', <span style={mono}>{t16(j.updatedAt)}</span>,
            confirm === j.id
              ? <span style={{ display: 'inline-flex', gap: '6px' }}><button type="button" style={dark} disabled={busy} onClick={() => void run(() => client.request('POST', `/v1/system/jobs/${j.id}/retry`, {}), `Job #${j.id} queued for one more run.`)}>Confirm retry</button>
                  <button type="button" style={btn} onClick={() => setConfirm(null)}>Cancel</button></span>
              : <button type="button" style={btn} onClick={() => setConfirm(j.id)} aria-label={`Retry job ${j.id}`}>Retry…</button>])} />
      )}
    </section>
  );
}

// ── C.7.3: transactional messages (invitations, opt-in operational e-mail) ────────────────────────────────────────
type Msg = { id: string; template: string; recipient: string; state: string; attempts: number; lastError: string | null; createdAt: string; sentAt: string | null; tenantId: string | null; jurisdiction: string | null };
const MSG_TEXT: Record<string, string> = { 'invitation.transition': 'Transition invitation', 'invitation.organisation': 'Organisation invitation', 'notification.operational': 'Operational notification' };
export function MessageDelivery({ client, toast }: ConsoleProps) {
  const [msgs, reload, err] = useLoad<{ provider: string; counts: Record<string, number>; truncated: boolean; data: Msg[] }>(client, '/v1/platform/messages');
  const { busy, run } = useRun(toast, reload);
  return (
    <section style={card} aria-labelledby="msg-h">
      <div id="msg-h" style={h}>Messages</div>
      <div style={sub}>E-mails Tropos sends (invitations; operational notifications for people who opted in). Addresses are shortened; message text, links and invitation tokens are never shown here.
        {msgs ? <> Provider: <b>{msgs.provider === 'off' ? 'none configured: nothing is sent' : msgs.provider === 'log' ? 'development log (nothing is sent)' : msgs.provider}</b>.</> : null}</div>
      {!msgs ? <Loading err={err} retry={reload} /> : (
        <Table label="Messages" cols={['Created', 'Message', 'To', 'For', 'State', 'Last error', '']} empty="No messages yet." end={msgs.truncated ? `Only the latest ${msgs.data.length} are listed.` : null}
          rows={msgs.data.map((m) => [<span style={mono}>{t16(m.createdAt)}</span>, MSG_TEXT[m.template] ?? m.template, <span style={mono}>{m.recipient}</span>, m.jurisdiction ?? m.tenantId ?? '—',
            <Pill k={m.state === 'sent' || m.state === 'delivered' ? 'done' : m.state === 'queued' || m.state === 'sending' ? 'queued' : 'failed'}>{m.state.replace(/_/g, ' ').toUpperCase()}</Pill>, m.lastError ?? '—',
            m.state === 'queued' ? <button type="button" style={btn} disabled={busy} onClick={() => void run(() => client.request('POST', `/v1/platform/messages/${m.id}/cancel`, {}), 'Message cancelled; its link was erased.')}>Cancel</button> : ''])} />
      )}
    </section>
  );
}

// ── Charger maintenance: alarm → work order → technician → completion ──────────────────────────────────────────────
type WO = { id: string; chargerId: string | null; chargerOcppId: string | null; title: string; kind: string; state: string; assigneeUserId: string | null; findings: string | null; completedAt: string | null; createdAt: string };
const NEXT: Record<string, { to: string; label: string } | null> = { open: { to: 'scheduled', label: 'Schedule' }, scheduled: { to: 'in_progress', label: 'Start work' }, in_progress: { to: 'done', label: 'Close with findings' }, done: null, cancelled: null };
export function ChargerMaintenance({ client, toast }: ConsoleProps) {
  const [alarms, reloadAlarms, aErr] = useLoad<{ data: { id: string; chargerId: string; chargerOcppId: string; severity: string; message: string; raisedAt: string; clearedAt: string | null; workOrderId: string | null }[]; truncated: boolean }>(client, '/v1/chargers/alarms');
  const [wos, reloadWos, wErr] = useLoad<{ data: WO[]; truncated: boolean }>(client, '/v1/work-orders');
  const [open, setOpen] = useState<string | null>(null);
  const [once] = useState(() => oncePerForm('job'));
  const reload = () => { reloadAlarms(); reloadWos(); };
  const { busy, run } = useRun(toast, reload);
  const chargerWos = (wos?.data ?? []).filter((w) => w.chargerId);
  return (
    <section style={card} aria-labelledby="maint-h">
      <div id="maint-h" style={h}>Charger maintenance</div>
      <div style={sub}>From a charger alarm to a work order, a technician and a closed job with findings. Closing a work order clears its alarm. Done and cancelled work orders never change; further work is a new work order.</div>
      <div style={{ ...h, fontSize: '13px', marginTop: '14px' }}>Alarms</div>
      {!alarms ? <Loading err={aErr} retry={reloadAlarms} /> : (
        <Table label="Charger alarms" cols={['Raised', 'Charger', 'Severity', 'Alarm', 'Work order']} empty="No open charger alarm, and none cleared in the last 14 days." end={endOfList(alarms, alarms.data.length, alarms.data.filter((a) => !a.clearedAt).length)}
          rows={alarms.data.map((a) => [<span style={mono}>{t16(a.raisedAt)}</span>, a.chargerOcppId, <Pill k={a.severity === 'major' || a.severity === 'critical' ? 'high' : 'warning'}>{a.severity.toUpperCase()}</Pill>,
            <span>{a.message}{a.clearedAt ? <span style={mono}> · cleared</span> : null}</span>,
            a.workOrderId ? <span style={mono}>{a.workOrderId}</span> : a.clearedAt ? '—'
              : <button type="button" style={btn} disabled={busy} onClick={() => void run(() => once.send({ chargerId: a.chargerId, alarmId: a.id, kind: 'corrective', title: a.message.slice(0, 200) }, (body) => client.request('POST', '/v1/work-orders', body)), 'Work order created from the alarm.')}>Create work order</button>])} />
      )}
      <div style={{ ...h, fontSize: '13px', marginTop: '16px' }}>Work orders</div>
      {!wos ? <Loading err={wErr} retry={reloadWos} /> : (
        <Table label="Charger work orders" cols={['Created', 'Charger', 'Work', 'State', 'Next step']} empty="No charger work orders." end={endOfList(wos, wos.data.length, wos.data.filter((w) => !['done', 'cancelled'].includes(w.state)).length)}
          rows={chargerWos.map((w) => [<span style={mono}>{t16(w.createdAt)}</span>, w.chargerOcppId ?? '—', <span>{w.title}{w.findings ? <div style={sub}>Findings: {w.findings}</div> : null}</span>,
            <Pill k={w.state === 'done' ? 'done' : w.state === 'cancelled' ? 'cancelled' : 'open'}>{w.state.replace('_', ' ').toUpperCase()}</Pill>,
            NEXT[w.state] ? <button type="button" style={btn} aria-expanded={open === w.id} onClick={() => setOpen(open === w.id ? null : w.id)}>{open === w.id ? 'Close' : 'Manage…'}</button> : '—'])} />
      )}
      {open ? <WorkOrderStep key={open} wo={chargerWos.find((w) => w.id === open)!} client={client} busy={busy} run={run} /> : null}
    </section>
  );
}

function WorkOrderStep({ wo, client, busy, run }: { wo: WO | undefined; client: ConsoleProps['client']; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<unknown> }): ReactNode {
  const [people] = useLoad<{ data: { userId: string; displayName?: string; name?: string }[] }>(client, wo ? `/v1/work-orders/${wo.id}/assignees` : null);
  const [who, setWho] = useState('');
  const [findings, setFindings] = useState('');
  const [ask, question] = useAsk();
  if (!wo) return null;
  const next = NEXT[wo.state];
  return (
    <div style={{ marginTop: '12px', padding: '12px', border: '1px solid #EFEDE8', borderRadius: '10px', display: 'grid', gap: '10px' }} aria-label={`Manage ${wo.title}`} role="group">
      {question}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={lbl}>Technician
          <select style={input} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{people ? 'Choose…' : 'Loading…'}</option>
            {people?.data.map((p) => <option key={p.userId} value={p.userId}>{p.displayName ?? p.name ?? p.userId}</option>)}
          </select>
        </label>
        <button type="button" style={btn} disabled={busy || !who} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/assign`, { assigneeUserId: who }), 'Technician assigned and notified.')}>Assign</button>
      </div>
      {next?.to === 'done' ? (
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ ...lbl, flex: '1 1 260px' }}>Findings (required to close)
            <input style={input} value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={4000} />
          </label>
          <button type="button" style={dark} disabled={busy || findings.trim().length < 3} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: 'done', findings: findings.trim() }), 'Work order closed; its alarm is cleared.')}>Close with findings</button>
        </div>
      ) : next ? <div><button type="button" style={dark} disabled={busy} onClick={() => void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: next.to }), `Work order: ${next.label.toLowerCase()}.`)}>{next.label}</button></div> : null}
      <div><button type="button" style={btn} disabled={busy} onClick={async () => { if (await ask({ title: 'Cancel this work order?', consequence: 'A cancelled work order cannot be reopened.', confirmLabel: 'Cancel work order', danger: true }) != null) void run(() => client.request('POST', `/v1/work-orders/${wo.id}/state`, { state: 'cancelled' }), 'Work order cancelled.'); }}>Cancel work order…</button></div>
    </div>
  );
}

// ── Reporting to institutions (C.6.3): consent per indicator, own figures, where the data was used ─────────────────
type Consent = { id: number; jurisdiction: string; indicator: string; grantedAt: string; revokedAt: string | null; expiresAt: string | null; active: boolean };
type Indicator = { id: string; name: string; definition: string; unit: string; scope: string; notFor: string; product: string };
export function ReportingConsent({ client, toast, tenantId }: ConsoleProps) {
  const [data, reload, err] = useLoad<{ jurisdiction: string | null; indicators: Indicator[]; consents: Consent[]; usedIn: { id: string; indicator: string; period: string; state: string; at: string }[] }>(client, tenantId ? `/v1/ecosystem/consents?tenantId=${tenantId}` : null);
  const [year, setYear] = useState(todayHere().slice(0, 4));
  const [own, setOwn] = useState<{ indicator: string; rows: { period: string; value: number | null; records: number | null }[]; note: string } | null>(null);
  const [expiry, setExpiry] = useState('');
  const { busy, run } = useRun(toast, reload);
  const [ask, question] = useAsk();
  if (!tenantId) return null;
  if (err && /not enabled/i.test(err)) return <section style={card} aria-labelledby="rep-h"><div id="rep-h" style={h}>Reporting to institutions</div><div style={sub}>Sharing aggregates with government institutions is not enabled in this deployment.</div></section>;
  const active = (ind: string) => data?.consents.find((x) => x.indicator === ind && x.active) ?? null;
  return (
    <section style={card} aria-labelledby="rep-h">
      {question}
      <div id="rep-h" style={h}>Reporting to institutions</div>
      <div style={sub}>You may choose to share <b>aggregates</b> of your data with the energy-transition institutions of your jurisdiction, one indicator at a time. They never see your organisation, sites, sessions, vehicles, drivers, customers or money: only one combined figure for all consenting organisations, withheld when fewer than 3 organisations or 5 records are involved or one organisation dominates. Figures are inputs to the institution's own work, never published by Tropos and never presented as official statistics. You can withdraw at any time; contributions still under review are then withdrawn.</div>
      {!data ? <Loading err={err} retry={reload} /> : !data.jurisdiction ? <div style={sub}>Tropos Transition has no jurisdiction for your organisation's territory, so there is nothing to share.</div> : (
        <>
          <Table label="Reporting consent by indicator" cols={['Indicator', 'What it counts', 'Your consent', '']} empty="No indicators."
            rows={data.indicators.map((i) => { const a = active(i.id); return [<b>{i.name}</b>, <span style={{ ...sub, marginTop: 0 }}>{i.definition} <b>Not for:</b> {i.notFor}</span>,
              a ? <Pill k="active">{a.expiresAt ? `UNTIL ${a.expiresAt.slice(0, 10)}` : 'SHARING'}</Pill> : <Pill k="ended">NOT SHARED</Pill>,
              <span style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
                {a ? <button type="button" style={btn} disabled={busy} onClick={async () => { if (await ask({ title: `Stop sharing “${i.name}”?`, consequence: 'Contributions under review that use your data are withdrawn.', confirmLabel: 'Stop sharing', danger: true }) != null) void run(() => client.request('POST', '/v1/ecosystem/consents/revoke', { tenantId, jurisdiction: a.jurisdiction, indicator: i.id }), 'Sharing stopped.'); }}>Stop sharing…</button>
                  : <button type="button" style={dark} disabled={busy} onClick={() => void run(() => client.request('POST', '/v1/ecosystem/consents', { tenantId, jurisdiction: data.jurisdiction, indicator: i.id, ...(expiry ? { expiresOn: expiry } : {}) }), `Sharing “${i.name}”.`)}>Share</button>}
                <button type="button" style={btn} onClick={() => void client.request<any>('GET', `/v1/ecosystem/own-preview?tenantId=${tenantId}&indicator=${i.id}&period=${year}`).then((r) => setOwn({ indicator: i.name, rows: r.ownFigures, note: r.note }), (e) => toast(errText(e), 'warn'))}>Your figures</button>
              </span>]; })} />
          <div style={{ marginTop: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label style={lbl}>Share until (optional)<input type="date" style={input} value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
            <label style={lbl}>Year for “Your figures”<input style={input} inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /></label>
          </div>
          {own ? (
            <div style={{ marginTop: '12px' }}>
              <div style={{ ...h, fontSize: '13px' }}>Your own figures: {own.indicator}, {year}</div>
              <div style={sub}>{own.note}</div>
              <Table label="Your own monthly figures" cols={['Month', 'Value', 'Records']} empty="No data." rows={own.rows.map((r) => [r.period, r.value ?? '—', r.records ?? '—'])} />
            </div>
          ) : null}
          <div style={{ ...h, fontSize: '13px', marginTop: '16px' }}>Where your data was used</div>
          <Table label="Contributions that used your data" cols={['Indicator', 'Year', 'State', 'Date']} empty="Not used in any contribution yet."
            rows={data.usedIn.map((u) => [data.indicators.find((i) => i.id === u.indicator)?.name ?? u.indicator, u.period, <Pill k={u.state === 'accepted' ? 'approved' : u.state === 'withdrawn' || u.state === 'returned' ? 'ended' : 'pending'}>{u.state.toUpperCase()}</Pill>, <span style={mono}>{t16(u.at)}</span>])} />
        </>
      )}
    </section>
  );
}

// ── Getting started (C.6.4): a pilot administrator's checklist, from live usage; nothing here sets terms or prices ───
type Sub = { plan: { name: string; products: string[] } | null; subscription: { status: string; trialDaysLeft: number | null; billingPeriod: string } | null;
  usage: { unit: string; used: number; licensed: number | 'unlimited' | null }[]; note: string };
export function GettingStarted({ client }: ConsoleProps) {
  const [subs, reloadSubs, err] = useLoad<Sub>(client, '/v1/subscription');
  const [reg, reloadReg, regErr] = useLoad<{ data: { name?: string; key?: string; level?: string; blocker?: string | null }[] }>(client, '/v1/integrations/register');
  if (!subs) return <section style={card} aria-labelledby="gs-h"><div id="gs-h" style={h}>Getting started</div><Loading err={err} retry={reloadSubs} /></section>;
  const u = (unit: string) => subs.usage.find((x) => x.unit === unit);
  const assets = ['vehicle', 'site', 'charger'].map(u).filter((x) => x && (x.used > 0 || x.licensed)) as { unit: string; used: number; licensed: number | 'unlimited' | null }[];
  const steps: [string, boolean, string][] = [
    ['Product entitlement agreed with REAP', !!subs.subscription, subs.subscription ? `${subs.plan?.name ?? 'Plan'} · ${subs.subscription.status}${subs.subscription.trialDaysLeft != null ? ` · ${subs.subscription.trialDaysLeft} trial days left` : ''}` : 'No active subscription yet: REAP sets it up after the agreement. Until then nothing licensed can be added.'],
    ['People invited', (u('user')?.used ?? 0) > 1, `${u('user')?.used ?? 0} people${u('user')?.licensed != null ? ` of ${u('user')!.licensed}` : ''} · invite colleagues below with the least role they need`],
    ['First assets registered', assets.some((x) => x.used > 0), assets.length ? assets.map((x) => `${x.used} ${x.unit}${x.used === 1 ? '' : 's'}${x.licensed != null ? ` of ${x.licensed}` : ''}`).join(' · ') : 'Register sites, chargers or vehicles (CSV import is checked line by line before anything is written)'],
    ['Integrations reviewed', false, 'Live charger, vehicle, inverter and payment connections are not switched on until an authorised integration test plan exists; see the list below'],
  ];
  return (
    <section style={card} aria-labelledby="gs-h">
      <div id="gs-h" style={h}>Getting started</div>
      <div style={sub}>Your pilot checklist, from what Tropos Core holds now. Prices and contract terms are held in your agreement with REAP, never in Tropos.</div>
      <ol style={{ margin: '12px 0 0', paddingLeft: '20px', display: 'grid', gap: '8px' }} aria-label="Pilot checklist">
        {steps.map(([t, done, detail]) => <li key={t}><Pill k={done ? 'done' : 'pending'}>{done ? 'DONE' : 'TO DO'}</Pill> <b>{t}</b><div style={{ ...sub, marginTop: '2px' }}>{detail}</div></li>)}
      </ol>
      {!reg && regErr ? <div style={{ ...sub, marginTop: '12px' }}>The list of integrations is missing here.<Loading err={regErr} retry={reloadReg} /></div> : null}
      {reg?.data?.length ? (
        <details style={{ marginTop: '12px' }}><summary style={{ font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' }}>Which integrations are available</summary>
          <Table label="Integration availability" cols={['Integration', 'Status', 'What is missing']} empty="—"
            rows={reg.data.map((x) => [x.name ?? x.key ?? '—', x.level ?? '—', x.blocker ?? '—'])} />
        </details>
      ) : null}
    </section>
  );
}
