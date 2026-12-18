// C.9.2.5: the native build configuration is validated statically (not a device test).
import { readFileSync } from 'node:fs';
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
  });
});
