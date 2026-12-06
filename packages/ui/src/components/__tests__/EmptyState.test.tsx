import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from '../Button';
import { expectNoAxeViolations } from '../../test/axe';
import { EmptyState } from '../EmptyState';

describe('EmptyState', () => {
  it('are titlu, descriere și acțiune', async () => {
    const { container } = render(
      <EmptyState
        title="Niciun traseu salvat"
        description="Salvează trasee ca să le găsești aici."
        action={<Button>Explorează</Button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Niciun traseu salvat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explorează' })).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
