/** Test helpers shared by the auth and profile tests; not used by the app. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getResponse, type RequestHandler } from 'msw';
import type { ReactNode } from 'react';
import { IntlProvider } from 'use-intl';

import { loadMessages } from '@/lib/i18n';

/**
 * MSW handlers answering `fetch` directly, like `src/lib/__tests__/api.test.ts` does: React
 * Native's fetch goes through XHR, which MSW's Node interceptors do not see.
 */
export function createServer() {
  let handlers: RequestHandler[] = [];
  const realFetch = globalThis.fetch;
  return {
    use(...next: RequestHandler[]) {
      handlers = [...next, ...handlers];
    },
    resetHandlers() {
      handlers = [];
    },
    listen() {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await getResponse(handlers, new Request(input, init));
        if (!response) throw new Error(`Unhandled request: ${String(input)}`);
        if (response.type === 'error') throw new TypeError('Network request failed');
        return response;
      }) as typeof fetch;
    },
    close() {
      globalThis.fetch = realFetch;
    },
  };
}

export function makeTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
}

export function TestProviders({
  client,
  children,
}: {
  client: QueryClient;
  children: ReactNode;
}): ReactNode {
  return (
    <IntlProvider locale="ro" messages={loadMessages('ro')} timeZone="Europe/Bucharest">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </IntlProvider>
  );
}

export const ME = {
  id: 'u1',
  email: 'ana@example.com',
  email_verified: true,
  display_name: 'Ana Munteanu',
  locale: 'ro',
  roles: [],
  created_at: '2026-01-01T00:00:00Z',
  deletion_scheduled_at: null,
  totp_enabled: false,
};
