#!/usr/bin/env node
// C.9R RC-10: a listening clamd is not necessarily ready. FreshClam may have
// downloaded newer signatures before clamd's notification socket existed, so
// PING can succeed while the loaded database is still stale. Require VERSION
// to prove a recent loaded daily database before running the live rehearsal.
// Usage: node scripts/clamd-wait.mjs <host> <port> <timeoutSeconds>
import { Socket } from 'node:net';
import { pathToFileURL } from 'node:url';

const DAY_MS = 86_400_000;
// Keep the existing independent live scanner gate (<7 days). Do not increase
// this threshold to let an old candidate image pass.
const MAX_SIGNATURE_AGE_DAYS = 7;

export function signatureStatus(reply, now = Date.now()) {
  // Clamd VERSION emits the daily DB build time in ctime format. The CI
  // candidate runs in UTC; parse explicitly as UTC, independent of host TZ.
  const m = /^ClamAV ([^/\s]+)\/(\d+)\/([A-Za-z]{3} [A-Za-z]{3}\s+\d{1,2} \d{2}:\d{2}:\d{2} \d{4})$/.exec(reply ?? '');
  if (!m || !Number.isSafeInteger(Number(m[2])) || Number(m[2]) <= 0) {
    return { ready: false, stale: false, reason: 'missing or malformed VERSION' };
  }
  const builtAt = Date.parse(m[3] + ' UTC');
  const ageDays = (now - builtAt) / DAY_MS;
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    return { ready: false, stale: false, reason: 'invalid or future signature timestamp' };
  }
  return {
    ready: ageDays < MAX_SIGNATURE_AGE_DAYS,
    stale: ageDays >= MAX_SIGNATURE_AGE_DAYS,
    ageDays,
    reason: ageDays < MAX_SIGNATURE_AGE_DAYS ? 'fresh' : 'stale',
  };
}

// The z-framed clamd commands are NUL-terminated. Limit both response size
// and total transaction time (including DNS/connect and any partial reply).
export function askClamd(host, port, cmd, timeoutMs = 5000) {
  return new Promise(resolve => {
    const s = new Socket();
    let out = '', settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      s.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    s.on('error', () => finish(null));
    s.on('close', () => finish(null));
    s.on('data', chunk => {
      out += chunk.toString('utf8');
      if (out.length > 8192) return finish(null);
      const end = out.indexOf('\0');
      if (end >= 0) finish(out.slice(0, end).trim());
    });
    s.on('end', () => finish(null)); // truncated frame is not a valid receipt
    s.connect(port, host, () => s.write(`z${cmd}\0`));
  });
}

export async function waitForClamd({
  ask, timeoutMs, now = Date.now, sleep = ms => new Promise(r => setTimeout(r, ms)),
  log = console.log, pollMs = 3000, reloadIntervalMs = 120_000,
}) {
  const start = now(), deadline = start + timeoutMs;
  let nextReload = start, last = 'no PONG';
  const remaining = () => deadline - now();
  const command = async cmd => remaining() > 0 ? ask(cmd, Math.min(5000, remaining())) : null;
  while (remaining() > 0) {
    if (await command('PING') === 'PONG' && remaining() > 0) {
      const version = await command('VERSION');
      const status = signatureStatus(version, now());
      last = version ? `${status.reason}: ${version}` : status.reason;
      if (status.ready && remaining() > 0) {
        return { version, ageDays: status.ageDays, elapsedSeconds: (now() - start) / 1000 };
      }
      // In the isolated rehearsal, request a reload if the *loaded* DB is
      // stale. This may complete asynchronously. Never accept RELOAD itself
      // as proof of freshness, and do not hammer the scanner/memory.
      if (status.stale && now() >= nextReload && remaining() > 0) {
        nextReload = now() + reloadIntervalMs;
        log(`CLAMD-STALE age=${status.ageDays.toFixed(2)} days; requesting reload`);
        const response = await command('RELOAD');
        log(`CLAMD-RELOAD ${response ?? 'no response'}; waiting for fresh VERSION`);
      }
    } else {
      last = 'no PONG';
    }
    if (remaining() > 0) await sleep(Math.min(pollMs, remaining()));
  }
  throw new Error(`clamd did not prove fresh loaded signatures within ${timeoutMs / 1000} s (last: ${last})`);
}

async function main() {
  const [host = '127.0.0.1', port = '3310', timeout = '900'] = process.argv.slice(2);
  const portNumber = Number(port), timeoutMs = Number(timeout) * 1000;
  if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535 || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('invalid clamd port or timeout');
  }
  const r = await waitForClamd({ ask: (cmd, ms) => askClamd(host, portNumber, cmd, ms), timeoutMs });
  console.log(`CLAMD-READY after ${r.elapsedSeconds.toFixed(1)} s · ${r.version} · signature age ${r.ageDays.toFixed(2)} days`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
