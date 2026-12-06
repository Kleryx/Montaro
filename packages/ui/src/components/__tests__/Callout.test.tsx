import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Callout } from '../Callout';

describe('Callout', () => {
  it.each([
    ['info', 'note', 'info'],
    ['warning', 'note', 'warning'],
    ['critical', 'alert', 'critical'],
  ] as const)('varianta %s are icon propriu și text', async (variant, role, icon) => {
    const { container } = render(
      <Callout variant={variant} title="Atenție la vreme">
        Furtuni după-amiaza.
      </Callout>,
    );
    const callout = screen.getByRole(role);
    expect(callout).toHaveAttribute('data-variant', variant);
    expect(callout).toHaveTextContent('Atenție la vreme');
    expect(callout.querySelector(`[data-icon="${icon}"]`)).not.toBeNull();
    await expectNoAxeViolations(container);
  });
});
