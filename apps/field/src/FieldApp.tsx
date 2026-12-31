// Tropos Field Mobile (ADR-0009 §5): an installable web application for the person doing the work. A client of Tropos
// Core only. Offline capture goes through FieldStore (offline.ts): operations with stable ids, sent in order; anything
// the server does not apply is shown, never retried silently. Nothing that approves, accepts, authorises, disposes of
// evidence, commands equipment or changes permissions is possible here — online or offline.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, failureText, ownDataCopy, TroposApiError, type KeyValueStore } from '@tropos/api-client';
import { DEFAULT_TIMEZONE, MEASUREMENT_PROVENANCE, OBSERVATION_KINDS, WORK_NOTICE, calibrationState, diagnosticLine, localDate, type FormTemplate, type Me, type VisitDiagnostics } from '@tropos/shared';
import { AppShell, Badge, Button, Card, EmptyState, ErrorState, Field, Input, Notice, PrivacyPage, Select, Skeleton, TextArea, fmtDate, saveFile, useScreen, type Tone } from '@tropos/ui-web';
import { FieldStore, forgetPerson, rememberedPerson, rememberPerson, type Exclusive, type OfflinePerson, type OpOutcome, type QueuedOp, type VisitDraft, type WorkPackage } from './offline';
import { idbKV } from './idb';
import { flipSign, NUMBER_HINT, readNumber } from './number';
import { beforeSubmit } from './submit';
import { VisitBrief } from './VisitBrief';
import { createTransport } from './transport';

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
/** Tropos Core gave an answer. No network, a timeout, a busy or a failing server say nothing about the session. */
const answered = (e: unknown) => e instanceof TroposApiError && e.status > 0 && e.status < 500 && ![408, 425, 429].includes(e.status);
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
  can: { work: boolean }; reviewNote: string | null; workOrder: { title: string | null }; organisation?: string | null; instructions?: string | null; verificationMeaning: string };
