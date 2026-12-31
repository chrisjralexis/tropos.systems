// C.9F.1 Field Manager inside Tropos Energy (ADR-0009 §6): service delegations, dispatch, the review queue and sync
// exceptions. Every list comes from the API, which limits it to the caller's organisations and delegated installations.
// Verification here is supervisor verification of recorded activity only — commissioning acceptance and report approval
// keep their existing Energy controls. Resolving a sync exception records a decision; it never applies the operation.
import { useCallback, useEffect, useState } from 'react';
import { oncePerForm } from '@tropos/api-client';
import { DEFAULT_TIMEZONE, DELEGATION_ACTIVITIES, endOfList, FORM_TEMPLATES, MAX_DELEGATION_DAYS, delegationPeriod, suggestedDelegationDays } from '@tropos/shared';
import { Badge, Button, Card, EmptyState, ErrorState, Field, Input, Notice, Skeleton, TabPanel, Tabs, fmtDate } from '@tropos/ui-web';
import { api, failure, failureOfForm, STATE_TONE, Words, words, type Fetcher, type People, type Tenant, type Toast } from './fieldApi';
import { Dispatch } from './FieldDispatch';
import { Review } from './FieldReview';
import { Instruments } from './FieldInstruments';

type Site = { id: string; tenantId: string; name: string };
type Delegation = { id: string; providerTenantId: string; customerTenantId: string; provider: string | null; customer: string | null; installations: { id: string; name: string | null }[] | null; energySiteIds: string[]; activities: string[]; reference: string | null; effectiveFrom: string; expiresAt: string;
  status: string; state: string; decisionNote: string | null; revokeReason: string | null };
type Exception = { opId: string; tenantId: string; userId: string; visitId: string | null; visit: { title: string; siteName: string } | null; kind: string; result: string; reason: string | null; payload: unknown; clientCreatedAt: string | null; receivedAt: string };

/** Cards below each other; `minmax(0, …)` lets a wide table scroll inside its card instead of widening the page on a phone. */
const stack = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 } as const;

/** `open`: the part of field work the address names (#/field/review), so it can be linked, and Back returns to it (C.10.6). */
export function FieldWorkspace({ fetcher, open, permissions, tenants, sites, toast }: { fetcher: Fetcher; open: string; permissions: string[]; tenants: Tenant[]; sites: Site[]; toast: Toast }) {
  const can = (p: string) => permissions.includes(p);
  const tabs = [
    ...(can('field.dispatch') || can('workorders.write') ? [{ id: 'dispatch', label: 'Dispatch' }] : []),
    ...(can('field.review') ? [{ id: 'review', label: 'Review queue' }, { id: 'exceptions', label: 'Work not saved' }, { id: 'instruments', label: 'Instruments' }] : []),
    ...(can('delegations.manage') || can('delegations.approve') ? [{ id: 'delegations', label: 'Service delegations' }] : []),
  ];
  // Permissions arrive after the first render (a reload, or a link straight to this page): the first allowed tab is worked
  // out each time, so the panel is never empty.
  const tab = tabs.some((t) => t.id === open) ? open : tabs[0]?.id ?? '';
  const setTab = (id: string) => { location.hash = id === tabs[0]?.id ? '#/field' : `#/field/${id}`; };
  if (!tabs.length) return <EmptyState title="No field work permissions">Field work needs a dispatcher, supervisor, service manager or delegation role.</EmptyState>;
  return (
    <div className="tp-root" style={stack}>
      <Tabs items={tabs} value={tab} onChange={setTab} label="Field work" />
      <TabPanel id={tab}>
        {tab === 'dispatch' ? <Dispatch fetcher={fetcher} toast={toast} /> : null}
        {tab === 'review' ? <Review fetcher={fetcher} toast={toast} /> : null}
        {tab === 'exceptions' ? <Exceptions fetcher={fetcher} toast={toast} /> : null}
        {tab === 'instruments' ? <Instruments fetcher={fetcher} tenants={tenants} toast={toast} /> : null}
        {tab === 'delegations' ? <Delegations fetcher={fetcher} tenants={tenants} sites={sites} toast={toast} /> : null}
      </TabPanel>
    </div>
  );
}

