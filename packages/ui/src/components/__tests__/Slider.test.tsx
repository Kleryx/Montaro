import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Slider } from '../Slider';

describe('Slider', () => {
  it('are etichetă și valoare text', async () => {
    const { container } = render(
      <Slider
        label="Lungime maximă"
        defaultValue={[12]}
        min={0}
        max={40}
        formatValue={(v) => `${v} km`}
      />,
    );
    const thumb = screen.getByRole('slider', { name: 'Lungime maximă' });
    expect(thumb).toHaveAttribute('aria-valuetext', '12 km');
    expect(screen.getByText('12 km')).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
