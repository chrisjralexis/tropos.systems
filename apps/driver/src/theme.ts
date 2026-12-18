// Tropos Driver design tokens — ported 1:1 from the original Tropos design prototype
// (design/project/Tropos Driver.dc.html). Keep these in sync with that file
// if the source design changes.

export const colors = {
  // App / screen backgrounds
  screenBg: '#F6F5F2',
  cardBg: '#FFFFFF',
  offWhite: '#FBFAF8',

  // Teal (brand primary)
  tealDeepest: '#0A2527', // scan / session background
  tealDeep: '#0E2E30', // welcome hero, dark cards
  teal: '#174C4F', // primary buttons, active states
  tealHover: '#0E3336',
  tealBorderDark: '#2A6467', // borders on dark teal surfaces
  tealBorderDarker: '#1C4E50', // borders on darkest surfaces
  tealSurfaceDark: '#10393B', // cards on darkest surfaces
  tealRingTrack: '#14403F', // session progress ring track
  tealTint: '#E7F0EE', // selected chip background

  // Lime (energy accent)
  lime: '#E3E52C',

  // Text
  textPrimary: '#14151A',
  textSecondary: '#54576A',
  textMuted: '#5F6270',
  textFaint: '#666A77', // Phase 5.4: was #8C909E (2.9:1); now ≥ 4.6:1 on every light surface
  textFaintDark: '#9DBAB9', // faint text on dark backgrounds (Phase 5.4: was #55596A, 2.1:1)
  textOnDark: '#F6F5F2',
  textOnDarkMuted: '#A9C6C5', // Phase 5.4: was #8C909E (3.0:1 on teal); the A-25 teal sub-label tone

  // Borders / dividers
  border: '#E4E2DD',
  borderStrong: '#D8D5CF',
  borderDashed: '#C9C6BE',
  divider: '#EFEDE8',

  // Status — success
  success: '#0B7A5E', // Phase 5.4: was #0E8F6E (3.7:1 as text)
  successText: '#0A6E55',
  successBg: '#E6F4F0',

  // Status — warning / paused / offline
  amber: '#E8A93B',
  amberInk: '#7A5510',
  amberInk2: '#85631C', // Phase 5.4: was #9A7526 (3.9:1)
  amberTint: '#FCF3E2',
  amberBorder: '#EBD9B4',
  amberDot: '#B4801C',
  amberDarkBg: '#2E2410',
  amberDarkBorder: '#55400F',
  amberDarkText: '#D8C79C',

  // Status — danger / fault / declined
  danger: '#C13B2E',
  dangerInk: '#9A2D22',
  dangerBody: '#8A3C31',
  dangerTint: '#FBEDEA',
  dangerBorder: '#F0CFC8',

  // Government of Grenada network
  gov: '#3D5A98',
  govInk: '#2B4171',
  govTint: '#EAEEF7',

  // Misc
  canvasHarness: '#EDEBE6',
  noticeBg: '#F1F0EB',
  avatarBg: '#E4E2DD',
  chipMuted: '#B0B2BA',
  navOff: '#666A77', // Phase 5.4: was #9A9DA8 (2.5:1); the active tab is also marked as selected
  labelChipBg: '#F2EFE3',
  tagNeutralBg: '#F2F0EB',
};

export const fonts = {
  archivo: {
    regular: 'Archivo_400Regular',
    medium: 'Archivo_500Medium',
    semibold: 'Archivo_600SemiBold',
    bold: 'Archivo_700Bold',
  },
  mono: {
    regular: 'JetBrainsMono_400Regular',
    medium: 'JetBrainsMono_500Medium',
    semibold: 'JetBrainsMono_600SemiBold',
  },
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 16,
  pill: 999,
};
