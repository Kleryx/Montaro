import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { applyTokens, glassLook, isOpaqueColour } from '../../test/glass';
import { GlassSurface } from '../GlassSurface';

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

describe('GlassSurface', () => {
  it('e sticlă clară în tema luminoasă: backdrop-filter și fundal aproape transparent', async () => {
    restore = applyTokens('light');
    const { container } = render(<GlassSurface data-testid="g">Bucegi</GlassSurface>);
    const look = glassLook(screen.getByTestId('g'));
    expect(look.backdropFilter).toContain('blur(3px)');
    expect(isOpaqueColour(look.backgroundColor)).toBe(false);
    await expectNoAxeViolations(container);
  });

  it.each(['onLight', 'onDark', 'auto'] as const)('are clasele pentru tonul %s', (tone) => {
    render(
      <GlassSurface tone={tone} data-testid="g">
        x
      </GlassSurface>,
    );
    const element = screen.getByTestId('g');
    expect(element).toHaveClass('mt-glass', 'rounded-full');
    expect(element.classList.contains('mt-glass-on-light')).toBe(tone === 'onLight');
    expect(element.classList.contains('mt-glass-on-dark')).toBe(tone === 'onDark');
  });

  it('varianta sheet are nuanța de sheet și colțuri de 32 px', () => {
    render(
      <GlassSurface variant="sheet" data-testid="g">
        <p>Text lung pe sheet</p>
      </GlassSurface>,
    );
    expect(screen.getByTestId('g')).toHaveClass('mt-glass-sheet', 'rounded-2xl');
  });

  it.each([
    ['tema Soare', 'sun', false],
    ['transparență redusă (tema luminoasă)', 'light', true],
    ['transparență redusă (tema întunecată)', 'dark', true],
  ] as const)('în %s nu are backdrop-filter și are fundal opac', async (_, theme, reduced) => {
    restore = applyTokens(theme, { reducedTransparency: reduced });
    const { container } = render(
      <>
        <GlassSurface data-testid="control">Căutare</GlassSurface>
        <GlassSurface variant="sheet" data-testid="sheet">
          Detalii
        </GlassSurface>
      </>,
    );
    for (const id of ['control', 'sheet']) {
      const look = glassLook(screen.getByTestId(id));
      expect(look.backdropFilter, id).toBe('none');
      expect(look.backgroundImage, id).toBe('none');
      expect(isOpaqueColour(look.backgroundColor), `${id}: ${look.backgroundColor}`).toBe(true);
    }
    await expectNoAxeViolations(container);
  });
});
