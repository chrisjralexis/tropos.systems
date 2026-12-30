// Tropos platform administration screens and payment reconciliation.
// Same card, type and colour system as the Tropos design-system screens (see AdminForms.tsx); no new visual language.
// Every action goes through the API, which enforces least privilege, the two-person rule and audit.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { failureText } from '@tropos/api-client';
import { chooseAgain, fileText, useAsk } from '@tropos/ui-web';
import { decimal, endOfList } from '@tropos/shared';
import { caseEventText, reconExceptions, resolutionHint, type CaseEvent, type ReconReport } from './model/finance';

export interface ConsoleProps { client: { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> }; toast: (m: string, tone?: string) => void; userId: string; tenants?: { id: string; name: string }[]; /** The organisation selected in the header (Phase C.2.2). */ tenantId?: string | null }

// C.9.6 §6.2: the console's shared styles read Design System 2.0 tokens (one colour source with @tropos/ui-web),
// so every panel built on them follows the same palette, contrast and future token changes.
export const card = { background: 'var(--tp-color-card)', border: '1px solid var(--tp-color-line-strong)', borderRadius: '12px', padding: '18px' } as const;
export const h = { font: '600 15px Archivo,sans-serif' } as const;
export const sub = { marginTop: '4px', font: '400 12.5px/1.5 Archivo,sans-serif', color: 'var(--tp-color-text-secondary)' } as const;
export const input = { height: '34px', padding: '0 10px', border: '1px solid var(--tp-color-line-strong)', borderRadius: '8px', font: '400 13px Archivo,sans-serif', minWidth: 0, background: 'var(--tp-color-card)' } as const;
export const btn = { height: '32px', padding: '0 12px', border: '1px solid var(--tp-color-line-strong)', background: 'var(--tp-color-card)', borderRadius: '8px', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' } as const;
export const dark = { ...btn, background: 'var(--tp-color-brand)', border: '1px solid var(--tp-color-brand)', color: 'var(--tp-color-text-on-dark)' } as const;
export const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: 'var(--tp-color-text-secondary)' } as const;
const th = { textAlign: 'left' as const, padding: '7px 8px', font: "500 11px 'JetBrains Mono',monospace", letterSpacing: '.06em', textTransform: 'uppercase' as const, color: 'var(--tp-color-text-secondary)', borderBottom: '1px solid var(--tp-color-line)' };
const td = { padding: '8px', borderBottom: '1px solid var(--tp-color-line)', font: '400 12.5px/1.45 Archivo,sans-serif', verticalAlign: 'top' as const };
export const mono = { font: "400 11.5px 'JetBrains Mono',monospace", color: 'var(--tp-color-text-secondary)' } as const;
const pill = (bg: string, fg: string) => ({ display: 'inline-block', padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "600 11px 'JetBrains Mono',monospace", letterSpacing: '.05em', whiteSpace: 'nowrap' as const });
const TONE: Record<string, [string, string]> = {
  pending: ['var(--tp-color-warning-bg)', 'var(--tp-color-warning-text)'], approved: ['var(--tp-color-success-bg)', 'var(--tp-color-success-text)'], rejected: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], expired: ['#F3F1EC', 'var(--tp-color-text-secondary)'], cancelled: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  active: ['var(--tp-color-success-bg)', 'var(--tp-color-success-text)'], planned: ['var(--tp-color-info-bg)', 'var(--tp-color-info-text)'], ended: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  S1: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], S2: ['var(--tp-color-warning-bg)', 'var(--tp-color-warning-text)'], S3: ['var(--tp-color-info-bg)', 'var(--tp-color-info-text)'], S4: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  open: ['var(--tp-color-warning-bg)', 'var(--tp-color-warning-text)'], investigating: ['var(--tp-color-warning-bg)', 'var(--tp-color-warning-text)'], mitigated: ['var(--tp-color-info-bg)', 'var(--tp-color-info-text)'], resolved: ['var(--tp-color-success-bg)', 'var(--tp-color-success-text)'], closed: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  critical: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], high: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], warning: ['var(--tp-color-warning-bg)', 'var(--tp-color-warning-text)'], info: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  done: ['var(--tp-color-success-bg)', 'var(--tp-color-success-text)'], failed: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], dead: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'], running: ['var(--tp-color-info-bg)', 'var(--tp-color-info-text)'], queued: ['#F3F1EC', 'var(--tp-color-text-secondary)'],
  balanced: ['var(--tp-color-success-bg)', 'var(--tp-color-success-text)'], exceptions: ['var(--tp-color-danger-bg)', 'var(--tp-color-danger-text)'],
};
export const Pill = ({ k, children }: { k: string; children?: ReactNode }) => { const [bg, fg] = TONE[k] ?? ['var(--tp-color-card-muted)', 'var(--tp-color-text-secondary)']; return <span style={pill(bg, fg)}>{children ?? k.toUpperCase()}</span>; };
export const t16 = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace('T', ' ') : '—');
export const errText = (e: unknown) => (e as any)?.body?.error?.message ?? (e as any)?.message ?? 'Request failed';

/** One request of a console panel. What was loaded belongs to the address it was loaded from: after the date, the organisation
 *  or the case changes, the earlier answer is not shown any more, not even while the new one is on its way, and a late
 *  answer for the earlier choice is discarded (C.10.6: payment reconciliation kept the figures of the previous day). A failed
 *  reload of the SAME address keeps its data and reports the error. */
export function useLoad<T>(client: ConsoleProps['client'], path: string | null) {
  const [st, setSt] = useState<{ path: string | null; client: unknown; data: T | null; err: string | null }>({ path: null, client: null, data: null, err: null });
  const asked = useRef(0);
  const load = useCallback(() => {
    const mine = ++asked.current;
    if (!path) return;
    const same = (s: typeof st) => s.path === path && s.client === client;
    setSt((s) => (same(s) ? { ...s, err: null } : { path, client, data: null, err: null }));
    client.request<T>('GET', path).then(
      (data) => { if (asked.current === mine) setSt({ path, client, data, err: null }); },
      (e) => { if (asked.current === mine) setSt((s) => ({ path, client, data: same(s) ? s.data : null, err: failureText(e) })); });
  }, [client, path]);
  useEffect(() => { load(); return () => { asked.current += 1; }; }, [load]);
  const current = st.path === path && st.client === client;
  return [current ? st.data : null, load, current ? st.err : null] as const;
}

