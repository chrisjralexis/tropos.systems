// Phase 6.3 §8: the basis of a calendar year follows generation (the denominator of every share indicator).
import { describe, expect, it } from 'vitest';
import { yearBasis } from '../src/services/transition-data';

const ds = (kind: string, period: string) => ({ id: `${kind}-${period}`, kind, period_label: period });
const months = (kind: string, year: string, n: number) => Array.from({ length: n }, (_, i) => ds(kind, `${year}-${String(i + 1).padStart(2, '0')}`));

describe('yearBasis', () => {
  it('an annual capacity dataset does not turn nine months of generation into a full year', () => {
    const used = [ds('capacity', '2026'), ...months('generation', '2026', 9)];
    expect(yearBasis(used, '2026').basis).toBe('year_to_date');
  });
  it('annual generation is an annual dataset; twelve generation months are a derived year', () => {
    expect(yearBasis([ds('generation', '2025'), ...months('generation', '2025', 3)], '2025').basis).toBe('annual_dataset');
    expect(yearBasis([...months('generation', '2025', 12), ...months('capacity', '2025', 4)], '2025').basis).toBe('derived_12_months');
    expect(yearBasis(months('generation', '2025', 11), '2025').basis).toBe('year_to_date');
  });
  it('twelve months of another kind are not twelve months of generation', () => {
    expect(yearBasis([...months('ev', '2025', 12), ...months('generation', '2025', 6)], '2025').basis).toBe('year_to_date');
  });
  it('a year with only an annual capacity dataset presents it; a year with nothing is none; projects and NDC do not count', () => {
    // Phase 6.4 §F: presented, but never as a complete year: no generation was published for it.
    expect(yearBasis([ds('capacity', '2024')], '2024').basis).toBe('annual_other');
    expect(yearBasis([ds('projects', '2024'), ds('ndc', '2024')], '2024').basis).toBe('none');
  });
});
