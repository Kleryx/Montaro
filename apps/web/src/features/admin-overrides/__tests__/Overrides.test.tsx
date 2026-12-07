import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import ro from '../../../../../../packages/i18n/locales/ro/admin-overrides.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { OverridesPage } from '../OverridesPage';
import type { OverrideField } from '../schemas';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/trails/overrides',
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

const SLUG = 'bucegi-babele';
const BASE = `${API_URL}/api/v1/admin/trails/${SLUG}/overrides`;
const REASON = 'Numele de pe teren e altul, verificat în 2026.';

const TRAIL = {
  id: 't1',
  slug: SLUG,
  name: 'Bușteni – Babele',
  from_name: 'Bușteni',
  to_name: 'Babele',
  description: null,
  website: null,
  sac_scale_max: 'T2',
};

function override(field: OverrideField, value: string | boolean, status = 'active') {
  return {
    id: `o-${field}`,
    field,
    value,
    reason: 'Motiv vechi de test.',
    source_url: null,
    status,
    created_by: { id: 'u1', display_name: 'Ana' },
    created_at: '2026-11-01T10:00:00Z',
    geometry_hash_at_creation: 'h1',
  };
}

function mount(roles: string[] = ['editor']) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, admin, 'admin-overrides': ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles }}>
          <OverridesPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function trailApi(items: ReturnType<typeof override>[] = []) {
  server.use(
    http.get(`${API_URL}/api/v1/search`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get('types')).toBe('trail');
      return HttpResponse.json({
        items: [{ type: 'trail', id: 't1', slug: SLUG, name: TRAIL.name, subtitle: 'Bucegi' }],
      });
    }),
    http.get(`${API_URL}/api/v1/trails/${SLUG}`, () => HttpResponse.json(TRAIL)),
    http.get(BASE, () => HttpResponse.json({ items })),
  );
}

async function openTrail() {
  await userEvent.type(screen.getByLabelText(ro.search.label), 'buș');
  await userEvent.click(await screen.findByRole('button', { name: /Bușteni – Babele/ }));
  await screen.findByRole('heading', { level: 2, name: TRAIL.name });
}

function formFor(field: OverrideField) {
  return screen.getByRole('form', { name: `Corectura pentru ${ro.fields[field]}` });
}

const valueLabel = (field: OverrideField) => `Valoare nouă: ${ro.fields[field]}`;

type Editor = (form: HTMLElement) => Promise<void>;

const replaceText =
  (field: OverrideField, text: string): Editor =>
  async (form) => {
    const input = within(form).getByLabelText(valueLabel(field));
    await userEvent.clear(input);
    await userEvent.type(input, text);
  };

const flip =
  (field: OverrideField): Editor =>
  async (form) => {
    await userEvent.click(within(form).getByRole('switch', { name: valueLabel(field) }));
  };

const EDITS: [OverrideField, Editor, unknown][] = [
  ['name', replaceText('name', 'Bușteni – Cabana Babele'), 'Bușteni – Cabana Babele'],
  [
    'description',
    replaceText('description', 'Urcare pe Valea Jepilor.'),
    'Urcare pe Valea Jepilor.',
  ],
  ['from_name', replaceText('from_name', 'Gara Bușteni'), 'Gara Bușteni'],
  ['to_name', replaceText('to_name', 'Cabana Babele'), 'Cabana Babele'],
  ['direction_reversed', flip('direction_reversed'), true],
  ['hidden', flip('hidden'), true],
  [
    'sac_scale_max',
    async (form) => {
      await userEvent.selectOptions(within(form).getByLabelText(valueLabel('sac_scale_max')), 'T3');
    },
    'T3',
  ],
  ['website', replaceText('website', 'https://exemplu.ro/traseu'), 'https://exemplu.ro/traseu'],
];

