// Some scripts run only in the containers of CI or on a server. A slip in one of them must not wait until then (Stage 5.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile), root = fileURLToPath(new URL('../../', import.meta.url));
const files = ['scripts', 'deploy', 'tools'].flatMap((d) => readdirSync(new URL(`../../${d}/`, import.meta.url), { recursive: true }).map((f) => `${d}/${f}`)).filter((f) => !f.includes('node_modules'));
/** Each file through a program that only reads it, a few at a time. */
async function unreadable(list, program, args) {
  const bad = [], queue = [...list];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f; (f = queue.shift());) await run(program, [...args, f], { cwd: root }).catch((e) => bad.push(`${f}: ${String(e.stderr).match(/\w*Error: .*|.*syntax error.*/)?.[0] ?? e.message}`)); }));
  return bad.sort();
}
test('every program of the tools can be read by Node.js', async () => { const list = files.filter((f) => /\.(mjs|cjs)$/.test(f)); assert.ok(list.length > 50); assert.deepEqual(await unreadable(list, process.execPath, ['--check']), []); });
test('every shell script can be read by bash', { skip: process.platform === 'win32' }, async () => { const list = files.filter((f) => f.endsWith('.sh')); assert.ok(list.length > 5); assert.deepEqual(await unreadable(list, 'bash', ['-n']), []); });
