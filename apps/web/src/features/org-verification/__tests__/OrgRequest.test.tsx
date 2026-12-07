import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import copy from '../../../../../../packages/i18n/locales/ro/org-verification.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { OrgRequest } from '../OrgRequest';

const url = (path: string) => `${API_URL}/api/v1${path}`;
const apiError = (code: string, status: number) =>
  HttpResponse.json({ error: { code, message: code, details: {} } }, { status });

function request(over: Record<string, unknown> = {}) {
  return {
    id: 'r1',
    org_type: 'guide',
    org_name: 'Asociația Exemplu',
    scope: null,
    proof_url: null,
    message: null,
    status: 'pending',
    decided_at: null,
    note: null,
    created_at: '2026-12-01T10:00:00Z',
    ...over,
  };
}

/** GET returns `items`; POST records its body and answers with `reply`. */
function api(items: unknown[], reply?: () => Response) {
  const posted: unknown[] = [];
  let current = items;
  server.use(
    http.get(url('/me/organization-requests'), () => HttpResponse.json({ items: current })),
    http.post(url('/me/organization-requests'), async ({ request: req }) => {
      const body = (await req.json()) as Record<string, unknown>;
      posted.push(body);
      if (reply) return reply();
      const created = request({ ...body, id: 'r2', scope: null });
      current = [created, ...current];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.get(url('/search'), ({ request: req }) => {
      const types = new URL(req.url).searchParams.get('types');
      return HttpResponse.json({
        items: [{ type: types, id: `${types}-1`, name: 'Parcul Exemplu', subtitle: null }],
      });
    }),
  );
  return posted;
}

function mount() {
  return render(
    <NextIntlClientProvider
      locale="ro"
      timeZone="Europe/Bucharest"
      messages={{ common, 'org-verification': copy }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <OrgRequest />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('cererea de verificare a organizației', () => {
  it('arată textul despre verificarea manuală', async () => {
    api([]);
    mount();
    expect(
      screen.getByText(
        'Verificarea se face manual de echipa Montaro. Putem cere documente suplimentare prin e-mail.',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText('Nu ai trimis încă nicio cerere.')).toBeInTheDocument();
  });

  it('trimite o cerere de ghid fără zonă', async () => {
    const posted = api([]);
    mount();
    await userEvent.click(await screen.findByRole('radio', { name: 'Ghid montan' }));
    await userEvent.type(screen.getByLabelText(/Numele organizației/), 'Asociația Exemplu');
    await userEvent.type(screen.getByLabelText(/Link spre o dovadă/), 'https://exemplu.ro/atestat');
    await userEvent.type(screen.getByLabelText(/Mesaj pentru echipă/), 'Ghid atestat.');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    await waitFor(() =>
      expect(posted).toEqual([
        {
          org_type: 'guide',
          org_name: 'Asociația Exemplu',
          scope_type: null,
          scope_id: null,
          proof_url: 'https://exemplu.ro/atestat',
          message: 'Ghid atestat.',
        },
      ]),
    );
    expect(await screen.findByText('Cererea a fost trimisă.')).toBeInTheDocument();
    expect(await screen.findByText('Cererea ta e în așteptare')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trimite cererea' })).not.toBeInTheDocument();
  });

  it('cere zona pentru Salvamont și o trimite', async () => {
    const posted = api([]);
    mount();
    await userEvent.click(await screen.findByRole('radio', { name: 'Salvamont' }));
    await userEvent.type(screen.getByLabelText(/Numele organizației/), 'Salvamont Exemplu');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    expect(await screen.findByText('Alege din listă zona sau cabana.')).toBeInTheDocument();
    expect(posted).toEqual([]);

    await userEvent.type(screen.getByLabelText(/Zona în care activezi/), 'Parc');
    await userEvent.click(await screen.findByRole('button', { name: /Parcul Exemplu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    await waitFor(() =>
      expect(posted).toEqual([
        {
          org_type: 'salvamont',
          org_name: 'Salvamont Exemplu',
          scope_type: 'area',
          scope_id: 'area-1',
          proof_url: null,
          message: null,
        },
      ]),
    );
  });

  it('caută cabane pentru tipul cabană', async () => {
    const posted = api([]);
    mount();
    await userEvent.click(await screen.findByRole('radio', { name: 'Cabană' }));
    await userEvent.type(screen.getByLabelText(/Numele organizației/), 'Cabana Exemplu');
    await userEvent.type(screen.getByLabelText(/^Cabana/), 'Cab');
    await userEvent.click(await screen.findByRole('button', { name: /Parcul Exemplu/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    await waitFor(() => expect(posted[0]).toMatchObject({ scope_type: 'poi', scope_id: 'poi-1' }));
  });

  it('validează câmpurile înainte de trimitere', async () => {
    const posted = api([]);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Trimite cererea' }));
    expect(screen.getByText('Alege tipul organizației.')).toBeInTheDocument();
    expect(
      screen.getByText('Scrie numele organizației (cel puțin 2 caractere).'),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Link spre o dovadă/), 'exemplu');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    expect(
      screen.getByText('Scrie un link care începe cu https:// sau http://.'),
    ).toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it('arată eroarea când există deja o cerere în așteptare', async () => {
    api([], () => apiError('pending_request_exists', 409));
    mount();
    await userEvent.click(await screen.findByRole('radio', { name: 'Ghid montan' }));
    await userEvent.type(screen.getByLabelText(/Numele organizației/), 'Exemplu');
    await userEvent.click(screen.getByRole('button', { name: 'Trimite cererea' }));
    expect(await screen.findByText('Ai deja o cerere în așteptare.')).toBeInTheDocument();
    expect(screen.queryByText('Cererea a fost trimisă.')).not.toBeInTheDocument();
  });

  it('arată starea și nota unei cereri respinse, cu formularul disponibil', async () => {
    api([
      request({
        status: 'rejected',
        decided_at: '2026-12-02T10:00:00Z',
        note: 'Lipsește dovada.',
        scope: { type: 'area', id: 'a1', name: null },
        org_type: 'park_admin',
      }),
    ]);
    mount();
    expect(await screen.findByText('Respinsă')).toBeInTheDocument();
    expect(screen.getByText('Nota echipei: Lipsește dovada.')).toBeInTheDocument();
    expect(screen.getByText('Zonă: necunoscut')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Trimite cererea' })).toBeInTheDocument();
  });

  it('nu arată formularul cât o cerere e în așteptare', async () => {
    api([request()]);
    mount();
    expect(await screen.findByText('Cererea ta e în așteptare')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Trimite cererea' })).not.toBeInTheDocument();
  });

  it('arată eroarea când lista nu se încarcă', async () => {
    server.use(http.get(url('/me/organization-requests'), () => apiError('forbidden', 403)));
    mount();
    expect(await screen.findByText('Nu am putut încărca cererile tale.')).toBeInTheDocument();
  });
});
