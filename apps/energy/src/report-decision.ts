// What the customer can still decide about a report (C.11E). Core decides who may answer, and refuses a second answer of the same person; the
// screen used to offer both buttons again, although the answer was already in the table below them.
export type Decision = { status: 'accepted' | 'disputed'; at: string | null; mine?: boolean; by?: string | null };
type Rev = { id: string; revision: number; state: string; acknowledgements: Decision[] };

/** `null`: there is nothing to answer (not a customer, or no revision is in force). `own` is this person's answer to the revision in force, `others`
 *  are answers of other people of the organisation: each may answer once. An answer to an earlier revision does not count for the new one. */
export function decisionOn(report: { canAcknowledge: boolean; revisions: Rev[] }): { revision: Rev; own: Decision | null; others: Decision[] } | null {
  const revision = report.revisions.find((r) => r.state === 'issued');
  if (!report.canAcknowledge || !revision) return null;
  return { revision, own: revision.acknowledgements.find((a) => a.mine) ?? null, others: revision.acknowledgements.filter((a) => !a.mine) };
}
