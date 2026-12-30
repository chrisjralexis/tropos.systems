// What Tropos Intelligence shows, whichever product it comes from (ADR-0013, docs/119-shared-intelligence.md, docs/120-intelligence-of-every-product.md).
//
// A product calculates and writes; Tropos Core decides who may read it; a model may only choose among the statements it was offered. These are the
// types that the products share. A statement carries its qualification in the same text, so that no screen, message or model can show the claim
// without it.

export type EvidenceProduct = 'energy' | 'field' | 'edge' | 'operations' | 'driver' | 'transition' | 'core';
/** `unknown`: what the evidence cannot tell, as an answer to a question. */
export type StatementKind = 'observation' | 'hypothesis' | 'check' | 'unknown';

/** One piece of evidence, as the caller may see it. It never holds an amount of money, a name of a person or a text that somebody typed. */
export interface EvidenceRef {
  /** Opened again, with a new check of the right to it, by GET /v1/intelligence/evidence/{ref}. */
  ref: string;
  product: EvidenceProduct;
  kind: string;
  entity: { kind: 'energy_site' | 'service_visit' | 'edge_gateway' | 'charging_network' | 'charging_session' | 'jurisdiction' | 'platform'; id: string };
  /** The first and the last day it speaks of, on the clock of the facility. */
  period: { from: string; to: string; timeZone: string } | null;
  source: string;
  freshness: { state: 'current' | 'behind' | 'changed'; asOf: string; text: string };
  /** `not_proven`: the readings do not show it. `superseded`: they did, and readings that came later do not any more. */
  validity: 'valid' | 'not_proven' | 'superseded';
  /** Share of the readings that it needs, 0 to 1; null where that has no meaning. */
  coverage: number | null;
  methodology: string | null;
  limitations: string[];
  /** Where the application of this product shows it. null: the caller has no such page. */
  link: string | null;
}
/** `subject`: the one thing of several that a statement speaks of, by the name that people gave it. It is for the page only: a model never receives it. */
export interface EvidenceStatement { id: string; kind: StatementKind; text: string; evidence: string[]; source: string; uncertainty: string; subject?: { id: string; label: string } }
export interface Explained {
  evidence: EvidenceRef[];
  statements: EvidenceStatement[];
  /** What nobody can say from this evidence. Shown with every answer. */
  unknown: string[];
  notice: string;
}

/** The questions a screen offers. The server knows which kinds of statement answer each, and offers a model nothing else. */
export const OUTPUT_QUESTIONS = ['What was found, and how sure is it?', 'What could explain it?', 'What should somebody check on site?', 'Has the output recovered since the work?'] as const;
export const VISIT_QUESTIONS = ['Why was this visit ordered?', 'What should I check, and why?', 'What is not known?'] as const;
/** One bounded use for each of the other products (docs/120), asked at POST /v1/intelligence/evidence/{ref}/ask. */
export const GATEWAY_QUESTIONS = ['When did this gateway last deliver data?', 'Where are the gaps in its readings?', 'What could explain a gap, and what can somebody check?'] as const;
export const CHARGER_QUESTIONS = ['Which chargers need investigation?', 'Is it an outage, or is only the data missing?', 'What can somebody check?'] as const;
export const SESSION_QUESTIONS = ['What explains this session?', 'What is still open?'] as const;
export const PERIOD_QUESTIONS = ['Which periods or submissions are incomplete?', 'Which years can be compared?'] as const;
export const WORK_QUESTIONS = ['Which background work or connections need attention?', 'When did each of them last succeed?'] as const;
export const PRODUCT_QUESTIONS = [...GATEWAY_QUESTIONS, ...CHARGER_QUESTIONS, ...SESSION_QUESTIONS, ...PERIOD_QUESTIONS, ...WORK_QUESTIONS] as const;
/** A question of a list. Anything else is text that a person typed. */
export const isEvidenceQuestion = (q: string) => ([...OUTPUT_QUESTIONS, ...VISIT_QUESTIONS, ...PRODUCT_QUESTIONS] as readonly string[]).includes(q.trim());

/** Whole days that a finding about the output rests on, and that have to pass after the work before anything is said about it: the same number on
 *  both sides, because a day of rain is not a fault and a day of sun is not a repair. A choice of policy that awaits the engineer (docs/119 §4). */
export const OUTPUT_DAYS = 7;
export type OutputStatus = 'below' | 'normal' | 'unknown';
/** `restored`: over the days after the work the output was not below the mark. It does not say why. `changed`: the last days that were read say something
 *  else than the days after the work, in either direction. */
export type RecoveryState = 'unknown' | 'restored' | 'not_restored' | 'changed';
export type WorkState = 'none' | 'ordered' | 'on_site' | 'recorded' | 'completed' | 'cancelled';
