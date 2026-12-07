import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { UsersPage } from '../UsersPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
  usePathname: () => '/admin/users',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const ANA = {
  id: 'u-ana',
  email: 'ana@exemplu.ro',
  display_name: 'Ana',
  created_at: '2026-01-01T00:00:00Z',
  roles: [{ role: 'moderator', scope: null }],
  banned_until: null,
};
const BOB = { ...ANA, id: 'u-bob', email: 'bob@exemplu.ro', display_name: 'Bob', roles: [] };

function mount() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, admin }}>
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles: ['admin'] }}>
          <UsersPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function list(items = [ANA, BOB], next: string | null = null) {
  const seen: string[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/admin/users`, ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ items, next_cursor: next });
    }),
  );
  return seen;
}

describe('utilizatori', () => {
  it('afișează lista cu rolurile', async () => {
    list();
    mount();
    expect(await screen.findByText('Ana')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
    expect(screen.getByText(admin.users.roles.moderator)).toBeInTheDocument();
    expect(screen.getByText(admin.users.noRoles)).toBeInTheDocument();
  });

  it('caută după text', async () => {
    const seen = list();
    mount();
    await screen.findByText('Ana');
    await userEvent.type(screen.getByLabelText(admin.users.search), 'ana');
    await waitFor(() => expect(seen.some((s) => s.includes('q=ana'))).toBe(true));
  });

  it('arată eroarea când lista nu se încarcă', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/admin/users`, () =>
        HttpResponse.json({ error: { code: 'forbidden', message: 'x' } }, { status: 403 }),
      ),
    );
    mount();
    expect(await screen.findByText(admin.users.loadFailed)).toBeInTheDocument();
  });

  it('salvează rolurile cu corpul corect', async () => {
    list();
    let body: unknown;
    server.use(
      http.put(`${API_URL}/api/v1/admin/users/u-bob/roles`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...BOB, roles: [{ role: 'editor', scope: null }] });
      }),
    );
    mount();
    await screen.findByText('Bob');
    await userEvent.click(screen.getByRole('button', { name: 'Editează rolurile lui Bob' }));
    await userEvent.click(await screen.findByRole('checkbox', { name: admin.users.roles.editor }));
    await userEvent.click(screen.getByRole('button', { name: admin.users.save }));
    await waitFor(() => expect(body).toEqual({ roles: [{ role: 'editor', scope: null }] }));
  });

  it('rolul cu domeniu cere o zonă și o trimite alese din căutare', async () => {
    list();
    server.use(
      http.get(`${API_URL}/api/v1/search`, () =>
        HttpResponse.json({
          items: [{ type: 'area', id: 'a1', slug: 'bucegi', name: 'Bucegi', subtitle: null }],
        }),
      ),
    );
    let body: unknown;
    server.use(
      http.put(`${API_URL}/api/v1/admin/users/u-bob/roles`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(BOB);
      }),
    );
    mount();
    await screen.findByText('Bob');
    await userEvent.click(screen.getByRole('button', { name: 'Editează rolurile lui Bob' }));
    await userEvent.click(
      await screen.findByRole('checkbox', { name: admin.users.roles.park_admin }),
    );
    expect(screen.getByRole('button', { name: admin.users.save })).toBeDisabled();
    await userEvent.type(screen.getByLabelText(admin.users.scope.area.search), 'buc');
    await userEvent.click(await screen.findByRole('button', { name: /Bucegi/ }));
    await userEvent.click(screen.getByRole('button', { name: admin.users.save }));
    await waitFor(() =>
      expect(body).toEqual({
        roles: [{ role: 'park_admin', scope: { type: 'area', id: 'a1' } }],
      }),
    );
  });

  it.each([
    ['invalid_scope', admin.users.errors.invalid_scope],
    ['cannot_remove_own_admin', admin.users.errors.cannot_remove_own_admin],
    ['weird', admin.users.errors.generic],
  ])('arată eroarea %s', async (code, text) => {
    list();
    server.use(
      http.put(`${API_URL}/api/v1/admin/users/u-ana/roles`, () =>
        HttpResponse.json({ error: { code, message: 'x' } }, { status: 422 }),
      ),
    );
    mount();
    await screen.findByText('Ana');
    await userEvent.click(screen.getByRole('button', { name: 'Editează rolurile lui Ana' }));
    await userEvent.click(await screen.findByRole('button', { name: admin.users.save }));
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('încarcă pagina următoare', async () => {
    const seen: string[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/admin/users`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        seen.push(cursor ?? '');
        return cursor
          ? HttpResponse.json({ items: [BOB], next_cursor: null })
          : HttpResponse.json({ items: [ANA], next_cursor: 'c2' });
      }),
    );
    mount();
    await screen.findByText('Ana');
    await userEvent.click(screen.getByRole('button', { name: admin.users.loadMore }));
    expect(await screen.findByText('Bob')).toBeInTheDocument();
    expect(seen).toEqual(['', 'c2']);
  });
});
