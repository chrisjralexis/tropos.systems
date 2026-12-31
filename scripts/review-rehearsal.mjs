#!/usr/bin/env node
// Stage 4 (docs/121): a fourteen-day solar review rehearsed from the first file to the corrected report and the follow-up on site, on a REAL running system:
// PostgreSQL, an API and a worker as separate programs, files on disk. In the middle the system is lost and brought back from its backup.
//
//   node scripts/review-rehearsal.mjs <owner url of an EMPTY local database> <owner url of a second EMPTY local database> [--out <new folder>]
//
// Everything is synthetic. It never touches a database that holds anything, refuses every host but this computer, and takes free ports. Expected values are
// worked out here from the invented weather, not read from Tropos. It counts what people have to do; how long a person needs for it, it cannot know.
// Ends with 1 when something was not as expected, and writes record.json and record.md either way.
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { ensureRuntimeLogin } from './db-runtime-login.mjs';
import { parseCsv, reconcile, record as comparisonRecord, sentence } from './pilot-reconcile.mjs';
import { ownGroup, startedDirectly, stopTree, tsxCommand } from './platform.mjs';

const pg = createRequire(import.meta.url)('pg');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const sql = async (url, text, params) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
};
/** Tables, views, sequences: counted in the catalogue, so that one which this login may not read counts as well. */
export const tablesIn = async (url) =>
  (
    await sql(
      url,
      `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p','v','m','S','f') AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'`,
    )
  )[0].n;

/** Why the rehearsal may not run here, or null. It invents people and data, so it only takes two databases of this computer that hold nothing, and a folder that holds nothing. */
export async function refusal(first, second, out, tables = tablesIn) {
  if (!first || !second) return 'usage: review-rehearsal.mjs <empty database> <second empty database> [--out <new folder>]';
  let urls;
  try {
    urls = [new URL(first), new URL(second)];
  } catch {
    return 'both databases are given as postgres:// addresses';
  }
  // A parameter such as ?host=, ?hostaddr= or ?dbname= would lead the tools of PostgreSQL somewhere else than the address says.
  if (urls.some((u) => !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) || u.search))
    return 'only databases on this computer, given without parameters: this rehearsal invents people and data';
  if (urls[0].pathname === urls[1].pathname && (urls[0].port || '5432') === (urls[1].port || '5432'))
    return 'the two databases must be different: the second one receives the backup of the first';
  if (out && existsSync(out) && readdirSync(out).length) return `${out} is not empty: choose a new folder`;
  for (const [i, url] of [first, second].entries()) if (await tables(url)) return `the database ${urls[i].pathname.slice(1)} is not empty: nothing was touched`;
  return null;
}

