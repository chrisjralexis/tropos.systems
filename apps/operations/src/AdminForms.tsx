// Administration forms (Users & access, Organisations). Same card, type and colour system as the design.
import { useState } from 'react';
import { useAsk } from '@tropos/ui-web';

const card = { marginTop: '14px', background: '#fff', border: '1px solid #D8D5CF', borderRadius: '12px', padding: '18px' } as const;
const h = { font: '600 15px Archivo,sans-serif' } as const;
const sub = { marginTop: '4px', font: '400 12.5px Archivo,sans-serif', color: '#5F6270' } as const;
const input = { height: '34px', padding: '0 10px', border: '1px solid #D8D5CF', borderRadius: '8px', font: '400 13px Archivo,sans-serif', minWidth: 0, background: '#fff' } as const;
const btn = { height: '34px', padding: '0 13px', border: '1px solid #D8D5CF', background: '#fff', borderRadius: '8px', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' } as const;
const dark = { ...btn, background: '#174C4F', border: '1px solid #174C4F', color: '#F1F5F3' } as const;
const lbl = { display: 'grid', gap: '4px', font: '500 12px Archivo,sans-serif', color: '#54576A' } as const;
const pill = (bg: string, fg: string) => ({ padding: '2px 8px', borderRadius: '999px', background: bg, color: fg, font: "500 11px 'JetBrains Mono',monospace", whiteSpace: 'nowrap' as const });

export interface AccessAdminProps {
  tenantId: string;
  roles: { value: string; label: string }[];
  /** null: they could not be read. */ invitations: { id: string; email: string; role: string; state: string; expiresAt: string }[] | null; invitationsMore?: string | null;
  users: { id: string; name: string; role: string; canDeactivate: boolean }[];
  invite: (email: string, role: string) => Promise<string | null>;
  revoke: (id: string) => void;
  deactivate: (userId: string) => void;
}

export function AccessAdmin(a: AccessAdminProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(a.roles[0]?.value ?? 'fleet_driver');
  const [token, setToken] = useState<string | null>(null);
  const [ask, question] = useAsk();
  return (
    <div style={card}>
      {question}
      <div style={h}>Invite people</div>
      <div style={sub}>Invitations are single-use and expire after 7 days. Organisation administrators can't grant platform or government roles. Every change is audited.</div>
      <form onSubmit={async (e) => { e.preventDefault(); setToken(await a.invite(email.trim(), role)); setEmail(''); }} style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))', gap: '10px', alignItems: 'end' }}>
        <label style={lbl}>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} style={input} /></label>
        <label style={lbl}>Role<select value={role} onChange={(e) => setRole(e.target.value)} style={input}>{a.roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select></label>
        <button type="submit" style={dark}>Send invitation</button>
      </form>
      {token ? <p role="status" style={{ margin: '10px 0 0', padding: '10px 12px', background: '#FDF6E7', borderRadius: '9px', font: "400 12px/1.5 'JetBrains Mono',monospace", color: '#7A4E06', wordBreak: 'break-all' }}>No email service is connected in this build. Share this single-use invitation code securely: {token}</p> : null}
      <div style={{ marginTop: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {!a.invitations?.length ? <p style={{ margin: 0, font: '400 13px Archivo,sans-serif', color: '#5F6270' }}>{a.invitations ? 'No invitations yet.' : 'The invitations could not be loaded. Load the page again to see them.'}</p> : null}
        {(a.invitations ?? []).map((i) => (
          <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '9px 0', borderTop: '1px solid #EFEDE8' }}>
            <div style={{ minWidth: 0 }}><div style={{ font: '500 13px Archivo,sans-serif' }}>{i.email}</div><div style={{ font: '400 12px Archivo,sans-serif', color: '#5F6270' }}>{i.role.replace(/_/g, ' ')} · expires {i.expiresAt.slice(0, 10)}</div></div>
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

export interface OnboardProps { plans: { id: string; name: string }[]; onboard: (f: { id: string; name: string; kind: string; planId: string; products: string[]; adminEmail: string }) => Promise<string | null> }

export function OnboardOrg(o: OnboardProps) {
  const [f, setF] = useState({ id: 'ten_', name: '', kind: 'fleet', planId: o.plans[0]?.id ?? '', adminEmail: '' });
  const [token, setToken] = useState<string | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div style={card}>
      <div style={h}>Onboard an organisation</div>
      <div style={sub}>Creates the organisation and a single-use invitation for its first administrator, who must sign in with multi-factor authentication.</div>
      <form onSubmit={async (e) => { e.preventDefault(); const products = f.kind === 'energy_client' ? ['energy'] : f.kind === 'consumer' ? ['driver'] : ['operations', 'driver']; setToken(await o.onboard({ ...f, products })); }}
        style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,180px),1fr))', gap: '10px', alignItems: 'end' }}>
        <label style={lbl}>Organisation id<input required pattern="ten_[a-z0-9_]{3,40}" value={f.id} onChange={set('id')} style={input} /></label>
        <label style={lbl}>Name<input required minLength={3} value={f.name} onChange={set('name')} style={input} /></label>
        <label style={lbl}>Type<select value={f.kind} onChange={set('kind')} style={input}>{['fleet', 'cpo', 'government', 'site_host', 'energy_client'].map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}</select></label>
        <label style={lbl}>Plan<select value={f.planId} onChange={set('planId')} style={input}>{o.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label style={lbl}>First administrator email<input type="email" required value={f.adminEmail} onChange={set('adminEmail')} style={input} /></label>
        <button type="submit" style={dark}>Create organisation</button>
      </form>
      {token ? <p role="status" style={{ margin: '10px 0 0', padding: '10px 12px', background: '#FDF6E7', borderRadius: '9px', font: "400 12px/1.5 'JetBrains Mono',monospace", color: '#7A4E06', wordBreak: 'break-all' }}>Organisation created. Share the administrator's single-use invitation code securely: {token}</p> : null}
    </div>
  );
}
