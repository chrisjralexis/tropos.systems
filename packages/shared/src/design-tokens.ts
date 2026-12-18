// Tropos design language (Phase 6.6; Design System 2.0 in C.9.5 moved the values to @tropos/design-tokens): the palette the four applications already use, given semantic names.
// It records the established Tropos design system; it does not change it. Driver (apps/driver/src/theme.ts) and Transition
// (apps/transition/src/styles.css :root) are checked against these values by services/core-api/test/design-tokens.test.ts,
// so a colour cannot drift in one app silently. Energy and Operations use the same values inline (from the original
// design files); new code there should take them from here. Documented in docs/handbook/14-design-language.md.
//
// Contrast: every `text*` token is at least 4.5:1 on `surface` and `card` (WCAG 2.2 AA, normal text), except
// `textOnDark*`, which are for dark teal surfaces. The test checks this.

import { color, control, widths } from '@tropos/design-tokens';

/** Design System 2.0: the values live in @tropos/design-tokens (one source); this keeps the established `tokens`
 *  shape for existing callers. */
export const tokens = {
  color,
  font: { body: 'Archivo', mono: 'JetBrains Mono' },
  radius: { sm: 8, md: 12, lg: 14, xl: 16, pill: 999 },
  /** Minimum interactive target (WCAG 2.2 2.5.8 asks for 24 px; Tropos uses 36 px on the web, 44 px in Driver). */
  target: { web: control.md, touch: control.touch },
  /** Breakpoints the QA sweep checks (docs/qa/ux-audit.md). */
  widths,
} as const;

/** WCAG relative-luminance contrast ratio between two #RRGGBB colours. */
export function contrastRatio(a: string, b: string): number {
  const ch = (hex: string, i: number) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = (hex: string) => 0.2126 * ch(hex, 1) + 0.7152 * ch(hex, 3) + 0.0722 * ch(hex, 5);
  const la = lum(a), lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