export function Table({ cols, rows, empty, label, end }: { cols: string[]; rows: ReactNode[][]; empty: string; label: string; /** When the list is not complete. */ end?: string | null }) {
  return (<>
    <div className="ops-scroll" tabIndex={0} role="region" aria-label="Table (scrolls sideways)" style={{ marginTop: '12px', overflowX: 'auto' }}>
      <table aria-label={label} style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{cols.map((c) => <th key={c} scope="col" style={th}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)
            : <tr><td colSpan={cols.length} style={{ ...td, color: '#5F6270' }}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>
    {end ? <p style={{ ...sub, margin: '8px 0 0' }}>{end}</p> : null}
  </>);
}
/** "Loading", or what went wrong with a way to ask again. */
export const Loading = ({ err, retry }: { err: string | null; retry: () => void }) => <div role={err ? 'alert' : 'status'} style={{ ...sub, marginTop: '12px', color: err ? 'var(--tp-color-danger-text)' : 'var(--tp-color-text-secondary)' }}>{err ? <>Could not load: {err} <button type="button" style={{ ...btn, marginLeft: '8px' }} onClick={retry}>Try again</button></> : 'Loading…'}</div>;
const Wrap = ({ children }: { children: ReactNode }) => <div data-testid="console" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>{children}</div>;

// ── Approvals and support access ───────────────────────────────────────────────────────────
const GRANTABLE = ['sites.read', 'chargers.read', 'sessions.read', 'vehicles.read', 'energy.read', 'workorders.read', 'reports.tenant', 'support.manage', 'payments.refund'];

export function PlatformApprovals({ client, toast, userId, tenants = [] }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [ap, reloadAp, apErr] = useLoad<{ data: any[]; truncated: boolean }>(client, '/v1/platform/approvals');
  const [gr, reloadGr, grErr] = useLoad<{ data: any[]; truncated: boolean }>(client, '/v1/platform/access-grants');
  const [f, setF] = useState({ tenantId: tenants.find((t) => !t.id.startsWith('ten_platform'))?.id ?? '', reason: '', minutes: 60, perms: ['sites.read'] as string[] });
  const [busy, setBusy] = useState('');
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); reloadAp(); reloadGr(); } catch (e) { toast(errText(e), 'warn'); } finally { setBusy(''); }
  };
  const decide = async (id: string, decision: 'approve' | 'reject') => {
    const note = await ask(decision === 'approve'
      ? { title: 'Approve this request?', consequence: 'It takes effect at once. Your name and note are kept in the audit log.', confirmLabel: 'Approve', reason: { label: 'What you checked' } }
      : { title: 'Reject this request?', consequence: 'Nothing changes. The person who asked sees your reason.', confirmLabel: 'Reject', reason: { label: 'Reason for rejecting' } });
    if (note == null) return;
    void run(id, () => client.request('POST', `/v1/platform/approvals/${id}/decide`, { decision, note }), decision === 'approve' ? 'Approved.' : 'Rejected.');
  };
  const describe = (a: any) => a.kind === 'support_access' ? `${(a.payload?.permissions ?? []).join(', ')} for ${a.payload?.durationMinutes ?? '—'} min`
    : a.kind === 'retention_shorten' ? `${a.payload?.dataClass} → ${a.payload?.retainDays} days` : a.kind === 'territory_activate' ? `activate ${a.payload?.territoryCode}` : '';
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={h}>Pending decisions</div>
        <div style={sub}>Two-person rule: you cannot decide a request you raised. Support access is time-boxed (max 8 h), limited to the listed permissions, and visible to the customer's administrator.</div>
        {!ap ? <Loading err={apErr} retry={reloadAp} /> : <Table label="Approval requests" cols={['Requested', 'Kind', 'Organisation', 'Detail', 'Reason', 'State', '']}
          empty="No approval requests." end={endOfList(ap, ap.data.length, ap.data.filter((a) => a.state === 'pending').length)} rows={ap.data.map((a) => [
            <span style={mono}>{t16(a.requestedAt)}</span>, a.kind.replace(/_/g, ' '), a.tenantId ?? '—', describe(a), a.reason, <Pill k={a.state} />,
            a.state === 'pending' && a.requestedBy !== userId
              ? <span style={{ display: 'flex', gap: '6px' }}><button style={dark} disabled={busy === a.id} onClick={() => decide(a.id, 'approve')}>Approve</button><button style={btn} disabled={busy === a.id} onClick={() => decide(a.id, 'reject')}>Reject</button></span>
              : a.state === 'pending' ? <span style={sub}>Awaiting a second admin</span> : <span style={mono}>{a.decidedBy ?? ''}</span>,
          ])} />}
      </div>
      <div style={card}>
        <div style={h}>Request support access</div>
        <div style={sub}>Platform administrators have no standing access to customer data. Ask for exactly what the support case needs.</div>
        <form onSubmit={(e) => { e.preventDefault(); void run('req', () => client.request('POST', '/v1/platform/approvals', { kind: 'support_access', tenantId: f.tenantId, reason: f.reason, permissions: f.perms, durationMinutes: f.minutes }), 'Request raised. Another administrator or the customer must approve it.'); }}
          style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '10px', alignItems: 'end' }}>
          <label style={lbl}>Organisation<select style={input} value={f.tenantId} onChange={(e) => setF({ ...f, tenantId: e.target.value })}>{tenants.filter((t) => t.id !== 'ten_platform').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <label style={lbl}>Duration (minutes, max 480)<input style={input} type="number" min={15} max={480} value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} /></label>
          <label style={{ ...lbl, gridColumn: '1 / -1' }}>Reason (support case, what you need to check)<input style={input} required minLength={10} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
          <fieldset style={{ gridColumn: '1 / -1', border: '1px solid #EFEDE8', borderRadius: '8px', padding: '8px 10px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <legend style={{ ...lbl, padding: '0 4px' }}>Permissions</legend>
            {GRANTABLE.map((p) => <label key={p} style={{ font: '400 12.5px Archivo,sans-serif', display: 'flex', gap: '5px', alignItems: 'center' }}><input type="checkbox" checked={f.perms.includes(p)} onChange={(e) => setF({ ...f, perms: e.target.checked ? [...f.perms, p] : f.perms.filter((x) => x !== p) })} />{p}</label>)}
          </fieldset>
          <div><button type="submit" style={dark} disabled={busy === 'req' || !f.perms.length || f.reason.length < 10}>Raise request</button></div>
        </form>
      </div>
      <div style={card}>
        <div style={h}>Support access grants</div>
        {!gr ? <Loading err={grErr} retry={reloadGr} /> : <Table label="Support access grants" cols={['Organisation', 'Grantee', 'Permissions', 'Window', 'State', '']}
          empty="No grants." end={endOfList(gr, gr.data.length, gr.data.filter((g) => g.active).length)} rows={gr.data.map((g) => [g.tenantId, g.grantee, <span style={mono}>{(g.permissions ?? []).join(', ')}</span>, <span style={mono}>{t16(g.startsAt)} → {t16(g.expiresAt)}</span>,
            <Pill k={g.active ? 'active' : 'ended'} />, g.active ? <button style={btn} disabled={busy === g.id} onClick={() => void run(g.id, () => client.request('POST', `/v1/platform/access-grants/${g.id}/revoke`, {}), 'Access revoked.')}>Revoke now</button> : null])} />}
      </div>
    </Wrap>
  );
}

