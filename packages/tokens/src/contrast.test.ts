import { describe, expect, it } from 'vitest';

import { contrastRatio } from './contrast';
import { type ColorName, colors, themeNames } from './tokens';

type Pair = [foreground: ColorName, background: ColorName, minimum: number, label: string];

const PAIRS: Pair[] = [
  ['text', 'bg', 4.5, 'text/bg'],
  ['text', 'surface', 4.5, 'text/surface'],
  ['text-muted', 'bg', 4.5, 'text-muted/bg'],
  ['text-muted', 'surface', 4.5, 'text-muted/surface'],
  ['brand', 'bg', 4.5, 'brand ca text/bg'],
  ['brand-secondary', 'bg', 4.5, 'brand-secondary/bg'],
  ['on-brand', 'brand', 4.5, 'on-brand/brand'],
  ['on-accent', 'accent', 4.5, 'text pe accent'],
  ['on-warning', 'warning', 4.5, 'text pe warning'],
  ['warning-text', 'bg', 4.5, 'warning-text/bg'],
  ['critical-text', 'bg', 4.5, 'critical-text/bg'],
  ['on-critical-strong', 'critical-strong', 4.5, 'alb pe critical-strong'],
  ['border-strong', 'bg', 3, 'border-strong/bg'],
  ['focus', 'bg', 3, 'focus/bg'],
  ['critical', 'bg', 3, 'critical/bg'],
];

describe.each(themeNames)('contrast WCAG în tema %s', (theme) => {
  it.each(PAIRS)('%s pe %s ≥ %s:1 (%s)', (fg, bg, minimum) => {
    const palette = colors[theme];
    expect(contrastRatio(palette[fg], palette[bg])).toBeGreaterThanOrEqual(minimum);
  });
});

describe('contrastRatio', () => {
  it('dă 21:1 pentru negru pe alb', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
});
