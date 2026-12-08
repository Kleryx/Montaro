import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import admin from '../../../../../../packages/i18n/locales/ro/admin.json';
import moderation from '../../../../../../packages/i18n/locales/ro/admin-moderation.json';
import common from '../../../../../../packages/i18n/locales/ro/common.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { AdminAccessContext } from '../../admin-shell/AdminAccess';
import { ModerationPage } from '../ModerationPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  usePathname: () => '/admin/moderation',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const QUEUE = `${API_URL}/api/v1/admin/moderation/queue`;

const REVIEW = {
  id: 'q1',
  target: { type: 'review', id: 't1' },
  flags_count: 3,
  reasons: ['spam', 'offensive'],
  preview: {
    text: 'Recenzie suspectă cu un link.',
    image_url: null,
    author: { id: 'u9', display_name: 'Vlad' },
  },
  auto_hidden: true,
  created_at: '2026-06-01T12:00:00Z',
  status: 'open',
};
const PHOTO = {
  id: 'q2',
  target: { type: 'photo', id: 't2' },
  flags_count: 1,
  reasons: ['personal_data'],
  preview: {
    text: null,
    image_url: 'https://exemplu.test/poza.jpg',
    author: { id: 'u8', display_name: 'Ioana' },
  },
  auto_hidden: false,
  created_at: '2026-06-02T09:30:00Z',
  status: 'open',
};

function queueReturns(items: unknown[], onRequest?: (url: URL) => void) {
  server.use(
    http.get(QUEUE, ({ request }) => {
      const url = new URL(request.url);
      onRequest?.(url);
      const type = url.searchParams.get('type');
      const status = url.searchParams.get('status');
      const visible = (items as { target: { type: string }; status: string }[]).filter(
        (item) => (!type || item.target.type === type) && (!status || item.status === status),
      );
      return HttpResponse.json({ items: visible, next_cursor: null });
    }),
  );
}

