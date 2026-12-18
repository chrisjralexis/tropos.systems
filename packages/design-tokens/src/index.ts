// Tropos design tokens — the single source for brand colour, type and shape
// across Driver (React Native), Operations (web) and Energy (web).
//
// Values are taken 1:1 from the original Tropos design prototypes (Driver, Operations,
// Foundations). Do NOT invent new hues here; add semantic aliases instead.
// Apps share tokens, not components: mobile and web keep their own primitives.
//
// Design System 2.0 (Phase C.9.5): this file is the ONE authoritative source. @tropos/shared re-exports the
// semantic colour set from here (packages/shared/src/design-tokens.ts), web apps read the generated CSS custom
// properties (packages/design-tokens/tokens.css, kept in step by a test), Driver's theme.ts is checked against it.
// DS 2.0 adds scales (type, space, layout, elevation, motion, focus, controls, breakpoints, z-index, charts);
// it does not change the brand: deep teal #0E2E30, brand teal #174C4F, energy lime #E3E52C, warm neutral
// #F6F5F2, ink #14151A, Archivo and JetBrains Mono. Documented in docs/handbook/14-design-language.md.

export const palette = {
  // Brand teal
  teal950: '#0A2527',
  teal900: '#0E2E30',
  teal850: '#0F3B3E',
  teal800: '#10393B',
  teal700: '#0E3336',
  teal600: '#174C4F',
  teal500: '#2A6467',
  teal300: '#A9C6C5', // lightened from #8FB3B2 for WCAG AA on teal (Phase 5.1, A-25)
  teal100: '#E7F0EE',
  teal50: '#F1F5F3',
  // Energy accent
  lime: '#E3E52C',
  // Neutrals (warm)
  ink: '#14151A',
  ink900: '#101116',
  slate600: '#54576A',
  slate500: '#5F6270', // darkened from #6B6E7A for WCAG AA on warm greys (Phase 5.1, A-25)
  slate450: '#666A77', // smallest text colour that still meets 4.5:1 on stone50 and white (Phase 6.6)
  slate400: '#8C909E',
  slate300: '#9A9DA8',
  stone300: '#C9C6BE',
  stone200: '#D8D5CF',
  stone150: '#E4E2DD',
  stone100: '#EFEDE8',
  stone75: '#F3F1EC',
  stone50: '#F6F5F2',
  paper: '#FBFAF8',
  white: '#FFFFFF',
  // Status
  green600: '#0E8F6E',
  green700: '#0A6E55',
  green50: '#E6F4F0',
  amber500: '#E8A93B',
  amber600: '#B4700A',
  amber800: '#7A4E06',
  amber750: '#7A5510', // warning text on amber50 / white (Phase 6.6)
  amber50: '#FDF6E7',
  red600: '#C13B2E',
  red800: '#8E2B20',
  red750: '#9A2D22', // danger text on red50 / white (Phase 6.6)
  red50: '#FDF1EF',
  blue600: '#2B54D8',
  blue50: '#EEF1FE',
  gov600: '#3D5A98',
  gov800: '#2B4171',
  gov50: '#EAEEF7',
} as const;

/** Semantic roles — prefer these in new UI. */
export const semantic = {
  bg: palette.stone50,
  surface: palette.white,
  surfaceSubtle: palette.paper,
  border: palette.stone150,
  borderStrong: palette.stone200,
  divider: palette.stone100,
  text: palette.ink,
  textSecondary: palette.slate600,
  textMuted: palette.slate500,
  /** DS 2.0: was slate400 (#8C909E, 3.2:1 — fails AA for text). Decorative use only: slate400. */
  textFaint: palette.slate450,
  primary: palette.teal600,
  primaryHover: palette.teal700,
  primaryInk: palette.white,
  accent: palette.lime,
  focusRing: palette.teal500,
  darkBg: palette.teal900,
  darkBgDeep: palette.teal950,
  textOnDark: palette.stone50,
} as const;

/** Status colours: [background, foreground, dot]. */
export const status = {
  ok: { bg: palette.green50, fg: palette.green700, dot: palette.green600 },
  warn: { bg: palette.amber50, fg: palette.amber800, dot: palette.amber600 },
  danger: { bg: palette.red50, fg: palette.red800, dot: palette.red600 },
  info: { bg: palette.blue50, fg: palette.blue600, dot: palette.blue600 },
  neutral: { bg: palette.stone75, fg: palette.slate600, dot: palette.slate300 },
} as const;

/**
 * Data-provenance colours. Every figure shown in Tropos carries one of these
 * sources (see @tropos/shared ValueSource) so users can tell measured readings
 * from estimates.
 */
export const provenance = {
  measured: status.ok,
  reported: status.info,
  calculated: status.neutral,
  estimated: status.warn,
  unavailable: { bg: palette.stone75, fg: palette.slate500, dot: palette.stone300 },
} as const;

