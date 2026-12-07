/**
 * The "clear glass" material (#315): near-transparent sheets that float over the map.
 * Light and dark have glass; the Sun theme and `prefers-reduced-transparency: reduce` use the
 * opaque set (no backdrop filter, solid white panels with a dark outline).
 */

import type { ThemeName } from './tokens';

export const glassNames = [
  'bg',
  'bg-onlight',
  'filter',
  'rim',
  'shadow',
  'border',
  'text',
  'text-shadow',
  'text-onlight',
  'text-shadow-onlight',
  'text-ondark',
  'text-shadow-ondark',
  'text-muted',
  'selected-bg',
  'selected-text',
  'sheet-bg',
  'sheet-image',
  'sheet-filter',
  'divider',
  'tile-rim',
  'primary-bg',
  'primary-text',
  'primary-shadow',
  'primary-border',
] as const;
export type GlassName = (typeof glassNames)[number];
export type GlassPalette = Record<GlassName, string>;

/** A box-shadow layer that draws nothing; keeps `rim, shadow` lists valid when one is unused. */
const NO_SHADOW = '0 0 0 0 transparent';
const NO_BORDER = '0 solid transparent';

const TEXT_ONDARK = '#FFFFFF';
const TEXT_SHADOW_ONDARK = '0 1px 3px rgba(0,0,0,.5)';
const TEXT_ONLIGHT = '#0B1215';
const TEXT_SHADOW_ONLIGHT = '0 0 6px rgba(255,255,255,.9)';

const light: GlassPalette = {
  bg: 'rgba(255,255,255,0.06)',
  'bg-onlight': 'rgba(255,255,255,0.12)',
  filter: 'blur(3px) saturate(160%) brightness(1.05)',
  rim: 'inset 0 0 0 1px rgba(255,255,255,.20), inset 1px 1px 0 -0.5px rgba(255,255,255,.50), inset -1px -1px 0 -0.5px rgba(255,255,255,.22), inset 0 0 18px rgba(255,255,255,.10)',
  shadow: '0 8px 24px rgba(0,0,0,.18)',
  border: NO_BORDER,
  // Default ("auto") text on glass is the prototype's: white with a dark halo.
  text: TEXT_ONDARK,
  'text-shadow': TEXT_SHADOW_ONDARK,
  'text-onlight': TEXT_ONLIGHT,
  'text-shadow-onlight': TEXT_SHADOW_ONLIGHT,
  'text-ondark': TEXT_ONDARK,
  'text-shadow-ondark': TEXT_SHADOW_ONDARK,
  'text-muted': 'rgba(255,255,255,.9)',
  'selected-bg': 'rgba(255,255,255,0.88)',
  'selected-text': '#0B1215',
  'sheet-bg': 'transparent',
  'sheet-image': 'linear-gradient(180deg, rgba(20,40,26,.06), rgba(14,30,20,.22))',
  'sheet-filter': 'blur(6px) saturate(160%)',
  divider: 'rgba(255,255,255,0.3)',
  'tile-rim': 'inset 0 0 0 1px rgba(255,255,255,.18)',
  'primary-bg': 'rgba(255,255,255,0.94)',
  'primary-text': '#0B1215',
  'primary-shadow': 'inset 0 0 0 1px rgba(255,255,255,.5), 0 6px 18px rgba(0,0,0,.18)',
  'primary-border': NO_BORDER,
};

const dark: GlassPalette = {
  ...light,
  bg: 'rgba(255,255,255,0.05)',
  filter: 'blur(3px) saturate(160%) brightness(1.08)',
  rim: 'inset 0 0 0 1px rgba(255,255,255,.14), inset 1px 1px 0 -0.5px rgba(255,255,255,.38), inset -1px -1px 0 -0.5px rgba(255,255,255,.15), inset 0 0 18px rgba(255,255,255,.06)',
  shadow: '0 10px 28px rgba(0,0,0,.4)',
  text: '#F2F4F5',
  'text-ondark': '#F2F4F5',
  'text-muted': '#B4BEC3',
  'sheet-image': 'linear-gradient(180deg, rgba(10,14,16,.12), rgba(10,14,16,.32))',
  'tile-rim': 'inset 0 0 0 1px rgba(255,255,255,.10), inset 1px 1px 0 -0.5px rgba(255,255,255,.25)',
  'primary-shadow': 'inset 0 0 0 1px rgba(255,255,255,.5), 0 6px 18px rgba(0,0,0,.3)',
};

const INK = '#0B1215';

/** Sun theme and reduced transparency: opaque panels, no backdrop filter, no text shadow. */
const opaque: GlassPalette = {
  bg: '#FFFFFF',
  'bg-onlight': '#FFFFFF',
  filter: 'none',
  rim: NO_SHADOW,
  shadow: NO_SHADOW,
  border: `2px solid ${INK}`,
  text: INK,
  'text-shadow': 'none',
  'text-onlight': INK,
  'text-shadow-onlight': 'none',
  'text-ondark': INK,
  'text-shadow-ondark': 'none',
  'text-muted': '#1F262B',
  // Selected items are inverted so they stay distinct without the glass tint.
  'selected-bg': INK,
  'selected-text': '#FFFFFF',
  'sheet-bg': '#FFFFFF',
  'sheet-image': 'none',
  'sheet-filter': 'none',
  divider: INK,
  'tile-rim': `inset 0 0 0 2px ${INK}`,
  'primary-bg': '#B6F04A',
  'primary-text': '#05231C',
  'primary-shadow': NO_SHADOW,
  'primary-border': '2px solid #05231C',
};