/** What a technician's phone sent, in words. Unknown fields are shown rather than hidden. */
const SENT: Record<string, string> = { 'observation.create': 'an observation', 'measurement.create': 'a measurement', 'form.save': 'a form', 'visit.transition': 'a change of the visit\'s status', 'time.record': 'time worked' };
const HIDDEN = new Set(['deviceId', 'documentId', 'instrumentId', 'supersedesId', 'formVersion', 'baseVersion', 'lat', 'lng', 'locationSource']);
function sentLines(payload: unknown): [string, string][] {
  const show = (v: unknown): string => (typeof v === 'string' ? (/^\d{4}-\d\d-\d\dT/.test(v) ? fmtDate(v, { time: true }) : words(v)) : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v));
  const flat = (o: Record<string, unknown>): [string, string][] => Object.entries(o).flatMap(([k, v]) => (v == null || HIDDEN.has(k) ? [] : typeof v === 'object' ? flat(v as Record<string, unknown>)
    : [[Words(k.replace(/([A-Z])/g, ' $1').toLowerCase()), k === 'formKey' ? FORM_TEMPLATES.find((t) => t.key === v)?.title ?? String(v) : show(v)] as [string, string]]));
  return payload && typeof payload === 'object' ? flat(payload as Record<string, unknown>) : [];
}