export const networks = {
  reap: { color: palette.teal600, tint: '#E7EEEE', deep: palette.teal700 },
  green: { color: palette.green600, tint: palette.green50, deep: palette.green700 },
  gog: { color: palette.gov600, tint: palette.gov50, deep: palette.gov800 },
} as const;

export const typography = {
  family: {
    sans: 'Archivo',
    mono: 'JetBrains Mono',
    sansStack: "Archivo, system-ui, -apple-system, 'Segoe UI', sans-serif",
    monoStack: "'JetBrains Mono', ui-monospace, Menlo, monospace",
  },
  weight: { regular: 400, medium: 500, semibold: 600, bold: 700 },
  /** px sizes used by the prototypes. */
  size: { micro: 10, caption: 11, small: 12, body: 14, bodyLg: 15, title: 17, h3: 20, h2: 24, h1: 30, display: 40 },
} as const;

export const radii = { xs: 4, sm: 8, md: 12, lg: 14, xl: 16, xxl: 22, pill: 999 } as const;
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const breakpoints = { phone: 390, tablet: 768, desktop: 1100, wide: 1440 } as const;
/** WCAG 2.2 AA minimum touch/pointer target. */
export const minTarget = 44;

// ─────────────────────────── Design System 2.0 (C.9.5) ───────────────────────────

/** The semantic colour set every app uses (@tropos/shared `tokens.color` re-exports this object). Every `text*`
 *  value meets 4.5:1 on `surface` and `card`; `textOnDark*` are for deep-teal surfaces (checked by a test). */
export const color = {
  surface: palette.stone50, card: palette.white, cardMuted: palette.paper, line: palette.stone150, lineStrong: palette.stone200,
  text: palette.ink, textSecondary: palette.slate600, textMuted: palette.slate500, textFaint: palette.slate450,
  textOnDark: palette.stone50, textOnDarkMuted: palette.teal300,
  brand: palette.teal600, brandDeep: palette.teal900, brandAccent: palette.teal500, energy: palette.lime,
  successText: palette.green700, successBg: palette.green50, warningText: palette.amber750, warningBg: '#FCF3E2',
  dangerText: palette.red750, dangerBg: '#FBEDEA', infoText: palette.gov800, infoBg: palette.gov50,
} as const;

/** Type roles: size / line height (px), weight, letter spacing (em), family. Use roles, not raw sizes. */
export const type = {
  display: { size: 40, line: 44, weight: 600, tracking: -0.02, family: 'sans' },
  h1: { size: 30, line: 36, weight: 600, tracking: -0.015, family: 'sans' },
  h2: { size: 24, line: 30, weight: 600, tracking: -0.01, family: 'sans' },
  h3: { size: 20, line: 26, weight: 600, tracking: -0.005, family: 'sans' },
  title: { size: 17, line: 24, weight: 600, tracking: 0, family: 'sans' },
  bodyLg: { size: 15, line: 23, weight: 400, tracking: 0, family: 'sans' },
  body: { size: 14, line: 21, weight: 400, tracking: 0, family: 'sans' },
  small: { size: 13, line: 19, weight: 400, tracking: 0, family: 'sans' },
  caption: { size: 12, line: 17, weight: 400, tracking: 0, family: 'sans' },
  /** Small capitals for card eyebrows and table headers (JetBrains Mono, upper case). */
  eyebrow: { size: 11, line: 14, weight: 500, tracking: 0.08, family: 'mono' },
  /** Figures: tabular mono for KPIs and tables so digits align. */
  figureLg: { size: 28, line: 32, weight: 500, tracking: -0.01, family: 'mono' },
  figure: { size: 14, line: 20, weight: 500, tracking: 0, family: 'mono' },
} as const;

/** Layout: page containers, gutters and the 12-column grid used by the web apps. */
export const layout = {
  container: { narrow: 720, default: 1200, wide: 1440 },
  gutter: { phone: 16, tablet: 24, desktop: 32 },
  grid: { columns: 12, gap: 16 },
  sidebar: { width: 232, collapsed: 64 },
  header: { height: 56 },
} as const;

/** Elevation: cards are flat with a hairline border; shadow only for floating layers. */
export const elevation = {
  0: 'none',
  1: '0 1px 2px rgba(20, 21, 26, 0.06)',
  2: '0 4px 12px rgba(20, 21, 26, 0.08)',
  3: '0 12px 32px rgba(20, 21, 26, 0.14)', // dialogs, drawers, bottom sheets
} as const;

/** Motion: short and functional. With prefers-reduced-motion every duration becomes 0 (web) / no animation (Driver). */
export const motion = {
  duration: { instant: 0, fast: 120, base: 180, slow: 260 },
  easing: { standard: 'cubic-bezier(0.2, 0, 0, 1)', exit: 'cubic-bezier(0.4, 0, 1, 1)' },
} as const;

