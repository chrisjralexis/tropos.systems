#!/usr/bin/env node
// C.10.8: the fourteen-day comparison of the first pilot (docs/87, docs/qa/c9r-energy-pilot-pack.md §6): what Tropos holds for each local day against
// an INDEPENDENT reference, the vendor's portal or a revenue meter. Two files in, one record out, in the form of
// docs/pilot/fourteen-day-reconciliation-template.csv. It works offline and changes nothing.
//
//   node scripts/pilot-reconcile.mjs --tropos intervals.csv --reference portal.csv --zone America/Grenada --from 2027-01-04 \
//     --site esite_x --name "…" --source "portal export of 2027-01-18" [--days 14] [--tolerance 2] [--explanations explained.csv] --out record.csv
//
//   --tropos        Energy → facility → Export (CSV with provenance)
//   --reference     local_date,kwh   one row for each day; an empty value means that the reference has none
//   --explanations  local_date,explanation,reviewer   written by the engineer who looked into a day
//
// It never explains a day by itself. It says what it sees (missing intervals, a day boundary that looks shifted), and a day counts as explained
// only when a person has written why and who. Whether the pilot is accepted is decided by people (docs/74), not by this program.
import { readFileSync, writeFileSync } from 'node:fs';
import { startedDirectly } from './platform.mjs';

export const COLUMNS = ['site_id', 'site_name', 'local_date', 'timezone', 'tropos_kwh', 'portal_kwh', 'portal_source', 'difference_kwh', 'difference_pct', 'within_2pct', 'tropos_intervals_received', 'tropos_intervals_expected', 'completeness_pct', 'duplicate_intervals', 'exceptions', 'explanation', 'reviewer', 'reviewed_on', 'resolution_status'];
const QUARTER = 900_000, formats = new Map();
/** Minutes that a zone is ahead of UTC at an instant. */
function offset(zone, t) {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(formats.get(zone).formatToParts(new Date(t)).map((x) => [x.type, +x.value])); return (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(t / 60_000) * 60_000) / 60_000;
}
/** The instant of local midnight; twice, for the days on which the clocks change. */
export function midnight(date, zone) { const n = Date.parse(`${date}T00:00:00Z`); if (Number.isNaN(n) || new Date(n).toISOString().slice(0, 10) !== date) throw new Error(`"${date}" is not a date (YYYY-MM-DD)`); let t = n - offset(zone, n) * 60_000; t = n - offset(zone, t) * 60_000; return t; }
const next = (date, days = 1) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function parseCsv(text) {
  const out = []; let row = [], f = '', q = false; const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); out.push(row); row = []; f = ''; } else f += c; }
  if (f || row.length) { row.push(f); out.push(row); }
  const rows = out.filter((r) => r.some((x) => x.trim()) && !r[0].startsWith('#')), head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const amount = (v, what) => { if (v === '' || v == null) return null; if (!/^\d+(\.\d+)?$/.test(v)) throw new Error(`${what}: "${v}" is not a number in kWh with a point for decimals`); return Number(v); };
