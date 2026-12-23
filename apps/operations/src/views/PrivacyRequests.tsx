// Requests about personal data, for platform administrators (C.10.8, N10). Read only on purpose: erasing a person's data cannot be undone, and
// who approves it is REAP's decision (docs/19-privacy.md). The screen says what waits, who can see it and what happened to a request.
import { Fragment, useState, type ReactNode } from 'react';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Notice, Skeleton, fmtDate, type Tone } from '@tropos/ui-web';
import { useLoad, type ConsoleProps } from '../PlatformConsole';
import { endOfList } from '@tropos/shared';

type State = 'pending' | 'completed' | 'rejected';
interface Item { id: string; userId: string; kind: 'export' | 'erasure'; state: State; requestedAt: string; completedAt: string | null; decidedBy: string | null }
interface Requests { truncated: boolean; waiting: number; oldestWaitingSince: string | null; administrators: number; erasure: 'off' | 'on'; data: Item[] }
interface Detail extends Omit<Item, 'userId'> {
  person: { userId: string; displayName: string; erasedAt: string | null }; note: string | null; noteFrom: 'person' | 'administrator' | null;
  obstacles: ('erasure_off' | 'session_in_progress' | 'wallet_balance')[]; historyTruncated: boolean;
  history: { id: number; at: string; action: string; actorUserId: string | null; actorRole: string | null }[];
}
export const KIND = { export: 'Copy of the data', erasure: 'Erasure of the account' } as const;
export const STATE: Record<State, [string, Tone]> = { pending: ['Waiting for a decision', 'warn'], completed: ['Done', 'ok'], rejected: ['Declined', 'neutral'] };
const OBSTACLE = {
  erasure_off: 'Erasing is switched off until REAP has decided who approves it and when.',
  session_in_progress: 'The person has a charging session in progress.',
  wallet_balance: 'The wallet still holds money, which has to be refunded first.',
} as const;
const HAPPENED: Record<string, string> = {
  'privacy.erasure.requested': 'Erasure requested', 'privacy.erasure.completed': 'Approved and erased', 'privacy.erasure.rejected': 'Declined',
  'privacy.export.generated': 'Copy of the data generated', 'privacy.request.viewed': 'Request opened by an administrator',
};
/** Whole days a request has been waiting; the day it arrived is day 0. */
export const daysWaiting = (since: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(since)) / 86_400_000));
const days = (n: number) => (n === 0 ? 'since today' : n === 1 ? 'for 1 day' : `for ${n} days`);

const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="tp-dl">{rows.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>;

/** Always there, open or not: the browser gives the focus back to the button only when the dialog itself is closed. */
function One({ client, id, onClose }: { client: ConsoleProps['client']; id: string | null; onClose: () => void }) {
  const [d, reload, err] = useLoad<Detail>(client, id && `/v1/privacy/requests/${encodeURIComponent(id)}`);
  return (
    <Dialog open={id !== null} drawer onClose={onClose} title={d ? KIND[d.kind] : 'Request'} actions={<Button onClick={onClose}>Close</Button>}>
      {!d ? (err ? <ErrorState detail={err} onRetry={reload} /> : <div role="status"><span className="tp-sr">Loading the request…</span><Skeleton height={180} /></div>) : (
        <div className="tp-stack">
          <Facts rows={[
            ['Status', <Badge key="s" tone={STATE[d.state][1]}>{STATE[d.state][0]}</Badge>],
            ['Person', <>{d.person.displayName}<br /><span className="ops-mono">{d.person.userId}</span></>],
            ['Requested', `${fmtDate(d.requestedAt, { time: true })}${d.state === 'pending' ? `, waiting ${days(daysWaiting(d.requestedAt))}` : ''}`],
            ...(d.state === 'pending' ? [] : [['Finished', fmtDate(d.completedAt, { time: true })], ['Decided by', d.decidedBy ? <span key="d" className="ops-mono">{d.decidedBy}</span> : 'Nobody: Tropos answered at once']] as [string, ReactNode][]),
            ['Assigned to', 'Nobody. Tropos has no assignment for these requests.'],
            [d.noteFrom === 'administrator' ? 'Reason of the decision' : 'In the person’s words', d.note ?? 'No reason given'],
          ]} />
          {d.obstacles.length ? <Notice tone="warn" title="This request cannot be approved now."><ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{d.obstacles.map((o) => <li key={o}>{OBSTACLE[o]}</li>)}</ul></Notice> : null}
          <h3 style={{ margin: 0, font: '600 14px Archivo,sans-serif' }}>History</h3>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8, fontSize: 13 }}>{d.history.map((e) => (
            <li key={e.id}><strong>{HAPPENED[e.action] ?? e.action}</strong><br /><span className="ops-sub">{fmtDate(e.at, { time: true })} · {e.actorUserId ?? 'System'}{e.actorRole ? `, ${e.actorRole.replace(/_/g, ' ')}` : ''}</span></li>
          ))}</ol>
          {d.historyTruncated ? <p className="ops-sub">Only the newest 200 entries are shown. The audit log has all of them.</p> : null}
        </div>
      )}
    </Dialog>
  );
}

