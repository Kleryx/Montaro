import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Checkbox } from '../Checkbox';

describe('Checkbox', () => {
  it('se bifează din etichetă', async () => {
    const { container } = render(<Checkbox label="Doar trasee marcate" />);
    const box = screen.getByRole('checkbox', { name: 'Doar trasee marcate' });
    await userEvent.click(screen.getByText('Doar trasee marcate'));
    expect(box).toBeChecked();
    await expectNoAxeViolations(container);
  });
});
