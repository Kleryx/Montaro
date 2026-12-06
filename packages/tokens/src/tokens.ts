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

const light: Palette = {
  bg: '#F7F8F3',
  surface: '#FFFFFF',
  'surface-muted': '#EEF1E8',
  text: '#101915',
  'text-muted': '#4A5A50',
  border: '#D5DACD',
  'border-strong': '#6B7A70',
  brand: '#173F35',
  'brand-secondary': '#39765B',
  // Accent is only a background, always with `on-accent` text.
  accent: '#B5E36D',
  'on-accent': '#173F35',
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
  focus: '#173F35',
};

const dark: Palette = {
  ...light,
  bg: '#101915',
  surface: '#18241F',
  'surface-muted': '#22302A',
  text: '#F7F8F3',
  'text-muted': '#A9B8AE',
  border: '#2E3D36',
  'border-strong': '#7F9087',
  brand: '#B5E36D',
  'brand-secondary': '#7FB894',
  'on-brand': '#101915',
  'warning-text': '#E8A23D',
  'critical-text': '#F08080',
  focus: '#B5E36D',
};

/** Maximum contrast for bright sunlight. */
const sun: Palette = {
  ...light,
  bg: '#FFFFFF',
  surface: '#FFFFFF',
  text: '#000000',
  'text-muted': '#1F2A24',
  'border-strong': '#000000',
  brand: '#173F35',
};

export const colors: Record<ThemeName, Palette> = { light, dark, sun };

export const typography = {
  fontFamily: "Inter, 'Inter Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** px */
  fontSize: { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30 },
  /** Statistics use tabular figures so numbers line up. */
  statFontFeatures: "'tnum' 1",
} as const;

/** Spacing step in px; spacing(n) = n × 4 px. */
export const SPACING_UNIT = 4;
export const spacing = (steps: number): number => steps * SPACING_UNIT;

/** px */
export const radii = { sm: 6, md: 10, lg: 16 } as const;

export const zIndex = { map: 0, overlay: 10, sheet: 20, header: 30, toast: 40, modal: 50 } as const;

/** Min widths in px. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;

/** Minimum touch target in px. */
export const TOUCH_TARGET = 44;
