import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/collections.json';
import type { TrailDetail } from '@/features/trail-page/api';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { moveItem } from '../api';
import { AddToCollectionButton } from '../AddToCollectionButton';
import { CollectionPage } from '../CollectionPage';
import { CollectionsTab } from '../CollectionsTab';

const router = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('@/features/planner-save/pending', () => ({ navigate: router.push }));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const BASE = `${API_URL}/api/v1/collections`;

function view(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ collections: ro }}>
      <QueryClientProvider client={makeQueryClient()}>{ui}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function summary(id: string, name: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name,
    description: null,
    visibility: 'private',
    item_count: 0,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
    ...overrides,
  };
}

function trailSummary(id: string, name: string) {
  return {
    id,
    slug: id,
    name,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: 9800,
    ascent_m: 640,
    duration_s: null,
    effort: null,
    start: null,
    areas: [],
    status: 'active',
  };
}

function planSummary(id: string, name: string) {
  return {
    id,
    name,
    description: null,
    profile: 'hiking',
    stats: {
      length_m: 4200,
      ascent_m: null,
      descent_m: null,
      duration_s: null,
      min_ele_m: null,
      max_ele_m: null,
    },
    visibility: 'private',
    share_url: null,
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-02T10:00:00Z',
  };
}

const DETAIL = {
  ...summary('c1', 'Lacuri glaciare', { description: 'Retezat', visibility: 'link' }),
  owner: { id: 'u1', display_name: 'Ana Pop' },
  items: [
    { type: 'trail', id: 't1', position: 0, trail: trailSummary('t1', 'Bucura'), plan: null },
    { type: 'plan', id: 'p1', position: 1, trail: null, plan: planSummary('p1', 'Planul meu') },
    { type: 'trail', id: 't2', position: 2, trail: trailSummary('t2', 'Zănoaga'), plan: null },
  ],
};

const unauthorized = () =>
  HttpResponse.json(
    { error: { code: 'unauthorized', message: 'No.', details: {} } },
    { status: 401 },
  );

describe('moveItem', () => {
  const items = [
    { type: 'trail' as const, id: 'a' },
    { type: 'plan' as const, id: 'b' },
    { type: 'trail' as const, id: 'c' },
  ];
  it('mută un element și ignoră mutările în afara listei', () => {
    expect(moveItem(items, 1, 0).map((i) => i.id)).toEqual(['b', 'a', 'c']);
    expect(moveItem(items, 1, 2).map((i) => i.id)).toEqual(['a', 'c', 'b']);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(moveItem(items, 2, 3)).toBe(items);
  });
});

