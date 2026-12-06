import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Skeleton } from '../Skeleton';

describe('Skeleton', () => {
  it('anunță încărcarea doar când are etichetă', async () => {
    const { container, rerender } = render(<Skeleton className="h-6" />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    rerender(<Skeleton className="h-6" label="Se încarcă…" />);
    expect(screen.getByRole('status')).toHaveTextContent('Se încarcă…');
    await expectNoAxeViolations(container);
  });
});
