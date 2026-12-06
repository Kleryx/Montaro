import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { StatTile } from '../StatTile';

describe('StatTile', () => {
  it('afișează valoarea cu unitatea', async () => {
    const { container } = render(
      <StatTile label="Urcare" value={850} unit="m" unknownLabel="necunoscut" />,
    );
    expect(screen.getByText('850')).toHaveClass('tabular-nums');
    expect(screen.getByText('m')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it('afișează textul primit pentru valoarea necunoscută, nu 0', () => {
    const { container } = render(
      <StatTile label="Urcare" value={null} unit="m" unknownLabel="necunoscut" />,
    );
    expect(screen.getByText('necunoscut')).toHaveAttribute('data-unknown', 'true');
    expect(container).not.toHaveTextContent('0');
    expect(container).not.toHaveTextContent('m ');
  });

  it('afișează 0 când valoarea e chiar 0', () => {
    render(<StatTile label="Coborâre" value={0} unit="m" unknownLabel="necunoscut" />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });
});
