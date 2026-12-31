#!/usr/bin/env node
// Stage 6A (docs/pilot/simulation-outcome.md): two invented facilities of two customers over three calendar months, from the onboarding to the review at the end,
// through the HTTP doors of Tropos Core on a real PostgreSQL.
//
//   node scripts/pilot-simulation.mjs <owner url of an EMPTY local database whose name begins with tropos_sim> [--out <new folder>] [--keep]
//
// Everything is synthetic: customers, people, weather, meters, tariffs and faults. Three months pass in a minute, because the clock is invented as well: Core takes
// the time from its caller (Deps.now), and in this database now() is a function of the simulation. Nothing in the product was changed for it.
//
// The expected figures are worked out in `expected()` from the raw values of the invented meters, by adding up and multiplying. It imports nothing of the product.
// Seconds are those of the machine. Minutes of people are an estimate from a table in this file, and stand apart from everything that was measured.
//
// At the end the database is emptied again; --keep leaves it, to look at it in the applications. Ends with 1 when something was not as expected.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureRuntimeLogin } from './db-runtime-login.mjs';
import { parseCsv, reconcile, record as comparisonRecord, sentence } from './pilot-reconcile.mjs';
import { startedDirectly, tsxCommand } from './platform.mjs';
import { refusal as refusalOfTwo, sql, tablesIn } from './review-rehearsal.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

/** Why the simulation may not run here, or null: the rules of the review rehearsal, and a database that was named for it. */
export async function refusal(url, out, tables = tablesIn) {
  if (!url) return 'usage: pilot-simulation.mjs <empty database, named tropos_sim…> [--out <new folder>] [--keep]';
  const second = 'postgres://nobody@127.0.0.1/never-opened';
  const no = await refusalOfTwo(url, second, out, (u) => (u === second ? 0 : tables(u)));
  if (no) return no;
  return /^\/tropos_sim[a-z0-9_]*$/.test(new URL(url).pathname) ? null : 'the name of the database must begin with tropos_sim: this simulation empties it at the end';
}

// ── The invented world ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FIRST = '2026-09-01',
  DAYS = 91; // September, October, November
const HOUR = 3_600_000,
  DAY = 24 * HOUR,
  OFFSET = 4 * HOUR; // Grenada: UTC−4, all year
export const dateOf = (i) => new Date(Date.parse(`${FIRST}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10);
export const indexOf = (date) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${FIRST}T00:00:00Z`)) / DAY);
const round4 = (x) => Math.round(x * 10_000) / 10_000;
/** The same numbers in every run. */
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export const A = {
  key: 'A', tenant: 'ten_sim_cove', site: 'esite_sim_cove', org: 'SYNTHETIC Soursop Cove Trading', name: 'SYNTHETIC Soursop Cove cold store', segment: 'commercial', parish: 'St. George', lat: 12.02, lng: -61.77,
  kwp: 120, yieldPerDay: 4.4, importMinor: 100, exportMinor: 40, minutes: 15,
  devices: [['inverter', 'SIM-60', 'SIM-A-INV-1', 60], ['inverter', 'SIM-60', 'SIM-A-INV-2', 60], ['meter', 'SIM-METER', 'SIM-A-MET-1']],
};
export const B = {
  key: 'B', tenant: 'ten_sim_ridge', site: 'esite_sim_ridge', org: 'SYNTHETIC Nutmeg Ridge Hospitality', name: 'SYNTHETIC Nutmeg Ridge guest house', segment: 'commercial', parish: 'St. Andrew', lat: 12.12, lng: -61.64,
  kwp: 32, yieldPerDay: 4.1, importMinor: 130, exportMinor: 0, minutes: 60,
  devices: [['inverter', 'SIM-30', 'SIM-B-INV-1', 30], ['meter', 'SIM-METER', 'SIM-B-MET-1']],
};
/** Days of note, as an index of the period. */
export const PLOT = {
  faultFrom: indexOf('2026-10-05'), repairedFrom: indexOf('2026-10-23'), // A gives two thirds of what it should
  cloudyFrom: indexOf('2026-11-09'), cloudyTo: indexOf('2026-11-15'), // a week of cloud at both
  outage: indexOf('2026-11-03'), // B: the inverter is off for three hours, and the portal writes zeros
  lateDay: indexOf('2026-09-10'), nightDay: indexOf('2026-09-24'), noonDay: indexOf('2026-11-05'), silentDay: indexOf('2026-11-18'), // A: readings that are missing
  correctedDay: indexOf('2026-10-18'), // A: two values that a later file corrects
  exportGoneFrom: indexOf('2026-10-08'), exportGoneTo: indexOf('2026-10-25'), // B: the export meter is silent
};
/** What the meters of a facility would have said, each quarter hour (A) or hour (B): generation, consumption, from the grid, to the grid. */
export function world(f) {
  const next = random(f.key === 'A' ? 11 : 12),
    sky = random(5), // the same weather for both, give or take
    n = 1440 / f.minutes,
    out = [];
  for (let i = 0; i < DAYS; i++) {
    const cloudy = i >= PLOT.cloudyFrom && i <= PLOT.cloudyTo,
      dull = sky() < 0.06,
      weather = (cloudy ? 0.72 + 0.1 * sky() : dull ? 0.75 : 0.94 + 0.12 * sky()) * (0.99 + 0.02 * next()),
      health = f.key === 'A' ? (i >= PLOT.faultFrom && i < PLOT.repairedFrom ? 0.66 : 0.99) : 0.98;
    const shape = Array.from({ length: n }, (_, k) => {
      const h = ((k + 0.5) * f.minutes) / 60;
      if (h < 6 || h >= 18) return 0;
      return Math.sin(((h - 6) / 12) * Math.PI) * (f.key === 'B' && h > 15 ? 0.45 : 1); // B stands in the shade of a hill in the afternoon
    });
    const all = shape.reduce((a, x) => a + x, 0),
      day = f.kwp * f.yieldPerDay * weather * health;
    out.push(
      shape.map((x, k) => {
        const h = (k * f.minutes) / 60,
          off = f.key === 'B' && i === PLOT.outage && h >= 10 && h < 13,
          g = off ? 0 : round4((day * x) / all),
          base = f.key === 'A' ? 26 + (h >= 7 && h < 17 ? 18 : 0) : 5 + (h >= 6 && h < 9 ? 6 : 0) + (h >= 18 && h < 22 ? 9 : 0), // kW
          c = round4((base * (0.95 + 0.1 * next()) * f.minutes) / 60);
        return { g, c, i: round4(Math.max(0, c - g)), e: round4(Math.max(0, g - c)) };
      }),
    );
  }
  return out;
}
/** Is this reading of A in its files? `late`: with what the portal delivered afterwards. */
export const inFile = (i, q, late = false) =>
  !((i === PLOT.lateDay && q >= 40 && q < 48 && !late) || (i === PLOT.nightDay && q < 12) || (i === PLOT.noonDay && q >= 52 && q < 56) || i === PLOT.silentDay);

/**
 * What has to come out for the days [from, to) of a facility, from the readings that were delivered: `held` holds for each day a list of 96 quarter hours or null for
 * one that nobody delivered; a channel that was not read is null. Plain arithmetic from the rules a reader of docs/53 is told, and nothing from the product.
 */
export function expected(f, held, from, to) {
  let gen = 0, cons = 0, imp = 0, exp = 0, read = 0, dayRead = 0, dayRunning = 0, withExport = 0, used = 0, peak = 0, whole = 0;
  const days = to - from;
  for (let i = from; i < to; i++) {
    let complete = 0;
    for (let q = 0; q < 96; q++) {
      const x = held[i]?.[q];
      if (!x) continue;
      read++;
      gen += x.g; cons += x.c; imp += x.i; peak = Math.max(peak, x.c * 4);
      if (q >= 24 && q < 72) { dayRead++; if (x.g > 0) dayRunning++; }
      if (x.e != null) { exp += x.e; withExport += x.g; used += x.g - x.e; }
      if (x.e != null || x.g === 0) complete++;
    }
    if (complete === 96) whole++;
  }
  const should = (f.kwp * f.yieldPerDay * dayRead) / 48,
    proven = gen > 0 ? withExport / gen : 0;
  return {
    generation: gen, specific_yield: gen / f.kwp, expected_generation: should, performance_deviation: (100 * (gen - should)) / should, generation_losses: Math.max(0, should - gen),
    plant_availability: dayRead / (48 * days) >= 0.95 ? (100 * dayRunning) / dayRead : null, grid_import: imp, grid_export: exp, peak_demand: peak,
    self_consumption: proven >= 0.95 ? (100 * used) / withExport : null, estimated_savings: proven >= 0.95 ? used * f.importMinor + exp * f.exportMinor : null,
    data_completeness: (100 * read) / (96 * days), consumption: cons, daylight: dayRead / (48 * days), wholeDays: whole, days,
  };
}
/** What the seven days up to and including `last` have to be called. */
export function weekShould(f, held, last) {
  const w = expected(f, held, last - 6, last + 1);
  if (w.daylight < 0.95) return { status: 'unknown', ratio: null };
  const ratio = w.generation / w.expected_generation;
  return { status: ratio < 0.9 ? 'below' : 'normal', ratio };
}
/** How far a figure of a report may be from the expected one: half of the last digit that it prints, and for money one cent of each side of the sum. */
const TOLERANCE = { generation: 0.051, specific_yield: 0.0051, expected_generation: 0.051, performance_deviation: 0.0051, generation_losses: 0.051, plant_availability: 0.0051, grid_import: 0.051, grid_export: 0.051, peak_demand: 0.051, self_consumption: 0.0051, estimated_savings: 1, data_completeness: 0.0051 };

