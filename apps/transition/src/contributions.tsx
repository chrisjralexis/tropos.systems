// Tropos Transition: commercial contributions (Phase C.6.3). Aggregates of consenting Tropos Operations and Energy
// customers, prepared by the jurisdiction's contributor and decided by its reviewer and publisher. Core enforces every
// rule (roles, separation of duties, disclosure control, consent); this screen explains and presents them.
// A contribution is NEVER an official statistic and is never published by Tropos.
import { useEffect, useState } from 'react';
import { CONTRIBUTION_INDICATORS, endOfList, todayHere } from '@tropos/shared';
import type { createTroposClient } from '@tropos/api-client';

type Client = ReturnType<typeof createTroposClient>;
type J = { code: string; name: string; agencyId: string; roles: string[] };
const STATUS_TEXT: Record<string, string> = {
  // C.7.1 (C7-06): a year that is not released has one status whatever the cause; the cause itself could disclose data.
  published: 'Released', partly_suppressed: 'Released with some months withheld', withheld: 'Not released',
};
const fmt = (v: number | null, unit: string) => (v == null ? '—' : unit === 'sessions' ? v.toLocaleString('en-GB') : v.toLocaleString('en-GB', { maximumFractionDigits: 3 }));
const errMsg = (e: unknown) => (e as any)?.status === 503 ? 'Commercial contributions are not enabled in this deployment.' : (e as Error)?.message ?? 'The request failed.';

function Release({ r }: { r: any }) {
  const unit = r.indicator.unit;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p><span className={`pill ${r.status === 'published' ? 'ok' : 'warn'}`}>{(STATUS_TEXT[r.status] ?? r.status).toUpperCase()}</span>{r.synthetic ? <span className="pill warn" style={{ marginLeft: 6 }}>SYNTHETIC DEMONSTRATION</span> : null}</p>
      <p><b>{r.indicator.name}</b>, {r.period} ({unit}). Total: <b>{fmt(r.total.value, unit)}</b>{r.total.records != null ? <span className="sub"> from {r.total.records.toLocaleString('en-GB')} {r.indicator.record}s, {r.coverage.consentingOrganisationsWithData} consenting organisations</span> : null}</p>
      {r.reasons?.length ? <ul aria-label="Why figures are withheld">{r.reasons.map((x: string) => <li key={x}>{x}</li>)}</ul> : null}
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`Monthly figures, ${r.indicator.name}`}><table>
        <thead><tr><th>Month</th><th className="num">Value ({unit})</th><th className="num">Records</th><th>Status</th></tr></thead>
        <tbody>{r.cells.map((c: any) => <tr key={c.period}><td>{c.period}</td><td className="num">{fmt(c.value, unit)}</td><td className="num">{c.records ?? '—'}</td>
          <td>{c.status === 'published' ? 'released' : c.status === 'suppressed' ? 'withheld' : 'no data'}</td></tr>)}</tbody>
      </table></div>
      <details><summary>Definition, scope, quality and method</summary>
        <p className="sub"><b>Definition:</b> {r.indicator.definition}</p>
        <p className="sub"><b>Scope:</b> {r.indicator.scope} <b>Not for:</b> {r.indicator.notFor}</p>
        <p className="sub"><b>Coverage:</b> {r.coverage.note}</p>
        <p className="sub"><b>Quality:</b> excluded records {r.quality.excludedRecordsBand ?? '—'}. {r.quality.note}</p>
        <p className="sub"><b>Disclosure control:</b> at least {r.suppression.minRecords} records and {r.suppression.minOrganisations} organisations, no organisation above {Math.round(r.suppression.maxShare * 100)} %; complementary and sticky suppression. {r.suppression.policyStatus}</p>
        <p className="sub"><b>Provenance:</b> {r.provenance.products.join(', ')} · method {r.provenance.methodVersion} · generated {r.provenance.generatedAt.slice(0, 16).replace('T', ' ')} UTC. {r.provenance.basis}</p>
      </details>
    </div>
  );
}

