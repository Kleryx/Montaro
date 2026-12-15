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
  'chrome',
  'on-chrome',
  'chrome-accent',
  'mark-red',
  'on-mark-red',
  'mark-blue',
  'on-mark-blue',
  'mark-yellow',
  'on-mark-yellow',
  'mark-green',
  'on-mark-green',
] as const;
export type ColorName = (typeof colorNames)[number];
export type Palette = Record<ColorName, string>;

// Palette taken from AllTrails at the owner's request (2026-12-09): onyx text, cool green-grey
// neutrals and neon green as the accent. Neon is only a background, always with onyx text (13:1).
const light: Palette = {
  bg: '#F4F5F4',
  surface: '#FFFFFF',
  'surface-muted': '#E6EAE6',
  text: '#161F13',
  'text-muted': '#535B52',
  border: '#D0D6CE',
  'border-strong': '#8B958A',
  brand: '#161F13',
  'brand-secondary': '#535B52',
  // Accent is only a background, always with `on-accent` text.
  accent: '#94F477',
  'on-accent': '#161F13',
  'on-brand': '#FFFFFF',
  // Warning is a background with `on-warning` text; `warning-text` is for text on bg.
  warning: '#E8A23D',
  'on-warning': '#101915',
  'warning-text': '#8A5A00',
  // Critical is for icons and outlines; `critical-strong` is a background with white text.
  critical: '#E9653A',
  'critical-strong': '#BA4C21',
  'on-critical-strong': '#FFFFFF',
  'critical-text': '#BA4C21',
  // Focus ring: onyx on light, lime on dark (#1044).
  focus: '#161F13',
  // Dark bar kept in every theme (header, tooltips): onyx with white text and a lime accent (#1044).
  chrome: '#161F13',
  'on-chrome': '#FFFFFF',
  'chrome-accent': '#94F477',
  // Colour accents (#683): the red, blue and yellow of trail markings and a livelier green. Each is
  // a background with its `on-` text; every pair is at least 4.5:1 in both themes.
  'mark-red': '#D7263D',
  'on-mark-red': '#FFFFFF',
  'mark-blue': '#1E5BB8',
  'on-mark-blue': '#FFFFFF',
  'mark-yellow': '#E8B400',
  'on-mark-yellow': '#101915',
  'mark-green': '#1A7F3C',
  'on-mark-green': '#FFFFFF',
};

const dark: Palette = {
  ...light,
  bg: '#0E110E',
  surface: '#151915',
  'surface-muted': '#222621',
  text: '#F4F5F4',
  'text-muted': '#AAB3A9',
  border: '#343933',
  'border-strong': '#6B746A',
  brand: '#94F477',
  'brand-secondary': '#AAB3A9',
  accent: '#94F477',
  'on-accent': '#161F13',
  'on-brand': '#161F13',
  'warning-text': '#E8A23D',
  critical: '#F29379',
  'critical-text': '#FDAA9B',
  focus: '#94F477',
  'mark-red': '#F2707F',
  'on-mark-red': '#1A0A0D',
  'mark-blue': '#8DB4F0',
  'on-mark-blue': '#0A1A33',
  'mark-yellow': '#F2C94C',
  'on-mark-yellow': '#101915',
  'mark-green': '#5FD08A',
  'on-mark-green': '#07210F',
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
  chrome: '#000000',
  'chrome-accent': '#FFFFFF',
};

export const colors: Record<ThemeName, Palette> = { light, dark, sun };

export const typography = {
  fontFamily: "Quicksand, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  /** Font weights used on the web (Quicksand, OFL, variable in weight 300–700). */
  fontWeights: [400, 500, 600, 700],
  /** Width of headings: normal (Quicksand has no width axis). */
  headingStretch: '100%',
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

/**
 * px. Rounder since #640: buttons and fields (`control`) 12, cards 16, pills `full`.
 */
export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  full: 9999,
  control: 12,
  card: 16,
} as const;

/**
 * Soft shadows (#640). `raised` is for opaque panels over the map (no glass, #604); `card` lifts
 * a card a little off the page.
 */
export const shadows = {
  raised: '0 4px 16px rgba(23, 37, 30, 0.12), 0 1px 3px rgba(23, 37, 30, 0.08)',
  card: '0 1px 2px rgba(23, 37, 30, 0.05), 0 4px 14px rgba(23, 37, 30, 0.06)',
} as const;

/** Hover, focus and opening panels (#640); none with `prefers-reduced-motion`. */
export const motion = { durationMs: 160, easing: 'cubic-bezier(0.2, 0, 0, 1)' } as const;

export const zIndex = { map: 0, overlay: 10, sheet: 20, header: 30, toast: 40, modal: 50 } as const;

/** Min widths in px. */
export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const;

/** Minimum touch target in px. */
export const TOUCH_TARGET = 44;
