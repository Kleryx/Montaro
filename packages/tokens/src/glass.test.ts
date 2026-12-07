import { describe, expect, it } from 'vitest';

import { buildTokensCss } from './css';
import { glass, glassNames } from './glass';
import { radii, typography } from './tokens';

/** The bodies of every block that starts with `selector {` (nested braces included). */
function blocks(css: string, selector: string): string[] {
  const found: string[] = [];
  let start = css.indexOf(`${selector} {`);
  while (start >= 0) {
    const open = css.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      if (css[i] === '}') depth -= 1;
      if (depth === 0) {
        found.push(css.slice(open + 1, i));
        break;
      }
    }
    start = css.indexOf(`${selector} {`, open);
  }
  expect(found.length, `lipsește blocul ${selector}`).toBeGreaterThan(0);
  return found;
}

/** The block for `selector` that declares glass variables. */
function block(css: string, selector: string): string {
  const all = blocks(css, selector);
  return all.find((b) => b.includes('--mt-glass-')) ?? all[0] ?? '';
}

function isOpaque(colour: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(colour);
}

describe('tokens glass', () => {
  it('are aceleași chei în toate temele', () => {
    for (const palette of [glass.light, glass.dark, glass.sun, glass.opaque]) {
      expect(Object.keys(palette).sort()).toEqual([...glassNames].sort());
    }
  });

  it('folosește valorile aprobate în tema luminoasă și în cea întunecată', () => {
    expect(glass.light.bg).toBe('rgba(255,255,255,0.06)');
    expect(glass.light['bg-onlight']).toBe('rgba(255,255,255,0.12)');
    expect(glass.light.filter).toBe('blur(3px) saturate(160%) brightness(1.05)');
    expect(glass.light.shadow).toBe('0 8px 24px rgba(0,0,0,.18)');
    expect(glass.dark.bg).toBe('rgba(255,255,255,0.05)');
    expect(glass.dark.filter).toBe('blur(3px) saturate(160%) brightness(1.08)');
    expect(glass.dark.shadow).toBe('0 10px 28px rgba(0,0,0,.4)');
    expect(glass.light['primary-bg']).toBe('rgba(255,255,255,0.94)');
  });

  it.each(['sun', 'opaque'] as const)(
    'în setul %s nu are backdrop-filter și are fundal opac',
    (k) => {
      const palette = glass[k];
      expect(palette.filter).toBe('none');
      expect(palette['sheet-filter']).toBe('none');
      expect(palette['sheet-image']).toBe('none');
      expect(palette['text-shadow']).toBe('none');
      for (const key of ['bg', 'bg-onlight', 'sheet-bg', 'primary-bg'] as const) {
        expect(isOpaque(palette[key]), key).toBe(true);
      }
      expect(palette.border).toBe('2px solid #0B1215');
      expect(palette['primary-bg']).toBe('#B6F04A');
      expect(palette['primary-text']).toBe('#05231C');
      expect(palette['primary-border']).toBe('2px solid #05231C');
    },
  );
});

describe('tokens.css: sticlă, raze și font', () => {
  const css = buildTokensCss();

  it('exportă variabilele de sticlă pentru fiecare temă', () => {
    expect(block(css, ":root,\n[data-theme='light']")).toContain(
      `--mt-glass-bg: ${glass.light.bg};`,
    );
    expect(block(css, "[data-theme='dark']")).toContain(`--mt-glass-bg: ${glass.dark.bg};`);
  });

  it('tema Soare nu are backdrop-filter și are panouri opace', () => {
    const sunGlass = block(css, "[data-theme='sun']");
    expect(sunGlass).toContain('--mt-glass-filter: none;');
    expect(sunGlass).toContain('--mt-glass-bg: #FFFFFF;');
    expect(sunGlass).toContain('--mt-glass-sheet-image: none;');
  });

  it('cu prefers-reduced-transparency: reduce, sticla devine opacă în toate temele', () => {
    const reduced = block(css, '@media (prefers-reduced-transparency: reduce)');
    expect(reduced).toContain('[data-theme]');
    expect(reduced).toContain('--mt-glass-filter: none;');
    expect(reduced).toContain('--mt-glass-sheet-filter: none;');
    expect(reduced).toContain('--mt-glass-bg: #FFFFFF;');
    expect(reduced).toContain('--mt-glass-border: 2px solid #0B1215;');
  });

  it('fără backdrop-filter în browser, fundalul cade pe surface cu opacitate 0.92', () => {
    const fallback = block(
      css,
      '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))',
    );
    expect(fallback).toContain(
      '--mt-glass-bg: color-mix(in srgb, var(--mt-surface) 92%, transparent);',
    );
  });

  it('utilitarele de sticlă au și prefixul -webkit-', () => {
    const glassClass = block(css, '  .mt-glass');
    expect(glassClass).toContain('-webkit-backdrop-filter: var(--mt-glass-filter);');
    expect(glassClass).toContain('backdrop-filter: var(--mt-glass-filter);');
  });

  it('apăsarea micșorează la 0.97 în 150 ms, fără bounce', () => {
    expect(css).toContain('transition: transform 150ms ease;');
    expect(css).toContain('transform: scale(0.97);');
  });

  it('exportă razele noi', () => {
    expect(radii).toMatchObject({ sm: 6, md: 10, lg: 16, xl: 24, '2xl': 32, full: 9999 });
    expect(css).toContain('--radius-xl: 24px;');
    expect(css).toContain('--radius-2xl: 32px;');
    expect(css).toContain('--radius-full: 9999px;');
  });

  it('folosește Geist, nu Inter', () => {
    expect(typography.fontFamily.startsWith('Geist')).toBe(true);
    expect(css).not.toMatch(/inter/i);
    expect(css).toContain('--font-sans: var(--font-geist,');
  });
});
