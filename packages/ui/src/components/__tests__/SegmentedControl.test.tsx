import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { SegmentedControl } from '../SegmentedControl';

describe('SegmentedControl', () => {
  it('alege o singură variantă', async () => {
    const onValueChange = vi.fn();
    const { container } = render(
      <SegmentedControl
        label="Stil hartă"
        value="topo"
        onValueChange={onValueChange}
        options={[
          { value: 'topo', label: 'Topo' },
          { value: 'satellite', label: 'Satelit' },
        ]}
      />,
    );
    expect(screen.getByLabelText('Stil hartă')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Satelit' }));
    expect(onValueChange).toHaveBeenCalledWith('satellite');
    await expectNoAxeViolations(container);
  });
});
