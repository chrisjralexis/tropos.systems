// Phase C.7.5: accept an organisation invitation in the browser (until C.7 it could only be accepted through the API).
// Same design as the sign-in screen. Development: the API accepts directly. Identity provider: the person gives their
// name and signs in (fresh); the web server (BFF) accepts the invitation for exactly that identity, then starts the
// session (C.7.2). The token is taken out of the address bar before anything else happens (main.tsx).
import { useEffect, useState } from 'react';
import { beginBffSignIn, createTroposClient, type KeyValueStore } from '@tropos/api-client';

const API = (import.meta.env?.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
export const INVITE_KEY = 'tropos.ops.invite';
const store: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* unavailable */ } },
};

/** Where the role leads: an owner of a solar system was left in Operations, which has nothing for them (C.11B). */
export const appOf = (role: string) => (/^(energy_|om_)/.test(role) ? 'Tropos Energy' : /^(field_technician|field_engineer)$/.test(role) ? 'Tropos Field' : /^(field_supervisor|dispatcher|service_manager)$/.test(role) ? 'Tropos Energy, under Field work' : role === 'fleet_driver' ? 'Tropos Driver' : 'Tropos Operations');

export function AcceptOrgInvitation({ token }: { token: string }) {
  const [mode, setMode] = useState<'dev' | 'oidc' | null | 'unreachable'>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  useEffect(() => { createTroposClient({ baseUrl: API, timeoutMs: 10_000 }).meta().then((m: any) => setMode(m.authMode === 'oidc' ? 'oidc' : 'dev'), () => setMode('unreachable')); }, []);
  const leave = () => { store.set(INVITE_KEY, null); location.assign('/'); };
  const accept = async () => {
    setBusy(true); setMsg(null);
    try {
      if (mode === 'oidc') {
        location.assign(await beginBffSignIn(store, { redirectUri: `${location.origin}/auth/callback`, invitation: { kind: 'organisation', token, displayName: name.trim() }, fresh: true }));
        return;
      }
      const r = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, displayName: name.trim() }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ tone: 'warn', text: b?.error?.message ?? 'The invitation could not be accepted.' }); return; }
      store.set(INVITE_KEY, null);
      const app = appOf(String((b as { role?: string }).role ?? ''));
      setMsg({ tone: 'ok', text: `Invitation accepted. Your work is in ${app}. In this sandbox, sign in from the Experience Centre with the synthetic account; in production you open that application and sign in with your organisation account.` });
    } catch { setMsg({ tone: 'warn', text: 'Tropos could not be reached. Check your connection and try again; the invitation is still valid.' }); }
    finally { setBusy(false); }
  };
  const box = { margin: '0 0 14px', padding: '10px 12px', borderRadius: '9px', font: '500 13px/1.45 Archivo,sans-serif' } as const;
  return (
    <div style={{ minHeight: '100vh', background: '#EDEBE6', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '7px 22px', background: '#E3E52C', color: '#174C4F', font: "600 11px 'JetBrains Mono',monospace", letterSpacing: '.14em' }}>TROPOS</div>
      <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <section aria-labelledby="inv-h" style={{ width: '100%', maxWidth: '440px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '14px', padding: '24px' }}>
          <div style={{ font: "600 12px/1 'JetBrains Mono',monospace", letterSpacing: '.3em', color: '#174C4F' }}>TROPOS</div>
          <h1 id="inv-h" style={{ margin: '10px 0 6px', font: '600 24px/1.2 Archivo,sans-serif', letterSpacing: '-.01em' }}>Accept your invitation</h1>
          <p style={{ margin: '0 0 14px', font: '400 14px/1.5 Archivo,sans-serif', color: '#54576A' }}>
            This link works once and gives you the role your organisation's administrator chose.{mode === 'oidc' ? ' You will sign in with your organisation account: use the account for the e-mail address this invitation was sent to. Any other account is refused.' : ''}
          </p>
          {mode === 'unreachable' ? <p role="alert" style={{ ...box, background: '#FDF1EF', color: '#8E2B20' }}>Tropos Core cannot be reached. Try again in a moment; the invitation is still valid.</p> : null}
          {msg ? <p role={msg.tone === 'warn' ? 'alert' : 'status'} style={{ ...box, background: msg.tone === 'ok' ? '#E6F4F0' : '#FDF1EF', color: msg.tone === 'ok' ? '#0A6E55' : '#8E2B20' }}>{msg.text}</p> : null}
          <label style={{ display: 'grid', gap: '6px', font: '500 13px Archivo,sans-serif', color: '#54576A' }}>Your name, as colleagues should see it
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} style={{ height: '40px', padding: '0 12px', border: '1px solid #D8D5CF', borderRadius: '9px', font: '400 14px Archivo,sans-serif' }} />
          </label>
          <button type="button" disabled={busy || !mode || mode === 'unreachable' || name.trim().length < 2 || msg?.tone === 'ok'} onClick={() => void accept()}
            style={{ width: '100%', height: '42px', marginTop: '14px', background: '#174C4F', color: '#F1F5F3', border: 0, borderRadius: '9px', font: '600 14px Archivo,sans-serif', cursor: 'pointer' }}>
            {mode === 'oidc' ? 'Sign in and accept' : 'Accept invitation'}
          </button>
          <button type="button" onClick={leave} style={{ width: '100%', height: '38px', marginTop: '8px', background: '#fff', color: '#174C4F', border: '1px solid #D8D5CF', borderRadius: '9px', font: '600 13px Archivo,sans-serif', cursor: 'pointer' }}>{msg?.tone === 'ok' ? 'Continue' : 'Not now'}</button>
        </section>
      </main>
    </div>
  );
}
