// C.9.4.9: synthetic evaluation set for the Copilot claim check. A number appearing in the evidence does NOT make a
// statement correct: the value must come from a cited item with a compatible unit. Each case states what a model might
// write and whether Tropos must accept it. Synthetic figures only; no customer data.
import { describe, expect, it } from 'vitest';
import { unsupportedFigures, type Evidence } from '../src/services/intelligence';

const E = (ref: string, label: string, value: number | string | null, unit: string | null): Evidence => ({ ref, label, value, unit, quality: 'measured' });
const pr = E('kpi.pr', 'Performance ratio (last 30 days)', 0.81, 'ratio');
const gen = E('kpi.gen', 'Generation (last 30 days)', 12_400, 'kWh');
const sy = E('kpi.sy', 'Specific yield (last 30 days)', 4.13, 'kWh/kWp');
const avail = E('kpi.avail', 'Inverter availability', 97.5, '%');
const exp = E('kpi.export', 'Export to grid', 3.2, 'MWh');

type Case = { name: string; statement: string; cited: Evidence[]; supported: boolean };
const CASES: Case[] = [
  { name: 'ratio stated as a percentage', statement: 'The performance ratio was 81 % over the period.', cited: [pr], supported: true },
  { name: 'ratio stated as a fraction', statement: 'The performance ratio was 0.81.', cited: [pr], supported: true },
  { name: 'energy at the precision written', statement: 'The site generated 12,400 kWh.', cited: [gen], supported: true },
  { name: 'kWh evidence stated in MWh', statement: 'The site generated 12.4 MWh.', cited: [gen], supported: true },
  { name: 'MWh evidence stated in kWh', statement: 'It exported 3200 kWh.', cited: [exp], supported: true },
  { name: 'specific yield with its unit', statement: 'Specific yield was 4.13 kWh/kWp.', cited: [sy], supported: true },
  { name: 'period from the label as days', statement: 'Over the last 30 days the PR was 81 %.', cited: [pr], supported: true },
  // Numbers that appear in the evidence but do not support the claim:
  { name: 'right number, wrong unit (energy value claimed as %)', statement: 'Losses were 12400 %.', cited: [gen], supported: false },
  { name: 'label number used as energy', statement: 'The site generated 30 kWh.', cited: [pr], supported: false },
  { name: 'label number used as a percentage', statement: 'Availability was 30 %.', cited: [pr], supported: false },
  { name: 'percentage evidence claimed as energy', statement: 'The inverter produced 97.5 kWh.', cited: [avail], supported: false },
  { name: 'specific yield claimed as energy', statement: 'Generation was 4.13 kWh.', cited: [sy], supported: false },
  { name: 'a figure from evidence that is not cited', statement: 'Specific yield was 4.13 kWh/kWp.', cited: [pr, gen], supported: false },
  { name: 'rounded beyond the precision written', statement: 'The performance ratio was 82 %.', cited: [pr], supported: false },
  { name: 'invented period', statement: 'Over the last 7 days the PR was 81 %.', cited: [pr], supported: false },
  { name: 'energy off by the MWh/kWh factor', statement: 'The site generated 12400 MWh.', cited: [gen], supported: false },
];

describe('Copilot claim evaluation set (C.9.4.9)', () => {
  for (const c of CASES) it(`${c.supported ? 'accepts' : 'refuses'}: ${c.name}`, () => {
    const bad = unsupportedFigures(c.statement, c.cited);
    if (c.supported) expect(bad, c.statement).toEqual([]);
    else expect(bad.length, c.statement).toBeGreaterThan(0);
  });
  it('summary: every case behaves as stated', () => {
    const wrong = CASES.filter((c) => (unsupportedFigures(c.statement, c.cited).length === 0) !== c.supported).map((c) => c.name);
    expect(wrong).toEqual([]);
  });
});
