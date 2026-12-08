import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import ro from '../../../../../../packages/i18n/locales/ro/saved.json';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { SavedPage } from '../SavedPage';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1/me/saved-trails${path}`;

function trail(id: string, name: string, status = 'active') {
  return {
    id,
    slug: id,
    name,
    activity: 'hiking',
    marking: { shape: 'stripe', color: 'red', raw: null },
    length_m: 9800,
    ascent_m: null,
    duration_s: null,
    effort: null,
    start: null,
    areas: [],
    status,
  };
}

const A = { trail: trail('a', 'Bușteni – Omu'), saved_at: '2026-07-01T10:00:00Z' };
const B = { trail: trail('b', 'Cărare veche', 'retired'), saved_at: '2026-06-01T10:00:00Z' };

function show() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ saved: ro }}>
      <QueryClientProvider client={makeQueryClient()}>
        <SavedPage />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function serve(pages: Record<string, { items: unknown[]; next_cursor: string | null }>) {
  server.use(
    http.get(api('/ids'), () => HttpResponse.json({ ids: ['a', 'b'] })),
    http.get(api(''), ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor') ?? '';
      return HttpResponse.json(pages[cursor]);
    }),
  );
}

describe('SavedPage', () => {
  it('anonimul vede mesajul și butonul de autentificare, nu filele', async () => {
    server.use(
      http.get(api('/ids'), () =>
        HttpResponse.json(
          { error: { code: 'unauthorized', message: 'x', details: {} } },
          { status: 401 },
        ),
      ),
    );
    show();
    expect(await screen.findByText('Intră în cont ca să salvezi trasee.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Intră în cont' })).toHaveAttribute(
      'href',
      '/login?next=/saved',
    );
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('arată lista, insigna „retras” și cele 4 file', async () => {
    serve({ '': { items: [A, B], next_cursor: null } });
    show();
    const list = await screen.findByRole('list', { name: 'Trasee salvate' });
    const [first, second] = within(list).getAllByRole('article');
    expect(within(list).getAllByRole('article')).toHaveLength(2);
    expect(within(first as HTMLElement).queryByText('retras')).not.toBeInTheDocument();
    expect(within(second as HTMLElement).getByText('retras')).toBeInTheDocument();
    // Missing values are "unknown", never 0.
    expect(within(first as HTMLElement).getByText('necunoscut')).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Trasee',
      'Planuri',
      'Colecții',
      'Ture',
    ]);
  });

  it('cele 3 sloturi sunt randate în filele lor', async () => {
    serve({ '': { items: [A], next_cursor: null } });
    const { container } = show();
    await screen.findByRole('list', { name: 'Trasee salvate' });
    for (const [tab, slot] of [
      ['Planuri', 'plans-tab'],
      ['Colecții', 'collections-tab'],
      ['Ture', 'trips-tab'],
    ] as const) {
      await userEvent.click(screen.getByRole('tab', { name: tab }));
      expect(container.querySelector(`[data-slot="${slot}"]`)).not.toBeNull();
    }
  });

  it('starea goală trimite spre Explorează', async () => {
    serve({ '': { items: [], next_cursor: null } });
    show();
    expect(await screen.findByText('Nu ai salvat încă niciun traseu.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Explorează trasee' })).toHaveAttribute('href', '/');
  });

  it('paginează cu cursor', async () => {
    serve({
      '': { items: [A], next_cursor: 'c2' },
      c2: { items: [B], next_cursor: null },
    });
    show();
    await screen.findByText('Bușteni – Omu');
    await userEvent.click(screen.getByRole('button', { name: 'Arată mai multe' }));
    expect(await screen.findByText('Cărare veche')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Arată mai multe' })).not.toBeInTheDocument();
  });

  it('elimină un traseu doar după confirmare', async () => {
    serve({ '': { items: [A], next_cursor: null } });
    const deleted = vi.fn();
    server.use(http.delete(api('/a'), () => (deleted(), new HttpResponse(null, { status: 204 }))));
    show();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Elimină din salvate: Bușteni – Omu' }),
    );
    expect(deleted).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    // Cancel leaves the trail where it was.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Anulează' }));
    expect(deleted).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /Elimină din salvate/ }));
    serve({ '': { items: [], next_cursor: null } });
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimină' }),
    );
    expect(await screen.findByText('Nu ai salvat încă niciun traseu.')).toBeInTheDocument();
    expect(deleted).toHaveBeenCalledTimes(1);
  });

  it('arată eroarea când eliminarea eșuează', async () => {
    serve({ '': { items: [A], next_cursor: null } });
    server.use(
      http.delete(api('/a'), () =>
        HttpResponse.json(
          { error: { code: 'internal_error', message: 'x', details: {} } },
          { status: 500 },
        ),
      ),
    );
    show();
    await userEvent.click(await screen.findByRole('button', { name: /Elimină din salvate/ }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Elimină' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(ro.trails.removeFailed);
    expect(screen.getByText('Bușteni – Omu')).toBeInTheDocument();
  });
});
