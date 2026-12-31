// What the screens say about solar use and money (stage 1). The figures and the reasons come from Core (figureNotes); here is only which of the two
// amounts is meant, and that a sum of some facilities is not called the sum of all. An unknown amount is "—" with its reason, never zero.
import type { EnergySiteSummaryDto } from '@tropos/shared';

export type Amount = { amountMinor: number; currency: string };
type Site = Pick<EnergySiteSummaryDto, 'estimatedSavings'> & Partial<Pick<EnergySiteSummaryDto, 'systemSavings' | 'figureNotes' | 'solarEvidence' | 'tariffsConfirmed' | 'tariffNote'>>;
export const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?]$/.test(s) ? '' : '.'}`;

/** A sum of a part of the period says so (stage 5). */
export const gridNote = (n: Partial<EnergySiteSummaryDto['figureNotes']> | undefined): string | null => (n?.gridImport ? `Import: ${n.gridImport}.` : null) ?? (n?.gridExport ? `Export: ${n.gridExport}.` : null);

/** The card of the portfolio. `sites` null: Core has kept the amounts from this role. */
export function billNote(pf: { billChange?: Amount | null; billChangeSites?: number | null; billChangeSitesReporting?: number | null; billChangeSitesUnconfirmed?: number | null } | undefined): string | undefined {
  if (!pf) return undefined;
  const all = pf.billChangeSites, have = pf.billChangeSitesReporting;
  if (all == null || have == null) return 'Not shared with your role';
  if (!pf.billChange) return have ? 'The facilities have different currencies' : 'No facility has enough readings for this figure';
  return `Solar and batteries, estimated from recorded tariffs; not invoiced${have < all ? `. Only ${have} of ${all} facilities: the readings of the others do not prove a figure` : ''}${pf.billChangeSitesUnconfirmed ? `. For ${pf.billChangeSitesUnconfirmed} of them no other meter confirms the solar energy` : ''}`;
}

/** The amount that says what the installation is worth to its owner: the whole installation where there is a battery, otherwise its solar energy. */
export function worth(s: Site): { amount: Amount | null; detail: string } {
  const battery = !!s.solarEvidence?.battery, amount = battery ? s.systemSavings ?? null : s.estimatedSavings, note = battery ? s.figureNotes?.systemSavings : s.figureNotes?.estimatedSavings;
  // Core says why there is no amount to whoever may see amounts; only from the others it keeps the reason as well.
  if (!amount) return { amount, detail: note ? sentence(note) : 'Not shared with your role' };
  const tariffs = s.tariffNote ? `with ${s.tariffNote}` : s.tariffsConfirmed === false ? 'with tariffs that are placeholders until confirmed' : 'from recorded tariffs'; // as in the report (stage 5)
  const what = battery ? `Estimated change of the bill, solar and battery together, ${tariffs}; not invoiced` : `Estimated savings ${tariffs}; not invoiced revenue`;
  return { amount, detail: note ? `${what}. ${sentence(note)}` : what };
}
