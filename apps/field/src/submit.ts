// C.10.3A: what a technician should know before a visit leaves their hands. Submitting closes the entry forms, and what
// was typed but never recorded is removed from the device once the visit is finished. Tropos Core also refuses a visit
// whose form is incomplete; without a connection that answer used to arrive after the technician had left the site.
import { validateFormAnswers, type FormTemplate } from '@tropos/shared';
import type { VisitDraft } from './offline';

export interface VisitSoFar {
  form: FormTemplate | null;
  savedAnswers: Record<string, unknown> | null;
  draft: VisitDraft;
  /** A photo or file was chosen and not saved yet. */
  fileChosen: boolean;
  /** At least this many records: sent, waiting to send, made on this screen, diagnostic sessions. Only 0 matters. Null when
   *  not known (no connection). */
  records: number | null;
}
const short = (s: string) => (s.length > 60 ? `${s.slice(0, 60).trimEnd()}…` : s);

/** Empty when there is nothing to say: the visit is then submitted at once, as before. */
export function beforeSubmit(v: VisitSoFar): string[] {
  const out: string[] = [], d = v.draft;
  if (d.form) out.push('Answers typed in the form have not been saved.');
  const missing = v.form ? validateFormAnswers(v.form, v.savedAnswers ?? {}, true) : null;
  if (missing) out.push(`The form is not complete: ${missing}. Tropos Core will not accept the visit until it is.`);
  if (d.observation?.text?.trim()) out.push(`An observation is typed but not recorded: “${short(d.observation.text.trim())}”`);
  if (d.measurement?.value?.trim()) out.push(`A measurement is typed but not recorded: ${[d.measurement.parameter, d.measurement.value, d.measurement.unit].filter(Boolean).join(' ')}`);
  if (d.time && (d.time.from || d.time.to)) out.push('Time is typed but not recorded.');
  if (v.fileChosen) out.push('A photo or file is chosen but not saved.');
  else if (d.evidenceNote?.trim()) out.push('A note for a photo is typed, but no photo is saved with it.');
  if (!out.length && v.records === 0) out.push('Nothing has been recorded on this visit.');
  return out;
}
