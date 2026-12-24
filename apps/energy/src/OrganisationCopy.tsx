// The copy of an organisation's Energy and Field records, for the person who may have it (C.11B, B61; docs/112).
import { useState } from 'react';
import { Badge, Button, Card, Notice, fmtNumber, saveFile } from '@tropos/ui-web';
import { organisationCopy } from '@tropos/api-client';
import { useLoad } from './load';
import { reason, type Fetcher } from './unanswered';

interface Info { available: boolean; copiesPerDay: number; organisations: { id: string; name: string; records: Record<string, number> | null; copiesToday: number }[]; contents: { name: string; title: string }[]; notIncluded: { what: string; why: string }[] }
type State = { of: string; bytes?: number; done?: string; error?: string };

export function OrganisationCopy({ fetcher, accountKey }: { fetcher: Fetcher; accountKey: string }) {
  const [st, setSt] = useState<State | null>(null), [n, setN] = useState(0);
  const info = useLoad<Info>(async () => { const r = await fetcher('/v1/organisation/export'); if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? `(${r.status})`); return r.json() as Promise<Info>; }, [accountKey, n]);
  const busy = !!st && !st.done && !st.error;
  const get = async (id: string) => {
    setSt({ of: id, bytes: 0 });
    try { const { file, name } = await organisationCopy(fetcher, id, (bytes) => setSt({ of: id, bytes })); saveFile(name, file, 'application/zip'); setSt({ of: id, done: `${name} was saved (${fmtNumber(file.size / 1e6, 1)} MB). Look into manifest.json: it says whether every document could be given.` }); setN((x) => x + 1); }
    catch (e) { setSt({ of: id, error: reason(e) }); }
  };
  return (
    <Card title="The records of your organisation" subtitle="Facilities, equipment, energy, work, visits, documents and issued reports, as one ZIP file" actions={<Badge tone="warn">Trial</Badge>}>
      {info.error ? <Notice tone="warn" title="This could not be loaded"><p>{info.error}</p><Button onClick={info.reload}>Try again</Button></Notice> : null}
      {info.data && !info.data.available ? <p>A copy of everything is not available yet: REAP has not decided what it holds. Until then, download energy data, documents and reports on the page of each facility.</p> : null}
      {info.data?.available ? <>
        <p>What belongs in this file is a proposal that REAP has not approved. Use it with invented organisations only.</p>
        {info.data.organisations.map((o) => { const left = info.data!.copiesPerDay - o.copiesToday; return (
          <div key={o.id} className="tp-stack">
            <p><strong>{o.name}</strong>: {fmtNumber(Object.values(o.records ?? {}).reduce((a, b) => a + b, 0), 0)} records now. {left > 0 ? `${left} more ${left === 1 ? 'copy' : 'copies'} today.` : 'No more copies today; try again tomorrow.'}</p>
            <p><Button variant="primary" loading={busy && st!.of === o.id} disabled={busy || left <= 0} onClick={() => void get(o.id)}>Download the copy</Button>{busy && st!.of === o.id ? ` ${fmtNumber((st!.bytes ?? 0) / 1e6, 1)} MB received. Stay on this page.` : null}</p>
          </div>); })}
        <div aria-live="polite">{st?.done ? <Notice tone="ok" title="The copy is complete on your computer"><p>{st.done}</p></Notice> : st?.error ? <Notice tone="danger" title="No copy was saved"><p>{st.error}</p></Notice> : null}</div>
        <details><summary>What is in it, and what is not</summary>
          <p>{info.data.contents.map((c) => c.title).join('; ')}; documents; issued reports.</p>
          <ul>{info.data.notIncluded.map((x) => <li key={x.what}><strong>{x.what}.</strong> {x.why}</li>)}</ul></details>
      </> : null}
    </Card>
  );
}
