import { buildGlassUtilitiesCss, buildGlassVarsCss } from './glass';
import {
  breakpoints,
  colorNames,
  colors,
  type Palette,
  radii,
  shadows,
  typography,
  zIndex,
} from './tokens';

function vars(palette: Palette, indent = '  '): string {
  return colorNames.map((name) => `${indent}--mt-${name}: ${palette[name]};`).join('\n');
}

/**
 * Always emitted, also for code that reads them with var(): the corner of buttons, fields and
 * cards (`rounded-control`, `rounded-card`) and the shadows (`shadow-raised`, `shadow-card`).
 */
const STATIC_RADII: string[] = ['control', 'card'];

function staticTheme(): string {
  return [
    ...STATIC_RADII.map((k) => `  --radius-${k}: ${radii[k as keyof typeof radii]}px;`),
    ...Object.entries(shadows).map(([k, v]) => `  --shadow-${k}: ${v};`),
  ].join('\n');
}

/** The content of tokens.css: runtime variables per theme plus the Tailwind 4 `@theme` block. */
export function buildTokensCss(): string {
  const theme = [
    ...colorNames.map((name) => `  --color-${name}: var(--mt-${name});`),
    `  --font-sans: var(--font-quicksand, ${typography.fontFamily});`,
    ...Object.entries(typography.fontSize).map(([k, v]) => `  --text-${k}: ${v / 16}rem;`),
    '  --spacing: 0.25rem;',
    ...Object.entries(radii)
      .filter(([k]) => !STATIC_RADII.includes(k))
      .map(([k, v]) => `  --radius-${k}: ${v}px;`),
    ...Object.entries(breakpoints).map(([k, v]) => `  --breakpoint-${k}: ${v / 16}rem;`),
  ].join('\n');
  const z = Object.entries(zIndex)
    .map(([k, v]) => `  --mt-z-${k}: ${v};`)
    .join('\n');
  return `${[
    '/* Generated from src/tokens.ts by `pnpm --filter @montaro/tokens build:css`. Do not edit. */',
    `:root,\n[data-theme='light'] {\n  color-scheme: light;\n${vars(colors.light)}\n${z}\n}`,
    `[data-theme='dark'] {\n  color-scheme: dark;\n${vars(colors.dark)}\n}`,
    `[data-theme='sun'] {\n  color-scheme: light;\n${vars(colors.sun)}\n}`,
    `@media (prefers-color-scheme: dark) {\n  [data-theme='system'] {\n    color-scheme: dark;\n${vars(colors.dark, '    ')}\n  }\n}`,
    buildGlassVarsCss(),
    `@theme inline {\n${theme}\n}`,
    `@theme static {\n${staticTheme()}\n}`,
    buildGlassUtilitiesCss(),
  ].join('\n\n')}\n`;
}