// ── Incidents, security events and audit integrity ─────────────────────────────────────────
export function PlatformIncidents({ client, toast }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [inc, reloadInc, incErr] = useLoad<{ data: any[]; truncated: boolean }>(client, '/v1/platform/incidents');
  const [sev, reloadSev, sevErr] = useLoad<{ data: any[] }>(client, '/v1/platform/security-events');
  const [f, setF] = useState({ title: '', severity: 'S3', note: '' });
  const [verify, setVerify] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reloadInc(); return true; } catch (e) { toast(errText(e), 'warn'); return false; } };
  const update = async (id: string, status: string) => {
    const note = await ask({ title: `Mark the incident as ${status}?`, consequence: 'The note is added to the incident’s history.', confirmLabel: `Mark as ${status}`, reason: { label: 'What was done' } });
    if (note != null) void run(() => client.request('POST', `/v1/platform/incidents/${id}/update`, { status, note }), 'Incident updated.');
  };
  const NEXT: Record<string, string> = { open: 'mitigated', mitigated: 'resolved' };
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '10px', alignItems: 'baseline' }}>
          <div style={h}>Incidents</div>
          <button style={btn} onClick={() => client.request<any>('GET', '/v1/platform/audit/verify').then((r) => setVerify(r.ok ? `Audit chain verified: ${r.seals} seals covering ${r.events} events intact.` : `Audit chain FAILED at seal ${r.brokenSealId}: ${r.reason}. Escalate as S1.`), (e) => setVerify(errText(e)))}>Verify audit chain</button>
        </div>
        {verify ? <div role="status" style={{ ...sub, marginTop: '8px' }}>{verify}</div> : null}
        {!inc ? <Loading err={incErr} retry={reloadInc} /> : <Table label="Incidents" cols={['Opened', 'Severity', 'Title', 'Status', 'Latest', '']} empty="No incidents recorded." end={endOfList(inc, inc.data.length, inc.data.filter((i) => i.status !== 'resolved').length)}
          rows={inc.data.map((i) => [<span style={mono}>{t16(i.openedAt)}</span>, <Pill k={i.severity} />, i.title, <Pill k={i.status} />,
            <span style={sub}>{(i.timeline ?? []).at(-1)?.body ?? '—'}</span>,
            NEXT[i.status] ? <button style={btn} onClick={() => update(i.id, NEXT[i.status]!)}>Mark {NEXT[i.status]}</button> : null])} />}
        <form onSubmit={(e) => { e.preventDefault(); void run(() => client.request('POST', '/v1/platform/incidents', f), 'Incident opened.').then((done) => { if (done) setF({ title: '', severity: 'S3', note: '' }); }); }}
          style={{ marginTop: '14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '10px', alignItems: 'end' }}>
          <label style={{ ...lbl, gridColumn: 'span 2' }}>Title<input style={input} required minLength={5} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label style={lbl}>Severity<select style={input} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>{['S1', 'S2', 'S3', 'S4'].map((s) => <option key={s}>{s}</option>)}</select></label>
          <label style={{ ...lbl, gridColumn: '1 / -1' }}>What is happening and who is affected<input style={input} required minLength={10} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <div><button type="submit" style={dark}>Open incident</button></div>
        </form>
      </div>
      <div style={card}>
        <div style={h}>Security events</div>
        <div style={sub}>Client addresses are stored as keyed hashes. Thresholds raise alerts automatically; this list is the evidence trail.</div>
        {!sev ? <Loading err={sevErr} retry={reloadSev} /> : <Table label="Security events" cols={['When', 'Severity', 'Event', 'User', 'Organisation', 'Source']} empty="No security events."
          rows={sev.data.slice(0, 100).map((e) => [<span style={mono}>{t16(e.at)}</span>, <Pill k={e.severity} />, e.kind, e.userId ?? '—', e.tenantId ?? '—', <span style={mono}>{e.source ? String(e.source).slice(0, 10) : '—'}</span>])} />}
      </div>
    </Wrap>
  );
}