/** The generation that a report in CSV form states, or null when it states none. */
export function generationIn(csv) {
  const line = csv.split('\n').find((x) => /^"?generation/i.test(x)),
    m = line ? /([\d,]+\.\d+|\d[\d,]*)/.exec(line.replace(/^[^,]*,/, '')) : null;
  return m ? Number(m[1].replace(/,/g, '')) : null;
}

async function rehearse(args) {
  const oi = args.indexOf('--out'),
    asked_ = oi >= 0 && args[oi + 1] ? path.resolve(args[oi + 1]) : null;
  const [first, second] = args.filter((_, i) => oi < 0 || (i !== oi && i !== oi + 1));
  const no = await refusal(first, second, asked_);
  if (no) {
    console.error(no);
    process.exit(2);
  }
  const out = asked_ ?? mkdtempSync(path.join(os.tmpdir(), 'tropos-review-'));
  mkdirSync(out, { recursive: true });
  // The programs get these variables and no others: with an address for alarms or for "backup succeeded" in the environment of whoever runs this, an invented
  // backup would be reported as a real one.
  const plain = Object.fromEntries(['PATH', 'HOME', 'USER', 'LANG', 'LC_ALL', 'TMPDIR', 'SYSTEMROOT'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));

  // ── What is recorded ──
  const steps = [],
    effort = [],
    times = {};
  let step = null,
    wrong = 0;
  const begin = (title) => {
    step = { n: steps.length + 1, title, checks: [], seconds: 0, from: Date.now() };
    steps.push(step);
    console.log(`\n${step.n} · ${title}`);
  };
  const end = () => {
    step.seconds = Math.round((Date.now() - step.from) / 100) / 10;
    delete step.from;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const check = (what, expected, actual, ok = same(expected, actual)) => {
    step.checks.push({
      what,
      expected: String(typeof expected === 'object' ? JSON.stringify(expected) : expected),
      actual: String(typeof actual === 'object' ? JSON.stringify(actual) : actual).slice(0, 400),
      ok,
    });
    if (!ok) wrong++;
    console.log(`  ${ok ? '✓' : '✗'} ${what}${ok ? '' : `\n      expected ${JSON.stringify(expected)}\n      found    ${JSON.stringify(actual)?.slice(0, 400)}`}`);
    return ok;
  };
  const near = (what, expected, actual, tolerance) =>
    check(
      what,
      `${expected.toFixed(1)} ± ${tolerance}`,
      typeof actual === 'number' ? actual.toFixed(3) : actual,
      typeof actual === 'number' && Math.abs(actual - expected) <= tolerance,
    );
  /** What a person does: enter (a form), file (a file chosen or saved), decide (a decision that carries a name), read (something looked through to judge it). */
  // A decision says where it stands: [action, who] of its entries in the audit log, or one of the two exceptions below.
  const does = (role, kind, what, proof) => effort.push({ step: step.n, role, kind, what, ...(trouble ? { because: trouble } : {}), ...(proof ? { proof } : {}) });
  const COMPARISON = 'the record of the comparison',
    NOWHERE = 'nowhere';
  /** The trouble without which the following actions would not be there, or null: the work that there is in any case. */
  let trouble = null;
  const FORECAST = 'a file of forecasts, by mistake',
    HOURS = 'two hours missing in a file',
    METER = 'a day without a value of the meter',
    LOSS = 'the loss of the system',
    JOB = 'a job that failed',
    CUT = 'a program that was killed in the middle of its work',
    OLDER = 'older readings, and values that the portal corrected later',
    WARRANTY = 'an inverter that was exchanged under warranty',
    ACCESS = 'access that was taken back';
  /** An amount of money, in any of the ways in which one could be written to a technician. */
  const AMOUNT = /[$€£]\s?\d|\b(?:EC|US)\$|\b(?:XCD|USD|EUR|GBP|dollars?|cents?|tariffs?|prices?|costs?|revenues?|savings?)\b/gi;
  /** A part of the product itself, for what the API does not offer. */
  const product = (f) => tsImport(pathToFileURL(path.join(root, 'services/core-api/src', f)).href, import.meta.url);

  // ── The system ──
  const free = () =>
    new Promise((ok) => {
      const s = createServer().listen(0, '127.0.0.1', () => {
        const { port } = s.address();
        s.close(() => ok(port));
      });
    });
  const secret = randomBytes(24).toString('hex'),
    runtimePassword = randomBytes(18).toString('hex'),
    login = `tropos_s4_${randomBytes(4).toString('hex')}`,
    objects = path.join(out, 'objects'),
    backups = path.join(out, 'backups'),
    running = new Set();
  let base = '';
  const sh = (cmd, a, env = {}) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', env: { ...plain, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const cli = (url, what, more = {}) => {
    const [c, a] = tsxCommand(['src/db/cli.ts', what]);
    return execFileSync(c, a, {
      encoding: 'utf8',
      cwd: path.join(root, 'services/core-api'),
      env: { ...plain, DATABASE_URL: url, TROPOS_ENV: 'development', ...more },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  };
  async function start(name, url, files, engine) {
    const port = await free(),
      [c, a] = tsxCommand(['src/server.ts']),
      log = [],
      p = spawn(c, a, {
        cwd: path.join(root, 'services/core-api'),
        ...ownGroup(),
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...plain,
          TROPOS_ENV: 'development',
          DATABASE_URL: url,
          PORT: String(port),
          HOST: '127.0.0.1',
          AUTO_SEED: 'off',
          MIGRATE_ON_START: 'off',
          ENGINE: engine ? 'on' : 'off',
          OBJECT_STORAGE: 'local',
          OBJECT_STORAGE_DIR: files,
          DEV_AUTH_SECRET: secret,
          AI_PROVIDER: 'mock',
          RATE_LIMIT_PER_MIN: '5000',
          RATE_LIMIT_PER_USER_PER_MIN: '5000',
          AUTH_RATE_LIMIT_PER_MIN: '1000',
        },
      });
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => log.push(String(d)));
    const it = {
      name,
      pid: p.pid,
      port,
      log,
      kill: () => {
        stopTree(p.pid, 'SIGKILL');
        running.delete(it);
      },
    };
    running.add(it);
    for (let i = 0; i < 240; i++) {
      try {
        if ((await fetch(`http://127.0.0.1:${port}/readyz`)).ok) return it;
      } catch {
        /* starting */
      }
      if (p.exitCode != null) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`${name} did not start: ${log.join('').slice(-600)}`);
  }
  process.on('exit', () => {
    for (const x of running) stopTree(x.pid, 'SIGKILL');
  });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));

  const tokens = new Map(),
    mail = (who) => `${who}@example.invalid`;
  async function call(who, method, p, body, type, name) {
    if (who && !tokens.has(who)) {
      const r = await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail(who) }) });
      if (!r.ok) throw new Error(`sign-in of ${who}: ${r.status}`);
      tokens.set(who, (await r.json()).token);
    }
    const r = await fetch(`${base}${p}`, {
        method,
        headers: {
          ...(who ? { authorization: `Bearer ${tokens.get(who)}` } : {}),
          ...(body === undefined ? {} : { 'content-type': type ?? 'application/json' }),
          ...(name ? { 'x-filename': name } : {}),
        },
        body: body === undefined ? undefined : type ? body : JSON.stringify(body),
      }),
      text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* a file */
    }
    return { status: r.status, json, text, header: (h) => r.headers.get(h) };
  }
  const must = async (who, method, p, body, type) => {
    const r = await call(who, method, p, body, type);
    if (r.status >= 300) throw new Error(`${method} ${p} as ${who}: ${r.status} ${r.text.slice(0, 300)}`);
    return r.json ?? r.text;
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms)),
    until = async (f, tries = 100, ms = 150) => {
      for (let i = 0; i < tries; i++) {
        const x = await f();
        if (x) return x;
        await pause(ms);
      }
      return null;
    };
  /** `work` begins, and is held up where it writes to `table`. There its program is killed without a warning, and the way is free again. */
  async function killedWhileWriting(u, table, work, victim) {
    const c = new pg.Client({ connectionString: u });
    await c.connect();
    try {
      await c.query('BEGIN');
      await c.query(`LOCK TABLE ${table} IN SHARE MODE`);
      const begun = Promise.resolve(work()).catch(() => null),
        held = await until(async () => (await c.query('SELECT 1 FROM pg_locks WHERE NOT granted AND relation = $1::regclass', [table])).rowCount > 0);
      victim.kill();
      await c.query('ROLLBACK');
      await begun;
      // What the program had begun ends in the database a moment later.
      await until(
        async () =>
          (await c.query(`SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND usename = $1 AND xact_start IS NOT NULL`, [login])).rowCount === 0,
      );
      return Boolean(held);
    } finally {
      await c.end();
    }
  }
  const get = (who, p) => must(who, 'GET', p),
    post = (who, p, body = {}) => must(who, 'POST', p, body);

  // ── The invented weather and plant: 50 kWp, 220 kWh expected a day. For seven days all is well; then the output is 62 % of what is expected. ──
  const ZONE_H = 4,
    DAY = 86_400_000,
    dayOf = (i) => new Date(Math.floor((Date.now() - ZONE_H * 3_600_000) / DAY) * DAY - (14 - i) * DAY).toISOString().slice(0, 10),
    days = Array.from({ length: 14 }, (_, i) => dayOf(i)),
    after = dayOf(14);
  const EXPECTED = 220,
    share = (i) => (i < 7 ? 0.97 : 0.62),
    QUARTER = (i) => (EXPECTED * share(i)) / 48,
    clock = (q) => `${String(q >> 2).padStart(2, '0')}:${String((q % 4) * 15).padStart(2, '0')}`,
    lit = (q) => q >= 24 && q < 72;
  const GAP = 4,
    NO_VALUE = 10,
    missing = (i, q) => i === GAP && q >= 44 && q < 52; // two hours at noon of the fifth day are not in the file; for the eleventh the meter has no value
  const file = (list, skip = missing) =>
    [
      'Timestamp,Generation (kWh)',
      ...list.flatMap((i) =>
        Array.from({ length: 96 }, (_, q) => (skip(i, q) ? null : `${dayOf(i)} ${clock(q)},${lit(q) ? QUARTER(i).toFixed(4) : '0'}`)).filter(Boolean),
      ),
    ].join('\n') + '\n';
  const truth = days.reduce((a, _, i) => a + EXPECTED * share(i), 0),
    lost = 8 * QUARTER(GAP),
    S = 'esite_s4_packing',
    NAME = 'SYNTHETIC packing house';
  const MGR = 's4.manager',
    REV = 's4.reviewer',
    OWN = 's4.owner',
    LEAVER = 's4.leaver', // somebody who leaves the customer between the backup and the loss
    SVC = 'service.manager',
    TECH = 'field.technician',
    SUP = 'field.supervisor',
    ADMIN = 'admin',
    T = 'ten_s4_customer';

  let leaver = '';
  try {
    begin('A system of its own: schema, a login without special rights, an API and a worker');
    cli(first, 'migrate');
    cli(first, 'seed');
    const runtime = (u) => ensureRuntimeLogin(u, login, runtimePassword);
    let url = await runtime(first);
    let api = await start('api', url, objects, false),
      worker = await start('worker', url, objects, true);
    base = `http://127.0.0.1:${api.port}`;
    const rights = (await sql(url, 'SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname=current_user'))[0];
    check('the login of the application has no special right', { rolsuper: false, rolbypassrls: false, rolcreaterole: false }, rights);
    end();

    begin('Intake: the customer, its people, the facility, and since when it runs');
    const firstEntry = (await sql(first, 'SELECT coalesce(max(id),0)::int AS id FROM audit_events'))[0].id;
    const org = await post(ADMIN, '/v1/tenants', {
      id: T,
      name: 'SYNTHETIC customer of the rehearsal',
      kind: 'energy_client',
      territory: 'GD',
      planId: 'energy_per_site',
      products: ['energy'],
      adminEmail: mail('s4.admin'),
    });
    does('REAP administrator', 'enter', 'the organisation');
    await must(null, 'POST', '/v1/invitations/accept', { token: org.adminInvitation.token, displayName: 'SYNTHETIC administrator' });
    does('customer administrator', 'enter', 'the account, from the invitation');
    await post(ADMIN, '/v1/platform/subscriptions', {
      tenantId: T,
      planId: 'energy_per_site',
      bundle: [],
      billingPeriod: 'annual',
      limits: { site: 1, asset: 5, user: 10 },
      reason: 'SYNTHETIC rehearsal of stage 4',
    });
    does('REAP administrator', 'enter', 'the subscription');
    for (const [who, role] of [
      [MGR, 'energy_manager'],
      [REV, 'energy_manager'],
      [OWN, 'energy_owner'],
      [LEAVER, 'energy_manager'],
    ]) {
      const i = await post('s4.admin', '/v1/invitations', { tenantId: T, email: mail(who), role });
      const accepted = await must(null, 'POST', '/v1/invitations/accept', { token: i.token, displayName: `SYNTHETIC ${role}` });
      if (who === LEAVER) leaver = accepted.userId;
      does('customer administrator', 'enter', `an invitation (${role})`);
      does({ [MGR]: 'energy manager', [REV]: 'second reviewer', [OWN]: 'owner', [LEAVER]: 'second reviewer' }[who], 'enter', 'the account, from the invitation');
    }
    await post(MGR, '/v1/energy/sites', {
      tenantId: T,
      portfolio: 'Rehearsal',
      id: S,
      name: NAME,
      segment: 'commercial',
      parish: 'St. George',
      lat: 12.05,
      lng: -61.75,
      dcKwp: 50,
      refYieldPerDay: 4.4,
    });
    does('energy manager', 'enter', 'the facility: power, place, expected yield');
    const inverter = await post(MGR, `/v1/energy/sites/${S}/devices`, { kind: 'inverter', manufacturer: 'SYNTHETIC', model: 'INV-50', serial: 'S4-0001', ratedKw: 50 });
    does('energy manager', 'enter', 'the inverter');
    const letter = await call(
      MGR,
      'POST',
      `/v1/documents/upload?ownerType=energy_site&ownerId=${S}&kind=commissioning_report`,
      `%PDF-1.4\n% SYNTHETIC connection letter\n`,
      'application/pdf',
      'connection-letter.pdf',
    );
    does('energy manager', 'file', 'the letter of the connection');
    check('the letter is stored', 201, letter.status);
    const l = await post(MGR, `/v1/energy/sites/${S}/legacy-commissioning`, {
      inServiceOn: '2025-03-01',
      statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.',
      evidenceDocumentId: letter.json.id,
    });
    does('energy manager', 'enter', 'since when it runs, with the letter that shows it');
    check('the statement stands on the letter, not on the word of a person alone', 'records_on_file', l.evidenceLevel);
    const alone = (await call(MGR, 'POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' })).status;
    check('nobody confirms their own statement', 403, alone);
    await post(OWN, `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' });
    does('owner', 'decide', 'the date of service is confirmed', [['energy.commissioning.legacy_confirmed', OWN]]);
    check('the facility counts as operating', 'operating', (await get(MGR, '/v1/energy/sites')).data.find((x) => x.id === S)?.lifecycle);
    end();

    begin('Readings of fourteen days: a forecast is refused, one import breaks off, two files overlap, two hours are missing');
    const dry = (text) => must(MGR, 'POST', `/v1/energy/sites/${S}/import?dryRun=1`, text, 'text/csv'),
      bring = async (text) => {
        const d = await dry(text);
        does('energy manager', 'file', 'a file of the portal');
        does('energy manager', 'read', 'the check of the file before it is taken');
        return must(MGR, 'POST', `/v1/energy/sites/${S}/import?confirm=${d.validationToken}`, text, 'text/csv');
      };
    trouble = FORECAST;
    const forecast = await call(MGR, 'POST', `/v1/energy/sites/${S}/import?dryRun=1`, file([0]).replace('Generation (kWh)', 'Forecast generation (kWh)'), 'text/csv');
    does('energy manager', 'file', 'a file of the portal (a forecast, by mistake)');
    check(
      'a file of forecasts does not become generation',
      true,
      forecast.status >= 400 || (forecast.json?.report?.errors?.length ?? 0) > 0 || !forecast.json?.report?.intervals,
    );
    trouble = null;
    trouble = CUT;
    const week = file([0, 1, 2, 3, 4, 5, 6, 7]),
      token = (await dry(week)).validationToken;
    does('energy manager', 'file', 'a file of the portal');
    does('energy manager', 'read', 'the check of the file before it is taken');
    const cut = await killedWhileWriting(first, 'audit_events', () => call(MGR, 'POST', `/v1/energy/sites/${S}/import?confirm=${token}`, week, 'text/csv'), api);
    check('the API is killed when it has written the readings of the first file, and not yet its entry in the log', true, cut);
    const kept0 = await sql(
      first,
      `SELECT (SELECT count(*)::int FROM energy_intervals WHERE energy_site_id=$1) AS readings, (SELECT count(*)::int FROM audit_events WHERE action='energy.import.csv') AS entries`,
      [S],
    );
    check('nothing of that file is kept', { readings: 0, entries: 0 }, kept0[0]);
    api = await start('api', url, objects, false);
    base = `http://127.0.0.1:${api.port}`;
    trouble = null;
    const f1 = await bring(week),
      f2 = await bring(file([7, 8, 9, 10, 11, 12, 13]));
    check('the first file: eight days without the two hours', 8 * 96 - 8, f1.written);
    check('the second file: the day that is in both is not written twice', [6 * 96, 96], [f2.written, f2.unchanged]);
    const kpi = async (who = MGR) => (await get(who, `/v1/energy/sites/${S}/performance?from=${days[0]}&to=${after}`)).kpis.find((k) => k.id === 'generation')?.value;
    near('generation of the fourteen days, without the two hours that nobody knows', truth - lost, await kpi(), 0.5);
    end();

    begin('Fourteen days against an independent meter: two are explained by a person');
    const reference =
        ['local_date,kwh', ...days.map((d, i) => `${d},${i === NO_VALUE ? '' : (EXPECTED * share(i) * (1 + 0.008 * Math.sin(i * 2.3))).toFixed(2)}`)].join('\n') + '\n',
      exported = await must(MGR, 'GET', `/v1/energy/sites/${S}/intervals.csv?from=${days[0]}&to=${after}`);
    does('energy manager', 'file', 'the export of Tropos');
    does('customer', 'file', 'the daily values of the meter');
    does('engineer', 'enter', 'the comparison is run');
    const input = { tropos: parseCsv(exported), reference: parseCsv(reference), zone: 'America/Grenada', from: days[0] },
      open = reconcile(input);
    check('twelve days agree within 2 %, two are open', [12, 2], [open.within, open.open]);
    const explained = reconcile({
      ...input,
      explanations: [
        { local_date: days[GAP], explanation: 'SYNTHETIC: two hours are missing in the file', reviewer: 'engineer A' },
        { local_date: days[NO_VALUE], explanation: 'SYNTHETIC: the meter has no value for this day', reviewer: 'engineer A' },
      ],
    });
    for (const [i, why] of [
      [GAP, HOURS],
      [NO_VALUE, METER],
    ]) {
      trouble = why;
      does('engineer', 'decide', `why ${days[i]} does not agree`, COMPARISON);
    }
    trouble = null;
    check('the comparison is met only with the two explanations', true, explained.met && !open.met);
    const compared = comparisonRecord(explained, { site: S, name: NAME, source: 'SYNTHETIC meter', zone: 'America/Grenada' });
    writeFileSync(path.join(out, 'comparison.csv'), compared);
    check(
      'its record names who explained both days',
      [days[GAP], days[NO_VALUE]],
      compared
        .split('\n')
        .filter((x) => /,engineer A,/.test(x))
        .map((x) => /\d{4}-\d\d-\d\d/.exec(x)[0]),
    );
    step.note = sentence(explained);
    end();

    begin('What the readings show, and a check on site ordered because of it');
    const seen = await get(MGR, `/v1/energy/sites/${S}/output-check`);
    does('energy manager', 'read', 'the output check: finding, what could explain it, what is not known');
    check('the last seven days are below the mark', 'below', seen.status);
    check(
      'the sentence has the figure and its doubt',
      true,
      /62 % of the 1,540 kWh expected/.test(JSON.stringify(seen)) && /does not know the weather/.test(JSON.stringify(seen)),
    );
    const at = (d) => new Date(Date.now() + d * DAY).toISOString(),
      access = async () => {
        const d = await post(SVC, '/v1/service-delegations', {
          providerTenantId: 'ten_reap',
          customerTenantId: T,
          energySiteIds: [S],
          activities: ['corrective_maintenance', 'inspection'],
          effectiveFrom: at(-0.01),
          expiresAt: at(30),
        });
        does('service manager', 'enter', 'a request for access to the facility');
        await post(OWN, `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
        does('owner', 'decide', 'access of the service company', [['field.delegation.approved', OWN]]);
        return d.id;
      };
    const delegation = await access();
    const order = await post(MGR, '/v1/work-orders', {
      energySiteId: S,
      kind: 'corrective',
      title: 'SYNTHETIC: low output, check on site',
      outputFinding: { lastDay: seen.lastDay, shareWith: 'ten_reap' },
    });
    does('energy manager', 'decide', 'the check on site, and that the service company may see the finding', [
      ['workorder.created', MGR],
      ['energy.finding.shared', MGR],
    ]);
    const me = (await get(TECH, '/v1/me')).user.id,
      sendOut = async () => {
        const v = await post(SVC, '/v1/field/visits', { workOrderId: order.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: me, idempotencyKey: randomUUID() });
        does('service manager', 'enter', 'the visit and who goes');
        await post(TECH, `/v1/field/visits/${v.id}/transition`, { action: 'accept' });
        does('technician', 'decide', 'the visit is accepted', [['field.visit.accept', TECH]]);
        return v.id;
      };
    const visit = await sendOut(),
      findingId = (await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs[0].findingId,
      finding = `/v1/intelligence/evidence/energy.finding:${findingId}`;
    const pkg = await get(TECH, `/v1/field/work-packages/${visit}`),
      page = await get(TECH, finding);
    // The package says itself that prices are not in it; that sentence is no amount.
    const told = JSON.stringify([{ ...pkg, notIncluded: undefined }, page]);
    check('the technician reads why', true, /62 % of the 1,540 kWh/.test(told));
    check('and no amount, in the work package or on the page of the finding', [], told.match(AMOUNT) ?? []);
    end();

    begin('The first report: prepared by one person, approved by another, disputed by the customer');
    const draft = await post(MGR, `/v1/energy/sites/${S}/reports`, { kind: 'performance', from: days[0], to: after });
    does('energy manager', 'enter', 'the report');
    const doc = (who, rv, f = 'html') => call(who, 'GET', `/v1/energy/report-revisions/${rv}/document?format=${f}`),
      decide = async (who, rv) =>
        call(who, 'POST', `/v1/energy/report-revisions/${rv}/decision`, {
          decision: 'approved',
          reviewedSha256: (await doc(who, rv)).header('x-report-material-sha256') ?? undefined,
        });
    const issue = async (rv) => {
      await post(MGR, `/v1/energy/report-revisions/${rv}/submit`);
      does('energy manager', 'enter', 'the report is handed in for approval');
      const self = (await decide(MGR, rv)).status;
      const r = await decide(REV, rv);
      if (r.status >= 300) throw new Error(`approval: ${r.status} ${r.text.slice(0, 300)}`);
      does('second reviewer', 'read', 'the whole report');
      does('second reviewer', 'decide', 'the report is approved', [['energy.report.approved', REV]]);
      await post(MGR, `/v1/energy/report-revisions/${rv}/issue`);
      does('energy manager', 'decide', 'the report is issued', [['energy.report.issued', MGR]]);
      return self;
    };
    check('nobody approves their own report', 403, await issue(draft.revisionId));
    // What the customer opens is the page; the table is the same report for a spreadsheet. Both must stay as they were issued.
    const hash = (t) => createHash('sha256').update(t).digest('hex'),
      papers = async (rv) => Object.fromEntries(await Promise.all(['html', 'csv'].map(async (f) => [f, (await doc(OWN, rv, f)).text]))),
      hashes = (p) => [hash(p.html), hash(p.csv)];
    const paper1 = await papers(draft.revisionId);
    const answer = async (rv, status, note) => {
      const d = await doc(OWN, rv);
      does('owner', 'read', 'the report');
      await post(OWN, `/v1/energy/report-revisions/${rv}/acknowledgements`, {
        status,
        format: 'html',
        artifactSha256: d.header('x-report-artifact-sha256'),
        ...(note ? { note } : {}),
      });
      does('owner', 'decide', `the report is ${status}`, [[`energy.report.${status}`, OWN]]);
    };
    const wholeness = (csv) => [/^data_completeness,([\d.]+)/m.exec(csv)?.[1], new RegExp(`^${days[GAP]},.*,(yes|no)$`, 'm').exec(csv)?.[1]];
    check('the report says how much it knows, and that the fifth day is not whole', [((13 * 96 + 88) / (14 * 96)).toFixed(4), 'no'], wholeness(paper1.csv));
    const DISPUTE = 'SYNTHETIC: two hours of the fifth day are missing; our meter has them.';
    await answer(draft.revisionId, 'disputed', DISPUTE);
    trouble = WARRANTY;
    const claim = await post(MGR, '/v1/warranty-claims', { deviceId: inverter.id, faultDescription: 'SYNTHETIC: the display is dark' });
    does('energy manager', 'enter', 'a claim to the manufacturer');
    for (const [status, note, more] of [
      ['submitted', 'SYNTHETIC: sent', {}],
      ['approved', 'SYNTHETIC: accepted', {}],
      ['replaced', 'SYNTHETIC: exchanged', { replacement: { manufacturer: 'SYNTHETIC', model: 'INV-50', serial: 'S4-0002' } }],
    ]) {
      await post(MGR, `/v1/warranty-claims/${claim.id}/status`, { status, note, ...more });
      does('energy manager', 'enter', `the claim is ${status}`);
    }
    trouble = null;
    const equipment = async () =>
        (await get(MGR, `/v1/energy/sites/${S}/lifecycle`)).replacements.map((x) => [x.replacedDeviceId, x.replacedSerial, x.replacedOn, x.deviceId, x.serial]),
      exchanged = await equipment();
    check('the facility remembers which inverter was replaced by which', ['S4-0001', 'S4-0002'], [exchanged[0]?.[1], exchanged[0]?.[4]]);
    end();

    begin('The backup, and work that is done after it');
    // The API seals only what is older than a minute; the same function is called here with a shorter wait, with the login of the application.
    const { openDb } = await product('db/db.ts'),
      { sealAudit, verifyAuditChain } = await product('services/security.ts'),
      onDb = async (u, f) => {
        const db = await openDb({ DATABASE_URL: u });
        try {
          return await f({ db, now: () => new Date() });
        } finally {
          await db.close();
        }
      },
      seal = async (u) => {
        await new Promise((r) => setTimeout(r, 1700));
        return onDb(u, (d) => sealAudit(d, 1500));
      },
      entries = async (u) => (await sql(u, 'SELECT count(*)::int AS n FROM audit_events'))[0].n;
    const written = await entries(first),
      sealed = (await seal(url)).sealed;
    check('every entry of the audit log so far is under a seal', written, sealed);
    // Work of the background: some is finished when the backup is made, and one piece is waiting, because the worker is down at this moment.
    const jobs = async (u, where) => sql(u, `SELECT id::int AS id, kind, state, attempts, updated_at FROM jobs WHERE ${where} ORDER BY id`);
    await until(async () => (await jobs(first, `state IN ('queued','running')`)).length === 0 && (await jobs(first, `state='done'`)).length > 0);
    worker.kill();
    const finished = await jobs(first, `state='done'`);
    await post('s4.admin', '/v1/invitations', { tenantId: T, email: mail('s4.colleague'), role: 'energy_manager' });
    does('customer administrator', 'enter', 'an invitation (a colleague)');
    const letters = async (u) =>
      (await sql(u, `SELECT state, attempts FROM outbound_messages WHERE recipient=$1`, [mail('s4.colleague')])).map((x) => `${x.state} ${x.attempts}`);
    check('one piece of work waits when the backup is made, and others are finished', [['queued 0'], true], [await letters(first), finished.length >= 10]);
    // Somebody is signed in when the backup is made, with a session that is stored, as with a real identity provider.
    const signIn = async (who) => {
        const { token } = await must(null, 'POST', '/v1/auth/dev-login', { email: mail(who) });
        return fetch(`${base}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token }) }).then((r) => r.json());
      },
      withToken = async (t) => (await fetch(`${base}/v1/me`, { headers: { authorization: `Bearer ${t}` } })).status,
      renew = async (t) => (await fetch(`${base}/v1/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: t }) })).status,
      signedIn = await signIn(OWN);
    check('somebody is signed in when the backup is made', 200, await withToken(signedIn.accessToken));
    await pause(1_100); // the backup knows its time to the second; a sign-in of the same second would count as later
    mkdirSync(backups, { recursive: true });
    const lastEntry = (await sql(first, 'SELECT max(id)::int AS id FROM audit_events'))[0].id;
    let t0 = Date.now();
    sh('scripts/db-backup.sh', [backups], { DATABASE_URL: first });
    sh('scripts/objects-backup.sh', [backups], { OBJECT_STORAGE_DIR: objects });
    times.backup = Date.now() - t0;
    does('operator', 'enter', 'the backup (in operation: on a schedule)');
    worker = await start('worker', url, objects, true);
    const taken = Date.now();
    let n = 0;
    const op = (kind, payload, baseVersion, visitId = visit) => ({
        opId: `op_s4_${Date.now().toString(36)}_${++n}`,
        kind,
        visitId,
        payload,
        ...(baseVersion == null ? {} : { baseVersion }),
        createdAt: new Date().toISOString(),
      }),
      send = async (ops) => (await post(TECH, '/v1/field/sync', { protocol: 1, operations: ops })).results.map((x) => x.result),
      look = (text, v) => op('observation.create', { kind: 'defect', severity: 'high', text, recordedAt: new Date().toISOString() }, null, v),
      // What is really stored for a visit: read in the database, because the answer of the product is only what it says about itself.
      stored = async (u, v = visit) => (await sql(u, 'SELECT text FROM field_observations WHERE visit_id=$1', [v])).map((x) => x.text).sort();
    const DUST = 'SYNTHETIC: thick dust on the lower rows',
      CRACK = 'SYNTHETIC: a cracked connector at row 3';
    const begins = op('visit.transition', { action: 'start' }, pkg.visit.version),
      dust = look(DUST);
    check('two records of the technician arrive', ['applied', 'applied'], await send([begins, dust]));
    does('technician', 'enter', 'the visit has begun');
    does('technician', 'enter', 'a defect');
    check('sent a second time, they are answered as known', ['duplicate', 'duplicate'], await send([begins, dust]));
    check(
      'and are stored once',
      [[DUST], 1],
      [await stored(first), (await sql(first, `SELECT count(*)::int AS n FROM service_visit_events WHERE visit_id=$1 AND action='start'`, [visit]))[0].n],
    );
    const waiting = look(CRACK);
    does('technician', 'enter', 'a second defect, without a connection');
    await until(async () => (await letters(first))[0] === 'sent 1');
    check('meanwhile the invitation is sent', ['sent 1'], await letters(first));
    const facilities = async (who) => ((await call(who, 'GET', '/v1/energy/sites')).json?.data ?? []).filter((x) => x.id === S).length,
      goes = () => post('s4.admin', '/v1/memberships/revoke', { userId: leaver, tenantId: T, role: 'energy_manager' });
    const could = await facilities(LEAVER);
    await goes();
    does('customer administrator', 'decide', 'somebody leaves: their access ends', NOWHERE);
    check('somebody whose access has ended sees the facility no more', [1, 0], [could, await facilities(LEAVER)]);
    end();

    begin('The system is lost, and brought back from the backup into another database');
    trouble = LOSS;
    t0 = Date.now();
    api.kill();
    worker.kill();
    const lostAt = Date.now(),
      newest = (ext) =>
        path.join(
          backups,
          readdirSync(backups)
            .filter((f) => f.endsWith(ext))
            .sort()
            .at(-1),
        ),
      restored = path.join(out, 'objects-restored');
    // A worker that was forgotten goes on in the lost system and does the same work as the one of the copy, for example sends the same messages.
    const alive = async () => (await sql(first, `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND usename = $1`, [login]))[0].n;
    check('the lost system is really off: no program of it is connected any more', true, await until(async () => (await alive()) === 0));
    let said = '',
      ended = 0;
    try {
      said = sh('scripts/db-restore.sh', [newest('.dump')], { TARGET_DATABASE_URL: second });
    } catch (e) {
      said = `${e.stdout}${e.stderr}`;
      ended = e.status;
    }
    times.restoreDatabase = Date.now() - t0;
    check(
      'the copy has every row of the backup, and its triggers, rules, columns, indexes, functions and rights',
      true,
      /VERIFIED: restored copy matches.*triggers, rules, columns, indexes, views, functions and rights/.test(said),
    );
    check('the restore came to its end: also the rights of the application, and the newer migrations', [0, true], [ended, /restored .* into the target/.test(said)]);
    if (ended || !/VERIFIED/.test(said)) step.note = said.slice(-600);
    check('it says which work starts by itself in the copy', true, /Work that waits in this copy[^]*message\.send +1 ×/.test(said));
    let t1 = Date.now();
    sh('scripts/objects-restore.sh', [newest('.tar.gz'), restored]);
    sh(process.execPath, ['scripts/backup-verify.mjs', second, restored]);
    times.restoreFiles = Date.now() - t1;
    does('operator', 'enter', 'the restore of the database');
    does('operator', 'enter', 'the restore of the files');
    does('operator', 'read', 'the result of both checks');
    t1 = Date.now();
    url = await runtime(second);
    api = await start('api', url, restored, false);
    base = `http://127.0.0.1:${api.port}`;
    times.startApi = Date.now() - t1;
    times.recovery = Date.now() - lostAt;
    // ── Recovery mode (Stage 5.1): the copy stands, and is not open. ──
    const ready = await (await fetch(`${base}/readyz`)).json(),
      doors = async (people) => {
        const seen = [];
        for (const who of people) seen.push((await call(who, 'GET', '/v1/me')).status);
        return seen;
      },
      late_ = async (who) => (await fetch(`${base}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail(who) }) })).status;
    check('the restored system says that it waits for somebody who accepts it', ['ready', true], [ready.status, ready.recovery]);
    check(
      'nobody is let in but a platform administrator: not who was signed in, not who signs in now, not who had left',
      [[503, 503, 503, 503, 503], 503, 200],
      [await doors([MGR, OWN, TECH, 's4.admin', LEAVER]), await late_('s4.admin'), (await call(ADMIN, 'GET', '/v1/platform/recovery')).status],
    );
    const all_ = async () => (await sql(second, 'SELECT count(*)::int AS n FROM jobs'))[0].n,
      waits = [await letters(second), await all_()];
    const early = await start('worker', url, restored, true);
    await pause(11_000); // the worker looks for work every five seconds
    check('a worker that is started too early does nothing: no message goes out, no work is added', [['queued 0'], waits[1]], [await letters(second), await all_()]);
    early.kill();
    // The lost database is still there, because this is a rehearsal: what it has and the restored one has not is what was lost.
    const held = async (u) => (await sql(u, 'SELECT op_id, kind FROM field_sync_operations ORDER BY op_id')).map((x) => `${x.op_id} ${x.kind}`),
      kept = await held(second);
    step.lost = (await held(first)).filter((x) => !kept.includes(x)).map((x) => x.split(' ')[1]);
    const since = sh('scripts/db-since.sh', [newest('.dump.manifest')], { DATABASE_URL: first });
    does('operator', 'read', 'what the runbook lists as missing');
    const listRef = /^Reference of this list: ([0-9a-f]{64})$/m.exec(since)?.[1],
      points = Object.fromEntries([...since.matchAll(/^ {2}([a-z_]+) +(\d+) (?:×|records|files|sign-ins|entries)/gm)].map((m) => [m[1], Number(m[2])]));
    check('made a second time, the list is the same, and so is its listRef', [since, true], [sh('scripts/db-since.sh', [newest('.dump.manifest')], { DATABASE_URL: first }), Boolean(listRef)]);
    const newer = (await sql(first, 'SELECT count(*)::int AS n FROM audit_events WHERE id > $1', [lastEntry]))[0].n;
    check(
      'it counts every point of the acceptance',
      { withdrawn_consent: 0, deactivated_accounts: 1, provider_relationships: 0, revoked_invitations: 0, technician_work: 2, lost_evidence: 0, sessions_after_backup: 0, audit_history: newer },
      points,
    );
    // Every entry of the log from after the backup, read in the lost database itself, has to be in the list, and the tables that have more than before.
    const missed = (await sql(first, `SELECT action, target_id FROM audit_events WHERE id > $1 AND category <> 'data_access' ORDER BY id`, [lastEntry])).filter(
      (x) => !since.split('\n').some((l) => l.includes(x.action) && (!x.target_id || l.includes(x.target_id))),
    );
    check(
      'the tool of the runbook lists everything that was recorded after the backup, by action and without content',
      [[], [true, true], true, false],
      [missed, [begins, dust].map((x) => since.includes(x.opId)), /field_observations +0 rows then, 1 now/.test(since), /thick dust/.test(since)],
    );
    // What was taken back after the backup is in force again. The runbook puts it first, before anybody can sign in and before the worker starts.
    check('it puts first what was taken back meanwhile', true, new RegExp(`FIRST[^]*membership\\.revoked +user +${leaver}[^]*Recorded since then`).test(since));
    const roles = async () => (await sql(second, 'SELECT count(*)::int AS n FROM memberships WHERE user_id=$1', [leaver]))[0].n;
    check('the person who had left has their role again in the copy', 1, await roles());
    // The administrator of the customer is not let in yet; a platform administrator takes it back for them, by the list.
    await post(ADMIN, '/v1/memberships/revoke', { userId: leaver, tenantId: T, role: 'energy_manager' });
    does('platform administrator', 'decide', 'the access of that person ends once more', [['membership.revoked', ADMIN]]);
    check('until it is ended once more', 0, await roles());
    const view = await get(ADMIN, '/v1/platform/recovery'),
      accept = (items, more = { oldDatabase: 'read', listSha256: listRef }) =>
        call(ADMIN, 'POST', '/v1/platform/recovery/accept', { recoveryId: view.restoration.id, ...more, items, understood: true }),
      answer_ = (k) => (points[k] ? { outcome: 'reconciled', note: `SYNTHETIC: ${points[k]} on the list, looked at one by one` } : { outcome: 'none_found' }),
      answers = Object.fromEntries(view.items.map((x) => [x.key, answer_(x.key)]));
    does('platform administrator', 'read', 'the eight points of the acceptance');
    const without = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== 'lost_evidence'));
    check(
      'it does not open with a point left out, without the list, or with "nothing found" where the old database could not be read',
      [400, 422, 422, 503],
      [
        (await accept(without)).status,
        (await accept(answers, { oldDatabase: 'read' })).status,
        (await accept(answers, { oldDatabase: 'unavailable' })).status,
        (await call(MGR, 'GET', '/v1/me')).status,
      ],
    );
    const opened_ = await accept(answers);
    does('platform administrator', 'decide', 'the system is opened again', [['system.recovery.accepted', ADMIN]]);
    check('accepted, it is open, and does not say that everything was brought back', [200, true], [opened_.status, /does not say that it is complete/.test(opened_.json?.notRecovered)]);
    check(
      'the decision stands in the audit log with the list and all eight answers',
      [1, listRef, 8],
      (await sql(second, `SELECT count(*) OVER ()::int AS n, detail->>'listSha256' AS list, (SELECT count(*)::int FROM jsonb_object_keys(detail->'items')) AS points FROM audit_events WHERE action='system.recovery.accepted'`)).flatMap((x) => [x.n, x.list, x.points]),
    );
    check('the session of before the loss is worth nothing, and cannot be renewed', [401, 401], [await withToken(signedIn.accessToken), await renew(signedIn.refreshToken)]);
    tokens.clear();
    check('the others sign in again', 200, await withToken((await signIn(OWN)).accessToken));
    check('who had left sees nothing', 0, await facilities(LEAVER));
    // A fault on purpose for the next step: a right that the gateway monitor needs is missing when the worker starts.
    await sql(second, 'REVOKE UPDATE ON edge_gateway_signals FROM tropos_system');
    check('exactly the two records from after the backup are lost', ['visit.transition', 'observation.create'], step.lost);
    times.workLost = lostAt - taken;
    const back = (await get(MGR, `/v1/energy/sites/${S}/reports`)).data;
    check(
      'the order is there, and the report with the words of the dispute',
      [1, 1, 'disputed', DISPUTE],
      [
        (await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs.length,
        back.length,
        back[0]?.revisions[0]?.acknowledgements[0]?.status,
        (await get(MGR, `/v1/energy/reports/${draft.id}`)).revisions[0]?.acknowledgements[0]?.note,
      ],
    );
    check('the issued report is the same to the last character, as a page and as a table', hashes(paper1), hashes(await papers(draft.revisionId)));
    const editions = (u) => sql(u, 'SELECT revision_id, format, variant, sha256 FROM energy_report_artifacts ORDER BY 1, 2, 3');
    check('every edition of it is there, also the one without amounts of money', await editions(first), await editions(second));
    check('the history of the equipment is the same', exchanged, await equipment());
    const own = cli(second, 'verify', { DATABASE_URL: url, OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: restored, DEV_AUTH_SECRET: secret });
    check("the product's own check of the restored system passes", true, /all required checks passed/.test(own));
    const read = cli(second, 'documents-verify', { DATABASE_URL: url, OBJECT_STORAGE: 'local', OBJECT_STORAGE_DIR: restored, DEV_AUTH_SECRET: secret });
    check('and it reads every stored file and finds it as it was uploaded', true, /documents-verify: 1 files read .*, 0 missing, 0 changed, 0 not readable/.test(read));
    const v0 = (await get(TECH, `/v1/field/visits/${visit}`)).visit;
    check('the visit is where the backup left it: accepted, not begun', 'accepted', v0.state);
    const verify = async () => {
      const r = await get(ADMIN, '/v1/platform/audit/verify');
      return [r.ok, r.seals, r.events];
    };
    check('the seal of the audit log came with it, and holds', [true, 1, sealed], await verify());
    // Can that check fail at all? One sealed entry is altered, in the lost database, which nobody uses any more.
    await sql(first, `ALTER TABLE audit_events DISABLE TRIGGER USER`);
    await sql(first, `UPDATE audit_events SET action='altered' WHERE action='energy.report.disputed'`);
    check('an altered entry breaks the seal (tried in the lost database)', false, (await onDb(first, verifyAuditChain)).ok);
    trouble = null;
    end();

    begin('Work of the background: what waited, what failed on purpose, and what was cut off');
    trouble = JOB;
    // Tropos looks at the gateways once in five minutes. The copy may hold that of these five minutes already, so one is asked for here.
    const failing = (await sql(second, `INSERT INTO jobs (kind, dedupe_key, max_attempts) VALUES ('edge.monitor', 'rehearsal-fails', 1) RETURNING id::int AS id`))[0].id;
    worker = await start('worker', url, restored, true);
    const dead = async () => (await get(ADMIN, '/v1/system/jobs?state=dead')).data.filter((j) => Number(j.id) === failing);
    let bad = [];
    for (let i = 0; i < 80 && !bad.length; i++) {
      bad = await dead();
      if (!bad.length) await new Promise((r) => setTimeout(r, 500));
    }
    check('the job was given up and is listed', true, bad.length > 0);
    const asked = await post(ADMIN, '/v1/intelligence/evidence/core.work:platform/ask', { question: 'Which background work or connections need attention?' });
    does('platform administrator', 'read', 'which work needs attention');
    check(
      'Tropos says which work it is, without the text of the error',
      [true, false],
      [/Watching the Edge gateways.*given up/.test(JSON.stringify(asked)), /edge_gateway_signals|permission denied/.test(JSON.stringify(asked))],
    );
    await sql(second, 'GRANT UPDATE ON edge_gateway_signals TO tropos_system');
    t1 = Date.now();
    if (bad.length) await post(ADMIN, `/v1/system/jobs/${bad[0].id}/retry`);
    does('platform administrator', 'decide', 'the job runs again after the cause was removed', [['system.job.retried', ADMIN]]);
    const job = async () => (await sql(second, 'SELECT state, attempts FROM jobs WHERE id=$1', [bad[0]?.id ?? 0]))[0];
    let now = null;
    for (let i = 0; i < 80 && now?.state !== 'done'; i++) {
      now = await job();
      if (now?.state !== 'done') await new Promise((r) => setTimeout(r, 250));
    }
    times.jobAgain = Date.now() - t1;
    check('it has run once more, and succeeded', { state: 'done', attempts: 1 }, now);
    await until(async () => (await letters(second))[0] === 'sent 1');
    check('what waited at the time of the backup is done, once', ['sent 1'], await letters(second));
    step.note = 'The invitation was sent before the loss as well: whatever goes out between a backup and a loss goes out a second time. The link in it works once.';
    const line = (x) => `${x.id} ${x.kind} ${x.state} ${x.attempts} ${x.updated_at.toISOString()}`;
    check('what was finished before the backup is not done again', finished.map(line), (await jobs(second, `id IN (${finished.map((x) => x.id).join(',')})`)).map(line));
    trouble = CUT;
    await sql(second, `INSERT INTO jobs (kind, dedupe_key) VALUES ('saas.usage', 'rehearsal')`);
    const died = await killedWhileWriting(second, 'usage_snapshots', () => null, worker);
    const mark = async () => (await sql(second, `SELECT state, attempts FROM jobs WHERE dedupe_key='rehearsal'`))[0];
    check('a worker is killed in the middle of a job, which is still marked as running', [true, { state: 'running', attempts: 1 }], [died, await mark()]);
    // Another worker may take it when its lease of five minutes is over. Nobody waits for that here.
    await sql(second, `UPDATE jobs SET locked_until = now() - interval '1 second' WHERE dedupe_key='rehearsal'`);
    worker = await start('worker', url, restored, true);
    await until(async () => (await mark()).state === 'done');
    check('the next worker does it after the lease has ended, by itself', { state: 'done', attempts: 2 }, await mark());
    trouble = null;
    end();

    begin('On site: the phone is first, the lost records again, and access that is taken back meanwhile');
    trouble = LOSS;
    // The phone sends what it holds by itself, before anybody has entered the lost start again. The visit has not begun, so the record cannot be added.
    check('what the phone still held is refused, because the visit has not begun in the restored system', ['conflict'], await send([waiting]));
    check('nothing of it is stored with the visit', [], await stored(second));
    const queue = (await get(SUP, '/v1/field/sync/exceptions')).data.filter((x) => x.visitId === visit);
    does('field supervisor', 'read', 'the records that need a decision');
    check('the supervisor finds it, with its words', [waiting.opId, true], [queue[0]?.opId, JSON.stringify(queue[0]?.payload ?? '').includes(CRACK)]);
    const v1 = (await get(TECH, `/v1/field/visits/${visit}`)).visit;
    check(
      'the lost records and the refused one are entered again by hand',
      ['applied', 'applied', 'applied'],
      await send([op('visit.transition', { action: 'start' }, v1.version), look(DUST), look(CRACK)]),
    );
    for (const x of ['the lost start of the visit again', 'the lost defect again', 'the refused defect again']) does('technician', 'enter', x);
    const settle = async (it, resolution, note) => {
      const r = await post(SUP, `/v1/field/sync/exceptions/${it.opId}/resolve`, { resolution, note });
      does('field supervisor', 'decide', `what becomes of a record that was not taken: ${resolution}`, [['field.sync.resolved', SUP]]);
      return r.applied;
    };
    check(
      'the supervisor notes that it was entered again; that adds nothing',
      [false, [CRACK, DUST]],
      [await settle(waiting, 'reentered', 'SYNTHETIC: entered again by the technician'), await stored(second)],
    );
    trouble = ACCESS;
    await post(OWN, `/v1/service-delegations/${delegation}/revoke`, { reason: 'SYNTHETIC: access ended by mistake' });
    does('owner', 'decide', 'access is taken back', [['field.delegation.revoked', OWN]]);
    check(
      'with the access ends, at once, that the company may see the finding',
      [1, 404],
      [
        (await sql(second, `SELECT count(*)::int AS n FROM audit_events WHERE action='energy.finding.unshared' AND target_id=$1`, [findingId]))[0].n,
        (await call(TECH, 'GET', finding)).status,
      ],
    );
    const late = look('SYNTHETIC: noted after the access had ended'),
      state = async () => (await sql(second, `SELECT state, (SELECT count(*)::int FROM field_measurements WHERE visit_id=v.id) AS measured FROM service_visits v WHERE id=$1`, [visit]))[0],
      stood = await state(),
      alsoLate = [
        op('measurement.create', { parameter: 'dc_string_voltage', value: 1, unit: 'V', provenance: 'manual', observedAt: new Date().toISOString() }),
        op('visit.transition', { action: 'submit' }, (await sql(second, 'SELECT version FROM service_visits WHERE id=$1', [visit]))[0].version),
      ];
    does('technician', 'enter', 'a record, without knowing that the access has ended');
    check('a record from after the end of the access is kept apart', ['quarantined'], await send([late]));
    check('so are a measurement and a step of the visit, and nothing of the visit changes', [['quarantined', 'quarantined'], stood], [await send(alsoLate), await state()]);
    does('field supervisor', 'read', 'the records that need a decision');
    for (const x of alsoLate) await settle(x, 'discarded', 'SYNTHETIC: the customer was told');
    check(
      'it is applied nowhere: not when it came, and not by the decision about it',
      [[CRACK, DUST], false, [CRACK, DUST]],
      [await stored(second), await settle(late, 'discarded', 'SYNTHETIC: the customer was told'), await stored(second)],
    );
    // The visit belonged to the access that has ended. A new access does not revive it: the work goes on in a visit of its own.
    await access();
    const v2 = await sendOut();
    const old = await call(TECH, 'GET', `/v1/field/work-packages/${visit}`),
      oldVisit = (await get(TECH, `/v1/field/visits/${visit}`)).visit;
    check('the new access does not revive the visit of the old one', [true, false, false], [old.status >= 400, oldVisit.delegationInForce, oldVisit.can.work]);
    await post(MGR, `/v1/field/visits/${visit}/transition`, { action: 'cancel', note: 'SYNTHETIC: its access has ended; the work goes on in a visit of its own' });
    does('energy manager', 'decide', 'the visit that nobody can finish is called off', [['field.visit.cancel', MGR]]);
    trouble = null;
    const w2 = (await get(TECH, `/v1/field/work-packages/${v2}`)).visit.version,
      DONE = 'SYNTHETIC: modules cleaned, connector exchanged';
    trouble = ACCESS;
    does('technician', 'enter', 'the visit has begun, once more');
    trouble = null;
    check(
      'the work is recorded',
      ['applied', 'applied', 'applied'],
      await send([
        op('visit.transition', { action: 'start' }, w2, v2),
        op('measurement.create', { parameter: 'dc_string_voltage', value: 640.2, unit: 'V', provenance: 'manual', observedAt: new Date().toISOString() }, null, v2),
        look(DONE, v2),
      ]),
    );
    for (const x of ['a measurement', 'what was done']) does('technician', 'enter', x);
    const w3 = (await get(TECH, `/v1/field/visits/${v2}`)).visit.version;
    check('the record is handed in', ['applied'], await send([op('visit.transition', { action: 'submit' }, w3, v2)]));
    does('technician', 'enter', 'the record is handed in');
    check('checking a record is not the work of a technician', 403, (await call(TECH, 'POST', `/v1/field/visits/${v2}/transition`, { action: 'verify' })).status);
    does('field supervisor', 'read', 'the record of the visit');
    await post(SUP, `/v1/field/visits/${v2}/transition`, { action: 'verify', note: 'SYNTHETIC: complete' });
    does('field supervisor', 'decide', 'the record is complete', [['field.visit.verify', SUP]]);
    end();

    begin('The correction: the two hours arrive, a second revision, and the first one stays as it was');
    trouble = HOURS;
    const patch = await bring(file([GAP], (i, q) => !(q >= 44 && q < 52)));
    check('eight quarter hours are added', 8, patch.written);
    near('generation is now the whole of the fourteen days', truth, await kpi(), 0.5);
    const listed = (await get(MGR, `/v1/energy/sites/${S}/reports`)).data[0];
    check('the people who prepare reports are told', true, Boolean(listed.readingsChangedAt));
    check('the customer is not: the report is what was issued', null, (await get(OWN, `/v1/energy/sites/${S}/reports`)).data[0].readingsChangedAt);
    const NOTICE = 'SYNTHETIC: you told us that two hours of the fifth day were missing. They are in this revision.';
    const rv2 = await post(MGR, `/v1/energy/reports/${draft.id}/revisions`, {
        reason: 'SYNTHETIC: the two missing hours of the fifth day arrived after the issue.',
        customerNotice: NOTICE,
      }),
      id2 = rv2.revisionId ?? rv2.id;
    does('energy manager', 'enter', 'the reason of the correction, and a word to the customer');
    await issue(id2);
    const shown = (await get(OWN, `/v1/energy/sites/${S}/reports`)).data[0].revisions.find((r) => r.id === id2);
    check('the customer reads the word to them, and not the internal reason', [NOTICE, null], [shown?.customerNotices[0]?.body, shown?.reason]);
    await answer(id2, 'accepted');
    trouble = null;
    const paper2 = await papers(id2);
    check(
      'the first report is unchanged, as a page and as a table; the second is another',
      [hashes(paper1), true],
      [hashes(await papers(draft.revisionId)), hash(paper2.html) !== hash(paper1.html) && hash(paper2.csv) !== hash(paper1.csv)],
    );
    near('the first report says what was known then', truth - lost, generationIn(paper1.csv), 0.1);
    near('the second says the whole', truth, generationIn(paper2.csv), 0.1);
    check('and that nothing is missing in it', ['1.0000', 'yes'], wholeness(paper2.csv));
    trouble = OLDER;
    // More lines than Tropos writes at a time (1,000), and then values for times that it knows already.
    const TWELVE = Array.from({ length: 12 }, (_, i) => i - 12),
      f3 = await bring(file(TWELVE));
    const known = async () =>
      (
        await sql(second, `SELECT count(*)::int AS n, round(sum(generation_kwh)::numeric, 1)::float AS kwh FROM energy_intervals WHERE energy_site_id=$1 AND interval_start < $2`, [
          S,
          `${days[0]}T04:00:00Z`,
        ])
      )[0];
    const older = Number((12 * EXPECTED * share(0)).toFixed(1));
    check('the twelve days before arrive in one file: as many readings as it has lines, and their energy', [1152, { n: 1152, kwh: older }], [f3.written, await known()]);
    const right = [`${dayOf(-3)} 12:00`, `${dayOf(-3)} 12:15`],
      f4 = await bring(`Timestamp,Generation (kWh)\n${right.map((x) => `${x},1.0000`).join('\n')}\n`);
    check(
      'two values are corrected by a later file: no reading more, and the energy of the new values',
      [{ n: 1152, kwh: Number((older - 2 * QUARTER(0) + 2).toFixed(1)) }, 2],
      [await known(), f4.corrected],
    );
    check('neither report knows of it: both are what was issued', [hashes(paper1), hashes(paper2)], [hashes(await papers(draft.revisionId)), hashes(await papers(id2))]);
    trouble = null;
    end();

    begin('The follow-up: the order is closed, and nothing is called recovered');
    const records = [];
    for (const v of [visit, v2]) {
      records.push(...(await get(MGR, `/v1/field/visits/${v}`)).observations.map((o) => o.text).sort());
      trouble = v === visit ? ACCESS : null;
      does('energy manager', 'read', 'what was found and done on site');
    }
    trouble = null;
    check('what was found on both visits is read before the order is closed', [CRACK, DUST, DONE], records);
    await post(MGR, `/v1/work-orders/${order.id}/state`, { state: 'done', findings: 'SYNTHETIC: modules cleaned, connector exchanged' });
    does('energy manager', 'decide', 'the order is closed with what was done', [['workorder.done', MGR]]);
    const fin = (await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs[0];
    check('the work is completed, the recovery is not known', ['completed', 'unknown'], [fin.work.state, fin.recovery.state]);
    step.note =
      'Whether the output recovered can be judged after seven whole days with readings. A rehearsal cannot let them pass; the judgement itself is tested with a moved clock (services/core-api/test/s2-journey.test.ts).';
    check('the service company cannot open the finding any more', 404, (await call(TECH, 'GET', finding)).status);
    end();

    begin('Who sees what: strangers, and the roles of the customer');
    const paths = [
      `/v1/energy/sites/${S}`,
      `/v1/energy/sites/${S}/performance`,
      `/v1/energy/sites/${S}/reports`,
      `/v1/energy/sites/${S}/output-check`,
      `/v1/energy/sites/${S}/intervals.csv?from=${days[0]}&to=${after}`,
      `/v1/energy/reports/${draft.id}`,
      `/v1/energy/report-revisions/${id2}/document`,
      `/v1/documents/${letter.json.id}/content`,
      `/v1/work-orders/${order.id}/assignees`,
      `/v1/field/visits/${v2}`,
      `/v1/intelligence/evidence/energy.current:${S}`,
      finding,
    ];
    const opened = [];
    for (const p of paths) opened.push((await call(MGR, 'GET', p)).status);
    check(
      `all ${paths.length} addresses exist: the energy manager opens every one`,
      paths.map(() => 200),
      opened,
    );
    let refused = 0;
    const got = [],
      strangers = ['energy.manager', 'facilities', 'host', 'operator', 'driver.demo', 'org.admin'];
    for (const who of [...strangers, ADMIN])
      for (const p of paths) {
        const s = (await call(who, 'GET', p)).status;
        if (s === 404 || s === 403) refused++;
        else got.push(`${who} ${p}: ${s}`);
      }
    check(`${7 * paths.length} requests of people of other organisations, and of the platform administrator, are refused`, [7 * paths.length, []], [refused, got]);
    const mentions = {};
    for (const who of strangers) {
      const r = await call(who, 'GET', '/v1/audit-events?limit=200');
      if (r.status !== 200) continue;
      mentions[who] = [...new Set(r.json.data.filter((x) => JSON.stringify(x).includes(T)).map((x) => `${x.tenant_id} ${x.action}`))];
      if (r.text.includes(S)) mentions[who].push('the facility');
    }
    // Two of them work for the service company. Its own log says that it asked this customer for access, and nothing about the facility or what is in it.
    check(
      'in the audit logs that they may read, this customer appears only where the service company asked for access',
      { 'energy.manager': ['ten_reap field.delegation.proposed'], operator: ['ten_reap field.delegation.proposed'], 'org.admin': [] },
      mentions,
    );
    const may = [];
    for (const [who, m, p, b] of [
      [OWN, 'POST', `/v1/energy/sites/${S}/reports`, { kind: 'performance', from: days[0], to: after }],
      [OWN, 'POST', '/v1/work-orders', { energySiteId: S, kind: 'corrective', title: 'x y z' }],
      [TECH, 'GET', `/v1/energy/sites/${S}/reports`],
      [TECH, 'GET', `/v1/energy/sites/${S}/performance`],
      [TECH, 'GET', `/v1/documents/${letter.json.id}/content`],
      [SVC, 'GET', `/v1/energy/report-revisions/${id2}/document`],
      ['s4.admin', 'GET', `/v1/energy/sites/${S}/performance`],
    ]) {
      const s = (await call(who, m, p, b)).status;
      if (s < 400) may.push(`${who} ${m} ${p}: ${s}`);
    }
    check('no role does what is not its work (7 attempts)', [], may);
    end();

    begin('The trail: who did what, in order, on both sides of the loss');
    const trail = [];
    let before = null;
    do {
      const r = await get(MGR, `/v1/audit-events?limit=200${before ? `&before=${before}` : ''}`);
      trail.push(...r.data);
      before = r.nextBefore;
    } while (before);
    trail.reverse();
    step.trail = trail.length;
    // Whoever opens the same page twice has read it once.
    const steps_ = (re) =>
      trail
        .filter((x) => re.test(x.action))
        .map((x) => x.action.split('.').at(-1))
        .filter((x, i, a) => x !== a[i - 1]);
    step.actions = [...new Set(trail.map((x) => x.action))];
    check(
      'the finding: shared with the order, read by the company, closed when its access ended, and never shared again without a decision',
      ['shared', 'read', 'unshared'],
      steps_(/^energy\.finding\./),
    );
    check(
      'the report, step by step',
      ['draft_created', 'submitted', 'approved', 'issued', 'disputed', 'revision_started', 'submitted', 'approved', 'issued', 'accepted'],
      steps_(/^energy\.report\.(?!revision_(html|csv))/),
    );
    check('access to the facility', ['proposed', 'approved', 'revoked', 'proposed', 'approved'], steps_(/^field\.delegation\./));
    const by = (a) => [...new Set(trail.filter((x) => x.action === `energy.report.${a}`).map((x) => x.actor_user_id))];
    check(
      'one person wrote and issued, another approved, a third answered for the customer',
      [1, 1, 1, 3, true],
      [
        by('draft_created').length,
        by('approved').length,
        by('disputed').length,
        new Set([...by('draft_created'), ...by('approved'), ...by('disputed')]).size,
        same(by('issued'), by('draft_created')) && same(by('accepted'), by('disputed')),
      ],
    );
    check(
      'every entry has a person and a time',
      true,
      trail.every((x) => x.actor_user_id && x.occurred_at),
    );
    check(
      'every file that was taken stands in the log with the person, and the one that broke off does not',
      [5, 1],
      (await sql(second, `SELECT count(*)::int AS n, count(DISTINCT actor_user_id)::int AS who FROM audit_events WHERE action='energy.import.csv' AND id > $1`, [firstEntry])).flatMap((x) => [x.n, x.who]),
    );
    // Every decision that was counted, against the entries of the restored database: which action, by whom, how often. An entry that is missing shows here.
    const wanted = {},
      found = {};
    for (const [a, who] of effort.flatMap((e) => (Array.isArray(e.proof) ? e.proof : []))) wanted[`${a} by ${who}`] = (wanted[`${a} by ${who}`] ?? 0) + 1;
    for (const x of await sql(
      second,
      `SELECT a.action, split_part(u.email, '@', 1) AS who, count(DISTINCT (a.target_id, a.correlation_id))::int AS n FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.id > $1 AND a.action = ANY($2) GROUP BY 1, 2`,
      [firstEntry, [...new Set(Object.keys(wanted).map((k) => k.split(' by ')[0]))]],
    ))
      found[`${x.action} by ${x.who}`] = x.n;
    const sorted = (o) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
    const inLog = effort.filter((e) => Array.isArray(e.proof)).length;
    check(`${inLog} decisions stand in the audit log, each with the person who took it`, sorted(wanted), sorted(found));
    check(
      'the others: two stand in the record of the comparison, and one nowhere: an access that ended just before the loss',
      [2, ['somebody leaves: their access ends']],
      [
        effort.filter((e) => e.kind === 'decide' && e.proof === COMPARISON).length,
        effort.filter((e) => e.kind === 'decide' && !Array.isArray(e.proof) && e.proof !== COMPARISON).map((e) => e.what),
      ],
    );
    const all = await entries(second),
      again = (await seal(url)).sealed;
    check('every entry since the restore is sealed as well, and both seals hold', [[true, 2], true], [(await verify()).slice(0, 2), again > 0 && sealed + again >= all]);
    end();
  } catch (e) {
    wrong++;
    step?.checks.push({ what: 'the rehearsal could not go on', expected: '—', actual: String(e?.message ?? e).slice(0, 500), ok: false });
    console.error(`  ✗ stopped: ${e?.stack ?? e}`);
  } finally {
    for (const x of [...running]) x.kill();
    await sql(first, `DROP ROLE IF EXISTS ${login}`).catch((e) => console.error(`the login ${login} could not be removed: ${e.message}`));
  }

  // ── The record ──
  const count = (f) => effort.filter(f).length,
    roles = [...new Set(effort.map((e) => e.role))],
    sec = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`),
    checks = steps.flatMap((s) => s.checks),
    troubles = [...new Set(effort.map((e) => e.because).filter(Boolean))];
  const record = {
    synthetic: true,
    at: new Date().toISOString(),
    node: process.version,
    postgres: (await sql(second, 'SHOW server_version'))[0].server_version,
    checks: { passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length },
    times,
    steps,
    effort,
  };
  writeFileSync(path.join(out, 'record.json'), JSON.stringify(record, null, 1));
  writeFileSync(
    path.join(out, 'record.md'),
    `# Fourteen-day review, rehearsed\n\nSYNTHETIC. ${record.at}. PostgreSQL ${record.postgres}, Node.js ${record.node}. ${record.checks.passed} checks as expected, ${record.checks.failed} not.\n\n| Step | Checks | Seconds of the machine |\n|---|---|---|\n${steps.map((s) => `| ${s.n} ${s.title} | ${s.checks.filter((c) => c.ok).length} of ${s.checks.length} | ${s.seconds ?? '—'} |`).join('\n')}\n\n**Loss and recovery:** backup ${sec(times.backup)}; from the loss to the first answer ${sec(times.recovery)} (database ${sec(times.restoreDatabase)}, files ${sec(times.restoreFiles)}, start ${sec(times.startApi)}). Lost: the work of ${sec(times.workLost)}, ${steps.find((s) => s.lost)?.lost.length ?? '—'} records, which were entered again by hand. A failed job ran again after ${sec(times.jobAgain)}.\n\n**What people did**\n\n| Role | Enters | Files | Reads | Decides |\n|---|---|---|---|---|\n${roles.map((r) => `| ${r} | ${['enter', 'file', 'read', 'decide'].map((k) => count((e) => e.role === r && e.kind === k)).join(' | ')} |`).join('\n')}\n| **all** | ${['enter', 'file', 'read', 'decide'].map((k) => count((e) => e.kind === k)).join(' | ')} |\n\n**What of it comes from a trouble**\n\n| Trouble | Actions |\n|---|---|\n${troubles.map((t) => `| ${t} | ${count((e) => e.because === t)} |`).join('\n')}\n| **all** | ${count((e) => e.because)} of ${effort.length} |\n\nHow long a person needs for these is not measured: a program did them.\n`,
  );
  console.log(`\n${record.checks.passed} checks as expected, ${record.checks.failed} not. The record: ${out}`);
  process.exit(wrong ? 1 : 0);
}

if (startedDirectly(import.meta.url)) await rehearse(process.argv.slice(2));
