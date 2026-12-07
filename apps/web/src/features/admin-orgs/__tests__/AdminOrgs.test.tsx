import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import copy from '../../../../../../packages/i18n/locales/ro/org-verification.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { OrgsPage } from '../OrgsPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/organizations',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const BASE = `${API_URL}/api/v1/admin/organization-requests`;

const PENDING = {
  id: 'r1',
  org_type: 'salvamont',
  org_name: 'Salvamont Exemplu',
  scope: { type: 'area', id: 'a1', name: 'Parcul Exemplu' },
  proof_url: 'https://exemplu.ro/dovada',
  message: 'Echipă de voluntari.',
  status: 'pending',
  decided_at: null,
  note: null,
  created_at: '2026-12-01T10:00:00Z',
  user: { id: 'u1', email: 'ana@exemplu.ro', display_name: 'Ana Pop' },
  decided_by: null,
  notified: null,
};

function api(items: unknown[] = [PENDING], next: string | null = null) {
  const seen: string[] = [];
  const decisions: { path: string; body: unknown }[] = [];
  server.use(
    http.get(BASE, ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ items, next_cursor: next });
    }),
    http.post(`${BASE}/:id/approve`, ({ params }) => {
      decisions.push({ path: `${String(params.id)}/approve`, body: null });
      return HttpResponse.json({ ...PENDING, status: 'approved', notified: true });
    }),
    http.post(`${BASE}/:id/reject`, async ({ params, request }) => {
      const body = (await request.json()) as { note: string };
      decisions.push({ path: `${String(params.id)}/reject`, body });
      return HttpResponse.json({
        ...PENDING,
        status: 'rejected',
        note: body.note,
        notified: false,
      });
    }),
  );
  return { seen, decisions };
}

function mount(roles = ['admin']) {
  return render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="UTC"
      messages={{ common, admin, 'org-verification': copy }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles }}>
          <OrgsPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('coada de verificare a organizațiilor', () => {
  it('cere implicit cererile în așteptare și arată detaliile', async () => {
    const { seen } = api();
    mount();
    expect(await screen.findByRole('heading', { name: 'Salvamont Exemplu' })).toBeInTheDocument();
    expect(new URLSearchParams(seen[0]).get('status')).toBe('pending');
    expect(screen.getByText('Solicitant: Ana Pop (ana@exemplu.ro)')).toBeInTheDocument();
    expect(screen.getByText('Zonă: Parcul Exemplu')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://exemplu.ro/dovada' })).toBeInTheDocument();
    expect(screen.getByText('Echipă de voluntari.')).toBeInTheDocument();
    expect(screen.getByText('La aprobare primește rolul: editor, pe zonă')).toBeInTheDocument();
  });

  it('schimbă filtrul de stare', async () => {
    const { seen } = api();
    mount();
    await screen.findByRole('heading', { name: 'Salvamont Exemplu' });
    await userEvent.click(screen.getByRole('radio', { name: 'Toate' }));
    await waitFor(() => expect(new URLSearchParams(seen.at(-1)).has('status')).toBe(false));
    await userEvent.click(screen.getByRole('radio', { name: 'Respinsă' }));
    await waitFor(() => expect(new URLSearchParams(seen.at(-1)).get('status')).toBe('rejected'));
  });

  it('aprobă cererea', async () => {
    const { decisions } = api();
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Aprobă cererea „Salvamont Exemplu”' }),
    );
    await waitFor(() => expect(decisions).toEqual([{ path: 'r1/approve', body: null }]));
    expect(
      await screen.findByText('Cererea „Salvamont Exemplu” a fost aprobată.'),
    ).toBeInTheDocument();
  });

  it('respinge cererea cu notă și avertizează când e-mailul nu a plecat', async () => {
    const { decisions } = api();
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Respinge cererea „Salvamont Exemplu”' }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite respingerea' }));
    expect(within(dialog).getByText('Scrie motivul respingerii.')).toBeInTheDocument();
    expect(decisions).toEqual([]);

    await userEvent.type(
      within(dialog).getByLabelText('Nota pentru solicitant'),
      'Lipsește dovada.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Trimite respingerea' }));
    await waitFor(() =>
      expect(decisions).toEqual([{ path: 'r1/reject', body: { note: 'Lipsește dovada.' } }]),
    );
    expect(
      await screen.findByText('Cererea „Salvamont Exemplu” a fost respinsă.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/e-mailul către solicitant nu a putut fi trimis/)).toBeInTheDocument();
  });

  it('arată eroarea când cererea a fost deja decisă', async () => {
    api();
    server.use(
      http.post(`${BASE}/:id/approve`, () =>
        HttpResponse.json(
          { error: { code: 'request_already_decided', message: 'x', details: {} } },
          { status: 409 },
        ),
      ),
    );
    mount();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Aprobă cererea „Salvamont Exemplu”' }),
    );
    expect(
      await screen.findByText('Cererea a fost deja decisă. Reîncarcă lista.'),
    ).toBeInTheDocument();
  });

  it('încarcă pagina următoare cu cursorul', async () => {
    const { seen } = api([PENDING], 'c1');
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe' }));
    await waitFor(() => expect(new URLSearchParams(seen.at(-1)).get('cursor')).toBe('c1'));
  });

  it('e închisă pentru cine nu e admin', () => {
    api();
    mount(['editor']);
    expect(screen.queryByRole('heading', { name: 'Organizații' })).not.toBeInTheDocument();
  });
});
