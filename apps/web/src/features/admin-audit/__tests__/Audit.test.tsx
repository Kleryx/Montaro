import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import adminAudit from '../../../../../../packages/i18n/locales/ro/admin-audit.json';
import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { AuditPage } from '../AuditPage';
import { diffSnapshots } from '../diff';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/audit',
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

const ENTRY = {
  id: 'a1',
  actor: { id: 'u1', display_name: 'Ana' },
  action: 'roles.replace',
  target_type: 'user',
  target_id: 'u2',
  before: { roles: ['moderator'], banned: false, note: 'x' },
  after: { roles: ['admin'], banned: false, extra: 1 },
  ip_prefix: '10.0.0.0/24',
  created_at: '2026-06-01T12:00:00Z',
};
const OTHER = {
  ...ENTRY,
  id: 'a2',
  actor: null,
  action: 'alerts.create',
  before: null,
  after: null,
};

function mount() {
  return render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="UTC"
      messages={{ common, admin, 'admin-audit': adminAudit }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles: ['admin'] }}>
          <AuditPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function list(items = [ENTRY, OTHER], next: string | null = null) {
  const seen: string[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/admin/audit`, ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ items, next_cursor: next });
    }),
  );
  return seen;
}

describe('diff', () => {
  it('clasifică câmpurile', () => {
    const rows = diffSnapshots(ENTRY.before, ENTRY.after);
    expect(Object.fromEntries(rows.map((r) => [r.key, r.kind]))).toEqual({
      banned: 'same',
      extra: 'added',
      note: 'removed',
      roles: 'changed',
    });
    expect(diffSnapshots(null, null)).toEqual([]);
  });
});

describe('jurnal de audit', () => {
  it('afișează intrările, cu autor necunoscut când lipsește', async () => {
    list();
    mount();
    expect((await screen.findAllByText('roles.replace')).length).toBeGreaterThan(0);
    expect(screen.getByText(/Autor necunoscut/)).toBeInTheDocument();
    expect(screen.getByText(/Ana/)).toBeInTheDocument();
  });

  it('marchează câmpurile schimbate prin text și simbol, nu doar culoare', async () => {
    list();
    mount();
    const [first] = await screen.findAllByRole('button', { name: /Arată detaliile/ });
    await userEvent.click(first as HTMLElement);
    const table = await screen.findByRole('table');
    const rowFor = (key: string): HTMLElement =>
      within(table).getByRole('rowheader', { name: key }).closest('tr') as HTMLElement;

    expect(rowFor('roles')).toHaveAttribute('data-diff', 'changed');
    expect(within(rowFor('roles')).getByText(/Modificat/)).toBeInTheDocument();
    expect(rowFor('roles')).toHaveTextContent('~');
    expect(rowFor('roles')).toHaveTextContent('moderator');
    expect(rowFor('roles')).toHaveTextContent('admin');
    expect(rowFor('extra')).toHaveTextContent('+');
    expect(within(rowFor('extra')).getByText(/Adăugat/)).toBeInTheDocument();
    expect(rowFor('note')).toHaveTextContent('−');
    expect(within(rowFor('note')).getByText(/Eliminat/)).toBeInTheDocument();
    expect(rowFor('banned')).toHaveAttribute('data-diff', 'same');
    expect(within(rowFor('banned')).getByText(/Neschimbat/)).toBeInTheDocument();
  });

  it('trimite filtrele la API', async () => {
    const seen = list();
    mount();
    await screen.findAllByText('roles.replace');
    await userEvent.type(screen.getByLabelText('Acțiune'), 'roles.replace');
    await userEvent.type(screen.getByLabelText('Tip țintă'), 'user');
    await userEvent.click(screen.getByRole('button', { name: 'Aplică filtrele' }));
    await waitFor(() => {
      const last = new URLSearchParams(seen.at(-1));
      expect(last.get('action')).toBe('roles.replace');
      expect(last.get('target_type')).toBe('user');
    });
  });

  it('încarcă pagina următoare cu cursorul', async () => {
    const seen = list([ENTRY], 'c1');
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Încarcă mai multe' }));
    await waitFor(() => expect(new URLSearchParams(seen.at(-1)).get('cursor')).toBe('c1'));
  });

  it('exportul folosește filtrele curente', async () => {
    list();
    const urls: string[] = [];
    server.use(
      http.get(`${API_URL}/api/v1/admin/audit/export.csv`, ({ request }) => {
        urls.push(new URL(request.url).search);
        return new HttpResponse('id\r\n', { headers: { 'content-type': 'text/csv' } });
      }),
    );
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
    );
    mount();
    await screen.findAllByText('roles.replace');
    await userEvent.type(screen.getByLabelText('Acțiune'), 'roles.replace');
    await userEvent.click(screen.getByRole('button', { name: 'Aplică filtrele' }));
    await userEvent.click(screen.getByRole('button', { name: 'Exportă CSV' }));
    await waitFor(() => expect(urls).toHaveLength(1));
    expect(new URLSearchParams(urls[0]).get('action')).toBe('roles.replace');
  });

  it('arată eroarea când exportul e prea mare', async () => {
    list();
    server.use(
      http.get(`${API_URL}/api/v1/admin/audit/export.csv`, () =>
        HttpResponse.json(
          {
            error: { code: 'export_too_large', message: 'Too many.', details: { max_rows: 10000 } },
          },
          { status: 422 },
        ),
      ),
    );
    mount();
    await screen.findAllByText('roles.replace');
    await userEvent.click(screen.getByRole('button', { name: 'Exportă CSV' }));
    expect(await screen.findByText(/prea multe intrări/)).toBeInTheDocument();
  });

  it('arată eroarea de încărcare, nu o listă goală', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/admin/audit`, () => HttpResponse.json({}, { status: 500 })),
    );
    mount();
    expect(
      await screen.findByText('Jurnalul nu a putut fi încărcat.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  });

  it('are un mesaj pentru lista goală', async () => {
    list([]);
    mount();
    expect(await screen.findByText('Nicio intrare pentru filtrele alese.')).toBeInTheDocument();
  });
});
