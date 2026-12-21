#!/usr/bin/env node
// Native configuration gate for Tropos Driver (no binary is produced).
// Runs `expo prebuild` for Android and iOS, then checks what was generated: only allow-listed Android permissions and
// iOS usage descriptions, the expected application identity, and no prebuild warnings. iOS generation also exercises the
// Xcode project and property-list tooling (root package.json overrides `plist`). Restores package.json and removes the
// generated projects afterwards.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const app = path.resolve('apps/driver');
const ALLOWED = new Set(['android.permission.CAMERA', 'android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS', 'android.permission.VIBRATE']);
const IOS_USAGE = new Set(['NSCameraUsageDescription', 'NSFaceIDUsageDescription']);
const pkgPath = path.join(app, 'package.json');
const pkg = readFileSync(pkgPath, 'utf8');
let failed = false;
const fail = (m) => { console.error(m); failed = true; };
function prebuild(platform) {
  const out = execFileSync('npx', ['expo', 'prebuild', '--platform', platform, '--no-install', '--clean'], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
  const warnings = out.split('\n').filter((l) => l.trim().startsWith('»'));
  for (const w of warnings) fail(`prebuild warning (${platform}): ${w.trim()}`);
  return warnings;
}
try {
  const warnings = prebuild('android');
  const manifest = readFileSync(path.join(app, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  const requested = [...manifest.matchAll(/<uses-permission android:name="([^"]+)"([^>]*)\/>/g)].filter((m) => !/tools:node="remove"/.test(m[2])).map((m) => m[1]);
  for (const p of requested) if (!ALLOWED.has(p)) { console.error(`permission not allowed: ${p}`); failed = true; }
  const gradle = readFileSync(path.join(app, 'android/app/build.gradle'), 'utf8');
  if (!/applicationId 'gd\.reap\.tropos\.driver'/.test(gradle)) { console.error('unexpected applicationId'); failed = true; }
  console.log(`native config: ${requested.length} permissions requested (${requested.join(', ')}); ${warnings.length} prebuild warnings`);

  const iosWarnings = prebuild('ios');
  const info = readFileSync(path.join(app, 'ios/TroposDriver/Info.plist'), 'utf8');
  const usage = [...info.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map((m) => m[1]);
  for (const u of usage) if (!IOS_USAGE.has(u)) fail(`iOS usage description not allowed: ${u}`);
  if (/<key>UIBackgroundModes<\/key>/.test(info)) fail('iOS background modes are not allowed');
  const project = readFileSync(path.join(app, 'ios/TroposDriver.xcodeproj/project.pbxproj'), 'utf8');
  if (!/PRODUCT_BUNDLE_IDENTIFIER = "?gd\.reap\.tropos\.driver"?;/.test(project)) fail('unexpected iOS bundle identifier');
  console.log(`native config: iOS usage descriptions (${usage.join(', ')}); ${iosWarnings.length} prebuild warnings`);
} finally {
  writeFileSync(pkgPath, pkg);
  for (const d of ['android', 'ios']) if (existsSync(path.join(app, d))) rmSync(path.join(app, d), { recursive: true, force: true });
}
if (failed) process.exit(1);
console.log('native config OK (generation only — no APK/IPA was built)');
