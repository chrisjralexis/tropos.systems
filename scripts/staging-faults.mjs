#!/usr/bin/env node
// C.10.8, rehearsal only: what happens when a part of private staging fails, and what comes back by itself. Started by
// `node scripts/staging-rehearsal.mjs faults [--only F1,F6]` against the running rehearsal (docs/58 §7).
//
// Each scenario breaks ONE thing in the way it really breaks (a process killed, a network that no longer answers, a service that is
// gone), keeps asking the way people do, repairs only what an operator would repair, and records what was seen: how long people
// were affected, what they were told, whether anything was lost or written twice, and who was alerted.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startedDirectly } from './platform.mjs';

const E = process.env, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), secs = (ms) => `${(ms / 1000).toFixed(1)} s`;
const OPS = E.FAULTS_OPS, ALERTS = E.FAULTS_ALERTS, IMAGE = E.FAULTS_IMAGE, P = E.FAULTS_PROJECT, [CMD, ...COMPOSE] = (E.FAULTS_COMPOSE ?? 'docker compose').split(' ');
const people = E.FAULTS_PEOPLE ? JSON.parse(E.FAULTS_PEOPLE) : { people: [{}] }, A = people.people[0];
const sh = (cmd, args, o = {}) => spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20, ...o });
const docker = (...a) => { const r = sh('docker', a); if (r.status) throw new Error(`docker ${a.slice(0, 3).join(' ')}: ${r.stderr.trim().slice(-200)}`); return r.stdout.trim(); };
const compose = (args, o) => sh(CMD, [...COMPOSE, ...args], o), box = (n) => `${P}-${n}-1`, out = (n) => `${P}-outside-${n}-1`;
const psql = (sql) => docker('exec', out('postgres'), 'psql', '-X', '-U', 'provider_admin', '-d', 'tropos', '-qtA', '-c', sql);
const started = (n) => docker('inspect', '--format', '{{.State.StartedAt}}', n), logs = (n, since) => { const r = sh('docker', ['logs', '--since', since, n]); return r.stdout + r.stderr; };

async function ask(p, { method = 'GET', token = A.token, body, headers = {}, ms = 75_000 } = {}) {
  const t = Date.now();
  try {
    const r = await fetch(`${OPS}${p}`, { method, body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, signal: AbortSignal.timeout(ms) }), text = await r.text(); let json; try { json = JSON.parse(text); } catch { /* a page */ }
    return { status: r.status, json, text, took: Date.now() - t };
  } catch (e) { return { status: 0, text: e.cause?.code ?? e.name, took: Date.now() - t }; }
}
const upload = (name, key) => ask(`/api/v1/documents/upload?ownerType=energy_site&ownerId=${A.site}&kind=commissioning_report`, { method: 'POST', headers: { 'content-type': 'application/pdf', 'x-filename': `${name}.pdf`, ...(key ? { 'idempotency-key': key } : {}) }, body: `%PDF-1.4\n% SYNTHETIC ${name} ${Math.random()}\n%%EOF\n` });
const alerts = async () => (await (await fetch(`${ALERTS}/alerts`)).json()).data.map((a) => a.body.key);
const until = async (f, s) => { const end = Date.now() + s * 1000, t = Date.now(); for (;;) { const v = await f().catch(() => null); if (v) return { v, took: Date.now() - t }; if (Date.now() > end) return null; await sleep(500); } };

/** Two people who keep looking, about three times in two seconds, while something is broken and while it is repaired. They do not wait for
 *  an answer before they look again, and an answer that takes longer than ten seconds is no answer for a person. */
