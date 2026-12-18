// C.9.5: every canonical technology identifier has a human label; identifiers themselves are unchanged.
import { describe, expect, it } from 'vitest';
import { GENERATION_TECH, TECHNOLOGY_LABELS, technologyLabel } from '../src';

describe('technology labels', () => {
  it('labels every generation technology and battery storage', () => {
    for (const t of [...GENERATION_TECH, 'battery']) expect(TECHNOLOGY_LABELS[t], t).toMatch(/^[A-Z][a-z]/);
    expect(technologyLabel('solar_distributed')).toBe('Distributed (rooftop) solar');
  });
  it('never guesses a label for an unknown identifier', () => {
    expect(technologyLabel('tidal_x')).toBe('tidal_x');
  });
});
