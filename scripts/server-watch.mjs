#!/usr/bin/env node
// Stage 6A: what Tropos cannot see from inside its containers. Every ten minutes on the server, by cron, as a user who may use Docker:
//
//   */10 * * * * tropos /usr/bin/node /opt/tropos/scripts/server-watch.mjs --settings /etc/tropos/backup.env --backups /var/backups/tropos \
//     --project tropos-staging --hosts operations.<domain>,energy.<domain> >> /var/log/tropos-watch.log 2>&1
//
// It looks at the disk, the age and completeness of the newest backup, containers that ended and were started again, the certificates of the web hosts, and
// whether the API answers through its public host. It repairs, deletes and restarts nothing. One message when something begins (again after a day), one when
// it is over, to ALERT_WEBHOOK_URL: the address of the alerts of Tropos. A look that found the time to end calls WATCH_PING_URL, if there is one: when this
// program or the whole server stands still, the uptime service notices the silence. Both addresses are secrets and are never printed. No dependency.
//   --state <file>   what was told already (default: .watch.json in the folder of the backups)      --dry   say what would be told, and send nothing
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, renameSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { parseEnv } from './check-deploy.mjs';
import { startedDirectly } from './platform.mjs';

export const LIMITS = { diskWarn: 0.7, diskFull: 0.85, backupHours: 26, certificateDays: 14 }; // docs/58 §4: proposals until REAP decides otherwise
const HOUR = 3_600_000, fault = (key, summary) => ({ key, summary });

/** How full is the disk under a folder? `used` is a share of 1. */
export function disk(name, used) {
  if (used == null) return [fault(`server.disk.${name}`, `the disk under ${name} cannot be read`)];
  return used >= LIMITS.diskWarn ? [fault(`server.disk.${name}`, `the disk under ${name} is ${Math.round(used * 100)} % full${used >= LIMITS.diskFull ? ': act now, a full disk stops backups and containers' : ''}`)] : [];
}
/** The newest dump that is whole: with its checksum, its closed manifest and a copy of the files made after it. */
export function backup(files, now) { // files: [{ name, at (ms), size, complete }]
  const has = new Map(files.map((f) => [f.name, f])), dumps = files.filter((f) => /^tropos-\d{8}T\d{6}Z\.dump$/.test(f.name)).sort((a, b) => b.at - a.at);
  const whole = dumps.find((d) => d.size > 0 && has.get(`${d.name}.manifest`)?.complete && has.has(`${d.name}.sha256`) && files.some((f) => /^tropos-objects-.*\.tar\.gz\.sha256$/.test(f.name) && f.at >= d.at));
  if (!whole) return [fault('server.backup', dumps.length ? 'there are backups, and none of them is complete (dump, checksum, manifest and the copy of the files)' : 'there is no backup')];
  const h = (now - whole.at) / HOUR;
  return h > LIMITS.backupHours ? [fault('server.backup', `the newest complete backup is ${Math.floor(h)} hours old; it is made every night`)] : [];
}
/** Containers that ended by themselves since the last look. A container that somebody replaced has another id and begins anew. */
export function restarts(rows, before = {}) { // rows: [{ id, name, restarts, oom, running, oneShot, exit }]
  const out = [], seen = {};
  for (const c of rows) {
    seen[c.name] = { id: c.id, restarts: c.restarts };
    const was = before[c.name]?.id === c.id ? before[c.name].restarts : 0;
    if (c.restarts > was) out.push({ ...fault(`server.restart.${c.name}`, `${c.name} ended by itself and was started again ${c.restarts - was} time(s)${c.oom ? '; it had used up its memory' : ''}`), event: true });
    if (!c.running && !(c.oneShot && c.exit === 0)) out.push(fault(`server.stopped.${c.name}`, `${c.name} is not running (exit ${c.exit})`));
  }
  return { faults: out, seen };
}
export function certificate(host, days) {
  if (typeof days !== 'number') return [fault(`server.certificate.${host}`, `${host}: no certificate that a browser accepts (${days})`)];
  return days <= LIMITS.certificateDays ? [fault(`server.certificate.${host}`, `${host}: the certificate ends in ${days} day(s); it should have been renewed by itself`)] : [];
}
/** What has to be told now. A fault is told when it begins and once a day while it lasts, its end once. An event (a restart) is told each time. */
export function toTell(faults, told, now) {
  const tell = [], next = {};
  for (const f of faults) { if (f.event) { tell.push(f); continue; } const since = told[f.key]; if (!since || now - since.at >= 24 * HOUR) { tell.push(f); next[f.key] = { at: now }; } else next[f.key] = since; }
  for (const k of Object.keys(told)) if (!next[k]) tell.push({ key: `${k}.resolved`, summary: `${k} is over` });
  return { tell, next };
}