describe('CollectionsTab', () => {
  it('arată colecțiile și creează una nouă', async () => {
    let items = [summary('c1', 'Lacuri glaciare', { item_count: 2 })];
    const bodies: unknown[] = [];
    server.use(
      http.get(BASE, () => HttpResponse.json({ items, next_cursor: null })),
      http.post(BASE, async ({ request }) => {
        const body = (await request.json()) as { name: string };
        bodies.push(body);
        items = [summary('c2', body.name), ...items];
        return HttpResponse.json(items[0], { status: 201 });
      }),
    );
    const user = userEvent.setup();
    view(<CollectionsTab />);
    const list = await screen.findByRole('list', { name: 'Colecțiile tale' });
    expect(within(list).getByRole('link', { name: 'Lacuri glaciare' })).toHaveAttribute(
      'href',
      '/collections/c1',
    );
    expect(list).toHaveTextContent('2 elemente');

    await user.click(screen.getByRole('button', { name: 'Colecție nouă' }));
    const dialog = screen.getByRole('dialog', { name: 'Colecție nouă' });
    await user.type(within(dialog).getByLabelText('Nume'), 'Ture de iarnă');
    await user.click(within(dialog).getByRole('radio', { name: 'Publică' }));
    await user.click(within(dialog).getByRole('button', { name: 'Creează' }));
    await waitFor(() => expect(bodies).toEqual([{ name: 'Ture de iarnă', visibility: 'public' }]));
    expect(await screen.findByRole('link', { name: 'Ture de iarnă' })).toBeInTheDocument();
  });

  it('starea goală și limita de colecții', async () => {
    server.use(
      http.get(BASE, () => HttpResponse.json({ items: [], next_cursor: null })),
      http.post(BASE, () =>
        HttpResponse.json(
          { error: { code: 'collection_limit_reached', message: 'Limit.', details: {} } },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    view(<CollectionsTab />);
    expect(await screen.findByText('Nu ai încă nicio colecție.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Colecție nouă' }));
    await user.type(screen.getByLabelText('Nume'), 'A');
    await user.click(screen.getByRole('button', { name: 'Creează' }));
    expect(await screen.findByText(/limita de 100 de colecții/)).toBeInTheDocument();
  });

  it('refuză un nume gol fără cerere', async () => {
    let posted = false;
    server.use(
      http.get(BASE, () => HttpResponse.json({ items: [], next_cursor: null })),
      http.post(BASE, () => {
        posted = true;
        return HttpResponse.json(summary('x', 'x'), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    view(<CollectionsTab />);
    await user.click(await screen.findByRole('button', { name: 'Colecție nouă' }));
    await user.click(screen.getByRole('button', { name: 'Creează' }));
    expect(await screen.findByText(/între 1 și 80 de caractere/)).toBeInTheDocument();
    expect(posted).toBe(false);
  });
});

describe('CollectionPage', () => {
  it('proprietarul reordonează cu butoanele „Sus” și „Jos” și elimină', async () => {
    const puts: unknown[] = [];
    server.use(
      http.get(BASE, () => HttpResponse.json({ items: [summary('c1', 'x')], next_cursor: null })),
      http.get(`${BASE}/c1`, () => HttpResponse.json(DETAIL)),
      http.put(`${BASE}/c1/items`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json(summary('c1', 'x'));
      }),
    );
    const user = userEvent.setup();
    view(<CollectionPage id="c1" />);
    expect(await screen.findByRole('heading', { name: 'Lacuri glaciare' })).toBeInTheDocument();
    expect(screen.getByText(/de Ana Pop/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mută mai sus: Bucura' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mută mai jos: Zănoaga' })).toBeDisabled();

    await user.click(await screen.findByRole('button', { name: 'Mută mai sus: Planul meu' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      items: [
        { type: 'plan', id: 'p1' },
        { type: 'trail', id: 't1' },
        { type: 'trail', id: 't2' },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Elimină din colecție: Bucura' }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toEqual({
      items: [
        { type: 'plan', id: 'p1' },
        { type: 'trail', id: 't2' },
      ],
    });
  });

  it('un cititor care nu e proprietar nu vede butoanele de modificare', async () => {
    server.use(
      http.get(BASE, () => unauthorized()),
      http.get(`${BASE}/c1`, () => HttpResponse.json(DETAIL)),
    );
    view(<CollectionPage id="c1" />);
    expect(await screen.findByRole('link', { name: 'Bucura' })).toHaveAttribute(
      'href',
      '/trails/t1',
    );
    expect(screen.getByRole('link', { name: 'Planul meu' })).toHaveAttribute(
      'href',
      '/plan?plan=p1',
    );
    expect(screen.queryByRole('button', { name: /Mută mai sus/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copiază linkul' })).toBeInTheDocument();
  });

  it('o colecție privată a altcuiva (404) arată mesajul de acces', async () => {
    server.use(
      http.get(BASE, () => unauthorized()),
      http.get(`${BASE}/x`, () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'No.', details: {} } },
          { status: 404 },
        ),
      ),
    );
    view(<CollectionPage id="x" />);
    expect(await screen.findByText('Colecția nu există sau nu ai acces la ea')).toBeInTheDocument();
  });

  it('o colecție privată nu are „Copiază linkul”', async () => {
    server.use(
      http.get(BASE, () => unauthorized()),
      http.get(`${BASE}/c1`, () => HttpResponse.json({ ...DETAIL, visibility: 'private' })),
    );
    view(<CollectionPage id="c1" />);
    await screen.findByRole('heading', { name: 'Lacuri glaciare' });
    expect(screen.queryByRole('button', { name: 'Copiază linkul' })).not.toBeInTheDocument();
  });
});

describe('AddToCollectionButton', () => {
  const trail = { id: 't9', name: 'Bucegi' } as unknown as TrailDetail;

  it('nu cere nimic până nu se deschide dialogul', () => {
    let called = false;
    server.use(
      http.get(BASE, () => {
        called = true;
        return HttpResponse.json({ items: [], next_cursor: null });
      }),
    );
    view(<AddToCollectionButton trail={trail} />);
    expect(screen.getByRole('button', { name: 'Adaugă în colecție' })).toBeInTheDocument();
    expect(called).toBe(false);
  });

  it('bifează o colecție existentă și trimite lista cu traseul adăugat', async () => {
    const puts: unknown[] = [];
    const asked: string[] = [];
    server.use(
      http.get(BASE, ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({
          items: [
            summary('c1', 'Lacuri glaciare', { contains: false }),
            summary('c2', 'Deja aici', { contains: true }),
          ],
          next_cursor: null,
        });
      }),
      http.get(`${BASE}/c1`, () => HttpResponse.json(DETAIL)),
      http.put(`${BASE}/c1/items`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json(summary('c1', 'Lacuri glaciare'));
      }),
    );
    const user = userEvent.setup();
    view(<AddToCollectionButton trail={trail} />);
    await user.click(screen.getByRole('button', { name: 'Adaugă în colecție' }));
    const dialog = await screen.findByRole('dialog', { name: 'Adaugă în colecție' });
    expect(await within(dialog).findByRole('checkbox', { name: 'Deja aici' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Lacuri glaciare' })).not.toBeChecked();
    expect(asked[0]).toContain('contains_type=trail');
    expect(asked[0]).toContain('contains_id=t9');

    await user.click(within(dialog).getByRole('checkbox', { name: 'Lacuri glaciare' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      items: [
        { type: 'trail', id: 't1' },
        { type: 'plan', id: 'p1' },
        { type: 'trail', id: 't2' },
        { type: 'trail', id: 't9' },
      ],
    });
  });

  it('„Colecție nouă” creează colecția și pune traseul în ea', async () => {
    const created: unknown[] = [];
    const puts: unknown[] = [];
    server.use(
      http.get(BASE, () => HttpResponse.json({ items: [], next_cursor: null })),
      http.post(BASE, async ({ request }) => {
        created.push(await request.json());
        return HttpResponse.json(summary('n1', 'Nouă'), { status: 201 });
      }),
      http.put(`${BASE}/n1/items`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json(summary('n1', 'Nouă', { item_count: 1 }));
      }),
    );
    const user = userEvent.setup();
    view(<AddToCollectionButton trail={trail} />);
    await user.click(screen.getByRole('button', { name: 'Adaugă în colecție' }));
    await user.click(await screen.findByRole('button', { name: 'Colecție nouă' }));
    await user.type(screen.getByLabelText('Nume'), 'Nouă');
    await user.click(screen.getByRole('button', { name: 'Creează' }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(created).toEqual([{ name: 'Nouă', visibility: 'private' }]);
    expect(puts[0]).toEqual({ items: [{ type: 'trail', id: 't9' }] });
  });

  it('anonimul e trimis la autentificare', async () => {
    router.push.mockReset();
    server.use(http.get(BASE, () => unauthorized()));
    const user = userEvent.setup();
    view(<AddToCollectionButton trail={trail} />);
    await user.click(screen.getByRole('button', { name: 'Adaugă în colecție' }));
    await user.click(await screen.findByRole('button', { name: 'Intră în cont' }));
    expect(router.push).toHaveBeenCalledWith('/login?next=%2F');
  });
});
