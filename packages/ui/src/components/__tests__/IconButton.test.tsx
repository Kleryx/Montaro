import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { IconButton } from '../IconButton';

describe('IconButton', () => {
  it('are nume accesibil și ținta de 44×44 px', async () => {
    const { container } = render(<IconButton label="Închide" icon={<span>✕</span>} />);
    const button = screen.getByRole('button', { name: 'Închide' });
    expect(button).toHaveClass('size-11');
    await expectNoAxeViolations(container);
  });
});
