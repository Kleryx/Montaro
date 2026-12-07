import { QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';

import account from '../../../../../../packages/i18n/locales/ro/account.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

export { account };

export const url = (path: string) => `${API_URL}/api/v1${path}`;

export function apiError(code: string) {
  return { error: { code, message: code, details: {} } };
}

export const ME = {
  id: 'u1',
  email: 'ana@exemplu.ro',
  email_verified: true,
  display_name: 'Ana Pop',
  locale: 'ro',
  roles: [],
  created_at: '2026-01-01T00:00:00Z',
  deletion_scheduled_at: null,
  totp_enabled: false,
};

export function signedIn(me: Record<string, unknown> = ME) {
  server.use(http.get(url('/auth/me'), () => HttpResponse.json(me)));
}

export function renderAccount(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale="ro"
        messages={{ common, account }}
        timeZone="Europe/Bucharest"
      >
        <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}
