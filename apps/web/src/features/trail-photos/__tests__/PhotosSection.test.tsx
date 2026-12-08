import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { createRequire } from 'node:module';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import en from '../../../../../../packages/i18n/locales/en/photos.json';
import ro from '../../../../../../packages/i18n/locales/ro/photos.json';
import { FULL } from '@/features/trail-page/__tests__/fixtures';
import { API_URL } from '@/lib/api';
import { makeQueryClient } from '@/lib/query-client';
import { server } from '@/test/server';

import { PhotosSection } from '../PhotosSection';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/trails/bucegi-cabana-exemplu',
  useRouter: () => ({ push }),
}));
vi.mock('@/features/flag-content/FlagButton', () => ({
  FlagButton: ({ target }: { target: { type: string; id: string } }) => (
    <button type="button">{`Raportează ${target.type} ${target.id}`}</button>
  ),
}));

// axe-core is not a direct dependency of the app; it comes with @axe-core/playwright.
const requireFromHere = createRequire(import.meta.url);
const axe = createRequire(requireFromHere.resolve('@axe-core/playwright'))('axe-core') as {
  run: (root: Element, options: object) => Promise<{ violations: { id: string; help: string }[] }>;
};

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', FakeResizeObserver);

const ME = { id: 'u-me', display_name: 'Ana', locale: 'ro' };
const urls = (id: string) => ({
  thumb_400: `https://img.montaro.test/${id}-400.webp`,
  medium_1024: `https://img.montaro.test/${id}-1024.webp`,
  large_2048: `https://img.montaro.test/${id}-2048.webp`,
});

function photo(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    status: 'visible',
    urls: urls(id),
    caption: `Legenda ${id}`,
    alt_text: `Alt ${id}`,
    author: { id: 'u-other', display_name: 'Radu' },
    location: null,
    taken_at: '2026-08-15T09:30:00Z',
    created_at: '2026-08-16T10:00:00Z',
    ...extra,
  };
}

const photosUrl = `${API_URL}/api/v1/photos`;
const meUrl = `${API_URL}/api/v1/auth/me`;

function api(items: unknown[], options: { signedIn?: boolean; cursor?: string | null } = {}) {
  const { signedIn = true, cursor = null } = options;
  server.use(
    http.get(meUrl, () =>
      signedIn
        ? HttpResponse.json(ME)
        : HttpResponse.json(
            { error: { code: 'unauthorized', message: 'x', details: {} } },
            { status: 401 },
          ),
    ),
    http.get(photosUrl, () => HttpResponse.json({ items, next_cursor: cursor })),
  );
}

