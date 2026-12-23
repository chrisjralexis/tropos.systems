// Tropos Transition — Energy Transition & Climate Intelligence (Phase 6 WS8 MVP).
// Every figure comes from /v1/transition and is computed from PUBLISHED data with its numerator, denominator,
// method and input status. Unavailable values show "—" with the reason. Synthetic data is labelled on every page.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, type KeyValueStore } from '@tropos/api-client';
import { experienceCentreUrl } from '@tropos/shared';
import { AcceptInvitation, Onboarding } from './onboarding';
import { Contributions } from './contributions';
import { Button, Select, useScreen } from '@tropos/ui-web';
import { authUnreachable, HOME_COUNTRY, resolveAuth, type AuthState } from './state';
import { API, errText, useLoad } from './ui';
import { Analytics, Dashboard } from './dashboard';
import { Approvals, Methodology, Ndc, Quality, Register, ReportingPeriods, Reports, Review, Submissions } from './governance';
import { PublicData } from './public';
import { Regional } from './regional';
import { Country } from './identity';


const kv: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
const holder = createBffSessionHolder('');
/** C.7.2: an invitation link (/?invite=<token>) is moved out of the address bar AT ONCE, before anything else loads, so
 *  the token is not kept in history, sent to the identity provider as a referrer, or left on screen. It lives in this
 *  tab's session storage until the invitation is accepted or abandoned. */
const INVITE_KEY = 'tropos.transition.invite';
(() => {
  const t = new URLSearchParams(location.search).get('invite');
  if (t) { kv.set(INVITE_KEY, t); history.replaceState(null, '', '/?invitation=1' + location.hash); }
})();
const store = {
  get: () => { try { return sessionStorage.getItem('tropos.transition.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.transition.token', v); else sessionStorage.removeItem('tropos.transition.token'); } catch { /* unavailable */ } },
};

// Synthetic development accounts only (example.invalid); real sign-in is the managed identity provider.
/** Development deep link only (not listed on the sign-in page): the synthetic platform administrator, for onboarding (C.5.2). */
const ADMIN_ACCOUNTS = ['admin@example.invalid'];
export const ACCOUNTS = [
  { email: 'transition.fourcountries@example.invalid', label: 'Programme officer, four countries (synthetic)', note: 'Grenada, Barbados, Saint Lucia and Jamaica · viewer · dashboards and comparison', group: 'compare' },
  { email: 'transition.regional@example.invalid', label: 'Regional analyst (synthetic)', note: 'Regional comparison only', group: 'compare' },
  { email: 'transition.publisher@example.invalid', label: 'Ministry energy director (synthetic)', note: 'publisher', group: 'GD' },
  { email: 'transition.reviewer@example.invalid', label: 'Regulator analyst (synthetic)', note: 'reviewer', group: 'GD' },
  { email: 'transition.contributor@example.invalid', label: 'Utility data officer (synthetic)', note: 'contributor', group: 'GD' },
  { email: 'transition.viewer@example.invalid', label: 'Statistics officer (synthetic)', note: 'viewer', group: 'GD' },
  ...([['BB', 'Barbados', 'barbados'], ['LC', 'Saint Lucia', 'saintlucia'], ['JM', 'Jamaica', 'jamaica']] as const).flatMap(([group, name, slug]) => [
    { email: `transition.${slug}@example.invalid`, label: `${name} energy director (synthetic)`, note: 'publisher', group },
    { email: `transition.${slug}-reviewer@example.invalid`, label: `${name} regulator analyst (synthetic)`, note: 'reviewer', group },
    { email: `transition.${slug}-data@example.invalid`, label: `${name} data officer (synthetic)`, note: 'contributor', group }]),
  { email: 'transition.islanda@example.invalid', label: 'Island A energy officer (fictional)', note: 'all roles', group: 'XA' },
];
const ACCOUNT_GROUPS: [string, string][] = [['GD', 'Grenada'], ['BB', 'Barbados'], ['LC', 'Saint Lucia'], ['JM', 'Jamaica'], ['XA', 'Synthetic Island A']];

