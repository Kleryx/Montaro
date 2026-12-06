import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Button } from '../Button';
import { expectNoAxeViolations } from '../../test/axe';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../DropdownMenu';

describe('DropdownMenu', () => {
  it('alege o opțiune', async () => {
    const onValueChange = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost">Temă</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>Temă</DropdownMenuLabel>
          <DropdownMenuRadioGroup value="light" onValueChange={onValueChange}>
            <DropdownMenuRadioItem value="light">Luminoasă</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">Întunecată</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Temă' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    await expectNoAxeViolations();
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Întunecată' }));
    expect(onValueChange).toHaveBeenCalledWith('dark');
  });
});
