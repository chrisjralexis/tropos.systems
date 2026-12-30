// C.8.7: Tropos Intelligence controls in the platform console (platform administrators). Uses the console's existing
// card, table, pill and button styles; no new visual design. Usage shows metadata only, never questions or answers.
import { useState } from 'react';
import { useAsk } from '@tropos/ui-web';
import { btn, card, dark, errText, h, input, lbl, Loading, mono, Pill, sub, t16, Table, useLoad, type ConsoleProps } from './PlatformConsole';

type AiBudget = { id: string; scope: string; product: string | null; tenantName: string | null; monthlyLimitUsd: number; usedUsd: number; percent: number | null; maxOutputTokens: number };
type AiUsage = { id: string; product: string; feature: string; model: string; state: string; costUsd: number | null; reservedUsd: number; outcome: string | null; createdAt: string };
type AiOverview = { provider: string; model: string | null; period: string; emergencyOff: boolean; emergencyReason: string | null; budgets: AiBudget[]; usage: AiUsage[] };
const usd = (v: number | null) => (v == null ? '—' : `$${v.toFixed(v < 1 ? 4 : 2)}`);
const PRODUCTS = ['energy', 'operations', 'driver', 'transition', 'field', 'platform'];

export function AiControls({ client, toast }: ConsoleProps) {
  const [ai, reload, err] = useLoad<AiOverview>(client, '/v1/platform/ai');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState('');
  const [ask, question] = useAsk();
  const [limit, setLimit] = useState({ scope: 'platform', product: 'energy', tenantId: '', usd: '' });
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); } catch (e) { toast(errText(e), 'warn'); } finally { setBusy(false); reload(); }
  };
  return (
    <section style={card} aria-labelledby="ai-h">
      {question}
      <div id="ai-h" style={h}>Tropos Intelligence</div>
      <div style={sub}>AI explanations of calculated results. Budgets are hard monthly limits; an organisation without a budget is not entitled. Usage shows metadata only, never questions or answers.
        {ai ? <> Provider: <b>{ai.provider === 'off' ? 'off: no AI is used' : ai.provider === 'mock' ? 'mock (in-process, no cost, no external service)' : ai.provider}</b> · Period {ai.period}.</> : null}</div>
      {!ai ? <Loading err={err} retry={reload} /> : (<>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'end', flexWrap: 'wrap', margin: '10px 0' }}>
          <Pill k={ai.emergencyOff ? 'failed' : 'done'}>{ai.emergencyOff ? 'EMERGENCY OFF' : 'ENABLED BY POLICY'}</Pill>
          {ai.emergencyReason ? <span style={sub}>{ai.emergencyReason}</span> : null}
          <label style={lbl}>Reason<input style={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Required" /></label>
          <button type="button" style={ai.emergencyOff ? btn : dark} disabled={busy || reason.trim().length < 5}
            onClick={() => void run(() => client.request('POST', '/v1/platform/ai/emergency', { off: !ai.emergencyOff, reason }), ai.emergencyOff ? 'AI re-enabled.' : 'AI switched off for everyone.')}>
            {ai.emergencyOff ? 'Clear emergency switch' : 'Switch AI off now'}</button>
          <button type="button" style={btn} disabled={busy} onClick={() => void run(() => client.request('POST', '/v1/platform/ai/self-test', {}), 'Self-test finished; see usage below.')}>Run self-test (synthetic)</button>
        </div>
        <Table label="AI budgets" cols={['Scope', 'Product', 'Organisation', 'Monthly limit (UTC month)', 'Used', '%', 'Output cap', '']} empty="No budgets: nobody is entitled to AI."
          rows={ai.budgets.map((b) => [b.scope, b.product ?? '—', b.tenantName ?? '—', usd(b.monthlyLimitUsd), usd(b.usedUsd),
            b.percent == null ? '—' : <Pill k={b.percent >= 100 ? 'failed' : b.percent >= 80 ? 'queued' : 'done'}>{`${b.percent}%`}</Pill>, String(b.maxOutputTokens),
            <button type="button" style={btn} disabled={busy} aria-label={`Remove the ${b.scope} budget${b.tenantName ? ` for ${b.tenantName}` : ''}`}
              onClick={async () => { if (await ask({ title: 'Remove this budget?', consequence: 'AI stops at once for everything it covers.', confirmLabel: 'Remove budget', danger: true }) != null) void run(() => client.request('POST', `/v1/platform/ai/budgets/${b.id}/remove`, {}), 'Budget removed; AI access it covered is revoked.'); }}>Remove</button>])} />
        <div style={{ display: 'flex', gap: '8px', alignItems: 'end', flexWrap: 'wrap', margin: '10px 0' }}>
          <label style={lbl}>Scope<select style={input} value={limit.scope} onChange={(e) => setLimit({ ...limit, scope: e.target.value })}><option value="platform">Platform</option><option value="product">Product</option><option value="tenant">Organisation</option></select></label>
          {limit.scope !== 'platform' ? <label style={lbl}>Product<select style={input} value={limit.product} onChange={(e) => setLimit({ ...limit, product: e.target.value })}>{PRODUCTS.map((p) => <option key={p} value={p}>{p}</option>)}</select></label> : null}
          {limit.scope === 'tenant' ? <label style={lbl}>Organisation id<input style={input} value={limit.tenantId} onChange={(e) => setLimit({ ...limit, tenantId: e.target.value })} placeholder="ten_…" /></label> : null}
          <label style={lbl}>Monthly limit (USD)<input style={input} inputMode="decimal" value={limit.usd} onChange={(e) => setLimit({ ...limit, usd: e.target.value })} /></label>
          <button type="button" style={dark} disabled={busy || limit.usd === '' || !(Number(limit.usd) >= 0)}
            onClick={() => void run(() => client.request('POST', '/v1/platform/ai/budgets', { scope: limit.scope, ...(limit.scope !== 'platform' ? { product: limit.product } : {}), ...(limit.scope === 'tenant' ? { tenantId: limit.tenantId } : {}), monthlyLimitUsd: Number(limit.usd) }), 'Budget saved.')}>Save budget</button>
        </div>
        <div style={sub}>An <b>unknown</b> outcome (a timeout or an interrupted request) stays counted until it is checked against the provider's usage records.</div>
        <Table label="AI usage" cols={['When', 'Product', 'Feature', 'Model', 'State', 'Cost', 'Outcome', '']} empty="No AI requests yet."
          rows={ai.usage.map((u) => [<span style={mono}>{t16(u.createdAt)}</span>, u.product, u.feature, u.model,
            <Pill k={u.state === 'settled' ? 'done' : u.state === 'reserved' ? 'queued' : 'failed'}>{u.state.toUpperCase()}</Pill>, u.state === 'settled' ? usd(u.costUsd) : u.state === 'released' ? '$0' : `${usd(u.reservedUsd)} reserved`, u.outcome ?? '—',
            u.state === 'unknown' ? <button type="button" style={btn} disabled={busy}
              onClick={async () => { if (await ask({ title: 'Mark this request as not billed?', consequence: 'Only do this after checking the provider’s usage records.', confirmLabel: 'Mark as not billed' }) != null) void run(() => client.request('POST', `/v1/platform/ai/usage/${u.id}/resolve`, { state: 'released', note: 'Checked against provider usage records: not billed' }), 'Marked as not billed.'); }}>Not billed</button> : ''])} />
      </>)}
    </section>
  );
}
