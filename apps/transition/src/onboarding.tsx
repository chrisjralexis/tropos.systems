// Tropos Transition onboarding (Phase C.5.2, ONB-01): platform administrators configure a jurisdiction, its
// agencies, electricity systems and institutional roles. Every form has "Check" (a dry run: validated by Core,
// nothing written) and "Apply". Core enforces every rule (platform administrators only, no self-grant, separation of
// duties, history protection); this screen only presents them. No institutional approval is implied by any of it.
import { useState } from 'react';
import type { createTroposClient } from '@tropos/api-client';
import { endOfList } from '@tropos/shared';
import { useAsk } from '@tropos/ui-web';

type Client = ReturnType<typeof createTroposClient>;
type Result = { tone: 'ok' | 'warn'; text: string } | null;

function useAction(client: Client, onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const run = async (path: string, body: Record<string, unknown>, dryRun: boolean) => {
    setBusy(true); setResult(null);
    try {
      const r = await client.request<{ action: string; dryRun: boolean; note?: string; token?: string; expiresAt?: string }>('POST', path, { ...body, dryRun });
      // C.6.2: outside production the API returns an invitation's single-use token; show the acceptance link for testers.
      const link = r.token ? ` Sandbox acceptance link (single use, expires ${r.expiresAt?.slice(0, 10) ?? 'in 7 days'}): ${location.origin}/?invite=${r.token}` : '';
      setResult({ tone: 'ok', text: `${r.dryRun ? 'Check passed: would be ' : ''}${r.action}${r.dryRun ? ' (nothing written)' : ''}.${r.note ? ` ${r.note}` : ''}${link}` });
      if (!r.dryRun) onDone();
    } catch (e) {
      setResult({ tone: 'warn', text: (e as Error).message || 'The request failed.' });
    } finally { setBusy(false); }
  };
  return { busy, result, run };
}

function Feedback({ r }: { r: Result }) {
  return r ? <p className={r.tone === 'ok' ? 'sub' : 'banner'} role={r.tone === 'ok' ? 'status' : 'alert'} style={{ marginTop: 8 }}>{r.text}</p> : null;
}

function Buttons({ busy, onRun }: { busy: boolean; onRun: (dry: boolean) => void }) {
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <button type="button" disabled={busy} onClick={() => onRun(true)}>Check</button>
      <button type="button" disabled={busy} onClick={() => onRun(false)}>Apply</button>
    </div>
  );
}

