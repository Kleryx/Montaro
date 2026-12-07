import { QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';

import auth from '../../../../../../packages/i18n/locales/ro/auth.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import authEn from '../../../../../../packages/i18n/locales/en/auth.json';
import commonEn from '../../../../../../packages/i18n/locales/en/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';

export const url = (path: string) => `${API_URL}/api/v1/auth${path}`;

export function apiError(code: string, status: number, details: Record<string, unknown> = {}) {
  return { error: { code, message: code, details } };
}

export function renderAuth(ui: ReactElement, locale: 'ro' | 'en' = 'ro'): RenderResult {
  const messages = locale === 'ro' ? { common, auth } : { common: commonEn, auth: authEn };
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale={locale} messages={messages}>
        <QueryClientProvider client={makeQueryClient()}>{children}</QueryClientProvider>
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

export const ME = {
  id: 'u1',
  email: 'ana@exemplu.ro',
  email_verified: true,
  display_name: 'Ana Pop',
  locale: 'ro',
  roles: [{ role: 'editor', scope: null }],
  created_at: '2026-01-01T00:00:00Z',
  deletion_scheduled_at: null,
  totp_enabled: false,
};