type Section = 'dashboard' | 'public' | 'analytics' | 'quality' | 'register' | 'ndc' | 'submissions' | 'review' | 'contributions' | 'methodology' | 'reports' | 'regional' | 'onboarding';
/** The sections by what they are for. Thirteen links in one row wrapped onto two lines and had no order (C.10.6). */
const GROUPS: [string, [Section, string][]][] = [
  ['Country', [['dashboard', 'Country dashboard'], ['public', 'Public data'], ['analytics', 'Monthly analytics'], ['quality', 'Data quality'], ['register', 'Project register'], ['ndc', 'NDC tracker']]],
  ['Data supply', [['submissions', 'Data submissions'], ['review', 'Review queue'], ['contributions', 'Commercial contributions']]],
  ['Reporting', [['reports', 'Reports'], ['methodology', 'Methodology']]],
  ['Region', [['regional', 'Regional comparison']]],
  ['Administration', [['onboarding', 'Onboarding']]]];
const SECTIONS = GROUPS.flatMap(([, items]) => items);
const parse = (): { section: Section; code: string | null } => {
  const m = /^#\/(\w+)(?:\/([A-Z]{2}))?/.exec(location.hash);
  const s = (m?.[1] ?? 'dashboard') as Section;
  return { section: SECTIONS.some(([k]) => k === s) ? s : 'dashboard', code: m?.[2] ?? null };
};

type Me = { jurisdictions: { code: string; name: string; agency: string; agencyId: string; roles: string[]; regionalOptIn: boolean }[]; regional: boolean; platformAdmin?: boolean; contributionsEnabled?: boolean; methods: any[]; synthetic: boolean; disclaimer: string };

/** The country and the section to show: what the address asks for, as far as this account may see it. */
function placeOf(route: { section: Section; code: string | null }, me: Me) {
  const js = me.jurisdictions;
  const code = route.code && js.some((j) => j.code === route.code) ? route.code : (js.find((j) => j.code === HOME_COUNTRY) ?? js[0])?.code ?? null;
  const j = js.find((x) => x.code === code) ?? null;
  const roles = new Set(j?.roles ?? []);
  // C.5.2: onboarding only for platform administrators; the regional view for people with Transition access (a
  // platform administrator has none: Core refuses them every data route).
  const visible = SECTIONS.filter(([k]) => (k === 'onboarding' ? !!me.platformAdmin : k === 'regional' ? (me.regional || !!j) : !!j)
    && (k !== 'review' || roles.has('reviewer') || roles.has('publisher')) && (k !== 'submissions' || roles.size > 0)
    // C.6.3: contributions for contributors, reviewers and publishers (never viewers); shown only where the feature is on.
    && (k !== 'contributions' || (!!me.contributionsEnabled && ['contributor', 'reviewer', 'publisher'].some((r) => roles.has(r)))));
  const [section, label] = visible.find(([k]) => k === route.section) ?? visible[0]!;
  return { js, code, j, roles, visible, section, label };
}

