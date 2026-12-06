import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { FilterChip } from '../FilterChip';

describe('FilterChip', () => {
  it('raportează starea cu aria-pressed', async () => {
    const onSelectedChange = vi.fn();
    const { container } = render(
      <FilterChip
        label="Cu copii"
        selected={false}
        onSelectedChange={onSelectedChange}
        count={12}
      />,
    );
    const chip = screen.getByRole('button', { name: /^Cu copii\s*12$/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(chip);
    expect(onSelectedChange).toHaveBeenCalledWith(true);
    await expectNoAxeViolations(container);
  });
});
