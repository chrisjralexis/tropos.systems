// Tropos Field Mobile (ADR-0009 §5): an installable web application for the person doing the work. A client of Tropos
// Core only. Offline capture goes through FieldStore (offline.ts): operations with stable ids, sent in order; anything
// the server does not apply is shown, never retried silently. Nothing that approves, accepts, authorises, disposes of
// evidence, commands equipment or changes permissions is possible here — online or offline.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, failureText, TroposApiError, type KeyValueStore } from '@tropos/api-client';
import { MEASUREMENT_PROVENANCE, OBSERVATION_KINDS, diagnosticLine, type FormTemplate, type Me, type VisitDiagnostics } from '@tropos/shared';
import { AppShell, Badge, Button, Card, EmptyState, ErrorState, Field, Input, Notice, Select, Skeleton, TextArea, fmtDate, type Tone } from '@tropos/ui-web';
import { FieldStore, forgetPerson, InvalidAnswer, Offline, rememberedPerson, rememberPerson, SignInNeeded, type Exclusive, type OfflinePerson, type OpOutcome, type QueuedOp, type Transport, type WorkPackage } from './offline';
import { idbKV } from './idb';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const kv: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* unavailable */ } },
};
const holder = createBffSessionHolder('');
const tokenStore = {
  get: () => { try { return sessionStorage.getItem('tropos.field.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.field.token', v); else sessionStorage.removeItem('tropos.field.token'); } catch { /* unavailable */ } },
};
const offlineKv = idbKV();
/** Tropos Core gave an answer. No network, a timeout or a failing server (5xx) say nothing about the session. */
const answered = (e: unknown) => e instanceof TroposApiError && e.status > 0 && e.status < 500;
/** One sync at a time across the tabs of this browser; without Web Locks, one per tab (the server still applies each operation once). */
const exclusive: Exclusive = (name, f) => (navigator.locks ? navigator.locks.request(name, f) as ReturnType<typeof f> : f());
const DEV_ACCOUNTS = [
  { email: 'field.technician@example.invalid', label: 'REAP field technician (synthetic)' },
  { email: 'field.supervisor@example.invalid', label: 'REAP field supervisor (synthetic)' },
  { email: 'technician@example.invalid', label: 'REAP O&M technician (synthetic, one Harbour installation)' },
];
/** Map the shared Field ids onto an input (label association, hint/error description). */
const a = (f: { id: string; describedBy?: string; invalid: boolean }) => ({ id: f.id, 'aria-describedby': f.describedBy, 'aria-invalid': f.invalid || undefined });
const dash = (v: unknown) => (v == null || v === '' ? '—' : String(v));
const STATE_TONE: Record<string, Tone> = { planned: 'neutral', assigned: 'info', accepted: 'info', in_progress: 'brand', paused: 'warn', submitted: 'pending', changes_requested: 'warn', verified: 'ok', closed: 'neutral', cancelled: 'neutral' };
const words = (s: string) => s.replace(/_/g, ' ');
type Visit = WorkPackage['visit'] & { title: string; siteName: string | null; activity: string; providerTenantId: string | null; delegationInForce: boolean | null; scheduledStart: string | null;
  can: { work: boolean }; reviewNote: string | null; workOrder: { title: string | null }; verificationMeaning: string };