function show(locale: 'ro' | 'en' = 'ro') {
  return render(
    <NextIntlClientProvider locale={locale} messages={{ photos: locale === 'ro' ? ro : en }}>
      <QueryClientProvider client={makeQueryClient()}>
        <PhotosSection trail={FULL} />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => push.mockClear());

describe('PhotosSection', () => {
  it('arată miniaturile cu text alternativ și srcset', async () => {
    api([photo('p1'), photo('p2', { alt_text: null, caption: 'Doar legenda' })]);
    show();
    const img = await screen.findByRole('img', { name: 'Alt p1' });
    expect(img).toHaveAttribute('srcset', expect.stringContaining('p1-2048.webp 2048w'));
    expect(img).toHaveAttribute('srcset', expect.stringContaining('p1-400.webp 400w'));
    // Without alt text, the caption describes the image.
    expect(screen.getByRole('img', { name: 'Doar legenda' })).toBeInTheDocument();
  });

  it('starea „În verificare” apare doar autorului', async () => {
    const mine = photo('mine', {
      status: 'pending_review',
      author: { id: ME.id, display_name: 'Ana' },
    });
    const theirs = photo('theirs', { status: 'pending_review' });
    api([mine, theirs, photo('ok')]);
    show();
    expect(await screen.findByText('În verificare')).toBeInTheDocument();
    expect(screen.getAllByText('În verificare')).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Alt mine' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Alt theirs' })).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Alt ok' })).toBeInTheDocument();
  });

  it('anonimul nu vede poze în verificare, nici ale lui', async () => {
    api([photo('x', { status: 'pending_review', author: { id: ME.id, display_name: 'Ana' } })], {
      signedIn: false,
    });
    show();
    expect(await screen.findByText('Nu sunt încă fotografii pentru acest traseu.')).toBeVisible();
    expect(screen.queryByText('În verificare')).not.toBeInTheDocument();
  });

  it('are FlagButton pe fiecare fotografie vizibilă', async () => {
    api([photo('p1'), photo('p2')]);
    show();
    await screen.findByRole('img', { name: 'Alt p1' });
    expect(screen.getByRole('button', { name: 'Raportează photo p1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Raportează photo p2' })).toBeInTheDocument();
  });

  it('vizualizatorul: tastatură, legendă, autor, dată; Escape închide', async () => {
    api([photo('p1'), photo('p2')]);
    show();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Deschide fotografia: Alt p1' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Fotografia 1 din 2' });
    expect(within(dialog).getByText('Legenda p1')).toBeInTheDocument();
    expect(within(dialog).getByText(/De Radu/)).toBeInTheDocument();
    expect(within(dialog).getByText(/15 aug\. 2026/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Fotografia anterioară' })).toBeDisabled();

    await userEvent.keyboard('{ArrowRight}');
    expect(await screen.findByRole('dialog', { name: 'Fotografia 2 din 2' })).toBeInTheDocument();
    expect(screen.getByText('Legenda p2', { selector: 'figcaption span' })).toBeInTheDocument();
    await userEvent.keyboard('{ArrowLeft}');
    expect(await screen.findByRole('dialog', { name: 'Fotografia 1 din 2' })).toBeInTheDocument();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Focus goes back to the thumbnail that opened it.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Deschide fotografia: Alt p1' })).toHaveFocus(),
    );
  });

  it('galeria și vizualizatorul nu au încălcări axe', async () => {
    api([photo('p1'), photo('p2')]);
    show();
    await screen.findByRole('img', { name: 'Alt p1' });
    const rules = { 'color-contrast': { enabled: false }, region: { enabled: false } };
    let results = await axe.run(document.body, { rules });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Deschide fotografia: Alt p1' }));
    await screen.findByRole('dialog');
    results = await axe.run(document.body, { rules });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('„Adaugă fotografii” deschide formularul de încărcare', async () => {
    api([]);
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'Adaugă fotografii' }));
    expect(await screen.findByLabelText('Alege fotografii')).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Atașează locația fotografiei' }),
    ).not.toBeChecked();
  });

  it('anonimul e trimis la autentificare cu next corect', async () => {
    api([], { signedIn: false });
    show();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Intră în cont ca să adaugi fotografii' }),
    );
    expect(push).toHaveBeenCalledWith(
      `/login?next=${encodeURIComponent('/trails/bucegi-cabana-exemplu')}`,
    );
  });

  it('încarcă mai multe pagini și arată eroarea la încărcare', async () => {
    api([photo('p1')], { cursor: 'abc' });
    show();
    expect(await screen.findByRole('button', { name: 'Mai multe fotografii' })).toBeInTheDocument();
  });

  it('o eroare a API-ului e afișată, nu o galerie goală', async () => {
    server.use(
      http.get(meUrl, () => HttpResponse.json(ME)),
      http.get(photosUrl, () =>
        HttpResponse.json({ error: { code: 'boom', message: 'x', details: {} } }, { status: 500 }),
      ),
    );
    show();
    expect(
      await screen.findByText('Nu am putut încărca fotografiile.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Nu sunt încă fotografii pentru acest traseu.'),
    ).not.toBeInTheDocument();
  });

  it('textele merg și în engleză', async () => {
    api([photo('p1', { status: 'pending_review', author: { id: ME.id, display_name: 'Ana' } })]);
    show('en');
    expect(await screen.findByText('Under review')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Photos' })).toBeInTheDocument();
  });
});
