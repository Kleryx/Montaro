import { QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';

import ro from '../../../../packages/i18n/locales/ro/common.json';
import { makeQueryClient } from '../lib/query-client';

export function Wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="ro" messages={{ common: ro }}>
      <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
    </NextIntlClientProvider>
  );
}

export function renderWithProviders(ui: ReactElement): RenderResult {
  return render(ui, { wrapper: Wrapper });
}
