import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { askClamd, signatureStatus, waitForClamd } from '../clamd-wait.mjs';

const epoch = Date.parse('2026-12-21T20:09:38Z');
const old = 'ClamAV 1.5.5/28210/Sun Dec 13 06:26:32 2026';
const fresh = 'ClamAV 1.5.5/28218/Mon Dec 21 06:26:32 2026';

function scenario(respond, { timeoutMs = 15_000, reloadIntervalMs = 6000 } = {}) {
  let clock = epoch;
  const commands = [], messages = [];
  const result = waitForClamd({
    ask: async (cmd, budget) => {
      commands.push({ cmd, budget, at: clock });
      return respond(cmd, commands);
    },
    now: () => clock, sleep: async ms => { clock += ms; },
    log: m => messages.push(m), timeoutMs, reloadIntervalMs,
  });
  return { result, commands, messages };
}

test('signature readiness: the observed 8.57-day-old daily DB is stale; fresh daily DB passes', () => {
  const aged = signatureStatus(old, epoch);
  assert.equal(aged.ready, false);
  assert.equal(aged.stale, true);
  assert.equal(aged.ageDays.toFixed(2), '8.57');
  assert.equal(signatureStatus(fresh, epoch).ready, true);
  assert.equal(signatureStatus('ClamAV 1.5.5/28210/Mon Dec 14 20:09:38 2026', epoch).ready, false); // exactly 7 days
});

test('malformed, absent, zero DB version or future signature timestamp cannot establish readiness', () => {
  for (const v of [null, 'PONG', 'COMMAND UNAVAILABLE', 'ClamAV 1.5.5/0/Mon Dec 21 06:26:32 2026',
    'ClamAV 1.5.5/28218/not a date', 'ClamAV 1.5.5/28218/Tue Dec 22 06:26:32 2026']) {
    assert.equal(signatureStatus(v, epoch).ready, false, String(v));
  }
});

test('healthy fresh scanner is accepted without a reload', async () => {
  const f = scenario(cmd => cmd === 'PING' ? 'PONG' : fresh);
  assert.equal((await f.result).version, fresh);
  assert.deepEqual(f.commands.map(c => c.cmd), ['PING', 'VERSION']);
});

test('stale startup cannot pass until reload has produced a fresh VERSION', async () => {
  let versions = 0;
  const f = scenario(cmd => {
    if (cmd === 'PING') return 'PONG';
    if (cmd === 'RELOAD') return 'RELOADING';
    return ++versions < 3 ? old : fresh;
  });
  const r = await f.result;
  assert.equal(r.version, fresh);
  assert.equal(r.elapsedSeconds, 6);
  assert.deepEqual(f.commands.map(c => c.cmd), ['PING', 'VERSION', 'RELOAD', 'PING', 'VERSION', 'PING', 'VERSION']);
  assert.match(f.messages.join('\n'), /CLAMD-STALE age=8\.57/);
});

test('stale VERSION forever: bounded timeout, spaced reloads, never falsely ready', async () => {
  const f = scenario(cmd => cmd === 'PING' ? 'PONG' : cmd === 'RELOAD' ? 'COMMAND UNAVAILABLE' : old);
  await assert.rejects(f.result, /did not prove fresh loaded signatures.*stale/);
  const reloads = f.commands.filter(c => c.cmd === 'RELOAD');
  assert.deepEqual(reloads.map(c => c.at - epoch), [0, 6000, 12000]);
  assert.ok(f.commands.every(c => c.budget > 0 && c.budget <= 5000));
});

test('PING succeeds but VERSION is malformed: fails closed and does not issue reload', async () => {
  const f = scenario(cmd => cmd === 'PING' ? 'PONG' : 'not a version');
  await assert.rejects(f.result, /missing or malformed VERSION/);
  assert.equal(f.commands.some(c => c.cmd === 'RELOAD'), false);
});

test('unreachable daemon does not issue VERSION or RELOAD and stops at deadline', async () => {
  const f = scenario(() => null, { timeoutMs: 6500 });
  await assert.rejects(f.result, /no PONG/);
  assert.deepEqual(f.commands.map(c => c.cmd), ['PING', 'PING', 'PING']);
  assert.equal(f.commands.at(-1).budget, 500);
});

async function withServer(handler, run) {
  const sockets = new Set();
  const s = createServer(socket => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.on('data', data => handler(socket, data.toString()));
  });
  await new Promise((resolve, reject) => { s.once('error', reject); s.listen(0, '127.0.0.1', resolve); });
  try { return await run(s.address().port); }
  finally {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => s.close(resolve));
  }
}

test('TCP command uses z framing; fragmented NUL-terminated reply is accepted', async () => {
  await withServer((socket, request) => {
    assert.equal(request, 'zVERSION\0');
    socket.write(fresh.slice(0, 10));
    setTimeout(() => socket.end(fresh.slice(10) + '\0'), 5);
  }, async port => assert.equal(await askClamd('127.0.0.1', port, 'VERSION', 1000), fresh));
});

test('TCP truncated VERSION and hanging response fail safely', async () => {
  await withServer(socket => socket.end(fresh), async port =>
    assert.equal(await askClamd('127.0.0.1', port, 'VERSION', 1000), null));
  await withServer(() => {}, async port =>
    assert.equal(await askClamd('127.0.0.1', port, 'VERSION', 40), null));
});