describe('corecturi de traseu', () => {
  it('caută traseul și arată valorile actuale și corecturile existente', async () => {
    trailApi([override('name', 'Nume corectat')]);
    mount();
    await openTrail();
    const name = formFor('name').closest('li') as HTMLElement;
    expect(within(name).getByText('Nume corectat')).toBeInTheDocument();
    expect(within(name).getByText(TRAIL.name)).toBeInTheDocument();
    const description = formFor('description').closest('li') as HTMLElement;
    expect(within(description).getByText(ro.values.unknown)).toBeInTheDocument();
  });

  it.each(EDITS)('editează și salvează câmpul %s', async (field, edit, expected) => {
    trailApi();
    let body: unknown;
    server.use(
      http.put(`${BASE}/${field}`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(override(field, expected as string | boolean));
      }),
    );
    mount();
    await openTrail();
    const form = formFor(field);
    await edit(form);
    await userEvent.type(within(form).getByLabelText(ro.form.reason), REASON);
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    await waitFor(() =>
      expect(body).toEqual({ value: expected, reason: REASON, source_url: null }),
    );
    expect(await screen.findByText(ro.form.saved)).toBeInTheDocument();
  });

  it('trimite sursa când e completată', async () => {
    trailApi();
    let body: unknown;
    server.use(
      http.put(`${BASE}/name`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(override('name', TRAIL.name));
      }),
    );
    mount();
    await openTrail();
    const form = formFor('name');
    await userEvent.type(within(form).getByLabelText(ro.form.reason), REASON);
    await userEvent.type(within(form).getByLabelText(ro.form.source), 'https://surse.ro/a');
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    await waitFor(() =>
      expect(body).toEqual({ value: TRAIL.name, reason: REASON, source_url: 'https://surse.ro/a' }),
    );
  });

  it('motivul lipsă sau prea scurt blochează salvarea', async () => {
    trailApi();
    const put = vi.fn();
    server.use(
      http.put(`${BASE}/name`, () => {
        put();
        return HttpResponse.json(override('name', 'x'));
      }),
    );
    mount();
    await openTrail();
    const form = formFor('name');
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    expect(
      await within(form).findByText('Scrie motivul corecturii, între 10 și 500 de caractere.'),
    ).toBeInTheDocument();
    await userEvent.type(within(form).getByLabelText(ro.form.reason), 'scurt');
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    expect(within(form).getByLabelText(ro.form.reason)).toHaveAttribute('aria-invalid', 'true');
    expect(put).not.toHaveBeenCalled();
  });

  it('valorile greșite nu se trimit', async () => {
    trailApi();
    const put = vi.fn();
    server.use(
      http.put(`${BASE}/:field`, () => {
        put();
        return HttpResponse.json(override('website', 'x'));
      }),
    );
    mount();
    await openTrail();
    const form = formFor('website');
    await replaceText('website', 'http://nesigur.ro')(form);
    await userEvent.type(within(form).getByLabelText(ro.form.reason), REASON);
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    expect(await within(form).findByText(ro.validation.url_https)).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
  });

  it('arată eroarea invalid_override_value de la API, fără succes fals', async () => {
    trailApi();
    server.use(
      http.put(`${BASE}/name`, () =>
        HttpResponse.json(
          { error: { code: 'invalid_override_value', message: 'x' } },
          { status: 422 },
        ),
      ),
    );
    mount();
    await openTrail();
    const form = formFor('name');
    await userEvent.type(within(form).getByLabelText(ro.form.reason), REASON);
    await userEvent.click(within(form).getByRole('button', { name: ro.form.save }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      ro.errors.invalid_override_value,
    );
    expect(within(form).queryByText(ro.form.saved)).not.toBeInTheDocument();
  });

  it('șterge corectura existentă', async () => {
    trailApi([override('hidden', true)]);
    let deleted = false;
    server.use(
      http.delete(`${BASE}/hidden`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    mount();
    await openTrail();
    await userEvent.click(
      screen.getByRole('button', { name: `Șterge corectura pentru ${ro.fields.hidden}` }),
    );
    await waitFor(() => expect(deleted).toBe(true));
  });

  it('avertizează la inversarea sensului', async () => {
    trailApi();
    mount();
    await openTrail();
    const item = formFor('direction_reversed').closest('li') as HTMLElement;
    expect(within(item).getByText(ro.direction.warning)).toBeInTheDocument();
  });

  it('fila de revalidare afișează comparația și confirmă', async () => {
    let confirmed = false;
    server.use(
      http.get(`${API_URL}/api/v1/admin/overrides`, ({ request }) => {
        expect(new URL(request.url).searchParams.get('status')).toBe('needs_review');
        return HttpResponse.json({
          items: confirmed
            ? []
            : [
                {
                  ...override('name', 'Nume corectat', 'needs_review'),
                  trail: { slug: SLUG, name: TRAIL.name },
                  current_value: 'Nume nou din OSM',
                },
              ],
          next_cursor: null,
        });
      }),
      http.post(`${API_URL}/api/v1/admin/overrides/o-name/confirm`, () => {
        confirmed = true;
        return HttpResponse.json(override('name', 'Nume corectat'));
      }),
    );
    mount();
    await userEvent.click(screen.getByRole('tab', { name: ro.tabs.review }));
    expect(await screen.findByText('Nume corectat')).toBeInTheDocument();
    expect(screen.getByText('Nume nou din OSM')).toBeInTheDocument();
    expect(screen.getByText(ro.review.overrideValue)).toBeInTheDocument();
    expect(screen.getByText(ro.review.osmValue)).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', {
        name: `Confirmă corectura pentru ${ro.fields.name} la ${TRAIL.name}`,
      }),
    );
    await waitFor(() => expect(confirmed).toBe(true));
    expect(await screen.findByText(ro.review.empty)).toBeInTheDocument();
  });

  it('arată „necunoscut” când lipsește valoarea din OSM', async () => {
    server.use(
      http.get(`${API_URL}/api/v1/admin/overrides`, () =>
        HttpResponse.json({
          items: [{ ...override('website', 'https://a.ro', 'needs_review') }],
          next_cursor: null,
        }),
      ),
    );
    mount();
    await userEvent.click(screen.getByRole('tab', { name: ro.tabs.review }));
    expect(await screen.findByText('https://a.ro')).toBeInTheDocument();
    expect(screen.getAllByText(ro.values.unknown).length).toBeGreaterThan(0);
  });

  it.each([['admin'], ['editor']])('pagina e deschisă pentru rolul %s', (role) => {
    mount([role]);
    expect(screen.getByRole('heading', { level: 1, name: ro.title })).toBeInTheDocument();
  });

  it.each([['moderator'], ['park_admin'], ['guide']])(
    'pagina e refuzată pentru rolul %s',
    (role) => {
      mount([role]);
      expect(screen.queryByRole('heading', { level: 1, name: ro.title })).not.toBeInTheDocument();
      expect(screen.getByText(admin.access.forbiddenSection)).toBeInTheDocument();
    },
  );
});