function Exceptions({ fetcher, toast }: { fetcher: Fetcher; toast: Toast }) {
  const [rows, setRows] = useState<Exception[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [people, setPeople] = useState<People>({});
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const load = useCallback(async () => { try { setErr(''); const r = await api<{ data: Exception[]; people: People; truncated: boolean }>(fetcher, 'GET', '/v1/field/sync/exceptions'); setRows(r.data); setTruncated(r.truncated); setPeople(r.people ?? {}); } catch (e) { setErr(failure(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  const resolve = async (x: Exception, resolution: 'discarded' | 'reentered') => {
    try { await api(fetcher, 'POST', `/v1/field/sync/exceptions/${x.opId}/resolve`, { resolution, note: notes[x.opId] ?? '' }); toast('Your decision is recorded. Tropos did not change the visit.'); }
    catch (e) { toast(failure(e), 'warn'); }
    await load();
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  return (
    <Card title={`Work that was not saved (${rows.length}${truncated ? ' or more' : ''})`} subtitle="A phone sent these after working without a connection, and Tropos could not safely add them to the visit. Nothing was lost: decide what to do with each one.">
      {!rows.length ? <EmptyState title="Everything was saved">Nothing sent from a phone is waiting for a decision.</EmptyState> : null}
      {truncated ? <Notice tone="info">{endOfList({ truncated }, rows.length, rows.length)} Older ones appear when these are decided.</Notice> : null}
      {rows.map((x) => {
        const who = people[x.userId] ?? 'the technician', note = notes[x.opId] ?? '', ready = note.trim().length >= 5;
        return (
          <div key={x.opId} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0', display: 'grid', gap: 6 }}>
            <span><Badge tone={x.result === 'quarantined' ? 'danger' : 'warn'}>{x.result === 'quarantined' ? 'held back' : 'visit had changed'}</Badge> <strong>{Words(SENT[x.kind] ?? words(x.kind))}</strong> from {who} · {x.visit ? `${x.visit.title}, ${x.visit.siteName}` : 'visit —'}</span>
            <span>{x.result === 'quarantined' ? `When this arrived, ${who} was no longer allowed to work on this visit (for example, the visit was given to somebody else, or the customer ended the approval).` : `While ${who} was offline, the visit was changed in Tropos, so this no longer fitted.`}</span>
            <span style={{ color: 'var(--tp-color-text-muted)', fontSize: 12.5 }}>{x.clientCreatedAt ? `Recorded ${fmtDate(x.clientCreatedAt, { time: true })} · ` : ''}arrived {fmtDate(x.receivedAt, { time: true })}{x.reason ? ` · Tropos's reason: ${x.reason}` : ''}</span>
            <div><strong style={{ fontSize: 13 }}>What was sent</strong><ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>{sentLines(x.payload).map(([k, v], i) => <li key={i} style={{ overflowWrap: 'anywhere' }}>{k}: {v}</li>)}</ul></div>
            <Field label="What you decided, and why" hint={`At least 5 characters. If it is still correct, first have it entered in the visit again${x.result === 'quarantined' ? ' by someone who may work on it' : ''}.`}>{(i) => <Input id={i.id} value={note} onChange={(e) => setNotes({ ...notes, [x.opId]: e.target.value })} />}</Field>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button disabled={!ready} onClick={() => void resolve(x, 'reentered')}>It was entered again</Button>
              <Button disabled={!ready} onClick={() => void resolve(x, 'discarded')}>It is not needed</Button>
            </div>
          </div>);
      })}
    </Card>
  );
}

function Delegations({ fetcher, tenants, sites, toast }: { fetcher: Fetcher; tenants: Tenant[]; sites: Site[]; toast: Toast }) {
  const [rows, setRows] = useState<Delegation[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const approver = new Set(tenants.filter((t) => ['org_admin', 'energy_owner', 'energy_manager'].includes(t.role)).map((t) => t.id));
  const manager = new Set(tenants.filter((t) => ['org_admin', 'service_manager'].includes(t.role)).map((t) => t.id));
  const member = new Set(tenants.map((t) => t.id));
  const load = useCallback(async () => { try { setErr(''); const r = await api<{ data: Delegation[]; truncated: boolean }>(fetcher, 'GET', '/v1/service-delegations'); setRows(r.data); setTruncated(r.truncated); } catch (e) { setErr(failure(e)); } }, [fetcher]);
  useEffect(() => { void load(); }, [load]);
  const post = async (d: Delegation, path: string, body: unknown, done: string) => {
    try { await api(fetcher, 'POST', `/v1/service-delegations/${d.id}/${path}`, body); toast(done); } catch (e) { toast(failure(e), 'warn'); }
    await load();
  };
  if (err) return <ErrorState detail={err} onRetry={() => void load()} />;
  if (rows == null) return <Skeleton height={80} />;
  const mine = [...new Map(tenants.filter((t) => manager.has(t.id)).map((t) => [t.id, t])).values()];
  const customers = [...new Map(tenants.filter((t) => approver.has(t.id)).map((t) => [t.id, t])).values()];
  return (
    <div style={stack}>
    <Card title="Service delegations" subtitle="A provider works on a customer's installations only for the activities and period the customer approved. A delegation grants no membership of the customer's organisation.">
      {!rows.length ? <EmptyState title="No approvals yet">When a service company asks to work at a facility, its request stands here, and nobody goes before it is approved.</EmptyState> : null}
      {truncated ? <Notice tone="info">{endOfList({ truncated }, rows.length, rows.filter((d) => ['proposed', 'scheduled', 'active'].includes(d.state)).length)}</Notice> : null}
      {rows.map((d) => {
        const canDecide = approver.has(d.customerTenantId) && !member.has(d.providerTenantId) && d.status === 'proposed';
        // Before a decision the customer approves or declines; only the provider can take its own request back.
        const canRevoke = !canDecide && (approver.has(d.customerTenantId) || manager.has(d.providerTenantId)) && (d.status === 'proposed' || d.status === 'active');
        const note = notes[d.id] ?? '';
        return (
          <div key={d.id} style={{ borderTop: '1px solid var(--tp-color-line)', padding: '10px 0', display: 'grid', gap: 6 }}>
            <span><Badge tone={STATE_TONE[d.state] ?? 'neutral'}>{words(d.state)}</Badge> <strong>{d.provider ?? d.providerTenantId}</strong> for <strong>{d.customer ?? d.customerTenantId}</strong>{d.reference ? ` · ${d.reference}` : ''}</span>
            <span style={{ color: 'var(--tp-color-text-muted)' }}>{d.installations ? d.installations.map((x) => x.name ?? x.id).join(', ') : `${d.energySiteIds.length} installation${d.energySiteIds.length === 1 ? '' : 's'}`} · {d.activities.map(words).join(', ')} · {fmtDate(d.effectiveFrom, { timeZone: DEFAULT_TIMEZONE })} to {fmtDate(d.expiresAt, { timeZone: DEFAULT_TIMEZONE })}{d.state === 'scheduled' ? '. Approved; visits can be planned from the first day' : ''}</span>
            {approver.has(d.customerTenantId) && member.has(d.providerTenantId) && d.status === 'proposed' ? <Notice tone="info">You belong to the provider as well, so someone else in the customer's organisation decides.</Notice> : null}
            {canDecide || canRevoke ? <Field label={canDecide ? 'Note (optional for approval)' : 'Reason (at least 5 characters)'}>{(i) => <Input id={i.id} value={note} onChange={(e) => setNotes({ ...notes, [d.id]: e.target.value })} />}</Field> : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canDecide ? <Button variant="primary" onClick={() => void post(d, 'decision', { decision: 'approve', note: note || undefined }, 'Delegation approved.')}>Approve</Button> : null}
              {canDecide ? <Button onClick={() => void post(d, 'decision', { decision: 'decline', note: note || undefined }, 'Delegation declined.')}>Decline</Button> : null}
              {canRevoke ? <Button variant="danger" disabled={note.trim().length < 5} onClick={() => void post(d, 'revoke', { reason: note }, d.status === 'proposed' ? 'Request withdrawn.' : 'Delegation revoked; access ended now.')}>{d.status === 'proposed' ? 'Withdraw request' : 'Revoke'}</Button> : null}
            </div>
          </div>
        );
      })}
    </Card>
    {mine.length ? <AskCustomer fetcher={fetcher} providers={mine} toast={toast} onDone={load} /> : null}
    {customers.length ? (
      <Card title="Codes for your service provider" subtitle="A provider needs these to ask for your approval. A code alone gives no access: you still approve each request above.">
        {customers.map((t) => <div key={t.id} style={{ marginTop: 6 }}><strong>{t.name}</strong>: <code>{t.id}</code><ul style={{ margin: '2px 0 0', paddingLeft: 18 }}>{sites.filter((x) => x.tenantId === t.id).map((x) => <li key={x.id}>{x.name}: <code style={{ overflowWrap: 'anywhere' }}>{x.id}</code></li>)}</ul></div>)}
      </Card>
    ) : null}
    </div>
  );
}

/** A provider asks a customer to approve it. The provider cannot search for customers: the customer hands over the codes. */
function AskCustomer({ fetcher, providers, toast, onDone }: { fetcher: Fetcher; providers: Tenant[]; toast: Toast; onDone: () => Promise<void> }) {
  const [f, setF] = useState({ customer: '', sites: '', activities: ['service_visit'] as string[], ...suggestedDelegationDays(new Date()), reference: '' });
  const [busy, setBusy] = useState(false);
  const [once] = useState(() => oncePerForm('access'));
  const sites = f.sites.split(/[\s,;]+/).filter(Boolean);
  const period = delegationPeriod(f.from, f.to), later = f.from > suggestedDelegationDays(new Date()).from;
  const ready = f.customer.trim() && sites.length && f.activities.length && period;
  const send = async () => {
    setBusy(true);
    try {
      await once.send({ providerTenantId: providers[0]!.id, customerTenantId: f.customer.trim(), energySiteIds: sites, activities: f.activities,
        ...period, ...(f.reference.trim() ? { reference: f.reference.trim() } : {}) }, (body) => api(fetcher, 'POST', '/v1/service-delegations', body));
      toast(later ? `Request sent. Once the customer has approved it, work can start on ${fmtDate(f.from)}.` : 'Request sent. Work can start once the customer has approved it in Tropos.'); setF({ ...f, customer: '', sites: '', reference: '' }); await onDone();
    } catch (e) { toast(failureOfForm(e), 'warn'); } finally { setBusy(false); }
  };
  return (
    <Card title="Ask a customer for approval" subtitle={`Asked by ${providers[0]!.name}. The customer finds both codes under Field work · Service delegations.`}>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
        <Field label="Customer's organisation code" required>{(i) => <Input id={i.id} value={f.customer} onChange={(e) => setF({ ...f, customer: e.target.value })} placeholder="ten_…" autoCapitalize="none" spellCheck={false} />}</Field>
        <Field label="Installation codes" required hint="Several codes: separate them with a space">{(i) => <Input id={i.id} value={f.sites} onChange={(e) => setF({ ...f, sites: e.target.value })} placeholder="esite_…" autoCapitalize="none" spellCheck={false} />}</Field>
        <Field label="From" hint={later ? 'A later day: no visit can be planned before it' : 'The first day, in Grenada time'}>{(i) => <Input id={i.id} type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />}</Field>
        <Field label="Until" hint={`The last day, included. At most ${MAX_DELEGATION_DAYS} days`}>{(i) => <Input id={i.id} type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />}</Field>
        <Field label="Contract or reference (optional)">{(i) => <Input id={i.id} value={f.reference} maxLength={120} onChange={(e) => setF({ ...f, reference: e.target.value })} />}</Field>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: '10px 0' }}><legend style={{ fontSize: 13, fontWeight: 600 }}>What you ask to do there</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px' }}>{DELEGATION_ACTIVITIES.map((a) => <label key={a} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', minHeight: 32 }}><input type="checkbox" checked={f.activities.includes(a)} onChange={(e) => setF({ ...f, activities: e.target.checked ? [...f.activities, a] : f.activities.filter((x) => x !== a) })} />{Words(a)}</label>)}</div>
      </fieldset>
      <Button variant="primary" loading={busy} disabled={!ready} onClick={() => void send()}>Send request</Button>
    </Card>
  );
}
