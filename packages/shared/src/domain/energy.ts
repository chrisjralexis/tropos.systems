// Renewable energy performance metrics — methodology tropos.energy.v1.
// Functions return null instead of guessing when an input is missing; the UI
// must then show the metric as unavailable. See docs/standards/DATA-STANDARDS.md.

export interface EnergyInterval {
  /** Interval start, ISO UTC. */
  start: string;
  generationKwh: number | null;
  consumptionKwh: number | null;
  gridImportKwh: number | null;
  gridExportKwh: number | null;
  batteryChargeKwh: number | null;
  batteryDischargeKwh: number | null;
  /** Plane-of-array irradiation for the interval, kWh/m². */
  poaIrradiationKwhM2?: number | null;
}

export interface EnergyTotals {
  generationKwh: number;
  consumptionKwh: number;
  gridImportKwh: number;
  gridExportKwh: number;
  batteryChargeKwh: number;
  batteryDischargeKwh: number;
  poaIrradiationKwhM2: number | null;
  intervals: number;
  /** Intervals with any missing core value. */
  incompleteIntervals: number;
}

export function sumIntervals(rows: EnergyInterval[]): EnergyTotals {
  const t: EnergyTotals = {
    generationKwh: 0, consumptionKwh: 0, gridImportKwh: 0, gridExportKwh: 0,
    batteryChargeKwh: 0, batteryDischargeKwh: 0, poaIrradiationKwhM2: 0, intervals: rows.length, incompleteIntervals: 0,
  };
  let irrMissing = false;
  for (const r of rows) {
    if (r.generationKwh == null || r.consumptionKwh == null || r.gridImportKwh == null || r.gridExportKwh == null) t.incompleteIntervals++;
    t.generationKwh += r.generationKwh ?? 0;
    t.consumptionKwh += r.consumptionKwh ?? 0;
    t.gridImportKwh += r.gridImportKwh ?? 0;
    t.gridExportKwh += r.gridExportKwh ?? 0;
    t.batteryChargeKwh += r.batteryChargeKwh ?? 0;
    t.batteryDischargeKwh += r.batteryDischargeKwh ?? 0;
    if (r.poaIrradiationKwhM2 == null) irrMissing = true;
    else t.poaIrradiationKwhM2 = (t.poaIrradiationKwhM2 ?? 0) + r.poaIrradiationKwhM2;
  }
  if (irrMissing) t.poaIrradiationKwhM2 = null;
  return t;
}

const ratio = (n: number, d: number) => (d > 0 ? n / d : null);

/**
 * What is left of `whole` after `part` was taken away, as a share. Two meters never agree exactly, so up to 2 % too much reads as none left. More than
 * that is no share at all: a battery that was charged from the grid, or a meter that is wrong or connected the other way round. Then it is not known
 * (null); before C.11H the page and the report said "-25 %".
 */
const METERS_DIFFER = 0.02;
export function shareLeft(whole: number, part: number): number | null {
  const r = ratio(whole - part, whole);
  return r == null || r < -METERS_DIFFER ? null : Math.max(0, r);
}

/** Share of PV generation consumed on site (directly or via battery): (gen − export) / gen. */
export function selfConsumption(t: Pick<EnergyTotals, 'generationKwh' | 'gridExportKwh'>): number | null {
  return shareLeft(t.generationKwh, t.gridExportKwh);
}

/** Share of consumption met without the grid: (consumption − import) / consumption. */
export function selfSufficiency(t: EnergyTotals): number | null {
  return shareLeft(t.consumptionKwh, t.gridImportKwh);
}

/** Specific yield, kWh per kWp over the period. */
export function specificYield(generationKwh: number, dcCapacityKwp: number): number | null {
  return ratio(generationKwh, dcCapacityKwp);
}

/**
 * Performance ratio (IEC 61724-1 simplified): final yield / reference yield
 *   PR = (E / P_dc) / (H_poa / G_stc), G_stc = 1 kW/m².
 * Returns null without measured plane-of-array irradiation — never estimated.
 */
export function performanceRatio(generationKwh: number, dcCapacityKwp: number, poaIrradiationKwhM2: number | null): number | null {
  if (poaIrradiationKwhM2 == null || poaIrradiationKwhM2 <= 0 || dcCapacityKwp <= 0) return null;
  return generationKwh / dcCapacityKwp / poaIrradiationKwhM2;
}

