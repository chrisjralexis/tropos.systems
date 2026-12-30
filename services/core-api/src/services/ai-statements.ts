// C.10: the AI chooses, Tropos writes (ADR-0011, docs/105-intelligence-evaluation.md).
//
// From the calculated evidence, Tropos lists every statement it is prepared to make: what each indicator was, which values
// can be compared, which causes are POSSIBLE for what was observed, and what a person could check. Each has an id. The
// model receives the question and this list and returns ids. It cannot write a word that a user sees, so it cannot state a
// wrong figure, unit or direction, invent a reading, give a command, claim to have acted, reach a professional conclusion,
// or pass on text planted in a record. What it can still do is choose badly; docs/105 §6 says how that must be evaluated.
//
// The possible causes and checks are general knowledge about PV systems, offered only when the evidence shows the matching
// situation (output below the expected level, lost availability, missing readings, recorded faults). They are sign or
// presence tests, with no threshold. REAP's engineering lead still has to review the wording (OA-C10-01).
import { z } from 'zod';
import { MONEY_KPIS, NIGHTS_MISSING } from '@tropos/shared';
import type { Evidence } from './intelligence';

export type StatementKind = 'observation' | 'hypothesis' | 'check' | 'unknown';
export interface Statement { id: string; kind: StatementKind; text: string; evidence: string[] }
export interface CopilotAnswer { summary: string; findings: { id?: string; statement: string; kind: StatementKind; evidence: string[] }[]; limitations: string[] }

/** What a model may return: ids from the list, and whether they answer the question. Any other field is refused. */
export const CopilotChoice = z.strictObject({ answered: z.boolean(), statements: z.array(z.string().max(120)).max(8) });

const idOf = (e: Evidence) => e.ref.replace(/^[a-z]+:/, '');
const lower = (label: string) => (/^[A-Z][a-z]/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label);
const num = (v: number, min = 0) => v.toLocaleString('en-GB', { minimumFractionDigits: min, maximumFractionDigits: 2 });
function amount(e: Evidence, v = e.value): string {
  if (typeof v !== 'number') return String(v);
  if (!e.unit || e.label.toLowerCase().endsWith(e.unit)) return num(v);                    // "full cycles were 21.4"
  return /^[A-Z]{3}$/.test(e.unit) ? `${e.unit} ${num(v, 2)}` : `${num(v)} ${e.unit}`;    // XCD 6,120.40; 8,412.6 kWh
}
/** "(measured)", "(estimate; simulated)": what kind of figure this is, and what the calculation noted about it. */
function basis(e: Evidence): string {
  const parts = [e.estimate ? 'estimate' : '', e.quality === 'estimated' && e.estimate ? '' : e.quality, e.note ?? ''].filter(Boolean);
  return parts.length ? ` (${parts.join('; ')})` : '';
}
const PLURAL = /losses|savings|emissions|cycles$/i;

function valueOf(e: Evidence): string {
  if (e.value === null) return `There is no value for ${lower(e.label)}${e.note ? `: ${e.note}` : ''}.`;
  const v = e.value, id = idOf(e);
  if (typeof v === 'number' && id === 'performance_deviation')
    return `Generation was ${v === 0 ? 'at' : `${amount(e, Math.abs(v))} ${v < 0 ? 'below' : 'above'}`} the expected level${basis(e)}.`;
  if (typeof v === 'number' && e.unit === 'count') return `${e.label} recorded: ${num(v)}${basis(e)}.`;
  return `${e.label} ${PLURAL.test(e.label) ? 'were' : 'was'} ${amount(e)}${basis(e)}.`;
}

/** Pairs that mean something when compared; both must have a value in the same unit. Totals that do not cover the whole
 *  period are not compared: their gaps may differ. Expected generation is calculated for the same intervals as generation. */
const PAIRS = [['generation', 'expected_generation'], ['grid_export', 'grid_import'], ['generation', 'grid_import'], ['generation', 'grid_export']] as const;

type Situation = 'lower_output' | 'higher_output' | 'lost_availability' | 'missing_readings' | 'faults' | 'unconfirmed_tariffs';
function situation(e: Evidence): Situation | null {
  const v = e.value, id = idOf(e);
  if (typeof v !== 'number') return null;
  if (id === 'performance_deviation') return v < 0 ? 'lower_output' : v > 0 ? 'higher_output' : null;
  if (id === 'plant_availability' || id === 'inverter_availability') return v < 100 ? 'lost_availability' : null;
  if (id === 'data_completeness') return v < 100 && e.note !== NIGHTS_MISSING ? 'missing_readings' : null; // C.10.9: a source without nights is no interrupted connection
  if (id === 'fault_history') return v > 0 ? 'faults' : null;
  if (MONEY_KPIS.has(id)) return /placeholders/.test(e.note ?? '') ? 'unconfirmed_tariffs' : null;
  return null;
}
const WHAT: Partial<Record<Situation, string>> = { lower_output: 'the lower output', higher_output: 'the higher output', lost_availability: 'the lost availability', missing_readings: 'the missing readings' };
export const CAUSES: Partial<Record<Situation, Record<string, string>>> = {
  lower_output: {
    weather: 'less sunshine than the reference yield assumes', soiling: 'dirt or dust on the modules', shading: 'shading of the modules',
    out_of_service: 'equipment that was out of service for part of the period', output_limited: 'output limited by a setting or by the grid', reference: 'a reference yield that does not suit this site',
  },
  higher_output: { weather: 'more sunshine than the reference yield assumes', reference: 'a reference yield that does not suit this site' },
  lost_availability: { out_of_service: 'equipment that was out of service', grid: 'an interruption of the grid supply', readings: 'a fault in the readings rather than in the equipment' },
  missing_readings: { communication: 'an interrupted connection between the site and Tropos', meter: 'a meter or sensor that did not report' },
};
export const CHECKS: Record<Situation, Record<string, string>> = {
  lower_output: { modules: 'look at the modules for dirt, shading or damage', irradiance: 'compare the output with irradiance measured on site', meter: 'compare the generation reading with the meter on site', reference: 'ask an engineer whether the reference yield suits this site' },
  higher_output: { irradiance: 'compare the output with irradiance measured on site', reference: 'ask an engineer whether the reference yield suits this site' },
  lost_availability: { log: 'read the equipment\'s own event log for the period', alarms: 'compare the times of lost availability with the alarm history' },
  missing_readings: { times: 'find out when readings are missing and whether the site was connected at those times', meter: 'compare the readings with the utility meter' },
  faults: { review: 'have a qualified person review the recorded faults and what was done about them' },
  unconfirmed_tariffs: { tariffs: 'confirm the site\'s tariffs before using the savings figure' },
};

