// Administration forms (Users & access, Organisations). Same card, type and colour system as the design.
import { useState } from 'react';
import { codeFrom } from '@tropos/shared';
import { useAsk } from '@tropos/ui-web';
import { orgKind } from './model/format';

const card = { marginTop: '14px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '12px', padding: '18px' } as const;
const h = { font: '600 15px Archivo,sans-serif' } as const;
const sub = { marginTop: '4px', font: '400 12.5px Archivo,sans-serif', color: '#5F6270' } as const;
const input = { height: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', minWidth: 0, background: '#fff' } as const;
const btn = { height: '34px', padding: '0 13px', border: '1px solid #D8D5CF', background: '#fff', borderRadius: '8px', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' } as const;
const dark = { ...btn, background: '#174C4F', border: '1px solid #174C4F', color: '#F1F5F3' } as const;
const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;
const pill = (bg: string, fg: string) => ({ padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "500 11px 'JetBrains Mono',monospace", whiteSpace: 'nowrap' as const });

/** The roles that an organisation can give, in the words of the person who receives one. Core decides again who may give what (identity.ts). */
export const INVITE_ROLES: { group: string; roles: [value: string, label: string, can: string][] }[] = [
  { group: 'Solar and storage (Tropos Energy)', roles: [
    ['energy_owner', 'Energy owner', 'Sees every facility and its reports, accepts reports and finished work, approves service companies.'],
    ['energy_manager', 'Energy manager', 'Runs the facilities: equipment, readings, work and reports. For REAP\'s staff, or your own technical manager.'],
    ['om_technician', 'Maintenance technician', 'Sees facilities and carries out work orders.']] },
  { group: 'Work on site (Tropos Field, for a service company)', roles: [
    ['field_technician', 'Field technician', 'Carries out the visits that are assigned to them.'],
    ['field_engineer', 'Field engineer', 'As a technician, and may update work orders.'],
    ['field_supervisor', 'Field supervisor', 'Plans visits and checks what was recorded.'],
    ['dispatcher', 'Dispatcher', 'Plans visits and says who goes.'],
    ['service_manager', 'Service manager', 'Plans, checks, and asks customers for approval to work.']] },
  { group: 'Fleet and charging', roles: [
    ['fleet_driver', 'Fleet driver', 'Uses the vehicles that are assigned to them.'],
    ['fleet_manager', 'Fleet manager', 'Runs vehicles, departures and charging.'],
    ['site_owner', 'Site owner', 'Sees charging at their own sites.']] },
  { group: 'Administration', roles: [['org_admin', 'Organisation administrator', 'Invites people and takes access away. Sees no energy data by this role alone.']] },
];
export const roleLabel = (value: string) => INVITE_ROLES.flatMap((g) => g.roles).find(([v]) => v === value)?.[1] ?? value.replace(/_/g, ' ');

/** An invitation is a link that a person can open. A code alone helped nobody: there is no page to type it in (C.11B). */
function InviteLink({ token, who, lead }: { token: string; who: string; lead: string }) {
  const link = `${location.origin}/?invite=${token}`, [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div role="status" style={{ margin: '10px 0 0', padding: '10px 12px', background: '#FDF6E7', borderRadius: '9px', font: '400 13px/1.5 Archivo,sans-serif', color: '#7A4E06' }}>
      <p style={{ margin: 0 }}>{lead} Unless this installation sends e-mail, give this link to {who} yourself, in a way that nobody else can read. It works once, for seven days.</p>
      <p style={{ margin: '6px 0', font: "400 12px/1.5 'JetBrains Mono',monospace", wordBreak: 'break-all' }}>{link}</p>
      <button type="button" style={btn} onClick={() => { void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false)); }}>Copy the link</button>
      {copied == null ? null : <span> {copied ? 'Copied.' : 'This browser did not allow it. Select the link and copy it.'}</span>}
    </div>
  );
}

export function InviteForm({ invite, organisations }: { invite: (email: string, role: string, organisationId?: string) => Promise<string | null>; organisations?: { id: string; name: string }[] }) {
  const [email, setEmail] = useState(''), [role, setRole] = useState('energy_owner'), [org, setOrg] = useState(''), [made, setMade] = useState<{ token: string; email: string } | null>(null);
  const can = INVITE_ROLES.flatMap((g) => g.roles).find(([v]) => v === role)?.[2];
  return (<>
    <form onSubmit={async (e) => { e.preventDefault(); const to = email.trim(), token = await invite(to, role, org || undefined); setMade(token ? { token, email: to } : null); if (token) setEmail(''); }} style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))', gap: '10px', alignItems: 'end' }}>
      {organisations ? <label style={lbl}>Organisation<select required value={org} onChange={(e) => setOrg(e.target.value)} style={input}><option value="">Choose…</option>{organisations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label> : null}
      <label style={lbl}>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={input} /></label>
      <label style={lbl}>Role<select value={role} onChange={(e) => setRole(e.target.value)} style={input}>{INVITE_ROLES.map((g) => <optgroup key={g.group} label={g.group}>{g.roles.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>)}</select></label>
      <button type="submit" style={dark}>Send invitation</button>
    </form>
    <p style={{ ...sub, margin: '8px 0 0' }}>{roleLabel(role)}: {can}</p>
    {made ? <InviteLink token={made.token} who={made.email} lead="Invitation created." /> : null}
  </>);
}

export interface AccessAdminProps {
  tenantId: string;
  /** null: they could not be read. */ invitations: { id: string; email: string; role: string; state: string; expiresAt: string }[] | null; invitationsMore?: string | null;
  users: { id: string; name: string; role: string; canDeactivate: boolean }[];
  invite: (email: string, role: string) => Promise<string | null>;
  revoke: (id: string) => void;
  deactivate: (userId: string) => void;
}

export function AccessAdmin(a: AccessAdminProps) {
  const [ask, question] = useAsk();
  return (
    <div style={card}>
      {question}
      <div style={h}>Invite people</div>
      <div style={sub}>Invitations are single-use and expire after 7 days. Organisation administrators can't grant platform or government roles. Every change is audited.</div>
      <InviteForm invite={(email, role) => a.invite(email, role)} />
      <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {!a.invitations?.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#5F6270' }}>{a.invitations ? 'No invitations yet.' : 'The invitations could not be loaded. Load the page again to see them.'}</p> : null}
        {(a.invitations ?? []).map((i) => (
          <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '9px 0', borderTop: '1px solid #EFEDE8' }}>
            <div style={{ minWidth: 0 }}><div style={{ font: '500 13px Archivo,sans-serif' }}>{i.email}</div><div style={{ font: '400 12px Archivo,sans-serif', color: '#5F6270' }}>{roleLabel(i.role)} · expires {i.expiresAt.slice(0, 10)}</div></div>
            <span style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={i.state === 'pending' ? pill('#EEF1FE', '#2B54D8') : i.state === 'accepted' ? pill('#E6F4F0', '#0A6E55') : pill('#F2F0EB', '#54576A')}>{i.state.toUpperCase()}</span>
              {i.state === 'pending' ? <button onClick={() => a.revoke(i.id)} style={{ ...btn, height: '28px' }}>Revoke</button> : null}
            </span>
          </div>
        ))}
        {a.invitationsMore ? <p style={{ ...sub, margin: 0 }}>{a.invitationsMore}</p> : null}
      </div>
      {a.users.some((u) => u.canDeactivate) ? (
        <div style={{ marginTop: '16px' }}>
          <div style={h}>Deactivate access</div>
          <div style={sub}>Takes effect immediately: all of the person's sessions are revoked. Their records stay for audit.</div>
          <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {a.users.filter((u) => u.canDeactivate).map((u) => <button key={u.id + u.role} onClick={async () => { if (await ask({ title: `Deactivate ${u.name}?`, consequence: 'They are signed out everywhere at once. Their records stay for audit.', confirmLabel: 'Deactivate', danger: true }) != null) a.deactivate(u.id); }} style={btn}>{u.name} · {u.role.replace(/_/g, ' ')}</button>)}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface OnboardProps { organisations?: { id: string; name: string }[]; invite?: (email: string, role: string, organisationId?: string) => Promise<string | null>; plans: { id: string; name: string }[]; onboard: (f: { id: string; name: string; kind: string; planId: string; products: string[]; adminEmail: string }) => Promise<string | null> }

export function OnboardOrg(o: OnboardProps) {
  const [f, setF] = useState({ id: '', name: '', kind: 'fleet', planId: o.plans[0]?.id ?? '', adminEmail: '' }), [ownId, setOwnId] = useState(false), id = ownId ? f.id : codeFrom('ten_', f.name);
  const [token, setToken] = useState<string | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div style={card}>
      <div style={h}>Onboard an organisation</div>
      <div style={sub}>Creates the organisation and a single-use invitation for its first administrator, who must sign in with multi-factor authentication.</div>
      <form onSubmit={async (e) => { e.preventDefault(); const products = f.kind === 'energy_client' ? ['energy'] : f.kind === 'consumer' ? ['driver'] : ['operations', 'driver']; setToken(await o.onboard({ ...f, id, products })); }}
        style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: '10px', alignItems: 'end' }}>
        <label style={lbl}>Name<input required minLength={3} value={f.name} onChange={set('name')} style={input} /></label>
        <label style={lbl}>Organisation id<input required pattern="ten_[a-z0-9_]{3,40}" title="ten_ and at least three small letters, numbers or _" value={id} onChange={(e) => { setOwnId(true); set('id')(e); }} style={input} /></label>
        <label style={lbl}>Type<select value={f.kind} onChange={set('kind')} style={input}>{['fleet', 'cpo', 'government', 'site_host', 'energy_client'].map((k) => <option key={k} value={k}>{orgKind(k)}</option>)}</select></label>
        <label style={lbl}>Plan<select value={f.planId} onChange={set('planId')} style={input}>{o.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label style={lbl}>First administrator email<input type="email" required value={f.adminEmail} onChange={set('adminEmail')} style={input} /></label>
        <button type="submit" style={dark}>Create organisation</button>
      </form>
      {token ? <InviteLink token={token} who="the first administrator" lead="Organisation created." /> : null}
      {o.invite ? <div style={{ marginTop: '16px' }}><div style={h}>Invite a person to an organisation</div><div style={sub}>For example the owner of the facilities, and REAP's energy manager. An administrator sees no energy data by that role alone, and nobody can give a role to themselves.</div><InviteForm invite={o.invite} organisations={o.organisations ?? []} /></div> : null}
    </div>
  );
}
