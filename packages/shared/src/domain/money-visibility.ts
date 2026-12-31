// What a person without financial visibility is given instead of money. One place: with one field forgotten, one screen, file or answer shows what
// all the others hide. Every consumer asks here (site page, portfolio, indicators, reports, Copilot).
import type { EnergySiteSummaryDto } from '../api-types';
import type { KpiValue } from './kpis';

/** Indicators that are money. */
export const MONEY_KPIS: ReadonlySet<string> = new Set(['estimated_savings', 'system_savings']);
/** An indicator without its amount: that it exists, and nothing about it. */
export const withoutMoney = (k: KpiValue): KpiValue => (MONEY_KPIS.has(k.id) ? { id: k.id, value: null, unit: k.unit, provenance: 'unavailable' } : k);
/** The summary of a facility without its amounts. */
export function hideMoney<T extends Pick<EnergySiteSummaryDto, 'estimatedSavings' | 'systemSavings' | 'figureNotes'> & Partial<Pick<EnergySiteSummaryDto, 'partialFigures'>>>(s: T): T {
  return { ...s, ...(s.partialFigures ? { partialFigures: s.partialFigures.filter((k) => k === 'selfConsumption' || k === 'selfSufficiency') } : {}), estimatedSavings: null, systemSavings: null, ...('tariffNote' in s ? { tariffNote: null } : {}), figureNotes: { ...s.figureNotes, estimatedSavings: null, systemSavings: null } };
}
