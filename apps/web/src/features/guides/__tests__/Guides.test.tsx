import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import type { ComponentProps, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import en from '../../../../../../packages/i18n/locales/en/guides.json';
import ro from '../../../../../../packages/i18n/locales/ro/guides.json';
import { GuideProfilePage } from '../GuideProfile';
import { GuidesList } from '../GuidesList';

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...props }: ComponentProps<'a'> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const api = (path: string) => `${API_URL}/api/v1${path}`;
const BUCEGI = { id: 'a-bucegi', name: 'Bucegi' };
const FAGARAS = { id: 'a-fagaras', name: 'Făgăraș' };
const DISCLAIMER =
  'Montaro a verificat identitatea și atestatul declarat. Nu evaluăm serviciile ghizilor.';

function guide(id: string, name: string, areas = [BUCEGI], languages = ['ro', 'en']) {
  return { user_id: id, display_name: name, languages, areas };
}

function profile(overrides: Record<string, unknown> = {}) {
  return {
    ...guide('g-1', 'Mihai Ghidul'),
    bio: 'Ghid în Bucegi din 2012.',
    certifications_text: 'Ghid montan atestat, nr. 123/2012',
    contact_url: 'https://ghid.exemplu.ro/contact',
    public: true,
    updated_at: '2026-12-01T10:00:00Z',
    ...overrides,
  };
}

function renderWith(node: ReactNode, locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ guides: locale === 'ro' ? ro : en }}
      timeZone="Europe/Bucharest"
    >
      <QueryClientProvider client={makeQueryClient()}>{node}</QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

describe('GuidesList', () => {
  it('shows the public guides, the fixed text and links to the profiles', async () => {
    server.use(
      http.get(api('/guides'), () =>
        HttpResponse.json({
          items: [guide('g-1', 'Ana Ghid'), guide('g-2', 'Mihai Ghid', [FAGARAS], ['ro', 'de'])],
          next_cursor: null,
        }),
      ),
    );
    renderWith(<GuidesList />);
    const list = await screen.findByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Ana Ghid' })).toHaveAttribute('href', '/guides/g-1');
    expect(screen.getByText('Limbi: română, germană')).toBeInTheDocument();
    expect(screen.getByText('2 ghizi')).toBeInTheDocument();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
  });

  it('filters by area through the API and offers the areas the guides work in', async () => {
    const asked: (string | null)[] = [];
    server.use(
      http.get(api('/guides'), ({ request }) => {
        const area = new URL(request.url).searchParams.get('area_id');
        asked.push(area);
        const items =
          area === FAGARAS.id
            ? [guide('g-2', 'Mihai Ghid', [FAGARAS])]
            : [guide('g-1', 'Ana Ghid'), guide('g-2', 'Mihai Ghid', [FAGARAS])];
        return HttpResponse.json({ items, next_cursor: null });
      }),
    );
    const user = userEvent.setup();
    renderWith(<GuidesList />);
    await screen.findByRole('link', { name: 'Ana Ghid' });
    const select = screen.getByLabelText('Zona');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Toate zonele', 'Bucegi', 'Făgăraș']);

    await user.selectOptions(select, FAGARAS.id);
    expect(await screen.findByText('Un ghid')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ana Ghid' })).not.toBeInTheDocument();
    expect(asked).toEqual([null, FAGARAS.id]);

    await user.selectOptions(select, '');
    expect(await screen.findByRole('link', { name: 'Ana Ghid' })).toBeInTheDocument();
  });

  it('reads every page of the list', async () => {
    server.use(
      http.get(api('/guides'), ({ request }) => {
        const cursor = new URL(request.url).searchParams.get('cursor');
        return HttpResponse.json(
          cursor
            ? { items: [guide('g-2', 'Mihai Ghid')], next_cursor: null }
            : { items: [guide('g-1', 'Ana Ghid')], next_cursor: 'c1' },
        );
      }),
    );
    renderWith(<GuidesList />);
    expect(await screen.findByRole('link', { name: 'Mihai Ghid' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ana Ghid' })).toBeInTheDocument();
  });

  it('says when there are no guides', async () => {
    server.use(http.get(api('/guides'), () => HttpResponse.json({ items: [], next_cursor: null })));
    renderWith(<GuidesList />);
    expect(await screen.findByText('Încă nu există ghizi cu profil public.')).toBeInTheDocument();
  });

  it('shows an error instead of an empty list when the API fails', async () => {
    server.use(
      http.get(api('/guides'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderWith(<GuidesList />);
    expect(
      await screen.findByText('Lista ghizilor nu s-a putut încărca.', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Încă nu există ghizi cu profil public.')).not.toBeInTheDocument();
  });

  it('is translated in English, with the fixed text', async () => {
    server.use(
      http.get(api('/guides'), () =>
        HttpResponse.json({ items: [guide('g-1', 'Ana Ghid')], next_cursor: null }),
      ),
    );
    renderWith(<GuidesList />, 'en');
    await screen.findByRole('link', { name: 'Ana Ghid' });
    expect(screen.getByRole('heading', { level: 1, name: 'Mountain guides' })).toBeVisible();
    expect(
      screen.getByText(
        "Montaro has verified the identity and the declared certification. We do not rate guides' services.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Languages: Romanian, English')).toBeInTheDocument();
  });
});

describe('GuideProfilePage', () => {
  it('shows the profile, the fixed text and the external contact link', async () => {
    server.use(http.get(api('/guides/g-1'), () => HttpResponse.json(profile())));
    renderWith(<GuideProfilePage id="g-1" />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Mihai Ghidul' })).toBeVisible();
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByText('Ghid montan atestat, nr. 123/2012')).toBeInTheDocument();
    expect(screen.getByText('Bucegi')).toBeInTheDocument();
    expect(screen.getByText('română, engleză')).toBeInTheDocument();
    const contact = screen.getByRole('link', { name: /Site-ul ghidului/ });
    expect(contact).toHaveAttribute('href', 'https://ghid.exemplu.ro/contact');
    expect(contact.getAttribute('rel')).toContain('noopener');
  });

  it('shows "necunoscut" for missing data', async () => {
    server.use(
      http.get(api('/guides/g-1'), () =>
        HttpResponse.json(profile({ bio: null, contact_url: null, areas: [] })),
      ),
    );
    renderWith(<GuideProfilePage id="g-1" />);
    await screen.findByRole('heading', { level: 1, name: 'Mihai Ghidul' });
    expect(screen.getAllByText('necunoscut')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /Site-ul ghidului/ })).not.toBeInTheDocument();
  });

  it('says the profile is missing on 404', async () => {
    server.use(
      http.get(api('/guides/g-9'), () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'x' } }, { status: 404 }),
      ),
    );
    renderWith(<GuideProfilePage id="g-9" />);
    expect(
      await screen.findByText('Acest profil nu există sau nu mai este public.'),
    ).toBeInTheDocument();
  });

  it('shows an error and a retry button when the API fails', async () => {
    server.use(
      http.get(api('/guides/g-1'), () =>
        HttpResponse.json({ error: { code: 'internal', message: 'x' } }, { status: 500 }),
      ),
    );
    renderWith(<GuideProfilePage id="g-1" />);
    expect(
      await screen.findByText('Profilul ghidului nu s-a putut încărca.', {}, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
  });
});
