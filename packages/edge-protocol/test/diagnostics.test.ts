import { describe, expect, it } from 'vitest';
import { comparePrePost, summariseWindow, DIAGNOSTIC_MIN_SAMPLES } from '../src/index';

const at = (m: number) => new Date(Date.UTC(2026, 11, 19, 10, m)).toISOString();
const r = (m: number, value: number | null, quality = 'good') => ({ observedAt: at(m), value, quality });

describe('diagnostic before/after comparison', () => {
  it('splits at the intervention and reports the change of mean only with enough good readings on both sides', () => {
    const readings = [r(1, 2), r(2, 2.2), r(3, 1.8), r(4, null, 'comm_error'), r(6, 4), r(7, 4.2), r(8, 3.8)];
    const c = comparePrePost(readings, 'instantaneous', { from: at(0), to: at(10) }, at(5));
    expect(c.before).toMatchObject({ readings: 4, good: 3, commError: 1, mean: 2, min: 1.8, max: 2.2 });
    expect(c.after).toMatchObject({ readings: 3, good: 3, mean: 4 });
    expect(c.meanChange).toBe(2);
    expect(c.note).toBeNull();
  });

  it('gives no change when a side is thin, and says why', () => {
    const c = comparePrePost([r(1, 2), r(6, 4), r(7, 4), r(8, 4)], 'instantaneous', { from: at(0), to: at(10) }, at(5));
    expect(c.meanChange).toBeNull();
    expect(c.note).toContain(String(DIAGNOSTIC_MIN_SAMPLES));
  });

  it('counters report energy per side; a reset is flagged, never bridged', () => {
    const readings = [r(1, 100), r(2, 100.5), r(3, 101), r(6, 5), r(7, 5.4)];
    const c = comparePrePost(readings, 'cumulative', { from: at(0), to: at(10) }, at(5));
    expect(c.before.energyKwh).toBe(1);
    expect(c.after.energyKwh).toBe(0.4);
    expect(c.meanChange).toBeNull();
    const whole = summariseWindow(readings, 'cumulative', at(0), at(10));
    expect(whole.resets).toBe(1);
    expect(whole.energyKwh).toBe(1.4);
  });

  it('invalid readings are counted, never averaged; an empty side has nulls, not zeros', () => {
    const s = summariseWindow([r(1, null, 'invalid'), r(2, null, 'invalid')], 'instantaneous', at(0), at(5));
    expect(s).toMatchObject({ readings: 2, good: 0, invalid: 2, mean: null, min: null, max: null, first: null });
    const e = summariseWindow([], 'cumulative', at(0), at(5));
    expect(e.energyKwh).toBeNull();
  });

  it('state parameters list distinct values', () => {
    const s = summariseWindow([r(1, 512), r(2, 512), r(3, 768)], 'state', at(0), at(5));
    expect(s.states).toEqual([512, 768]);
  });
});
