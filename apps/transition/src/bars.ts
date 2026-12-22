// How long a bar is in the comparison (C.10.5). A share is drawn on the whole of which it is a share: 20.8 % fills a
// fifth of the bar, whoever else is on the page. Any other indicator has no natural end, so its bars run from 0 to the
// highest value shown, and the page says which value that is. A bar never replaces the figure beside it.
import { measureText, type MeasureDef } from '@tropos/shared';

export type BarScale = { max: number; text: string };
/** null when a bar would say nothing: it is a comparison, so it needs a second value, and nothing but zeros has no length. */
export function barScale(m: Pick<MeasureDef, 'kind' | 'unit' | 'decimals'>, values: readonly (number | null)[]): BarScale | null {
  const known = values.filter((v): v is number => v != null);
  if (known.length < 2) return null;
  if (m.kind === 'share') return { max: 100, text: `Bars run from 0 to 100 ${m.unit}.` };
  const max = Math.max(0, ...known);
  return max > 0 ? { max, text: `Bars run from 0 to ${measureText(m as MeasureDef, max)} ${m.unit}, the highest value shown.` } : null;
}
/** Width in per cent of the track. Zero has no bar; it stays apart from a missing value, which has no track either. */
export const barWidth = (value: number, s: BarScale): number => Math.min(100, Math.max(0, (value / s.max) * 100));
