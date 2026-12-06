import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Switch } from '../Switch';

describe('Switch', () => {
  it('comută starea', async () => {
    const { container } = render(<Switch label="Relief 3D" />);
    const toggle = screen.getByRole('switch', { name: 'Relief 3D' });
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
    await expectNoAxeViolations(container);
  });
});