export function TransitionApp() {
  const [token, setToken] = useState<string | null>(store.get());
  const [auth, setAuth] = useState<AuthState & { checking: boolean }>({ mode: null, oidc: null, error: '', retryable: false, checking: true });
  const [authTry, setAuthTry] = useState(0);
  const [route, setRoute] = useState(parse());
  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'warn' } | null>(null);
  const [welcome, setWelcome] = useState<string | null>(null);
  useEffect(() => { const f = () => setRoute(parse()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => {
    (async () => {
      // Fail closed: if the sign-in mode cannot be determined, offer no sign-in at all (never the demo accounts).
      let a: AuthState;
      try { a = resolveAuth(await createTroposClient({ baseUrl: API, timeoutMs: 10_000 }).meta(), location.origin); } catch { a = authUnreachable(); }
      if (a.mode !== 'dev') { store.set(null); setToken(null); } // a stored development token is never used outside development mode
      if (a.mode === 'oidc' && a.oidc) {
        const q = new URLSearchParams(location.search);
        if (q.has('code') || q.has('error')) {
          // C.7.2: the web server (BFF) exchanges the code, accepts a pending invitation and starts the session.
          let ret = '';
          try {
            const r = await completeBffSignIn(location.href, kv);
            ret = r.returnHash;
            holder.adopt(r.accessToken); setToken(r.accessToken);
            if (r.invitation) { kv.set(INVITE_KEY, null); setWelcome(`Invitation accepted: you are now a ${r.invitation.role} for ${r.invitation.jurisdiction}.`); }
          } catch (e) { a = { ...a, error: e instanceof Error ? e.message : 'Sign-in failed' }; }
          history.replaceState(null, '', '/' + (ret || ''));
          if (ret) setRoute(parse());
        } else try { setToken(await holder.accessToken()); } catch { a = authUnreachable(); } // C.10.8: no answer is not "signed out"
      }
      setAuth({ ...a, checking: false });
    })();
  }, [authTry]);
  const client = useMemo(() => auth.mode === 'oidc'
    ? createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: async () => { const ok = await holder.refresh(); if (!ok) setToken(null); return ok; }, timeoutMs: 20_000 })
    : createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token, auth.mode]);
  const signIn = async (email: string) => {
    if (auth.mode === 'oidc') { if (auth.oidc) location.assign(await beginBffSignIn(kv, { redirectUri: `${location.origin}/`, returnHash: location.hash })); return; }
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); store.set(r.token); setToken(r.token); } catch (e) { setToast({ msg: errText(e), tone: 'warn' }); }
  };
  useEffect(() => { // Experience Centre deep link (development sign-in only): /?as=<synthetic account>
    if (auth.mode !== 'dev') return;
    const as = new URLSearchParams(location.search).get('as');
    // Drop the previous account first: nothing of it may be shown while the new sign-in completes.
    if (as && (ACCOUNTS.some((a) => a.email === as) || ADMIN_ACCOUNTS.includes(as))) { history.replaceState(null, '', '/' + location.hash); store.set(null); setToken(null); void signIn(as); }
  }, [auth.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const bearer = async () => (auth.mode === 'oidc' ? await holder.accessToken() : token);
  const signOut = async () => { if (auth.mode === 'oidc') await holder.clear(); store.set(null); setToken(null); location.hash = ''; };

  const me = useLoad<Me>(token && auth.mode ? () => client.request('GET', '/v1/transition/me') : null, [token, client, auth.mode]);
  // Called a fixed number of times per render by Onboarding (always the same paths order), so hook order is stable.
  const loadFor = <T,>(path: string) => useLoad<T>(path ? () => client.request<T>('GET', path) : null, [path, client]); // eslint-disable-line react-hooks/rules-of-hooks
  const notify = (msg: string, tone: 'ok' | 'warn' = 'ok') => { setToast({ msg, tone }); setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), 6000); };

  // Which screen this is (C.10.6). Worked out before the early returns below, because a hook runs on every render.
  const here = token && auth.mode && me.data ? placeOf(route, me.data) : null;
  useScreen({ title: here ? `${here.label}${here.j && here.section !== 'regional' ? `, ${here.j.name}` : ''}` : null, product: 'Tropos Transition', screen: here ? here.section : null, part: here?.code ?? '' });

  if (auth.checking) return <main className="tt-main"><p className="sub" role="status">Checking sign-in…</p></main>;
  // C.6.2 / C.7.2: invitation links. Development: accepted directly (the API signs the person in). Identity provider:
  // the person gives their name, signs in (fresh), and the web server accepts the invitation for exactly that identity
  // before starting the session. No account needs to exist beforehand.
  const inviteToken = new URLSearchParams(location.search).has('invitation') ? kv.get(INVITE_KEY) as string | null : null;
  if (inviteToken) return <AcceptInvitation api={API} token={inviteToken} mode={auth.mode === 'oidc' ? 'oidc' : 'dev'}
    onStartSignIn={async (displayName) => {
      if (await holder.accessToken().catch(() => null)) await holder.clear(); // never carry another person's session into an acceptance
      location.assign(await beginBffSignIn(kv, { redirectUri: `${location.origin}/`, invitation: { kind: 'transition', token: inviteToken, displayName }, fresh: true }));
    }}
    onCancel={() => { kv.set(INVITE_KEY, null); location.assign('/'); }}
    onSignedIn={(t) => { kv.set(INVITE_KEY, null); if (t && auth.mode === 'dev') { store.set(t); setToken(t); history.replaceState(null, '', '/'); } else location.assign('/'); }} />;
  if (!token || !auth.mode) return <SignIn auth={auth} onSignIn={signIn} onRetry={() => { setAuth((x) => ({ ...x, checking: true })); setAuthTry((n) => n + 1); }} />;
  // Only a refusal means "no access". A busy or unreachable Core is said as that, with a way to try again: the person used to
  // be told that they had no access, and could only sign out (C.10.6).
  if (me.error) return (
    <main className="tt-main"><div className="card" role="alert">
      <h1 className="tt-brand-title">{me.refused ? 'No Tropos Transition access' : 'Tropos Transition could not be opened'}</h1>
      <p className="sub">{me.error}</p>
      <div className="row">{me.refused ? null : <Button variant="primary" onClick={me.reload}>Try again</Button>}<Button onClick={signOut}>Sign out</Button></div>
    </div></main>);
  if (!me.data) return <main className="tt-main"><p className="sub" role="status">Loading…</p></main>;
  const { js, code, j, roles, visible, section } = here!;
  const go = (s: Section, c = code) => { location.hash = `#/${s}${c ? `/${c}` : ''}`; };

  return (
    <>
      <header className="tt-bar">
        <div className="tt-brand"><h1 className="tt-brand-title">Tropos Transition</h1><span>Energy Transition &amp; Climate Intelligence{auth.mode === 'dev' ? <> · <a href={experienceCentreUrl(location)}>Back to the Experience Centre</a></> : null}</span></div>
        <div className="row">
          {js.length ? (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Country
              <Select value={code ?? ''} onChange={(e) => go(section, e.target.value)}>{js.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</Select>
            </label>
          ) : null}
          <span className="sub tt-who">{j ? `${j.agency} · ${j.roles.join(', ')}` : me.data.regional ? 'Regional analyst' : me.data.platformAdmin ? 'Platform administrator · onboarding only' : ''}</span>
          <Button onClick={signOut}>Sign out</Button>
        </div>
      </header>
      <div className="tt-body">
      <nav className="tt-nav" aria-label="Sections" data-nav-row="">
        {GROUPS.map(([group, items]) => {
          const shown = items.filter(([k]) => visible.some(([v]) => v === k));
          return shown.length ? (
            <div key={group} className="tt-nav__group"><span className="tt-nav__label" aria-hidden>{group}</span>
              {shown.map(([k, label]) => <a key={k} href={`#/${k}${code ? `/${code}` : ''}`} aria-current={k === section ? 'page' : undefined}>{label}</a>)}
            </div>) : null;
        })}
      </nav>
      <main className="tt-main">
        {/* Phase 6.7: the Public data section shows real published statistics, so the synthetic warning names what it
            covers (the submitted datasets) instead of contradicting the figures on that page. */}
        {me.data.synthetic ? (section === 'public'
          ? <div className="banner" role="note"><b>Real public statistics on this page.</b> The rest of Tropos Transition uses synthetic demonstration datasets (every submission is invented; Islands A and B are fictional). Nothing on this page was submitted through Tropos.</div>
          : <div className="banner" role="note"><b>Synthetic demonstration data.</b> The submitted datasets here were not supplied by a government, utility or regulator. Figures of Grenada, Barbados, Saint Lucia and Jamaica are invented, and no institution there has adopted or endorsed Tropos. Islands A and B are fictional. Real published statistics are under Public data.</div>) : null}
        {welcome ? <div role="status" className="banner" style={{ background: 'var(--ok-bg)', color: 'var(--ok-fg)' }}>{welcome} <button type="button" onClick={() => setWelcome(null)}>Dismiss</button></div> : null}
        {toast ? <div role="status" className={`banner`} style={toast.tone === 'ok' ? { background: 'var(--ok-bg)', color: 'var(--ok-fg)' } : undefined}>{toast.msg}</div> : null}
        {/* Another country starts every part afresh: an opened history, a checked file or a half-written note of the country before
            must not stand under the new name (C.10.6). The comparison and the onboarding are not about one country. */}
        <Fragment key={section === 'regional' || section === 'onboarding' ? section : `${section}/${code}`}>
        {section === 'dashboard' && code ? <Dashboard client={client} code={code} name={j?.name ?? code} /> : null}
        {section === 'public' && code ? <PublicData client={client} code={code} bearer={bearer} /> : null}
        {section === 'analytics' && code ? <Analytics key={code} client={client} code={code} /> : null}
        {section === 'quality' && code ? <Quality client={client} code={code} /> : null}
        {section === 'register' && code ? <Register client={client} code={code} /> : null}
        {section === 'ndc' && code ? <Ndc client={client} code={code} /> : null}
        {section === 'submissions' && j ? <Submissions client={client} j={j} canSubmit={roles.has('contributor')} notify={notify} /> : null}
        {section === 'review' && code ? <Review client={client} code={code} roles={roles} notify={notify} /> : null}
        {section === 'contributions' && j ? <Contributions client={client} j={j} notify={notify} /> : null}
        {section === 'methodology' ? <>{code ? <Approvals client={client} code={code} notify={notify} /> : null}{code ? <ReportingPeriods client={client} code={code} notify={notify} canRecord={!!me.data.jurisdictions.find((j) => j.code === code)?.roles.includes('publisher')} /> : null}<Methodology methods={me.data.methods} factors={(me.data as any).factors} /></> : null}
        {section === 'reports' && code ? <Reports client={client} code={code} bearer={bearer} /> : null}
        {section === 'regional' ? <Regional client={client} /> : null}
        {section === 'onboarding' ? <Onboarding client={client} load={loadFor} /> : null}
        </Fragment>
        <p className="sub" style={{ margin: 0 }}>{me.data.disclaimer}</p>
      </main>
      </div>
    </>
  );
}

