// The audit log of Tropos Core (C.10.6, N9). The category is asked of Core and older entries are read page by page. Before, the newest
// 200 entries were filtered here: "Money" could look empty although there were entries. A late answer for an earlier choice is
// dropped, and a page that cannot be loaded leaves the entries that are already there.
import { useEffect, useRef, useState } from 'react';
import { failureText } from '@tropos/api-client';
import { Badge, Button, Card, ErrorState, Notice, Segmented, Skeleton, fmtDate, type Tone } from '@tropos/ui-web';
import type { ConsoleProps } from '../PlatformConsole';

export interface AuditEntry { id: number; tenant_id: string | null; actor_user_id: string | null; actor_role: string | null; action: string; category: string; target_type: string | null; target_id: string | null; correlation_id: string; occurred_at: string }
const CATEGORIES = [['all', 'All'], ['auth', 'Sign-in'], ['money', 'Money'], ['charger', 'Charger'], ['data_access', 'Data access'], ['config', 'Settings'], ['consent', 'Consent'], ['energy', 'Energy'], ['support', 'Support']] as const;
const TONE: Record<string, Tone> = { money: 'danger', charger: 'warn', support: 'warn', consent: 'info', data_access: 'info', auth: 'brand', energy: 'ok' };
const nameOf = (category: string) => CATEGORIES.find(([k]) => k === category)?.[1] ?? category;
const PAGE = 50;

export function AuditLog({ client, tenants, policy, onShown }: { client: ConsoleProps['client']; tenants?: ConsoleProps['tenants']; policy: string; onShown: (rows: string[][]) => void }) {
  const [category, setCategory] = useState('all');
  const [st, setSt] = useState<{ rows: AuditEntry[] | null; next: string | null; busy: boolean; err: string | null }>({ rows: null, next: null, busy: true, err: null });
  const asked = useRef(0);
  const organisation = (id: string | null) => (id == null ? 'Tropos' : tenants?.find((t) => t.id === id)?.name ?? id);
  const load = async (chosen: string, before: string | null) => {
    const mine = ++asked.current;
    setSt((s) => ({ rows: before ? s.rows : null, next: before ? s.next : null, busy: true, err: null }));
    try {
      const q = new URLSearchParams({ limit: String(PAGE), ...(chosen === 'all' ? {} : { category: chosen }), ...(before ? { before } : {}) });
      const r = await client.request<{ data: AuditEntry[]; nextBefore: string | null }>('GET', `/v1/audit-events?${q}`);
      if (asked.current === mine) setSt((s) => ({ rows: [...(before ? s.rows ?? [] : []), ...r.data], next: r.nextBefore, busy: false, err: null }));
    } catch (e) { if (asked.current === mine) setSt((s) => ({ ...s, busy: false, err: failureText(e) })); }
  };
  useEffect(() => { void load(category, null); return () => { asked.current += 1; }; }, [client, category]); // eslint-disable-line react-hooks/exhaustive-deps
  const { rows, next, busy, err } = st;
  useEffect(() => { onShown((rows ?? []).map((a) => [a.occurred_at, a.actor_user_id ?? 'system', a.action, [a.target_type, a.target_id].filter(Boolean).join(' '), organisation(a.tenant_id), a.category, a.correlation_id])); }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="tp-root tp-stack">
      <Segmented label="Kind of entry" value={category} onChange={setCategory} options={CATEGORIES.map(([id, label]) => ({ id: id as string, label }))} />
      <Card title="Entries" subtitle={policy}>
        {rows == null ? (err ? <ErrorState detail={err} onRetry={() => void load(category, null)} /> : <div role="status"><span className="tp-sr">Loading the audit log…</span><Skeleton height={220} /></div>) : (
          <>
            <div className="tp-table-wrap" role="region" aria-label="Audit log" tabIndex={0}>
              <table className="tp-table">
                <caption>{category === 'all' ? 'All kinds' : nameOf(category)} · newest first</caption>
                <thead><tr>{['Time', 'Person', 'What happened', 'Object', 'Organisation', 'Kind', 'Correlation id'].map((x) => <th key={x} scope="col">{x}</th>)}</tr></thead>
                <tbody>{rows.length ? rows.map((a) => (
                  <tr key={a.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.occurred_at, { time: true })}</td>
                    <td>{a.actor_user_id ?? 'System'}{a.actor_role ? <><br /><span className="ops-sub">{a.actor_role.replace(/_/g, ' ')}</span></> : null}</td>
                    <td>{a.action}</td>
                    <td className="ops-mono">{[a.target_type, a.target_id].filter(Boolean).join(' ') || '—'}</td>
                    <td>{organisation(a.tenant_id)}</td>
                    <td><Badge tone={TONE[a.category] ?? 'neutral'}>{nameOf(a.category)}</Badge></td>
                    <td className="ops-mono" title={a.correlation_id}>{a.correlation_id.slice(0, 8)}</td>
                  </tr>)) : <tr><td colSpan={7}>No entry of this kind has been written.</td></tr>}</tbody>
              </table>
            </div>
            {err ? <Notice tone="warn" role="alert" title="Older entries could not be loaded.">{err}</Notice> : null}
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              {next ? <Button size="sm" loading={busy} onClick={() => void load(category, next)}>Show older entries</Button> : null}
              <span role="status" className="ops-sub">{rows.length} {rows.length === 1 ? 'entry' : 'entries'} shown{next ? '' : rows.length ? ', that is all' : ''}</span>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
