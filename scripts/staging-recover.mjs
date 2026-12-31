// C.10.8, rehearsal only: the way back. `node scripts/staging-rehearsal.mjs recover` (docs/58 §3, docs/42).
//
// The backup scripts that an operator uses, against the running rehearsal; then a NEW database server and an empty bucket, set up as
// at the provider; the restoration; and the same release started on the copy. The copy is compared with the original in three ways: every
// table by its content, every stored file by its hash, and what a customer and a stranger get from the API.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PG = 'postgres:16-alpine@sha256:a0aa83bb6b608d6d3471e79745b6be0fd25f09d1ae6a2ad87bb4b0074816ffbf', AWS = 'amazon/aws-cli@sha256:fb403a66a6ff9d8b166a20c18e6904b04aa25fcf8f27ce748752dcffece394f7';
export const RESTORED = 'tropos-rehearsal-restored', RESTORED_BUCKET = 'tropos-rehearsal-restored';

export async function recover(c) { // c: what scripts/staging-rehearsal.mjs lends (its settings, its helpers)
  const { state: s, dir, say, stop, outside, bucket } = c, problems = [], t0 = Date.now(), secs = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;
  const out = path.join(dir, 'backups'), url = (login, pw, host) => `postgres://${login}:${pw}@${host}.rehearsal.example.invalid:5432/tropos?sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`;
  const env = { PG_DOCKER_IMAGE: PG, AWS_DOCKER_IMAGE: AWS, TOOL_DOCKER_ARGS: `--network tropos-rehearsal-outside -v ${dir}/ca.crt:/run/secrets/pg-ca.crt:ro -e AWS_CA_BUNDLE=/run/secrets/pg-ca.crt`, S3_ENDPOINT: 'https://s3.rehearsal.example.invalid', AWS_ACCESS_KEY_ID: s.secrets.s3Id, AWS_SECRET_ACCESS_KEY: s.secrets.s3Key };
  const script = (name, args, more) => { const r = spawnSync('bash', [`scripts/${name}`, ...args], { encoding: 'utf8', maxBuffer: 64 << 20, env: { ...c.shell(), ...env, ...more } }); if (r.status) stop(`${name} failed:\n${(r.stdout + r.stderr).trim().split('\n').slice(-10).join('\n')}`); return r.stdout.trim().replaceAll(`${out}/`, ''); };
  const newest = (end) => path.join(out, readdirSync(out).filter((n) => n.endsWith(end)).sort().at(-1));

  /** The second server, bucket and system belong to the rehearsal alone; an earlier `recover` may have left them. */
  const clear = () => { writeFileSync(path.join(dir, 'restored.env'), readFileSync(path.join(dir, 'staging.env'), 'utf8'), { mode: 0o600 }); c.restored(['down', '-v', '--remove-orphans', '-t', '5'], { allowFail: true }); outside(['--profile', 'restore', 'rm', '-sfv', 'postgres-restored'], { allowFail: true }); rmSync(out, { recursive: true, force: true }); rmSync(path.join(dir, 'restored.env'), { force: true });
    spawnSync('docker', ['run', '--rm', ...env.TOOL_DOCKER_ARGS.split(' '), '-e', 'AWS_ACCESS_KEY_ID', '-e', 'AWS_SECRET_ACCESS_KEY', '-e', 'AWS_REGION=us-east-1', AWS, '--endpoint-url', env.S3_ENDPOINT, 's3', 'rb', `s3://${RESTORED_BUCKET}`, '--force'], { env: { ...c.shell(), AWS_ACCESS_KEY_ID: s.secrets.s3AdminId, AWS_SECRET_ACCESS_KEY: s.secrets.s3AdminKey }, stdio: 'ignore' }); };
  clear();

  // Two customers with something of their own: readings, a file, a decision.
  const people = c.peopleNow(), [A, B] = people.people;
  const ask = (project, token, p, init = {}) => c.inApi(project, token, p, init);
  for (const [who, kwh] of [[A, 1.5], [B, 0.8]]) {
    const csv = ['timestamp,generation_kwh', ...Array.from({ length: 96 }, (_, i) => `2025-06-10 ${String(i >> 2).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')},${(i >= 24 && i < 72 ? kwh : 0).toFixed(2)}`)].join('\n') + '\n';
    const r = ask('live', who.token, `/v1/energy/sites/${who.site}/import?interval=15&mode=interval`, { method: 'POST', type: 'text/csv', body: csv }); if (r.status >= 300) stop(`the synthetic import got ${r.status}`);
    const d = ask('live', who.token, `/v1/documents/upload?ownerType=energy_site&ownerId=${who.site}&kind=commissioning_report`, { method: 'POST', type: 'application/pdf', name: 'recover.pdf', body: `%PDF-1.4\n% SYNTHETIC ${who.site}\n%%EOF\n` }); if (d.status !== 201) stop(`the synthetic upload got ${d.status}`); who.doc = d.json.id;
  }

  say('1 · backup, while the system runs'); mkdirSync(out, { recursive: true, mode: 0o700 }); let t = Date.now();
  say(`    ${script('db-backup.sh', [out], { DATABASE_URL: url('tropos_owner', s.secrets.dbOwner, 'pg') })}`);
  say(`    ${script('objects-backup.sh', [out], { S3_BUCKET: 'tropos-rehearsal' })}`); const backup = secs(t);
  const later = ask('live', A.token, `/v1/documents/upload?ownerType=energy_site&ownerId=${A.site}&kind=commissioning_report`, { method: 'POST', type: 'application/pdf', name: 'later.pdf', body: '%PDF-1.4\n% SYNTHETIC after the backup\n%%EOF\n' }).json.id;

  say('2 · a new database server and an empty bucket, as at the provider'); t = Date.now();
  outside(['--profile', 'restore', 'up', '-d', '--quiet-pull', 'postgres-restored']);
  // Over TCP: a new container first runs a server for its set-up, which answers on the socket only and is stopped again a moment later.
  await c.until('the second database', 60, () => outside(['exec', '-T', 'postgres-restored', 'pg_isready', '-h', '127.0.0.1', '-U', 'provider_root'], { allowFail: true }).status === 0);
  const admin = (args, input, user = 'provider_admin') => outside(['exec', '-T', 'postgres-restored', 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', user, ...args], input ? { input } : {}).stdout.trim();
  admin(['-d', 'postgres', '-q', '-c', 'CREATE ROLE provider_admin LOGIN CREATEROLE CREATEDB'], undefined, 'provider_root'); // no superuser, as at a provider (C.11A)
  admin(['-d', 'postgres', '-v', `owner_password=${s.secrets.dbOwner}`, '-v', `runtime_password=${s.secrets.dbRuntime}`, '-q', '-f', '-'], readFileSync('deploy/managed-db-setup.sql', 'utf8'));
  if (bucket(s, RESTORED_BUCKET).status) stop('the second bucket could not be made');

  say('3 · restoration'); t = Date.now(); const dump = newest('.dump'), target = url('tropos_owner', s.secrets.dbOwner, 'pg-restored');
  const restored = script('db-restore.sh', [dump], { TARGET_DATABASE_URL: target, TROPOS_IMAGE: s.image }); say(`    ${restored.split('\n').find((l) => l.startsWith('VERIFIED'))}`);
  say(`    ${script('objects-restore.sh', [newest('.tar.gz'), `s3://${RESTORED_BUCKET}`], { S3_SERVER_SIDE_ENCRYPTION: 'AES256' }).replace(/restored to .* \(/, 'restored (')}`);

  say('4 · the same release on the copy');
  writeFileSync(path.join(dir, 'restored.env'), readFileSync(path.join(dir, 'staging.env'), 'utf8').replaceAll('@pg.rehearsal.', '@pg-restored.rehearsal.').replace(/^S3_BUCKET=.*$/m, `S3_BUCKET="${RESTORED_BUCKET}"`), { mode: 0o600 });
  c.restored(['up', '-d', '--no-deps', 'api', 'clamav']);
  await c.until('the restored system ready', 90, () => ask('restored', null, '/readyz').json?.status === 'ready'); const back = secs(t);
  await c.until('the scanner of the restored system', 120, () => c.restored(['exec', '-T', 'api', 'node', '-e', "require('net').connect(3310, 'clamav').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"], { allowFail: true }).status === 0);
  const verify = c.restored(['exec', '-T', 'api', 'node', 'services/core-api/dist/cli.mjs', 'verify'], { allowFail: true }).stdout, failed = [...verify.matchAll(/^FAIL .*$/gm)].map((m) => m[0].replace(/\s+/g, ' '));
  const files = c.restored(['exec', '-T', 'api', 'node', 'services/core-api/dist/cli.mjs', 'documents-verify'], { allowFail: true }); say(`    ${files.stdout.trim().split('\n')[0]}`); if (files.status) problems.push(files.stdout.trim());
  problems.push(...failed);

  say('4b · closed to everybody but the platform administrator, until the restored system is accepted (Stage 5.1)');
  const since = script('db-since.sh', [`${dump}.manifest`], { DATABASE_URL: url('tropos_owner', s.secrets.dbOwner, 'pg') }), reference = since.match(/^Reference of this list: ([0-9a-f]{64})$/m)?.[1];
  const admin_ = c.identity(c.adminEmail), says = (what, want, got) => { if (JSON.stringify(want) !== JSON.stringify(got)) problems.push(`${what}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`); };
  for (const who of [A, B]) { who.fresh = c.identity(who.email); says('a customer before the acceptance', [503, 'recovery_mode'], (({ status, json }) => [status, json?.error?.code])(ask('restored', who.fresh, '/v1/energy/sites'))); }
  says('readiness', true, ask('restored', null, '/readyz').json?.recovery);
  const view = ask('restored', admin_, '/v1/platform/recovery').json;
  const accept = (items) => ask('restored', admin_, '/v1/platform/recovery/accept', { method: 'POST', type: 'application/json', body: JSON.stringify({ recoveryId: view?.restoration?.id ?? '', oldDatabase: 'read', listSha256: reference, items, understood: true }) }).status;
  const answers = Object.fromEntries((view?.items ?? []).map((i) => [i.key, { outcome: 'reconciled', note: 'SYNTHETIC: looked at by the list of the old database' }]));
  says('an acceptance without its points', 400, accept({})); says('the acceptance', 200, accept(answers));
  for (const who of [A, B]) says('a session of the lost system', 401, ask('restored', who.token, '/v1/me').status);

  say('5 · what people get from it');
  let same = 0; const keep = (j) => JSON.stringify(j, (k, v) => (['generatedAt', 'asOf', 'now', 'correlationId'].includes(k) ? undefined : v));
  for (const who of [A, B]) for (const p of [`/v1/energy/sites?from=2025-06-01&to=2025-06-30`, `/v1/energy/sites/${who.site}?bucket=hour`, `/v1/energy/sites/${who.site}/performance?from=2025-06-09&to=2025-06-12`, `/v1/energy/sites/${who.site}/report?from=2025-06-01&to=2025-06-30&format=csv`, `/v1/energy/devices?energySiteId=${who.site}`]) {
    const x = ask('live', who.token, p), y = ask('restored', who.fresh, p); if (x.status === 200 && y.status === 200 && keep(x.json ?? x.text) === keep(y.json ?? y.text)) same++; else problems.push(`${p.replace(who.site, '…')}: ${x.status} and ${y.status}${x.status === y.status ? ', different answers' : ''}`);
  }
  for (const who of [A, B]) if (ask('restored', who.fresh, `/v1/documents/${who.doc}/content`).status !== 200) problems.push('a file cannot be opened');
  const stranger = [`/v1/energy/sites/${A.site}`, `/v1/documents/${A.doc}/content`].map((p) => ask('restored', B.fresh, p).status); if (stranger.some((x) => x !== 404)) problems.push(`the other customer gets ${stranger.join(' and ')}`);
  const lost = ask('restored', A.fresh, `/v1/documents/${later}/content`).status; if (lost !== 404) problems.push(`a file of after the backup is there: ${lost}`);
  const audit = ask('restored', admin_, '/v1/platform/audit/verify').json; if (!audit || audit.ok === false || audit.brokenSealId) problems.push('the audit chain is broken');
  if (!since.includes(later)) problems.push('the list of what is missing does not name the later file');
  writeFileSync(path.join(dir, 'evidence', 'since-the-backup.txt'), since + '\n');

  const size = statSync(dump).size, rows = restored.match(/VERIFIED.*?(\d+) tables, (\d+) rows/);
  clear();
  const good = !problems.length, copy = `${rows[1]} tables and ${rows[2]} rows the same by content, ${files.stdout.match(/(\d+) files read/)?.[1]} files with the hash of their upload; backup in ${backup} (${(size / 1024).toFixed(0)} KB)`;
  say(good ? `recovered on a new server in ${back} (backup ${backup}, whole rehearsal ${secs(t0)})` : `NOT as expected:\n  - ${problems.join('\n  - ')}`);
  return { good, inside: { backup: { ok: good, actual: `${copy}${good ? '' : `; ${problems.join('; ')}`}` },
    recovery: { ok: good, actual: `restored on a new database server and into an empty bucket, and the same release ready on it ${back} after the start; closed to the customers until a platform administrator had accepted it, and the sessions of before are worth nothing; ${same} answers for two customers are the same, the other customer gets 404, the audit chain is whole; what was recorded after the backup is missing and is listed${good ? '' : `; ${problems.join('; ')}`}` } } };
}