function SignIn({ auth, onSignIn, onRetry }: { auth: AuthState; onSignIn: (email: string) => void; onRetry: () => void }) {
  return (
    <main className="tt-main" style={{ maxWidth: 720 }}>
      <div className="card">
        <div className="tt-brand"><h1 className="tt-brand-title">Tropos Transition</h1><span>Energy Transition &amp; Climate Intelligence</span></div>
        <p className="sub">For governments, utilities, regulators and regional institutions. Data is isolated by country and released only through review and approval.</p>
        {auth.error ? <p className="banner" role="alert">{auth.error}</p> : null}
        {auth.mode === null ? (auth.retryable ? <button onClick={onRetry}>Try again</button> : null)
          : auth.mode === 'oidc' ? <button className="primary" onClick={() => onSignIn('')}>Sign in</button> : (
          <>
            <h2 style={{ marginTop: 12 }}>Demonstration accounts (synthetic)</h2>
            <p className="sub">Every person and every figure is invented. No government, utility or regulator has adopted Tropos or supplied data.</p>
            <div className="tt-accounts">
              <div className="tt-accounts__main">{ACCOUNTS.filter((a) => a.group === 'compare').map((a) => (
                <button key={a.email} className="tt-account" onClick={() => onSignIn(a.email)}><b>{a.label}</b><span className="sub">{a.note}</span></button>))}</div>
              {ACCOUNT_GROUPS.map(([g, name]) => (
                <div key={g} className="tt-accounts__row" role="group" aria-label={name}><Country code={g} name={name} />
                  <div>{ACCOUNTS.filter((a) => a.group === g).map((a) => <Button key={a.email} size="sm" aria-label={`${a.note}: ${a.label}`} onClick={() => onSignIn(a.email)}>{a.note.charAt(0).toUpperCase() + a.note.slice(1)}</Button>)}</div></div>))}
            </div>
            <p className="tt-foot">A contributor submits data, a reviewer checks it, a publisher approves and publishes it. A viewer reads what is published.</p>
          </>
        )}
      </div>
    </main>
  );
}

