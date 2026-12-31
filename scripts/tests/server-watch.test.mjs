// Stage 6A: what the server is watched for, and when a person is told.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { backup, certificate, disk, restarts, toTell } from '../server-watch.mjs';

const H = 3_600_000, now = Date.UTC(2026, 11, 31, 12), D = 'tropos-20261231T021000Z.dump';
const night = (hoursAgo) => { const at = now - hoursAgo * H; return [{ name: D, at, size: 9 }, { name: `${D}.manifest`, at, size: 9, complete: true }, { name: `${D}.sha256`, at, size: 9 }, { name: 'tropos-objects-20261231T021100Z.tar.gz.sha256', at: at + 60_000, size: 9 }]; };
test('disk: quiet below 70 %, told above, urgent from 85 %, and a disk that cannot be read is not a good one', () => {
  assert.deepEqual(disk('/', 0.69), []); assert.match(disk('/', 0.7)[0].summary, /70 % full$/); assert.match(disk('/', 0.86)[0].summary, /act now/); assert.match(disk('/x', null)[0].summary, /cannot be read/);
});
test('backup: only a whole and recent one counts', () => {
  assert.deepEqual(backup(night(25), now), []); assert.match(backup(night(27), now)[0].summary, /27 hours old/); assert.match(backup([], now)[0].summary, /no backup/);
  for (const broken of [night(2).filter((f) => !f.name.endsWith('.dump.sha256')), night(2).map((f) => ({ ...f, complete: false })), night(2).filter((f) => !f.name.includes('objects')), night(2).map((f) => (f.name === D ? { ...f, size: 0 } : f)), night(2).map((f) => (f.name.includes('objects') ? { ...f, at: now - 30 * H } : f))]) assert.match(backup(broken, now)[0].summary, /none of them is complete/);
  const older = night(30).map((f) => ({ ...f, name: f.name.replace('20261231', '20261230') })), cut = night(2).map((f) => ({ ...f, complete: false })).filter((f) => !f.name.includes('objects')); assert.match(backup([...older, ...cut], now)[0].summary, /30 hours old/); // the broken new one does not hide the age
});
test('containers: a restart is told once, a replaced container is none, and the finished migration is no stopped part', () => {
  const api = { id: 'a', name: 'api', restarts: 2, oom: true, running: true, exit: 0 }, one = restarts([api, { id: 'm', name: 'migrate', restarts: 0, running: false, oneShot: true, exit: 0 }], { api: { id: 'a', restarts: 1 } });
  assert.deepEqual(one.faults.map((f) => f.key), ['server.restart.api']); assert.match(one.faults[0].summary, /1 time\(s\); it had used up its memory/);
  assert.deepEqual(restarts([api], one.seen).faults, []); assert.deepEqual(restarts([{ ...api, id: 'new', restarts: 0 }], one.seen).faults, []);
  assert.deepEqual(restarts([{ ...api, restarts: 0, running: false, exit: 137 }], {}).faults.map((f) => f.key), ['server.stopped.api']); assert.equal(restarts([{ id: 'm', name: 'migrate', restarts: 0, running: false, oneShot: true, exit: 1 }], {}).faults.length, 1);
});
test('certificates: 14 days before the end, and one that no browser accepts', () => { assert.deepEqual(certificate('h', 15), []); assert.match(certificate('h', 14)[0].summary, /ends in 14 day/); assert.match(certificate('h', 'CERT_HAS_EXPIRED')[0].summary, /CERT_HAS_EXPIRED/); });
test('told when it begins, once a day while it lasts, and once when it is over', () => {
  const f = [{ key: 'server.backup', summary: 'x' }], a = toTell(f, {}, now); assert.equal(a.tell.length, 1); assert.equal(toTell(f, a.next, now + 23 * H).tell.length, 0); assert.equal(toTell(f, a.next, now + 24 * H).tell.length, 1);
  assert.deepEqual(toTell([], a.next, now).tell.map((t) => t.key), ['server.backup.resolved']); assert.deepEqual(toTell([], {}, now).tell, []);
});
test('as a program: tells the receiver, keeps what was not delivered for the next look, and prints no address', { skip: process.platform === 'win32' }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tropos-watch-')), got = []; let status = 500;
  const s = createServer(async (req, res) => { let t = ''; for await (const c of req) t += c; got.push(req.url === '/ping' ? 'ping' : JSON.parse(t).key); res.writeHead(req.url === '/ping' ? 200 : status).end(); }); await new Promise((ok) => { s.listen(0, '127.0.0.1', ok); });
  const at = `http://127.0.0.1:${s.address().port}`; mkdirSync(path.join(dir, 'bin')); writeFileSync(path.join(dir, 'bin/docker'), '#!/bin/sh\nexit 1\n'); chmodSync(path.join(dir, 'bin/docker'), 0o755);
  writeFileSync(path.join(dir, 'e'), `ALERT_WEBHOOK_URL="${at}/hook-with-a-key"\nWATCH_PING_URL="${at}/ping"\n`);
  const run = () => new Promise((ok) => { let out = ''; const p = spawn(process.execPath, [fileURLToPath(new URL('../server-watch.mjs', import.meta.url)), '--settings', path.join(dir, 'e'), '--backups', dir, '--project', 'none', '--hosts', 'nobody.example.invalid'], { env: { ...process.env, PATH: `${path.join(dir, 'bin')}:${process.env.PATH}` } }); for (const x of [p.stdout, p.stderr]) x.on('data', (d) => (out += d)); p.on('close', (code) => ok({ code, out })); });
  try {
    const first = await run(); assert.equal(first.code, 1, first.out); assert.ok(!got.includes('ping')); assert.ok(!first.out.includes('hook-with-a-key'));
    for (const k of ['server.backup', 'server.containers', 'server.api', 'server.certificate.nobody.example.invalid']) assert.ok(got.includes(k), k);
    got.length = 0; status = 200; const second = await run(); assert.equal(second.code, 0, second.out); assert.ok(got.includes('server.backup') && got.at(-1) === 'ping'); // not lost
    got.length = 0; assert.equal((await run()).code, 0); assert.deepEqual(got, ['ping']); assert.ok(JSON.parse(readFileSync(path.join(dir, '.watch.json'), 'utf8')).told['server.backup']);
  } finally { s.close(); rmSync(dir, { recursive: true, force: true }); }
});
