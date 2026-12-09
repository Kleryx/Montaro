/** Montaro design tokens. Source of truth for web (tokens.css) and mobile (this object). */

export const themeNames = ['light', 'dark', 'sun'] as const;
export type ThemeName = (typeof themeNames)[number];
/** What the user picks in the header menu; `system` follows the device setting. */
export type ThemePreference = ThemeName | 'system';
export const THEME_COOKIE = 'montaro_theme';

export const colorNames = [
  'bg',
  'surface',
  'surface-muted',
  'text',
  'text-muted',
  'border',
  'border-strong',
  'brand',
  'brand-secondary',
  'accent',
  'on-accent',
  'on-brand',
  'warning',
  'on-warning',
  'warning-text',
  'critical',
  'critical-strong',
  'on-critical-strong',
  'critical-text',
  'focus',
] as const;
export type ColorName = (typeof colorNames)[number];
export type Palette = Record<ColorName, string>;

// "Marcaj și indicator" direction (#604): limestone background, white like the paint of a trail
// marking, spruce green for text and buttons. The only colour accents are the marking colours.
const light: Palette = {
  bg: '#EEF0EC',
  surface: '#FFFFFF',
  'surface-muted': '#E3E6E2',
  text: '#17251E',
  'text-muted': '#4E5952',
  border: '#D3D5D1',
  'border-strong': '#8C948F',
  brand: '#17251E',
  'brand-secondary': '#4E5952',
  // Accent is only a background, always with `on-accent` text. It is the spruce brand, no extra colour.
  accent: '#17251E',
  'on-accent': '#FFFFFF',
  'on-brand': '#FFFFFF',
  // Warning is a background with `on-warning` text; `warning-text` is for text on bg.
  warning: '#E8A23D',
  'on-warning': '#101915',
  'warning-text': '#8A5A00',
  // Critical is for icons and outlines; `critical-strong` is a background with white text.
  critical: '#D64545',
  'critical-strong': '#A83232',
  'on-critical-strong': '#FFFFFF',
  'critical-text': '#A83232',
  focus: '#17251E',
};

const dark: Palette = {
  ...light,
  bg: '#111915',
  surface: '#18221D',
  'surface-muted': '#202B25',
  text: '#EEF2EF',
  'text-muted': '#A9B4AD',
  border: '#2C3631',
  'border-strong': '#7D8A82',
  brand: '#EEF2EF',
  'brand-secondary': '#A9B4AD',
  accent: '#EEF2EF',
  'on-accent': '#17251E',
  'on-brand': '#17251E',
  'warning-text': '#E8A23D',
  'critical-text': '#F08080',
  focus: '#EEF2EF',
};

/** Maximum contrast for bright sunlight. */
const sun: Palette = {
  ...light,
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  'surface-muted': '#FFFFFF',
  text: '#000000',
  'text-muted': '#1F262B',
  'border-strong': '#000000',
  brand: '#000000',
  'brand-secondary': '#1F262B',
  accent: '#000000',
  'on-accent': '#FFFFFF',
  'on-brand': '#FFFFFF',
  focus: '#000000',
};

export const colors: Record<ThemeName, Palette> = { light, dark, sun };

export const typography = {
  fontFamily: "Archivo, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** Font weights used on the web (Archivo, OFL, variable in weight and width). */
  fontWeights: [400, 500, 600, 700, 800],
  /** Width of large headings and the trail signpost (Archivo's `wdth` axis). */
  headingStretch: '75%',
  /** Headings are set slightly tighter. */
  headingLetterSpacing: '-0.02em',
  /** px */
  fontSize: { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30 },
  /** Statistics use tabular figures so numbers line up. */
  statFontFeatures: "'tnum' 1",
} as const;

/** Spacing step in px; spacing(n) = n × 4 px. */
export const SPACING_UNIT = 4;
export const spacing = (steps: number): number => steps * SPACING_UNIT;

/** px */
export const radii = { sm: 6, md: 10, lg: 16, xl: 24, '2xl': 32, full: 9999, control: 6 } as const;

/** Shadows. `raised` is for opaque panels over the map (no glass, #604). */
export const shadows = { raised: '0 2px 8px rgba(23, 37, 30, 0.18)' } as const;

export const zIndex = { map: 0, overlay: 10, sheet: 20, header: 30, toast: 40, modal: 50 } as const;

/** Min widths in px. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;

/** Minimum touch target in px. */
export const TOUCH_TARGET = 44;
