import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { loadMessages } from '@/i18n/messages';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { ReportsSection } from '../ReportsSection';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/trasee/test',
}));

const URL_REPORTS = `${API_URL}/api/v1/trails/${FULL.slug}/reports`;
const URL_PHOTOS = `${API_URL}/api/v1/photos`;
const URL_ME = `${API_URL}/api/v1/auth/me`;

function report(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    author: { id: `u-${id}`, display_name: `Autor ${id}` },
    hiked_on: '2026-12-05',
    conditions: ['snow'],
    text: `Text ${id}`,
    photos_count: 0,
    freshness: 'recent',
    created_at: '2026-12-06T08:00:00Z',
    ...overrides,
  };
}

function page(items: unknown[], next: string | null = null) {
  return HttpResponse.json({ items, next_cursor: next });
}

function signedOut() {
  server.use(
    http.get(URL_ME, () =>
      HttpResponse.json(
        { error: { code: 'unauthorized', message: 'x', details: {} } },
        { status: 401 },
      ),
    ),
  );
}

function renderSection(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale)}
      timeZone="Europe/Bucharest"
    >
      <QueryClientProvider client={makeQueryClient()}>
        <ReportsSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('ReportsSection', () => {
  it('arată insigna de prospețime ca text pentru fiecare raport', async () => {
    signedOut();
    server.use(
      http.get(URL_REPORTS, () =>
        page([
          report('r-1', { freshness: 'recent', hiked_on: '2026-12-05' }),
          report('r-2', { freshness: 'older', hiked_on: '2026-11-20' }),
        ]),
      ),
    );
    renderSection();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Rapoarte de condiții' }),
    ).toBeInTheDocument();
    const items = within(
      await screen.findByRole('list', { name: 'Rapoarte de condiții' }),
    ).getAllByRole('listitem', { hidden: false });
    const articles = screen.getAllByRole('article');
    expect(articles).toHaveLength(2);
    expect(within(articles[0] as HTMLElement).getByText('Recent (până la 7 zile)')).toBeVisible();
    expect(within(articles[0] as HTMLElement).getByText('5 decembrie 2026')).toBeVisible();
    expect(within(articles[1] as HTMLElement).getByText('Mai vechi (8–30 de zile)')).toBeVisible();
    expect(items.length).toBeGreaterThan(0);
  });

  it('arată condițiile cu icon și text, textul și autorul', async () => {
    signedOut();
    server.use(
      http.get(URL_REPORTS, () =>
        page([
          report('r-1', { conditions: ['snow', 'damaged_marking'], text: 'Troian pe creastă.' }),
        ]),
      ),
    );
    renderSection();
    const article = await screen.findByRole('article');
    const list = within(article).getByRole('list', { name: 'Condiții raportate' });
    expect(within(list).getByText('Zăpadă')).toBeVisible();
    expect(within(list).getByText('Marcaj deteriorat')).toBeVisible();
    expect(list.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
    expect(within(article).getByText('Troian pe creastă.')).toBeVisible();
    expect(within(article).getByText('De Autor r-1')).toBeVisible();
    expect(
      within(article).getByRole('button', { name: 'Semnalează acest conținut' }),
    ).toBeInTheDocument();
  });

  it('restrânge rapoartele de peste 30 de zile sub „Rapoarte mai vechi”', async () => {
    signedOut();
    server.use(
      http.get(URL_REPORTS, () =>
        page([
          report('r-new', { freshness: 'recent' }),
          report('r-old', { freshness: 'old', hiked_on: '2026-09-01', text: 'Din toamnă.' }),
        ]),
      ),
    );
    renderSection();
    await screen.findByText('Text r-new');
    const summary = screen.getByText('Rapoarte mai vechi (1)');
    const details = summary.closest('details') as HTMLDetailsElement;
    expect(details).not.toHaveAttribute('open');
    expect(within(details).getByText('Vechi (peste 30 de zile)')).toBeInTheDocument();
    expect(
      within(details).getByText('Raport vechi: nu descrie starea de acum.'),
    ).toBeInTheDocument();
    // The old report is not in the main list.
    const main = screen.getByRole('list', { name: 'Rapoarte de condiții' });
    expect(within(main).queryByText('Din toamnă.')).not.toBeInTheDocument();
    await userEvent.click(summary);
    expect(details).toHaveAttribute('open');
  });

  it('când există doar rapoarte vechi, spune că starea actuală e necunoscută', async () => {
    signedOut();
    server.use(
      http.get(URL_REPORTS, () =>
        page([report('r-old', { freshness: 'old', hiked_on: '2026-09-01' })]),
      ),
    );
    renderSection();
    expect(
      await screen.findByText(
        'Niciun raport din ultimele 30 de zile. Condițiile actuale sunt necunoscute.',
      ),
    ).toBeVisible();
    expect(screen.getByText('Rapoarte mai vechi (1)')).toBeVisible();
  });

  it('fără rapoarte: „necunoscut”, nu o stare inventată', async () => {
    signedOut();
    server.use(http.get(URL_REPORTS, () => page([])));
    renderSection();
    expect(
      await screen.findByText('Niciun raport încă. Condițiile actuale sunt necunoscute.'),
    ).toBeVisible();
  });

  it('încarcă fotografiile doar la cerere, cu ținta raportului', async () => {
    signedOut();
    const asked: string[] = [];
    server.use(
      http.get(URL_REPORTS, () => page([report('r-1', { photos_count: 2 })])),
      http.get(URL_PHOTOS, ({ request }) => {
        asked.push(new URL(request.url).search);
        return page([
          {
            id: 'p-1',
            status: 'visible',
            urls: { thumb_400: '/t.jpg', medium_1024: '/m.jpg', large_2048: '/l.jpg' },
            caption: null,
            alt_text: 'Zăpadă pe creastă',
            author: { id: 'u-r-1', display_name: 'Autor' },
            location: null,
            taken_at: null,
            created_at: '2026-12-06T08:00:00Z',
          },
        ]);
      }),
    );
    renderSection();
    const button = await screen.findByRole('button', { name: 'Arată fotografiile (2)' });
    expect(asked).toHaveLength(0);
    await userEvent.click(button);
    expect(await screen.findByAltText('Zăpadă pe creastă')).toBeVisible();
    expect(asked).toEqual(['?target_type=report&target_id=r-1']);
  });

  it('pagina următoare se cere cu cursorul primit', async () => {
    signedOut();
    const cursors: (string | null)[] = [];
    server.use(
      http.get(URL_REPORTS, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        cursors.push(cursor);
        return cursor ? page([report('r-2')]) : page([report('r-1')], 'c-2');
      }),
    );
    renderSection();
    await userEvent.click(await screen.findByRole('button', { name: 'Mai multe rapoarte' }));
    expect(await screen.findByText('Text r-2')).toBeVisible();
    expect(cursors).toEqual([null, 'c-2']);
  });

  it('o eroare de încărcare se arată, cu reîncercare', async () => {
    signedOut();
    let calls = 0;
    server.use(
      http.get(URL_REPORTS, () => {
        calls += 1;
        return calls <= 2
          ? HttpResponse.json(
              { error: { code: 'internal', message: 'x', details: {} } },
              { status: 500 },
            )
          : page([report('r-1')]);
      }),
    );
    renderSection();
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(
      'Rapoartele nu au putut fi încărcate.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Reîncearcă' }));
    await waitFor(() => expect(screen.getByText('Text r-1')).toBeVisible());
  });

  it('textele apar și în engleză', async () => {
    signedOut();
    server.use(
      http.get(URL_REPORTS, () =>
        page([report('r-1', { conditions: ['rockfall'], freshness: 'older' })]),
      ),
    );
    renderSection('en');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Condition reports' }),
    ).toBeVisible();
    expect(await screen.findByText('Older (8–30 days)')).toBeVisible();
    expect(screen.getByText('Rockfall')).toBeVisible();
    expect(screen.getByText('December 5, 2026')).toBeVisible();
  });
});
