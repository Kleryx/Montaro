import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { applyTokens, glassLook, isOpaqueColour } from '../../test/glass';
import { Button } from '../Button';
import { FilterChip } from '../FilterChip';
import { IconButton } from '../IconButton';
import { Input } from '../Input';
import { Sheet } from '../Sheet';
import { Tabs } from '../Tabs';

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

const sheetLabels = { expandLabel: 'Mărește', collapseLabel: 'Micșorează', closeLabel: 'Închide' };

function GlassScreen() {
  return (
    <div>
      <Input variant="search" label="Caută" placeholder="Caută trasee, vârfuri, cabane" />
      <FilterChip variant="glass" label="Ușor" selected={false} onSelectedChange={vi.fn()} />
      <FilterChip variant="glass" label="Toate" selected onSelectedChange={vi.fn()} />
      <IconButton variant="glass" label="Straturi hartă" icon={<span>◇</span>} />
      <Button variant="glassPrimary" size="xl">
        Vezi traseul
      </Button>
      <Button variant="glass" size="xl">
        Offline
      </Button>
      <Tabs
        variant="floating"
        label="Navigare principală"
        items={[
          { value: 'map', label: 'Hartă', content: null },
          { value: 'trails', label: 'Trasee', content: null },
        ]}
      />
    </div>
  );
}

describe('componentele de sticlă', () => {
  it('nu au încălcări axe', async () => {
    const { container } = render(<GlassScreen />);
    await expectNoAxeViolations(container);
  });

  it('au ținta de atingere de cel puțin 44 × 44 px', () => {
    render(<GlassScreen />);
    for (const name of ['Ușor', 'Toate']) {
      expect(screen.getByRole('button', { name })).toHaveClass('min-h-11');
    }
    expect(screen.getByRole('button', { name: 'Straturi hartă' })).toHaveClass('size-12');
    expect(screen.getByRole('button', { name: 'Vezi traseul' })).toHaveClass(
      'min-h-11',
      'min-w-11',
      'h-[50px]',
    );
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('min-h-11', 'min-w-11');
    expect(screen.getByRole('searchbox', { name: 'Caută' }).parentElement).toHaveClass('h-[52px]');
  });

  it('au formă de pastilă', () => {
    render(<GlassScreen />);
    for (const button of screen.getAllByRole('button')) expect(button).toHaveClass('rounded-full');
    expect(screen.getByRole('tablist')).toHaveClass('rounded-full', 'h-[62px]');
  });

  it('filtrul activ și tab-ul activ sunt marcate ca selectate', async () => {
    render(<GlassScreen />);
    expect(screen.getByRole('button', { name: /Toate/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /Toate/ })).toHaveClass('mt-glass-item');
    await userEvent.click(screen.getByRole('tab', { name: 'Trasee' }));
    expect(screen.getByRole('tab', { name: 'Trasee' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('tab', { name: 'Trasee' })).toHaveClass('mt-glass-item');
  });

  it('butonul principal pe sticlă e aproape alb în tema luminoasă', () => {
    restore = applyTokens('light');
    render(<Button variant="glassPrimary">Vezi traseul</Button>);
    const look = glassLook(screen.getByRole('button'));
    expect(look.backgroundColor).toBe('rgba(255, 255, 255, 0.94)');
    expect(look.backdropFilter).toBe('none');
  });

  it('în tema Soare, butonul principal e lime cu text închis', () => {
    restore = applyTokens('sun');
    render(<Button variant="glassPrimary">Vezi traseul</Button>);
    const style = getComputedStyle(screen.getByRole('button'));
    expect(style.backgroundColor).toBe('rgb(182, 240, 74)');
    expect(style.color).toBe('rgb(5, 35, 28)');
  });

  it.each([
    ['tema Soare', 'sun', false],
    ['transparență redusă', 'light', true],
    ['transparență redusă, tema întunecată', 'dark', true],
  ] as const)('în %s nu au backdrop-filter și au fundal opac', (_, theme, reduced) => {
    restore = applyTokens(theme, { reducedTransparency: reduced });
    render(
      <>
        <GlassScreen />
        <Sheet
          title="Bușteni – Vârful Omu"
          open
          onOpenChange={vi.fn()}
          snap={50}
          onSnapChange={vi.fn()}
          variant="glass"
          {...sheetLabels}
        >
          Detalii
        </Sheet>
      </>,
    );
    const surfaces = [
      screen.getByRole('searchbox').parentElement,
      screen.getByRole('button', { name: 'Ușor' }),
      screen.getByRole('button', { name: 'Straturi hartă' }),
      screen.getByRole('button', { name: 'Offline' }),
      screen.getByRole('button', { name: 'Vezi traseul' }),
      screen.getByRole('tablist'),
      screen.getByRole('dialog'),
    ];
    for (const element of surfaces) {
      if (!element) throw new Error('missing element');
      const look = glassLook(element);
      const name = element.getAttribute('aria-label') ?? element.textContent ?? '';
      expect(look.backdropFilter, name).toBe('none');
      expect(isOpaqueColour(look.backgroundColor), `${name}: ${look.backgroundColor}`).toBe(true);
    }
  });
});
