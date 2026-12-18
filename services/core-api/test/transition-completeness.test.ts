// Phase 6.5: a year built from twelve monthly datasets is a complete year only if every system is complete.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness } from './helpers';
import { yearInputs } from '../src/services/transition-data';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('twelve monthly datasets vs national completeness', () => {
  it('2025 from twelve months is complete for the seeded systems; adding a system with no data makes it months_incomplete', async () => {
    await h.deps.db.sys(async (q) => {
      // Without the annual 2025 generation dataset, the year must be derived from the twelve monthly datasets.
      const used = (await q.query<any>(`SELECT * FROM transition_datasets WHERE jurisdiction='GD' AND state='published'`)).rows
        .filter((d) => !(d.kind === 'generation' && d.period_label === '2025'));
      expect(used.filter((d) => d.kind === 'generation' && String(d.period_label).startsWith('2025-'))).toHaveLength(12);
      const systems = (await q.query<any>(`SELECT id FROM transition_systems WHERE jurisdiction='GD' ORDER BY id`)).rows.map((r) => r.id);
      const ok = await yearInputs(q, used, '2025');
      expect(ok.basis).toBe('derived_12_months');
      const bad = await yearInputs(q, used, '2025', [...systems, 'GD-UNREPORTED']);
      expect(bad.basis).toBe('months_incomplete');
      expect(bad.notes[0]).toMatch(/This is not a complete year; national annual figures are unavailable/);
      expect(bad.notes[0]).toMatch(/GD-UNREPORTED: no generation_mwh data reported/);
    });
  });
});
