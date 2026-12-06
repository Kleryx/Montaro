import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Input } from '../Input';

describe('Input', () => {
  it('leagă eticheta, indiciul și eroarea', async () => {
    const { container } = render(
      <Input label="Nume" hint="Cel puțin 2 caractere" error="Câmpul e obligatoriu" />,
    );
    const input = screen.getByLabelText('Nume');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Cel puțin 2 caractere Câmpul e obligatoriu');
    await expectNoAxeViolations(container);
  });
});
