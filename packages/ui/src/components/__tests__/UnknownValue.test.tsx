import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { UnknownValue } from '../UnknownValue';

describe('UnknownValue', () => {
  it('afișează textul primit', async () => {
    const { container } = render(<UnknownValue label="unknown" />);
    expect(screen.getByText('unknown')).toHaveAttribute('data-unknown', 'true');
    await expectNoAxeViolations(container);
  });
});
