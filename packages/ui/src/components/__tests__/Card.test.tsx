import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Card } from '../Card';

describe('Card', () => {
  it('are titlu ca heading', async () => {
    const { container } = render(
      <Card title="Cabana Omu" headingLevel={2}>
        <p>2505 m</p>
      </Card>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Cabana Omu' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
