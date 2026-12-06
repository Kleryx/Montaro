import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Button } from '../Button';

describe('Button', () => {
  it('are ținta de atingere de cel puțin 44×44 px și e accesibil', async () => {
    const onClick = vi.fn();
    const { container } = render(<Button onClick={onClick}>Salvează</Button>);
    const button = screen.getByRole('button', { name: 'Salvează' });
    expect(button).toHaveClass('min-h-11', 'min-w-11');
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    await expectNoAxeViolations(container);
  });

  it('poate randa un link cu stilul de buton', () => {
    render(
      <Button asChild variant="secondary">
        <a href="/plan">Planifică</a>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'Planifică' })).toHaveClass('min-h-11');
  });
});
