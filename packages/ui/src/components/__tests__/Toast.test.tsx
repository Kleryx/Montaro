import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../test/axe';
import { Toast, ToastProvider } from '../Toast';

describe('Toast', () => {
  it('afișează titlul și butonul de închidere', async () => {
    render(
      <ToastProvider label="Notificări">
        <Toast title="Traseu salvat" open onOpenChange={vi.fn()} closeLabel="Închide" />
      </ToastProvider>,
    );
    expect(await screen.findByText('Traseu salvat')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Închide' })).toBeInTheDocument();
    await expectNoAxeViolations();
  });
});