// ── Accounts: suspend and re-activate (C.9.1, C91-CON-01) ──────────────────────────────────
// Before C.9.1 suspension existed only in the API and re-activation not at all (a database edit). Both need a reason,
// are audited and recorded as security events; a suspended person's sessions are revoked and they sign in again later.
export function PlatformAccounts({ client, toast, userId }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [users, reload, err] = useLoad<{ data: any[] }>(client, '/v1/platform/users');
  const [q, setQ] = useState('');
  const act = async (u: any, verb: 'suspend' | 'reactivate') => {
    const reason = await ask({ title: `${verb === 'suspend' ? 'Suspend' : 'Re-activate'} ${u.email}?`, danger: verb === 'suspend', confirmLabel: verb === 'suspend' ? 'Suspend account' : 'Re-activate account',
      consequence: verb === 'suspend' ? 'Every session of this person ends immediately.' : 'The person can sign in again.', reason: { label: 'Reason', hint: 'Kept in the audit log.', min: 10 } });
    if (reason == null) return;
    try { await client.request('POST', `/v1/platform/users/${u.id}/${verb}`, { reason }); toast(verb === 'suspend' ? `${u.email} suspended; sessions revoked.` : `${u.email} re-activated.`); reload(); }
    catch (e) { toast(errText(e), 'warn'); }
  };
  const rows = (users?.data ?? []).filter((u) => !q || `${u.email} ${u.displayName ?? ''} ${(u.roles ?? []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={h}>Accounts</div>
        <div style={sub}>Suspend a compromised account at once, or re-activate one after checking with the person. Both need a reason and are audited.</div>
        <label style={{ ...lbl, marginTop: '10px', maxWidth: '360px' }}>Find by e-mail, name or organisation<input style={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {!users ? <Loading err={err} retry={reload} /> : <Table label="Accounts" cols={['Account', 'Organisations and roles', 'Status', '']} empty={q ? 'No account matches.' : 'No accounts.'}
          rows={rows.slice(0, 200).map((u) => [<span><b>{u.displayName ?? '—'}</b><br /><span style={mono}>{u.email}</span></span>,
            <span style={sub}>{(u.roles ?? []).join(', ') || '—'}</span>, <Pill k={u.disabled ? 'suspended' : 'active'} />,
            u.id === userId ? <span style={sub}>you</span>
              : <button style={btn} aria-label={`${u.disabled ? 'Re-activate' : 'Suspend'} ${u.email}`} onClick={() => void act(u, u.disabled ? 'reactivate' : 'suspend')}>{u.disabled ? 'Re-activate' : 'Suspend'}</button>])} />}
      </div>
    </Wrap>
  );
}

// ── Territories (versioned regional configuration) ─────────────────────────────────────────
export function PlatformTerritories({ client, toast }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [list, reload, err] = useLoad<{ data: any[] }>(client, '/v1/territories');
  const [code, setCode] = useState<string | null>(null);
  const [hist, reloadHist, histErr] = useLoad<any>(client, code ? `/v1/platform/territories/${code}/history` : null);
  const activate = async (c: string) => {
    const reason = await ask({ title: `Ask for ${c} to go live?`, consequence: 'A second administrator must approve it before anything changes.', confirmLabel: 'Request activation', reason: { label: 'Why should this territory go live?', min: 10 } });
    if (reason == null) return;
    try { await client.request('POST', '/v1/platform/approvals', { kind: 'territory_activate', territoryCode: c, reason }); toast('Activation requested. A second administrator must approve it under Approvals.'); reload(); reloadHist(); }
    catch (e) { toast(errText(e), 'warn'); }
  };
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={h}>Territories</div>
        <div style={sub}>Currency, time zone, tax and emission factor per territory. Every change is a version with a reason. Values come from cited sources and are not legal or tax advice.</div>
        {!list ? <Loading err={err} retry={reload} /> : <Table label="Territories" cols={['Code', 'Territory', 'Status', 'Currency', 'Time zone', 'VAT', 'Emission factor', 'Version', '']} empty="No territories."
          rows={list.data.map((t) => [<b>{t.code}</b>, t.name, <Pill k={t.status} />, t.currency, <span style={mono}>{t.timezone} (UTC{t.utcOffsetHours == null ? ' —' : t.utcOffsetHours >= 0 ? `+${t.utcOffsetHours}` : t.utcOffsetHours})</span>,
            <span>{(t.vatRate * 100).toFixed(2)}%{t.vatVerified ? '' : <span style={{ ...sub, display: 'block' }}>not verified</span>}</span>, <span style={mono}>{t.emissionFactorId ?? '—'}</span>, `v${t.configVersion}`,
            <button style={btn} aria-expanded={code === t.code} onClick={() => setCode(code === t.code ? null : t.code)}>{code === t.code ? 'Hide history' : 'History'}</button>])} />}
      </div>
      {code ? (
        <div style={card}>
          <div style={h}>{code} · configuration history</div>
          {!hist ? <Loading err={histErr} retry={reloadHist} /> : (
            <>
              <div style={{ ...sub, marginTop: '8px' }}>{hist.readiness.length ? <>Not ready to go live: {hist.readiness.join('; ')}.</> : hist.territory.status === 'active' ? 'Active.' : 'Ready for activation.'}</div>
              {hist.territory.status === 'planned' && !hist.readiness.length ? <button style={{ ...dark, marginTop: '10px' }} onClick={() => void activate(code)}>Request activation</button> : null}
              <Table label={`${code} versions`} cols={['Version', 'When', 'By', 'Reason', 'Currency / VAT / factor']} empty="No versions."
                rows={hist.versions.map((v: any) => [`v${v.version}`, <span style={mono}>{t16(v.changedAt)}</span>, v.changedBy ?? 'migration', v.reason,
                  <span style={mono}>{v.snapshot.currency} · {(Number(v.snapshot.vat_rate_bps) / 100).toFixed(2)}% · {v.snapshot.emission_factor_id ?? '—'}</span>])} />
            </>
          )}
        </div>
      ) : null}
    </Wrap>
  );
}

// ── Integrations and background jobs ──────────────────────────────────────────────────────
export function PlatformIntegrations({ client }: ConsoleProps) {
  const [ints, reloadInts, iErr] = useLoad<{ data: any[] }>(client, '/v1/platform/integrations');
  const [jobs, reloadJobs, jErr] = useLoad<{ data: any[]; truncated: boolean }>(client, '/v1/platform/jobs?state=dead,queued');
  const [reg, reloadReg, rErr] = useLoad<{ data: any[] }>(client, '/v1/integrations/register');
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Integration verification register</div>
        <div style={sub}>Levels: planned → synthetic contract tested → official specification reviewed → vendor sandbox tested → real equipment verified → approved for production. Production deployments enable only approved integrations.</div>
        {!reg ? <Loading err={rErr} retry={reloadReg} /> : <Table label="Integration verification register" cols={['Integration', 'Method', 'Level', 'Evidence', 'Blocker']} empty="No integrations registered."
          rows={reg.data.map((x) => [<b>{x.name}</b>, <span style={sub}>{x.method}{x.readOnly ? ' · read-only' : ''}</span>, <Pill k={x.productionAllowed ? 'approved' : x.level === 'planned' ? 'planned' : 'pending'}>{String(x.levelLabel).toUpperCase()}</Pill>, <span style={sub}>{x.evidence}</span>, <span style={sub}>{x.blocker ?? '—'}</span>])} />}
      </div>
      <div style={card}>
        <div style={h}>Vendor connections</div>
        <div style={sub}>Read-only energy connectors across organisations. Credentials are referenced by name and never shown. Connectors waiting for an official specification cannot be enabled in production.</div>
        {!ints ? <Loading err={iErr} retry={reloadInts} /> : <Table label="Vendor connections" cols={['Organisation', 'Adapter', 'Mode', 'Status', 'Last success', 'Failures', 'Last error']} empty="No vendor connections registered."
          rows={ints.data.map((c) => [c.tenant, <span style={mono}>{c.adapter}</span>, c.mode, <Pill k={c.enabled ? 'active' : 'ended'}>{String(c.status).toUpperCase()}</Pill>, <span style={mono}>{t16(c.lastSuccessAt)}</span>, String(c.consecutiveFailures), <span style={sub}>{c.lastError ?? '—'}</span>])} />}
      </div>
      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}><div style={h}>Dead and waiting background jobs</div><button style={btn} onClick={reloadJobs}>Refresh</button></div>
        {!jobs ? <Loading err={jErr} retry={reloadJobs} /> : <Table label="Background jobs" cols={['Job', 'Kind', 'State', 'Attempts', 'Run at', 'Last error']} empty="No dead or waiting jobs." end={jobs.truncated ? `More than ${jobs.data.length} jobs are dead or waiting. The dead ones are listed first.` : null}
          rows={jobs.data.map((j) => [`#${j.id}`, <span style={mono}>{j.kind}</span>, <Pill k={j.state} />, `${j.attempts}/${j.maxAttempts}`, <span style={mono}>{t16(j.runAt)}</span>, <span style={sub}>{j.lastError ?? '—'}</span>])} />}
      </div>
    </Wrap>
  );
}