function mount(roles: string[] = ['moderator']) {
  return render(
    <NextIntlClientProvider
      locale="ro"
      messages={{ common, admin, 'admin-moderation': moderation }}
    >
      <QueryClientProvider client={makeQueryClient()}>
        <AdminAccessContext.Provider value={{ userId: 'u1', roles }}>
          <ModerationPage />
        </AdminAccessContext.Provider>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

async function card(name: string) {
  const heading = await screen.findByRole('heading', { level: 2, name });
  return within(heading.closest('li') as HTMLElement);
}

describe('coada de moderare', () => {
  it('arată previzualizarea, numărul semnalărilor, motivele și insigna „ascuns automat”', async () => {
    queueReturns([REVIEW, PHOTO]);
    mount();
    const review = await card('Recenzie');
    expect(review.getByText('3 semnalări')).toBeInTheDocument();
    expect(review.getByText('Ascuns automat')).toBeInTheDocument();
    expect(review.getByText('Spam, Ofensator')).toBeInTheDocument();
    expect(review.getByText('Recenzie suspectă cu un link.')).toBeInTheDocument();
    expect(review.getByText(/Vlad/)).toBeInTheDocument();

    const photo = await card('Fotografie');
    expect(photo.getByText('1 semnalare')).toBeInTheDocument();
    expect(photo.queryByText('Ascuns automat')).not.toBeInTheDocument();
    expect(photo.getByRole('img', { name: 'Fotografie semnalată' })).toHaveAttribute(
      'src',
      'https://exemplu.test/poza.jpg',
    );
    expect(photo.getByText('Fără text')).toBeInTheDocument();
  });

  it('nu afișează e-mailul celor care semnalează', async () => {
    queueReturns([{ ...REVIEW, flagged_by: [{ email: 'secret@exemplu.ro' }] }]);
    mount();
    await card('Recenzie');
    expect(screen.queryByText(/secret@exemplu\.ro/)).not.toBeInTheDocument();
  });

  it('filtrează după stare și după tip', async () => {
    const seen: string[] = [];
    queueReturns([REVIEW, PHOTO, { ...PHOTO, id: 'q3', status: 'resolved' }], (url) =>
      seen.push(url.search),
    );
    const user = userEvent.setup();
    mount();
    await card('Recenzie');
    expect(seen[0]).toBe('?status=open');

    await user.selectOptions(screen.getByLabelText('Tip'), 'photo');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Recenzie' })).toBeNull());
    expect(seen.at(-1)).toBe('?status=open&type=photo');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);

    await user.selectOptions(screen.getByLabelText('Stare'), 'resolved');
    await waitFor(() => expect(seen.at(-1)).toBe('?status=resolved&type=photo'));
    const resolved = await screen.findByText('Rezolvat');
    expect(resolved).toBeInTheDocument();
    // Resolved items offer no decision.
    expect(screen.queryByRole('button', { name: /Aprobă/ })).not.toBeInTheDocument();
  });

  it('arată starea goală și eroarea de încărcare', async () => {
    queueReturns([]);
    const { unmount } = mount();
    expect(
      await screen.findByText('Nu există elemente pentru filtrele alese.'),
    ).toBeInTheDocument();
    unmount();
    server.use(
      http.get(QUEUE, () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'Boom.', details: {} } },
          { status: 500 },
        ),
      ),
    );
    mount();
    expect(
      await screen.findByText('Nu am putut încărca coada de moderare.', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
  });

  it('Aprobă trimite decizia fără confirmare', async () => {
    let body: unknown = null;
    queueReturns([REVIEW]);
    server.use(
      http.post(`${QUEUE.replace('/queue', '')}/items/q1/decision`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'q1', status: 'resolved' });
      }),
    );
    const user = userEvent.setup();
    mount();
    const review = await card('Recenzie');
    await user.type(review.getByLabelText('Notă (opțional)'), 'E în regulă.');
    await user.click(review.getByRole('button', { name: /Aprobă/ }));
    expect(await screen.findByText('Decizia a fost salvată.')).toBeInTheDocument();
    expect(body).toEqual({ action: 'approve', note: 'E în regulă.', ban_user_days: null });
  });

  it('Ascunde fără suspendare trimite ban_user_days 0, fără confirmare', async () => {
    let body: unknown = null;
    queueReturns([REVIEW]);
    server.use(
      http.post(`${API_URL}/api/v1/admin/moderation/items/q1/decision`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'q1' });
      }),
    );
    const user = userEvent.setup();
    mount();
    const review = await card('Recenzie');
    await user.click(review.getByRole('button', { name: /Ascunde/ }));
    await screen.findByText('Decizia a fost salvată.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(body).toEqual({ action: 'hide', note: '', ban_user_days: 0 });
  });

  it('Șterge cere confirmare și nu trimite nimic până la confirmare', async () => {
    const posts = vi.fn();
    let body: unknown = null;
    queueReturns([REVIEW]);
    server.use(
      http.post(`${API_URL}/api/v1/admin/moderation/items/q1/decision`, async ({ request }) => {
        posts();
        body = await request.json();
        return HttpResponse.json({ id: 'q1' });
      }),
    );
    const user = userEvent.setup();
    mount();
    const review = await card('Recenzie');
    await user.click(review.getByRole('button', { name: /Șterge/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirmă decizia' });
    expect(within(dialog).getByText('Elementul va fi șters definitiv.')).toBeInTheDocument();
    expect(posts).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Anulează' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(posts).not.toHaveBeenCalled();

    await user.click(review.getByRole('button', { name: /Șterge/ }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirmă' }),
    );
    await screen.findByText('Decizia a fost salvată.');
    expect(body).toEqual({ action: 'delete', note: '', ban_user_days: 0 });
  });

  it('suspendarea cere confirmare și trimite numărul de zile', async () => {
    let body: unknown = null;
    queueReturns([REVIEW]);
    server.use(
      http.post(`${API_URL}/api/v1/admin/moderation/items/q1/decision`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ id: 'q1' });
      }),
    );
    const user = userEvent.setup();
    mount();
    const review = await card('Recenzie');
    await user.selectOptions(review.getByLabelText('Suspendare autor'), '30');
    await user.click(review.getByRole('button', { name: /Ascunde/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Confirmă decizia' });
    expect(
      within(dialog).getByText('Autorul va fi suspendat pentru 30 de zile.'),
    ).toBeInTheDocument();
    expect(body).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Confirmă' }));
    await screen.findByText('Decizia a fost salvată.');
    expect(body).toEqual({ action: 'hide', note: '', ban_user_days: 30 });
  });

  it('o decizie respinsă arată eroarea, nu succes', async () => {
    queueReturns([REVIEW]);
    server.use(
      http.post(`${API_URL}/api/v1/admin/moderation/items/q1/decision`, () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'Boom.', details: {} } },
          { status: 500 },
        ),
      ),
    );
    const user = userEvent.setup();
    mount();
    const review = await card('Recenzie');
    await user.click(review.getByRole('button', { name: /Aprobă/ }));
    expect(
      await review.findByText('Nu am putut salva decizia. Încearcă din nou.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Decizia a fost salvată.')).not.toBeInTheDocument();
  });

  it('un rol fără acces nu vede coada și nu o încarcă', async () => {
    const requested = vi.fn();
    queueReturns([REVIEW], requested);
    mount(['editor']);
    expect(await screen.findByText('Acces interzis')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Coada de moderare' })).not.toBeInTheDocument();
    expect(requested).not.toHaveBeenCalled();
  });

  it('adminul are acces', async () => {
    queueReturns([]);
    mount(['admin']);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Coada de moderare' }),
    ).toBeInTheDocument();
  });
});
