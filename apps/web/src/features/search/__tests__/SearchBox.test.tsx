import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import common from '../../../../../../packages/i18n/locales/ro/common.json';
import search from '../../../../../../packages/i18n/locales/ro/search.json';
import { API_URL } from '@/lib/api';
import { server } from '@/test/server';

import { RECENT_KEY } from '../recent';
import { SearchBox } from '../SearchBox';

const push = vi.fn();
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/',
}));

const TRAIL = {
  type: 'trail',
  id: 't-1',
  slug: 'busteni-omu',
  name: 'Bușteni – Vârful Omu',
  marking: { shape: 'stripe', color: 'red' },
  length_m: 9800,
  center: [25.45, 45.4],
  score: 0.9,
};
const PEAK = {
  type: 'poi',
  id: 'p-1',
  name: 'Vârful Omu',
  category: 'peak',
  subtitle: 'Prahova',
  center: [25.456, 45.445],
  score: 0.8,
};
const AREA = {
  type: 'area',
  id: 'a-1',
  name: 'Munții Bucegi',
  category: 'massif',
  center: [25.4, 45.4],
  score: 0.5,
};

function mount() {
  return render(
    <NextIntlClientProvider locale="ro" messages={{ common, search }}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <SearchBox />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function respond(items: unknown[] = [TRAIL, PEAK, AREA]) {
  const urls: URL[] = [];
  server.use(
    http.get(`${API_URL}/api/v1/search`, ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json({ items });
    }),
  );
  return urls;
}

const input = () => screen.getByRole('combobox', { name: 'Caută trasee, locuri și zone' });

beforeEach(() => {
  push.mockClear();
  window.localStorage.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function user() {
  return userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms), delay: null });
}

describe('SearchBox', () => {
  it('trimite o singură cerere după 250 ms de pauză', async () => {
    const urls = respond();
    mount();
    await user().type(input(), 'varf');
    expect(urls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(249);
    expect(urls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2);
    await waitFor(() => expect(urls).toHaveLength(1));
    expect(urls[0]?.searchParams.get('q')).toBe('varf');
    expect(urls[0]?.searchParams.get('types')).toBe('trail,poi,area');
    expect(urls[0]?.searchParams.get('limit')).toBe('10');
  });

  it('nu cere nimic sub 2 caractere', async () => {
    const urls = respond();
    mount();
    await user().type(input(), 'v');
    await vi.advanceTimersByTimeAsync(600);
    expect(urls).toHaveLength(0);
  });

  it('grupează rezultatele și arată marcajul ca text, lungimea, categoria și județul', async () => {
    respond();
    mount();
    await user().type(input(), 'omu');
    const list = await screen.findByRole('listbox', { name: 'Rezultate de căutare' });
    await within(list).findByText('Bușteni – Vârful Omu');
    expect(
      within(list)
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-labelledby')),
    ).toHaveLength(3);
    expect(within(list).getByText('Trasee')).toBeInTheDocument();
    expect(within(list).getByText('Locuri')).toBeInTheDocument();
    expect(within(list).getByText('Zone')).toBeInTheDocument();
    expect(within(list).getByText('bandă roșie')).toBeInTheDocument();
    expect(within(list).getByText('9,8 km')).toBeInTheDocument();
    expect(within(list).getByText('Vârf · Prahova')).toBeInTheDocument();
    expect(within(list).getByText('Masiv')).toBeInTheDocument();
    expect(within(list).getAllByRole('option')).toHaveLength(3);
  });

  it('anunță numărul de rezultate în regiunea aria-live', async () => {
    respond();
    mount();
    await user().type(input(), 'omu');
    await screen.findByRole('listbox');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('3 rezultate'));
  });

  it('↑/↓ navighează, Enter deschide rezultatul ales', async () => {
    respond();
    const u = user();
    mount();
    await u.type(input(), 'omu');
    await screen.findByText('Vârful Omu');
    await u.keyboard('{ArrowDown}{ArrowDown}');
    const options = screen.getAllByRole('option');
    expect(options[1]).toHaveAttribute('aria-selected', 'true');
    expect(input()).toHaveAttribute('aria-activedescendant', options[1]?.id);
    await u.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/places/p-1');
  });

  it('Enter pe un traseu duce la pagina lui, iar pe o zonă la hartă cu area_id', async () => {
    respond();
    const u = user();
    mount();
    await u.type(input(), 'omu');
    await screen.findByText('Munții Bucegi');
    await u.keyboard('{ArrowDown}{Enter}');
    expect(push).toHaveBeenLastCalledWith('/trails/busteni-omu');

    await u.keyboard('{ArrowDown}'); // reopens the list
    await u.click(screen.getByText('Munții Bucegi'));
    expect(push).toHaveBeenLastCalledWith('/?area_id=a-1');
  });

  it('Enter fără selecție deschide pagina de căutare', async () => {
    respond();
    const u = user();
    mount();
    await u.type(input(), 'omu mare');
    await u.keyboard('{Enter}');
    expect(push).toHaveBeenCalledWith('/search?q=omu%20mare');
  });

  it('Escape închide lista', async () => {
    respond();
    const u = user();
    mount();
    await u.type(input(), 'omu');
    await screen.findByRole('listbox');
    expect(input()).toHaveAttribute('aria-expanded', 'true');
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input()).toHaveAttribute('aria-expanded', 'false');
  });

  it('fără rezultate: „Nu am găsit nimic pentru …”', async () => {
    respond([]);
    mount();
    await user().type(input(), 'zzzz');
    expect(await screen.findByText('Nu am găsit nimic pentru «zzzz»')).toBeInTheDocument();
  });

  it('eroare de rețea: mesaj și buton de reîncercare', async () => {
    server.use(http.get(`${API_URL}/api/v1/search`, () => HttpResponse.error()));
    mount();
    await user().type(input(), 'omu');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Căutarea nu a reușit. Reîncearcă.');
    expect(within(alert).getByRole('button', { name: 'Reîncearcă' })).toBeInTheDocument();
  });

  it('fără internet: doar căutările recente și mesajul', async () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['bucegi']));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const urls = respond();
    const u = user();
    mount();
    await u.click(input());
    expect(await screen.findByRole('option', { name: 'bucegi' })).toBeInTheDocument();
    await u.type(input(), 'omu');
    await vi.advanceTimersByTimeAsync(600);
    expect((await screen.findAllByText('Căutarea are nevoie de internet')).length).toBeGreaterThan(
      0,
    );
    expect(urls).toHaveLength(0);
  });

  it('afișează căutările recente când câmpul e gol și le salvează la alegere', async () => {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(['piatra craiului', 'bucegi']));
    respond();
    const u = user();
    mount();
    await u.click(input());
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['piatra craiului', 'bucegi']);

    await u.click(options[1] as HTMLElement);
    expect(input()).toHaveValue('bucegi');
    await screen.findByText('Bușteni – Vârful Omu');
    await u.keyboard('{ArrowDown}{Enter}');
    expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([
      'bucegi',
      'piatra craiului',
    ]);
  });

  it('funcționează chiar dacă localStorage nu e disponibil', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    respond();
    const u = user();
    mount();
    await u.type(input(), 'omu');
    await screen.findByText('Vârful Omu');
    await u.keyboard('{ArrowDown}{Enter}');
    expect(push).toHaveBeenCalledWith('/trails/busteni-omu');
  });
});
