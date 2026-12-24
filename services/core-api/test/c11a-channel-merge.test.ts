// C.11A (H01): the rule by which an import meets what is already there, channel by channel. No database: the rule itself.
import { describe, expect, it } from 'vitest';
import { CHANNELS, entries, held, mergeInterval, type Channel, type Incoming } from '../src/services/energy-basis';

const csv = (source: 'reported' | 'calculated' | 'estimated') => ({ source, quality: 'good' as const, provider: 'csv_import' });
const file = (source: 'reported' | 'calculated' | 'estimated', values: Partial<Record<Channel, number | null>>): Incoming => ({ values, marks: Object.fromEntries(Object.keys(values).map((k) => [k, csv(source)])), row: csv(source) });
const stored = (source: string, provider: string, values: Partial<Record<Channel, number>>, own: object = {}, quality = 'good') => held({ source, quality, provider, channel_provenance: own, ...Object.fromEntries(CHANNELS.map(([k, c]) => [c, values[k] ?? null])) });

describe('an import and an existing interval', () => {
  it('every channel keeps its own origin beside every other, in both orders', () => {
    for (const [a] of CHANNELS) for (const [b] of CHANNELS) if (a !== b) {
      const first = mergeInterval(stored('calculated', 'csv_import', { [a]: 1 }), file('reported', { [b]: 2 }));
      expect([first.values[a], first.values[b], entries(first), first.row.source, first.outcome], `${a}, then ${b}`).toEqual([1, 2, { [a]: csv('calculated') }, 'reported', 'corrected']);
      const second = mergeInterval(stored('reported', 'csv_import', { [b]: 2 }), file('calculated', { [a]: 1 }));
      expect([second.values[a], second.values[b], entries(second), second.row.source], `${b}, then ${a}`).toEqual([1, 2, { [a]: csv('calculated') }, 'reported']); expect(second.filled).toBe(true);
    }
  });
  it('a weaker value never replaces a stronger one, and never lowers its label', () => {
    const r = mergeInterval(stored('reported', 'csv_import', { generation: 2 }), file('calculated', { generation: 9 })); expect([r.values.generation, r.row.source, entries(r), r.outcome, r.filled]).toEqual([2, 'reported', {}, 'kept', false]);
    const vendor = mergeInterval(stored('reported', 'huawei.fusionsolar', { generation: 2 }), file('reported', { generation: 9, consumption: 3 })); expect([vendor.values.generation, vendor.values.consumption, vendor.row.provider, entries(vendor)]).toEqual([2, 3, 'huawei.fusionsolar', { consumption: csv('reported') }]);
  });
  it('a corrected file reaches its channel also beside a stronger one', () => {
    const own = { consumption: csv('calculated') };
    const r = mergeInterval(stored('reported', 'huawei.fusionsolar', { generation: 2, consumption: 1 }, own), file('calculated', { consumption: 1.5 })); expect([r.values.generation, r.values.consumption, entries(r), r.filled]).toEqual([2, 1.5, own, true]);
    expect(mergeInterval(stored('reported', 'huawei.fusionsolar', { generation: 2, consumption: 1.5 }, own), file('calculated', { consumption: 1.5 }))).toMatchObject({ outcome: 'unchanged', filled: false });
  });
  it('a blank cell empties only a value of its own column; a row of nothing but blanks takes nothing away', () => {
    expect(mergeInterval(stored('reported', 'csv_import', { generation: 2, consumption: 1 }), file('reported', { generation: null, consumption: 4 })).values).toMatchObject({ generation: null, consumption: 4 });
    const none: Incoming = { values: { generation: null }, marks: { generation: { ...csv('reported'), quality: 'missing' } }, row: { ...csv('reported'), quality: 'missing' } };
    expect(mergeInterval(stored('reported', 'csv_import', { generation: 2 }), none)).toMatchObject({ outcome: 'unchanged', values: { generation: 2 } });
  });
  it('simulated readings go when real ones arrive; doubtful ones keep their mark beside a good channel', () => {
    expect(mergeInterval(stored('measured', 'synthetic', { generation: 2, consumption: 1 }, {}, 'simulated'), file('reported', { generation: 3 })).values).toMatchObject({ generation: 3, consumption: null });
    const r = mergeInterval(stored('reported', 'huawei.fusionsolar', {}, {}, 'suspect'), file('reported', { consumption: 3 })); expect([r.row.quality, entries(r)]).toEqual(['suspect', { consumption: csv('reported') }]);
  });
});
