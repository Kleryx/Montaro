import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Sheet } from '../Sheet';

const labels = { expandLabel: 'Mărește', collapseLabel: 'Micșorează', closeLabel: 'Închide' };

describe('Sheet', () => {
  it('trece prin treptele 25/50/90%', async () => {
    const onSnapChange = vi.fn();
    const { rerender } = render(
      <Sheet
        title="Traseu"
        open
        onOpenChange={vi.fn()}
        snap={25}
        onSnapChange={onSnapChange}
        {...labels}
      />,
    );
    expect(screen.getByRole('dialog', { name: 'Traseu' })).toHaveAttribute('data-snap', '25');
    expect(screen.queryByRole('button', { name: 'Micșorează' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mărește' }));
    expect(onSnapChange).toHaveBeenLastCalledWith(50);

    rerender(
      <Sheet
        title="Traseu"
        open
        onOpenChange={vi.fn()}
        snap={90}
        onSnapChange={onSnapChange}
        {...labels}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Mărește' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Micșorează' }));
    expect(onSnapChange).toHaveBeenLastCalledWith(50);
    await expectNoAxeViolations();
  });
});
