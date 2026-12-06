import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Select } from '../Select';

describe('Select', () => {
  it('are etichetă și afișează valoarea aleasă', async () => {
    const { container } = render(
      <Select
        label="Activitate"
        defaultValue="hiking"
        options={[
          { value: 'hiking', label: 'Drumeție' },
          { value: 'running', label: 'Alergare' },
        ]}
      />,
    );
    expect(screen.getByRole('combobox', { name: 'Activitate' })).toHaveTextContent('Drumeție');
    await expectNoAxeViolations(container);
  });
});