// ── Minutes of people: AN ESTIMATE. Nobody was timed. Low and high for one action, set by the author of the script; the pilot measures them. ─────────
const MINUTES = { enter: [3, 10], file: [3, 10], read: [5, 20], decide: [2, 10], visit: [120, 300] };

/** The table of indicators in the CSV of a report: name and value, null where the cell is empty. (Its other tables use some of the same names.) */
export function indicators(csv) {
  const lines = csv.split(/\r?\n/), from = lines.findIndex((l) => l.startsWith('kpi,value,')), table = lines.slice(from + 1, lines.findIndex((l, i) => i > from && !l));
  return Object.fromEntries((from < 0 ? [] : table).map((l) => l.split(',')).map(([id, v]) => [id, v === '' ? null : Number(v)]));
}

async function simulate(args) {
  const keep = args.includes('--keep'),
    rest = args.filter((x) => x !== '--keep'),
    oi = rest.indexOf('--out'),
    asked = oi >= 0 && rest[oi + 1] ? path.resolve(rest[oi + 1]) : null,
    url = rest.find((_, i) => oi < 0 || (i !== oi && i !== oi + 1));
  const no = await refusal(url, asked);
  if (no) {
    console.error(no);
    process.exit(2);
  }
  const out = asked ?? mkdtempSync(path.join(os.tmpdir(), 'tropos-pilot-'));
  mkdirSync(path.join(out, 'reports'), { recursive: true });

  // ── What is recorded ──
  const steps = [], figures = [], effort = [], exceptions = [], apart = { requests: 0, refused: 0, leaks: [] }, machine = {};
  let step = null, wrong = 0;
  const begin = (date, title) => { steps.push((step = { n: steps.length + 1, date, title, checks: [] })); console.log(`\n${step.n} · ${date} · ${title}`); };
  const check = (what, should, is, ok = JSON.stringify(should) === JSON.stringify(is)) => {
    step.checks.push({ what, expected: JSON.stringify(should), actual: JSON.stringify(is)?.slice(0, 400), ok });
    if (!ok) wrong++;
    console.log(`  ${ok ? '✓' : '✗'} ${what}${ok ? '' : `\n      expected ${JSON.stringify(should)}\n      found    ${JSON.stringify(is)?.slice(0, 400)}`}`);
    return ok;
  };
  /** kind: enter, file, read, decide or visit (a journey to the site). `proof`: [action of the audit log, who], or null when the decision stands nowhere. */
  const does = (f, role, kind, what, proof) => effort.push({ facility: f.key, date: step.date, role, kind, what, ...(kind === 'decide' ? { proof: proof ?? null } : {}) });
  const exception = (f, what, found) => exceptions.push({ facility: f.key, date: step.date, what, found });
  /** Seconds of the machine for one process, with how often it ran. */
  const timed = async (process, work) => {
    const t = performance.now(), r = await work(), m = (machine[process] ??= { runs: 0, ms: 0, longest: 0 }), ms = performance.now() - t;
    m.runs++; m.ms += ms; m.longest = Math.max(m.longest, ms);
    return r;
  };

  // ── The system: Core in this program, behind its real HTTP server, with the login of an application and an invented clock ──
  const plain = Object.fromEntries(['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'SYSTEMROOT'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])),
    cli = (what) => { const [c, a] = tsxCommand(['src/db/cli.ts', what]); execFileSync(c, a, { cwd: path.join(root, 'services/core-api'), env: { ...plain, DATABASE_URL: url, TROPOS_ENV: 'development' }, stdio: ['ignore', 'pipe', 'pipe'] }); };
  cli('migrate'); cli('seed');
  const db = new URL(url).pathname.slice(1), login = `tropos_sim_${randomBytes(4).toString('hex')}`;
  // now() of this database. What a table fills in by itself was bound to the now() of PostgreSQL when it was made, so those are bound again.
  await sql(url, `CREATE SCHEMA sim_clock; CREATE TABLE sim_clock.shift (by interval NOT NULL); INSERT INTO sim_clock.shift VALUES ('0');
    CREATE FUNCTION sim_clock.now() RETURNS timestamptz LANGUAGE sql STABLE AS 'SELECT pg_catalog.now() + by FROM sim_clock.shift';
    GRANT USAGE ON SCHEMA sim_clock TO PUBLIC; GRANT SELECT ON sim_clock.shift TO PUBLIC;
    DO $$ DECLARE d record; BEGIN FOR d IN SELECT a.attrelid::regclass AS t, a.attname AS c, pg_get_expr(x.adbin, x.adrelid) AS e FROM pg_attrdef x JOIN pg_attribute a ON a.attrelid = x.adrelid AND a.attnum = x.adnum
      JOIN pg_class k ON k.oid = a.attrelid JOIN pg_namespace n ON n.oid = k.relnamespace WHERE n.nspname = 'public' AND k.relkind IN ('r','p') AND a.attgenerated = '' AND pg_get_expr(x.adbin, x.adrelid) ~ '\\mnow\\(\\)'
      LOOP EXECUTE format('ALTER TABLE %s ALTER COLUMN %I SET DEFAULT %s', d.t, d.c, regexp_replace(d.e, '\\mnow\\(\\)', 'sim_clock.now()', 'g')); END LOOP; END $$;
    ALTER DATABASE "${db}" SET search_path = sim_clock, pg_catalog, public;`);
  let shift = 0;
  const now = () => new Date(Date.now() + shift),
    /** It is this moment now: a date and a time in Grenada. */
    at = async (date, time = '10:00') => { shift = Date.parse(`${date}T${time}:00Z`) + OFFSET - Date.now(); await sql(url, `UPDATE sim_clock.shift SET by = make_interval(secs => $1)`, [shift / 1000]); };
  await at('2026-08-25');

  const env = { ...plain, TROPOS_ENV: 'development', DATABASE_URL: await ensureRuntimeLogin(url, login, randomBytes(18).toString('hex')), AUTO_SEED: 'off', MIGRATE_ON_START: 'off', ENGINE: 'off', OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: path.join(out, 'objects'),
    DEV_AUTH_SECRET: randomBytes(24).toString('hex'), AI_PROVIDER: 'mock', LOG_LEVEL: 'error', RATE_LIMIT_PER_MIN: '100000', RATE_LIMIT_PER_USER_PER_MIN: '100000', AUTH_RATE_LIMIT_PER_MIN: '10000' };
  const { register } = await import('tsx/esm/api');
  register();
  const core = (f) => import(pathToFileURL(path.join(root, 'services/core-api/src', f)).href),
    { buildDeps } = await core('server.ts'), { createApp } = await core('http/app.ts'), { createChargingService } = await core('services/charging.ts');
  const deps = await buildDeps(env, { now }), app = createApp(deps, createChargingService(deps));
  const { serve } = await import(pathToFileURL(createRequire(path.join(root, 'services/core-api/package.json')).resolve('@hono/node-server')).href);
  const server = await new Promise((ok) => { const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => ok(s)); }), base = `http://127.0.0.1:${server.address().port}`;

  const tokens = new Map(), mail = (who) => `${who}@example.invalid`;
  async function call(who, method, p, body, type, name) {
    if (who && !tokens.has(who)) {
      const r = await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail(who) }) });
      if (!r.ok) throw new Error(`sign-in of ${who}: ${r.status}`);
      tokens.set(who, (await r.json()).token);
    }
    const r = await fetch(`${base}${p}`, { method, headers: { ...(who ? { authorization: `Bearer ${tokens.get(who)}` } : {}), ...(body === undefined ? {} : { 'content-type': type ?? 'application/json' }), ...(name ? { 'x-filename': name } : {}) }, body: body === undefined ? undefined : type ? body : JSON.stringify(body) }),
      text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* a file */ }
    return { status: r.status, json, text, header: (h) => r.headers.get(h) };
  }
  const must = async (who, method, p, body, type, name) => { const r = await call(who, method, p, body, type, name); if (r.status >= 300) throw new Error(`${method} ${p} as ${who}: ${r.status} ${r.text.slice(0, 400)}`); return r.json ?? r.text; },
    get = (who, p) => must(who, 'GET', p), post = (who, p, body = {}) => must(who, 'POST', p, body);

  // ── The people ──
  const P = (f, role) => `sim.${f.key.toLowerCase()}.${role}`, SVC = 'service.manager', TECH = 'field.technician', SUP = 'field.supervisor', ADMIN = 'admin', PDF = '%PDF-1.4\n% SYNTHETIC\n',
    PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const truth = { A: world(A), B: world(B) },
    /** What was delivered so far. */ held = { A: [], B: [] }, reports = { A: {}, B: {} }, delegation = {}, done = { A: 0, B: 0 };
  const day = indexOf;

  /** Every address of a facility, for the check that nobody else opens one. */
  const addresses = (f) => [`/v1/energy/sites/${f.site}`, `/v1/energy/sites/${f.site}/performance?from=${FIRST}&to=2026-12-01`, `/v1/energy/sites/${f.site}/reports`, `/v1/energy/sites/${f.site}/output-check`, `/v1/energy/sites/${f.site}/intervals.csv?from=${FIRST}&to=2026-12-01`, `/v1/energy/sites/${f.site}/lifecycle`, `/v1/energy/sites/${f.site}/report?from=${FIRST}&to=2026-12-01&format=html`,
    ...Object.values(reports[f.key]).flatMap((r) => [`/v1/energy/reports/${r.id}`, `/v1/energy/report-revisions/${r.rv}/document?format=html`]), ...(f.papers ?? []).map((d) => `/v1/documents/${d}/content`), ...(f.visits ?? []).map((v) => `/v1/field/visits/${v}`)];
  /** At this moment, the people of each customer open everything of their own and nothing of the other; people of a third organisation and the platform open neither. */
  const separation = async () => {
    const lists = ['/v1/energy/sites', '/v1/work-orders', '/v1/service-delegations', '/v1/inspections', '/v1/audit-events?limit=200', '/v1/field/visits?scope=team', '/v1/organisation/export'];
    for (const [f, other] of [[A, B], [B, A]]) {
      const own = [];
      for (const p of addresses(f)) { const s = (await call(P(f, 'manager'), 'GET', p)).status; if (s !== 200) own.push(`${p}: ${s}`); }
      if (own.length) apart.leaks.push(`${f.key} cannot open its own ${own.join(', ')}`);
      for (const who of [P(f, 'owner'), P(f, 'manager'), P(f, 'admin')]) {
        for (const p of addresses(other)) { const s = (await call(who, 'GET', p)).status; apart.requests++; if ([403, 404].includes(s)) apart.refused++; else apart.leaks.push(`${step.date} ${who} ${p}: ${s}`); }
        for (const [p, b, type] of [[`/v1/energy/sites/${other.site}/import`, 'timestamp,generation_kwh\n2026-08-20 08:00,1\n', 'text/csv'], ['/v1/work-orders', { energySiteId: other.site, kind: 'corrective', title: 'SYNTHETIC not mine' }], [`/v1/energy/sites/${other.site}/update`, { importTariffMinorPerKwh: 1 }], ...(delegation[other.key] ? [[`/v1/service-delegations/${delegation[other.key]}/revoke`, { reason: 'SYNTHETIC not mine' }]] : [])]) {
          const s = (await call(who, 'POST', p, b, type)).status; apart.requests++; if ([403, 404].includes(s)) apart.refused++; else apart.leaks.push(`${step.date} ${who} POST ${p}: ${s}`);
        }
        for (const p of lists) { const r = await call(who, 'GET', p); if (r.status === 200 && [other.site, other.tenant, other.name, other.org].some((x) => r.text.includes(x))) apart.leaks.push(`${step.date} ${who} ${p} names the other customer`); }
      }
      for (const who of ['facilities', 'operator', ADMIN]) for (const p of addresses(f)) { const s = (await call(who, 'GET', p)).status; apart.requests++; if ([403, 404].includes(s)) apart.refused++; else apart.leaks.push(`${step.date} ${who} ${p}: ${s}`); }
    }
    check('neither customer, nor a third one, nor the platform opens anything of a customer that is not theirs', [], apart.leaks);
  };

  /** A file of the portal for the days [from, to]: 15-minute rows with every meter (A), or hourly ones with empty cells while the export meter was silent (B). */
  const silentExport = (i) => i >= PLOT.exportGoneFrom && i <= PLOT.exportGoneTo;
  const wrongThen = (f, i, k, asOf) => f === A && i === PLOT.correctedDay && (k === 48 || k === 49) && asOf <= PLOT.correctedDay + 1; // delivered as 1.0000 at first
  const row = (f, i, k, asOf) => { const x = truth[f.key][i][k]; return wrongThen(f, i, k, asOf) ? { g: 1, c: x.c, i: round4(x.c - 1), e: 0 } : f === B && silentExport(i) ? { ...x, e: null } : x; };
  const file = (f, from, to, asOf, late = false) => [`Timestamp,Generation (kWh),Consumption (kWh),Grid import (kWh),Grid export (kWh)`, ...Array.from({ length: to - from + 1 }, (_, d) => from + d).flatMap((i) => truth[f.key][i].flatMap((_, k) => {
    if (f === A && !inFile(i, k, late)) return [];
    const x = row(f, i, k, asOf), m = k * f.minutes; return [`${dateOf(i)} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')},${x.g},${x.c},${x.i},${x.e ?? ''}`];
  }))].join('\n') + '\n';
  const deliver = (f, from, to, asOf, late = false) => { for (let i = from; i <= to; i++) held[f.key][i] = Array.from({ length: 96 }, (_, q) => { const per = f.minutes / 15, k = Math.floor(q / per); if (f === A && !inFile(i, q, late)) return null; const x = row(f, i, k, asOf); return { g: x.g / per, c: x.c / per, i: x.i / per, e: x.e == null ? null : x.e / per }; }); };
  const bring = async (f, text) => {
    const q = f.minutes === 60 ? 'interval=60&' : '', who = P(f, 'manager');
    const dry = await timed('Check of a file', () => must(who, 'POST', `/v1/energy/sites/${f.site}/import?${q}dryRun=1`, text, 'text/csv'));
    does(f, 'energy manager', 'file', 'a file of the portal'); does(f, 'energy manager', 'read', 'the check of the file before it is taken');
    return timed('Import of a file', () => must(who, 'POST', `/v1/energy/sites/${f.site}/import?${q}confirm=${dry.validationToken}`, text, 'text/csv'));
  };
  const rowsOf = (from, to, late = false) => { let n = 0; for (let i = from; i <= to; i++) for (let q = 0; q < 96; q++) if (inFile(i, q, late)) n++; return n; };
  /** The file of the week: everything up to yesterday, beginning with the last day of the file before. */
  const week = async (f, today) => {
    const to = day(today) - 1, from = Math.max(0, done[f.key] - 1), overlap = done[f.key] > 0, fixed = f === A && from === PLOT.correctedDay ? 2 : 0, r = await bring(f, file(f, from, to, day(today)));
    const seen = overlap ? (f === A ? rowsOf(from, from) : 96) : 0, all = f === A ? rowsOf(from, to) : 96 * (to - from + 1);
    deliver(f, from, to, day(today)); done[f.key] = to + 1;
    check(`${f.key}: the file to ${dateOf(to)}: what is new is written, the day that is in both files is not counted twice`, [all - seen, seen - fixed, fixed], [r.written, r.unchanged, r.corrected]);
    if (fixed) exception(f, 'Two values that a later file corrects', 'by Tropos: counted as corrected');
    return r;
  };
  /** The output check after a file, against what the raw values say. */
  const look = async (f) => {
    const seen = await timed('Output check', () => get(P(f, 'manager'), `/v1/energy/sites/${f.site}/output-check`)), should = weekShould(f, held[f.key], done[f.key] - 1), said = seen.current?.statements?.find((x) => x.id.startsWith('value:output'))?.text ?? JSON.stringify(seen);
    does(f, 'energy manager', 'read', 'the output check');
    figures.push({ facility: f.key, period: `7 days to ${seen.lastDay ?? dateOf(done[f.key] - 1)}`, id: 'alert', expected: should.status, found: seen.status, difference: should.status === seen.status ? 0 : null, ok: should.status === seen.status });
    check(`${f.key}: the seven days to ${dateOf(done[f.key] - 1)} are ${should.status}${should.ratio == null ? '' : ` (${(100 * should.ratio).toFixed(1)} %)`}`, [should.status, dateOf(done[f.key] - 1)], [seen.status, seen.lastDay]);
    if (should.ratio != null && should.status === 'below') { const m = /([\d.]+) % of the/.exec(said); check(`${f.key}: the sentence has the figure`, true, Boolean(m) && Math.abs(Number(m[1]) - 100 * should.ratio) <= 0.051); }
    return seen;
  };

  /** The indicators of a period, as the issued table states them, against the raw values. A figure that must not be known has to be empty. */
  const compare = (f, from, to, csv, label) => {
    const should = expected(f, held[f.key], day(from), day(to)), found = indicators(csv);
    const bad = [];
    for (const [id, t] of Object.entries(TOLERANCE)) {
      const e = should[id], x = found[id], ok = e == null ? x === null : typeof x === 'number' && Math.abs(x - e) <= t;
      figures.push({ facility: f.key, period: label, id, expected: e, found: x ?? null, difference: e == null || x == null ? null : x - e, ok });
      if (!ok) bad.push(`${id}: expected ${e}, found ${x}`);
    }
    const whole = csv.split(/\r?\n/).filter((l) => /^\d{4}-\d\d-\d\d,.*,yes$/.test(l)).length;
    if (whole !== should.wholeDays) bad.push(`whole days: expected ${should.wholeDays}, found ${whole}`);
    check(`${f.key}, ${label}: ${Object.keys(TOLERANCE).length} figures and the ${should.wholeDays} whole days are as worked out from the raw readings`, [], bad);
    return should;
  };

  const paper = async (who, rv, format = 'html') => call(who, 'GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`), hash = (t) => createHash('sha256').update(t).digest('hex');
  const issue = async (f, rv) => {
    const mgr = P(f, 'manager'), rev = P(f, 'reviewer');
    await post(mgr, `/v1/energy/report-revisions/${rv}/submit`); does(f, 'energy manager', 'enter', 'the report is handed in for approval');
    const read = await paper(rev, rv); does(f, 'second reviewer', 'read', 'the whole report');
    await post(rev, `/v1/energy/report-revisions/${rv}/decision`, { decision: 'approved', reviewedSha256: read.header('x-report-material-sha256') }); does(f, 'second reviewer', 'decide', 'the report is approved', ['energy.report.approved', rev]);
    await post(mgr, `/v1/energy/report-revisions/${rv}/issue`); does(f, 'energy manager', 'decide', 'the report is issued', ['energy.report.issued', mgr]);
  };
  const answer = async (f, rv, status, note) => {
    const own = P(f, 'owner'), d = await paper(own, rv); does(f, 'owner', 'read', 'the report');
    await post(own, `/v1/energy/report-revisions/${rv}/acknowledgements`, { status, format: 'html', artifactSha256: d.header('x-report-artifact-sha256'), ...(note ? { note } : {}) }); does(f, 'owner', 'decide', `the report is ${status}`, [`energy.report.${status}`, own]);
  };
  const keepPaper = async (f, name, rv, who = P(f, 'owner')) => { const d = await paper(who, rv); writeFileSync(path.join(out, 'reports', `${f.key}-${name}.html`), d.text); return d.text; };
  /** The review of a month: prepare, approve, issue, compare. The customer answers separately. */
  const month = async (f, name, from, to, kind = 'performance') => {
    const r = await timed('Report: prepared, approved by a second person, issued', async () => { const d = await post(P(f, 'manager'), `/v1/energy/sites/${f.site}/reports`, { kind, from, to }); does(f, 'energy manager', 'enter', `the ${kind} report of ${name}`); await issue(f, d.revisionId); return d; });
    reports[f.key][name] = { id: r.id, rv: r.revisionId, revisions: 1, answer: 'accepted' };
    await keepPaper(f, name, r.revisionId);
    if (['performance', 'annual'].includes(kind)) compare(f, from, to, (await paper(P(f, 'owner'), r.revisionId, 'csv')).text, name);
    return r.revisionId;
  };

  // ── The phone of the technician ──
  let n = 0;
  const op = (kind, visitId, when, payload, baseVersion) => ({ opId: `op_sim_${String(++n).padStart(6, '0')}`, kind, visitId, payload, ...(baseVersion == null ? {} : { baseVersion }), createdAt: when }),
    local = (date, time) => new Date(Date.parse(`${date}T${time}:00Z`) + OFFSET).toISOString(),
    send = async (operations) => (await timed('Fieldwork from the phone', () => post(TECH, '/v1/field/sync', { protocol: 1, operations }))).results,
    note = (v, when, text, more = {}) => op('observation.create', v, when, { kind: 'defect', severity: 'medium', text, recordedAt: when, ...more }),
    measured = (v, when, value, more = {}) => op('measurement.create', v, when, { parameter: 'dc_string_voltage', value, unit: 'V', provenance: 'manual', observedAt: when, ...more });
  const access = async (f, activities, from, to, answer = 'approve', why) => {
    const d = await post(SVC, '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: f.tenant, energySiteIds: [f.site], activities, effectiveFrom: local(from, '00:00'), expiresAt: local(to, '00:00') });
    does(f, 'service manager', 'enter', 'a request for access to the facility');
    await post(P(f, 'owner'), `/v1/service-delegations/${d.id}/decision`, { decision: answer, ...(why ? { note: why } : {}) });
    does(f, 'owner', 'decide', `access of the service company: ${answer}`, [`field.delegation.${answer === 'approve' ? 'approved' : 'declined'}`, P(f, 'owner')]);
    if (answer === 'approve') delegation[f.key] = d.id;
    return d.id;
  };
  const visitFor = async (f, workOrderId, activity) => {
    const tech = (await get(TECH, '/v1/me')).user.id, v = await post(SVC, '/v1/field/visits', { workOrderId, activity, providerTenantId: 'ten_reap', assigneeUserId: tech, idempotencyKey: randomUUID() });
    does(f, 'service manager', 'enter', 'the visit and who goes');
    await post(TECH, `/v1/field/visits/${v.id}/transition`, { action: 'accept' }); does(f, 'technician', 'decide', 'the visit is accepted', ['field.visit.accept', TECH]);
    (f.visits ??= []).push(v.id);
    return v.id;
  };
  const version = async (v) => (await get(TECH, `/v1/field/visits/${v}`)).visit.version,
    verify = async (f, v, words) => { does(f, 'field supervisor', 'read', 'the record of the visit'); await post(SUP, `/v1/field/visits/${v}/transition`, { action: 'verify', note: words }); does(f, 'field supervisor', 'decide', 'the record is complete', ['field.visit.verify', SUP]); };
  const upload = async (who, ownerType, ownerId, kind, body, type, name) => must(who, 'POST', `/v1/documents/upload?ownerType=${ownerType}&ownerId=${ownerId}&kind=${kind}`, body, type, name);

  let failed = null;
  try {
    // ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
    begin('2026-08-25', 'Onboarding: two organisations, their people, facilities, equipment and tariffs');
    for (const f of [A, B]) await timed('Onboarding of a facility', async () => {
      const org = await post(ADMIN, '/v1/tenants', { id: f.tenant, name: f.org, kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products: ['energy'], adminEmail: mail(P(f, 'admin')) });
      await must(null, 'POST', '/v1/invitations/accept', { token: org.adminInvitation.token, displayName: `SYNTHETIC administrator ${f.key}` });
      await post(ADMIN, '/v1/platform/subscriptions', { tenantId: f.tenant, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 1, asset: 10, user: 10 }, reason: 'SYNTHETIC simulation of two facilities' });
      for (const what of ['the organisation', 'the subscription']) does(f, 'REAP administrator', 'enter', what);
      for (const [who, role, name] of [['manager', 'energy_manager', 'energy manager'], ['reviewer', 'energy_manager', 'second reviewer'], ['owner', 'energy_owner', 'owner'], ['reader', 'om_technician', 'caretaker']]) {
        const i = await post(P(f, 'admin'), '/v1/invitations', { tenantId: f.tenant, email: mail(P(f, who)), role });
        await must(null, 'POST', '/v1/invitations/accept', { token: i.token, displayName: `SYNTHETIC ${name} ${f.key}` }); does(f, 'customer administrator', 'enter', `an invitation (${name})`);
      }
      const mgr = P(f, 'manager');
      await post(mgr, '/v1/energy/sites', { tenantId: f.tenant, portfolio: 'Simulation', id: f.site, name: f.name, segment: f.segment, parish: f.parish, lat: f.lat, lng: f.lng, dcKwp: f.kwp, refYieldPerDay: f.yieldPerDay }); does(f, 'energy manager', 'enter', 'the facility: power, place, expected yield');
      f.ids = [];
      for (const [kind, model, serial, ratedKw] of f.devices) { f.ids.push((await post(mgr, `/v1/energy/sites/${f.site}/devices`, { kind, manufacturer: 'SYNTHETIC', model, serial, ...(ratedKw ? { ratedKw } : {}), installedOn: '2025-03-01', warrantyUntil: '2030-03-01' })).id); does(f, 'energy manager', 'enter', `equipment: ${kind}`); }
      const letter = await upload(mgr, 'energy_site', f.site, 'commissioning_report', PDF, 'application/pdf', 'connection-letter.pdf'); f.papers = [letter.id]; does(f, 'energy manager', 'file', 'the letter of the connection');
      const l = await post(mgr, `/v1/energy/sites/${f.site}/legacy-commissioning`, { inServiceOn: '2025-03-01', statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.', evidenceDocumentId: letter.id }); does(f, 'energy manager', 'enter', 'since when it runs, with the letter that shows it');
      await post(P(f, 'owner'), `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' }); does(f, 'owner', 'decide', 'the date of service is confirmed', ['energy.commissioning.legacy_confirmed', P(f, 'owner')]);
      // A has shown a bill. B states what it believes it pays, has no contract for export, and no bill at hand.
      await post(mgr, `/v1/energy/sites/${f.site}/update`, { importTariffMinorPerKwh: f.importMinor, exportCreditMinorPerKwh: f.exportMinor, tariffsConfirmed: f === A }); does(f, 'energy manager', 'enter', 'the tariff');
      if (f === A) does(f, 'energy manager', 'decide', 'the tariff is the one of the bill', ['energy.site.updated', mgr]);
    });
    for (const f of [A, B]) check(`${f.key}: the facility is in operation, with its equipment`, ['operating', f.devices.length], [(await get(P(f, 'manager'), '/v1/energy/sites')).data.find((x) => x.id === f.site)?.lifecycle, (await get(P(f, 'manager'), `/v1/energy/devices?energySiteId=${f.site}`)).data.length]);
    exception(B, 'The tariff is stated and no bill was seen', 'by a person: left unconfirmed');
    await separation();

    begin('2026-09-01', 'Each customer decides for itself what the service company may do');
    await at('2026-09-01');
    await access(A, ['inspection', 'measurement'], '2026-09-01', '2027-03-01');
    await access(B, ['inspection', 'corrective_maintenance', 'preventive_maintenance'], '2026-09-01', '2027-09-01', 'decline', 'SYNTHETIC: a year and every activity is more than we want. Inspection until the end of October.');
    check('B refused the first request, so nothing is allowed there', 0, (await get(SVC, '/v1/service-delegations')).data.filter((d) => d.customerTenantId === B.tenant && d.state === 'active').length);
    await access(B, ['inspection'], '2026-09-01', '2026-11-01');
    exception(B, 'A request for access that asked for too much', 'by the customer: declined, and a smaller one approved');

    begin('2026-09-07', 'The first files; one of them as a portal may write it');
    await at('2026-09-07');
    const asPortal = file(B, 0, 5, 6).replaceAll(',', ';').replaceAll('.', ',');
    check('B: a file with semicolons and decimal commas is refused, with what to do', [422, true], await call(P(B, 'manager'), 'POST', `/v1/energy/sites/${B.site}/import?interval=60&dryRun=1`, asPortal, 'text/csv').then((r) => [r.status, /semicolons/.test(r.text)]));
    does(B, 'energy manager', 'file', 'a file of the portal, not prepared'); exception(B, 'A file with semicolons and decimal commas', 'by Tropos: refused, nothing stored');
    for (const f of [A, B]) { await week(f, '2026-09-07'); check(`${f.key}: six days are too few to judge the output of seven`, true, (await get(P(f, 'manager'), `/v1/energy/sites/${f.site}/output-check`)).status !== 'below'); }

    begin('2026-09-14', 'Weekly files, and the same file once more');
    await at('2026-09-14');
    for (const f of [A, B]) { await week(f, '2026-09-14'); await look(f); }
    exception(A, 'Two hours missing on 10 September', 'by Tropos: named in the check of the file');
    const twice = await bring(A, file(A, 5, 12, 13));
    check('A: the same file again changes nothing', [0, 0, rowsOf(5, 12)], [twice.written, twice.corrected, twice.unchanged]); exception(A, 'The same file imported twice', 'by Tropos: nothing written');

    begin('2026-09-21', 'Fourteen days of A against an independent meter; weekly files');
    await at('2026-09-21');
    for (const f of [A, B]) { await week(f, '2026-09-21'); await look(f); }
    const reference = ['local_date,kwh', ...Array.from({ length: 14 }, (_, i) => `${dateOf(i)},${(truth.A[i].reduce((a, x) => a + x.g, 0) * (1 + 0.008 * Math.sin(i * 2.3))).toFixed(2)}`)].join('\n') + '\n',
      input = { tropos: parseCsv(await must(P(A, 'manager'), 'GET', `/v1/energy/sites/${A.site}/intervals.csv?from=${FIRST}&to=${dateOf(14)}`)), reference: parseCsv(reference), zone: 'America/Grenada', from: FIRST }, open = await timed('Comparison with a reference meter', async () => reconcile(input));
    check('thirteen days agree within 2 %; the day with the missing hours is open', [13, 1], [open.within, open.open]);
    const explained = reconcile({ ...input, explanations: [{ local_date: dateOf(PLOT.lateDay), explanation: 'SYNTHETIC: two hours are missing in the file', reviewer: 'engineer A' }] });
    check('with the explanation of a person it is met', [true, 0], [explained.met, explained.open]);
    does(A, 'energy manager', 'file', 'the export of Tropos'); does(A, 'customer', 'file', 'the daily values of the meter'); does(A, 'engineer', 'enter', 'the comparison'); does(A, 'engineer', 'decide', 'why 10 September does not agree', 'the record of the comparison');
    writeFileSync(path.join(out, 'comparison-A.csv'), comparisonRecord(explained, { site: A.site, name: A.name, source: 'SYNTHETIC meter', zone: 'America/Grenada' }));
    step.note = sentence(explained);

    begin('2026-09-28', 'Weekly files');
    await at('2026-09-28');
    for (const f of [A, B]) { await week(f, '2026-09-28'); await look(f); }
    exception(A, 'Three hours missing in the night of 24 September', 'by Tropos: named in the check of the file; never delivered');

    begin('2026-10-02', 'The review of September: the customer of A disputes the report');
    await at('2026-10-02');
    for (const f of [A, B]) { await week(f, '2026-10-01'); await month(f, 'September', '2026-09-01', '2026-10-01'); }
    await answer(A, reports.A.September.rv, 'disputed', 'SYNTHETIC: on 10 September two hours are missing. Our meter has them.'); reports.A.September.answer = 'disputed';
    await answer(B, reports.B.September.rv, 'accepted');
    const first = await Promise.all(['html', 'csv'].map((x) => paper(P(A, 'owner'), reports.A.September.rv, x).then((r) => hash(r.text)))), september = expected(A, held.A, 0, 30);
    check('A: the comparison with the raw values can fail: with the two hours the generation would be another', true, expected(A, truth.A.map((d) => d.map((x) => x)), 0, 30).generation - september.generation > 50);
    const restricted = await keepPaper(A, 'September-without-amounts', reports.A.September.rv, P(A, 'reader'));
    check('the caretaker reads the same report without amounts of money', [], restricted.match(/EC\$|XCD|\$\d/g) ?? []);
    check('B: its report says that nobody confirmed the tariff', true, /placeholder|not (?:been )?confirmed/i.test(await keepPaper(B, 'September', reports.B.September.rv)));
    exception(A, 'The customer disputes the report of September', 'by the customer');
    await separation();

    begin('2026-10-06', 'The two hours arrive late: a second revision, and the first one stays');
    await at('2026-10-05'); for (const f of [A, B]) { await week(f, '2026-10-05'); await look(f); }
    await at('2026-10-06');
    const late = await bring(A, file(A, PLOT.lateDay, PLOT.lateDay, 0, true)); deliver(A, PLOT.lateDay, PLOT.lateDay, 0, true);
    check('A: eight quarter hours are added, the others are unchanged', [8, 88], [late.written, late.unchanged]); exception(A, 'Readings that arrive after the report', 'by Tropos: whoever prepares reports is told');
    check('A: the people who prepare reports are told, the customer is not', [true, null], [Boolean((await get(P(A, 'manager'), `/v1/energy/sites/${A.site}/reports`)).data[0].readingsChangedAt), (await get(P(A, 'owner'), `/v1/energy/sites/${A.site}/reports`)).data[0].readingsChangedAt]);
    const second = await timed('Correction of an issued report', async () => { const r = await post(P(A, 'manager'), `/v1/energy/reports/${reports.A.September.id}/revisions`, { reason: 'SYNTHETIC: the two missing hours of 10 September arrived after the issue.', customerNotice: 'SYNTHETIC: you told us that two hours of 10 September were missing. They are in this revision.' }); does(A, 'energy manager', 'enter', 'the reason of the correction, and a word to the customer'); await issue(A, r.id); return r.id; });
    check('A: the first revision is the same to the last character', first, await Promise.all(['html', 'csv'].map((x) => paper(P(A, 'owner'), reports.A.September.rv, x).then((r) => hash(r.text)))));
    reports.A.September = { ...reports.A.September, first: reports.A.September.rv, rv: second, revisions: 2, answer: 'accepted' };
    await keepPaper(A, 'September-corrected', second); compare(A, '2026-09-01', '2026-10-01', (await paper(P(A, 'owner'), second, 'csv')).text, 'September, corrected'); await answer(A, second, 'accepted');

    begin('2026-10-12', 'A gives too little: the finding, and a check on site');
    await at('2026-10-12');
    for (const f of [A, B]) await week(f, '2026-10-12');
    const low = await look(A); await look(B); check('A: the finding can be ordered from', ['below', true], [low.status, low.canOrder]); exception(A, 'Output below the mark', 'by Tropos: on the first Monday after the fault began');
    exception(B, 'The export meter is silent from 8 October', 'by Tropos: named in the check of the file, savings withheld');
    const order = await post(P(A, 'manager'), '/v1/work-orders', { energySiteId: A.site, kind: 'corrective', title: 'SYNTHETIC: low output, look at it on site', outputFinding: { lastDay: low.lastDay, shareWith: 'ten_reap' } });
    does(A, 'energy manager', 'decide', 'a check on site, and that the service company may see the finding', ['workorder.created', P(A, 'manager')]);
    check('A: only an inspection was allowed, so a repair cannot be sent', 404, (await call(SVC, 'POST', '/v1/field/visits', { workOrderId: order.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap' })).status);
    const v1 = await visitFor(A, order.id, 'inspection'), pack = await get(TECH, `/v1/field/work-packages/${v1}`);
    check('the technician reads why, and no amount of money', [true, []], [/% of the [\d,]+ kWh expected/.test(JSON.stringify(pack.brief)), JSON.stringify({ ...pack, notIncluded: undefined }).match(/EC\$|XCD|tariff|saving/gi) ?? []]);

    begin('2026-10-14', 'The inspection of A, without a connection; the supervisor sends the record back once');
    await at('2026-10-14', '17:30'); does(A, 'technician', 'visit', 'the inspection of A');
    const o1 = [op('visit.transition', v1, local('2026-10-14', '09:05'), { action: 'start' }, pack.visit.version), note(v1, local('2026-10-14', '09:40'), 'SYNTHETIC: no current on strings 3 and 4 of inverter 2; one connector is discoloured.', { severity: 'high', deviceId: A.ids[1] }), measured(v1, local('2026-10-14', '10:10'), 12.4, { deviceId: A.ids[1] })];
    for (const x of ['the visit has begun', 'a defect', 'a measurement']) does(A, 'technician', 'enter', x);
    check('three records of the morning arrive in the evening', ['applied', 'applied', 'applied'], (await send(o1)).map((x) => x.result));
    check('sent again after the answer was lost, they are answered as known', ['duplicate', 'duplicate', 'duplicate'], (await send(o1)).map((x) => x.result)); exception(A, 'The phone sends the same records twice', 'by Tropos: stored once');
    const photo = await upload(TECH, 'service_visit', v1, 'photo', PHOTO, 'image/png', 'connector.png');
    check('a photograph is attached to the record', ['applied', 'applied'], (await send([note(v1, local('2026-10-14', '10:20'), 'SYNTHETIC: photograph of the connector.', { documentId: photo.id }), op('visit.transition', v1, local('2026-10-14', '11:00'), { action: 'submit' }, (await version(v1)))])).map((x) => x.result));
    does(A, 'technician', 'file', 'a photograph'); does(A, 'technician', 'enter', 'the record is handed in');
    does(A, 'field supervisor', 'read', 'the record of the visit');
    await post(SUP, `/v1/field/visits/${v1}/transition`, { action: 'request_changes', note: 'SYNTHETIC: what was the voltage of a string that works? Without it the reading says little.' }); does(A, 'field supervisor', 'decide', 'the record goes back', ['field.visit.request_changes', SUP]); exception(A, 'A record without the measurement to compare with', 'by the supervisor');
    check('the technician completes it', ['applied', 'applied', 'applied'], (await send([op('visit.transition', v1, local('2026-10-14', '17:35'), { action: 'start' }, await version(v1)), measured(v1, local('2026-10-14', '10:15'), 641.8, { deviceId: A.ids[1], method: 'string 1, for comparison' }), op('visit.transition', v1, local('2026-10-14', '17:40'), { action: 'submit' }, (await version(v1)) + 1)])).map((x) => x.result));
    for (const x of ['a measurement', 'the record is handed in again']) does(A, 'technician', 'enter', x);
    await verify(A, v1, 'SYNTHETIC: complete.');
    const insp = await post(P(A, 'manager'), '/v1/inspections', { energySiteId: A.site, kind: 'performance_diagnostic', title: 'SYNTHETIC inspection after low output', performedOn: '2026-10-14', summary: 'SYNTHETIC' }), finding = await post(P(A, 'manager'), `/v1/inspections/${insp.id}/findings`, { deviceId: A.ids[1], equipmentRef: 'Inverter 2, strings 3 and 4', defectClass: 'string_offline', severity: 'major', observation: 'SYNTHETIC: strings 3 and 4 deliver no current; a connector is discoloured.', recommendation: 'Exchange the connectors and measure all strings again.' });
    await post(P(A, 'manager'), `/v1/inspections/${insp.id}/submit`); does(A, 'energy manager', 'enter', 'the inspection and its finding'); A.inspection = { id: insp.id, finding: finding.id };

    begin('2026-10-19', 'The customer of A reads the evidence and allows the repair');
    await at('2026-10-19');
    for (const f of [A, B]) { await week(f, '2026-10-19'); await look(f); }
    const evidence = await get(P(A, 'owner'), `/v1/field/visits/${v1}`); does(A, 'owner', 'read', 'what was found on site');
    check('A: the customer reads the four things that were recorded', [2, 2], [evidence.observations.length, evidence.measurements.length]);
    await access(A, ['inspection', 'measurement', 'corrective_maintenance'], '2026-10-19', '2027-03-01'); const repairAccess = delegation.A;
    const v2 = await visitFor(A, order.id, 'corrective_maintenance');
    await separation();

    begin('2026-10-20', 'The export meter of B: an inspection, which is all that B allowed');
    await at('2026-10-20', '16:00');
    const orderB = await post(P(B, 'manager'), '/v1/work-orders', { energySiteId: B.site, kind: 'inspection', title: 'SYNTHETIC: the export meter gives no values' }); does(B, 'energy manager', 'decide', 'a check on site', ['workorder.created', P(B, 'manager')]);
    const vb = await visitFor(B, orderB.id, 'inspection'); does(B, 'technician', 'visit', 'the inspection of B');
    const vv = await version(vb);
    check('the record of B arrives', ['applied', 'applied', 'applied'], (await send([op('visit.transition', vb, local('2026-10-20', '10:00'), { action: 'start' }, vv), note(vb, local('2026-10-20', '10:30'), 'SYNTHETIC: the signal wire of the export meter is loose. Not touched: the visit allows an inspection only.', { deviceId: B.ids[1] }), op('visit.transition', vb, local('2026-10-20', '11:00'), { action: 'submit' }, vv + 1)])).map((x) => x.result));
    for (const x of ['the visit has begun', 'a defect', 'the record is handed in']) does(B, 'technician', 'enter', x);
    await verify(B, vb, 'SYNTHETIC: complete.');
    check('B: a repair by the service company is refused, because B did not allow one', 404, (await call(SVC, 'POST', '/v1/field/visits', { workOrderId: orderB.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap' })).status);

    begin('2026-10-22', 'The repair of A; the order is closed, and nothing is called recovered');
    await at('2026-10-22', '17:00'); does(A, 'technician', 'visit', 'the repair of A');
    const v2v = await version(v2);
    check('the record of the repair arrives', ['applied', 'applied', 'applied', 'applied'], (await send([op('visit.transition', v2, local('2026-10-22', '09:00'), { action: 'start' }, v2v), note(v2, local('2026-10-22', '11:30'), 'SYNTHETIC: connectors of strings 3 and 4 exchanged.', { kind: 'note', severity: undefined, deviceId: A.ids[1] }), measured(v2, local('2026-10-22', '11:45'), 639.5, { deviceId: A.ids[1], method: 'string 3, after the repair' }), op('visit.transition', v2, local('2026-10-22', '12:00'), { action: 'submit' }, v2v + 1)])).map((x) => x.result));
    for (const x of ['the visit has begun', 'what was done', 'a measurement', 'the record is handed in']) does(A, 'technician', 'enter', x);
    await verify(A, v2, 'SYNTHETIC: complete.');
    await post(P(A, 'manager'), `/v1/work-orders/${order.id}/state`, { state: 'done', findings: 'SYNTHETIC: two strings of inverter 2 gave no current. Connectors exchanged, strings measured again.' }); does(A, 'energy manager', 'decide', 'the order is closed with what was done', ['workorder.done', P(A, 'manager')]);
    await post(P(A, 'owner'), `/v1/work-orders/${order.id}/customer-acknowledgement`, { status: 'accepted' }); does(A, 'owner', 'decide', 'the work is confirmed', ['workorder.customer_accepted', P(A, 'owner')]);
    const proof = await upload(P(A, 'manager'), 'finding', A.inspection.finding, 'photo', PHOTO, 'image/png', 'after.png'); await post(P(A, 'manager'), `/v1/findings/${A.inspection.finding}/resolve`, { evidenceDocumentId: proof.id, note: 'SYNTHETIC: exchanged and measured.' }); does(A, 'energy manager', 'decide', 'the finding is resolved, with its evidence', ['inspection.finding.resolved', P(A, 'manager')]);
    const job = async () => (await get(P(A, 'manager'), `/v1/energy/sites/${A.site}/output-check`)).jobs.find((j) => j.workOrderId === order.id);
    check('A: completed is not recovered', ['completed', 'unknown'], await job().then((j) => [j.work.state, j.recovery.state]));

    begin('2026-10-26', 'Weekly files; B repairs its meter with its own electrician and closes the order');
    await at('2026-10-26');
    for (const f of [A, B]) { await week(f, '2026-10-26'); await look(f); }
    check('A: after three days the recovery is still not known', ['unknown', 'days_missing'], await job().then((j) => [j.recovery.state, j.recovery.reason]));
    await post(P(B, 'manager'), `/v1/work-orders/${orderB.id}/state`, { state: 'done', findings: 'SYNTHETIC: the wire was connected by the electrician of the customer.' }); does(B, 'energy manager', 'decide', 'the order is closed with what was done', ['workorder.done', P(B, 'manager')]);

    begin('2026-11-02', 'Seven days after the repair: the output of A is back. The access to B has run out by itself');
    await at('2026-11-02');
    for (const f of [A, B]) { await week(f, '2026-11-02'); await look(f); }
    check('A: the output has recovered', ['restored', null], await job().then((j) => [j.recovery.state, j.recovery.reason])); does(A, 'energy manager', 'read', 'whether the output recovered');
    const orderB2 = await post(P(B, 'manager'), '/v1/work-orders', { energySiteId: B.site, kind: 'inspection', title: 'SYNTHETIC: yearly inspection' });
    check('B: the period of the access is over, so no visit can be sent', [404, 'expired'], [(await call(SVC, 'POST', '/v1/field/visits', { workOrderId: orderB2.id, activity: 'inspection', providerTenantId: 'ten_reap' })).status, (await get(SVC, '/v1/service-delegations')).data.find((d) => d.id === delegation.B).state]);
    check('and the technician no longer reads what was recorded there', false, (await get(TECH, `/v1/field/visits/${vb}`)).recordsVisible);
    await post(P(B, 'manager'), `/v1/work-orders/${orderB2.id}/state`, { state: 'cancelled' }); does(B, 'energy manager', 'decide', 'the yearly inspection waits for a new access', ['workorder.cancelled', P(B, 'manager')]); exception(B, 'The access ran out before the yearly inspection', 'by Tropos: the visit is refused');
    await post(P(B, 'manager'), `/v1/energy/sites/${B.site}/update`, { importTariffMinorPerKwh: B.importMinor, exportCreditMinorPerKwh: B.exportMinor, tariffsConfirmed: true }); does(B, 'energy manager', 'decide', 'the tariff is the one of the bill, which B has found', ['energy.site.updated', P(B, 'manager')]);
    for (const f of [A, B]) { await month(f, 'October', '2026-10-01', '2026-11-01'); await answer(f, reports[f.key].October.rv, 'accepted'); }
    const october = await keepPaper(B, 'October', reports.B.October.rv);
    check('B: the savings of October are not known, and the report says why', true, /Estimated savings from solar energy<\/td><td class="n">—<\/td>[^]*?export/i.test(october));
    await separation();

    begin('2026-11-09', 'B stood still for three hours: below the mark, and explained by the customer');
    await at('2026-11-09');
    for (const f of [A, B]) { await week(f, '2026-11-09'); await look(f); }
    exception(B, 'The inverter stood still for three hours on 3 November', 'by Tropos: the week is below the mark'); does(B, 'owner', 'read', 'the question why nothing was generated at noon');
    does(B, 'energy manager', 'decide', 'no visit: the customer had switched the system off for work on the distribution board', null);

    begin('2026-11-16', 'A week of cloud: both facilities are below the mark, and nobody is sent');
    await at('2026-11-16');
    for (const f of [A, B]) { await week(f, '2026-11-16'); await look(f); }
    for (const f of [A, B]) { exception(f, 'Output below the mark in a week of cloud', 'by Tropos, which does not know the weather'); does(f, 'energy manager', 'decide', 'no visit: the other facility was low in the same week, so it is the weather', null); }
    check('A: one good week and one bad week after the repair: Tropos says that it is not so any more, and not that the repair failed', 'changed', await job().then((j) => j.recovery.state));

    begin('2026-11-23', 'A day without any reading: the week of A cannot be judged. A last inspection is ordered');
    await at('2026-11-23');
    for (const f of [A, B]) { await week(f, '2026-11-23'); await look(f); }
    exception(A, 'A whole day without readings, 18 November', 'by Tropos: the week is called unknown, and not low');
    const order3 = await post(P(A, 'manager'), '/v1/work-orders', { energySiteId: A.site, kind: 'inspection', title: 'SYNTHETIC: look at the exchanged connectors again' }); does(A, 'energy manager', 'decide', 'a second look at the connectors', ['workorder.created', P(A, 'manager')]);
    const v3 = await visitFor(A, order3.id, 'inspection'), v3v = await version(v3);

    begin('2026-11-26', 'A takes the access of the service company back while the technician is without a connection');
    await at('2026-11-26');
    for (const d of (await get(P(A, 'owner'), '/v1/service-delegations')).data.filter((x) => x.state === 'active')) { await post(P(A, 'owner'), `/v1/service-delegations/${d.id}/revoke`, { reason: 'SYNTHETIC: the pilot ends, and with it the access.' }); does(A, 'owner', 'decide', 'the access is taken back', ['field.delegation.revoked', P(A, 'owner')]); }
    check('the repair access was one of the two', true, (await get(P(A, 'owner'), '/v1/service-delegations')).data.find((d) => d.id === repairAccess).state === 'revoked');
    check('the technician cannot load the visit any more, nor read the records of the earlier ones', [true, false], [(await call(TECH, 'GET', `/v1/field/work-packages/${v3}`)).status >= 400, (await get(TECH, `/v1/field/visits/${v1}`)).recordsVisible]);
    const lateOps = [op('visit.transition', v3, local('2026-11-26', '09:00'), { action: 'start' }, v3v), note(v3, local('2026-11-26', '09:20'), 'SYNTHETIC: connectors look as after the repair.')];
    does(A, 'technician', 'enter', 'a record, without knowing that the access has ended');
    check('what the phone still held is kept apart, and nothing of it is stored with the visit', [['quarantined', 'quarantined'], 0], [(await send(lateOps)).map((x) => x.result), (await sql(url, 'SELECT count(*)::int AS n FROM field_observations WHERE visit_id=$1', [v3]))[0].n]); exception(A, 'Fieldwork that arrives after the access has ended', 'by Tropos: kept apart for the supervisor');
    does(A, 'field supervisor', 'read', 'the records that need a decision');
    for (const x of lateOps) { await post(SUP, `/v1/field/sync/exceptions/${x.opId}/resolve`, { resolution: 'discarded', note: 'SYNTHETIC: the customer has ended the access.' }); does(A, 'field supervisor', 'decide', 'what becomes of a late record', ['field.sync.resolved', SUP]); }
    await post(P(A, 'manager'), `/v1/field/visits/${v3}/transition`, { action: 'cancel', note: 'SYNTHETIC: the access has ended.' }); does(A, 'energy manager', 'decide', 'the visit is called off', ['field.visit.cancel', P(A, 'manager')]);
    await post(P(A, 'manager'), `/v1/work-orders/${order3.id}/state`, { state: 'cancelled' }); does(A, 'energy manager', 'decide', 'the order is called off', ['workorder.cancelled', P(A, 'manager')]);
    await separation();

    begin('2026-12-02', 'The last files, the review of November, and the review of the whole period');
    await at('2026-11-30'); for (const f of [A, B]) { await week(f, '2026-11-30'); await look(f); }
    await at('2026-12-02');
    for (const f of [A, B]) {
      await week(f, '2026-12-01'); await look(f);
      await month(f, 'November', '2026-11-01', '2026-12-01'); await answer(f, reports[f.key].November.rv, 'accepted');
      await month(f, 'Period', FIRST, '2026-12-01', 'annual'); await answer(f, reports[f.key].Period.rv, 'accepted');
      await month(f, 'Maintenance', FIRST, '2026-12-01', 'maintenance'); await answer(f, reports[f.key].Maintenance.rv, 'accepted');
    }
    await month(A, 'Inspection', '2026-10-01', '2026-11-01', 'inspection'); await answer(A, reports.A.Inspection.rv, 'accepted');
    for (const f of [A, B]) writeFileSync(path.join(out, 'reports', `${f.key}-preview.html`), (await must(P(f, 'manager'), 'GET', `/v1/energy/sites/${f.site}/report?from=2026-11-01&to=2026-12-01&format=html`)));
    check('A: at the end the output is where it was after the repair', 'restored', await job().then((j) => j.recovery.state));
    check('A: the first revision of September is still the same to the last character', first, await Promise.all(['html', 'csv'].map((x) => paper(P(A, 'owner'), reports.A.September.first, x).then((r) => hash(r.text)))));
    const texts = await Promise.all([A, B].map(async (f) => (await Promise.all(Object.values(reports[f.key]).map((r) => paper(P(f, 'manager'), r.rv).then((d) => d.text)))).join('')));
    check('no report of one customer names the other', [false, false], [texts[0].includes('Nutmeg Ridge'), texts[1].includes('Soursop Cove')]);
    await separation();

    begin('2026-12-09', 'The review at the end: every decision against the audit log');
    await at('2026-12-09');
    const wanted = {}, log = Object.fromEntries((await sql(url, `SELECT a.action || ' by ' || split_part(u.email, '@', 1) AS k, count(DISTINCT (a.target_id, a.correlation_id))::int AS n FROM audit_events a JOIN users u ON u.id = a.actor_user_id GROUP BY 1`)).map((x) => [x.k, x.n]));
    for (const e of effort) if (Array.isArray(e.proof)) { const k = e.proof.join(' by '); wanted[k] = (wanted[k] ?? 0) + 1; }
    // The same action also records what is not counted here, for example a tariff that was entered and not confirmed: it may stand there more often.
    check('every decision that carries a name stands in the log', [], Object.entries(wanted).filter(([k, x]) => (log[k] ?? 0) < x).map(([k, x]) => `${k}: ${x} counted, ${log[k] ?? 0} in the log`));
    check('three decisions stand nowhere: that nobody was sent after a finding, once for A and twice for B', 3, effort.filter((e) => e.kind === 'decide' && !e.proof).length);
    check('no entry of one customer is in the log of the other', 0, (await sql(url, `SELECT count(*)::int AS n FROM audit_events WHERE (tenant_id=$1 AND (target_id=$2 OR detail::text LIKE '%'||$2||'%')) OR (tenant_id=$3 AND (target_id=$4 OR detail::text LIKE '%'||$4||'%'))`, [A.tenant, B.site, B.tenant, A.site]))[0].n);
  } catch (e) {
    failed = e; wrong++;
    step?.checks.push({ what: 'the simulation could not go on', expected: '—', actual: String(e?.message ?? e).slice(0, 500), ok: false });
    console.error(`  ✗ stopped: ${e?.stack ?? e}`);
  } finally {
    await new Promise((ok) => { server.close(ok); server.closeAllConnections?.(); });
    await deps.db.close();
    if (!keep) {
      await sql(url, `ALTER DATABASE "${db}" RESET search_path`);
      await sql(url, 'DROP SCHEMA sim_clock CASCADE'); await sql(url, 'DROP SCHEMA public CASCADE; CREATE SCHEMA public');
      const left = await tablesIn(url); if (left) { wrong++; console.error(`${left} tables are left in ${db}`); }
    }
    await sql(url, `DROP ROLE IF EXISTS ${login}`).catch((e) => console.error(`the login ${login} could not be removed: ${e.message}`));
  }

  // ── The record ──
  const checks = steps.flatMap((s) => s.checks), of = (f) => ({ ...expected(f, held[f.key], 0, DAYS) }), issued = (f) => Object.values(reports[f.key]).reduce((a, r) => a + r.revisions, 0),
    kinds = ['enter', 'file', 'read', 'decide', 'visit'], count = (g) => effort.filter(g).length, minutes = (list) => [0, 1].map((k) => list.reduce((a, e) => a + MINUTES[e.kind][k], 0) / 60),
    numeric = figures.filter((x) => x.id !== 'alert');
  const outcome = Object.fromEntries((failed ? [] : [A, B]).map((f) => [f.key, { ...of(f), daysWhole: of(f).wholeDays, exceptions: exceptions.filter((x) => x.facility === f.key).length, decisions: count((e) => e.facility === f.key && e.kind === 'decide'), visits: count((e) => e.facility === f.key && e.kind === 'visit'), reportsIssued: issued(f), estimatedHours: minutes(effort.filter((e) => e.facility === f.key)) }]));
  const record = { synthetic: true, at: new Date().toISOString(), node: process.version, checks: { passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length }, outcome, separation: { requests: apart.requests, refused: apart.refused, leaks: apart.leaks }, figures, exceptions, measuredSeconds: Object.fromEntries(Object.entries(machine).map(([k, m]) => [k, { runs: m.runs, mean: m.ms / m.runs / 1000, longest: m.longest / 1000 }])), estimate: { warning: 'Minutes of people are an assumption of the script. Nobody was timed.', minutesPerAction: MINUTES }, effort, steps };
  writeFileSync(path.join(out, 'record.json'), JSON.stringify(record, null, 1));
  const table = (head, rows) => `| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`, x1 = (v, d = 1) => (v == null ? 'not known' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
  writeFileSync(path.join(out, 'record.md'), [`# Two facilities, three months: simulated\n\nSYNTHETIC. No customer, facility or meter took part. ${record.checks.passed} checks as expected, ${record.checks.failed} not. ${apart.refused} of ${apart.requests} requests across the border of an organisation refused.\n`,
    '## Outcome\n', failed ? 'The simulation stopped.\n' : table(['', 'A', 'B'], [['Readings received', ...['A', 'B'].map((k) => `${x1(outcome[k].data_completeness, 2)} %`)], ['Whole days, of 91', outcome.A.daysWhole, outcome.B.daysWhole], ['Generation, kWh', ...['A', 'B'].map((k) => x1(outcome[k].generation))], ['Expected, kWh', ...['A', 'B'].map((k) => x1(outcome[k].expected_generation))], ['Exceptions', outcome.A.exceptions, outcome.B.exceptions], ['Decisions of people', outcome.A.decisions, outcome.B.decisions], ['Visits', outcome.A.visits, outcome.B.visits], ['Reports issued, with corrections', outcome.A.reportsIssued, outcome.B.reportsIssued]]),
    `## Figures against the raw readings\n\n${numeric.filter((x) => x.ok).length} of ${numeric.length} figures and ${figures.filter((x) => x.id === 'alert' && x.ok).length} of ${figures.filter((x) => x.id === 'alert').length} weekly alerts agree.\n`, table(['Facility', 'Period', 'Figure', 'Worked out', 'Reported', 'Difference'], numeric.map((x) => [x.facility, x.period, x.id, x1(x.expected, 3), x1(x.found, 3), x.difference == null ? '—' : x1(x.difference, 3)])),
    '## Exceptions\n', table(['Facility', 'Date', 'What', 'Noticed'], exceptions.map((x) => [x.facility, x.date, x.what, x.found])),
    '## Measured: seconds of the machine\n', table(['Process', 'Runs', 'Mean', 'Longest'], Object.entries(record.measuredSeconds).map(([k, m]) => [k, m.runs, m.mean.toFixed(3), m.longest.toFixed(3)])),
    `## Counted: what people do\n`, table(['Role', 'Enters', 'Files', 'Reads', 'Decides', 'Visits'], [...new Set(effort.map((e) => e.role))].map((r) => [r, ...kinds.map((k) => count((e) => e.role === r && e.kind === k))]).concat([['**all**', ...kinds.map((k) => count((e) => e.kind === k))]])),
    `## ESTIMATED, not measured: hours of people\n\nMinutes for one action, assumed: ${kinds.map((k) => `${k} ${MINUTES[k].join('–')}`).join(', ')}. Nobody was timed.\n`, failed ? '' : table(['', 'A', 'B'], [['Hours in three months', ...['A', 'B'].map((k) => outcome[k].estimatedHours.map((h) => Math.round(h)).join('–'))]])].join('\n'));
  console.log(`\n${record.checks.passed} checks as expected, ${record.checks.failed} not. The record: ${out}${keep ? `\nThe database ${db} is kept.` : `\nThe database ${db} is empty again.`}`);
  process.exit(wrong ? 1 : 0);
}

if (startedDirectly(import.meta.url)) await simulate(process.argv.slice(2));