type Auth = { mode: 'dev' | 'oidc' | null; error: string; checking: boolean };
type Route = { name: 'visits' } | { name: 'visit'; id: string } | { name: 'sync' } | { name: 'privacy' };
const parse = (): Route => { const m = /^#\/visit\/([A-Za-z0-9_-]+)/.exec(location.hash); return m ? { name: 'visit', id: m[1]! } : location.hash === '#/sync' ? { name: 'sync' } : location.hash === '#/privacy' ? { name: 'privacy' } : { name: 'visits' }; };

export function FieldApp() {
  const [auth, setAuth] = useState<Auth>({ mode: null, error: '', checking: true });
  const [token, setToken] = useState<string | null>(tokenStore.get());
  const [me, setMe] = useState<Me | null>(null);
  // Set when the app was opened without a connection by the person who last signed in here: their offline copies only.
  const [offlineAs, setOfflineAs] = useState<OfflinePerson | null>(null);
  const [route, setRoute] = useState<Route>(parse());
  const [online, setOnline] = useState(navigator.onLine);
  const [attempt, setAttempt] = useState(0);
  // Why the signed-in person could not be read, when nothing of theirs is on this device to open instead (C.10.6).
  const [account, setAccount] = useState<{ error: string; attempt: number }>({ error: '', attempt: 0 });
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
        } else {
          // C.10.8: no answer about the session is not "signed out". This person's downloaded visits open, and Try again asks once more.
          try { setToken(await holder.accessToken()); }
          catch { mode = null; error = 'Tropos Core did not answer, so your session could not be renewed. Try again in a moment.'; setOfflineAs(await rememberedPerson(offlineKv).catch(() => null)); }
        }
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
    setAccount((x) => (x.error ? { ...x, error: '' } : x));
    client.me().then((m) => { if (!current) return; setMe(m); setOfflineAs(null); void rememberPerson(offlineKv, { userId: m.user.id, displayName: m.user.displayName }).catch(() => { /* offline start is then unavailable */ }); })
      .catch(async (e) => {
        if (!current) return;
        setMe(null);
        // No answer: open this person's offline copies. An answer that refuses the session is respected.
        if (!answered(e)) { const p = await rememberedPerson(offlineKv).catch(() => null); if (!current) return; setOfflineAs(p); if (!p) setAccount((x) => ({ ...x, error: failureText(e) })); }
        else { tokenStore.set(null); setToken(null); }
      });
    return () => { current = false; };
  }, [client, token, online, account.attempt]);
  const person = me ? { id: me.user.id, displayName: me.user.displayName } : offlineAs ? { id: offlineAs.userId, displayName: offlineAs.displayName } : null;
  const personId = person?.id ?? null;
  const store = useMemo(() => (personId ? new FieldStore(offlineKv, personId, undefined, undefined, exclusive) : null), [personId]);
  // Work saved by a NEWER version of this app is left exactly as it is: not shown wrongly, not sent, not changed.
  const [storeState, setStoreState] = useState<'checking' | 'ok' | 'newer'>('checking');
  useEffect(() => { let current = true; setStoreState('checking'); store?.schema().then((r) => { if (current) setStoreState(r.ok ? 'ok' : 'newer'); }).catch(() => { if (current) setStoreState('ok'); }); return () => { current = false; }; }, [store]);
  const bearer = useCallback(async () => (auth.mode === 'oidc' ? await holder.accessToken() : token), [auth.mode, token]);

  const transport = useMemo(() => createTransport({ api: API, bearer }), [bearer]);
  const [syncing, setSyncing] = useState(false);
  /** `quiet`: started by the app, not by the person. It reports what was sent or refused, not that it is still waiting. */
  const latestSync = useRef<(quiet?: boolean) => Promise<void>>(async () => { /* set below */ });
  const sending = useRef(false), again = useRef(false);
  const syncNow = useCallback(async (quiet = false, opening = false) => {
    if (!store || storeState !== 'ok') return;
    // Asked while a sync is finishing: that one may already have looked at the queue for the last time, so look once more.
    if (sending.current) { again.current = true; return; }
    if (!me) { setToast({ msg: 'Sign in to send what is waiting on this device.', tone: 'warn' }); return; }
    sending.current = true; again.current = false; setSyncing(true);
    try {
      const before = new Set((await store.attention()).map((o) => o.opId));
      const r = await store.flush(transport);
      // After a refused change the local copy no longer matches the server: replace it, so the next change is based on
      // the real version instead of conflicting again.
      const changed = new Set((await store.attention()).filter((o) => !before.has(o.opId)).map((o) => o.visitId));
      for (const id of changed) { try { await store.refreshPackage(await client.request<WorkPackage>('GET', `/v1/field/work-packages/${id}`)); } catch { /* no longer available to this person, or offline */ } }
      const attention = (await store.attention()).length;
      const idle = !r.sent && !r.signIn && !r.offline && !attention; // nothing happened: said only to a person who asked
      if (!quiet && !(opening && idle) || r.sent || r.signIn) setToast(r.signIn ? { msg: `Your sign-in has expired. ${r.remaining} change${r.remaining === 1 ? ' is' : 's are'} kept on this device; sign in again to send.`, tone: 'warn' }
        : r.offline ? { msg: `Offline: ${r.remaining} change${r.remaining === 1 ? '' : 's'} waiting to send.`, tone: 'warn' }
        : attention ? { msg: `Sent. ${attention} item${attention === 1 ? ' needs' : 's need'} your attention (see Sync).`, tone: 'warn' } : { msg: r.sent ? 'All changes sent.' : 'Nothing to send.', tone: 'ok' });
    } catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); }
    finally {
      sending.current = false; setSyncing(false); setTick((t) => t + 1);
      if (again.current) { again.current = false; if ((await store.queue().catch(() => [])).length) void latestSync.current(true); }
    }
  }, [store, transport, me, client, storeState]);
  // A phone suspends the app in a pocket and often reports "online" with no usable signal, so waiting for a connection
  // event is not enough: what is queued is tried again when the app is opened, and every minute while it is open.
  latestSync.current = syncNow;
  useEffect(() => {
    if (!store || !me || storeState !== 'ok') return;
    const retry = () => {
      if (document.visibilityState !== 'visible') return;
      setOnline(navigator.onLine);
      if (navigator.onLine) void store.queue().then((q) => { if (q.length) void latestSync.current(true); }).catch(() => { /* storage unavailable: shown when the person records */ });
    };
    const t = setInterval(retry, 60_000);
    document.addEventListener('visibilitychange', retry); addEventListener('pageshow', retry);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', retry); removeEventListener('pageshow', retry); };
  }, [store, me, storeState]);
  useEffect(() => { if (online && store && me && storeState === 'ok') void syncNow(false, true); }, [online, store, me, storeState]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const myData = async () => { // C.10.9: also here, not in Tropos Driver only
    try { saveFile(`tropos-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await ownDataCopy(client.request), null, 2)); setToast({ msg: 'A copy of what Tropos holds about you was saved as a file.', tone: 'ok' }); }
    catch (e) { setToast({ msg: failureText(e), tone: 'warn' }); }
  };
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
  // Signed in, and not known yet who: say that, instead of asking to sign in again.
  if (!person && token && auth.mode) return (
    <Shell>{account.error ? (
      <Card title="Tropos Field could not be opened">
        <Notice tone="warn" role="alert">{account.error}</Notice>
        <p className="fd-muted">You are still signed in, and nothing saved on this device has been changed.</p>
        <div className="fd-row"><Button variant="primary" onClick={() => setAccount((x) => ({ error: '', attempt: x.attempt + 1 }))}>Try again</Button><Button onClick={() => void signOut(true)}>Sign out</Button></div>
      </Card>) : <Skeleton height={120} />}</Shell>);
  if (!person) return <Shell><SignIn auth={auth} onSignIn={signIn} />{toast ? <Notice tone="warn" role="alert">{toast.msg}</Notice> : null}</Shell>;
  return (
    <AppShell product="Tropos Field" context={person.displayName}
      actions={<span className="fd-head"><Badge tone={online ? 'ok' : 'warn'} dot>{online ? 'Online' : 'Offline'}</Badge>
        <a className="fd-headlink" href="#/sync" aria-current={route.name === 'sync' ? 'page' : undefined}>Sync</a><button type="button" className="fd-headlink fd-headbtn" onClick={() => void signOut()}>Sign out</button></span>}>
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
        {route.name === 'privacy' ? <PrivacyScreen client={client} online={online && !!me} myData={() => void myData()} /> : null}
        {storeState === 'newer' ? (
          <Notice tone="danger" title="This device holds work from a newer version of Tropos Field" role="alert">
            <p>Nothing has been changed or lost. Connect to the internet and reload this page to get the current version; your work will then be shown and sent. Do not clear the browser's data.</p>
            <Button variant="primary" onClick={() => location.reload()}>Reload</Button>
          </Notice>
        ) : null}
        {store && storeState === 'ok' && route.name !== 'privacy' ? (route.name === 'visit'
          ? <VisitScreen key={route.id} id={route.id} client={client} store={store} online={online && !!me} tick={tick} bump={() => setTick((t) => t + 1)} sync={syncNow} setToast={setToast} />
          : route.name === 'sync' ? <SyncScreen store={store} tick={tick} syncing={syncing} onSync={() => void syncNow()} online={online && !!me} changed={() => setTick((t) => t + 1)} />
          : <VisitsScreen client={client} store={store} online={online && !!me} tick={tick} />) : null}
        <p className="fd-foot">Data on this device is protected by the device lock and this browser profile only. Offline copies expire; signing out removes what has been sent.</p>
        {online && me && route.name !== 'privacy' ? <div className="fd-row fd-mine"><Button onClick={() => void myData()} title="Everything Tropos holds about you, as a file">Download my data</Button><a href="#/privacy">Privacy</a></div> : null}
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

/** Each screen names itself: the browser tab, the scroll position and the focus follow (shared with the other applications, C.10.6). */
const useFieldScreen = (screen: string | undefined, title: string | null) => useScreen({ product: 'Tropos Field', screen, title });

/** C.11B (B65): what Tropos holds about the person, and the draft notice. Not kept on the device: it could be out of date. */
function PrivacyScreen({ client, online, myData }: { client: ReturnType<typeof createTroposClient>; online: boolean; myData: () => void }) {
  useFieldScreen('privacy', 'Privacy and your data');
  return <><h1 className="fd-h1">Privacy and your data</h1><p><a href="#/">Back to my visits</a></p>
    {online ? <PrivacyPage request={client.request} noticeKey="work" sections={WORK_NOTICE} failure={failureText} actions={<Button onClick={myData}>Download my data</Button>} />
      : <Notice title="Connect and sign in to read this page"><p>The notice and your data are not kept on this device.</p></Notice>}</>;
}

function VisitsScreen({ client, store, online, tick }: { client: ReturnType<typeof createTroposClient>; store: FieldStore; online: boolean; tick: number }) {
  useFieldScreen('visits', 'My visits');
  const [rows, setRows] = useState<Visit[] | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [offlineCopies, setOfflineCopies] = useState<WorkPackage[]>([]);
  const load = useCallback(async () => {
    setOfflineCopies(await store.packages());
    if (!online) { setRows(null); return; }
    try { setErr(null); const r = await client.request<{ data: Visit[]; truncated: boolean }>('GET', '/v1/field/visits'); setRows(r.data); setTruncated(r.truncated); } catch (e) { setErr(e); }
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
              <span className="fd-muted">{dash(v.siteName)}{v.organisation ? ` · ${v.organisation}` : ''} · {words(v.activity ?? '')}</span>
              <span className="fd-muted">{v.scheduledStart ? `Planned for ${fmtDate(v.scheduledStart, { time: true })}` : 'No time planned yet'}{copy(v.id) ? ` · offline copy until ${fmtDate(copy(v.id)!.expiresAt, { time: true })}` : ''}</span>
            </a>
          </li>
        ))}
      </ul>
      {rows && truncated ? <p className="fd-muted">Your oldest finished visits are not listed.</p> : null}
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
  const { draft, latest, remember } = useDraft(store, id);
  const [fileChosen, setFileChosen] = useState(false);
  const asked = useRef<HTMLDivElement>(null);
  const recorded = useRef(0); // on this screen; a record just sent is in neither the queue nor the visit as last read
  const [warnings, setWarnings] = useState<string[]>([]); // C.10.3A: shown instead of submitting, until answered
  // C.9I: an open Edge diagnostic session blocks submission (server rule); known only while online.
  const [sessions, setSessions] = useState({ open: false, count: 0 });
  const sessionOpen = sessions.open;
  const load = useCallback(async () => {
    const p = await store.getPackage(id);
    setPkg(p);
    setQueued((await store.queue()).filter((o) => o.visitId === id));
    if (online) { try {
      setErr(null);
      const d = await client.request<Detail>('GET', `/v1/field/visits/${id}`);
      setDetail(d);
      // C.11C: someone else moved the visit on, for example a supervisor who sent it back with a reason. The copy on this device then
      // says something old, and the next step based on it would be refused. Nothing waiting is lost: the store refuses if anything is.
      if (p && d.visit.version > p.visit.version) { const fresh = await client.request<WorkPackage>('GET', `/v1/field/work-packages/${id}`).catch(() => null); if (fresh && await store.refreshPackage(fresh)) setPkg(fresh); }
    } catch (e) { setErr(e); } }
  }, [client, store, id, online]);
  useEffect(() => { void load(); }, [load, tick]);
  useEffect(() => { if (warnings.length) { asked.current?.focus({ preventScroll: true }); asked.current?.scrollIntoView({ block: 'center' }); } }, [warnings]); // it opens below the fold on a phone
  // A finished visit takes no more records, so nothing typed for it is kept on the device.
  const finished = ['verified', 'closed', 'cancelled'].includes(detail?.visit.state ?? '');
  useEffect(() => { if (finished) void store.saveDraft(id, {}).catch(() => { /* removed next time */ }); }, [finished, store, id]);
  const visit: Visit | null = (pkg?.visit as Visit | undefined) ?? detail?.visit ?? null;
  useFieldScreen(visit ? `visit/${id}` : undefined, visit?.title ?? null);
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
    // A step of the visit is asked once: its buttons rest until it is saved, sent and read back (C.11C).
    const step = kind === 'visit.transition';
    if (step) setBusy(true);
    try { return await queueNow(kind, payload, message, step); } finally { if (step) setBusy(false); }
  };
  const queueNow = async (kind: Parameters<FieldStore['enqueue']>[0], payload: Record<string, unknown>, message: string, wait: boolean): Promise<boolean> => {
    try { await store.enqueue(kind, id, payload); if (kind !== 'visit.transition') recorded.current += 1; setToast({ msg: online ? message : `${message} Saved on this device; it will be sent when you reconnect.`, tone: 'ok' }); bump(); }
    catch (e) { setToast({ msg: e instanceof Error ? e.message : String(e), tone: 'warn' }); return false; }
    if (online) { const s = sync(); if (wait) { await s; await load(); } } // saved on the device already; sending reports its own result
    return true;
  };

  const submit = () => { setWarnings([]); void (pkg ? queue('visit.transition', { action: 'submit' }, 'Visit submitted for review.') : online_action('submit')); };
  const check = () => {
    const sent = detail && detail.recordsVisible ? detail.observations.length + detail.measurements.length : null;
    const waiting = queued.filter((o) => o.kind !== 'visit.transition').length + sessions.count + (pkg?.formResponse ? 1 : 0) + recorded.current;
    const w = beforeSubmit({ form: (pkg?.form as FormTemplate | null) ?? null, savedAnswers: pkg?.formResponse?.answers ?? null, draft: latest(), fileChosen, records: sent == null && !waiting ? null : (sent ?? 0) + waiting });
    if (w.length) setWarnings(w); else submit();
  };

  if (!visit) return err ? <ErrorState detail={failureText(err)} onRetry={() => void load()} /> : online ? <Skeleton height={160} /> : <EmptyState title="Not on this device">Download the visit while online to work on it offline.</EmptyState>;
  const state = shownState ?? visit.state;
  const working = state === 'in_progress';
  // Before the visit begins the reason for it comes first. On site the steps and the forms do, and the reason stands below them (stage 5.1: on a telephone it
  // took three screens of scrolling to reach "Submit").
  const begun = working || state === 'paused', brief = <VisitBrief key={`brief-${id}`} id={id} client={client} online={online} copy={pkg?.brief ?? null} tick={tick} onGone={() => void store.forgetBrief(id).catch(() => { /* it expires with the copy */ })} />;
  return (
    <>
      <a className="fd-back" href="#/">← My visits</a>
      <h1 className="fd-h1">{visit.title}</h1>
      <p className="fd-muted">{dash(visit.siteName)} · {words(visit.activity)} · <Badge tone={STATE_TONE[state] ?? 'neutral'}>{words(state)}</Badge>{queued.length ? <> · <Badge tone="pending">{queued.length} waiting to send</Badge></> : null}</p>
      {visit.providerTenantId ? <Notice tone={visit.delegationInForce === false ? 'danger' : 'info'} title={visit.delegationInForce === false ? 'The customer\'s delegation is not in force' : 'Working under the customer\'s service delegation'}>
        {visit.delegationInForce === false ? 'You cannot record or change anything on this visit. Anything queued will go to your supervisor, not into the customer\'s records.' : 'You have access to this installation only, for this activity, while the delegation is in force. Records belong to the customer.'}
      </Notice> : null}
      {visit.instructions ? <Card title="Instructions from your dispatcher"><p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{visit.instructions}</p></Card> : null}
      {begun ? null : brief}
      {visit.reviewNote && state === 'changes_requested' ? <Notice tone="warn" title="Changes requested">{visit.reviewNote}</Notice> : null}
      {detail && !detail.recordsVisible ? <Notice tone="warn">Records of this visit are no longer visible to your organisation.</Notice> : null}

      <Card title="Visit">
        <div className="fd-row">
          {state === 'assigned' ? <><Button variant="primary" disabled={!online || busy} onClick={() => void online_action('accept')}>Accept</Button><DeclineButton disabled={!online || busy} onDecline={(n) => void online_action('decline', n)} /></> : null}
          {['accepted', 'changes_requested'].includes(state) ? <Button variant="primary" disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'start' }, 'Visit started.') : online_action('start'))}>Start visit</Button> : null}
          {working ? <Button disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'pause' }, 'Visit paused.') : online_action('pause'))}>Pause</Button> : null}
          {state === 'paused' ? <Button variant="primary" disabled={busy || (!online && !pkg)} onClick={() => (pkg ? queue('visit.transition', { action: 'resume' }, 'Visit resumed.') : online_action('resume'))}>Resume</Button> : null}
          {working ? <Button variant="primary" disabled={busy || (!online && !pkg) || sessionOpen} onClick={check}>Submit for review</Button> : null}
          {online && !['planned', 'verified', 'closed', 'cancelled'].includes(state) ? <Button variant="ghost" disabled={busy} onClick={() => void download()}>{pkg ? 'Refresh offline copy' : 'Download for offline use'}</Button> : null}
        </div>
        {working && warnings.length ? (
          <div ref={asked} tabIndex={-1} style={{ outline: 'none' }}><Notice tone="warn" title="Before you submit" role="alert">
            <ul style={{ margin: '4px 0 8px', paddingLeft: 18, overflowWrap: 'anywhere' }}>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            <p>After you submit, nothing can be added unless your supervisor asks for changes.</p>
            <div className="fd-row"><Button variant="primary" onClick={() => setWarnings([])}>Go back to the visit</Button><Button disabled={busy} onClick={submit}>Submit anyway</Button></div>
          </Notice></div>
        ) : null}
        {working && sessionOpen ? <Notice tone="info">End the Edge diagnostic session before submitting: the readings window must be closed before review.</Notice> : null}
        {pkg ? <p className="fd-muted">Offline copy until {fmtDate(pkg.expiresAt, { time: true })}.</p> : <p className="fd-muted">Not downloaded: you need a connection to work on this visit.</p>}
        <p className="fd-muted">Submitting sends your record for supervisor review. Verification checks the recorded activity; it is not commissioning acceptance or engineering approval.</p>
      </Card>

      {pkg ? <EquipmentCard pkg={pkg} client={client} online={online} /> : null}
      <DiagnosticsCard visitId={id} client={client} online={online} working={working} tick={tick} bump={bump} setToast={setToast} onSessions={setSessions} />
      {working && draft && pkg?.visit.form ? <FormCard pkg={pkg} draft={draft} remember={remember} onSave={(answers) => queue('form.save', { formKey: pkg.visit.form!.key, answers }, 'Form saved.')} /> : null}
      {working && draft ? <RecordCard pkg={pkg} draft={draft} remember={remember} onFile={setFileChosen} onObservation={(p) => queue('observation.create', p, 'Observation recorded.')} onMeasurement={(p) => queue('measurement.create', p, 'Measurement recorded.')}
        onEvidence={async (file, note) => {
          try { await store.enqueueEvidence(id, file, file.name || 'evidence', file.type || 'application/octet-stream', { kind: 'note', text: note || 'Evidence', recordedAt: new Date().toISOString() }); recorded.current += 1; setToast({ msg: 'Evidence saved; it is sent with the next sync and shows as not yet accepted until it passes scanning.', tone: 'ok' }); bump(); }
          catch (e) { setToast({ msg: e instanceof Error ? e.message : String(e), tone: 'warn' }); return false; }
          if (online) void sync();
          return true;
        }} /> : null}

      {draft && ['accepted', 'in_progress', 'paused', 'changes_requested', 'submitted'].includes(state) ? <TimeCard visitId={id} client={client} online={online} tick={tick} canSave={online || !!pkg} queued={queued.filter((o) => o.kind === 'time.record').length} draft={draft} remember={remember}
        onSave={(p) => queue('time.record', p, 'Time recorded.')} /> : null}

      {begun ? brief : null}
      <Card title="Recorded on this visit">
        {queued.length ? <ul className="fd-list">{queued.map((o) => <li key={o.opId} className="fd-item"><Badge tone="pending">waiting to send</Badge> {o.kind === 'evidence' ? `Evidence: ${o.filename}` : describe(o)}</li>)}</ul> : null}
        {detail?.observations.map((o) => <div key={o.id} className="fd-item"><Badge tone={o.kind === 'defect' || o.kind === 'safety' ? 'warn' : 'neutral'}>{o.kind}</Badge> {o.text}{o.documentId ? ' · evidence attached' : ''} <span className="fd-muted">{fmtDate(o.recordedAt, { time: true })}</span></div>)}
        {detail?.measurements.map((m) => <div key={m.id} className="fd-item"><Badge tone="info">{m.provenance}</Badge> {words(m.parameter)}: {m.value} {m.unit}{m.instrument ? ` · ${m.instrument}` : ''}{m.superseded ? ' · corrected later' : ''}</div>)}
        {!queued.length && !detail?.observations.length && !detail?.measurements.length ? <p className="fd-muted">{online ? 'Nothing recorded yet.' : 'Records already sent are shown when you are online.'}</p> : null}
      </Card>
    </>
  );
}
/** What is typed on a visit, kept on the device as it is typed (see offline.ts). Null until it has been read back. */
type Remember = <K extends keyof VisitDraft>(part: K, value: VisitDraft[K]) => void;
function useDraft(store: FieldStore, id: string): { draft: VisitDraft | null; latest: () => VisitDraft; remember: Remember } {
  const [draft, setDraft] = useState<VisitDraft | null>(null);
  const current = useRef<VisitDraft>({}), pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const write = useCallback(() => {
    if (!pending.current) return;
    clearTimeout(pending.current); pending.current = null;
    void store.saveDraft(id, current.current).catch(() => { /* storage unavailable: saving the record reports it */ });
  }, [store, id]);
  useEffect(() => {
    let live = true;
    store.draft(id).catch(() => ({})).then((d) => { if (live) { current.current = d; setDraft(d); } });
    const hidden = () => { if (document.visibilityState === 'hidden') write(); };
    document.addEventListener('visibilitychange', hidden); addEventListener('pagehide', write);
    return () => { live = false; write(); document.removeEventListener('visibilitychange', hidden); removeEventListener('pagehide', write); };
  }, [store, id, write]);
  const remember = useCallback<Remember>((part, value) => {
    current.current = { ...current.current, [part]: value };
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(write, 300);
    if (value === undefined) write(); // the record was saved, or the text was emptied
  }, [write]);
  return { draft, latest: () => current.current, remember };
}
/** A number as text with a sign button (the decimal keypad of an iPhone has no minus key). */
function NumberInput({ value, onChange, ...ids }: { value: string; onChange: (v: string) => void } & ReturnType<typeof a>) {
  return (
    <span className="fd-number"><Input {...ids} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      <Button aria-label="Change sign" aria-controls={ids.id} onClick={() => onChange(flipSign(value))}>±</Button></span>
  );
}
type GatewayOption = { id: string; name: string; lastSeenAt: string | null; devices: { id: string; label: string; lastObservedAt: string | null }[] };
/** C.9EF: Edge diagnostic sessions. Online only: the telemetry is on Tropos Core, sent by the installation's gateway (read-only).
 *  Starting a session sends nothing to the gateway or the equipment; it only marks the window to look at. */
function DiagnosticsCard({ visitId, client, online, working, tick, bump, setToast, onSessions }: { visitId: string; client: ReturnType<typeof createTroposClient>; online: boolean; working: boolean; tick: number; bump: () => void; setToast: (t: { msg: string; tone: 'ok' | 'warn' }) => void; onSessions: (s: { open: boolean; count: number }) => void }) {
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
  const count = d?.sessions.length ?? 0;
  useEffect(() => { onSessions({ open: !!open, count }); }, [open, count, onSessions]);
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
  if (o.kind === 'time.record') return `Time: ${words(String(p.kind))}, ${span(String(p.startedAt), String(p.endedAt))}`;
  return o.kind;
}

/** "1 h 30 min, 08:00 to 09:30", in the time of this phone. */
function span(from: string, to: string): string {
  const min = Math.round((Date.parse(to) - Date.parse(from)) / 60_000), at = (x: string) => new Date(x).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${min >= 60 ? `${Math.floor(min / 60)} h ` : ''}${min % 60 || min < 60 ? `${min % 60} min` : ''}`.trim() + `, ${at(from)} to ${at(to)}`;
}
const TIME_KINDS = [['work', 'Work'], ['travel', 'Travel'], ['standby', 'Waiting']] as const;
type TimeRow = { id: string; visitId: string; kind: string; startedAt: string; endedAt: string; note: string | null; status: string; decisionNote: string | null };
/** C.10.6 (N12): the hours of a visit. The supervisor could confirm them, but nobody could write them down. Written by the person themselves, sent
 *  like every other record, also after working without a connection. No position, no automatic timing, no rates and no pay. */
function TimeCard({ visitId, client, online, tick, canSave, queued, draft, remember, onSave }: { visitId: string; client: ReturnType<typeof createTroposClient>; online: boolean; tick: number; canSave: boolean; queued: number; draft: VisitDraft; remember: Remember; onSave: (p: Record<string, unknown>) => Promise<boolean> }) {
  const today = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
  const [t, putT] = useState({ kind: 'work', day: today(), from: '', to: '', note: '', ...draft.time });
  const [rows, setRows] = useState<TimeRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (online) client.request<{ data: TimeRow[] }>('GET', `/v1/field/time-entries?visitId=${encodeURIComponent(visitId)}`).then((r) => setRows(r.data)).catch(() => { /* the list is an addition; what is typed is not affected */ }); }, [client, online, tick, visitId]);
  const set = (n: typeof t) => { putT(n); remember('time', n.from || n.to || n.note ? n : undefined); };
  const start = t.day && t.from ? new Date(`${t.day}T${t.from}`) : null;
  let end = t.day && t.to ? new Date(`${t.day}T${t.to}`) : null;
  const overnight = !!start && !!end && end <= start;
  if (overnight) { end = new Date(end!); end.setDate(end.getDate() + 1); }
  const future = !!end && end.getTime() > Date.now() + 5 * 60_000;
  const save = async () => {
    setSaving(true);
    try { if (await onSave({ kind: t.kind, startedAt: start!.toISOString(), endedAt: end!.toISOString(), ...(t.note.trim() ? { note: t.note.trim() } : {}) })) { putT({ kind: t.kind, day: t.day, from: '', to: '', note: '' }); remember('time', undefined); } } finally { setSaving(false); }
  };
  return (
    <Card title="Your time" subtitle="The hours you worked on this visit. Your supervisor confirms them. No rates, no pay, no location.">
      {rows?.length ? <ul className="fd-list">{rows.map((r) => <li key={r.id} className="fd-item"><Badge tone={r.status === 'approved' ? 'ok' : r.status === 'rejected' ? 'warn' : 'pending'}>{r.status === 'approved' ? 'confirmed' : r.status === 'rejected' ? 'not accepted' : 'waiting for your supervisor'}</Badge> {TIME_KINDS.find(([k]) => k === r.kind)?.[1] ?? words(r.kind)}, {fmtDate(r.startedAt)}: {span(r.startedAt, r.endedAt)}{r.decisionNote ? <span className="fd-muted"> · “{r.decisionNote}”. Record it again with the correct times.</span> : null}</li>)}</ul>
        : online && rows && !queued ? <p className="fd-muted">Nothing recorded yet.</p> : null}
      <div className="fd-row">
        <Field label="What for">{(f0) => <Select {...a(f0)} value={t.kind} onChange={(e) => set({ ...t, kind: e.target.value })}>{TIME_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}</Field>
        <Field label="Day">{(f0) => <Input {...a(f0)} type="date" max={today()} value={t.day} onChange={(e) => set({ ...t, day: e.target.value })} />}</Field>
      </div>
      <div className="fd-row">
        <Field label="From">{(f0) => <Input {...a(f0)} type="time" value={t.from} onChange={(e) => set({ ...t, from: e.target.value })} />}</Field>
        <Field label="To">{(f0) => <Input {...a(f0)} type="time" value={t.to} onChange={(e) => set({ ...t, to: e.target.value })} />}</Field>
      </div>
      {start && end ? <p role="status" className="fd-muted">{future ? 'The end is in the future. Record time after it was worked.' : `${span(start.toISOString(), end.toISOString())}${overnight ? ' on the next day' : ''}`}</p> : null}
      <Field label="Note (optional)">{(f0) => <Input {...a(f0)} maxLength={1000} value={t.note} onChange={(e) => set({ ...t, note: e.target.value })} />}</Field>
      <Button variant="primary" loading={saving} disabled={!canSave || !start || !end || future} onClick={() => void save()}>Record time</Button>
      {!canSave ? <p className="fd-muted">Download the visit while you are connected to record time without a connection.</p> : null}
    </Card>
  );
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
  // The camera is on only while scanning: it stops on a result, on request, when the app is left and when the visit is closed.
  const stopScan = useRef<(() => void) | null>(null);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') stopScan.current?.(); };
    document.addEventListener('visibilitychange', hidden);
    return () => { document.removeEventListener('visibilitychange', hidden); stopScan.current?.(); };
  }, []);
  const scan = async () => {
    let stopped = false, stream: MediaStream | null = null;
    const stop = () => { stopped = true; stream?.getTracks().forEach((t) => t.stop()); };
    stopScan.current = stop;
    setScanning(true); setFound(null);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (stopped) { stop(); return; } // left while the permission question was open
      const v = video.current!; v.srcObject = stream; await v.play();
      const Det = (globalThis as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect(s: HTMLVideoElement): Promise<{ rawValue: string }[]> } }).BarcodeDetector;
      const det = new Det({ formats: ['qr_code'] });
      let code: string | null = null;
      for (let i = 0; i < 150 && !code && !stopped; i++) { code = (await det.detect(v).catch(() => []))[0]?.rawValue ?? null; if (!code) await new Promise((r) => setTimeout(r, 200)); }
      stop();
      if (code) { setRef(code); await look(code); } else if (stopScan.current === stop) setFound('No label was read. Try again, or type the label reference.');
    } catch { if (!stopped) setFound('The camera is not available; type the label reference instead.'); } finally { stop(); setScanning(false); }
  };
  return (
    <Card title="Equipment at this installation" subtitle="Label references are not secret and grant nothing on their own.">
      <div className="fd-row">
        <Field label="Label reference (TA-…)">{(f0) => <Input {...a(f0)} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="TA-0123456789ABCDEF" autoCapitalize="characters" />}</Field>
        <Button onClick={() => void look(ref)} disabled={!ref.trim()}>Look up</Button>
        {canScan ? <Button onClick={() => (scanning ? stopScan.current?.() : void scan())}>{scanning ? 'Stop scanning' : 'Scan label'}</Button> : null}
      </div>
      <video ref={video} className="fd-video" hidden={!scanning} muted playsInline />
      {found ? <p role="status">{found}</p> : null}
      <ul className="fd-list">{equipment.map((e) => <li key={e.id} className="fd-item"><strong>{words(e.kind)}</strong> {dash(e.manufacturer)} {dash(e.model)} · serial {dash(e.serial)} <span className="fd-mono">{e.assetRef}</span></li>)}</ul>
    </Card>
  );
}

