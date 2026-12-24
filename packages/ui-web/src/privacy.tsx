// The page "Privacy and your data" of Tropos Energy and Tropos Field (C.11B, B65).
// A draft says that it is one, above its text and beside its button. What is not decided stands where the answer will be, instead of an answer.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Badge, Button, Card, ErrorState, Notice, Skeleton, fmtDate } from './index';

export interface NoticeState { key: string; version: string; status: 'draft' | 'approved'; title: string; acknowledgedAt: string | null; canAcknowledge: boolean; earlier: { version: string; acknowledgedAt: string }[] }
interface OwnPrivacy { notices: NoticeState[]; retention: { dataClass: string; retainDays: number | null }[] }
type Request = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;
/** In the words of a person who works with Tropos; what is not listed here does not concern them. */
const KEPT: Record<string, string> = { auth_sessions: 'Old sign-ins', notifications: 'Notifications', data_exports: 'The note that you downloaded your data' };

export function PrivacyPage({ request, noticeKey, sections, failure, actions, children }: {
  request: Request; noticeKey: string; sections: readonly { heading: string; text: string; open?: string }[]; failure: (e: unknown) => string; actions?: ReactNode; children?: ReactNode;
}) {
  const [data, setData] = useState<OwnPrivacy | null>(null), [error, setError] = useState(''), [saving, setSaving] = useState(false);
  const load = useCallback(async () => { setError(''); try { setData(await request<OwnPrivacy>('GET', '/v1/me/privacy')); } catch (e) { setError(failure(e)); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  const n = data?.notices.find((x) => x.key === noticeKey), draft = n?.status !== 'approved';
  const read = async () => { setSaving(true); setError(''); try { await request('POST', '/v1/me/privacy', { acknowledgeNotice: n!.version }); await load(); } catch (e) { setError(failure(e)); } finally { setSaving(false); } };
  const kept = data?.retention.filter((r) => KEPT[r.dataClass] && r.retainDays != null) ?? [];
  return (
    <div className="tp-root tp-stack">
      {error ? <ErrorState title={data ? 'That did not work' : 'Your privacy settings could not be loaded'} detail={error} onRetry={() => void load()} /> : null}
      <Card title={n?.title ?? 'Privacy'} subtitle={n ? `Version ${n.version}` : undefined} actions={n ? <Badge tone={draft ? 'warn' : 'ok'}>{draft ? 'Draft, not approved' : 'Approved'}</Badge> : undefined}>
        {!data && !error ? <Skeleton height={160} /> : null}
        {n ? <>
          {draft ? <Notice tone="warn" title="This is a draft"><p>It describes what Tropos does today. REAP and its legal advisers have not approved it, and it is not REAP's privacy policy. It is shown so that it can be tried with invented people.</p></Notice> : null}
          <div className="tp-prose">{sections.map((s) => <section key={s.heading}><h3>{s.heading}</h3><p>{s.text}</p>
            {s.heading === 'How long it is kept' && kept.length ? <ul>{kept.map((r) => <li key={r.dataClass}>{KEPT[r.dataClass]}: {r.retainDays} days{draft ? ' (proposed)' : ''}</li>)}</ul> : null}
            {s.open ? <p className="tp-open"><strong>Not decided yet:</strong> {s.open}</p> : null}</section>)}</div>
          <div className="tp-stack" aria-live="polite">
            {n.acknowledgedAt ? <p>You marked this version as read on {fmtDate(n.acknowledgedAt, { time: true })}.</p>
              : <>{n.earlier.length ? <p>You read an earlier version ({n.earlier[0]!.version}) on {fmtDate(n.earlier[0]!.acknowledgedAt)}. This one is new.</p> : null}
                {n.canAcknowledge ? <p><Button variant="primary" loading={saving} onClick={() => void read()}>{draft ? 'I have read this draft' : 'I have read this notice'}</Button>{draft ? ' This agrees to nothing.' : null}</p>
                  : <p>A draft cannot be acknowledged here.</p>}</>}
          </div>
        </> : null}
      </Card>
      {actions ? <Card title="Your data"><p>A copy of everything that Tropos holds about you, as a file. It holds your data only.</p><p>{actions}</p></Card> : null}
      {children}
    </div>
  );
}
