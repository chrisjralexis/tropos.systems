// Tropos Energy — Solar Resource Intelligence (Phase 6.7.3).
//
// Three kinds of figure appear here and are never mixed up:
//   modelled public data   NASA POWER long-term monthly averages at one registered point (Core: /v1/public-data/
//                          solar-resource). Shown only when its licence confirms display; otherwise named, not shown.
//   user-supplied inputs   capacity, performance ratio and (when the public data may not be used for derived
//                          figures) peak sun hours typed in by the user.
//   preliminary estimate   capacity × peak sun hours × performance ratio. Labelled as an estimate, never as a
//                          forecast, guarantee or measured production. Measured production stays on the
//                          Performance tab (site telemetry), which this card never reads or writes.
import { useEffect, useMemo, useState } from 'react';
import { estimatePvYield } from '@tropos/shared';
import { card, DataState, h2, input, lbl, meta, note, pill, row, useJson } from './EnergyExtras';
import { onDay } from './dates';

type Client = { request: <T = any>(m: 'GET' | 'POST', p: string, b?: unknown) => Promise<T> };
type Clim = { period: string; value: number | null; provenance: string };
type Param = { code: string; name: string; unit: string; decimals: number | null; verifiedAgainstDocs: boolean; uses: { display: boolean; api: boolean; export: boolean; derive: boolean }; datasetVersion: string | null; retrievedAt: string | null; methodVersion: string | null; climatology: Clim[] };
type Res = {
  point: { id: string; name: string; territory: string; latitude: number; longitude: number; note: string };
  points: { id: string; name: string; territory: string; latitude: number; longitude: number }[];
  source: { publisher: string; dataset: string; licenceStatus: string; verification: string; originalUrl: string; referencingUrl: string | null; attribution: string };
  limitations: string[]; parameters: Param[]; restricted: { code: string; name: string; unit: string; reason: string }[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const GHI = 'ALLSKY_SFC_SW_DWN';
const fmt = (v: number | null | undefined, dp = 2) => (v == null ? '—' : v.toLocaleString('en-GB', { maximumFractionDigits: dp, minimumFractionDigits: dp }));
const monthly = (p?: Param) => MONTHS.map((_, i) => p?.climatology.find((c) => c.period === `CLIM-${String(i + 1).padStart(2, '0')}`)?.value ?? null);

function MonthlyBars({ label, values, unit }: { label: string; values: (number | null)[]; unit: string }) {
  const max = Math.max(...values.map((v) => v ?? 0), 1);
  // Accessible text lists every month; a missing month says "no data" (never a zero-height bar passed off as 0).
  const alt = `${label}: ${values.map((v, i) => `${MONTHS[i]} ${v == null ? 'no data' : `${fmt(v)} ${unit}`}`).join(', ')}`;
  return (
    <div role="img" aria-label={alt} style={{ display: 'grid', gridTemplateColumns: 'repeat(12,1fr)', gap: '4px', alignItems: 'end', height: '120px', margin: '8px 0 4px' }}>
      {values.map((v, i) => (
        <div key={MONTHS[i]} style={{ display: 'grid', gap: '2px', justifyItems: 'center', alignSelf: 'end' }}>
          {v == null
            ? <div title="no data" style={{ width: '100%', height: '40px', border: '1px dashed #B7B3AA', borderRadius: '4px', background: 'repeating-linear-gradient(45deg,#F3F1EC 0 4px,#fff 4px 8px)' }} />
            : <div style={{ width: '100%', height: `${Math.max(4, (v / max) * 96)}px`, background: '#E2A33A', borderRadius: '4px 4px 0 0' }} />}
          <span aria-hidden="true" style={{ font: '400 11px Archivo,sans-serif', color: '#5F6270' }}>{MONTHS[i]![0]}</span>
        </div>
      ))}
    </div>
  );
}

export function SolarResourceCard({ client, kWp, siteName }: { client: Client; kWp: number; siteName: string }) {
  const [pointId, setPointId] = useState('gd-st-georges');
  const [refId, setRefId] = useState('');
  const [data, again, state] = useJson<Res>(client, `/v1/public-data/solar-resource?point=${encodeURIComponent(pointId)}`, []);
  const [ref, refAgain, refState] = useJson<Res>(client, refId ? `/v1/public-data/solar-resource?point=${encodeURIComponent(refId)}` : null, []);
  const ghi = data?.parameters.find((p) => p.code === GHI);
  const refGhi = ref?.parameters.find((p) => p.code === GHI);
  const canDerive = !!ghi?.uses.derive && monthly(ghi).every((v) => v != null);
  const [cap, setCap] = useState(String(kWp || ''));
  const [pr, setPr] = useState('0.75');
  const [psh, setPsh] = useState('');
  useEffect(() => { setCap(String(kWp || '')); }, [kWp]);
  // Peak sun hours: the public annual profile when its licence allows derived figures, otherwise the user's own value.
  const months = monthly(ghi);
  const publicPsh = canDerive ? months.reduce<number>((a, v, i) => a + (v ?? 0) * DAYS[i]!, 0) / 365.25 : null;
  const usedPsh = publicPsh ?? (psh.trim() === '' ? NaN : Number(psh));
  const est = useMemo(() => {
    try { return { ok: estimatePvYield({ kWp: Number(cap), peakSunHours: usedPsh, performanceRatio: Number(pr) }) }; } catch (e) { return { error: (e as Error).message }; }
  }, [cap, usedPsh, pr]);

  return (
    <div style={card} role="region" aria-labelledby="solar-h">
      <h2 id="solar-h" style={h2}>Solar resource (modelled public data)</h2>
      <p style={note}>Long-term modelled irradiation at one point, from a public source. This is not measured production: measured generation for {siteName} is on the Performance tab and is never mixed with these figures.</p>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={lbl}>Location (registered point)
          <select value={pointId} onChange={(e) => setPointId(e.target.value)} style={input}>{(data?.points ?? [{ id: 'gd-st-georges', name: "St George's, Grenada (south-west)" }]).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label style={lbl}>Compare with (optional)
          <select value={refId} onChange={(e) => setRefId(e.target.value)} style={input}><option value="">No comparison</option>{(data?.points ?? []).filter((p) => p.id !== pointId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      </div>
      {refId ? <DataState state={{ ...refState, loading: false }} label="Comparison location" retry={refAgain} /> : null}
      {!data ? <DataState state={state} label="Public resource data" retry={again} /> : (
        <>
          <p style={meta}>{data.point.name} · {data.point.latitude.toFixed(2)}°, {data.point.longitude.toFixed(2)}° · {data.point.note}</p>
          {ghi ? (
            <div style={{ marginTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <b style={{ font: '600 13px Archivo,sans-serif' }}>{ghi.name}</b>
                <span style={pill('#FDF6E7', '#7A4E06')}>MODELLED</span>
              </div>
              <MonthlyBars label={`${ghi.name}, ${data.point.name}, monthly long-term mean`} values={months} unit={ghi.unit} />
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Monthly solar resource values" style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', font: '400 12px Archivo,sans-serif', width: '100%' }}>
                  <thead><tr><th scope="col" style={{ textAlign: 'left' }}>Month</th>{MONTHS.map((m) => <th key={m} scope="col">{m}</th>)}</tr></thead>
                  <tbody>
                    <tr><th scope="row" style={{ textAlign: 'left' }}>{data.point.name.split(',')[0]} ({ghi.unit})</th>{months.map((v, i) => <td key={i} style={{ textAlign: 'right' }}>{fmt(v)}</td>)}</tr>
                    {refGhi ? <tr><th scope="row" style={{ textAlign: 'left' }}>{ref!.point.name.split(',')[0]} ({refGhi.unit})</th>{monthly(refGhi).map((v, i) => <td key={i} style={{ textAlign: 'right' }}>{fmt(v)}</td>)}</tr> : null}
                  </tbody>
                </table>
              </div>
              {refId && ref && !refGhi ? <p style={meta}>The comparison location has no values cleared for display.</p> : null}
              <p style={meta}>Source: {data.source.attribution} Data window {ghi.methodVersion ?? '—'}; retrieved {onDay(ghi.retrievedAt)}; dataset version {ghi.datasetVersion ?? '—'}.{ghi.verifiedAgainstDocs ? '' : ' Parameter name and unit not yet checked against the source documentation.'}</p>
            </div>
          ) : (
            <div role="status" style={{ ...row, display: 'block' }}>
              <b style={{ font: '600 13px Archivo,sans-serif' }}>No public resource values shown.</b>
              <p style={{ ...meta, margin: '4px 0 0' }}>{data.restricted.length ? `${data.restricted.map((r) => r.name).join('; ')}: ${data.restricted[0]!.reason}` : 'Nothing has been ingested for this point.'} Source: <a href={data.source.originalUrl} target="_blank" rel="noopener noreferrer">{data.source.publisher}</a> ({data.source.licenceStatus.toUpperCase()}, {data.source.verification}).</p>
            </div>
          )}
          <ul style={{ ...meta, paddingLeft: '18px' }}>{data.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </>
      )}

      <h3 style={{ ...h2, fontSize: '14px', marginTop: '14px' }}>Preliminary generation estimate</h3>
      <p style={note}>Estimated daily generation = installed capacity (kWp) × equivalent peak sun hours (h/day) × performance ratio. A transparent first estimate, not an engineering yield assessment, forecast or guarantee, and not measured inverter production. No financial return is calculated.</p>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={lbl}>Installed capacity (kWp DC)<input inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} style={input} /></label>
        <label style={lbl}>Performance ratio (0.50–0.95)<input inputMode="decimal" value={pr} onChange={(e) => setPr(e.target.value)} style={input} /></label>
        {publicPsh == null
          ? <label style={lbl}>Peak sun hours (h/day, your own value)<input inputMode="decimal" value={psh} onChange={(e) => setPsh(e.target.value)} placeholder="e.g. from a site study" style={input} /></label>
          : <div style={lbl}>Peak sun hours (h/day)<span style={{ font: '600 13px Archivo,sans-serif' }}>{fmt(publicPsh)} <span style={meta}>annual mean of the modelled monthly values</span></span></div>}
      </div>
      {publicPsh == null ? <p style={meta}>{ghi ? 'The public values may be shown but are not cleared for derived figures, so enter your own peak sun hours.' : 'Enter your own peak sun hours (user-supplied input).'}</p> : null}
      <div role="status" aria-live="polite" style={{ marginTop: '8px' }}>
        {'ok' in est && est.ok ? (
          <>
            <div style={{ display: 'flex', gap: '18px', flexWrap: 'wrap' }}>
              <div><div style={meta}>Estimated daily</div><b style={{ font: '600 18px Archivo,sans-serif' }}>{fmt(est.ok.dailyKwh, 1)} kWh</b></div>
              <div><div style={meta}>Estimated annual</div><b style={{ font: '600 18px Archivo,sans-serif' }}>{Math.round(est.ok.annualKwh).toLocaleString('en-GB')} kWh</b></div>
              <span style={{ ...pill('#F3F1EC', '#5F6270'), alignSelf: 'center' }}>{publicPsh == null ? 'ESTIMATE · USER-SUPPLIED INPUTS' : 'ESTIMATE · FROM MODELLED DATA'}</span>
            </div>
            <ul style={{ ...meta, paddingLeft: '18px' }}>{est.ok.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          </>
        ) : <p style={meta}>{'error' in est ? `No estimate: ${est.error}.` : ''}</p>}
      </div>
    </div>
  );
}
