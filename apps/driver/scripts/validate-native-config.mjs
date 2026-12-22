#!/usr/bin/env node
// C.9.2.5: static validation of the Driver's native build configuration (app.json + eas.json). It runs offline, needs no
// Expo account and makes no build. It is NOT a device test: it checks the declarations a store build will be made from.
//   node scripts/validate-native-config.mjs            → development checks (placeholders allowed)
//   node scripts/validate-native-config.mjs --release  → additionally refuses placeholder hosts and IDs (before a store build)
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startedDirectly } from '../../../scripts/platform.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const release = process.argv.includes('--release');
export function validate(app, eas, { release = false } = {}) {
  const e = [], x = app.expo ?? {};
  const allowedPerms = new Set(['android.permission.CAMERA', 'android.permission.POST_NOTIFICATIONS']);
  const mustBlock = ['android.permission.ACCESS_BACKGROUND_LOCATION', 'android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW',
    // Added by libraries when the application is compiled and not used by it (docs/104, D4).
    'android.permission.USE_BIOMETRIC', 'android.permission.USE_FINGERPRINT', 'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE', 'android.permission.READ_APP_BADGE'];
  if (!/^\d+\.\d+\.\d+$/.test(x.version ?? '')) e.push('expo.version must be semver');
  if (x.ios?.bundleIdentifier !== x.android?.package) e.push('iOS bundleIdentifier and Android package should match');
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(x.android?.package ?? '')) e.push('android.package is not a valid reverse-DNS id');
  for (const p of x.android?.permissions ?? []) if (!allowedPerms.has(p)) e.push(`unexpected Android permission ${p} (only camera and notifications are justified)`);
  for (const p of mustBlock) if (!(x.android?.blockedPermissions ?? []).includes(p)) e.push(`${p} must be in android.blockedPermissions`);
  const cam = (x.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-camera')?.[1];
  if (!cam?.cameraPermission || cam.cameraPermission.length < 20) e.push('expo-camera needs a specific cameraPermission purpose string');
  if (cam && cam.microphonePermission !== false) e.push('expo-camera microphonePermission must be false (no audio is recorded)');
  const store = (x.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-secure-store')?.[1];
  if (store?.faceIDPermission !== false) e.push('expo-secure-store faceIDPermission must be false (the application never asks for Face ID; without it a default text claims that it does)');
  if (x.ios?.infoPlist?.ITSAppUsesNonExemptEncryption !== false) e.push('ios.infoPlist.ITSAppUsesNonExemptEncryption must be declared (false: standard HTTPS only)');
  for (const [name, prof] of Object.entries(eas.build ?? {})) {
    const url = prof.env?.EXPO_PUBLIC_TROPOS_API_URL;
    if (!url) { e.push(`eas profile ${name}: EXPO_PUBLIC_TROPOS_API_URL missing`); continue; }
    if (name !== 'development' && !url.startsWith('https://')) e.push(`eas profile ${name}: API URL must be https`);
    if (release && name !== 'development' && /\.invalid(\/|$)/.test(url)) e.push(`eas profile ${name}: API URL is still a placeholder (${url})`);
    if (prof.distribution === 'store' && !prof.autoIncrement) e.push(`eas profile ${name}: store builds must autoIncrement`);
  }
  if (release && JSON.stringify(eas.submit ?? {}).includes('REPLACE_WITH')) e.push('eas submit still contains a REPLACE_WITH placeholder');
  return e;
}
if (startedDirectly(import.meta.url)) {
  const errs = validate(JSON.parse(readFileSync(path.join(dir, 'app.json'), 'utf8')), JSON.parse(readFileSync(path.join(dir, 'eas.json'), 'utf8')), { release });
  for (const m of errs) console.error(`✗ ${m}`);
  console.log(errs.length ? `${errs.length} problem(s)${release ? ' (release mode)' : ''}` : `native configuration OK${release ? ' (release mode)' : ''}`);
  process.exit(errs.length ? 1 : 0);
}
