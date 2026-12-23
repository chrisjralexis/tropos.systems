// Phase C.7.4: reporting consent for Tropos Energy customers (no Tropos Operations access needed). The organisation's
// administrator (org_admin) chooses whether its monitored generation may be included, as an aggregate, in what the
// jurisdiction's energy-transition institutions receive (docs/75-cross-product-reporting.md). Same Core API as the
// Operations panel; this card shows the Energy indicators only. Hidden for anyone who is not an organisation
// administrator; when the deployment has reporting disabled it says so and offers nothing.
import { useCallback, useEffect, useState } from 'react';
import { btn, card, dark, h2, input, lbl, meta, note, pill, row } from './EnergyExtras';
import { onDay } from './dates';
import { todayHere } from '@tropos/shared';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Indicator = { id: string; product: string; name: string; definition: string; unit: string; scope: string; notFor: string };
type Consent = { id: number; jurisdiction: string; indicator: string; grantedAt: string; revokedAt: string | null; expiresAt: string | null; active: boolean };
type Data = { jurisdiction: string | null; indicators: Indicator[]; consents: Consent[]; usedIn: { id: string; indicator: string; period: string; state: string; at: string }[] };
type Load = { state: 'loading' } | { state: 'disabled' } | { state: 'error'; message: string } | { state: 'ready'; data: Data };

const status = (e: unknown) => (e as { status?: number })?.status;
const message = (e: unknown) => (e as Error)?.message ?? 'The request failed.';
const STATE_PILL: Record<string, [string, string]> = { accepted: ['#E6F4F0', '#0A6E55'], withdrawn: ['#F3F1EC', '#5F6270'], returned: ['#F3F1EC', '#5F6270'], submitted: ['#FDF6E7', '#7A4E06'], reviewed: ['#FDF6E7', '#7A4E06'] };