const PATIENCE = 10_000;
function lookers() {
  const seen = []; let on = true;
  const loop = async (kind, p, token, every, good) => {
    const open = new Set();
    while (on) { const t = Date.now(), one = ask(p, { token }).then((r) => { open.delete(one); if (r.status !== 429) seen.push({ kind, t, ok: good(r) && r.took < PATIENCE, status: r.status, took: r.took, code: good(r) ? 'only after a long wait' : r.json?.error?.code ?? r.json?.reason ?? r.json?.status ?? r.text.replace(/<[^>]*>/g, ' ').trim().slice(0, 30) }); }); open.add(one); await sleep(every); }
    await Promise.all(open);
  };
  const all = [loop('ready', '/api/readyz', null, 1300, (r) => r.json?.status === 'ready' || r.json?.reason === 'shutting down'), loop('read', `/api/v1/energy/sites/${A.site}`, A.token, 1300, (r) => r.status === 200)];
  return { seen, stop: async () => { on = false; await Promise.all(all); return seen; } };
}
/** Break, wait, repair; then until everything has worked for five seconds. */
async function broken({ fault, hold, act, repair, within = 90 }) {
  const look = lookers(); await sleep(2000); const t0 = Date.now(); await fault(); const extra = act ? await act() : undefined; await sleep(Math.max(0, hold * 1000 - (Date.now() - t0)));
  const t1 = Date.now(); if (repair) await repair(); const done = Date.now();
  const good = () => { const last = look.seen.filter((s) => s.t > Date.now() - 5000); return last.length > 5 && last.every((s) => s.ok); };
  const back = await until(async () => Date.now() > done + 5000 && good(), within); const seen = await look.stop();
  const bad = seen.filter((s) => !s.ok && s.t > t0 - 100), lastBad = bad.length ? Math.max(...bad.map((s) => s.t + s.took)) : null, by = {}; for (const s of bad) { const k = `${s.kind} ${s.status} ${s.code}`; by[k] = (by[k] ?? 0) + 1; }
  return { extra, asked: seen.length, failed: bad.length, by, back: !!back, affected: bad.length ? lastBad - bad[0].t : 0, afterRepair: lastBad && lastBad > t1 ? lastBad - t1 : 0, slowest: Math.max(0, ...bad.map((s) => s.took)) };
}
const told = (r) => (r.failed ? `${r.failed} of ${r.asked} requests failed over ${secs(r.affected)} (${Object.entries(r.by).map(([k, n]) => `${n} × ${k}`).join(', ')}); longest wait ${secs(r.slowest)}; everything worked again ${secs(r.afterRepair)} after the repair` : `${r.asked} requests, none failed`);
const jobs = () => psql(`SELECT string_agg(state||' '||n, ', ' ORDER BY state) FROM (SELECT state, count(*) n FROM jobs GROUP BY state) x`);
/** An image made from the running one, with one more migration in it. Never pushed anywhere. */
const imageWith = (tag, file, sql) => { const r = sh('docker', ['build', '-q', '-t', `tropos-rehearsal-fault:${tag}`, '-'], { input: `FROM ${E.FAULTS_IMAGE_NAME}\nCOPY <<'SQL' /app/database/migrations/${file}\n${sql}\nSQL\n` }); if (r.status) throw new Error(r.stderr.slice(-300)); return `tropos-rehearsal-fault@${docker('image', 'inspect', '--format', '{{.Id}}', `tropos-rehearsal-fault:${tag}`)}`; };
/** A process that dies, as after a crash or a lack of memory. `docker kill` would count as stopped by a person, and nothing would start again. */
const dies = (n) => docker('run', '--rm', '--network', 'none', '--pid=host', '--user', '0', '--entrypoint', '/nodejs/bin/node', IMAGE, '-e', `process.kill(${docker('inspect', '--format', '{{.State.Pid}}', n)},'SIGKILL')`);