// ── Payment reconciliation (charge operator) ───────────────────────────────────────────────
export function PaymentReconciliation({ client, tenants = [], toast }: ConsoleProps) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [date, setDate] = useState(new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  const [r, reload, err] = useLoad<any>(client, tenantId ? `/v1/payments/reconciliation?date=${date}&tenantId=${tenantId}` : null);
  const ex = r ? reconExceptions(r as ReconReport) : [];
  return (
    <Wrap>
      <div style={card}>
        <div style={h}>Payment reconciliation</div>
        <div style={sub}>Compares Tropos payments and refunds with the provider's settlement records for one day. Exceptions need a person to resolve them; nothing is corrected automatically. Live payments are disabled in this environment.</div>
        <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'end' }}>
          {tenants.length > 1 ? <label style={lbl}>Organisation<select style={input} value={tenantId} onChange={(e) => setTenantId(e.target.value)}>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label> : null}
          <label style={lbl}>Settlement day<input style={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <button style={btn} onClick={reload}>Run</button>
        </div>
        {!tenantId ? <div style={{ ...sub, marginTop: '12px' }}>No organisation with refund rights.</div> : !r ? <Loading err={err} retry={reload} /> : (
          <>
            {err ? <Loading err={`the comparison below is from before. ${err}`} retry={reload} /> : null}
            <div style={{ marginTop: '12px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <Pill k={r.balanced ? 'balanced' : 'exceptions'} />
              <span style={sub}>Provider <span style={mono}>{r.provider}</span>{r.simulated ? ' (sandbox)' : ''} · {r.matched} matched · {ex.length} exception{ex.length === 1 ? '' : 's'}</span>
            </div>
            <Table label="Reconciliation exceptions" cols={['Exception', 'Reference', 'Tropos', 'Provider', 'What to do']} empty="No exceptions for this day."
              rows={ex.map((x) => [x.kind, <span style={mono}>{x.reference}</span>, x.tropos != null ? x.tropos.toFixed(2) : '—', x.provider != null ? x.provider.toFixed(2) : '—', <span style={sub}>{x.action}</span>])} />
          </>
        )}
      </div>
      {tenantId ? <ReconCases key={tenantId} client={client} tenantId={tenantId} toast={toast} /> : null}
    </Wrap>
  );
}

/** Payments whose provider outcome is unknown, and their reconciliation cases (Phase 6.2 §11). The API enforces every
 *  rule (provider evidence only, matching amount and currency, four eyes, applied once); this screen explains them. */
function ReconCases({ client, tenantId, toast }: { client: ConsoleProps['client']; tenantId: string; toast: ConsoleProps['toast'] }) {
  const [ask, question] = useAsk();
  const [u, reloadU, errU] = useLoad<{ data: any[]; note: string }>(client, `/v1/payments/unconfirmed?tenantId=${tenantId}`);
  const [cases, reloadC, errC] = useLoad<{ data: any[]; truncated: boolean }>(client, `/v1/payments/recon-cases?tenantId=${tenantId}`);
  const [open, setOpen] = useState<string | null>(null);
  const [k, reloadK] = useLoad<any>(client, open ? `/v1/payments/recon-cases/${open}` : null);
  const [ev, setEv] = useState({ source: 'provider_settlement_report', providerStatus: 'captured', providerRef: '', amount: '', currency: 'XCD', documentRef: '' });
  const all = () => { reloadU(); reloadC(); reloadK(); };
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); all(); } catch (e) { toast(errText(e), 'warn'); } };
  const hint = k ? resolutionHint(k.state, k.events as CaseEvent[]) : null;
  return (
    <div style={card}>
      {question}
      <div style={h}>Unknown payment outcomes</div>
      <div style={sub}>{u?.note ?? 'The provider may or may not have taken the money. Never retried; no receipt until provider evidence resolves it.'}</div>
      {!u ? <Loading err={errU} retry={reloadU} /> : <Table label="Payments with an unknown outcome" cols={['Payment', 'What', 'Amount', 'Since', '']} empty="No payment with an unknown outcome."
        rows={u.data.map((x) => [<span style={mono}>{x.paymentId}</span>, x.kind, `${(x.amount.amountMinor / 100).toFixed(2)} ${x.amount.currency}`, t16(x.createdAt),
          x.case ? <button style={btn} onClick={() => setOpen(x.case.id)}>Case ({x.case.state})</button> : <button style={btn} onClick={() => void act(async () => { const r: any = await client.request('POST', `/v1/payments/${x.paymentId}/recon-cases`); setOpen(r.id); }, 'Case opened.')}>Open case</button>])} />}
      {!cases ? <Loading err={errC} retry={reloadC} /> : cases.data.length ? <Table label="Reconciliation cases" end={endOfList(cases, cases.data.length, cases.data.filter((c) => c.state !== 'resolved').length)} cols={['Case', 'Payment', 'State', 'Payment status', '']} empty=""
        rows={cases.data.map((c) => [<span style={mono}>{c.id}</span>, <span style={mono}>{c.paymentId}</span>, <Pill k={c.state === 'resolved' ? 'resolved' : c.state === 'escalated' ? 'warning' : 'open'}>{c.state.toUpperCase()}</Pill>, c.paymentStatus, <button style={btn} onClick={() => setOpen(c.id)}>View</button>])} /> : null}
      {k ? (
        <div style={{ marginTop: '14px', borderTop: '1px solid #EFEDE8', paddingTop: '12px' }} aria-label="Reconciliation case">
          <div style={h}>Case <span style={mono}>{k.id}</span> · {k.amount ? `${(k.amount.amountMinor / 100).toFixed(2)} ${k.amount.currency}` : ''} · payment {k.paymentStatus}{k.receiptNumber ? ` · receipt ${k.receiptNumber}` : ''}</div>
          <ol style={{ ...sub, paddingLeft: '18px' }}>{k.events.map((e: CaseEvent, i: number) => <li key={i}>{t16(e.at)} · {caseEventText(e)}{e.actorIsYou ? ' (you)' : ''}</li>)}</ol>
          {k.state !== 'resolved' ? (<>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
              <button style={btn} onClick={() => void act(() => client.request('POST', `/v1/payments/recon-cases/${k.id}/lookup`), 'Provider searched; the result is recorded as evidence.')}>Search provider by our references</button>
              {k.state === 'open' ? <button style={btn} onClick={async () => { const reason = await ask({ title: 'Escalate this case to the provider?', confirmLabel: 'Escalate', reason: { label: 'Why it needs the provider', min: 10 } }); if (reason != null) void act(() => client.request('POST', `/v1/payments/recon-cases/${k.id}/escalate`, { reason }), 'Escalated.'); }}>Escalate</button> : null}
              <button style={hint?.canResolve ? dark : btn} disabled={!hint?.canResolve} onClick={async () => { const note = await ask({ title: `Resolve this case as ${hint!.resolution!.replace(/_/g, ' ')}?`, consequence: hint!.reason, confirmLabel: 'Resolve case', reason: { label: 'Note for the record', min: 10 } }); if (note != null) void act(() => client.request('POST', `/v1/payments/recon-cases/${k.id}/resolve`, { resolution: hint!.resolution, note }), 'Case resolved.'); }}>Resolve</button>
            </div>
            <div style={{ ...sub, marginTop: '6px' }}>{hint?.reason}</div>
            <form onSubmit={(e) => { e.preventDefault(); void act(() => client.request('POST', `/v1/payments/recon-cases/${k.id}/evidence`, { source: ev.source, providerStatus: ev.providerStatus, documentRef: ev.documentRef,
              ...(ev.providerRef ? { providerRef: ev.providerRef } : {}), ...(ev.amount ? { amountMinor: Math.round(Number(ev.amount) * 100), currency: ev.currency } : {}) }), 'Evidence recorded.'); }}
              style={{ marginTop: '10px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '8px', alignItems: 'end' }}>
              <label style={lbl}>Evidence from<select style={input} value={ev.source} onChange={(e) => setEv({ ...ev, source: e.target.value })}><option value="provider_settlement_report">Provider settlement report</option><option value="provider_portal_record">Provider portal record</option><option value="signed_webhook">Signed provider webhook</option></select></label>
              <label style={lbl}>Provider says<select style={input} value={ev.providerStatus} onChange={(e) => setEv({ ...ev, providerStatus: e.target.value })}>{['captured', 'declined', 'not_found', 'unknown'].map((x) => <option key={x}>{x}</option>)}</select></label>
              <label style={lbl}>Provider reference<input style={input} value={ev.providerRef} onChange={(e) => setEv({ ...ev, providerRef: e.target.value })} /></label>
              <label style={lbl}>Amount<input style={input} inputMode="decimal" value={ev.amount} onChange={(e) => setEv({ ...ev, amount: e.target.value })} /></label>
              <label style={lbl}>Currency<input style={input} value={ev.currency} onChange={(e) => setEv({ ...ev, currency: e.target.value.toUpperCase() })} maxLength={3} /></label>
              <label style={lbl}>Document or record id<input style={input} required minLength={3} value={ev.documentRef} onChange={(e) => setEv({ ...ev, documentRef: e.target.value })} /></label>
              <button style={btn} type="submit">Record evidence</button>
            </form>
          </>) : null}
        </div>) : null}
    </div>
  );
}

// ── Subscriptions and licensed quantities (platform admin) ─────────────────────────────────
const UNITS = ['site', 'charger', 'vehicle', 'asset', 'user'] as const;
export function PlatformSubscriptions({ client, toast }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [list, reload, err] = useLoad<{ data: any[] }>(client, '/v1/platform/subscriptions');
  const [plans, reloadPlans, plansErr] = useLoad<{ data: any[] }>(client, '/v1/plans/catalogue');
  const [edit, setEdit] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({ planId: '', billingPeriod: 'monthly', trialDays: '', agreementRef: '', reason: '' });
  const [lim, setLim] = useState<Record<string, string>>({});
  const open = (row: any) => {
    setEdit(row.tenantId);
    setF({ planId: row.plan?.id ?? '', billingPeriod: row.subscription?.billingPeriod ?? 'monthly', trialDays: '', agreementRef: row.subscription?.agreementRef ?? '', reason: '' });
    setLim(Object.fromEntries(row.usage.map((u: any) => [u.unit, u.licensed == null ? '' : String(u.licensed)])));
  };
  const save = async () => {
    const limits = Object.fromEntries(Object.entries(lim).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, v.trim() === 'unlimited' ? 'unlimited' : Number(v)]));
    if (Object.values(limits).some((v) => v !== 'unlimited' && (!Number.isInteger(v) || (v as number) < 0))) { toast('Licensed quantities must be whole numbers or "unlimited".', 'warn'); return; }
    if (await ask({ title: `Replace the subscription of ${list?.data.find((r) => r.tenantId === edit)?.name ?? edit}?`, consequence: 'The previous subscription is kept as history.', confirmLabel: 'Replace subscription' }) == null) return;
    try {
      await client.request('POST', '/v1/platform/subscriptions', { tenantId: edit, planId: f.planId, billingPeriod: f.billingPeriod, ...(f.trialDays ? { trialDays: Number(f.trialDays) } : {}), ...(f.agreementRef ? { agreementRef: f.agreementRef } : {}), limits, reason: f.reason });
      toast('Subscription saved.'); setEdit(null); reload();
    } catch (e) { toast(errText(e), 'warn'); }
  };
  const status = async (id: string, to: string) => {
    const reason = await ask({ title: to === 'active' ? 'Activate this subscription?' : 'Mark this subscription as past due?', consequence: 'Existing operations and records are never suspended by this.', confirmLabel: to === 'active' ? 'Activate' : 'Mark past due', reason: { label: 'Reason', min: 10 } });
    if (reason == null) return;
    try { await client.request('POST', `/v1/platform/subscriptions/${id}/status`, { status: to, reason }); toast('Subscription updated.'); reload(); } catch (e) { toast(errText(e), 'warn'); }
  };
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={h}>Subscriptions and licensed quantities</div>
        <div style={sub}>No prices are held in Tropos; commercial terms live in REAP agreements. New sites and chargers beyond a licence are refused in production; existing operations and records are never suspended by this screen.</div>
        {!list ? <Loading err={err} retry={reload} /> : <Table label="Subscriptions" cols={['Organisation', 'Plan', 'Status', 'Usage / licensed', '']} empty="No customer organisations."
          rows={list.data.map((r) => [<span><b>{r.name}</b><span style={{ ...sub, display: 'block' }}>{r.billingClass === 'internal' ? 'Internal (unlimited)' : r.tenantId}</span></span>,
            r.plan?.name ?? '—',
            r.subscription ? <span><Pill k={r.subscription.status === 'active' ? 'active' : r.subscription.status === 'trial' ? 'planned' : 'pending'}>{String(r.subscription.status).toUpperCase()}</Pill>{r.subscription.trialDaysLeft != null ? <span style={{ ...sub, display: 'block' }}>{r.subscription.trialDaysLeft} trial days left</span> : null}</span> : <span style={sub}>{r.billingClass === 'internal' ? '—' : 'No subscription'}</span>,
            <span style={mono}>{r.usage.map((u: any) => `${u.unit} ${u.used}/${u.licensed ?? '—'}`).join(' · ')}</span>,
            r.billingClass === 'internal' ? null : <span style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}><button style={btn} onClick={() => open(r)}>{r.subscription ? 'Change' : 'Create'}</button>
              {r.subscription && r.subscription.status !== 'active' ? <button style={btn} onClick={() => void status(r.subscription.id, 'active')}>Activate</button> : null}
              {r.subscription && r.subscription.status === 'active' ? <button style={btn} onClick={() => void status(r.subscription.id, 'past_due')}>Mark past due</button> : null}</span>])} />}
      </div>
      {edit ? (
        <div style={card}>
          <div style={h}>{edit} · subscription</div>
          <form onSubmit={(e) => { e.preventDefault(); void save(); }} style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '10px', alignItems: 'end' }}>
            <label style={lbl}>Plan<select style={input} required value={f.planId} onChange={(e) => setF({ ...f, planId: e.target.value })}><option value="">Choose…</option>{(plans?.data ?? []).filter((p) => p.id !== 'internal').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{plansErr && !plans ? <span role="alert">The plans could not be loaded. {plansErr} <button type="button" style={btn} onClick={reloadPlans}>Try again</button></span> : null}</label>
            <label style={lbl}>Billing period<select style={input} value={f.billingPeriod} onChange={(e) => setF({ ...f, billingPeriod: e.target.value })}>{['monthly', 'quarterly', 'annual', 'agreement'].map((x) => <option key={x}>{x}</option>)}</select></label>
            <label style={lbl}>Trial days (optional)<input style={input} type="number" min={1} max={90} value={f.trialDays} onChange={(e) => setF({ ...f, trialDays: e.target.value })} /></label>
            <label style={lbl}>Agreement reference<input style={input} value={f.agreementRef} onChange={(e) => setF({ ...f, agreementRef: e.target.value })} /></label>
            {UNITS.map((u) => <label key={u} style={lbl}>Licensed {u}s<input style={input} placeholder="number or unlimited" value={lim[u] ?? ''} onChange={(e) => setLim({ ...lim, [u]: e.target.value })} /></label>)}
            <label style={{ ...lbl, gridColumn: '1 / -1' }}>Reason (order form, agreement or change request)<input style={input} required minLength={10} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
            <div style={{ display: 'flex', gap: '6px' }}><button type="submit" style={dark}>Save subscription</button><button type="button" style={btn} onClick={() => setEdit(null)}>Cancel</button></div>
          </form>
        </div>
      ) : null}
    </Wrap>
  );
}

