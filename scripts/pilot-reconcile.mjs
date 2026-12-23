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

/** The rules of packages/shared/src/csv.ts (readCsvTable), in a program that needs nothing but Node; scripts/tests reads the same files with both. */
export function parseCsv(text) {
  const rows = []; let row = [], f = '', quoted = false, closed = false, line = 1, start = 1;
  const t = text.replace(/^\uFEFF/, '');
  const push = () => { row.push(f); f = ''; closed = false; };
  const finish = () => { push(); if (row.some((x) => x.trim())) rows.push({ cells: row, line: start }); row = []; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    // The generated record and the template start with informational comment lines, not CSV records.
    if (!quoted && !closed && !row.length && !f && c === '#') {
      while (i + 1 < t.length && !/[\r\n]/.test(t[i + 1])) i++;
      continue;
    }
    if (quoted && c === '"') {
      if (t[i + 1] === '"') { f += '"'; i++; } else { quoted = false; closed = true; }
    } else if (c === '\r' || c === '\n') {
      const newline = c === '\r' && t[i + 1] === '\n' ? (i++, '\r\n') : c;
      if (quoted) f += newline; else finish();
      line++; if (!quoted) start = line;
    } else if (quoted) f += c;
    else if (c === ',') push();
    else if (closed) { if (c !== ' ' && c !== '\t') throw new Error(`line ${line}: unexpected text after a closing CSV quote`); }
    else if (c === '"') {
      if (f.trim()) throw new Error(`line ${line}: a CSV quote inside a cell`);
      f = ''; quoted = true;
    } else f += c;
  }
  if (quoted) throw new Error(`line ${start}: unclosed CSV quote`);
  if (f || row.length || closed) finish();
  while (rows[0]?.cells[0].startsWith('#')) rows.shift(); // the comment of a record that a spreadsheet has saved again: "# Tropos …",,,
  const all = (rows.shift()?.cells ?? []).map((h) => h.trim().toLowerCase()), named = all.reduce((n, h, i) => (h ? i + 1 : n), 0), head = all.slice(0, named), ended = /[\r\n]\s*$/.test(text);
  if (!named || head.some((h, i) => !h || head.indexOf(h) !== i)) throw new Error('empty or duplicate CSV header');
  return rows.map(({ cells, line }, n) => {
    const filled = cells.reduce((k, x, i) => (x.trim() ? i + 1 : k), 0);
    if (cells.length > all.length || filled > named) throw new Error(`line ${line}: expected ${named} CSV columns, found ${Math.max(filled, cells.length)}: is there a comma inside a number or a text?`);
    // Spreadsheets leave out empty cells at the end of a line. The last line without a line break is another matter: the file was cut off.
    if (n === rows.length - 1 && !ended && cells.length < named) throw new Error(`line ${line}: expected ${named} CSV columns, found ${cells.length}, and the file ends here without a line break: was it cut off?`);
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}
const amount = (v, what) => {
  if (v === '') return null;
  if (typeof v !== 'string' || !/^\d+(\.\d+)?$/.test(v) || !Number.isFinite(Number(v))) throw new Error(`${what}: "${v}" is not a finite number in kWh with a point for decimals`);
  return Number(v);
};
const round = (n, d = 2) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** One entry for each day. Never fills in a number that one of the two files does not have. */
export function reconcile({ tropos, reference, explanations = [], zone, from, days = 14, tolerance = 2 }) {
  if (!Number.isSafeInteger(days) || days < 1 || days > 366) throw new Error('days must be a whole number between 1 and 366');
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error('tolerance must be a finite nonnegative percentage');
  midnight(from, zone);
  const seen = new Set(), dup = new Map(), values = new Map(); let simulated = 0, foreign = 0;
  for (const r of tropos) {
    const stamp = r.interval_start_utc, t = Date.parse(stamp);
    if (typeof stamp !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.0+)?Z$/.test(stamp) || !Number.isFinite(t) || t % QUARTER || new Date(t).toISOString().slice(0, 19) !== stamp.slice(0, 19)) throw new Error(`the Tropos file has an unreadable interval "${stamp}": is it the export of the facility?`);
    const kwh = amount(r.generation_kwh, `Tropos interval ${stamp}`);
    if (!['good', 'missing', 'suspect', 'simulated'].includes(r.quality)) throw new Error(`Tropos interval ${stamp}: unknown quality "${r.quality}"`);
    // The generation may have come from somewhere else than the rest of the row (migration 0024): generation=reported/good/vendor.
    const quality = /(?:^|\s)generation=[a-z]+\/([a-z]+)\//.exec(r.channel_provenance ?? '')?.[1] ?? r.quality;
    if (quality === 'simulated' || r.quality === 'simulated') simulated++;
    if (seen.has(t)) { dup.set(t, (dup.get(t) ?? 0) + 1); continue; } seen.add(t);
    if (kwh !== null && !['missing', 'suspect'].includes(quality)) values.set(t, kwh);
  }
  const ref = new Map(); for (const r of reference) { const d = r.local_date ?? r.date ?? r.day, k = r.kwh ?? r.portal_kwh ?? r.generation_kwh ?? r.energy_kwh; if (!d || k === undefined) throw new Error('the reference needs the columns local_date and kwh'); midnight(d, zone); if (ref.has(d)) throw new Error(`the reference has ${d} twice`); ref.set(d, amount(k, `reference of ${d}`)); }
  // An explanation that belongs to no day must not disappear: a spreadsheet writes 2026-11-02 as 11/2/2026 when it saves the file again.
  const said = new Map(); for (const r of explanations) {
    if (r.local_date === undefined || r.explanation === undefined || r.reviewer === undefined) throw new Error('the explanations need the columns local_date, explanation and reviewer');
    try { midnight(r.local_date, zone); } catch (e) { throw new Error(`explanations: ${e.message}`); }
    if (said.has(r.local_date)) throw new Error(`explanations: ${r.local_date} twice`); said.set(r.local_date, r);
  }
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
    const e = said.get(r.date); r.explained = !!(e?.explanation?.trim() && e?.reviewer?.trim()); r.explanation = e?.explanation ?? ''; r.reviewer = e?.reviewer ?? ''; r.reviewedOn = e?.reviewed_on ?? '';
    r.status = r.within ? 'within tolerance' : r.explained ? 'explained' : r.within === false ? 'OPEN: difference not explained' : 'OPEN: not comparable, not explained';
  });
  const within = rows.filter((r) => r.within).length, open = rows.filter((r) => r.status.startsWith('OPEN')).length, needed = Math.ceil((days * 12) / 14);
  return { rows, within, open, needed, days, tolerance, simulated, missingReference: foreign, met: within >= needed && open === 0 && rows.every((r) => r.twice === 0) };
}
export function record(r, { site = '', name = '', source = '', zone }) {
  const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+@\t\r]/.test(s) || (/^-/.test(s) && Number.isNaN(Number(s)))) s = `'${s}`; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }; // never a formula in a spreadsheet
  return [`# Tropos Energy: comparison of ${r.days} days with an independent reference. ${sentence(r)}`, ...(r.simulated ? ['# SYNTHETIC: this file contains simulated readings. It is a rehearsal and validates no real installation.'] : []), COLUMNS.join(','),
    ...r.rows.map((d) => [site, name, d.date, zone, round(d.own), round(d.other), source, round(d.diff), round(d.pct), d.within == null ? '' : d.within ? 'yes' : 'no', d.received, d.expected, round((d.received / d.expected) * 100, 1), d.twice, d.notes.join('; '), d.explanation, d.reviewer, d.reviewedOn, d.status].map(cell).join(','))].join('\n') + '\n';
}
export const sentence = (r) => {
  const exploratory = r.days !== 14 || r.tolerance !== 2, duplicateNote = r.rows.some((d) => d.twice) ? ', duplicate intervals present' : '';
  return `${exploratory ? 'EXPLORATORY (not the agreed fourteen-day pilot criterion): ' : ''}${r.within} of ${r.days} days within ${r.tolerance} % (${r.needed} needed), ${r.days - r.within - r.open} explained, ${r.open} open${duplicateNote}: the ${exploratory ? 'analysis threshold' : 'criterion'} is ${r.met ? exploratory ? 'met' : 'met; people decide on acceptance' : 'NOT met'}.`;
};

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; }, need = (k) => arg(k) ?? (console.error(`--${k} is missing; see the head of scripts/pilot-reconcile.mjs`), process.exit(2)), read = (f) => parseCsv(readFileSync(f, 'utf8'));
  try {
    const zone = need('zone'), out = need('out'), r = reconcile({ tropos: read(need('tropos')), reference: read(need('reference')), explanations: arg('explanations') ? read(arg('explanations')) : [], zone, from: need('from'), days: Number(arg('days') ?? 14), tolerance: Number(arg('tolerance') ?? 2) });
    writeFileSync(out, record(r, { site: arg('site'), name: arg('name'), source: arg('source'), zone }));
    for (const d of r.rows) console.log(`${d.within ? '✓' : d.explained ? '·' : '✗'} ${d.date}  Tropos ${round(d.own) ?? '—'}  reference ${round(d.other) ?? '—'}  ${d.pct == null ? '—' : `${round(d.pct)} %`}${d.notes.length ? `  ${d.notes.join('; ')}` : ''}`);
    if (r.simulated) console.log('SYNTHETIC: simulated readings. A rehearsal, not a validation.'); console.log(sentence(r)); process.exit(r.met ? 0 : 1);
  } catch (e) { console.error(e.message); process.exit(2); }
}
