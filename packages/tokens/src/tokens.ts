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

// "Clear glass" direction (#315): neutral solid surfaces, the primary button is "ink".
const light: Palette = {
  bg: '#F4F4F1',
  surface: '#FFFFFF',
  'surface-muted': '#ECECE8',
  text: '#0B1215',
  'text-muted': '#3C4650',
  border: '#D3D5D1',
  'border-strong': '#6B7178',
  brand: '#0B1215',
  'brand-secondary': '#3C4650',
  // Accent is only a background (the primary button in the Sun theme), always with `on-accent` text.
  accent: '#B6F04A',
  'on-accent': '#05231C',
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
  focus: '#0B1215',
};

const dark: Palette = {
  ...light,
  bg: '#0E1417',
  surface: '#161C20',
  'surface-muted': '#1E252A',
  text: '#F2F4F5',
  'text-muted': '#B4BEC3',
  border: '#2C353B',
  'border-strong': '#7D878E',
  brand: '#F2F4F5',
  'brand-secondary': '#B4BEC3',
  'on-brand': '#0B1215',
  'warning-text': '#E8A23D',
  'critical-text': '#F08080',
  focus: '#F2F4F5',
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
  'on-brand': '#FFFFFF',
  focus: '#000000',
};

export const colors: Record<ThemeName, Palette> = { light, dark, sun };

export const typography = {
  fontFamily: "Geist, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** Font weights loaded on the web (Geist, OFL). */
  fontWeights: [400, 500, 600, 700],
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
export const radii = { sm: 6, md: 10, lg: 16, xl: 24, '2xl': 32, full: 9999 } as const;

export const zIndex = { map: 0, overlay: 10, sheet: 20, header: 30, toast: 40, modal: 50 } as const;

/** Min widths in px. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;

/** Minimum touch target in px. */
export const TOUCH_TARGET = 44;