export const FAULTS = [
  { id: 'F1', title: 'The database does not answer (network)', expected: 'an honest "not available" within seconds, not a page that waits; no restart needed; an alert', run: async () => {
    const was = started(box('api')), r = await broken({ hold: 20, fault: () => docker('pause', out('postgres')), repair: () => docker('unpause', out('postgres')) });
    return { problems: [...(r.back ? [] : ['did not come back by itself']), ...(started(box('api')) === was ? [] : ['the API was restarted']), ...(r.slowest > 40_000 ? [`a request waited ${secs(r.slowest)}`] : [])], seen: told(r) };
  } },
  { id: 'F2', title: 'The database restarts', expected: 'short interruption, comes back by itself, nothing half-written', run: async () => {
    const was = started(box('api')), r = await broken({ hold: 5, fault: () => docker('restart', '-t', '2', out('postgres')) });
    return { problems: [...(r.back ? [] : ['did not come back by itself']), ...(started(box('api')) === was ? [] : ['the API was restarted'])], seen: told(r) };
  } },
  { id: 'F3', title: 'One of the two API copies dies', expected: 'the other one goes on; the dead one starts again by itself', run: async () => {
    const was = started(box('api')), r = await broken({ hold: 15, fault: () => dies(box('api')) }), again = await until(async () => started(box('api')) !== was, 30);
    return { problems: [...(r.back && again ? [] : ['the dead copy did not start again']), ...(r.failed > 2 ? [`${r.failed} requests failed`] : [])], seen: `${told(r)}; the copy was started again by Docker` };
  } },
  { id: 'F4', title: 'The worker dies while it works', expected: 'starts again by itself, takes up what was waiting, does nothing twice', run: async () => {
    const was = started(box('worker')), before = jobs(), r = await broken({ hold: 10, fault: () => dies(box('worker')) }), again = await until(async () => started(box('worker')) !== was, 60);
    const work = await until(async () => psql(`SELECT count(*) FROM jobs WHERE state='done' AND updated_at > '${started(box('worker'))}'`) > 0, 90), twice = psql('SELECT count(*) FROM (SELECT dedupe_key FROM jobs WHERE dedupe_key IS NOT NULL GROUP BY dedupe_key HAVING count(*) > 1) x');
    return { problems: [...(again ? [] : ['did not start again']), ...(work ? [] : ['no job was done after the restart']), ...(twice === '0' ? [] : [`${twice} jobs exist twice`]), ...(r.failed ? ['people were affected'] : [])], seen: `${told(r)}; jobs before: ${before}; after: ${jobs()}` };
  } },
  { id: 'F5', title: 'The worker stays away', expected: 'people go on working; somebody is alerted although the worker itself raises most alerts', run: async () => {
    // The API copies look every minute; the worker counts as away after three. The clock is not turned: its last sign of life is moved.
    const before = (await alerts()).filter((k) => k === 'health.worker').length, r = await broken({ hold: 3, fault: () => { docker('stop', '-t', '5', box('worker')); psql(`UPDATE jobs SET updated_at = updated_at - interval '10 minutes' WHERE kind='monitor.check' AND state='done'`); } });
    const heard = await until(async () => (await alerts()).filter((k) => k === 'health.worker').length > before, 150); docker('start', box('worker'));
    const health = (await ask('/api/v1/system/health', { token: people.admin })).json; const line = health?.checks?.find((c) => c.name === 'worker')?.detail;
    return { problems: [...(heard ? [] : ['nobody was alerted']), ...(r.failed ? ['people were affected'] : [])], seen: `${told(r)}; ${heard ? `alert after ${secs(heard.took)}` : 'no alert'}; health page: ${line}` };
  } },
  { id: 'F6', title: 'The malware scanner stops', expected: 'an upload is available to nobody until it has been scanned; it is scanned when the scanner is back; nothing else stops', run: async () => {
    let doc; const r = await broken({ hold: 5, within: 60, fault: () => docker('stop', '-t', '5', box('clamav')), act: async () => { doc = await upload('scanner-away'); return ask(`/api/v1/documents/${doc.json?.id}/content`); }, repair: () => docker('start', box('clamav')) });
    const id = doc.json?.id, free = id ? await until(async () => psql(`SELECT state FROM documents WHERE id='${id}'`) === 'stored', 150) : null, open = free ? await ask(`/api/v1/documents/${id}/content`) : null;
    return { inside: 'scanner_stopped', problems: [...(doc.status === 201 && doc.json.state === 'quarantined' ? [] : [`the upload got ${doc.status} ${doc.json?.state}`]), ...(r.extra.status >= 400 ? [] : [`the file could be opened: ${r.extra.status}`]), ...(free && open.status === 200 ? [] : ['it was not released after the scanner came back']), ...(r.failed ? ['other work was affected'] : [])], seen: `the upload was kept locked (opening it: ${r.extra.status}); ${free ? `scanned and available ${secs(free.took)} after the scanner had been started` : 'not released'}; ${told(r)}` };
  } },
  { id: 'F7', title: 'The file storage does not answer', expected: 'an upload is refused with a clear answer, within a minute and without a record of a file that does not exist; the rest goes on', run: async () => {
    const files = () => psql('SELECT count(*) FROM documents'), before = files(); let up;
    const r = await broken({ hold: 5, fault: () => docker('stop', '-t', '2', out('storage')), act: async () => { up = await upload('storage-away', `faults-${Date.now()}`); return files(); }, repair: () => docker('start', out('storage')) });
    const after = await until(async () => (await upload('storage-back')).status === 201, 60);
    return { problems: [...(up.status >= 500 && up.json?.error ? [] : [`the upload got ${up.status} ${up.text.slice(0, 80)}`]), ...(r.extra === before ? [] : ['a record without a file was left']), ...(after ? [] : ['uploads did not work again']), ...(r.failed ? ['other work was affected'] : []), ...(up.took > 60_000 ? [`the answer took ${secs(up.took)}`] : [])], seen: `the upload was refused after ${secs(up.took)} with ${up.status} "${up.json?.error?.message ?? up.text.slice(0, 80)}"; no record without a file; ${told(r)}` };
  } },
  { id: 'F8', title: 'The identity provider does not answer', expected: 'who is signed in goes on working; a new sign-in is refused with a clear answer', run: async () => {
    let s; const r = await broken({ hold: 8, fault: () => docker('stop', '-t', '2', out('identity')), act: async () => { s = await ask('/bff/oidc/callback', { method: 'POST', token: null, headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ code: 'synthetic-code-of-a-rehearsal', codeVerifier: 'x'.repeat(48), redirectUri: `${OPS}/` }) }); }, repair: () => docker('start', out('identity')) });
    return { problems: [...(r.failed ? ['people who were signed in were affected'] : []), ...(s.status >= 500 && s.json?.error ? [] : [`a new sign-in got ${s.status} ${s.text.slice(0, 80)}`])], seen: `${told(r)}; a new sign-in got ${s.status} "${s.json?.error?.message ?? s.text.slice(0, 80)}" after ${secs(s.took)}` };
  } },
  { id: 'F9', title: 'A migration fails half-way', expected: 'nothing of it stays; the running version goes on; the same migration can be run again', run: async () => {
    const image = imageWith('half', '0998_synthetic_half_done.sql', "CREATE TABLE synthetic_half_done (id INT);\nINSERT INTO synthetic_half_done VALUES (1);\nSELECT synthetic_function_that_does_not_exist();"), head = () => psql('SELECT max(name) FROM schema_migrations'), was = head(); let m;
    const r = await broken({ hold: 3, fault: () => { m = compose(['run', '--rm', 'migrate'], { env: { ...E, TROPOS_IMAGE: image } }); } }); const again = compose(['run', '--rm', 'migrate']);
    return { problems: [...(m.status ? [] : ['the failure was not reported']), ...(head() === was && psql(`SELECT to_regclass('public.synthetic_half_done') IS NULL`) === 't' ? [] : ['something of it stayed']), ...(again.status === 0 ? [] : ['migrating again failed']), ...(r.failed ? ['people were affected'] : [])], seen: `the job ended with ${m.status}; schema still ${was.slice(0, 4)}, nothing left behind; ${told(r)}` };
  } },
  { id: 'F10', title: 'An update is started without its migration', expected: 'the new copy never gets a request, the roll stops, the other copy goes on; back to the previous image', run: async () => {
    const image = imageWith('early', '0999_synthetic_not_applied.sql', 'SELECT 1;'); let first, back; const roll = (o) => new Promise((ok) => { let t = ''; const c = spawn('bash', ['scripts/rolling-restart.sh'], { env: { ...E, COMPOSE: E.FAULTS_COMPOSE, ...o } }); for (const s of [c.stdout, c.stderr]) s.on('data', (d) => (t += d)); c.on('close', (code) => ok({ code, t })); });
    const r = await broken({ hold: 5, within: 60, fault: async () => { first = await roll({ TROPOS_IMAGE: image, READY_TIMEOUT: '15' }); }, repair: async () => { compose(['up', '-d', '--no-deps', '--force-recreate', 'api']); await until(async () => docker('inspect', '--format', '{{.State.Health.Status}}', box('api')) === 'healthy', 60); back = await roll({}); } });
    return { problems: [...(first.code ? [] : ['the roll did not stop']), ...(/did not become ready/.test(first.t) ? [] : ['for another reason']), ...(back.code ? ['the previous image did not come back'] : []), ...(r.failed ? [`${r.failed} requests failed`] : [])], seen: `the roll stopped at the first copy; ${told(r)}; the previous image runs again on both` };
  } },
  { id: 'F11', title: 'Two migration jobs at the same time', expected: 'one waits for the other; both end well', run: async () => {
    const go = () => new Promise((ok) => { const c = spawn(CMD, [...COMPOSE, 'run', '--rm', 'migrate'], { env: E, stdio: 'ignore' }); c.on('close', ok); }), codes = await Promise.all([go(), go()]);
    return { problems: codes.some(Boolean) ? [`ended with ${codes.join(' and ')}`] : [], seen: `both ended with 0, ${psql('SELECT count(*) FROM schema_migrations')} migrations recorded` };
  } },
  { id: 'F12', title: 'The same upload twice at the same moment', expected: 'one file, one record, the same answer', run: async () => {
    const key = `faults-twice-${Date.now()}`, body = () => ask(`/api/v1/documents/upload?ownerType=energy_site&ownerId=${A.site}&kind=commissioning_report`, { method: 'POST', headers: { 'content-type': 'application/pdf', 'x-filename': 'twice.pdf', 'idempotency-key': key }, body: '%PDF-1.4\n% SYNTHETIC twice\n%%EOF\n' });
    const both = await Promise.all([body(), body(), body()]), later = await body(), ids = new Set([...both, later].map((r) => r.json?.id).filter(Boolean)), n = psql(`SELECT count(*) FROM documents WHERE upload_idempotency_key='${key}'`);
    return { problems: [...(ids.size === 1 && n === '1' ? [] : [`${ids.size} different answers, ${n} records`]), ...(later.status < 300 ? [] : [`the late repeat got ${later.status}`])], seen: `answers ${both.map((r) => r.status).join(', ')}, a late repeat ${later.status}; one record` };
  } },
];