/** Focus: always visible on keyboard focus, 2 px ring with 2 px offset, brand accent (3:1 against surfaces). */
export const focus = { width: 2, offset: 2, color: palette.teal500, colorOnDark: palette.lime } as const;

/** Control heights (px). Web never below `md` (36) for a primary target; Driver uses `touch` (44). */
export const control = { sm: 32, md: 36, lg: 44, touch: 44, iconOnly: 36, gap: 8, paddingX: 14 } as const;

/** Interaction states, expressed as overlays/colours so every app derives them the same way. */
export const state = {
  hoverOverlay: 'rgba(20, 21, 26, 0.04)', pressedOverlay: 'rgba(20, 21, 26, 0.08)',
  selectedBg: palette.teal100, selectedText: palette.teal600,
  disabledOpacity: 0.45, disabledText: palette.slate450,
} as const;

/** Every width the QA sweep checks; layout changes at `tablet` (768) and `desktop` (1024). */
export const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920] as const;
export const breakpoint = { phone: 390, tablet: 768, desktop: 1024, wide: 1440 } as const;

export const zIndex = { base: 0, sticky: 10, header: 20, drawer: 40, dialog: 50, toast: 60 } as const;

/** Charts (docs/handbook/14-design-language.md §Data visualisation). Categorical order is fixed so the same
 *  series keeps its colour across views; never more than six series, otherwise use a table. */
export const chart = {
  categorical: [palette.teal600, palette.amber600, palette.blue600, palette.green600, palette.gov600, palette.red600] as readonly string[],
  /** Energy roles used across Energy, Operations and Transition. */
  series: { generation: palette.green600, consumption: palette.amber600, import: palette.gov600, export: palette.teal500, storage: palette.blue600, target: palette.ink },
  sequential: ['#E7F0EE', '#B9D3D1', '#7FA9A7', '#2A6467', '#174C4F', '#0E2E30'] as readonly string[],
  grid: palette.stone100, axis: palette.slate500, missing: palette.stone75, missingPattern: palette.stone200,
  /** A gap in data is drawn as a gap with this hatch, never interpolated. */
  partialOpacity: 0.45,
} as const;

/** Flatten tokens to CSS custom properties for web apps. */
export function toCssVariables(): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(palette)) lines.push(`--tp-${k}: ${v};`);
  for (const [k, v] of Object.entries(semantic)) lines.push(`--tp-${k}: ${v};`);
  for (const [k, v] of Object.entries(radii)) lines.push(`--tp-radius-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(color)) lines.push(`--tp-color-${kebab(k)}: ${v};`);
  for (const [k, v] of Object.entries(space)) lines.push(`--tp-space-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(type)) {
    lines.push(`--tp-type-${kebab(k)}-size: ${v.size}px;`, `--tp-type-${kebab(k)}-line: ${v.line}px;`, `--tp-type-${kebab(k)}-weight: ${v.weight};`);
  }
  for (const [k, v] of Object.entries(elevation)) lines.push(`--tp-elevation-${k}: ${v};`);
  for (const [k, v] of Object.entries(motion.duration)) lines.push(`--tp-duration-${k}: ${v}ms;`);
  lines.push(`--tp-easing: ${motion.easing.standard};`);
  lines.push(`--tp-focus-width: ${focus.width}px;`, `--tp-focus-offset: ${focus.offset}px;`, `--tp-focus-color: ${focus.color};`);
  for (const [k, v] of Object.entries(control)) lines.push(`--tp-control-${kebab(k)}: ${v}px;`);
  for (const [k, v] of Object.entries(layout.container)) lines.push(`--tp-container-${k}: ${v}px;`);
  chart.categorical.forEach((v, i) => lines.push(`--tp-chart-${i + 1}: ${v};`));
  for (const [k, v] of Object.entries(chart.series)) lines.push(`--tp-chart-${k}: ${v};`);
  for (const [k, v] of Object.entries(provenance)) lines.push(`--tp-prov-${k}-bg: ${v.bg};`, `--tp-prov-${k}-fg: ${v.fg};`);
  for (const [k, v] of Object.entries(status)) lines.push(`--tp-status-${k}-bg: ${v.bg};`, `--tp-status-${k}-fg: ${v.fg};`, `--tp-status-${k}-dot: ${v.dot};`);
  lines.push(`--tp-font-sans: ${typography.family.sansStack};`);
  lines.push(`--tp-font-mono: ${typography.family.monoStack};`);
  return `/* Generated from packages/design-tokens/src/index.ts by scripts/gen-design-tokens.ts. Do not edit. */\n:root {\n  ${lines.join('\n  ')}\n}\n@media (prefers-reduced-motion: reduce) {\n  :root { --tp-duration-fast: 0ms; --tp-duration-base: 0ms; --tp-duration-slow: 0ms; }\n}\n`;
}
const kebab = (k: string) => k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