const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** One entry for each day. Never fills in a number that one of the two files does not have. */
export function reconcile({ tropos, reference, explanations = [], zone, from, days = 14, tolerance = 2 }) {
  const seen = new Set(), dup = new Map(), values = new Map(); let simulated = 0, foreign = 0;
  for (const r of tropos) {
    const t = Date.parse(r.interval_start_utc); if (!Number.isFinite(t) || t % QUARTER) throw new Error(`the Tropos file has an unreadable interval "${r.interval_start_utc}": is it the export of the facility?`);
    if (seen.has(t)) { dup.set(t, (dup.get(t) ?? 0) + 1); continue; } seen.add(t);
    if (r.quality === 'simulated') simulated++;
    if (r.generation_kwh !== '' && !['missing', 'suspect'].includes(r.quality)) values.set(t, Number(r.generation_kwh));
  }
  const ref = new Map(); for (const r of reference) { const d = r.local_date ?? r.date ?? r.day, k = r.kwh ?? r.portal_kwh ?? r.generation_kwh ?? r.energy_kwh; if (!d || k === undefined) throw new Error('the reference needs the columns local_date and kwh'); midnight(d, zone); if (ref.has(d)) throw new Error(`the reference has ${d} twice`); ref.set(d, amount(k, `reference of ${d}`)); }
  const said = new Map(explanations.map((r) => [r.local_date, r]));
  const rows = Array.from({ length: days }, (_, i) => {
    const date = next(from, i), a = midnight(date, zone), b = midnight(next(date), zone), expected = (b - a) / QUARTER; let sum = 0, received = 0, twice = 0;
    for (let t = a; t < b; t += QUARTER) { if (values.has(t)) { sum += values.get(t); received++; } twice += dup.get(t) ?? 0; }
    const own = received ? sum : null, other = ref.has(date) ? ref.get(date) : null, diff = own == null || other == null ? null : own - other, pct = diff == null || !other ? null : (diff / other) * 100;
    if (!ref.has(date)) foreign++;
    return { date, expected, received, twice, own, other, diff, pct, within: pct == null ? null : Math.abs(pct) <= tolerance, notes: [] };
  });
  rows.forEach((r, i) => {
    if (!r.received) r.notes.push('no readings in Tropos'); else if (r.received < r.expected) r.notes.push(`${r.expected - r.received} of ${r.expected} intervals missing in Tropos`);
    if (r.other == null) r.notes.push('no value in the reference'); if (r.twice) r.notes.push(`${r.twice} intervals twice in the export`);
    // Too much on one day and as much too little on the next: a day boundary or a time zone, not a meter.
    const n = rows[i + 1]; if (r.within === false && n?.within === false && Math.sign(r.diff) !== Math.sign(n.diff) && Math.abs(r.diff + n.diff) < 0.25 * Math.abs(r.diff)) { r.notes.push('the next day differs by as much the other way: is the day boundary or the time zone different?'); }
    const e = said.get(r.date); r.explained = !!(e?.explanation && e?.reviewer); r.explanation = e?.explanation ?? ''; r.reviewer = e?.reviewer ?? ''; r.reviewedOn = e?.reviewed_on ?? '';
    r.status = r.within ? 'within tolerance' : r.explained ? 'explained' : r.within === false ? 'OPEN: difference not explained' : 'OPEN: not comparable, not explained';
  });
  const within = rows.filter((r) => r.within).length, open = rows.filter((r) => r.status.startsWith('OPEN')).length, needed = Math.ceil((days * 12) / 14);
  return { rows, within, open, needed, days, tolerance, simulated, missingReference: foreign, met: within >= needed && open === 0 };
}
export function record(r, { site = '', name = '', source = '', zone }) {
  const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && Number.isNaN(Number(s)))) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // never a formula in a spreadsheet
  return [`# Tropos Energy: comparison of ${r.days} days with an independent reference. ${sentence(r)}`, ...(r.simulated ? ['# SYNTHETIC: this file contains simulated readings. It is a rehearsal and validates no real installation.'] : []), COLUMNS.join(','),
    ...r.rows.map((d) => [site, name, d.date, zone, round(d.own), round(d.other), source, round(d.diff), round(d.pct), d.within == null ? '' : d.within ? 'yes' : 'no', d.received, d.expected, round((d.received / d.expected) * 100, 1), d.twice, d.notes.join('; '), d.explanation, d.reviewer, d.reviewedOn, d.status].map(cell).join(','))].join('\n') + '\n';
}
export const sentence = (r) => `${r.within} of ${r.days} days within ${r.tolerance} % (${r.needed} needed), ${r.days - r.within - r.open} explained, ${r.open} open: the criterion is ${r.met ? 'met; people decide on acceptance' : 'NOT met'}.`;

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; }, need = (k) => arg(k) ?? (console.error(`--${k} is missing; see the head of scripts/pilot-reconcile.mjs`), process.exit(2)), read = (f) => parseCsv(readFileSync(f, 'utf8'));
  try {
    const zone = need('zone'), out = need('out'), r = reconcile({ tropos: read(need('tropos')), reference: read(need('reference')), explanations: arg('explanations') ? read(arg('explanations')) : [], zone, from: need('from'), days: Number(arg('days') ?? 14), tolerance: Number(arg('tolerance') ?? 2) });
    writeFileSync(out, record(r, { site: arg('site'), name: arg('name'), source: arg('source'), zone }));
    for (const d of r.rows) console.log(`${d.within ? '✓' : d.explained ? '·' : '✗'} ${d.date}  Tropos ${round(d.own) ?? '—'}  reference ${round(d.other) ?? '—'}  ${d.pct == null ? '—' : `${round(d.pct)} %`}${d.notes.length ? `  ${d.notes.join('; ')}` : ''}`);
    if (r.simulated) console.log('SYNTHETIC: simulated readings. A rehearsal, not a validation.'); console.log(sentence(r)); process.exit(r.met ? 0 : 1);
  } catch (e) { console.error(e.message); process.exit(2); }
}