// ── Charger transactions needing review (operator) ─────────────────────────────────────────
export function CsmsReview({ client, toast }: ConsoleProps) {
  const [ask, question] = useAsk();
  const [all, setAll] = useState(false);
  const [list, reload, err] = useLoad<{ data: any[]; truncated: boolean }>(client, `/v1/csms/transactions?status=${all ? 'all' : 'review'}`);
  const resolve = async (id: string) => {
    const note = await ask({ title: 'Resolve this transaction?', confirmLabel: 'Resolve', reason: { label: 'What was checked and decided', hint: 'Kept in the audit log.', min: 10 } });
    if (note == null) return;
    try { await client.request('POST', `/v1/csms/transactions/${id}/resolve`, { note }); toast('Resolved.'); reload(); } catch (e) { toast(errText(e), 'warn'); }
  };
  const REASON: Record<string, string> = { unmatched: 'No Tropos session (local start or missed start) — not billed', energy_mismatch: 'Billed energy differs from the charger meter', stale: 'Open transaction silent for 6 h', recovered: 'Completed from charger meter values after reconnecting', matched: 'Matched', resolved: 'Resolved', pending: 'Pending' };
  return (
    <Wrap>
      {question}
      <div style={card}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '10px', alignItems: 'baseline' }}>
          <div style={h}>Charger transactions</div>
          <label style={{ ...sub, display: 'flex', gap: '6px', alignItems: 'center' }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show all, not only those needing review</label>
        </div>
        <div style={sub}>Transactions reported by the charging system. Nothing here is billed or corrected automatically; resolving records your decision in the audit log.</div>
        {!list ? <Loading err={err} retry={reload} /> : <Table label="Charger transactions" cols={['Last event', 'Charger / connector', 'Transaction', 'Energy', 'Reconciliation', '']} empty={all ? 'No transactions.' : 'Nothing needs review.'} end={endOfList(list, list.data.length, list.data.filter((t) => ['unmatched', 'energy_mismatch', 'stale'].includes(t.reconciliation)).length)}
          rows={list.data.map((t) => [<span style={mono}>{t16(t.lastEventAt)}</span>, <span>{t.chargerId}<span style={{ ...sub, display: 'block' }}>connector {t.connectorNo ?? '—'}</span></span>,
            <span style={mono}>{t.csmsTxId ?? 'awaiting id'}{t.sessionId ? <span style={{ ...sub, display: 'block' }}>session {t.sessionId}</span> : null}</span>,
            t.energyWh == null ? '—' : `${(t.energyWh / 1000).toFixed(2)} kWh`,
            <span><Pill k={['unmatched', 'energy_mismatch', 'stale'].includes(t.reconciliation) ? 'pending' : 'approved'}>{String(t.reconciliation).replace('_', ' ').toUpperCase()}</Pill><span style={{ ...sub, display: 'block' }}>{t.note ?? REASON[t.reconciliation] ?? ''}</span></span>,
            ['unmatched', 'energy_mismatch', 'stale'].includes(t.reconciliation) ? <button style={btn} onClick={() => void resolve(t.id)}>Resolve</button> : null])} />}
      </div>
    </Wrap>
  );
}