export function Contributions({ client, j, notify }: { client: Client; j: J; notify: (m: string, t?: 'ok' | 'warn') => void }) {
  const roles = new Set(j.roles);
  const [list, setList] = useState<any[] | null>(null);
  const [listErr, setListErr] = useState('');
  const [indicator, setIndicator] = useState(CONTRIBUTION_INDICATORS[0]!.id);
  const [year, setYear] = useState(todayHere().slice(0, 4));
  const [preview, setPreview] = useState<any>(null);
  const [more, setMore] = useState<string | null>(null);
  const [open, setOpen] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => client.request<{ data: any[]; truncated: boolean }>('GET', `/v1/transition/jurisdictions/${j.code}/contributions`).then((r) => { setList(r.data); setMore(endOfList(r, r.data.length, r.data.filter((x) => ['submitted', 'reviewed'].includes(x.state)).length)); setListErr(''); }, (e) => setListErr(errMsg(e)));
  useEffect(() => { void load(); setOpen(null); setPreview(null); }, [j.code]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); notify(ok); } catch (e) { notify(errMsg(e), 'warn'); } finally { setBusy(false); void load(); } };
  const openOne = async (id: string) => { try { setOpen(await client.request('GET', `/v1/transition/contributions/${id}`)); setNote(''); } catch (e) { notify(errMsg(e), 'warn'); } };

  return (
    <>
      <section className="card" aria-labelledby="ctb-h">
        <h2 id="ctb-h">Commercial contributions</h2>
        <p className="sub">Aggregate figures from Tropos Operations and Tropos Energy customers who chose to share them with {j.name}, one indicator at a time. They are <b>inputs for your institution's own work</b>, not official statistics: accepting one does not publish it, and Tropos never publishes them. You never see an organisation, site, session, vehicle or customer, and figures are withheld when too few organisations or records are involved.</p>
        {roles.has('contributor') ? (
          <div className="row" style={{ alignItems: 'flex-end', marginTop: 8 }}>
            <label>Indicator<select value={indicator} onChange={(e) => setIndicator(e.target.value)}>{CONTRIBUTION_INDICATORS.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
            <label>Calendar year<input value={year} inputMode="numeric" maxLength={4} size={6} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /></label>
            <button type="button" disabled={busy || year.length !== 4} onClick={() => void act(async () => setPreview(await client.request('POST', `/v1/transition/jurisdictions/${j.code}/contributions/preview`, { indicator, period: year })), 'Preview prepared.')}>Preview</button>
          </div>
        ) : <p className="sub">Only contributors prepare contributions; reviewers and publishers decide on them below.</p>}
        {preview ? (
          <div style={{ marginTop: 12 }} aria-label="Contribution preview" role="group">
            <Release r={preview} />
            <p className="sub">The figures shown are recorded as released: later previews of {preview.period} are checked against them, so a difference can never reveal a single organisation or a few records.</p>
            {['published', 'partly_suppressed'].includes(preview.status)
              ? <button type="button" disabled={busy} onClick={() => void act(async () => { await client.request('POST', `/v1/transition/jurisdictions/${j.code}/contributions`, { indicator: preview.indicator.id, period: preview.period, agencyId: j.agencyId }); setPreview(null); }, 'Submitted to your reviewers.')}>Submit for review</button>
              : <p className="sub">Nothing can be submitted for this indicator and year.</p>}
          </div>
        ) : null}
      </section>

      <section className="card" aria-labelledby="ctb-q-h">
        <h2 id="ctb-q-h">Contributions of {j.name}</h2>
        {listErr ? <p className="banner" role="alert">{listErr}</p> : !list ? <p className="sub" role="status">Loading…</p> : !list.length ? <p className="sub">No contributions yet.</p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Contribution queue"><table>
            <thead><tr><th>Indicator</th><th>Year</th><th className="num">Version</th><th>State</th><th>Submitted</th><th /></tr></thead>
            <tbody>{list.map((x) => <tr key={x.id}><td>{CONTRIBUTION_INDICATORS.find((i) => i.id === x.indicator)?.name ?? x.indicator}</td><td>{x.period}</td><td className="num">{x.version}</td>
              <td>{x.state}{x.synthetic ? ' · synthetic' : ''}</td><td>{x.submittedAt?.slice(0, 10)}</td><td><button type="button" onClick={() => void openOne(x.id)} aria-pressed={open?.id === x.id}>Open</button></td></tr>)}</tbody>
          </table></div>
        )}
        {more ? <p className="sub">{more}</p> : null}
        {open ? (
          <div style={{ marginTop: 12 }} role="group" aria-label="Contribution detail">
            <h3>{open.contribution.indicator.name}, {open.period} · version {open.version} · {open.state}</h3>
            <Release r={open.contribution} />
            <h3>History</h3>
            <ul aria-label="Contribution history">{open.history.map((hh: any, i: number) => <li key={i}>{hh.at.slice(0, 16).replace('T', ' ')} · {hh.to} by {hh.actorIsYou ? 'you' : `a ${hh.role}`}{hh.note ? `: ${hh.note}` : ''}</li>)}</ul>
            {['submitted', 'reviewed'].includes(open.state) ? (
              <div style={{ display: 'grid', gap: 8 }}>
                <label>Reason (required to return)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></label>
                <div className="row">
                  {open.state === 'submitted' && roles.has('reviewer') ? <button type="button" disabled={busy} onClick={() => void act(() => client.request('POST', `/v1/transition/contributions/${open.id}/decision`, { action: 'review' }).then(() => openOne(open.id)), 'Reviewed.')}>Mark reviewed</button> : null}
                  {open.state === 'reviewed' && roles.has('publisher') ? <button type="button" disabled={busy} onClick={() => void act(() => client.request('POST', `/v1/transition/contributions/${open.id}/decision`, { action: 'accept' }).then(() => openOne(open.id)), 'Accepted as an input. Nothing was published.')}>Accept as an input</button> : null}
                  {roles.has('reviewer') || roles.has('publisher') ? <button type="button" disabled={busy || note.trim().length < 3} onClick={() => void act(() => client.request('POST', `/v1/transition/contributions/${open.id}/decision`, { action: 'return', note: note.trim() }).then(() => openOne(open.id)), 'Returned with your reason.')}>Return</button> : null}
                </div>
                <p className="sub">Nobody decides on a contribution they prepared, and the person who accepts is not the reviewer.</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}
