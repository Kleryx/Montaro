import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildTokensCss } from './css';
import { colors } from './tokens';

describe('tokens.css', () => {
  it('e generat din tokens.ts (rulează build:css după modificări)', () => {
    const file = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
    expect(file).toBe(buildTokensCss());
  });

  it('are variabile pentru fiecare temă și blocul @theme', () => {
    const css = buildTokensCss();
    expect(css).toContain(`--mt-bg: ${colors.dark.bg};`);
    expect(css).toContain("[data-theme='sun']");
    expect(css).toContain('@theme inline');
    expect(css).toContain('--color-brand: var(--mt-brand);');
  });
});
