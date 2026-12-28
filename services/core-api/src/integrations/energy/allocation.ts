// Energy at the precision of the database (NUMERIC(12,4) kWh, NUMERIC(8,5) kWh/m²): the one place where a source value is rounded before it is
// divided or differenced. Rounding the parts instead of the whole changed totals: 1.0002 kWh in an hour became 1.0004 (C.11H, DBG-03 and DBG-04).

/** Units of a kWh in the database. */
export const KWH_SCALE = 10_000;
const Q = 900_000; // 15 min

/** The share of part `index` (from 0) of `parts` equal parts. The shares add up to the rounded value and differ by at most one unit. */
export function storedShare(value: number, scale: number, parts: number, index: number): number {
  const units = Math.round(value * scale);
  if (parts === 1) return units / scale;
  return (Math.round(units * (index + 1) / parts) - Math.round(units * index / parts)) / scale;
}

/** Energy between two readings of a register. Each reading is rounded, not the difference: so the intervals of a day add up to its last reading minus its first. */
export const storedDifference = (from: number, to: number, scale = KWH_SCALE): number => (Math.round(to * scale) - Math.round(from * scale)) / scale;

/** A value of a manufacturer's payload, or null. `Number('')` and `Number(null)` are 0: a blank would become "nothing generated". */
export function reading(v: unknown): number | null {
  if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return null;
  const n = Number(v); return Number.isFinite(n) ? n : null;
}

/**
 * Interval energy from the readings of a register, one every 15 minutes, in order of time. An interval needs both its readings: energy across a
 * gap is known, but not when it was generated, so it is in no interval (the rule of the file import, docs/53). A lower reading is a reset or a new meter.
 */
export function registerIntervals(rows: { t: number; kwh: number | null }[]): { t: number; kwh: number | null }[] {
  const out: { t: number; kwh: number | null }[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]!, b = rows[i]!, whole = b.t - a.t === Q && a.kwh != null && b.kwh != null && b.kwh >= a.kwh;
    out.push({ t: a.t, kwh: whole ? storedDifference(a.kwh!, b.kwh!) : null });
  }
  return out;
}
