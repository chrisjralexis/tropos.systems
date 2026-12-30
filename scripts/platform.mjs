// C.10.2: how the launchers start and stop programs on Windows, macOS and Linux. On Windows npm is a script that only
// the command interpreter can start, `node_modules/.bin` holds no programs, and there are no process groups.
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

/** [program, arguments] that run npm. The arguments are fixed words from our scripts, never something typed in. */
export const npmCommand = (args, platform = process.platform) =>
  (platform === 'win32' ? [process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', 'npm', ...args]] : ['npm', args]);

/** [program, arguments] that run a TypeScript file with tsx. */
export const tsxCommand = (args) => [process.execPath, [createRequire(import.meta.url).resolve('tsx/cli'), ...args]];

/** Own process group, so that stopping it reaches its children. On Windows that would open a new window instead. */
export const ownGroup = (platform = process.platform) => (platform === 'win32' ? { windowsHide: true } : { detached: true });

/** Stop a program started with ownGroup(), and everything it started. Nothing else is touched. */
export function stopTree(pid, signal = 'SIGTERM', platform = process.platform, run = spawnSync) {
  if (platform === 'win32') { run('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); return; }
  try { process.kill(-pid, signal); } catch { /* already gone */ }
}

/** The command that shows which program holds a port. */
export const whoHoldsPort = (port, platform = process.platform) =>
  (platform === 'win32' ? `Get-Process -Id (Get-NetTCPConnection -LocalPort ${port} -State Listen).OwningProcess` : `lsof -i :${port}`);

/** Is this file (its import.meta.url) the program that was started, and not one that another file imports? Compared as real
 *  paths: a comparison of text is false on Windows, in a folder with a space in its name and behind a symbolic link, and a
 *  check that then does nothing reports success (B51). */
export const startedDirectly = (url) => {
  try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url)); } catch { return false; }
};

/** Stage 5: which computers may open what a developer starts. In the demonstration anybody who reaches it is an administrator without a password, so only
 *  this computer, unless somebody says otherwise: `HOST=0.0.0.0 npm run demo` for a phone in a network that is trusted. Replit reaches it from outside. */
export const listenHost = (env = process.env) => (net.isIP(env.HOST ?? '') ? env.HOST : env.REPL_ID ? '0.0.0.0' : '127.0.0.1');

/** Is a port free? Asked for both kinds of listener: on macOS one for every address and one for this computer only can exist side by side. */
export const portFree = async (port) => {
  for (const host of ['0.0.0.0', '127.0.0.1']) if (!(await new Promise((resolve) => { const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true))); s.listen(port, host); }))) return false;
  return true;
};