export function ReportingConsentCard({ client, tenants, toast }: { client: Client; tenants: { id: string; name: string }[]; toast: (m: string, tone?: 'ok' | 'warn') => void }) {
  const [tenantId, setTenantId] = useState(tenants[0]?.id ?? '');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [busy, setBusy] = useState('');
  const [expiry, setExpiry] = useState('');
  const [year, setYear] = useState(todayHere().slice(0, 4));
  const [own, setOwn] = useState<{ name: string; unit: string; rows: { period: string; value: number | null; records: number | null }[]; note: string; consentActive: boolean } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const reload = useCallback(() => {
    if (!tenantId) return;
    setLoad({ state: 'loading' });
    client.request<Data>('GET', `/v1/ecosystem/consents?tenantId=${encodeURIComponent(tenantId)}`).then(
      (data) => setLoad({ state: 'ready', data }),
      (e) => setLoad(status(e) === 503 ? { state: 'disabled' } : { state: 'error', message: message(e) }),
    );
  }, [client, tenantId]);
  useEffect(() => { reload(); setOwn(null); setConfirm(null); }, [reload]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast(ok); reload(); } catch (e) { toast(message(e), 'warn'); } finally { setBusy(''); setConfirm(null); }
  };

  return (
    <section style={{ ...card, marginTop: '16px' }} aria-labelledby="en-rep-h">
      <h2 id="en-rep-h" style={h2}>Reporting to institutions</h2>
      <p style={note}>
        You may let your country's energy-transition institutions receive the <b>combined</b> generation of all consenting organisations' monitored installations. They never see your organisation, sites, devices or readings, only one combined figure. It is withheld when fewer than 3 organisations or 5 sites are involved, or when one organisation dominates. Figures are inputs to the institution's own work: Tropos never publishes them and they are not official statistics. You can stop at any time; contributions still under review are then withdrawn.
      </p>
      {tenants.length > 1 ? (
        <label style={{ ...lbl, maxWidth: '340px', marginBottom: '10px' }}>Organisation
          <select style={input} value={tenantId} onChange={(e) => setTenantId(e.target.value)}>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </label>
      ) : null}
      {load.state === 'loading' ? <p role="status" style={meta}>Loading reporting consent…</p>
        : load.state === 'disabled' ? <p style={meta}>Sharing aggregates with institutions is not enabled in this deployment. Nothing is shared.</p>
        : load.state === 'error' ? <p role="alert" style={meta}>Reporting consent could not be loaded: {load.message} <button type="button" style={btn} onClick={reload}>Retry</button></p>
        : !load.data.jurisdiction ? <p style={meta}>Tropos Transition has no jurisdiction for your organisation's territory, so there is nothing to share.</p>
        : (() => {
          const d = load.data;
          const inds = d.indicators.filter((i) => i.product === 'energy');
          const active = (id: string) => d.consents.find((c) => c.indicator === id && c.active) ?? null;
          const history = (id: string) => d.consents.filter((c) => c.indicator === id && !c.active);
          return (
            <>
              <ul aria-label="Energy indicators you can share" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {inds.map((i) => {
                  const a = active(i.id);
                  return (
                    <li key={i.id} style={{ ...row, flexWrap: 'wrap' }}>
                      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                        <div style={{ font: '600 13.5px Archivo,sans-serif' }}>{i.name}</div>
                        <div style={meta}>{i.definition}</div>
                        <div style={meta}><b>Not for:</b> {i.notFor}</div>
                        {history(i.id).length ? <div style={meta}>Earlier consent: {history(i.id).map((c) => `${onDay(c.grantedAt)} to ${onDay(c.revokedAt ?? c.expiresAt)}`).join('; ')}</div> : null}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                        <span style={a ? pill('#E6F4F0', '#0A6E55') : pill('#F3F1EC', '#5F6270')} aria-label={a ? 'Consent given' : 'Not shared'}>
                          {a ? (a.expiresAt ? `SHARING UNTIL ${onDay(a.expiresAt).toUpperCase()}` : 'SHARING') : 'NOT SHARED'}
                        </span>
                        {a ? (confirm === i.id
                          ? <>
                              <button type="button" style={dark} disabled={!!busy} onClick={() => void act(`revoke:${i.id}`, () => client.request('POST', '/v1/ecosystem/consents/revoke', { tenantId, jurisdiction: a.jurisdiction, indicator: i.id }), 'Sharing stopped. Contributions under review that used your data were withdrawn.')}>Confirm: stop sharing</button>
                              <button type="button" style={btn} onClick={() => setConfirm(null)}>Keep sharing</button>
                            </>
                          : <button type="button" style={btn} disabled={!!busy} onClick={() => setConfirm(i.id)}>Stop sharing…</button>)
                          : <button type="button" style={dark} disabled={!!busy} onClick={() => void act(`grant:${i.id}`, () => client.request('POST', '/v1/ecosystem/consents', { tenantId, jurisdiction: d.jurisdiction, indicator: i.id, ...(expiry ? { expiresOn: expiry } : {}) }), `Sharing “${i.name}”${expiry ? ` until ${expiry}` : ''}.`)}>{busy === `grant:${i.id}` ? 'Saving…' : 'Share'}</button>}
                        <button type="button" style={btn} disabled={!!busy} onClick={() => void client.request<any>('GET', `/v1/ecosystem/own-preview?tenantId=${encodeURIComponent(tenantId)}&indicator=${i.id}&period=${year}`)
                          .then((r) => setOwn({ name: i.name, unit: i.unit, rows: r.ownFigures, note: r.note, consentActive: r.consentActive }), (e) => toast(message(e), 'warn'))}>Your figures</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '10px', alignItems: 'flex-end' }}>
                <label style={lbl}>Share until (optional)<input type="date" style={input} value={expiry} onChange={(e) => setExpiry(e.target.value)} /></label>
                <label style={lbl}>Year for “Your figures”<input style={{ ...input, width: '90px' }} inputMode="numeric" maxLength={4} value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))} /></label>
              </div>
              {own ? (
                <div style={{ marginTop: '14px' }}>
                  <h3 style={{ ...h2, fontSize: '14px' }}>Your own figures: {own.name}, {year}</h3>
                  <p style={note}>{own.note} {own.consentActive ? '' : 'You are not sharing this indicator now.'}</p>
                  <div className="en-scroll" tabIndex={0} role="region" aria-label="Your own monthly figures (scrolls sideways on small screens)" style={{ overflowX: 'auto' }}>
                    <table style={{ borderCollapse: 'collapse', font: '400 12.5px Archivo,sans-serif', minWidth: '280px' }}>
                      <caption style={{ textAlign: 'left', ...meta }}>Monthly generation of your monitored sites ({own.unit}); “—” means no data</caption>
                      <thead><tr><th scope="col" style={{ textAlign: 'left', padding: '4px 10px 4px 0' }}>Month</th><th scope="col" style={{ textAlign: 'right', padding: '4px 10px' }}>{own.unit}</th><th scope="col" style={{ textAlign: 'right', padding: '4px 0 4px 10px' }}>Sites</th></tr></thead>
                      <tbody>{own.rows.map((r) => <tr key={r.period} style={{ borderTop: '1px solid #F3F1EC' }}><td style={{ padding: '4px 10px 4px 0', fontFamily: "'JetBrains Mono',monospace" }}>{r.period}</td><td style={{ textAlign: 'right', padding: '4px 10px' }}>{r.value ?? '—'}</td><td style={{ textAlign: 'right', padding: '4px 0 4px 10px' }}>{r.records ?? '—'}</td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <h3 style={{ ...h2, fontSize: '14px', marginTop: '16px' }}>Where your data was used</h3>
              {d.usedIn.filter((u) => inds.some((i) => i.id === u.indicator)).length === 0 ? <p style={meta}>Not used in any contribution yet.</p> : (
                <ul aria-label="Contributions that used your data" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {d.usedIn.filter((u) => inds.some((i) => i.id === u.indicator)).map((u) => {
                    const [bg, fg] = STATE_PILL[u.state] ?? ['#F3F1EC', '#5F6270'];
                    return <li key={u.id} style={{ ...row, flexWrap: 'wrap' }}><span>{inds.find((i) => i.id === u.indicator)?.name} · {u.period}</span><span style={pill(bg, fg)}>{u.state.toUpperCase()}</span><span style={meta}>{onDay(u.at)}</span></li>;
                  })}
                </ul>
              )}
            </>
          );
        })()}
    </section>
  );
}
