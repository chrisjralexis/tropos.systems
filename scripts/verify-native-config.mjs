#!/usr/bin/env node
// Native configuration gate for Tropos Driver (no binary is produced).
// Runs `expo prebuild` for Android, then checks the generated manifest: only allow-listed permissions may be
// requested, and prebuild must not warn. Restores package.json and removes the generated project afterwards.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const app = path.resolve('apps/driver');
const ALLOWED = new Set(['android.permission.CAMERA', 'android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS', 'android.permission.VIBRATE']);
const pkgPath = path.join(app, 'package.json');
const pkg = readFileSync(pkgPath, 'utf8');
let failed = false;
try {
  const out = execFileSync('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install', '--clean'], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
  const warnings = out.split('\n').filter((l) => l.trim().startsWith('»'));
  for (const w of warnings) { console.error(`prebuild warning: ${w.trim()}`); failed = true; }
  const manifest = readFileSync(path.join(app, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const requested = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"([^>]*)\/>/g)].filter((m) => !/tools:node="remove"/.test(m[2])).map((m) => m[1]);
  for (const p of requested) if (!ALLOWED.has(p)) { console.error(`permission not allowed: ${p}`); failed = true; }
  const gradle = readFileSync(path.join(app, 'android/app/build.gradle'), 'utf8');
  if (!/applicationId 'gd\.reap\.tropos\.driver'/.test(gradle)) { console.error('unexpected applicationId'); failed = true; }
  console.log(`native config: ${requested.length} permissions requested (${requested.join(', ')}); ${warnings.length} prebuild warnings`);
} finally {
  writeFileSync(pkgPath, pkg);
  if (existsSync(path.join(app, 'android'))) rmSync(path.join(app, 'android'), { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log('native config OK (generation only — no APK/IPA was built)');