export function Onboarding({ client, load }: { client: Client; load: <T>(path: string) => { data?: T; error?: string; reload?: () => void } }) {
  const list = load<{ data: any[] }>('/v1/transition/admin/jurisdictions');
  const [sel, setSel] = useState<string>('');
  const detail = load<any>(sel ? `/v1/transition/admin/jurisdictions/${sel}` : '');
  const invs = load<{ data: any[]; truncated: boolean }>(sel ? `/v1/transition/admin/jurisdictions/${sel}/invitations` : '');
  const refresh = () => { list.reload?.(); detail.reload?.(); invs.reload?.(); };
  const jur = useAction(client, refresh), ag = useAction(client, refresh), sy = useAction(client, refresh), mem = useAction(client, refresh), inv = useAction(client, refresh);
  const [vf, setVf] = useState({ email: '', agencyId: '', role: 'viewer' });
  // C.9.0 (TRN-01): failures are shown on the page next to the invitations (they used to open a browser alert box).
  const [invErr, setInvErr] = useState<string | null>(null);
  const [ask, question] = useAsk();
  const revoke = async (id: string) => {
    if (await ask({ title: 'Revoke this invitation?', consequence: 'Its link stops working immediately.', confirmLabel: 'Revoke invitation', danger: true }) == null) return;
    setInvErr(null);
    try { await client.request('POST', `/v1/transition/admin/invitations/${id}/revoke`, {}); setRenewed('Invitation revoked. Its link no longer works.'); refresh(); }
    catch (e) { setInvErr(`The invitation was not revoked: ${(e as Error).message}`); }
  };
  // C.7.2 (C7-04): a new link replaces a pending or expired invitation; the old one is kept as history and stops working.
  const [renewed, setRenewed] = useState<string | null>(null);
  const renew = async (id: string) => {
    if (await ask({ title: 'Send a new link?', consequence: 'The current link stops working immediately. The new one is valid for 7 days.', confirmLabel: 'Send new link' }) == null) return;
    setInvErr(null);
    try {
      const r = await client.request<{ token?: string; expiresAt: string }>('POST', `/v1/transition/admin/invitations/${id}/renew`, {});
      setRenewed(`New link issued, valid until ${r.expiresAt.slice(0, 10)}.${r.token ? ` Sandbox acceptance link (single use): ${location.origin}/?invite=${r.token}` : ' It is sent to the person by e-mail.'}`);
      refresh();
    } catch (e) { setInvErr(`No new link was issued: ${(e as Error).message}`); }
  };
  const [jf, setJf] = useState({ code: '', name: '', demonstration: '' as '' | 'yes' | 'no' });
  const [af, setAf] = useState({ id: '', name: '', kind: 'ministry' });
  const [sf, setSf] = useState({ id: '', name: '', boundaryNote: '' });
  const [mf, setMf] = useState({ email: '', agencyId: '', role: 'viewer' });

  return (
    <>
      {question}
      <section className="card" aria-labelledby="onb-h">
        <h2 id="onb-h">Jurisdiction onboarding</h2>
        <p className="sub">Platform administrators only. Software configuration of a jurisdiction for Tropos Transition. It records no agreement, mandate or methodology approval: those remain institutional requirements (onboarding checklist).</p>
        {list.error ? <p className="banner" role="alert">{list.error}</p> : !list.data ? <p className="sub" role="status">Loading…</p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Jurisdictions"><table>
            <thead><tr><th>Code</th><th>Name</th><th>Status</th><th className="num">Agencies</th><th className="num">Systems</th><th className="num">People</th><th className="num">Datasets</th><th /></tr></thead>
            <tbody>{list.data.data.map((j) => (
              <tr key={j.code}><td>{j.code}</td><td>{j.name}</td><td>{j.demonstration ? <span className="pill warn">DEMONSTRATION</span> : 'Real'}{j.locked.demonstration ? <span className="sub"> · status fixed (has data)</span> : null}</td>
                <td className="num">{j.counts.agencies}</td><td className="num">{j.counts.systems}</td><td className="num">{j.counts.people}</td><td className="num">{j.counts.datasets}</td>
                <td><button type="button" onClick={() => setSel(j.code)} aria-pressed={sel === j.code}>Open</button></td></tr>))}</tbody>
          </table></div>
        )}
      </section>

      <section className="card" aria-labelledby="onb-new-h">
        <h2 id="onb-new-h">Add a jurisdiction</h2>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <label>Code (ISO 3166-1 alpha-2)<input value={jf.code} maxLength={2} size={4} onChange={(e) => setJf({ ...jf, code: e.target.value.toUpperCase() })} /></label>
          <label>Name<input value={jf.name} onChange={(e) => setJf({ ...jf, name: e.target.value })} /></label>
          <fieldset style={{ border: 0, padding: 0 }}><legend className="sub">Status (required)</legend>
            <label style={{ display: 'inline-flex', gap: 4 }}><input type="radio" name="demo" checked={jf.demonstration === 'no'} onChange={() => setJf({ ...jf, demonstration: 'no' })} />Real</label>{' '}
            <label style={{ display: 'inline-flex', gap: 4 }}><input type="radio" name="demo" checked={jf.demonstration === 'yes'} onChange={() => setJf({ ...jf, demonstration: 'yes' })} />Demonstration (synthetic data only)</label>
          </fieldset>
        </div>
        <Buttons busy={jur.busy} onRun={(d) => jur.run('/v1/transition/admin/jurisdictions', { code: jf.code, name: jf.name, ...(jf.demonstration ? { demonstration: jf.demonstration === 'yes' } : {}) }, d)} />
        <Feedback r={jur.result} />
      </section>

      {sel ? (
        <section className="card" aria-labelledby="onb-det-h">
          <h2 id="onb-det-h">{sel}: configuration</h2>
          {detail.error ? <p className="banner" role="alert">{detail.error}</p> : !detail.data ? <p className="sub" role="status">Loading…</p> : (
            <>
              <p className="sub">{detail.data.demonstration ? 'Demonstration jurisdiction: synthetic data only.' : 'Real jurisdiction: synthetic data is never accepted.'} {detail.data.readiness.note}</p>
              <ul aria-label="Software readiness checks">{detail.data.readiness.softwareChecks.map((x: any) => <li key={x.item}>{x.ok ? '✓' : '✗'} {x.item}</li>)}</ul>
              <h3>Agencies</h3>
              <ul>{detail.data.agencies.map((a: any) => <li key={a.id}>{a.name} <span className="sub">({a.kind}, {a.id})</span></li>)}</ul>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label>Agency id<input value={af.id} placeholder={`tag_${sel.toLowerCase()}_…`} onChange={(e) => setAf({ ...af, id: e.target.value })} /></label>
                <label>Name<input value={af.name} onChange={(e) => setAf({ ...af, name: e.target.value })} /></label>
                <label>Kind<select value={af.kind} onChange={(e) => setAf({ ...af, kind: e.target.value })}>{['ministry', 'utility', 'regulator', 'statistics', 'developer'].map((k) => <option key={k}>{k}</option>)}</select></label>
              </div>
              <Buttons busy={ag.busy} onRun={(d) => ag.run(`/v1/transition/admin/jurisdictions/${sel}/agencies`, af, d)} /><Feedback r={ag.result} />
              <h3>Electricity systems (reporting boundaries)</h3>
              <ul>{detail.data.systems.map((s: any) => <li key={s.id}>{s.name} <span className="sub">({s.id}) · {s.boundaryNote}{s.inUse ? ' · boundary fixed: data submitted' : ''}</span></li>)}</ul>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label>System id<input value={sf.id} placeholder={`${sel}-MAIN`} onChange={(e) => setSf({ ...sf, id: e.target.value.toUpperCase() })} /></label>
                <label>Name<input value={sf.name} onChange={(e) => setSf({ ...sf, name: e.target.value })} /></label>
                <label>Boundary (as confirmed by the utility or regulator)<input value={sf.boundaryNote} onChange={(e) => setSf({ ...sf, boundaryNote: e.target.value })} /></label>
              </div>
              <Buttons busy={sy.busy} onRun={(d) => sy.run(`/v1/transition/admin/jurisdictions/${sel}/systems`, sf, d)} /><Feedback r={sy.result} />
              <h3>People and roles</h3>
              <ul>{detail.data.members.map((m: any) => <li key={`${m.userId}-${m.role}`}>{m.displayName} <span className="sub">({m.email}) · {m.role} · {m.agencyId}</span></li>)}</ul>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label>E-mail of an existing Tropos account<input type="email" value={mf.email} onChange={(e) => setMf({ ...mf, email: e.target.value })} /></label>
                <label>Agency<select value={mf.agencyId} onChange={(e) => setMf({ ...mf, agencyId: e.target.value })}><option value="">Choose…</option>{detail.data.agencies.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                <label>Role<select value={mf.role} onChange={(e) => setMf({ ...mf, role: e.target.value })}>{['viewer', 'contributor', 'reviewer', 'publisher'].map((r) => <option key={r}>{r}</option>)}</select></label>
              </div>
              <p className="sub">{detail.data.demonstration ? 'Demonstration: one person may hold several workflow roles.' : 'Real jurisdiction: one person holds at most one of contributor, reviewer and publisher.'}</p>
              <Buttons busy={mem.busy} onRun={(d) => mem.run(`/v1/transition/admin/jurisdictions/${sel}/members`, mf, d)} /><Feedback r={mem.result} />
              <h3>Invite a person (no Tropos account needed)</h3>
              <p className="sub">The person receives a single-use link valid for 7 days and gets exactly this role, for this agency, in {sel} only. They do not become a member of any commercial organisation. Platform administrators cannot be invited.</p>
              <div className="row" style={{ alignItems: 'flex-end' }}>
                <label>E-mail<input type="email" value={vf.email} onChange={(e) => setVf({ ...vf, email: e.target.value })} /></label>
                <label>Agency<select value={vf.agencyId} onChange={(e) => setVf({ ...vf, agencyId: e.target.value })}><option value="">Choose…</option>{detail.data.agencies.map((a: any) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                <label>Role<select value={vf.role} onChange={(e) => setVf({ ...vf, role: e.target.value })}>{['viewer', 'contributor', 'reviewer', 'publisher'].map((r) => <option key={r}>{r}</option>)}</select></label>
              </div>
              <Buttons busy={inv.busy} onRun={(d) => inv.run(`/v1/transition/admin/jurisdictions/${sel}/invitations`, vf, d)} /><Feedback r={inv.result} />
              {renewed ? <p className="banner" role="status" style={{ background: 'var(--ok-bg)', color: 'var(--ok-fg)' }}>{renewed}</p> : null}
              {invErr ? <p className="banner" role="alert">{invErr}</p> : null}
              {invs.data?.data.length ? (
                <div className="table-scroll" tabIndex={0} role="region" aria-label="Invitations"><table>
                  <thead><tr><th>E-mail</th><th>Role</th><th>Agency</th><th>State</th><th>Expires</th><th /></tr></thead>
                  <tbody>{invs.data.data.map((x: any) => (
                    <tr key={x.id}><td>{x.email}</td><td>{x.role}</td><td>{x.agencyName}</td><td>{x.state}</td><td>{x.expiresAt?.slice(0, 10)}</td>
                      <td>{x.state === 'pending' || x.state === 'expired' ? <button type="button" onClick={() => void renew(x.id)}>Renew</button> : null}
                        {x.state === 'pending' ? <> <button type="button" onClick={() => void revoke(x.id)}>Revoke</button></> : null}</td></tr>))}</tbody>
                </table>{invs.data.truncated ? <p className="sub">{endOfList(invs.data, invs.data.data.length, invs.data.data.filter((x: any) => x.state === 'pending').length)}</p> : null}</div>
              ) : <p className="sub">{invs.error ? `Invitations could not be loaded: ${invs.error}` : 'No invitations yet.'}</p>}
            </>
          )}
        </section>
      ) : null}
    </>
  );
}

/** C.6.2 / C.7.2: accept an institutional invitation from its link. Development: the API accepts and signs the person
 *  in. Identity provider: the person gives their name, then signs in; the web server accepts the invitation for the
 *  identity that signed in (the API checks the verified e-mail) and only then starts a Tropos session. */
export function AcceptInvitation({ api, token, mode, onSignedIn, onStartSignIn, onCancel }: { api: string; token: string; mode: 'dev' | 'oidc'; onSignedIn: (t: string | null) => void; onStartSignIn: (displayName: string) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const accept = async () => {
    setBusy(true); setResult(null);
    try {
      if (mode === 'oidc') { await onStartSignIn(name.trim()); return; }
      const r = await fetch(`${api}/v1/transition/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, displayName: name.trim() }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) { setResult({ tone: 'warn', text: b?.error?.message ?? 'The invitation could not be accepted.' }); return; }
      setResult({ tone: 'ok', text: `Accepted: you are now a ${b.role} for ${b.jurisdiction}.` });
      onSignedIn(b.token ?? null);
    } catch {
      setResult({ tone: 'warn', text: 'Tropos could not be reached. Check your connection and try again; the invitation is still valid.' });
    } finally { setBusy(false); }
  };
  return (
    <main className="tt-main"><section className="card" aria-labelledby="inv-h">
      <h2 id="inv-h">Accept your Tropos Transition invitation</h2>
      <p className="sub">This link works once. It gives you the role your institution's administrator chose, in one jurisdiction only.</p>
      {mode === 'oidc' ? <p className="sub">You will be asked to sign in with your organisation's account. Use the account for the e-mail address this invitation was sent to; any other account is refused.</p> : null}
      <label>Your name, as colleagues should see it<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" className="primary" disabled={busy || name.trim().length < 2} onClick={() => void accept()}>{mode === 'oidc' ? 'Sign in and accept' : 'Accept invitation'}</button>
        <button type="button" disabled={busy} onClick={onCancel}>Not now</button>
      </div>
      <Feedback r={result} />
    </section></main>
  );
}