type Auth = { mode: 'dev' | 'oidc' | null; error: string; checking: boolean };
type Route = { name: 'visits' } | { name: 'visit'; id: string } | { name: 'sync' };
const parse = (): Route => { const m = /^#\/visit\/([A-Za-z0-9_-]+)/.exec(location.hash); return m ? { name: 'visit', id: m[1]! } : location.hash === '#/sync' ? { name: 'sync' } : { name: 'visits' }; };

export function FieldApp() {
  const [auth, setAuth] = useState<Auth>({ mode: null, error: '', checking: true });
  const [token, setToken] = useState<string | null>(tokenStore.get());
  const [me, setMe] = useState<Me | null>(null);
  // Set when the app was opened without a connection by the person who last signed in here: their offline copies only.
  const [offlineAs, setOfflineAs] = useState<OfflinePerson | null>(null);
  const [route, setRoute] = useState<Route>(parse());
  const [online, setOnline] = useState(navigator.onLine);
  const [attempt, setAttempt] = useState(0);
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'warn' } | null>(null);
  const [tick, setTick] = useState(0); // bumps after local changes so lists refresh
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { const up = () => setOnline(true), down = () => setOnline(false); addEventListener('online', up); addEventListener('offline', down); return () => { removeEventListener('online', up); removeEventListener('offline', down); }; }, []);
  useEffect(() => {
    (async () => {
      // Fail closed: without a confirmed sign-in mode, no sign-in is offered (never the development accounts).
      let mode: Auth['mode'] = null, error = '', reached = true;
      try {
        const m = (await createTroposClient({ baseUrl: API, timeoutMs: 10_000 }).meta()) as { authMode?: string; auth?: { issuer?: string; clientId?: string } };
        if (m.authMode === 'dev') mode = 'dev';
        else if (m.authMode === 'oidc' && m.auth?.issuer && m.auth.clientId) mode = 'oidc';
        else error = 'Sign-in is not configured on Tropos Core. Contact your administrator.';
      } catch (e) { reached = answered(e); error = navigator.onLine ? 'Tropos Core did not answer, so sign-in is unavailable. Try again in a moment.' : 'You are offline. Sign in once while connected; downloaded visits then work offline.'; }
      // Only an answer from Tropos Core ends a development session; being offline does not.
      if (reached && mode !== 'dev') tokenStore.set(null);
      if (!reached) setOfflineAs(await rememberedPerson(offlineKv).catch(() => null));
      if (mode === 'oidc') {
        const q = new URLSearchParams(location.search);
        if (q.has('code') || q.has('error')) {
          try { const r = await completeBffSignIn(location.href, kv); holder.adopt(r.accessToken); setToken(r.accessToken); } catch (e) { error = e instanceof Error ? e.message : 'Sign-in failed'; }
          history.replaceState(null, '', '/');
        } else setToken(await holder.accessToken());
      }
      setAuth({ mode, error, checking: false });
    })();
  }, [attempt]);
  // Opened offline: once the connection returns, find out how to sign in.
  useEffect(() => { if (online && !auth.checking && auth.mode == null) setAttempt((n) => n + 1); }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  const client = useMemo(() => auth.mode === 'oidc'
    ? createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: async () => { const ok = await holder.refresh(); if (!ok) setToken(null); return ok; }, timeoutMs: 20_000 })
    : createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token, auth.mode]);
  useEffect(() => {
    if (!token) { setMe(null); return; }
    let current = true; // an answer that arrives after signing out must not bring the person back
    client.me().then((m) => { if (!current) return; setMe(m); setOfflineAs(null); void rememberPerson(offlineKv, { userId: m.user.id, displayName: m.user.displayName }).catch(() => { /* offline start is then unavailable */ }); })
      .catch(async (e) => {
        if (!current) return;
        setMe(null);
        // No answer: open this person's offline copies. An answer that refuses the session is respected.
        if (!answered(e)) { const p = await rememberedPerson(offlineKv).catch(() => null); if (current) setOfflineAs(p); }
      });
    return () => { current = false; };
  }, [client, token, online]);
  const person = me ? { id: me.user.id, displayName: me.user.displayName } : offlineAs ? { id: offlineAs.userId, displayName: offlineAs.displayName } : null;
  const personId = person?.id ?? null;
  const store = useMemo(() => (personId ? new FieldStore(offlineKv, personId, undefined, undefined, exclusive) : null), [personId]);
  // Work saved by a NEWER version of this app is left exactly as it is: not shown wrongly, not sent, not changed.
  const [storeState, setStoreState] = useState<'checking' | 'ok' | 'newer'>('checking');
  useEffect(() => { let current = true; setStoreState('checking'); store?.schema().then((r) => { if (current) setStoreState(r.ok ? 'ok' : 'newer'); }).catch(() => { if (current) setStoreState('ok'); }); return () => { current = false; }; }, [store]);
  const bearer = useCallback(async () => (auth.mode === 'oidc' ? await holder.accessToken() : token), [auth.mode, token]);

  /** Answers that decide nothing about the work itself: it stays queued on this device. */
  const undecided = (r: Response) => {
    if (r.status === 401) throw new SignInNeeded('sign in again');
    if (r.status >= 500 || r.status === 429 || r.status === 408 || r.status === 425) throw new Offline(`Tropos Core is busy (${r.status})`);
  };
  /** The network side of the offline store. A failed fetch is "offline": nothing was decided by the server. */
  const transport = useMemo<Transport>(() => ({
    async sync(operations) {
      let r: Response;
      try { r = await fetch(`${API}/v1/field/sync`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await bearer()}` }, body: JSON.stringify({ protocol: 1, operations }) }); }
      catch { throw new Offline('offline'); }
      undecided(r);
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error?.message ?? `sync refused (${r.status})`);
      if (j?.protocol !== 1) throw new InvalidAnswer('Tropos Core did not confirm the changes. Nothing was removed from this device.');
      return j.results;
    },
    async upload(op) {
      let r: Response;
      try {
        r = await fetch(`${API}/v1/documents/upload?ownerType=service_visit&ownerId=${encodeURIComponent(op.visitId)}&kind=${op.contentType === 'application/pdf' ? 'inspection_report' : 'photo'}`, { method: 'POST',
          headers: { authorization: `Bearer ${await bearer()}`, 'content-type': op.contentType, 'x-filename': encodeURIComponent(op.filename), 'idempotency-key': op.opId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128) }, body: op.file });
      } catch { throw new Offline('offline'); }
      undecided(r);
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error?.message ?? `upload refused (${r.status})`);
      return { id: j?.id };
    },
  }), [bearer]);
  const [syncing, setSyncing] = useState(false);
  const syncNow = useCallback(async () => {
    if (!store || syncing || storeState !== 'ok') return;
    if (!me) { setToast({ msg: 'Sign in to send what is waiting on this device.', tone: 'warn' }); return; }
    setSyncing(true);
    try {
      const before = new Set((await store.attention()).map((o) => o.opId));
      const r = await store.flush(transport);
      // After a refused change the local copy no longer matches the server: replace it, so the next change is based on
      // the real version instead of conflicting again.
      const changed = new Set((await store.attention()).filter((o) => !before.has(o.opId)).map((o) => o.visitId));
      for (const id of changed) { try { await store.refreshPackage(await client.request<WorkPackage>('GET', `/v1/field/work-packages/${id}`)); } catch { /* no longer available to this person, or offline */ } }
      const attention = (await store.attention()).length;
      setToast(r.signIn ? { msg: `Your sign-in has expired. ${r.remaining} change${r.remaining === 1 ? ' is' : 's are'} kept on this device; sign in again to send.`, tone: 'warn' }
        : r.offline ? { msg: `Offline: ${r.remaining} change${r.remaining === 1 ? '' : 's'} waiting to send.`, tone: 'warn' }
        : attention ? { msg: `Sent. ${attention} item${attention === 1 ? ' needs' : 's need'} your attention (see Sync).`, tone: 'warn' } : { msg: r.sent ? 'All changes sent.' : 'Nothing to send.', tone: 'ok' });
    } catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); }
    finally { setSyncing(false); setTick((t) => t + 1); }
  }, [store, transport, syncing, me, client, storeState]);
  useEffect(() => { if (online && store && me && storeState === 'ok') void syncNow(); }, [online, store, me, storeState]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = async (email: string) => {
    if (auth.mode === 'oidc') { location.assign(await beginBffSignIn(kv, { redirectUri: `${location.origin}/`, returnHash: location.hash })); return; }
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); tokenStore.set(r.token); setToken(r.token); } catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); }
  };
  // C.9I: Experience Centre persona links (?as=…), development sign-in only, and only for the listed synthetic accounts.
  useEffect(() => {
    if (auth.mode !== 'dev' || token) return;
    const as = new URLSearchParams(location.search).get('as');
    if (!as || !DEV_ACCOUNTS.some((a) => a.email === as)) return;
    history.replaceState(null, '', `/${location.hash}`);
    void signIn(as);
  }, [auth.mode, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const [confirmOut, setConfirmOut] = useState<number | null>(null);
  const signOut = async (force = false) => {
    if (store && !force) {
      const unsent = await store.unsent();
      if (unsent) { setConfirmOut(unsent); return; }
    }
    // Access ends first: if the page is closed during the clean-up below, nobody can reopen this person's copies.
    await forgetPerson(offlineKv).catch(() => { /* nothing stored */ });
    tokenStore.set(null);
    if (store) await store.signOut(); // synced data removed; unsent work stays for this person only
    if (auth.mode === 'oidc') await holder.clear();
    setToken(null); setOfflineAs(null); setMe(null); setConfirmOut(null); location.hash = '';
  };

  if (auth.checking) return <Shell><Skeleton height={120} /></Shell>;
  if (!person) return <Shell><SignIn auth={auth} onSignIn={signIn} />{toast ? <Notice tone="warn" role="alert">{toast.msg}</Notice> : null}</Shell>;
  return (
    <AppShell product="Tropos Field" context={person.displayName}
      actions={<span className="fd-head"><Badge tone={online ? 'ok' : 'warn'} dot>{online ? 'Online' : 'Offline'}</Badge>
        <a className="fd-headlink" href="#/sync">Sync</a><button type="button" className="fd-headlink fd-headbtn" onClick={() => void signOut()}>Sign out</button></span>}>
      <div className="fd-main">
        {!me ? (
          <Notice tone="warn" title={`Opened offline as ${person.displayName}`}>
            <p>You can work on visits already on this device. {online ? 'Sign in to send your work.' : 'Sign in when you are connected to send your work.'} Not you? Sign out.</p>
            {online && auth.mode === 'oidc' ? <Button variant="primary" onClick={() => void signIn('')}>Sign in</Button> : null}
            {online && auth.mode === 'dev' ? <div className="fd-row">{DEV_ACCOUNTS.map((d) => <Button key={d.email} onClick={() => void signIn(d.email)}>{d.label}</Button>)}</div> : null}
          </Notice>
        ) : null}
        {confirmOut != null ? (
          <Notice tone="warn" title={`${confirmOut} change${confirmOut === 1 ? ' has' : 's have'} not been sent`} role="alert">
            <p>Signing out keeps them on this device for your account only, and removes everything already sent. Connect and sync first if you can.</p>
            <div className="fd-row"><Button variant="primary" onClick={() => { setConfirmOut(null); void syncNow(); }}>Sync now</Button><Button onClick={() => void signOut(true)}>Sign out anyway</Button></div>
          </Notice>
        ) : null}
        {toast ? <div role="status" className={`fd-toast fd-toast--${toast.tone}`}>{toast.msg} <button className="fd-x" aria-label="Dismiss" onClick={() => setToast(null)}>×</button></div> : null}
        {storeState === 'newer' ? (
          <Notice tone="danger" title="This device holds work from a newer version of Tropos Field" role="alert">
            <p>Nothing has been changed or lost. Connect to the internet and reload this page to get the current version; your work will then be shown and sent. Do not clear the browser's data.</p>
            <Button variant="primary" onClick={() => location.reload()}>Reload</Button>
          </Notice>
        ) : null}
        {store && storeState === 'ok' ? (route.name === 'visit'
          ? <VisitScreen key={route.id} id={route.id} client={client} store={store} online={online && !!me} tick={tick} bump={() => setTick((t) => t + 1)} sync={syncNow} setToast={setToast} />
          : route.name === 'sync' ? <SyncScreen store={store} tick={tick} syncing={syncing} onSync={syncNow} online={online && !!me} changed={() => setTick((t) => t + 1)} />
          : <VisitsScreen client={client} store={store} online={online && !!me} tick={tick} />) : null}
        <p className="fd-foot">Data on this device is protected by the device lock and this browser profile only. Offline copies expire; signing out removes what has been sent.</p>
      </div>
    </AppShell>
  );
}

const Shell = ({ children }: { children: ReactNode }) => <AppShell product="Tropos Field"><div className="fd-main">{children}</div></AppShell>;

function SignIn({ auth, onSignIn }: { auth: Auth; onSignIn: (email: string) => void }) {
  return (
    <Card title="Sign in to Tropos Field" subtitle="Service visits, observations, measurements and evidence.">
      {auth.error ? <Notice tone="warn" role="alert">{auth.error}</Notice> : null}
      {auth.mode === 'oidc' ? <Button variant="primary" block onClick={() => onSignIn('')}>Sign in with your organisation account</Button> : null}
      {auth.mode === 'dev' ? (
        <>
          <Notice tone="info" title="Development sign-in">Synthetic accounts only. This list never appears outside development.</Notice>
          <ul className="fd-list">{DEV_ACCOUNTS.map((a) => <li key={a.email}><Button block onClick={() => onSignIn(a.email)}>{a.label}</Button></li>)}</ul>
        </>
      ) : null}
    </Card>
  );
}

function VisitsScreen({ client, store, online, tick }: { client: ReturnType<typeof createTroposClient>; store: FieldStore; online: boolean; tick: number }) {
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [offlineCopies, setOfflineCopies] = useState<WorkPackage[]>([]);
  const load = useCallback(async () => {
    setOfflineCopies(await store.packages());
    if (!online) { setRows(null); return; }
    try { setErr(null); setRows((await client.request<{ data: Visit[] }>('GET', '/v1/field/visits')).data); } catch (e) { setErr(e); }
  }, [client, store, online]);
  useEffect(() => { void load(); }, [load, tick]);
  const copy = (id: string) => offlineCopies.find((p) => p.visit.id === id);
  const list: Visit[] = rows ?? offlineCopies.map((p) => p.visit as Visit);
  return (
    <>
      <h1 className="fd-h1">My visits</h1>
      {!online ? <Notice tone="warn" title="Offline">Showing visits downloaded to this device. Changes are queued and sent when you reconnect.</Notice> : null}
      {err ? <ErrorState detail={failureText(err)} onRetry={() => void load()} /> : null}
      {online && rows == null && !err ? <Skeleton height={80} /> : null}
      {(rows != null || !online) && !list.length ? <EmptyState title={online ? 'No visits assigned to you' : 'No visits on this device'}>{online ? 'Visits your dispatcher assigns to you appear here.' : 'Download a visit while online to work on it offline.'}</EmptyState> : null}
      <ul className="fd-list">
        {list.map((v) => (
          <li key={v.id}>
            <a className="fd-visit" href={`#/visit/${v.id}`}>
              <span className="fd-visit__top"><strong>{v.title}</strong><Badge tone={STATE_TONE[v.state] ?? 'neutral'}>{words(v.state)}</Badge></span>
              <span className="fd-muted">{dash(v.siteName)} · {words(v.activity ?? '')}</span>
              <span className="fd-muted">Scheduled {v.scheduledStart ? fmtDate(v.scheduledStart, { time: true }) : '—'}{copy(v.id) ? ` · offline copy until ${fmtDate(copy(v.id)!.expiresAt, { time: true })}` : ''}</span>
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

type Detail = { visit: Visit; recordsVisible: boolean; observations: { id: string; kind: string; severity: string | null; text: string; documentId: string | null; recordedAt: string }[];
  measurements: { id: string; parameter: string; value: number; unit: string; provenance: string; instrument: string | null; superseded: boolean; supersedesId: string | null; observedAt: string }[] };

function VisitScreen({ id, client, store, online, tick, bump, sync, setToast }: { id: string; client: ReturnType<typeof createTroposClient>; store: FieldStore; online: boolean; tick: number; bump: () => void; sync: () => Promise<void>; setToast: (t: { msg: string; tone: 'ok' | 'warn' }) => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [pkg, setPkg] = useState<WorkPackage | null>(null);
  const [queued, setQueued] = useState<QueuedOp[]>([]);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  // C.9I: an open Edge diagnostic session blocks submission (server rule); known only while online.
  const [sessionOpen, setSessionOpen] = useState(false);
  const load = useCallback(async () => {
    const p = await store.getPackage(id);
    setPkg(p);
    setQueued((await store.queue()).filter((o) => o.visitId === id));
    if (online) { try { setErr(null); setDetail(await client.request<Detail>('GET', `/v1/field/visits/${id}`)); } catch (e) { setErr(e); } }
  }, [client, store, id, online]);
  useEffect(() => { void load(); }, [load, tick]);
  const visit: Visit | null = (pkg?.visit as Visit | undefined) ?? detail?.visit ?? null;
  // The local copy holds the version the next queued action is based on; the server's state is shown when online.
  const shownState = queued.length && pkg ? pkg.visit.state : detail?.visit.state ?? pkg?.visit.state;
  const download = async () => {
    setBusy(true);
    try { const p = await client.request<WorkPackage>('GET', `/v1/field/work-packages/${id}`);
      if (!(await store.refreshPackage(p))) { setToast({ msg: 'Send the waiting changes first; the offline copy is refreshed after that.', tone: 'warn' }); return; }
      void navigator.storage?.persist?.().catch(() => false); // ask the browser not to evict offline work under storage pressure
      setToast({ msg: `Downloaded for offline use until ${fmtDate(p.expiresAt, { time: true })}.`, tone: 'ok' }); bump(); }
    catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); } finally { setBusy(false); }
  };
  const online_action = async (action: string, note?: string) => {
    setBusy(true);
    try {
      const r = await client.request<{ version: number; state: string }>('POST', `/v1/field/visits/${id}/transition`, { action, note });
      if (pkg) { pkg.visit.version = r.version; pkg.visit.state = r.state; await store.savePackage(pkg); }
      if (action === 'accept' && !pkg) await download();
      bump();
    } catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); } finally { setBusy(false); }
  };
  const queue = async (kind: Parameters<FieldStore['enqueue']>[0], payload: Record<string, unknown>, message: string): Promise<boolean> => {
    try { await store.enqueue(kind, id, payload); setToast({ msg: online ? message : `${message} Saved on this device; it will be sent when you reconnect.`, tone: 'ok' }); bump(); }
    catch (e) { setToast({ msg: e instanceof Error ? e.message : String(e), tone: 'warn' }); return false; }
    if (online) void sync(); // saved on the device already; sending reports its own result
    return true;
  };

  if (!visit) return err ? <ErrorState detail={failureText(err)} onRetry={() => void load()} /> : online ? <Skeleton height={160} /> : <EmptyState title="Not on this device">Download the visit while online to work on it offline.</EmptyState>;
  const state = shownState ?? visit.state;
  const working = state === 'in_progress';
  return (
    <>
      <a className="fd-back" href="#/">← My visits</a>
      <h1 className="fd-h1">{visit.title}</h1>
      <p className="fd-muted">{dash(visit.siteName)} · {words(visit.activity)} · <Badge tone={STATE_TONE[state] ?? 'neutral'}>{words(state)}</Badge>{queued.length ? <> · <Badge tone="pending">{queued.length} waiting to send</Badge></> : null}</p>
      {visit.providerTenantId ? <Notice tone={visit.delegationInForce === false ? 'danger' : 'info'} title={visit.delegationInForce === false ? 'The customer\'s delegation is not in force' : 'Working under the customer\'s service delegation'}>
        {visit.delegationInForce === false ? 'You cannot record or change anything on this visit. Anything queued will go to your supervisor, not into the customer\'s records.' : 'You have access to this installation only, for this activity, while the delegation is in force. Records belong to the customer.'}
      </Notice> : null}
      {visit.reviewNote && state === 'changes_requested' ? <Notice tone="warn" title="Changes requested">{visit.reviewNote}</Notice> : null}
      {detail && !detail.recordsVisible ? <Notice tone="warn">Records of this visit are no longer visible to your organisation.</Notice> : null}

      <Card title="Visit">
        <div className="fd-row">
          {state === 'assigned' ? <><Button variant="primary" disabled={!online || busy} onClick={() => void online_action('accept')}>Accept</Button><DeclineButton disabled={!online || busy} onDecline={(n) => void online_action('decline', n)} /></> : null}
          {['accepted', 'changes_requested'].includes(state) ? <Button variant="primary" disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'start' }, 'Visit started.') : online_action('start'))}>Start visit</Button> : null}
          {working ? <Button disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'pause' }, 'Visit paused.') : online_action('pause'))}>Pause</Button> : null}
          {state === 'paused' ? <Button variant="primary" disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'resume' }, 'Visit resumed.') : online_action('resume'))}>Resume</Button> : null}
          {working ? <Button variant="primary" disabled={busy || (!online && !pkg) || sessionOpen} onClick={() => (pkg ? queue('visit.transition', { action: 'submit' }, 'Visit submitted for review.') : online_action('submit'))}>Submit for review</Button> : null}
          {online && !['planned', 'verified', 'closed', 'cancelled'].includes(state) ? <Button variant="ghost" disabled={busy} onClick={() => void download()}>{pkg ? 'Refresh offline copy' : 'Download for offline use'}</Button> : null}
        </div>
        {working && sessionOpen ? <Notice tone="info">End the Edge diagnostic session before submitting: the readings window must be closed before review.</Notice> : null}
        {pkg ? <p className="fd-muted">Offline copy until {fmtDate(pkg.expiresAt, { time: true })}.</p> : <p className="fd-muted">Not downloaded: you need a connection to work on this visit.</p>}
        <p className="fd-muted">Submitting sends your record for supervisor review. Verification checks the recorded activity; it is not commissioning acceptance or engineering approval.</p>
      </Card>

      {pkg ? <EquipmentCard pkg={pkg} client={client} online={online} /> : null}
      <DiagnosticsCard visitId={id} client={client} online={online} working={working} tick={tick} bump={bump} setToast={setToast} onOpenChange={setSessionOpen} />
      {working && pkg?.visit.form ? <FormCard pkg={pkg} onSave={(answers) => queue('form.save', { formKey: pkg.visit.form!.key, answers }, 'Form saved.')} /> : null}
      {working ? <RecordCard pkg={pkg} onObservation={(p) => queue('observation.create', p, 'Observation recorded.')} onMeasurement={(p) => queue('measurement.create', p, 'Measurement recorded.')}
        onEvidence={async (file, note) => {
          try { await store.enqueueEvidence(id, file, file.name || 'evidence', file.type || 'application/octet-stream', { kind: 'note', text: note || 'Evidence', recordedAt: new Date().toISOString() }); setToast({ msg: 'Evidence saved; it is sent with the next sync and shows as not yet accepted until it passes scanning.', tone: 'ok' }); bump(); }
          catch (e) { setToast({ msg: e instanceof Error ? e.message : String(e), tone: 'warn' }); return false; }
          if (online) void sync();
          return true;
        }} /> : null}

      <Card title="Recorded on this visit">
        {queued.length ? <ul className="fd-list">{queued.map((o) => <li key={o.opId} className="fd-item"><Badge tone="pending">waiting to send</Badge> {o.kind === 'evidence' ? `Evidence: ${o.filename}` : describe(o)}</li>)}</ul> : null}
        {detail?.observations.map((o) => <div key={o.id} className="fd-item"><Badge tone={o.kind === 'defect' || o.kind === 'safety' ? 'warn' : 'neutral'}>{o.kind}</Badge> {o.text}{o.documentId ? ' · evidence attached' : ''} <span className="fd-muted">{fmtDate(o.recordedAt, { time: true })}</span></div>)}
        {detail?.measurements.map((m) => <div key={m.id} className="fd-item"><Badge tone="info">{m.provenance}</Badge> {words(m.parameter)}: {m.value} {m.unit}{m.instrument ? ` · ${m.instrument}` : ''}{m.superseded ? ' · corrected later' : ''}</div>)}
        {!queued.length && !detail?.observations.length && !detail?.measurements.length ? <p className="fd-muted">{online ? 'Nothing recorded yet.' : 'Records already sent are shown when you are online.'}</p> : null}
      </Card>
    </>
  );
}
type GatewayOption = { id: string; name: string; lastSeenAt: string | null; devices: { id: string; label: string; lastObservedAt: string | null }[] };
/** C.9EF: Edge diagnostic sessions. Online only: the telemetry is on Tropos Core, sent by the installation's gateway (read-only).
 *  Starting a session sends nothing to the gateway or the equipment; it only marks the window to look at. */
