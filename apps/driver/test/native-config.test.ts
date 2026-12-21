// C.9.2.5: the native build configuration is validated statically (not a device test).
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validate } from '../scripts/validate-native-config.mjs';

const app = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));

describe('Driver native configuration', () => {
  it('the committed app.json and eas.json pass the development checks', () => {
    expect(validate(app, eas)).toEqual([]);
  });
  it('release mode refuses placeholder hosts and IDs until REAP supplies them', () => {
    const errs: string[] = validate(app, eas, { release: true });
    expect(errs.some((e) => e.includes('placeholder'))).toBe(true);
  });
  it('an unjustified permission or a missing block is reported', () => {
    const bad = structuredClone(app);
    bad.expo.android.permissions.push('android.permission.ACCESS_FINE_LOCATION');
    bad.expo.android.blockedPermissions = [];
    const errs: string[] = validate(bad, eas);
    expect(errs.join('\n')).toMatch(/unexpected Android permission android.permission.ACCESS_FINE_LOCATION/);
    expect(errs.join('\n')).toMatch(/ACCESS_BACKGROUND_LOCATION must be in android.blockedPermissions/);
    expect(errs.join('\n')).toMatch(/USE_BIOMETRIC must be in android.blockedPermissions/);
  });
  it('Face ID is not declared, because the application never asks for it', () => {
    const bad = structuredClone(app);
    bad.expo.plugins = bad.expo.plugins.map((p: unknown) => (Array.isArray(p) && p[0] === 'expo-secure-store' ? 'expo-secure-store' : p));
    expect(validate(bad, eas).join('\n')).toMatch(/faceIDPermission must be false/);
    // The declaration would become necessary again with either of these.
    const src = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(String(f))).map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')).join('\n');
    expect(src).not.toMatch(/requireAuthentication|canUseBiometricAuthentication|getInstallReferrerAsync|setBadgeCountAsync/);
  });
});
