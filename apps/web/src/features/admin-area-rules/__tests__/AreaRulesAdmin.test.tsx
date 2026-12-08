import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { AdminAccessContext } from '@/features/admin-shell/AdminAccess';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AreaRulesAdmin } from '../AreaRulesAdmin';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/areas/rules',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const AREAS = `${API_URL}/api/v1/admin/area-rules/areas`;
const RULES = `${API_URL}/api/v1/admin/areas/p1/rules`;

const EMPTY_RULES = {
  area_id: 'p1',
  name: 'Parcul Natural Bucegi',
  rules: {
    dogs: 'unknown',
    camping: 'unknown',
    fires: 'unknown',
    drones: 'unknown',
    fee: 'unknown',
    fee_note: null,
    other_ro: null,
    other_en: null,
    source_url: null,
    verified_at: null,
  },
};

function setup(roles: string[] = ['editor']) {
  server.use(
    http.get(AREAS, () =>
      HttpResponse.json({ items: [{ id: 'p1', name: 'Parcul Natural Bucegi', has_rules: false }] }),
    ),
    http.get(RULES, () => HttpResponse.json(EMPTY_RULES)),
  );
  return render(
    <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'u1', roles }}>
          <AreaRulesAdmin />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function openForm() {
  await userEvent.selectOptions(await screen.findByLabelText('Aria protejată'), 'p1');
  await screen.findByLabelText('Linkul sursei oficiale');
}

describe('administrarea regulilor de zonă', () => {
  it('salvează regulile cu sursă și dată', async () => {
    let body: Record<string, unknown> | null = null;
    server.use(
      http.put(RULES, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...EMPTY_RULES, rules: body });
      }),
    );
    setup();
    await openForm();
    await userEvent.selectOptions(screen.getByLabelText('Câini'), 'leashed');
    await userEvent.type(
      screen.getByLabelText('Linkul sursei oficiale'),
      'https://www.parcbucegi.ro/regulament',
    );
    await userEvent.type(screen.getByLabelText('Data verificării'), '2026-11-01');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează regulile' }));
    expect(await screen.findByText('Regulile au fost salvate.')).toBeInTheDocument();
    expect(body).toMatchObject({
      dogs: 'leashed',
      camping: 'unknown',
      source_url: 'https://www.parcbucegi.ro/regulament',
      verified_at: '2026-11-01T00:00:00Z',
    });
  });

  it('nu trimite regulile fără sursă', async () => {
    let called = false;
    server.use(
      http.put(RULES, () => {
        called = true;
        return HttpResponse.json(EMPTY_RULES);
      }),
    );
    setup();
    await openForm();
    await userEvent.click(screen.getByRole('button', { name: 'Salvează regulile' }));
    expect(
      await screen.findByText('Adaugă un link https către sursa oficială.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Alege data la care ai verificat regulile.')).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('arată eroarea API-ului, nu un succes', async () => {
    server.use(
      http.put(RULES, () =>
        HttpResponse.json(
          { error: { code: 'forbidden', message: 'x', details: null } },
          { status: 403 },
        ),
      ),
    );
    setup(['park_admin']);
    await openForm();
    await userEvent.type(screen.getByLabelText('Linkul sursei oficiale'), 'https://parc.ro/r');
    await userEvent.type(screen.getByLabelText('Data verificării'), '2026-11-01');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează regulile' }));
    await waitFor(() =>
      expect(
        screen.getByText('Nu ai dreptul să editezi regulile acestei arii.'),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText('Regulile au fost salvate.')).not.toBeInTheDocument();
  });

  it('un utilizator fără rol de editare vede mesajul de acces interzis', () => {
    setup(['hut_keeper']);
    expect(screen.getByText(/nu ai acces|Acces interzis|permisiun/i)).toBeInTheDocument();
  });
});