function DiagnosticsCard({ visitId, client, online, working, tick, bump, setToast, onOpenChange }: { visitId: string; client: ReturnType<typeof createTroposClient>; online: boolean; working: boolean; tick: number; bump: () => void; setToast: (t: { msg: string; tone: 'ok' | 'warn' }) => void; onOpenChange: (open: boolean) => void }) {
  const [d, setD] = useState<VisitDiagnostics | null>(null);
  const [gws, setGws] = useState<GatewayOption[] | null>(null);
  const [gw, setGw] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!online) return;
    try { setD(await client.request<VisitDiagnostics>('GET', `/v1/field/visits/${visitId}/diagnostics`)); } catch { setD(null); }
  }, [client, visitId, online]);
  useEffect(() => { void load(); }, [load, tick]);
  const open = d?.sessions.find((x) => x.open) ?? null;
  useEffect(() => { onOpenChange(!!open); }, [open, onOpenChange]);
  useEffect(() => {
    if (!online || !d?.canRun || open) return;
    client.request<{ data: GatewayOption[] }>('GET', `/v1/field/visits/${visitId}/diagnostic-gateways`).then((r) => { setGws(r.data); setGw((g) => g || r.data[0]?.id || ''); }).catch(() => setGws([]));
  }, [client, visitId, online, d?.canRun, open]);
  const post = async (path: string, body: unknown, msg: string) => {
    setBusy(true);
    try { await client.request('POST', `/v1/field/visits/${visitId}/diagnostic-sessions${path}`, body); setToast({ msg, tone: 'ok' }); setNote(''); await load(); bump(); }
    catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); } finally { setBusy(false); }
  };
  if (!online) return working ? <Card title="Edge diagnostics"><p className="fd-muted">Diagnostic sessions need a connection: the readings are on Tropos Core.</p></Card> : null;
  if (!d || (!d.sessions.length && !d.canRun)) return null;
  return (
    <Card title="Edge diagnostics" subtitle="Readings the installation's gateway already sends (read-only). Nothing is sent to the equipment.">
      {d.canRun && !open ? (gws && !gws.length ? <p className="fd-muted">No active gateway with mapped equipment at this installation.</p> : (
        <div className="fd-row">
          <Field label="Gateway">{(f) => <Select {...a(f)} value={gw} onChange={(e) => setGw(e.target.value)}>{(gws ?? []).map((g) => <option key={g.id} value={g.id}>{g.name} · {g.devices.length} device{g.devices.length === 1 ? '' : 's'}</option>)}</Select>}</Field>
          <Button variant="primary" disabled={busy || !gw} onClick={() => void post('', { gatewayId: gw }, 'Diagnostic session started.')}>Start diagnostic session</Button>
        </div>)) : null}
      {open && d.canRun ? (
        <div className="fd-row">
          {!open.intervention ? <>
            <Field label="Intervention (what you changed)" hint="Marks now as the point between before and after.">{(f) => <Input {...a(f)} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. string fuse replaced" />}</Field>
            <Button disabled={busy || note.trim().length < 5} onClick={() => void post(`/${open.id}/intervention`, { note: note.trim() }, 'Intervention time marked.')}>Mark intervention now</Button>
          </> : null}
          <Button variant="primary" disabled={busy} onClick={() => void post(`/${open.id}/end`, {}, 'Diagnostic session ended.')}>End session</Button>
        </div>) : null}
      {d.sessions.map((s) => (
        <div key={s.id} className="fd-item">
          <p style={{ margin: '0 0 4px' }}><Badge tone={s.open ? 'brand' : 'neutral'}>{s.open ? 'running' : 'ended'}</Badge> {s.gateway.name ?? s.gateway.id} · {fmtDate(s.window.from, { time: true })} → {s.open ? 'now' : fmtDate(s.window.to, { time: true })}</p>
          {s.intervention ? <p className="fd-muted">Intervention {fmtDate(s.intervention.at, { time: true })}: {s.intervention.note}</p> : null}
          <ul className="fd-list">{s.parameters.filter((p) => p.whole.readings > 0).map((p) => { const l = diagnosticLine(p); return (
            <li key={`${p.deviceId}:${p.parameter}`}>{words(p.parameter)}: {l.value}{l.comparison ? <> · before → after: {l.comparison}</> : null} <span className="fd-muted">({p.whole.good}/{p.whole.readings} good)</span></li>); })}</ul>
          {s.parameters.every((p) => p.whole.readings === 0) ? <p className="fd-muted">No readings received in this window yet.</p> : null}
          {s.dataLoss.length ? <p className="fd-muted">The gateway reported readings lost from its queue during this window.</p> : null}
        </div>))}
      <p className="fd-muted">{d.basis}</p>
    </Card>
  );
}