/**
 * Publicly reported charging infrastructure (Phase 6.7.3). Context only, kept apart from the three kinds of charger
 * Operations shows elsewhere:
 *   1. REAP-owned or managed chargers  Chargers screen; OCPP control there, with confirmation;
 *   2. third-party public listings     this screen; read-only, never manageable, no start, payment, reservation or command;
 *   3. simulated demonstration chargers sandbox data, labelled as such on the Chargers screen.
 * Status is as last reported to a public directory, not live availability.
 */
export function PublicChargingContext({ client }: ConsoleProps) {
  const [connector, setConnector] = useState('');
  const [d, reload, err] = useLoad<{ items: any[]; withheld: number; attribution: string; note: string; source: { licenceStatus: string; verification: string } }>(client, `/v1/public-data/charging-sites?territory=GD${connector ? `&connector=${encodeURIComponent(connector)}` : ''}`);
  return (
    <Wrap>
      <div style={card}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '10px', alignItems: 'baseline' }}>
          <div style={h}>Public charging context · Grenada</div>
          <span style={pill('#EEF1FE', '#2B54D8')}>THIRD-PARTY · READ-ONLY</span>
        </div>
        <div style={sub}>Charging locations reported by others to a public directory (Open Charge Map). They are not REAP assets and cannot be managed, started, priced, reserved or controlled here; REAP-managed chargers are on the Chargers screen. Status is as last reported, not live availability.</div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'end', marginTop: '12px' }}>
          <label style={lbl}>Connector<select value={connector} onChange={(e) => setConnector(e.target.value)} style={input}>
            <option value="">All</option>{['Type 2', 'CCS', 'CHAdeMO', 'Type 1', 'Tesla', 'Domestic', 'Other'].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          <button style={btn} onClick={reload}>Refresh</button>
        </div>
        {!d ? <Loading err={err} retry={reload} /> : (
          <>
            <Table label="Third-party public charging listings" cols={['Listing', 'Connectors', 'Reported status', 'Last verified', 'Data provider and licence']}
              empty={d.withheld ? `No listing is cleared for display. ${d.withheld} held back until their data provider's licence is confirmed.` : `No listing is cleared for display. Source licence: ${d.source.licenceStatus.toUpperCase()} (${d.source.verification}); listings appear once it has been reviewed.`}
              rows={d.items.map((x) => [
                <><div style={{ font: '600 12.5px Archivo,sans-serif' }}>{x.name ?? 'Unnamed listing'}</div><div style={mono}>{x.id} · {x.town ?? '—'}</div></>,
                (x.connectors ?? []).length ? (x.connectors as any[]).map((c) => `${c.family}${c.powerKw != null ? ` ${c.powerKw} kW` : ''}${c.quantity ? ` ×${c.quantity}` : ''}`).join(', ') : '—',
                x.reportedStatus === 'reported_operational' ? 'Reported working (not live)' : x.reportedStatus === 'reported_not_operational' ? 'Reported not working (not live)' : 'Unknown',
                <>{t16(x.lastVerified).slice(0, 10)}{x.freshness !== 'fresh' ? <> <Pill k="warning">{x.freshness === 'stale' ? 'STALE' : 'NEVER VERIFIED'}</Pill></> : null}</>,
                `${x.dataProvider?.title ?? '—'}${x.dataProvider?.licence ? ` (${x.dataProvider.licence})` : ''}`,
              ])} />
            {d.items.length && d.withheld ? <div style={sub}>{d.withheld} further listing{d.withheld === 1 ? ' is' : 's are'} held back until their data provider's licence is confirmed.</div> : null}
            <div style={{ ...sub, marginTop: '10px' }}>{d.attribution}</div>
          </>
        )}
      </div>
    </Wrap>
  );
}