if (startedDirectly(import.meta.url)) {
  const only = (E.FAULTS_ONLY ?? '').split(',').filter(Boolean), rows = [], inside = {};
  for (const f of FAULTS.filter((x) => !only.length || only.includes(x.id))) {
    let r; try { r = await f.run(); } catch (e) { r = { problems: [`the scenario ended with an error: ${e.message}`], seen: '' }; }
    const row = { id: f.id, title: f.title, expected: f.expected, ok: !r.problems.length, seen: r.seen, problems: r.problems }; rows.push(row); if (r.inside) inside[r.inside] = { ok: row.ok, actual: [...r.problems, r.seen].join('; ') };
    console.log(`${row.ok ? '✓' : '✗'} ${f.id.padEnd(4)}${f.title}: ${[...r.problems.map((p) => p.toUpperCase()), r.seen].join('; ')}`);
  }
  if (E.FAULTS_OUT) { mkdirSync(E.FAULTS_OUT, { recursive: true }); const c = (v) => String(v).replace(/\|/g, '\\|'); writeFileSync(path.join(E.FAULTS_OUT, 'faults.json'), JSON.stringify({ rows, inside }, null, 1)); writeFileSync(path.join(E.FAULTS_OUT, 'faults.md'), ['# Failure scenarios, rehearsed on one machine', '', '| | Scenario | Expected | Seen | Result |', '|---|---|---|---|---|', ...rows.map((r) => `| ${r.id} | ${c(r.title)} | ${c(r.expected)} | ${c([...r.problems, r.seen].join('; '))} | ${r.ok ? 'as expected' : '**not as expected**'} |`), ''].join('\n')); }
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}