/** Availability: share of intervals in which the system reported and was not faulted. */
export function availability(reportingIntervals: number, faultedIntervals: number, expectedIntervals: number): number | null {
  return ratio(Math.max(0, reportingIntervals - faultedIntervals), expectedIntervals);
}

/** Expected generation = kWp × reference specific yield for the period × derate. Estimated value. */
export function expectedGenerationKwh(dcCapacityKwp: number, refSpecificYieldKwhPerKwp: number, derate = 1): number {
  return dcCapacityKwp * refSpecificYieldKwhPerKwp * derate;
}

export interface UnderperformanceFinding {
  ratio: number;
  severity: 'none' | 'watch' | 'investigate';
  basis: 'irradiance-adjusted' | 'expected-yield';
}

/**
 * Flag underperformance. Prefers PR (weather adjusted) when irradiance exists,
 * otherwise compares to an expected-yield model (estimated; lower confidence).
 */
export function underperformance(actualKwh: number, expectedKwh: number, pr: number | null, prThreshold = 0.75): UnderperformanceFinding | null {
  if (pr != null) {
    const sev = pr >= prThreshold ? 'none' : pr >= prThreshold - 0.1 ? 'watch' : 'investigate';
    return { ratio: pr, severity: sev, basis: 'irradiance-adjusted' };
  }
  if (expectedKwh <= 0) return null;
  const r = actualKwh / expectedKwh;
  return { ratio: r, severity: r >= 0.9 ? 'none' : r >= 0.8 ? 'watch' : 'investigate', basis: 'expected-yield' };
}

/** Estimated bill savings: self-consumed kWh × import tariff + export kWh × export credit. Null when the self-consumed part cannot be known (shareLeft). */
export function estimatedSavingsMinor(t: Pick<EnergyTotals, 'generationKwh' | 'gridExportKwh'>, importMinorPerKwh: number, exportMinorPerKwh: number): number | null {
  if (t.gridExportKwh > t.generationKwh * (1 + METERS_DIFFER)) return null;
  const selfUsed = Math.max(0, t.generationKwh - t.gridExportKwh);
  return Math.round(selfUsed * importMinorPerKwh + t.gridExportKwh * exportMinorPerKwh);
}

/** Energy-balance sanity check (catches bad adapter mappings). Tolerance in kWh. */
export function balanceError(t: EnergyTotals): number {
  // gen + import + discharge = consumption + export + charge (losses ignored)
  return t.generationKwh + t.gridImportKwh + t.batteryDischargeKwh - (t.consumptionKwh + t.gridExportKwh + t.batteryChargeKwh);
}

/** Control modes — anything beyond `recommend` stays disabled (see rbac.ENERGY_CONTROL_ENABLED). */
export type EnergyManagementMode = 'monitor' | 'recommend' | 'supervised_control' | 'autonomous';

/** Work-order lifecycle (C.5.4, JRN-B-01). "done" and "cancelled" are terminal: a closed order keeps its findings
 *  and completion time, and the alarm it cleared stays cleared; further work on the asset is a new work order. */
export type WorkOrderState = 'open' | 'scheduled' | 'in_progress' | 'done' | 'cancelled';
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderState, readonly WorkOrderState[]> = {
  open: ['scheduled', 'in_progress', 'done', 'cancelled'],
  scheduled: ['open', 'in_progress', 'done', 'cancelled'],
  in_progress: ['scheduled', 'done', 'cancelled'],
  done: [],
  cancelled: [],
};
export const canMoveWorkOrder = (from: WorkOrderState, to: WorkOrderState) => WORK_ORDER_TRANSITIONS[from]?.includes(to) ?? false;

/** C.9.1 (AI-09): the Energy Copilot's fixed questions. The server treats any other text as free text, which an external
 *  AI provider refuses (a typed question can contain customer or personal details whatever the site's data class). */
export const COPILOT_QUESTIONS = [
  'How did this site perform over the last 30 days?',
  'Which indicators have no data, and why does it matter?',
  'What should an engineer check on the next site visit?',
] as const;
export const isCopilotQuestion = (q: string) => (COPILOT_QUESTIONS as readonly string[]).includes(q.trim());
