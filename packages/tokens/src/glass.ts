/**
 * Surfaces that float over the map. They were "clear glass" (#315); since #604 they are opaque
 * in every theme. The names (`mt-glass-*`) stay so existing screens keep working while they are
 * redesigned; the Sun theme adds a black outline.
 */

import { motion, type ThemeName } from './tokens';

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

// No glass any more (#604): text over a see-through surface was not readable. Every theme gets
// opaque panels in its own colours, with a soft shadow to lift them off the map.
const light: GlassPalette = {
  bg: 'var(--mt-surface)',
  'bg-onlight': 'var(--mt-surface)',
  filter: 'none',
  rim: NO_SHADOW,
  shadow: '0 2px 8px rgba(23, 37, 30, 0.18)',
  border: NO_BORDER,
  text: 'var(--mt-text)',
  'text-shadow': 'none',
  'text-onlight': 'var(--mt-text)',
  'text-shadow-onlight': 'none',
  'text-ondark': 'var(--mt-text)',
  'text-shadow-ondark': 'none',
  'text-muted': 'var(--mt-text-muted)',
  'selected-bg': 'var(--mt-brand)',
  'selected-text': 'var(--mt-on-brand)',
  'sheet-bg': 'var(--mt-surface)',
  'sheet-image': 'none',
  'sheet-filter': 'none',
  divider: 'var(--mt-border)',
  'tile-rim': 'inset 0 0 0 1px var(--mt-border)',
  'primary-bg': 'var(--mt-brand)',
  'primary-text': 'var(--mt-on-brand)',
  'primary-shadow': NO_SHADOW,
  'primary-border': NO_BORDER,
};

const dark: GlassPalette = {
  ...light,
  shadow: '0 2px 10px rgba(0, 0, 0, 0.45)',
};

const INK = '#000000';

/** Sun theme: maximum contrast, white panels with a black outline. */
const opaque: GlassPalette = {
  ...light,
  bg: '#FFFFFF',
  'bg-onlight': '#FFFFFF',
  shadow: NO_SHADOW,
  border: `2px solid ${INK}`,
  text: INK,
  'text-onlight': INK,
  'text-ondark': INK,
  'text-muted': '#1F262B',
  'selected-bg': INK,
  'selected-text': '#FFFFFF',
  'sheet-bg': '#FFFFFF',
  divider: INK,
  'tile-rim': `inset 0 0 0 2px ${INK}`,
  'primary-bg': INK,
  'primary-text': '#FFFFFF',
  'primary-border': `2px solid ${INK}`,
};

export const glass: Record<ThemeName, GlassPalette> & { opaque: GlassPalette } = {
  light,
  dark,
  sun: opaque,
  opaque,
};

/** Pressing a glass control: a small scale-down, no bounce, no hover growth. */
/** What changes smoothly on hover and focus (#640). */
const EASED = ['color', 'background-color', 'border-color', 'box-shadow', 'opacity'];

export const press = { scale: 0.97, durationMs: 150, easing: 'ease' } as const;

function glassVars(palette: GlassPalette, indent: string): string {
  return glassNames.map((name) => `${indent}--mt-glass-${name}: ${palette[name]};`).join('\n');
}

/** Variables per theme. */
export function buildGlassVarsCss(): string {
  return [
    `:root,\n[data-theme='light'] {\n${glassVars(light, '  ')}\n}`,
    `[data-theme='dark'] {\n${glassVars(dark, '  ')}\n}`,
    `[data-theme='sun'] {\n${glassVars(opaque, '  ')}\n}`,
    `@media (prefers-color-scheme: dark) {\n  [data-theme='system'] {\n${glassVars(dark, '    ')}\n  }\n}`,
  ].join('\n\n');
}

/** Utility classes that read the variables above; components in @montaro/ui use them. */
export function buildGlassUtilitiesCss(): string {
  return `@layer components {
  .mt-glass {
    background-color: var(--mt-glass-bg);
    background-image: none;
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
    box-shadow: var(--mt-glass-primary-shadow);
    border: var(--mt-glass-primary-border);
    color: var(--mt-glass-primary-text);
    text-shadow: none;
    font-weight: 600;
  }

  /* Buttons: a short press, and colours, borders and shadows that change smoothly (#640). */
  .mt-press {
    transition:
      transform ${press.durationMs}ms ${press.easing},
      ${EASED.map((p) => `${p} ${motion.durationMs}ms ${motion.easing}`).join(', ')};
  }

  .mt-press:active {
    transform: scale(${press.scale});
  }

  /* Fields, chips, tabs and other controls: the same smooth colours, without the press. */
  .mt-ease {
    transition: ${EASED.map((p) => `${p} ${motion.durationMs}ms ${motion.easing}`).join(', ')};
  }

  /* Menus, dialogs and toasts appear with a short fade (#640). */
  @keyframes mt-pop {
    from {
      opacity: 0;
      scale: 0.97;
    }
  }

  .mt-pop {
    animation: mt-pop ${motion.durationMs}ms ${motion.easing};
  }

  @media (prefers-reduced-motion: reduce) {
    .mt-press,
    .mt-press:active,
    .mt-ease {
      transition: none;
      transform: none;
    }

    .mt-pop {
      animation: none;
    }
  }
}`;
}