export const glass: Record<ThemeName, GlassPalette> & { opaque: GlassPalette } = {
  light,
  dark,
  sun: opaque,
  opaque,
};

/** Pressing a glass control: a small scale-down, no bounce, no hover growth. */
export const press = { scale: 0.97, durationMs: 150, easing: 'ease' } as const;

function glassVars(palette: GlassPalette, indent: string): string {
  return glassNames.map((name) => `${indent}--mt-glass-${name}: ${palette[name]};`).join('\n');
}

/** Variables per theme, plus the opaque fallbacks (reduced transparency, no backdrop-filter). */
export function buildGlassVarsCss(): string {
  return [
    `:root,\n[data-theme='light'] {\n${glassVars(light, '  ')}\n}`,
    `[data-theme='dark'] {\n${glassVars(dark, '  ')}\n}`,
    `[data-theme='sun'] {\n${glassVars(opaque, '  ')}\n}`,
    `@media (prefers-color-scheme: dark) {\n  [data-theme='system'] {\n${glassVars(dark, '    ')}\n  }\n}`,
    `@media (prefers-reduced-transparency: reduce) {\n  :root,\n  [data-theme] {\n${glassVars(opaque, '    ')}\n  }\n}`,
    // Browsers without backdrop-filter: a nearly opaque surface and the theme's own text colours.
    `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  :root,\n  [data-theme] {\n${[
      `    --mt-glass-bg: color-mix(in srgb, var(--mt-surface) 92%, transparent);`,
      `    --mt-glass-bg-onlight: color-mix(in srgb, var(--mt-surface) 92%, transparent);`,
      `    --mt-glass-sheet-bg: color-mix(in srgb, var(--mt-surface) 92%, transparent);`,
      `    --mt-glass-sheet-image: none;`,
      `    --mt-glass-text: var(--mt-text);`,
      `    --mt-glass-text-onlight: var(--mt-text);`,
      `    --mt-glass-text-ondark: var(--mt-text);`,
      `    --mt-glass-text-muted: var(--mt-text-muted);`,
      `    --mt-glass-text-shadow: none;`,
      `    --mt-glass-text-shadow-onlight: none;`,
      `    --mt-glass-text-shadow-ondark: none;`,
      `    --mt-glass-divider: var(--mt-border-strong);`,
    ].join('\n')}\n  }\n}`,
  ].join('\n\n');
}

/** Utility classes that read the variables above; components in @montaro/ui use them. */
export function buildGlassUtilitiesCss(): string {
  return `@layer components {
  .mt-glass {
    background-color: var(--mt-glass-bg);
    background-image: none;
    -webkit-backdrop-filter: var(--mt-glass-filter);
    backdrop-filter: var(--mt-glass-filter);
    box-shadow: var(--mt-glass-rim), var(--mt-glass-shadow);
    border: var(--mt-glass-border);
    color: var(--mt-glass-text);
    text-shadow: var(--mt-glass-text-shadow);
  }

  .mt-glass-on-light {
    background-color: var(--mt-glass-bg-onlight);
    color: var(--mt-glass-text-onlight);
    text-shadow: var(--mt-glass-text-shadow-onlight);
  }

  .mt-glass-on-dark {
    color: var(--mt-glass-text-ondark);
    text-shadow: var(--mt-glass-text-shadow-ondark);
  }

  .mt-glass-sheet {
    background-color: var(--mt-glass-sheet-bg);
    background-image: var(--mt-glass-sheet-image);
    -webkit-backdrop-filter: var(--mt-glass-sheet-filter);
    backdrop-filter: var(--mt-glass-sheet-filter);
  }

  .mt-glass-tile {
    box-shadow: var(--mt-glass-tile-rim);
  }

  .mt-glass-divider {
    background-color: var(--mt-glass-divider);
  }

  .mt-glass-selected,
  .mt-glass-item[data-state='active'],
  .mt-glass-item[aria-pressed='true'],
  .mt-glass-item[aria-current='page'] {
    background-color: var(--mt-glass-selected-bg);
    background-image: none;
    color: var(--mt-glass-selected-text);
    text-shadow: none;
  }

  .mt-glass-primary {
    background-color: var(--mt-glass-primary-bg);
    background-image: none;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    box-shadow: var(--mt-glass-primary-shadow);
    border: var(--mt-glass-primary-border);
    color: var(--mt-glass-primary-text);
    text-shadow: none;
    font-weight: 600;
  }

  .mt-press {
    transition: transform ${press.durationMs}ms ${press.easing};
  }

  .mt-press:active {
    transform: scale(${press.scale});
  }

  @media (prefers-reduced-motion: reduce) {
    .mt-press,
    .mt-press:active {
      transition: none;
      transform: none;
    }
  }
}`;
}