/** Every statement Tropos is prepared to make about this evidence. Context (the period) is not a statement. */
export function statementsFor(evidence: Evidence[]): Statement[] {
  const items = evidence.filter((e) => !e.ref.startsWith('context:'));
  const out: Statement[] = items.map((e) => ({ id: `value:${idOf(e)}`, kind: 'observation', text: valueOf(e), evidence: [e.ref] }));
  for (const [x, y] of PAIRS) {
    const a = items.find((e) => idOf(e) === x), b = items.find((e) => idOf(e) === y);
    if (typeof a?.value !== 'number' || typeof b?.value !== 'number' || a.unit !== b.unit) continue;
    if (y !== 'expected_generation' && [a, b].some((e) => /^covers/.test(e.note ?? ''))) continue;
    out.push({ id: `compare:${x}:${y}`, kind: 'observation', evidence: [a.ref, b.ref],
      text: `${a.label} (${amount(a)}) was ${a.value > b.value ? 'higher than' : a.value < b.value ? 'lower than' : 'the same as'} ${lower(b.label)} (${amount(b)}).` });
  }
  for (const e of items) {
    const s = situation(e);
    if (!s) continue;
    for (const [id, text] of Object.entries(CAUSES[s] ?? {})) out.push({ id: `cause:${idOf(e)}:${id}`, kind: 'hypothesis', evidence: [e.ref], text: `A possible cause of ${WHAT[s]}: ${text}. This has not been confirmed.` });
    for (const [id, text] of Object.entries(CHECKS[s])) out.push({ id: `check:${idOf(e)}:${id}`, kind: 'check', evidence: [e.ref], text: `Worth checking: ${text}.` });
  }
  return out;
}

/** The answer in Tropos's words, or why the choice was refused. A hypothesis or check never appears without its fact. */
export function answerFrom(choice: z.infer<typeof CopilotChoice>, statements: Statement[], evidence: Evidence[]): { answer: CopilotAnswer } | { refused: string } {
  const byId = new Map(statements.map((s) => [s.id, s])), chosen = new Map<string, Statement>();
  for (const id of choice.statements) {
    const s = byId.get(id);
    if (!s) return { refused: 'the answer chose a statement it was not offered' };
    if (s.kind !== 'observation') for (const f of statements) if (f.id.startsWith('value:') && s.evidence.includes(f.evidence[0]!)) chosen.set(f.id, f);
    chosen.set(id, s);
  }
  if (choice.answered && !chosen.size) return { refused: 'the answer chose no statement' };
  const items = evidence.filter((e) => !e.ref.startsWith('context:')), period = evidence.find((e) => e.ref === 'context:period')?.value;
  const none = items.filter((e) => e.value === null).length;
  const basisLine = `Tropos calculated ${items.length} indicators${period ? ` for ${period}` : ''}${none ? `; ${none} of them ha${none === 1 ? 's' : 've'} no value` : ''}.`;
  return { answer: {
    summary: choice.answered ? basisLine : `The calculated indicators do not answer this question. Ask a qualified person. ${basisLine}`,
    findings: [...chosen.values()].map((s) => ({ statement: s.text, kind: s.kind, evidence: s.evidence })),
    limitations: ['The AI model chose which statements to show. Tropos wrote and calculated every one of them.'],
  } };
}

/** The same for statements that a product wrote for one request (ADR-0013). The ids belong to that request: one of an earlier answer, of another
 *  facility or of the model's own making is not in the list, and refuses the whole choice. `required` is shown whatever the model chose, first: what a
 *  reader must know before anything else. The model cannot leave it out. */
export function chosenOf(choice: z.infer<typeof CopilotChoice>, offered: Statement[], required: string[]): { answer: CopilotAnswer } | { refused: string } {
  const byId = new Map(offered.map((s) => [s.id, s]));
  if (choice.statements.some((id) => !byId.has(id))) return { refused: 'the answer chose a statement it was not offered' };
  if (choice.answered && !choice.statements.length) return { refused: 'the answer chose no statement' };
  const chosen = choice.answered ? choice.statements : [];
  // A choice of nothing but what is shown anyway answers no question.
  return { answer: { summary: chosen.some((id) => !required.includes(id)) ? 'chosen' : 'none',
    findings: [...new Set([...required, ...chosen])].map((id) => byId.get(id)!).map((s) => ({ id: s.id, statement: s.text, kind: s.kind, evidence: s.evidence })),
    limitations: ['The AI model chose which statements to show. Tropos wrote and calculated every one of them.'] } };
}