const lastLine = (f) => { const t = readFileSync(f, 'utf8').trimEnd(); return t.slice(t.lastIndexOf('\n') + 1); };
const usedShare = (dir) => { try { const s = statfsSync(dir); return 1 - Number(s.bavail) / Number(s.blocks); } catch { return null; } };
function inFolder(dir) { try { return readdirSync(dir).filter((n) => n.startsWith('tropos-')).map((name) => { const p = path.join(dir, name), s = statSync(p); return { name, at: s.mtimeMs, size: s.size, complete: name.endsWith('.manifest') && lastLine(p).startsWith('#complete\t') }; }); } catch { return []; } }
function containers(project) {
  const sh = (a) => spawnSync('docker', a, { encoding: 'utf8', timeout: 30_000, maxBuffer: 16 << 20 }), ids = sh(['ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`]);
  if (ids.status !== 0) return 'Docker does not answer';
  const list = ids.stdout.trim().split('\n').filter(Boolean); if (!list.length) return `there is no container of ${project}`;
  return JSON.parse(sh(['inspect', ...list]).stdout).map((c) => ({ id: c.Id, name: c.Config.Labels['com.docker.compose.service'], restarts: c.RestartCount, oom: c.State.OOMKilled, running: c.State.Running, exit: c.State.ExitCode, oneShot: c.HostConfig.RestartPolicy.Name === 'no' }));
}
const daysLeft = (host, now) => new Promise((ok) => { const s = tls.connect({ host, port: 443, servername: host, timeout: 10_000 }, () => { const c = s.getPeerCertificate(); s.destroy(); ok(Math.floor((Date.parse(c.valid_to) - now) / 86_400_000)); }); s.on('error', (e) => ok(e.code ?? 'no answer')); s.on('timeout', () => { s.destroy(); ok('no answer'); }); });
const ready = async (host) => { try { const r = await fetch(`https://${host}/api/readyz`, { signal: AbortSignal.timeout(15_000) }), j = await r.json().catch(() => ({})); return r.status === 200 && j.status === 'ready' ? null : `HTTP ${r.status}, ${j.status ?? 'no answer of the API'}`; } catch (e) { return e.cause?.code ?? e.name; } };

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; }, dry = process.argv.includes('--dry');
  const folder = arg('--backups'), project = arg('--project'), hosts = (arg('--hosts') ?? '').split(',').filter(Boolean), settings = arg('--settings');
  if (!folder || !project || !hosts.length || !settings) { console.error('usage: server-watch.mjs --settings <backup.env> --backups <folder> --project <compose project> --hosts <host,host> [--state <file>] [--dry]'); process.exit(2); }
  const env = parseEnv(readFileSync(settings, 'utf8')), stateFile = arg('--state') ?? path.join(folder, '.watch.json'), now = Date.now();
  if (!env.ALERT_WEBHOOK_URL && !dry) { console.error('ALERT_WEBHOOK_URL is missing in the settings: nobody would be told'); process.exit(2); }
  let state = { told: {}, seen: {} }; try { state = { ...state, ...JSON.parse(readFileSync(stateFile, 'utf8')) }; } catch { /* the first look */ }
  const rows = containers(project), c = typeof rows === 'string' ? { faults: [fault('server.containers', rows)], seen: state.seen } : restarts(rows, state.seen), api = await ready(hosts[0]);
  const faults = [...disk('/', usedShare('/')), ...disk(folder, usedShare(folder)), ...backup(inFolder(folder), now), ...c.faults, ...(await Promise.all(hosts.map(async (h) => certificate(h, await daysLeft(h, now))))).flat(), ...(api ? [fault('server.api', `the API does not answer through ${hosts[0]} (${api}). This is about Tropos: it says nothing about the solar equipment`)] : [])];
  const { tell, next } = toTell(faults, state.told, now), post = (url, body) => fetch(url, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(15_000) }).then((r) => r.ok, () => false);
  let lost = 0;
  for (const t of tell) { console.log(`${new Date(now).toISOString()} ${t.key}: ${t.summary}`); if (!dry && !(await post(env.ALERT_WEBHOOK_URL, { ...t, at: new Date(now).toISOString() }))) { lost++; if (state.told[t.key]) next[t.key] = state.told[t.key]; else delete next[t.key]; if (t.key.endsWith('.resolved')) { const k = t.key.slice(0, -9); next[k] = state.told[k]; } if (t.event) c.seen = state.seen; } }
  if (!dry) { writeFileSync(`${stateFile}.new`, JSON.stringify({ told: next, seen: c.seen }), { mode: 0o600 }); renameSync(`${stateFile}.new`, stateFile); }
  if (lost) console.error(`${lost} message(s) could not be delivered; the next look tries again`);
  if (!dry && !lost && env.WATCH_PING_URL && !(await post(env.WATCH_PING_URL))) console.error('the uptime service could not be told');
  console.log(`${new Date(now).toISOString()} looked: ${faults.length ? `${faults.length} fault(s)` : 'nothing found'}`); process.exit(lost ? 1 : 0);
}
