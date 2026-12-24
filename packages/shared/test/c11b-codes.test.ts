// The suggested code follows a name as people write it; Core remains the one who checks it (C.11B).
import { describe, expect, it } from 'vitest';
import { codeFrom } from '../src/index';

describe('codeFrom', () => {
  it.each([
    ['ten_', 'SYNTHETIC Spice Hotel', 'ten_synthetic_spice_hotel'],
    ['esite_', '  Résidence “Belle Vue” No. 2 ', 'esite_residence_belle_vue_no_2'],
    ['ten_', 'a'.repeat(39) + ' b', 'ten_' + 'a'.repeat(39)],
    ['ten_', '***', 'ten_'],
  ] as const)('%s%s', (prefix, name, code) => { expect(codeFrom(prefix, name)).toBe(code); });
});
