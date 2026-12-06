import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Button } from '../Button';
import { expectNoAxeViolations } from '../../test/axe';
import { Dialog } from '../Dialog';

describe('Dialog', () => {
  it('se deschide și se închide', async () => {
    render(
      <Dialog
        title="Șterge traseul"
        description="Acțiunea nu poate fi anulată."
        closeLabel="Închide"
        trigger={<Button>Șterge</Button>}
      >
        <p>Conținut</p>
      </Dialog>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Șterge' }));
    expect(screen.getByRole('dialog', { name: 'Șterge traseul' })).toBeInTheDocument();
    await expectNoAxeViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Închide' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
