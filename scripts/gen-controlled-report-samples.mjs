#!/usr/bin/env node
// C.9.6.3 (B11): controlled report samples produced by the REAL lifecycle, through the API, on the synthetic demo:
//   node scripts/gen-controlled-report-samples.mjs [apiBase]      (run against a freshly started `npm run demo`)
// Prepares, reviews (by a different synthetic person), approves, issues, corrects and supersedes reports, and saves
// exactly what GET /v1/energy/report-revisions/:id/document returns, with its digests, under
// apps/energy/public/reports/samples/controlled/. Nothing is hand-edited, nothing is sent, and no real customer,
// signature, licence or engineering stamp appears: every organisation, facility and person is fictional.
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const api = process.argv[2] ?? 'http://127.0.0.1:4000';
const out = path.resolve('apps/energy/public/reports/samples/controlled');
mkdirSync(out, { recursive: true });
const meta = await (await fetch(`${api}/v1/meta`)).json();
if (meta.profile !== 'demo' && meta.environment !== 'development') { console.error('Refusing: samples are generated only from the synthetic demo.'); process.exit(2); }
const revision = execSync('git rev-parse --short HEAD').toString().trim();
const tokens = {};
const token = async (email) => (tokens[email] ??= (await (await fetch(`${api}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) })).json()).token);
const MGR = 'energy.manager@example.invalid', REV = 'engineering.reviewer@example.invalid', CUST = 'facilities@example.invalid', TECH = 'technician@example.invalid';
const call = async (as, method, p, body) => {
  const r = await fetch(`${api}${p}`, { method, headers: { authorization: `Bearer ${await token(as)}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  if (r.status === 409 && /already exists/.test(text)) throw new Error('These samples need a freshly started demo (its in-memory data resets on restart): stop the demo, run `npm run demo`, then run this script once.');
  if (!r.ok) throw new Error(`${method} ${p} as ${as} → ${r.status} ${text.slice(0, 300)}`);
  return { headers: r.headers, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};
const doc = (as, rv, format = 'html') => call(as, 'GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`);
const approve = async (rv) => { const d = await doc(REV, rv); return call(REV, 'POST', `/v1/energy/report-revisions/${rv}/decision`, { decision: 'approved', reviewedSha256: d.headers.get('x-report-material-sha256') }); };
const rows = [];
const save = async (name, title, as, rv, format = 'html', note = '') => {
  const d = await doc(as, rv, format);
  const file = `${name}.${format}`;
  writeFileSync(path.join(out, file), d.text);
  rows.push({ file, title, note, viewer: as, state: d.headers.get('x-report-state'), variant: d.headers.get('x-report-variant'), stored: d.headers.get('x-report-stored'),
    artifact: d.headers.get('x-report-artifact-sha256'), content: d.headers.get('x-report-content-sha256'), sha256: createHash('sha256').update(d.text).digest('hex') });
  console.log(`${file}  ${d.headers.get('x-report-state')} ${d.headers.get('x-report-variant')}`);
};
const SITE = 'esite_harbour_cold';
const m = (back) => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - back, 1)).toISOString().slice(0, 10); };

// 1. Monthly performance: draft → review → approved → issued (full and restricted) → corrected revision 2 supersedes it.
const perf = (await call(MGR, 'POST', `/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from: m(1), to: m(0) })).json;
await save('01-performance-draft', 'Monthly performance report — draft (revision 1)', MGR, perf.revisionId, 'html', 'Prepared by the synthetic asset manager; not reviewed, approved or issued.');
await call(MGR, 'POST', `/v1/energy/report-revisions/${perf.revisionId}/submit`);
await approve(perf.revisionId);
await save('02-performance-approved', 'Monthly performance report — approved, not yet issued', MGR, perf.revisionId, 'html', 'Approved by a different synthetic person; not visible to the customer until issued.');
await call(MGR, 'POST', `/v1/energy/report-revisions/${perf.revisionId}/issue`);
await save('03-performance-issued-full', 'Monthly performance report — issued (full variant)', CUST, perf.revisionId, 'html', 'Stored artifact as the customer sees it (financial figures visible to this role). Nothing was sent.');
await save('04-performance-issued-restricted', 'Monthly performance report — issued (restricted variant)', TECH, perf.revisionId, 'html', 'Same revision for a role without financial visibility: savings and tariffs removed, its own digest.');
await save('04b-performance-issued-full', 'Monthly performance report — issued (CSV, full)', CUST, perf.revisionId, 'csv');
const corr = (await call(MGR, 'POST', `/v1/energy/reports/${perf.id}/revisions`, { reason: 'SYNTHETIC correction: customer query about the export meter in week 2.' })).json;
await call(MGR, 'POST', `/v1/energy/report-revisions/${corr.id}/submit`);
await approve(corr.id);
await call(MGR, 'POST', `/v1/energy/report-revisions/${corr.id}/issue`);
await save('05-performance-superseded-rev1', 'Monthly performance report — revision 1, superseded', CUST, perf.revisionId, 'html', 'The stored revision 1 is unchanged; the workspace marks it superseded by revision 2.');
await save('06-performance-corrected-rev2', 'Monthly performance report — corrected revision 2, issued', CUST, corr.id, 'html', 'Carries the reason for revision; supersedes revision 1.');

// 2. Maintenance and inspection reports (drafts for review).
const om = (await call(MGR, 'POST', `/v1/energy/sites/${SITE}/reports`, { kind: 'maintenance', from: m(1), to: m(0) })).json;
await save('07-maintenance-draft', 'Maintenance report — draft', MGR, om.revisionId, 'html', 'Alarms, work orders and warranty claims in the period.');
const insp = (await call(MGR, 'POST', `/v1/energy/sites/${SITE}/reports`, { kind: 'inspection', from: m(1), to: m(0) })).json;
await save('08-inspection-draft', 'Inspection report — draft', MGR, insp.revisionId, 'html', 'Findings, evidence references and resolution status.');

// 3. Commissioning acceptance summary for a FICTIONAL planned facility (never the REAP Conference project).
const FAC = 'esite_sample_fictional';
const exists = await fetch(`${api}/v1/energy/sites/${FAC}`, { headers: { authorization: `Bearer ${await token(MGR)}` } });
if (exists.status === 404) await call(MGR, 'POST', '/v1/energy/sites', { id: FAC, tenantId: 'ten_harbour', portfolio: 'Harbour Foods (fictional)', name: 'Fictional rooftop extension (synthetic)', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30, targetCommissioningOn: m(-2) });
const items = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'battery_safety', 'labelling', 'monitoring', 'handover']
  .map((key) => ({ key, result: key === 'battery_safety' ? 'not_applicable' : 'pass', ...(key === 'battery_safety' ? { note: 'No battery installed (synthetic).' } : {}) }));
const rec = (await call(MGR, 'POST', `/v1/energy/sites/${FAC}/commissioning`, { items })).json;
await call(MGR, 'POST', `/v1/energy/commissioning/${rec.id}/submit`);
await call(CUST, 'POST', `/v1/energy/commissioning/${rec.id}/decision`, { decision: 'accepted', operationalAcceptanceDate: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) });
const comm = (await call(MGR, 'POST', `/v1/energy/sites/${FAC}/reports`, { kind: 'commissioning', commissioningRecordId: rec.id })).json;
await call(MGR, 'POST', `/v1/energy/report-revisions/${comm.revisionId}/submit`);
await approve(comm.revisionId);
await call(MGR, 'POST', `/v1/energy/report-revisions/${comm.revisionId}/issue`);
await save('09-commissioning-summary-issued', 'Commissioning acceptance summary — issued', CUST, comm.revisionId, 'html', 'Fictional facility. Not a certificate, utility approval or IEC compliance statement.');

writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ generatedFrom: revision, api, generatedAt: new Date().toISOString(), synthetic: true, sent: false, samples: rows }, null, 2) + '\n');
const esc = (x) => String(x ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
writeFileSync(path.join(out, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tropos Energy · controlled report samples</title><style>body{font:14px/1.5 Archivo,system-ui,sans-serif;background:#F6F5F2;color:#14151A;margin:0}
header{background:#0E2E30;color:#F6F5F2;padding:20px 24px}header b{color:#E3E52C}main{max-width:1040px;margin:0 auto;padding:20px 16px}table{width:100%;border-collapse:collapse;background:#fff}
th,td{text-align:left;padding:8px;border-bottom:1px solid #E4E2DD;vertical-align:top}code{font-size:11px;word-break:break-all}.n{color:#5F6270;font-size:12.5px}.w{background:#FDF6E7;border:1px solid #E9D6A6;padding:10px 12px;border-radius:8px}.scroll{overflow-x:auto}@media (max-width:640px){table,thead,tbody,tr,th,td{display:block}thead{display:none}tr{border-bottom:2px solid #E4E2DD;padding:6px 0}td{border:0;padding:4px 8px}}</style></head>
<body><header><b>Tropos Energy</b> · controlled report samples (synthetic)</header><main>
<p class="w">Every document here was produced by the controlled report lifecycle on the synthetic demo at revision <code>${esc(revision)}</code>: prepared by one fictional person, reviewed and approved by another, issued in Tropos and never sent. They are not reports issued to any real customer, and they carry no signature, licence or engineering stamp.</p>
<div class="scroll"><table><thead><tr><th>Document</th><th>State · variant</th><th>Viewer</th><th>Digests (SHA-256)</th></tr></thead><tbody>
${rows.map((r) => `<tr><td><a href="${esc(r.file)}">${esc(r.title)}</a><div class="n">${esc(r.note)}</div></td><td>${esc(r.state)} · ${esc(r.variant)}${r.stored === 'yes' ? ' · stored artifact' : ' · rendered from snapshot'}</td><td class="n">${esc(r.viewer)}</td><td><code>file ${esc(r.sha256)}</code><br><code>content ${esc(r.content)}</code></td></tr>`).join('\n')}
</tbody></table></div><p class="n"><a href="../index.html">← Uncontrolled previews</a></p></main></body></html>\n`);
console.log(`wrote ${rows.length} samples to ${out}`);
