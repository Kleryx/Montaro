import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Tabs } from '../Tabs';

describe('Tabs', () => {
  it('schimbă panoul', async () => {
    const { container } = render(
      <Tabs
        label="Detalii traseu"
        items={[
          { value: 'overview', label: 'Prezentare', content: <p>Rezumat</p> },
          { value: 'weather', label: 'Vreme', content: <p>Prognoză</p> },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Vreme' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Prognoză');
    await expectNoAxeViolations(container);
  });
});