/**
 * Fleet vehicle registration (Phase C.2.2D, C2-WF-01): one vehicle at a time, or a CSV file checked first and then
 * imported in full or not at all. Core enforces permissions, duplicates and the licensed vehicle count; this panel
 * shows Core's answer (including line-numbered CSV problems) and never claims telematics that are not connected.
 */
export function FleetVehicleOnboarding({ client, toast, tenantId }: ConsoleProps) {
  const [depts, reloadDepts, deptsErr] = useLoad<{ data: { id: string; name: string; tenantId?: string }[] }>(client, tenantId ? '/v1/departments' : null);
  const empty = { plate: '', make: '', model: '', batteryKwh: '', inlet: 'CCS2', kmPerKwh: '', vin: '', departmentId: '' };
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState('');
  const [report, setReport] = useState<{ rows: number; valid: number; created: number; dryRun: boolean; errors: { line: number; message: string }[] } | null>(null);
  if (!tenantId) return null;
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const register = async () => {
    setBusy(true);
    try {
      await client.request('POST', '/v1/fleet/vehicles', { tenantId, plate: f.plate, make: f.make, model: f.model, batteryKwh: decimal(f.batteryKwh), inlet: f.inlet,
        ...(f.kmPerKwh ? { kmPerKwh: decimal(f.kmPerKwh) } : {}), ...(f.vin ? { vin: f.vin } : {}), ...(f.departmentId ? { departmentId: f.departmentId } : {}) });
      toast(`${f.plate.toUpperCase()} registered. No telematics connected yet: battery level and range show as unavailable.`);
      setF(empty);
    } catch (e) { toast(errText(e), 'warn'); } finally { setBusy(false); }
  };
  const runImport = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const r = await client.request<any>('POST', '/v1/fleet/vehicles/import', { tenantId, csv, dryRun });
      setReport(r);
      if (!dryRun) toast(`${r.created} vehicles imported.`);
    } catch (e: any) {
      const b = e?.details ?? null; // 422: the line-numbered report
      if (b && Array.isArray(b.errors)) setReport(b); else toast(errText(e), 'warn');
    } finally { setBusy(false); }
  };
  const battery = decimal(f.batteryKwh), kmPerKwh = decimal(f.kmPerKwh), badBattery = f.batteryKwh.trim() !== '' && !(battery != null && battery >= 5 && battery <= 250), badKm = f.kmPerKwh.trim() !== '' && !(kmPerKwh != null && kmPerKwh >= 2 && kmPerKwh <= 12);
  const ok = f.plate.trim() && f.make.trim() && f.model.trim() && battery != null && !badBattery && !badKm;
  return (
    <Wrap>
      <div style={card} role="region" aria-labelledby="fleet-reg-h">
        <div id="fleet-reg-h" style={h}>Register a vehicle</div>
        <div style={sub}>Checked by Tropos Core: plate and VIN must be unique, the department must be yours, and the vehicle must fit your licensed vehicle count. A new vehicle has no telematics until a connection is set up with consent.</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '10px', marginTop: '12px' }}>
          <label style={lbl}>Plate<input style={input} value={f.plate} onChange={set('plate')} maxLength={16} /></label>
          <label style={lbl}>Make<input style={input} value={f.make} onChange={set('make')} maxLength={40} /></label>
          <label style={lbl}>Model<input style={input} value={f.model} onChange={set('model')} maxLength={60} /></label>
          <label style={lbl}>Battery (kWh)<input style={input} inputMode="decimal" value={f.batteryKwh} onChange={set('batteryKwh')} /></label>
          <label style={lbl}>Charging inlet<select style={input} value={f.inlet} onChange={set('inlet')}>{['CCS2', 'CCS1', 'Type 2', 'CHAdeMO', 'CHAdeMO+Type2', 'GBT', 'NACS'].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label style={lbl}>Efficiency (km/kWh, optional)<input style={input} inputMode="decimal" value={f.kmPerKwh} onChange={set('kmPerKwh')} /></label>
          <label style={lbl}>VIN (optional)<input style={input} value={f.vin} onChange={set('vin')} maxLength={17} /></label>
          <label style={lbl}>Department<select style={input} value={f.departmentId} onChange={set('departmentId')}><option value="">None</option>{(depts?.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        </div>
        {!depts && deptsErr ? <div role="alert" style={{ ...sub, color: 'var(--tp-color-danger-text)', marginTop: '10px' }}>Your departments could not be loaded ({deptsErr}). A vehicle that is registered now would have none. <button type="button" style={{ ...btn, marginLeft: '8px' }} onClick={reloadDepts}>Try again</button></div> : null}
        {badBattery || badKm ? <div role="alert" style={{ ...sub, color: 'var(--tp-color-danger-text)', marginTop: '10px' }}>{badBattery ? 'Battery: a number from 5 to 250, with a point for decimals. ' : ''}{badKm ? 'Efficiency: a number from 2 to 12, with a point for decimals.' : ''}</div> : null}
        <div style={{ marginTop: '12px' }}><button style={dark} disabled={!ok || busy} onClick={register}>Register vehicle</button></div>
      </div>
      <div style={card} role="region" aria-labelledby="fleet-csv-h">
        <div id="fleet-csv-h" style={h}>Import vehicles from CSV</div>
        <div style={sub}>Columns: plate, make, model, battery_kwh, inlet; optional km_per_kwh, vin, department (name), depot. Check the file first: every problem is listed with its line. Import writes all rows or none.</div>
        <label style={{ ...lbl, marginTop: '10px' }}>CSV file<input type="file" {...chooseAgain} accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { setCsv(await fileText(file)); setReport(null); } }} /></label>
        <label style={{ ...lbl, marginTop: '8px' }}>Or paste<textarea style={{ ...input, height: '90px', padding: '8px', fontFamily: "'JetBrains Mono',monospace" }} value={csv} onChange={(e) => { setCsv(e.target.value); setReport(null); }} /></label>
        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
          <button style={btn} disabled={!csv.trim() || busy} onClick={() => runImport(true)}>Check file</button>
          <button style={dark} disabled={!report || !report.dryRun || report.errors.length > 0 || report.valid === 0 || busy} onClick={() => runImport(false)}>Import {report && report.dryRun && !report.errors.length ? `${report.valid} vehicles` : ''}</button>
        </div>
        {report ? (
          <div role="status" style={{ ...sub, marginTop: '10px' }}>
            {report.errors.length ? <>{report.errors.length} problem{report.errors.length === 1 ? '' : 's'}; nothing was imported.</> : report.dryRun ? <>{report.valid} of {report.rows} rows are valid and ready to import.</> : <>{report.created} vehicles imported.</>}
            {report.errors.length ? <Table label="CSV problems" cols={['Line', 'Problem']} rows={report.errors.map((x) => [String(x.line), x.message])} empty="" /> : null}
          </div>
        ) : null}
      </div>
    </Wrap>
  );
}
