import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Button } from '../Button';
import { expectNoAxeViolations } from '../../test/axe';
import { Tooltip, TooltipProvider } from '../Tooltip';

describe('Tooltip', () => {
  it('afișează textul când e deschis', async () => {
    render(
      <TooltipProvider>
        <Tooltip content="Durata estimată după DIN 33466" open>
          <Button variant="ghost">Durată</Button>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Durata estimată după DIN 33466');
    await expectNoAxeViolations();
  });
});
