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
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { ensureRuntimeLogin } from './db-runtime-login.mjs';
import { parseCsv, reconcile, sentence } from './pilot-reconcile.mjs';
import { ownGroup, startedDirectly, stopTree, tsxCommand } from './platform.mjs';

const pg = createRequire(import.meta.url)('pg');
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sql = async (url, text, params) => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
};
const tablesIn = async (url) =>
  (await sql(url, `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema')`))[0].n;

/** Why the rehearsal may not run here, or null. It invents people and data, so it only takes two databases of this computer that hold nothing, and a folder that holds nothing. */
export async function refusal(first, second, out, tables = tablesIn) {
  if (!first || !second) return 'usage: review-rehearsal.mjs <empty database> <second empty database> [--out <new folder>]';
  let urls;
  try {
    urls = [new URL(first), new URL(second)];
  } catch {
    return 'both databases are given as postgres:// addresses';
  }
  if (urls.some((u) => !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) || u.searchParams.has('host')))
    return 'only databases on this computer: this rehearsal invents people and data';
  if (urls[0].pathname === urls[1].pathname && (urls[0].port || '5432') === (urls[1].port || '5432'))
    return 'the two databases must be different: the second one receives the backup of the first';
  if (existsSync(out) && readdirSync(out).length) return `${out} is not empty: choose a new folder`;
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
    out = oi >= 0 && args[oi + 1] ? path.resolve(args[oi + 1]) : mkdtempSync(path.join(os.tmpdir(), 'tropos-review-'));
  const [first, second] = args.filter((_, i) => oi < 0 || (i !== oi && i !== oi + 1));
  const no = await refusal(first, second, out);
  if (no) {
    console.error(no);
    process.exit(2);
  }
  mkdirSync(out, { recursive: true });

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
  const does = (role, kind, what) => effort.push({ step: step.n, role, kind, what });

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
    objects = path.join(out, 'objects'),
    backups = path.join(out, 'backups'),
    running = new Set();
  let base = '';
  const sh = (cmd, a, env = {}) => execFileSync(cmd, a, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const cli = (url, what) => {
    const [c, a] = tsxCommand(['src/db/cli.ts', what]);
    execFileSync(c, a, {
      cwd: path.join(root, 'services/core-api'),
      env: { ...process.env, DATABASE_URL: url, TROPOS_ENV: 'development' },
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
          ...process.env,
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
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(130));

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
    NO_PORTAL = 10,
    missing = (i, q) => i === GAP && q >= 44 && q < 52; // two hours at noon of the fifth day are not in the file; on the eleventh the portal of the customer was down
  const file = (list, skip = missing) =>
    [
      'Timestamp,Generation (kWh)',
      ...list.flatMap((i) =>
        Array.from({ length: 96 }, (_, q) => (skip(i, q) ? null : `${days[i]} ${clock(q)},${lit(q) ? QUARTER(i).toFixed(4) : '0'}`)).filter(Boolean),
      ),
    ].join('\n') + '\n';
  const truth = days.reduce((a, _, i) => a + EXPECTED * share(i), 0),
    lost = 8 * QUARTER(GAP),
    S = 'esite_s4_packing',
    NAME = 'SYNTHETIC packing house';
  const MGR = 's4.manager',
    REV = 's4.reviewer',
    OWN = 's4.owner',
    SVC = 'service.manager',
    TECH = 'field.technician',
    SUP = 'field.supervisor',
    ADMIN = 'admin',
    T = 'ten_s4_customer';

  try {
    begin('A system of its own: schema, a login without special rights, an API and a worker');
    cli(first, 'migrate');
    cli(first, 'seed');
    const runtime = (u) => ensureRuntimeLogin(u, 'tropos_s4_runtime', runtimePassword);
    let url = await runtime(first);
    let api = await start('api', url, objects, false),
      worker = await start('worker', url, objects, true);
    base = `http://127.0.0.1:${api.port}`;
    const rights = (await sql(url, 'SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname=current_user'))[0];
    check('the login of the application has no special right', { rolsuper: false, rolbypassrls: false, rolcreaterole: false }, rights);
    end();

    begin('Intake: the customer, its people, the facility, and since when it runs');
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
    ]) {
      const i = await post('s4.admin', '/v1/invitations', { tenantId: T, email: mail(who), role });
      await must(null, 'POST', '/v1/invitations/accept', { token: i.token, displayName: `SYNTHETIC ${role}` });
      does('customer administrator', 'enter', `an invitation (${role})`);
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
    const l = await post(MGR, `/v1/energy/sites/${S}/legacy-commissioning`, {
      inServiceOn: '2025-03-01',
      statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.',
    });
    does('energy manager', 'enter', 'since when it runs, with the document that shows it');
    const letter = await call(
      MGR,
      'POST',
      `/v1/documents/upload?ownerType=energy_site&ownerId=${S}&kind=commissioning_report`,
      `%PDF-1.4\n% SYNTHETIC connection letter\n`,
      'application/pdf',
      'connection-letter.pdf',
    );
    does('energy manager', 'file', 'the letter that shows it');
    check('the letter is stored', 201, letter.status);
    const alone = (await call(MGR, 'POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' })).status;
    check('nobody confirms their own statement', true, alone >= 400, alone >= 400);
    await post(OWN, `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' });
    does('owner', 'decide', 'the date of service is confirmed');
    check('the facility counts as operating', 'operating', (await get(MGR, '/v1/energy/sites')).data.find((x) => x.id === S)?.lifecycle);
    end();

    begin('Readings of fourteen days: a forecast is refused, two files overlap, two hours are missing');
    const dry = (text) => must(MGR, 'POST', `/v1/energy/sites/${S}/import?dryRun=1`, text, 'text/csv'),
      bring = async (text) => {
        const d = await dry(text);
        does('energy manager', 'file', 'a file of the portal');
        does('energy manager', 'read', 'the check of the file before it is taken');
        return must(MGR, 'POST', `/v1/energy/sites/${S}/import?confirm=${d.validationToken}`, text, 'text/csv');
      };
    const forecast = await call(MGR, 'POST', `/v1/energy/sites/${S}/import?dryRun=1`, file([0]).replace('Generation (kWh)', 'Forecast generation (kWh)'), 'text/csv');
    does('energy manager', 'file', 'a file of the portal (a forecast, by mistake)');
    check(
      'a file of forecasts does not become generation',
      true,
      forecast.status >= 400 || (forecast.json?.report?.errors?.length ?? 0) > 0 || !forecast.json?.report?.intervals,
    );
    const f1 = await bring(file([0, 1, 2, 3, 4, 5, 6, 7])),
      f2 = await bring(file([7, 8, 9, 10, 11, 12, 13]));
    check('the first file: eight days without the two hours', 8 * 96 - 8, f1.written);
    check('the second file: the day that is in both is not written twice', [6 * 96, 96], [f2.written, f2.unchanged]);
    const kpi = async (who = MGR) => (await get(who, `/v1/energy/sites/${S}/performance?from=${days[0]}&to=${after}`)).kpis.find((k) => k.id === 'generation')?.value;
    near('generation of the fourteen days, without the two hours that nobody knows', truth - lost, await kpi(), 0.5);
    end();

    begin('Fourteen days against an independent meter: two are explained by a person');
    const reference =
        ['local_date,kwh', ...days.map((d, i) => `${d},${i === NO_PORTAL ? '' : (EXPECTED * share(i) * (1 + 0.008 * Math.sin(i * 2.3))).toFixed(2)}`)].join('\n') + '\n',
      exported = await must(MGR, 'GET', `/v1/energy/sites/${S}/intervals.csv?from=${days[0]}&to=${after}`);
    does('energy manager', 'file', 'the export of Tropos');
    does('customer', 'file', 'the daily values of the meter');
    const input = { tropos: parseCsv(exported), reference: parseCsv(reference), zone: 'America/Grenada', from: days[0] },
      open = reconcile(input);
    check('twelve days agree within 2 %, two are open', [12, 2], [open.within, open.open]);
    const explained = reconcile({
      ...input,
      explanations: [
        { local_date: days[GAP], explanation: 'SYNTHETIC: two hours are missing in the file', reviewer: 'engineer A' },
        { local_date: days[NO_PORTAL], explanation: 'SYNTHETIC: the portal was down', reviewer: 'engineer A' },
      ],
    });
    for (const i of [GAP, NO_PORTAL]) does('engineer', 'decide', `why ${days[i]} does not agree`);
    check('the comparison is met only with the two explanations', true, explained.met && !open.met);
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
        does('owner', 'decide', 'access of the service company');
        return d.id;
      };
    let delegation = await access();
    const order = await post(MGR, '/v1/work-orders', {
      energySiteId: S,
      kind: 'corrective',
      title: 'SYNTHETIC: low output, check on site',
      outputFinding: { lastDay: seen.lastDay, shareWith: 'ten_reap' },
    });
    does('energy manager', 'decide', 'the check on site, and that the service company may see the finding');
    const me = (await get(TECH, '/v1/me')).user.id,
      visit = (await post(SVC, '/v1/field/visits', { workOrderId: order.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: me })).id;
    does('service manager', 'enter', 'the visit and who goes');
    await post(TECH, `/v1/field/visits/${visit}/transition`, { action: 'accept' });
    does('technician', 'decide', 'the visit is accepted');
    const pkg = await get(TECH, `/v1/field/work-packages/${visit}`);
    check(
      'the technician reads why, and no amount',
      [true, false],
      [/62 % of the 1,540 kWh/.test(JSON.stringify(pkg.brief ?? (await get(TECH, `/v1/field/visits/${visit}/brief`)))), /EC\$|XCD|tariff/i.test(JSON.stringify(pkg))],
    );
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
      const self = (await decide(MGR, rv)).status;
      const r = await decide(REV, rv);
      if (r.status >= 300) throw new Error(`approval: ${r.status} ${r.text.slice(0, 300)}`);
      does('second reviewer', 'read', 'the whole report');
      does('second reviewer', 'decide', 'the report is approved');
      await post(MGR, `/v1/energy/report-revisions/${rv}/issue`);
      does('energy manager', 'decide', 'the report is issued');
      return self;
    };
    const self = await issue(draft.revisionId);
    check('nobody approves their own report', 403, self);
    const paper1 = (await doc(OWN, draft.revisionId, 'csv')).text,
      hash = (t) => createHash('sha256').update(t).digest('hex');
    const answer = async (rv, status, note) => {
      const d = await doc(OWN, rv);
      does('owner', 'read', 'the report');
      await post(OWN, `/v1/energy/report-revisions/${rv}/acknowledgements`, {
        status,
        format: 'html',
        artifactSha256: d.header('x-report-artifact-sha256'),
        ...(note ? { note } : {}),
      });
      does('owner', 'decide', `the report is ${status}`);
    };
    await answer(draft.revisionId, 'disputed', 'SYNTHETIC: two hours of the fifth day are missing; our meter has them.');
    check('the report says that readings are missing', true, /missing|incomplete|complete/i.test(paper1));
    end();

    begin('The backup, and work that is done after it');
    mkdirSync(backups, { recursive: true });
    let t0 = Date.now();
    sh('scripts/db-backup.sh', [backups], { DATABASE_URL: first });
    sh('scripts/objects-backup.sh', [backups], { OBJECT_STORAGE_DIR: objects });
    times.backup = Date.now() - t0;
    does('operator', 'enter', 'the backup (in operation: on a schedule)');
    const taken = Date.now();
    let n = 0;
    const op = (kind, payload, baseVersion) => ({
        opId: `op_s4_${Date.now().toString(36)}_${++n}`,
        kind,
        visitId: visit,
        payload,
        ...(baseVersion == null ? {} : { baseVersion }),
        createdAt: new Date().toISOString(),
      }),
      send = async (ops) => (await post(TECH, '/v1/field/sync', { protocol: 1, operations: ops })).results.map((x) => x.result),
      look = (text) => op('observation.create', { kind: 'defect', severity: 'high', text, recordedAt: new Date().toISOString() });
    const begins = op('visit.transition', { action: 'start' }, pkg.visit.version),
      dust = look('SYNTHETIC: thick dust on the lower rows');
    check('two records of the technician arrive', ['applied', 'applied'], await send([begins, dust]));
    does('technician', 'enter', 'the visit has begun');
    does('technician', 'enter', 'a defect');
    check('sent a second time, they are not recorded twice', ['duplicate', 'duplicate'], await send([begins, dust]));
    const offline = look('SYNTHETIC: a cracked connector at row 3');
    does('technician', 'enter', 'a second defect, without a connection');
    end();

    begin('The system is lost, and brought back from the backup into another database');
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
    let said = '';
    try {
      said = sh('scripts/db-restore.sh', [newest('.dump')], { TARGET_DATABASE_URL: second });
    } catch (e) {
      said = `${e.stdout}${e.stderr}`;
    }
    times.restoreDatabase = Date.now() - t0;
    check('every row, right and rule of the backup is there again', true, /VERIFIED: restored copy matches/.test(said));
    let t1 = Date.now();
    sh('scripts/objects-restore.sh', [newest('.tar.gz'), restored]);
    sh(process.execPath, ['scripts/backup-verify.mjs', second, restored]);
    times.restoreFiles = Date.now() - t1;
    does('operator', 'enter', 'the restore of the database');
    does('operator', 'enter', 'the restore of the files');
    does('operator', 'read', 'the result of both checks');
    // A fault on purpose for the next step: a right that the gateway monitor needs is missing when the worker starts.
    await sql(second, 'REVOKE UPDATE ON edge_gateway_signals FROM tropos_system');
    t1 = Date.now();
    url = await runtime(second);
    api = await start('api', url, restored, false);
    base = `http://127.0.0.1:${api.port}`;
    times.startApi = Date.now() - t1;
    times.recovery = Date.now() - lostAt;
    does('operator', 'decide', 'the system is opened again');
    // The lost database is still there, because this is a rehearsal: what it has and the restored one has not is what was lost.
    const held = async (u) => (await sql(u, 'SELECT op_id, kind FROM field_sync_operations ORDER BY op_id')).map((x) => `${x.op_id} ${x.kind}`),
      kept = await held(second);
    step.lost = (await held(first)).filter((x) => !kept.includes(x)).map((x) => x.split(' ')[1]);
    const since = sh('scripts/db-since.sh', [newest('.dump.manifest')], { DATABASE_URL: first });
    does('operator', 'read', 'what the runbook lists as missing');
    check('the tool of the runbook names them, by action and without content', [true, false], [/field\.visit\.start/.test(since), /thick dust/.test(since)]);
    check('exactly the two records from after the backup are lost', ['visit.transition', 'observation.create'], step.lost);
    times.workLost = lostAt - taken;
    check(
      'the report, the dispute and the order are there',
      [true, true],
      [(await get(OWN, `/v1/energy/sites/${S}/reports`)).data.length === 1, (await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs.length === 1],
    );
    check('the issued report is the same to the last character', hash(paper1), hash((await doc(OWN, draft.revisionId, 'csv')).text));
    const v0 = (await get(TECH, `/v1/field/visits/${visit}`)).visit;
    check('the visit is where the backup left it: accepted, not begun', 'accepted', v0.state);
    end();

    begin('A job that failed: seen, understood, run again');
    worker = await start('worker', url, restored, true);
    const dead = async () => (await get(ADMIN, '/v1/system/jobs?state=dead')).data.filter((j) => j.kind === 'edge.monitor');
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
    does('platform administrator', 'decide', 'the job runs again after the cause was removed');
    const state = async () => (await sql(second, 'SELECT state FROM jobs WHERE id=$1', [bad[0]?.id ?? 0]))[0]?.state;
    let now = '';
    for (let i = 0; i < 80 && now !== 'done'; i++) {
      now = await state();
      if (now !== 'done') await new Promise((r) => setTimeout(r, 250));
    }
    times.jobAgain = Date.now() - t1;
    check('it has succeeded', 'done', now);
    const chain = await get(ADMIN, '/v1/platform/audit/verify');
    check('the seals of the audit log hold after the restore', true, chain.ok);
    end();

    begin('On site: the lost records again, a phone without a connection, and access that is taken back meanwhile');
    const v1 = (await get(TECH, `/v1/field/visits/${visit}`)).visit;
    check(
      'the lost records are entered again by hand',
      ['applied', 'applied'],
      await send([op('visit.transition', { action: 'start' }, v1.version), look('SYNTHETIC: thick dust on the lower rows (entered again)')]),
    );
    does('technician', 'enter', 'the lost start of the visit again');
    does('technician', 'enter', 'the lost defect again');
    check('what the phone still held arrives by itself', ['applied'], await send([offline]));
    await post(OWN, `/v1/service-delegations/${delegation}/revoke`, { reason: 'SYNTHETIC: access ended by mistake' });
    does('owner', 'decide', 'access is taken back');
    const late = look('SYNTHETIC: noted after the access had ended');
    check('a record from after the end of the access is kept apart and applied nowhere', ['quarantined'], await send([late]));
    does('technician', 'enter', 'a record, without knowing that the access has ended');
    check(
      'the finding is closed to the technician at once',
      404,
      (await call(TECH, 'GET', `/v1/intelligence/evidence/energy.finding:${(await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs[0].findingId}`)).status,
    );
    const resolved = await post(SUP, `/v1/field/sync/exceptions/${late.opId}/resolve`, { resolution: 'discarded', note: 'SYNTHETIC: the customer was told' });
    does('field supervisor', 'decide', 'what becomes of the record that came too late');
    check('a decision about it applies nothing', false, resolved.applied);
    // The visit belonged to the access that has ended. A new access does not revive it: the work goes on in a visit of its own.
    delegation = await access();
    const second_ = await call(SVC, 'POST', '/v1/field/visits', {
      workOrderId: order.id,
      activity: 'corrective_maintenance',
      providerTenantId: 'ten_reap',
      assigneeUserId: me,
    });
    check('with a new access a new visit is possible', 201, second_.status);
    const v2 = second_.json.id;
    does('service manager', 'enter', 'a new visit');
    await post(TECH, `/v1/field/visits/${v2}/transition`, { action: 'accept' });
    const w2 = (await get(TECH, `/v1/field/work-packages/${v2}`)).visit.version;
    const forV2 = (o) => ({ ...o, visitId: v2 });
    check(
      'the work is recorded',
      ['applied', 'applied', 'applied'],
      await send([
        forV2(op('visit.transition', { action: 'start' }, w2)),
        forV2(op('measurement.create', { parameter: 'dc_string_voltage', value: 640.2, unit: 'V', provenance: 'manual', observedAt: new Date().toISOString() })),
        forV2(look('SYNTHETIC: modules cleaned, connector exchanged')),
      ]),
    );
    for (const x of ['the visit has begun', 'a measurement', 'what was done']) does('technician', 'enter', x);
    const w3 = (await get(TECH, `/v1/field/visits/${v2}`)).visit.version;
    check('the record is sent', ['applied'], await send([forV2(op('visit.transition', { action: 'submit' }, w3))]));
    check('the technician does not check the own record', 403, (await call(TECH, 'POST', `/v1/field/visits/${v2}/transition`, { action: 'verify' })).status);
    await post(SUP, `/v1/field/visits/${v2}/transition`, { action: 'verify', note: 'SYNTHETIC: complete' });
    does('field supervisor', 'read', 'the record of the visit');
    does('field supervisor', 'decide', 'the record is complete');
    end();

    begin('The correction: the two hours arrive, a second revision, and the first one stays as it was');
    const patch = await bring(file([GAP], (i, q) => !(q >= 44 && q < 52)));
    check('eight quarter hours are added', 8, patch.written);
    near('generation is now the whole of the fourteen days', truth, await kpi(), 0.5);
    const listed = (await get(MGR, `/v1/energy/sites/${S}/reports`)).data[0];
    check('the people who prepare reports are told', true, Boolean(listed.readingsChangedAt));
    check('the customer is not: the report is what was issued', null, (await get(OWN, `/v1/energy/sites/${S}/reports`)).data[0].readingsChangedAt);
    const rv2 = await post(MGR, `/v1/energy/reports/${draft.id}/revisions`, { reason: 'SYNTHETIC: the two missing hours of the fifth day arrived after the issue.' }),
      id2 = rv2.revisionId ?? rv2.id;
    does('energy manager', 'enter', 'the reason of the correction');
    await issue(id2);
    await answer(id2, 'accepted');
    const paper2 = (await doc(OWN, id2, 'csv')).text;
    check(
      'the first report is unchanged, the second is another',
      [hash(paper1), true],
      [hash((await doc(OWN, draft.revisionId, 'csv')).text), hash(paper2) !== hash(paper1)],
    );
    near('the first report says what was known then', truth - lost, generationIn(paper1), 0.1);
    near('the second says the whole', truth, generationIn(paper2), 0.1);
    end();

    begin('The follow-up: the order is closed, and nothing is called recovered');
    await post(MGR, `/v1/work-orders/${order.id}/state`, { state: 'done', findings: 'SYNTHETIC: modules cleaned, connector exchanged' });
    does('energy manager', 'decide', 'the order is closed with what was done');
    const fin = (await get(MGR, `/v1/energy/sites/${S}/output-check`)).jobs[0];
    check('the work is completed, the recovery is not known', ['completed', 'unknown'], [fin.work.state, fin.recovery.state]);
    step.note =
      'Whether the output recovered can be judged after seven whole days with readings. A rehearsal cannot let them pass; the judgement itself is tested with a moved clock (docs/119 §4).';
    check('the service company cannot open the finding any more', 404, (await call(TECH, 'GET', `/v1/intelligence/evidence/energy.finding:${fin.findingId}`)).status);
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
      `/v1/field/visits/${v2}`,
      `/v1/intelligence/evidence/energy.current:${S}`,
      `/v1/intelligence/evidence/energy.finding:${fin.findingId}`,
    ];
    let refused = 0;
    const got = [];
    for (const who of ['energy.manager', 'facilities', 'host', 'operator', 'driver.demo', 'org.admin', ADMIN])
      for (const p of paths) {
        const s = (await call(who, 'GET', p)).status;
        if (s === 404 || s === 403) refused++;
        else got.push(`${who} ${p}: ${s}`);
      }
    check(`${7 * paths.length} requests of people of other organisations, and of the platform administrator, are refused`, [7 * paths.length, []], [refused, got]);
    const may = [];
    for (const [who, m, p, b] of [
      [OWN, 'POST', `/v1/energy/sites/${S}/reports`, { kind: 'performance', from: days[0], to: after }],
      [OWN, 'POST', '/v1/work-orders', { energySiteId: S, kind: 'corrective', title: 'x y z' }],
      [TECH, 'GET', `/v1/energy/sites/${S}/reports`],
      [TECH, 'GET', `/v1/energy/sites/${S}/performance`],
      [SVC, 'GET', `/v1/energy/report-revisions/${id2}/document`],
      ['s4.admin', 'GET', `/v1/energy/sites/${S}/performance`],
    ]) {
      const s = (await call(who, m, p, b)).status;
      if (s < 400) may.push(`${who} ${m} ${p}: ${s}`);
    }
    check('no role does what is not its work (6 attempts)', [], may);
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
    const names = trail.map((x) => x.action);
    step.trail = trail.length;
    const steps_ = (re) => trail.filter((x) => re.test(x.action)).map((x) => x.action.split('.').at(-1));
    step.actions = [...new Set(names)];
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
    check('the seals hold at the end', true, (await get(ADMIN, '/v1/platform/audit/verify')).ok);
    end();
  } catch (e) {
    wrong++;
    step?.checks.push({ what: 'the rehearsal could not go on', expected: '—', actual: String(e?.message ?? e).slice(0, 500), ok: false });
    console.error(`  ✗ stopped: ${e?.stack ?? e}`);
  } finally {
    for (const x of [...running]) x.kill();
  }

  // ── The record ──
  const count = (f) => effort.filter(f).length,
    roles = [...new Set(effort.map((e) => e.role))],
    sec = (ms) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)} s`),
    checks = steps.flatMap((s) => s.checks);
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
    `# Fourteen-day review, rehearsed\n\nSYNTHETIC. ${record.at}. PostgreSQL ${record.postgres}, Node.js ${record.node}. ${record.checks.passed} checks as expected, ${record.checks.failed} not.\n\n| Step | Checks | Seconds of the machine |\n|---|---|---|\n${steps.map((s) => `| ${s.n} ${s.title} | ${s.checks.filter((c) => c.ok).length} of ${s.checks.length} | ${s.seconds ?? '—'} |`).join('\n')}\n\n**Loss and recovery:** backup ${sec(times.backup)}; from the loss to the first answer ${sec(times.recovery)} (database ${sec(times.restoreDatabase)}, files ${sec(times.restoreFiles)}, start ${sec(times.startApi)}). Lost: the work of ${sec(times.workLost)}, ${steps.find((s) => s.lost)?.lost.length ?? '—'} records, which were entered again by hand. A failed job ran again after ${sec(times.jobAgain)}.\n\n**What people did**\n\n| Role | Enters | Files | Reads | Decides |\n|---|---|---|---|---|\n${roles.map((r) => `| ${r} | ${['enter', 'file', 'read', 'decide'].map((k) => count((e) => e.role === r && e.kind === k)).join(' | ')} |`).join('\n')}\n| **all** | ${['enter', 'file', 'read', 'decide'].map((k) => count((e) => e.kind === k)).join(' | ')} |\n\nHow long a person needs for these is not measured: a program did them.\n`,
  );
  console.log(`\n${record.checks.passed} checks as expected, ${record.checks.failed} not. The record: ${out}`);
  process.exit(wrong ? 1 : 0);
}

if (startedDirectly(import.meta.url)) await rehearse(process.argv.slice(2));
