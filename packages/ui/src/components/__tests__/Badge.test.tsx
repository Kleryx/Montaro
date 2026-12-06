import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Badge } from '../Badge';

describe('Badge', () => {
  it('afișează textul cu tonul ales', async () => {
    const { container } = render(<Badge tone="warning">Închis sezonier</Badge>);
    expect(screen.getByText('Închis sezonier')).toHaveAttribute('data-tone', 'warning');
    await expectNoAxeViolations(container);
  });
});
