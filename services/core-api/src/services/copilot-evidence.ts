// C.10: what Tropos gives the Energy Copilot, and what Tropos itself says about it (docs/85, docs/105).
//
// The evidence is the calculated indicators, each with its own basis (measured, calculated, estimated, simulated), whether
// it is an estimate, and what the calculation noted about it (why a value is missing, how much of the period it covers).
// The cautions are written by Tropos from the same calculations, never by a model, and are shown with or without an AI
// answer. They contain no threshold of their own: only what was recorded or what the calculation already decided.
import { KPI_METHODS, localDate, MONEY_KPIS, type KpiValue } from '@tropos/shared';
import type { DataBasis } from './energy-report';
import type { Evidence } from './intelligence';

export type CautionKind = 'simulated' | 'no_data' | 'partial' | 'assumption' | 'review';
export interface Caution { kind: CautionKind; text: string; evidence: string[] }

const method = (id: string) => KPI_METHODS.find((m) => m.id === id);
const ref = (id: string) => `kpi:${id}`;
/** Notes meant for the calculation (minor units) are not for a reader of major units. */
const noteOf = (k: KpiValue) => k.note?.replace(/^minor currency units(?:; )?/, '') || null;

export function copilotEvidence(kpis: KpiValue[], o: { from: Date; to: Date; days: number; timeZone: string; money: boolean; currency: string | null }): Evidence[] {
  const day = (d: Date) => localDate(d, o.timeZone);
  return [
    // `to` is the start of the day after the period: the last day of the period is the one before it.
    { ref: 'context:period', label: `Period: last ${o.days} days`, value: `${day(o.from)} to ${day(new Date(o.to.getTime() - 1))}`, unit: null, quality: 'context' },
    // Money only for a role that may see it, and only in a known currency (C.9.0 COP-01): stored in minor units, given in major.
    ...kpis.filter((k) => (o.money && o.currency) || !MONEY_KPIS.has(k.id)).map((k): Evidence => {
      const m = method(k.id), money = MONEY_KPIS.has(k.id), note = noteOf(k);
      return { ref: ref(k.id), label: m?.name ?? k.id, value: money && k.value != null ? Math.round(k.value) / 100 : k.value, unit: money ? o.currency : k.unit || null,
        quality: k.provenance, ...(m?.provenance === 'estimated' ? { estimate: true } : {}), ...(note ? { note } : {}) };
    }),
  ];
}

/** `service`: said by Tropos when the facility was in service for only part of the period. */
export function copilotCautions(evidence: Evidence[], basis: DataBasis, service: string | null = null): Caution[] {
  const items = evidence.filter((e) => e.ref.startsWith('kpi:')), out: Caution[] = [];
  const list = (xs: Evidence[]) => xs.map((e) => (e.note ? `${e.label}: ${e.note}` : e.label)).join('; ');
  if (basis === 'synthetic') out.push({ kind: 'simulated', text: 'These figures come from simulated readings, not from equipment.', evidence: [] });
  if (basis === 'mixed') out.push({ kind: 'simulated', text: 'Some of the readings are simulated. Treat the figures as indicative only.', evidence: [] });
  if (service) out.push({ kind: 'partial', text: service, evidence: [] });
  const empty = items.filter((e) => e.value === null);
  if (empty.length) out.push({ kind: 'no_data', text: `These have no value, so nothing can be concluded about them. ${list(empty)}.`, evidence: empty.map((e) => e.ref) });
  // Also what stands in the middle of a note: a day that was left out, or an export that was silent for hours (stage 1).
  const partial = items.filter((e) => e.value !== null && /^(?:covers|includes hourly)|\bcovers\b|left out|what is missing is not|not in this figure/i.test(e.note ?? ''));
  if (partial.length) out.push({ kind: 'partial', text: `These do not cover the whole period. ${list(partial)}.`, evidence: partial.map((e) => e.ref) });
  // What the meters could not prove against each other stays beside the figure here as well (domain/solar-use.ts).
  const unsure = items.filter((e) => e.value !== null && /\bnot checked: |could not be compared|only roughly|\baccount for\b/.test(e.note ?? ''));
  if (unsure.length) out.push({ kind: 'assumption', text: `The other meters do not confirm these, or only in part. ${list(unsure)}.`, evidence: unsure.map((e) => e.ref) });
  const assumed = items.filter((e) => e.value !== null && /placeholders|site tariffs are confirmed only/.test(e.note ?? ''));
  if (assumed.length) out.push({ kind: 'assumption', text: `These rest on values that nobody has confirmed. ${list(assumed)}.`, evidence: assumed.map((e) => e.ref) });
  // Alarms recorded as critical or major are the plant's own severity, not a judgement made here.
  const faults = items.find((e) => e.ref === ref('fault_history')), counts = /critical (\d+), major (\d+)/.exec(faults?.note ?? '');
  const [critical, major] = [Number(counts?.[1] ?? 0), Number(counts?.[2] ?? 0)];
  if (faults && critical + major > 0) out.push({ kind: 'review', text: `${[critical ? `${critical} critical` : '', major ? `${major} major` : ''].filter(Boolean).join(' and ')} alarm${critical + major === 1 ? '' : 's'} recorded in this period. A qualified person should review the alarm history before anyone acts on an explanation.`, evidence: [faults.ref] });
  return out;
}
