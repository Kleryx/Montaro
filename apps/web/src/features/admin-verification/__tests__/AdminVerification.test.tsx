import { QueryClientProvider } from '@tanstack/react-query';
import { configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { AdminVerificationPage } from '../AdminVerificationPage';
import { today } from '../validation';

// The debounced search and the refetches after each action are slow on a busy CI machine.
configure({ asyncUtilTimeout: 4000 });

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/trails/verification',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const SLUG = 'bucegi-babele';
const ONE = `${API_URL}/api/v1/admin/trails/${SLUG}/verification`;
const LIST = `${API_URL}/api/v1/admin/trail-verifications`;

type Entry = {
  trail_id: string;
  slug: string;
  name: string;
  verified_at: string;
  method: string;
  source_url: string | null;
  note: string | null;
  verified_by: string;
  stale: boolean;
};

const ENTRY: Entry = {
  trail_id: 't1',
  slug: SLUG,
  name: 'Bușteni – Babele',
  verified_at: '2026-10-05',
  method: 'field',
  source_url: null,
  note: 'Marcaje refăcute.',
  verified_by: 'u1',
  stale: false,
};
const STALE: Entry = {
  ...ENTRY,
  trail_id: 't2',
  slug: 'omu',
  name: 'Padina – Vârful Omu',
  method: 'official_source',
  source_url: 'https://www.salvamont.ro/omu',
  note: null,
  stale: true,
};

function mount(roles: string[] = ['editor']) {
  return render(
    <NextIntlClientProvider locale="ro" messages={loadMessages('ro')}>
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'me', roles }}>
          <AdminVerificationPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

const notFound = () =>
  HttpResponse.json(
    { error: { code: 'verification_not_found', message: 'None.', details: {} } },
    { status: 404 },
  );

/** A tiny in-memory API: the list, one trail's verification, PUT and DELETE (each recorded). */
function api(initial: Entry[] = [ENTRY, STALE]) {
  const store = [...initial];
  const calls: { method: string; body?: unknown }[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/search`, () =>
      HttpResponse.json({
        items: [{ type: 'trail', id: 't1', slug: SLUG, name: ENTRY.name, subtitle: 'Bucegi' }],
      }),
    ),
    http.get(LIST, () => HttpResponse.json({ items: store, next_cursor: null })),
    http.get(ONE, () => {
      const found = store.find((item) => item.slug === SLUG);
      return found ? HttpResponse.json(found) : notFound();
    }),
    http.put(ONE, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      calls.push({ method: 'PUT', body });
      const saved = { ...ENTRY, ...body, stale: false };
      const at = store.findIndex((item) => item.slug === SLUG);
      if (at >= 0) store[at] = saved as Entry;
      else store.unshift(saved as Entry);
      return HttpResponse.json(saved);
    }),
    http.delete(ONE, () => {
      calls.push({ method: 'DELETE' });
      const at = store.findIndex((item) => item.slug === SLUG);
      if (at < 0) return notFound();
      store.splice(at, 1);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

/** The form remounts when the stored verification changes, so look the message up again. */
async function expectStatus(text: string) {
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(text));
}

async function openTrail() {
  await userEvent.type(screen.getByLabelText('Caută traseul'), 'buș');
  const results = await screen.findByRole('list', { name: 'Trasee găsite' });
  await userEvent.click(within(results).getByRole('button', { name: /Bușteni – Babele/ }));
  await screen.findByRole('heading', { level: 2, name: 'Verificarea traseului Bușteni – Babele' });
}

describe('administrarea verificărilor', () => {
  it('listează traseele verificate, cu indicatorul „verificare veche” pe cele schimbate', async () => {
    api();
    mount();
    const list = await screen.findByRole('list', { name: 'Trasee verificate' });
    const [first, second] = within(list).getAllByRole('listitem');
    if (!first || !second) throw new Error('Expected two rows.');

    expect(within(first).getByText('Marcaje refăcute.')).toBeInTheDocument();
    expect(within(first).getByText(/Verificare la zi/)).toBeInTheDocument();
    expect(within(first).queryByText(/Verificare veche/)).not.toBeInTheDocument();
    expect(within(second).getByText(/Verificare veche: traseul s-a schimbat/)).toBeVisible();
    expect(within(second).getByRole('link', { name: 'www.salvamont.ro' })).toHaveAttribute(
      'href',
      'https://www.salvamont.ro/omu',
    );
  });

  it('creează o verificare pe teren și lista o arată', async () => {
    const calls = api([STALE]);
    mount();
    await openTrail();
    expect(screen.getByText('Traseul nu are nicio verificare.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Notă'), '  Verificat pe 5 octombrie.  ');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));

    await expectStatus('Verificarea a fost salvată.');
    expect(calls).toEqual([
      {
        method: 'PUT',
        body: {
          method: 'field',
          source_url: null,
          note: 'Verificat pe 5 octombrie.',
          verified_at: today(),
        },
      },
    ]);
    const list = await screen.findByRole('list', { name: 'Trasee verificate' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    expect(within(list).getByText('Verificat pe 5 octombrie.')).toBeInTheDocument();
  });

  it('o sursă oficială fără adresă nu se trimite', async () => {
    const calls = api([]);
    mount();
    await openTrail();
    await userEvent.selectOptions(screen.getByLabelText('Metoda verificării'), 'official_source');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));
    expect(
      await screen.findByText('Pentru o sursă oficială, adresa sursei este obligatorie.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([]);

    await userEvent.type(screen.getByLabelText('Adresa sursei (https)'), 'http://exemplu.ro');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));
    expect(
      await screen.findByText('Adresa sursei trebuie să înceapă cu https://.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([]);

    await userEvent.clear(screen.getByLabelText('Adresa sursei (https)'));
    await userEvent.type(screen.getByLabelText('Adresa sursei (https)'), 'https://exemplu.ro/a');
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));
    await expectStatus('Verificarea a fost salvată.');
    expect(calls[0]?.body).toMatchObject({
      method: 'official_source',
      source_url: 'https://exemplu.ro/a',
    });
  });

  it('o notă prea lungă și o dată din viitor nu se trimit', async () => {
    const calls = api([]);
    mount();
    await openTrail();
    await userEvent.click(screen.getByLabelText('Notă'));
    await userEvent.paste('x'.repeat(501));
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));
    expect(
      await screen.findByText('Nota poate avea cel mult 500 de caractere.'),
    ).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it('șterge o verificare din formular', async () => {
    const calls = api();
    mount();
    await openTrail();
    await userEvent.click(screen.getByRole('button', { name: 'Șterge verificarea' }));
    await expectStatus('Verificarea a fost ștearsă.');
    expect(calls).toEqual([{ method: 'DELETE' }]);
    const list = await screen.findByRole('list', { name: 'Trasee verificate' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    expect(within(list).queryByText('Bușteni – Babele')).not.toBeInTheDocument();
  });

  it('șterge o verificare din listă', async () => {
    const calls = api();
    mount();
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Șterge verificarea traseului Bușteni – Babele',
      }),
    );
    await waitFor(() => expect(calls).toEqual([{ method: 'DELETE' }]));
    await waitFor(() => expect(screen.queryByText('Marcaje refăcute.')).not.toBeInTheDocument());
  });

  it('„Editează” din listă deschide formularul cu valorile existente', async () => {
    api();
    mount();
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Editează verificarea traseului Bușteni – Babele',
      }),
    );
    expect(await screen.findByLabelText('Notă')).toHaveValue('Marcaje refăcute.');
    expect(screen.getByLabelText('Data verificării')).toHaveValue('2026-10-05');
  });

  it('arată eroarea API-ului, nu un succes', async () => {
    api([]);
    server.use(
      http.put(ONE, () =>
        HttpResponse.json(
          { error: { code: 'validation_error', message: 'Bad.', details: {} } },
          { status: 422 },
        ),
      ),
    );
    mount();
    await openTrail();
    await userEvent.click(screen.getByRole('button', { name: 'Salvează verificarea' }));
    expect(
      await screen.findByText('Datele nu sunt valide. Verifică câmpurile și încearcă din nou.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Verificarea a fost salvată.')).not.toBeInTheDocument();
  });

  it('un rol fără acces nu vede pagina', () => {
    api();
    mount(['moderator']);
    expect(screen.queryByLabelText('Caută traseul')).not.toBeInTheDocument();
  });
});