export function PrivacyRequests({ client }: ConsoleProps) {
  const [r, reload, err] = useLoad<Requests>(client, '/v1/privacy/requests');
  const [open, setOpen] = useState<string | null>(null);
  if (!r) return <div className="tp-root tp-stack">{err ? <ErrorState detail={err} onRetry={reload} /> : <Card title="Requests"><div role="status"><span className="tp-sr">Loading the requests…</span><Skeleton height={200} /></div></Card>}</div>;
  const oldest = r.oldestWaitingSince;
  return (
    <div className="tp-root tp-stack">
      {err ? <Notice tone="warn" role="alert" title="The list could not be loaded again.">{err}</Notice> : null}
      <Notice tone={r.waiting ? 'warn' : 'info'} title={r.waiting ? `${r.waiting} ${r.waiting === 1 ? 'request waits' : 'requests wait'} for a decision${oldest ? `, the oldest ${days(daysWaiting(oldest))}` : ''}.` : 'No request is waiting.'}>
        {r.erasure === 'off' ? 'This screen shows requests and decides nothing. Erasing data is switched off: REAP first has to decide who approves it and when.'
          : 'This screen shows requests and decides nothing. A decision to erase data cannot be undone.'}
      </Notice>
      <Card title="Requests" subtitle={`Only platform administrators see this list: ${r.administrators} ${r.administrators === 1 ? 'person' : 'people'} at present. Names appear when you open a request, and opening one is recorded in the audit log.`}
        actions={<Button size="sm" onClick={reload}>Refresh</Button>}>
        {r.data.length ? (
          <div className="tp-table-wrap" role="region" aria-label="Requests about personal data" tabIndex={0}>
            <table className="tp-table">
              <caption>Waiting first, then newest first</caption>
              <thead><tr>{['Requested', 'What', 'Person', 'Status', 'Finished', ''].map((x, i) => <th key={i} scope="col">{x || <span className="tp-sr">Open</span>}</th>)}</tr></thead>
              <tbody>{r.data.map((x) => (
                <tr key={x.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(x.requestedAt, { time: true })}</td>
                  <td>{KIND[x.kind]}</td>
                  <td className="ops-mono">{x.userId}</td>
                  <td><Badge tone={STATE[x.state][1]}>{STATE[x.state][0]}</Badge></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(x.completedAt, { time: true })}</td>
                  <td><Button size="sm" onClick={() => setOpen(x.id)} aria-label={`Open the request of ${x.userId}, ${KIND[x.kind].toLowerCase()}`}>Open</Button></td>
                </tr>))}</tbody>
            </table>
          </div>
        ) : <EmptyState title="Nobody has asked yet.">When a person asks for a copy of their data or to be erased, the request appears here.</EmptyState>}
        {r.truncated ? <p className="ops-sub">{endOfList(r, r.data.length, r.data.filter((x) => x.state === 'pending').length)}</p> : null}
      </Card>
      <One client={client} id={open} onClose={() => setOpen(null)} />
    </div>
  );
}