function FormCard({ pkg, draft, remember, onSave }: { pkg: WorkPackage; draft: VisitDraft; remember: Remember; onSave: (answers: Record<string, unknown>) => Promise<boolean> }) {
  const t = pkg.form as FormTemplate | null;
  const base = pkg.formResponse?.version ?? 0;
  // Unsaved answers are shown again only over the version they were typed on.
  const [v, setV] = useState<{ answers: Record<string, unknown>; numbers: Record<string, string> }>(() => {
    if (draft.form?.base === base) return { answers: draft.form.answers, numbers: draft.form.numbers };
    const saved = pkg.formResponse?.answers ?? {};
    return { answers: saved, numbers: Object.fromEntries(Object.entries(saved).filter(([, x]) => typeof x === 'number').map(([k, x]) => [k, String(x)])) };
  });
  const [checked, setChecked] = useState(false);
  if (!t) return null;
  const { answers, numbers } = v;
  const change = (n: typeof v) => { setV(n); remember('form', { base, ...n }); };
  const set = (k: string, x: unknown) => { const n = { ...answers }; if (x === '' || x == null) delete n[k]; else n[k] = x; change({ answers: n, numbers }); };
  // Numbers stay as typed until the form is saved; one that cannot be read stops the save and is shown.
  const invalid = t.fields.filter((f) => f.type === 'number' && (numbers[f.id] ?? '').trim() !== '' && readNumber(numbers[f.id]!) == null).map((f) => f.id);
  const save = () => {
    setChecked(true);
    if (invalid.length) return;
    const out = { ...answers };
    for (const f of t.fields) if (f.type === 'number') { const n = readNumber(numbers[f.id] ?? ''); if (n == null) delete out[f.id]; else out[f.id] = n; }
    void onSave(out).then((ok) => { if (ok) { remember('form', undefined); setChecked(false); } });
  };
  return (
    <Card title={t.title} subtitle={`Version ${t.version} · draft template, not approved by REAP engineering · records what was observed; no pass/fail limits`}>
      {t.fields.map((f) => (
        <Field key={f.id} label={f.type === 'number' ? `${f.label} (${f.unit})` : f.label} required={!!f.required} error={checked && invalid.includes(f.id) ? NUMBER_HINT : null}>{(f0) =>
          f.type === 'choice' ? <Select {...a(f0)} value={(answers[f.id] as string) ?? ''} onChange={(e) => set(f.id, e.target.value)}><option value="">—</option>{f.options.map((o) => <option key={o} value={o}>{words(o)}</option>)}</Select>
          : f.type === 'number' ? <NumberInput {...a(f0)} value={numbers[f.id] ?? ''} onChange={(x) => change({ answers, numbers: { ...numbers, [f.id]: x } })} />
          : f.type === 'check' ? <input {...a(f0)} type="checkbox" checked={answers[f.id] === true} onChange={(e) => set(f.id, e.target.checked)} />
          : <TextArea {...a(f0)} rows={3} value={(answers[f.id] as string) ?? ''} onChange={(e) => set(f.id, e.target.value)} />}
        </Field>
      ))}
      {checked && invalid.length ? <Notice tone="warn" role="alert">The form was not saved. Correct the number marked above.</Notice> : null}
      <Button variant="primary" onClick={save}>Save form</Button>
    </Card>
  );
}