function describe(o: QueuedOp): string {
  if (o.kind === 'evidence') return `Evidence: ${o.filename}`;
  const p = o.payload as Record<string, unknown>;
  if (o.kind === 'visit.transition') return `Visit: ${words(String(p.action))}`;
  if (o.kind === 'observation.create') return `Observation: ${String(p.text)}`;
  if (o.kind === 'measurement.create') return `Measurement: ${words(String(p.parameter))} ${String(p.value)} ${String(p.unit)}`;
  if (o.kind === 'form.save') return 'Form saved';
  return o.kind;
}

function DeclineButton({ disabled, onDecline }: { disabled: boolean; onDecline: (note: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  if (!open) return <Button disabled={disabled} onClick={() => setOpen(true)}>Decline</Button>;
  return (
    <span className="fd-inline">
      <Field label="Reason for declining" required>{(f0) => <Input {...a(f0)} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <Button disabled={disabled || note.trim().length < 5} onClick={() => onDecline(note)}>Decline visit</Button>
    </span>
  );
}

function EquipmentCard({ pkg, client, online }: { pkg: WorkPackage; client: ReturnType<typeof createTroposClient>; online: boolean }) {
  const equipment = (pkg.equipment as { id: string; assetRef: string; kind: string; manufacturer: string | null; model: string | null; serial: string | null }[]) ?? [];
  const [ref, setRef] = useState('');
  const [found, setFound] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const canScan = typeof (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector === 'function' && !!navigator.mediaDevices?.getUserMedia;
  const look = async (value: string) => {
    const r = value.trim().toUpperCase().replace(/^.*(TA-[0-9A-F]{16}).*$/, '$1');
    const local = equipment.find((e) => e.assetRef === r);
    if (local) { setFound(`${words(local.kind)} · ${dash(local.manufacturer)} ${dash(local.model)} · serial ${dash(local.serial)}`); return; }
    if (!online) { setFound('Not equipment of this installation (checked against the offline copy).'); return; }
    try { const a = await client.request<{ kind: string; manufacturer: string | null; model: string | null; serial: string | null; siteName: string }>('GET', `/v1/assets/resolve?ref=${encodeURIComponent(r)}`); setFound(`${a.siteName}: ${words(a.kind)} · ${dash(a.manufacturer)} ${dash(a.model)} · serial ${dash(a.serial)}`); }
    catch { setFound('Not found, or not equipment you can see.'); }
  };
  const scan = async () => {
    setScanning(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = video.current!; v.srcObject = stream; await v.play();
      const Det = (globalThis as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect(s: HTMLVideoElement): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      const det = new Det({ formats: ['qr_code'] });
      for (let i = 0; i < 150; i++) { const codes = await det.detect(v).catch(() => []); if (codes[0]) { setRef(codes[0].rawValue); await look(codes[0].rawValue); break; } await new Promise((r) => setTimeout(r, 200)); }
      stream.getTracks().forEach((t) => t.stop());
    } catch { setFound('The camera is not available; type the label reference instead.'); } finally { setScanning(false); }
  };
  return (
    <Card title="Equipment at this installation" subtitle="Label references are not secret and grant nothing on their own.">
      <div className="fd-row">
        <Field label="Label reference (TA-…)">{(f0) => <Input {...a(f0)} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="TA-0123456789ABCDEF" autoCapitalize="characters" />}</Field>
        <Button onClick={() => void look(ref)} disabled={!ref.trim()}>Look up</Button>
        {canScan ? <Button onClick={() => void scan()} disabled={scanning}>{scanning ? 'Scanning…' : 'Scan label'}</Button> : null}
      </div>
      <video ref={video} className="fd-video" hidden={!scanning} muted playsInline />
      {found ? <p role="status">{found}</p> : null}
      <ul className="fd-list">{equipment.map((e) => <li key={e.id} className="fd-item"><strong>{words(e.kind)}</strong> {dash(e.manufacturer)} {dash(e.model)} · serial {dash(e.serial)} <span className="fd-mono">{e.assetRef}</span></li>)}</ul>
    </Card>
  );
}

function FormCard({ pkg, onSave }: { pkg: WorkPackage; onSave: (answers: Record<string, unknown>) => void }) {
  const t = pkg.form as FormTemplate | null;
  const [answers, setAnswers] = useState<Record<string, unknown>>(pkg.formResponse?.answers ?? {});
  if (!t) return null;
  const set = (k: string, v: unknown) => setAnswers((a) => { const n = { ...a }; if (v === '' || v == null) delete n[k]; else n[k] = v; return n; });
  return (
    <Card title={t.title} subtitle={`Version ${t.version} · draft template, not approved by REAP engineering · records what was observed; no pass/fail limits`}>
      {t.fields.map((f) => (
        <Field key={f.id} label={f.type === 'number' ? `${f.label} (${f.unit})` : f.label} required={!!f.required}>{(f0) =>
          f.type === 'choice' ? <Select {...a(f0)} value={(answers[f.id] as string) ?? ''} onChange={(e) => set(f.id, e.target.value)}><option value="">—</option>{f.options.map((o) => <option key={o} value={o}>{words(o)}</option>)}</Select>
          : f.type === 'number' ? <Input {...a(f0)} inputMode="decimal" value={answers[f.id] == null ? '' : String(answers[f.id])} onChange={(e) => set(f.id, e.target.value === '' ? '' : Number(e.target.value))} />
          : f.type === 'check' ? <input {...a(f0)} type="checkbox" checked={answers[f.id] === true} onChange={(e) => set(f.id, e.target.checked)} />
          : <TextArea {...a(f0)} rows={3} value={(answers[f.id] as string) ?? ''} onChange={(e) => set(f.id, e.target.value)} />}
        </Field>
      ))}
      <Button variant="primary" onClick={() => onSave(answers)}>Save form</Button>
    </Card>
  );
}

function RecordCard({ pkg, onObservation, onMeasurement, onEvidence }: { pkg: WorkPackage | null; onObservation: (p: Record<string, unknown>) => Promise<boolean>; onMeasurement: (p: Record<string, unknown>) => Promise<boolean>; onEvidence: (f: File, note: string) => Promise<boolean> }) {
  const equipment = ((pkg?.equipment as { id: string; kind: string; serial: string | null }[]) ?? []);
  const instruments = ((pkg?.instruments as { id: string; name: string; calibrationState: string }[]) ?? []);
  const [o, setO] = useState({ kind: 'note', severity: '', text: '', deviceId: '' });
  const [m, setM] = useState({ parameter: '', value: '', unit: '', provenance: 'manual', instrumentId: '', deviceId: '', method: '' });
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  // What was typed is cleared only once it is stored on the device.
  const [saving, setSaving] = useState(false);
  const save = (f: () => Promise<boolean>, clear: () => void) => { if (saving) return; setSaving(true); void f().then((ok) => { if (ok) clear(); }).finally(() => setSaving(false)); };
  const paramOk = /^[a-z][a-z0-9_]{1,63}$/.test(m.parameter);
  return (
    <>
      <Card title="Add an observation">
        <Field label="Type">{(f0) => <Select {...a(f0)} value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value })}>{OBSERVATION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</Select>}</Field>
        {o.kind === 'defect' || o.kind === 'safety' ? <Field label="Severity">{(f0) => <Select {...a(f0)} value={o.severity} onChange={(e) => setO({ ...o, severity: e.target.value })}><option value="">—</option>{['low', 'medium', 'high', 'critical'].map((s) => <option key={s}>{s}</option>)}</Select>}</Field> : null}
        <Field label="Equipment (optional)">{(f0) => <Select {...a(f0)} value={o.deviceId} onChange={(e) => setO({ ...o, deviceId: e.target.value })}><option value="">—</option>{equipment.map((d) => <option key={d.id} value={d.id}>{words(d.kind)} {dash(d.serial)}</option>)}</Select>}</Field>
        <Field label="What you observed" required>{(f0) => <TextArea {...a(f0)} rows={3} value={o.text} onChange={(e) => setO({ ...o, text: e.target.value })} />}</Field>
        <Button variant="primary" disabled={saving || !o.text.trim()} onClick={() => save(() => onObservation({ kind: o.kind, text: o.text.trim(), ...(o.severity ? { severity: o.severity } : {}), ...(o.deviceId ? { deviceId: o.deviceId } : {}), recordedAt: new Date().toISOString() }), () => setO({ kind: 'note', severity: '', text: '', deviceId: '' }))}>Record observation</Button>
      </Card>
      <Card title="Add a measurement" subtitle="Each reading states where it came from. No acceptance limits are applied here.">
        <Field label="Parameter" hint="lower case with underscores, e.g. dc_string_voltage" error={m.parameter && !paramOk ? 'Use lower-case letters, digits and underscores' : null} required>{(f0) => <Input {...a(f0)} value={m.parameter} onChange={(e) => setM({ ...m, parameter: e.target.value })} />}</Field>
        <div className="fd-row">
          <Field label="Value" required>{(f0) => <Input {...a(f0)} inputMode="decimal" value={m.value} onChange={(e) => setM({ ...m, value: e.target.value })} />}</Field>
          <Field label="Unit" required>{(f0) => <Input {...a(f0)} value={m.unit} onChange={(e) => setM({ ...m, unit: e.target.value })} placeholder="V, A, kW, °C" />}</Field>
        </div>
        <Field label="Source of the reading">{(f0) => <Select {...a(f0)} value={m.provenance} onChange={(e) => setM({ ...m, provenance: e.target.value })}>{MEASUREMENT_PROVENANCE.filter((p) => p !== 'synthetic' && p !== 'edge').map((p) => <option key={p} value={p}>{p}</option>)}</Select>}</Field>
        {m.provenance === 'instrument' ? <Field label="Instrument" required>{(f0) => <Select {...a(f0)} value={m.instrumentId} onChange={(e) => setM({ ...m, instrumentId: e.target.value })}><option value="">—</option>{instruments.map((i) => <option key={i.id} value={i.id}>{i.name} ({words(i.calibrationState)})</option>)}</Select>}</Field> : null}
        <Field label="Equipment (optional)">{(f0) => <Select {...a(f0)} value={m.deviceId} onChange={(e) => setM({ ...m, deviceId: e.target.value })}><option value="">—</option>{equipment.map((d) => <option key={d.id} value={d.id}>{words(d.kind)} {dash(d.serial)}</option>)}</Select>}</Field>
        <Field label="Method (optional)">{(f0) => <Input {...a(f0)} value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })} />}</Field>
        <Button variant="primary" disabled={saving || !paramOk || m.value === '' || !Number.isFinite(Number(m.value)) || !m.unit.trim() || (m.provenance === 'instrument' && !m.instrumentId)}
          onClick={() => save(() => onMeasurement({ parameter: m.parameter, value: Number(m.value), unit: m.unit.trim(), provenance: m.provenance, observedAt: new Date().toISOString(),
            ...(m.instrumentId && m.provenance === 'instrument' ? { instrumentId: m.instrumentId } : {}), ...(m.deviceId ? { deviceId: m.deviceId } : {}), ...(m.method ? { method: m.method } : {}) }), () => setM({ ...m, value: '' }))}>Record measurement</Button>
      </Card>
      <Card title="Add evidence" subtitle="Photo or PDF, up to 15 MB. Shown as not yet accepted until it passes the malware scan.">
        <Field label="File">{(f0) => <input {...a(f0)} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}</Field>
        <Field label="What it shows">{(f0) => <Input {...a(f0)} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button variant="primary" disabled={saving || !file} onClick={() => { if (file) save(() => onEvidence(file, note.trim()), () => { setFile(null); setNote(''); }); }}>Attach evidence</Button>
      </Card>
    </>
  );
}

function SyncScreen({ store, tick, syncing, onSync, online, changed }: { store: FieldStore; tick: number; syncing: boolean; onSync: () => void; online: boolean; changed: () => void }) {
  const [queue, setQueue] = useState<QueuedOp[]>([]);
  const [attention, setAttention] = useState<OpOutcome[]>([]);
  const [kept, setKept] = useState<QueuedOp[]>([]);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => { void (async () => { setQueue(await store.queue()); setAttention((await store.attention()).reverse()); setKept(await store.kept()); })(); }, [store, tick]);
  const contentOf = (id: string) => kept.find((k) => k.opId === id);
  const meaning: Record<string, string> = {
    conflict: 'The record changed while you were offline. Your supervisor decides; nothing was overwritten.',
    quarantined: 'You no longer had authority for this visit when it arrived. It was not applied; your supervisor reviews it.',
    rejected: 'Tropos Core could not accept it as sent. What you recorded is still on this device.', upload_failed: 'The file could not be accepted as evidence. It is still on this device.',
  };
  return (
    <>
      <a className="fd-back" href="#/">← My visits</a>
      <h1 className="fd-h1">Sync</h1>
      <Card title={`${queue.length} change${queue.length === 1 ? '' : 's'} waiting to send`}>
        <Button variant="primary" loading={syncing} disabled={!online || !queue.length} onClick={onSync}>Send now</Button>
        {!online ? <p className="fd-muted">You are offline. Changes are sent automatically when you reconnect.</p> : null}
        <ul className="fd-list">{queue.map((o) => <li key={o.opId} className="fd-item">{describe(o)} <span className="fd-muted">{fmtDate(o.queuedAt, { time: true })}</span></li>)}</ul>
      </Card>
      <Card title="Needs attention" subtitle="These were not applied. They are never re-sent automatically.">
        {!attention.length ? <p className="fd-muted">Nothing needs attention.</p> : null}
        <ul className="fd-list">{attention.map((o) => (
          <li key={o.opId} className="fd-item"><Badge tone={o.result === 'quarantined' ? 'danger' : 'warn'}>{words(o.result)}</Badge> {words(o.kind)} · {meaning[o.result] ?? ''}{o.reason ? ` (${o.reason})` : ''}
            {contentOf(o.opId) ? <p>{describe(contentOf(o.opId)!)} <span className="fd-muted">{fmtDate(contentOf(o.opId)!.queuedAt, { time: true })}</span></p> : null}
            {confirm === o.opId ? (
              <Notice tone="warn" title="Remove this from the device?" role="alert">
                <p>{contentOf(o.opId) ? 'Tropos Core does not have it. It cannot be recovered after this.' : 'Only this reminder is removed. Your supervisor still sees it.'}</p>
                <div className="fd-row"><Button onClick={() => { setConfirm(null); void store.dismiss(o.opId).then(changed); }}>Remove</Button><Button variant="primary" onClick={() => setConfirm(null)}>Keep</Button></div>
              </Notice>
            ) : (
              <div className="fd-row">
                {o.result === 'upload_failed' && contentOf(o.opId) ? <Button onClick={() => void store.retryUpload(o.opId).then(() => { changed(); if (online) onSync(); })}>Try the file again</Button> : null}
                <Button variant="ghost" onClick={() => setConfirm(o.opId)}>Remove</Button>
              </div>
            )}
          </li>
        ))}</ul>
      </Card>
    </>
  );
}
