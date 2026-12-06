import type { Marking } from '@montaro/geo';
import { markingLabel } from '@montaro/geo';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../test/axe';
import { MARKING_FILL, MarkingBadge } from './MarkingBadge';

const RED_STRIPE: Marking = { shape: 'stripe', color: 'red' };

describe('MarkingBadge', () => {
  it('afișează simbolul și textul', async () => {
    const { container } = render(
      <MarkingBadge marking={RED_STRIPE} label={markingLabel(RED_STRIPE, 'ro')} />,
    );
    expect(screen.getByText('bandă roșie')).toBeInTheDocument();
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[data-symbol="stripe"]')).toHaveAttribute(
      'fill',
      MARKING_FILL.red,
    );
    await expectNoAxeViolations(container);
  });

  it('doar simbolul are aria-label', async () => {
    const marking: Marking = { shape: 'triangle', color: 'blue' };
    const { container } = render(
      <MarkingBadge marking={marking} label={markingLabel(marking, 'ro')} showLabel={false} />,
    );
    expect(screen.getByRole('img', { name: 'triunghi albastru' })).toBeInTheDocument();
    expect(screen.queryByText('triunghi albastru')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  it.each([
    ['cross', 'yellow', 'cross'],
    ['dot', 'other', 'dot'],
    ['unknown', 'red', 'unknown'],
  ] as const)('desenează forma %s', (shape, color, symbol) => {
    const { container } = render(<MarkingBadge marking={{ shape, color }} label="x" size="sm" />);
    expect(container.querySelector(`[data-symbol="${symbol}"]`)).not.toBeNull();
    expect(container.querySelector('svg')).toHaveAttribute('width', '20');
  });

  it('fără informații afișează „?”', () => {
    const { container } = render(<MarkingBadge marking={null} label={markingLabel(null, 'ro')} />);
    expect(container.querySelector('[data-symbol="unknown"]')).toHaveTextContent('?');
    expect(screen.getByText('fără informații despre marcaj')).toBeInTheDocument();
  });
});