const EMPTY_O = { kind: 'note', severity: '', text: '', deviceId: '' };
const EMPTY_M = { parameter: '', value: '', unit: '', provenance: 'manual', instrumentId: '', deviceId: '', method: '' };
/** Suggestions only: what is measured, and which limits hold, is for REAP's own work instructions. */
const MEASURED = ['AC voltage', 'AC current', 'AC power', 'Battery voltage', 'DC current', 'DC string voltage', 'Earth resistance', 'Grid frequency', 'Insulation resistance', 'Irradiance', 'Module temperature'];
function RecordCard({ pkg, draft, remember, onFile, onObservation, onMeasurement, onEvidence }: { pkg: WorkPackage | null; draft: VisitDraft; remember: Remember; onFile: (chosen: boolean) => void; onObservation: (p: Record<string, unknown>) => Promise<boolean>; onMeasurement: (p: Record<string, unknown>) => Promise<boolean>; onEvidence: (f: File, note: string) => Promise<boolean> }) {
  const equipment = ((pkg?.equipment as { id: string; kind: string; serial: string | null }[]) ?? []);
  // The downloaded state is that of the download; a certificate can run out before the phone is connected again.
  const instruments = ((pkg?.instruments as { id: string; name: string; calibrationState: string; calibrationDueOn: string | null }[]) ?? [])
    .map((i) => (i.calibrationState === 'calibrated' ? { ...i, calibrationState: calibrationState({ calibrationDocumentId: i.id, calibrationDueOn: i.calibrationDueOn }, localDate(new Date(), DEFAULT_TIMEZONE)) } : i));
  const [o, putO] = useState({ ...EMPTY_O, ...draft.observation });
  const [m, putM] = useState({ ...EMPTY_M, ...draft.measurement });
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => { onFile(!!file); return () => onFile(false); }, [file, onFile]);
  const [note, putNote] = useState(draft.evidenceNote ?? '');
  const setO = (n: typeof o) => { putO(n); remember('observation', n.text || n.deviceId ? n : undefined); };
  const setM = (n: typeof m) => { putM(n); remember('measurement', n.value || n.parameter ? n : undefined); };
  const setNote = (n: string) => { putNote(n); remember('evidenceNote', n || undefined); };
  // The inputs are emptied after each choice, so the same file can be chosen again after it was removed.
  const pick = (e: { target: HTMLInputElement }) => { const f = e.target.files?.[0]; if (f) setFile(f); e.target.value = ''; };
  // What was typed is cleared only once it is stored on the device.
  const [saving, setSaving] = useState(false);
  const save = (f: () => Promise<boolean>, clear: () => void) => { if (saving) return; setSaving(true); void f().then((ok) => { if (ok) clear(); }).finally(() => setSaving(false)); };
  const reading = readNumber(m.value);
  // A technician writes "DC string voltage"; the record holds dc_string_voltage. Codes that are typed stay as they are (C.11B).
  const code = m.parameter.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''), paramOk = /^[a-z][a-z0-9_]{1,63}$/.test(code);
  return (
    <>
      <Card title="Add an observation">
        <Field label="Type">{(f0) => <Select {...a(f0)} value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value })}>{OBSERVATION_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</Select>}</Field>
        {o.kind === 'defect' || o.kind === 'safety' ? <Field label="Severity">{(f0) => <Select {...a(f0)} value={o.severity} onChange={(e) => setO({ ...o, severity: e.target.value })}><option value="">—</option>{['low', 'medium', 'high', 'critical'].map((s) => <option key={s}>{s}</option>)}</Select>}</Field> : null}
        <Field label="Equipment (optional)">{(f0) => <Select {...a(f0)} value={o.deviceId} onChange={(e) => setO({ ...o, deviceId: e.target.value })}><option value="">—</option>{equipment.map((d) => <option key={d.id} value={d.id}>{words(d.kind)} {dash(d.serial)}</option>)}</Select>}</Field>
        <Field label="What you observed" required>{(f0) => <TextArea {...a(f0)} rows={3} value={o.text} onChange={(e) => setO({ ...o, text: e.target.value })} />}</Field>
        <Button variant="primary" disabled={saving || !o.text.trim()} onClick={() => save(() => onObservation({ kind: o.kind, text: o.text.trim(), ...(o.severity ? { severity: o.severity } : {}), ...(o.deviceId ? { deviceId: o.deviceId } : {}), recordedAt: new Date().toISOString() }), () => setO(EMPTY_O))}>Record observation</Button>
      </Card>
      <Card title="Add a measurement" subtitle="Each reading states where it came from. No acceptance limits are applied here.">
        <Field label="Parameter" hint="What you measured. Choose from the list, or write your own" error={m.parameter.trim() && !paramOk ? 'Begin with a letter, and write at least two' : null} required>{(f0) => <Input {...a(f0)} value={m.parameter} onChange={(e) => setM({ ...m, parameter: e.target.value })} list="fd-measured" />}</Field>
        <datalist id="fd-measured">{MEASURED.map((x) => <option key={x} value={x} />)}</datalist>
        <div className="fd-row">
          <Field label="Value" error={m.value.trim() && !/^[+\-\u2212\u2013]?$/.test(m.value.trim()) && reading == null ? NUMBER_HINT : null} required>{(f0) => <NumberInput {...a(f0)} value={m.value} onChange={(x) => setM({ ...m, value: x })} />}</Field>
          <Field label="Unit" required>{(f0) => <Input {...a(f0)} value={m.unit} onChange={(e) => setM({ ...m, unit: e.target.value })} placeholder="V, A, kW, °C" />}</Field>
        </div>
        <Field label="Source of the reading">{(f0) => <Select {...a(f0)} value={m.provenance} onChange={(e) => setM({ ...m, provenance: e.target.value })}>{MEASUREMENT_PROVENANCE.filter((p) => p !== 'synthetic' && p !== 'edge').map((p) => <option key={p} value={p}>{p}</option>)}</Select>}</Field>
        {m.provenance === 'instrument' ? <Field label="Instrument" required>{(f0) => <Select {...a(f0)} value={m.instrumentId} onChange={(e) => setM({ ...m, instrumentId: e.target.value })}><option value="">—</option>{instruments.map((i) => <option key={i.id} value={i.id}>{i.name} ({words(i.calibrationState)})</option>)}</Select>}</Field> : null}
        <Field label="Equipment (optional)">{(f0) => <Select {...a(f0)} value={m.deviceId} onChange={(e) => setM({ ...m, deviceId: e.target.value })}><option value="">—</option>{equipment.map((d) => <option key={d.id} value={d.id}>{words(d.kind)} {dash(d.serial)}</option>)}</Select>}</Field>
        <Field label="Method (optional)">{(f0) => <Input {...a(f0)} value={m.method} onChange={(e) => setM({ ...m, method: e.target.value })} />}</Field>
        <Button variant="primary" disabled={saving || !paramOk || reading == null || !m.unit.trim() || (m.provenance === 'instrument' && !m.instrumentId)}
          onClick={() => save(() => onMeasurement({ parameter: code, value: reading!, unit: m.unit.trim(), provenance: m.provenance, observedAt: new Date().toISOString(),
            ...(m.instrumentId && m.provenance === 'instrument' ? { instrumentId: m.instrumentId } : {}), ...(m.deviceId ? { deviceId: m.deviceId } : {}), ...(m.method ? { method: m.method } : {}) }), () => setM({ ...m, value: '' }))}>Record measurement</Button>
      </Card>
      <Card title="Add evidence" subtitle="Photo or PDF, up to 15 MB. The place that a telephone writes into a photo is removed. Shown as not yet accepted until it passes the malware scan.">
        <div className="fd-row">
          {/* `capture` opens the camera at once and hides the phone's files, so a PDF or an earlier photo needs its own input. */}
          <label className="tp-btn fd-pick"><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={pick} />Take a photo</label>
          <label className="tp-btn fd-pick"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={pick} />Choose a photo or PDF</label>
        </div>
        {file ? <p role="status">Selected: {file.name || 'photo'} ({Math.max(1, Math.round(file.size / 1024))} KB) <button type="button" className="fd-x" aria-label="Remove the selected file" onClick={() => setFile(null)}>×</button></p> : null}
        <Field label="What it shows">{(f0) => <Input {...a(f0)} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button variant="primary" disabled={saving || !file} onClick={() => { if (file) save(() => onEvidence(file, note.trim()), () => { setFile(null); setNote(''); }); }}>Attach evidence</Button>
      </Card>
    </>
  );
}

function SyncScreen({ store, tick, syncing, onSync, online, changed }: { store: FieldStore; tick: number; syncing: boolean; onSync: () => void; online: boolean; changed: () => void }) {
  useFieldScreen('sync', 'Sync');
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
      <Card title="Needs attention" subtitle={attention.length ? 'These were not applied. They are never re-sent automatically.' : undefined}>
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
